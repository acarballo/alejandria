import { BadGatewayException, Injectable } from '@nestjs/common';
import { isbn10To13, normalizeIsbn10, normalizeIsbn13 } from '../isbn';
import { cleanBookTitle, normalizeLanguage } from '../normalize';
import { candidateScore } from '../ranking';
import type {
  MetadataCandidate,
  MetadataProvider,
  MetadataQuery,
  ProviderRuntimeConfig,
} from '../metadata-provider.interface';

const OPEN_LIBRARY_URL = 'https://openlibrary.org';
const SEARCH_LIMIT = 5;
const EDITIONS_PER_WORK = 3;
const EDITIONS_LIMIT = 50;
const MAX_CANDIDATES = 30;
const USER_AGENT = 'Alejandria/0.1 (self-hosted library)';

interface SearchDoc {
  key: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  edition_count?: number;
  cover_i?: number;
  isbn?: string[];
}

interface SearchResponse {
  numFound?: number;
  docs: SearchDoc[];
}

interface EditionDoc {
  key?: string;
  title?: string;
  isbn_13?: string[];
  isbn_10?: string[];
  publish_date?: string;
  publishers?: string[];
  languages?: Array<{ key?: string }>;
  covers?: number[];
}

interface EditionsResponse {
  entries?: EditionDoc[];
}

interface CandidateSource {
  isbn13: string;
  isbn10: string | null;
  convertedFromIsbn10: boolean;
}

type RankedCandidate = MetadataCandidate & { workRank: number };

@Injectable()
export class OpenLibraryProvider implements MetadataProvider {
  readonly id = 'openlibrary';
  readonly label = 'Open Library';
  readonly description = 'Catálogo abierto con ediciones, portadas e ISBN.';
  readonly capabilities = ['isbn'];
  readonly configFields = [];
  readonly defaultEnabled = true;

  isConfigured(_config: ProviderRuntimeConfig): boolean {
    return true;
  }

  async findIsbnCandidates(query: MetadataQuery): Promise<MetadataCandidate[]> {
    const cleanTitle = cleanBookTitle(query.title);
    let search = await this.searchWorks([cleanTitle, query.author].filter(Boolean).join(' '));

    if (search.docs.length === 0) {
      search = await this.searchWorks(cleanTitle);
    }
    if (search.docs.length === 0 && cleanTitle !== query.title) {
      search = await this.searchWorks(query.title);
    }

    const works = search.docs.slice(0, EDITIONS_PER_WORK);
    const editionGroups = await Promise.all(
      works.map(async (work) => {
        try {
          return await this.editions(work.key);
        } catch {
          return [];
        }
      }),
    );

    const candidates: RankedCandidate[] = [];
    const seen = new Set<string>();

    works.forEach((work, index) => {
      const before = candidates.length;

      for (const edition of editionGroups[index]) {
        for (const source of editionIsbns(edition)) {
          this.addCandidate(candidates, seen, {
            ...candidateFromEdition(work, edition, source),
            workRank: index,
          });
        }
      }

      if (candidates.length === before) {
        for (const isbn of (work.isbn ?? []).slice(0, 40)) {
          const normalized = normalizeIsbn13(isbn);
          if (!normalized) continue;
          this.addCandidate(candidates, seen, {
            ...candidateFromDoc(work, {
              isbn13: normalized,
              isbn10: null,
              convertedFromIsbn10: false,
            }),
            workRank: index,
          });
        }
      }
    });

    const targetLanguage = normalizeLanguage(query.language);
    const eligibleCandidates = targetLanguage
      ? candidates.filter(
          (candidate) =>
            !candidate.language || normalizeLanguage(candidate.language) === targetLanguage,
        )
      : candidates;

    eligibleCandidates.sort(
      (a, b) =>
        a.workRank - b.workRank ||
        candidateScore(b, query.title, targetLanguage, query.year) -
          candidateScore(a, query.title, targetLanguage, query.year),
    );

    return eligibleCandidates
      .slice(0, MAX_CANDIDATES)
      .map(({ workRank: _workRank, ...candidate }) => candidate);
  }

  private addCandidate(
    candidates: RankedCandidate[],
    seen: Set<string>,
    candidate: RankedCandidate,
  ): void {
    if (seen.has(candidate.isbn13)) return;
    seen.add(candidate.isbn13);
    candidates.push(candidate);
  }

  private async searchWorks(query: string): Promise<SearchResponse> {
    const params = new URLSearchParams({
      q: query,
      limit: String(SEARCH_LIMIT),
      fields: 'key,title,author_name,first_publish_year,edition_count,cover_i,isbn',
    });

    const response = await this.fetchJson<SearchResponse>(
      `${OPEN_LIBRARY_URL}/search.json?${params.toString()}`,
    );
    return {
      numFound: response.numFound ?? 0,
      docs: (response.docs ?? []).filter((doc) => Boolean(doc.key && doc.title)),
    };
  }

  private async editions(workKey: string): Promise<EditionDoc[]> {
    const response = await this.fetchJson<EditionsResponse>(
      `${OPEN_LIBRARY_URL}${workKey}/editions.json?limit=${EDITIONS_LIMIT}`,
    );
    return response.entries ?? [];
  }

  private async fetchJson<T>(url: string): Promise<T> {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        throw new Error(`Open Library respondió ${response.status}`);
      }
      return (await response.json()) as T;
    } catch {
      throw new BadGatewayException(
        'No se pudo consultar Open Library. Inténtalo de nuevo en unos minutos.',
      );
    }
  }
}

function editionIsbns(edition: EditionDoc): CandidateSource[] {
  const sources: CandidateSource[] = [];
  const isbn10s = edition.isbn_10 ?? [];

  for (const isbn of edition.isbn_13 ?? []) {
    const normalized = normalizeIsbn13(isbn);
    if (normalized) {
      sources.push({
        isbn13: normalized,
        isbn10: isbn10s[0] ? normalizeIsbn10(isbn10s[0]) : null,
        convertedFromIsbn10: false,
      });
    }
  }

  for (const isbn of isbn10s) {
    const normalized10 = normalizeIsbn10(isbn);
    if (!normalized10) continue;
    const converted = isbn10To13(normalized10);
    if (converted) {
      sources.push({
        isbn13: converted,
        isbn10: normalized10,
        convertedFromIsbn10: true,
      });
    }
  }

  return sources;
}

function candidateFromEdition(
  work: SearchDoc,
  edition: EditionDoc,
  source: CandidateSource,
): MetadataCandidate {
  const coverId = edition.covers?.find((id) => id > 0) ?? work.cover_i;
  const workTitle = work.title ?? '';
  const editionTitle = edition.title && edition.title !== workTitle ? edition.title : null;
  const language = edition.languages?.[0]?.key?.split('/').pop() ?? null;

  return {
    isbn13: source.isbn13,
    isbn10: source.isbn10,
    convertedFromIsbn10: source.convertedFromIsbn10,
    title: workTitle,
    editionTitle,
    authors: work.author_name ?? [],
    firstPublishYear: work.first_publish_year ?? null,
    publishDate: edition.publish_date ?? null,
    publishers: edition.publishers ?? [],
    language,
    coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null,
    provider: 'openlibrary',
    providerLabel: 'Open Library',
    sourceUrl: `${OPEN_LIBRARY_URL}${edition.key ?? work.key}`,
  };
}

function candidateFromDoc(work: SearchDoc, source: CandidateSource): MetadataCandidate {
  return {
    ...source,
    title: work.title ?? '',
    editionTitle: null,
    authors: work.author_name ?? [],
    firstPublishYear: work.first_publish_year ?? null,
    publishDate: null,
    publishers: [],
    language: null,
    coverUrl: work.cover_i ? `https://covers.openlibrary.org/b/id/${work.cover_i}-M.jpg` : null,
    provider: 'openlibrary',
    providerLabel: 'Open Library',
    sourceUrl: `${OPEN_LIBRARY_URL}${work.key}`,
  };
}

import { BadGatewayException, Injectable, NotFoundException } from '@nestjs/common';
import type { IsbnCandidate, IsbnCandidatesResponse } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';

const OPEN_LIBRARY_URL = 'https://openlibrary.org';
const SEARCH_LIMIT = 5;
const EDITIONS_PER_WORK = 3;
const EDITIONS_LIMIT = 50;
const MAX_CANDIDATES = 30;
const CACHE_TTL_MS = 5 * 60 * 1000;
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

interface RankedCandidate extends IsbnCandidate {
  workRank: number;
}

@Injectable()
export class OpenLibraryService {
  private readonly cache = new Map<string, { expiresAt: number; value: IsbnCandidatesResponse }>();

  constructor(private readonly prisma: PrismaService) {}

  async isbnCandidates(bookId: string): Promise<IsbnCandidatesResponse> {
    const cached = this.cache.get(bookId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: {
        id: true,
        title: true,
        language: true,
        publishedDate: true,
        authors: {
          orderBy: { position: 'asc' },
          include: { author: true },
        },
      },
    });

    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }
    const primaryAuthor = book.authors.find((entry) => entry.role === 'AUTHOR') ?? book.authors[0];
    const author = primaryAuthor?.author.name ?? null;
    const year = book.publishedDate?.getUTCFullYear() ?? null;
    const cleanTitle = cleanBookTitle(book.title);
    let search = await this.searchWorks([cleanTitle, author].filter(Boolean).join(' '));

    if (search.docs.length === 0) {
      search = await this.searchWorks(cleanTitle);
    }
    if (search.docs.length === 0 && cleanTitle !== book.title) {
      search = await this.searchWorks(book.title);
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

    const targetLanguage = normalizeLanguage(book.language);
    const eligibleCandidates = targetLanguage
      ? candidates.filter(
          (candidate) =>
            !candidate.language || normalizeLanguage(candidate.language) === targetLanguage,
        )
      : candidates;

    eligibleCandidates.sort(
      (a, b) =>
        a.workRank - b.workRank ||
        candidateScore(b, book.title, targetLanguage, year) -
          candidateScore(a, book.title, targetLanguage, year),
    );

    const response: IsbnCandidatesResponse = {
      bookId: book.id,
      query: {
        title: book.title,
        author,
        year,
      },
      totalWorks: search.numFound ?? search.docs.length,
      candidates: eligibleCandidates
        .slice(0, MAX_CANDIDATES)
        .map(({ workRank: _workRank, ...candidate }) => candidate),
    };

    this.cache.set(bookId, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      value: response,
    });

    return response;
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
): IsbnCandidate {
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
    editionKey: edition.key ?? null,
    workKey: work.key,
    openLibraryUrl: `${OPEN_LIBRARY_URL}${edition.key ?? work.key}`,
  };
}

function candidateFromDoc(work: SearchDoc, source: CandidateSource): IsbnCandidate {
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
    editionKey: null,
    workKey: work.key,
    openLibraryUrl: `${OPEN_LIBRARY_URL}${work.key}`,
  };
}

function candidateScore(
  candidate: IsbnCandidate,
  title: string,
  language: string | null,
  year: number | null,
): number {
  let score = 0;
  const candidateTitle = normalizeText(candidate.title);
  const targetTitle = normalizeText(title);

  if (candidateTitle === targetTitle) score += 50;
  else if (candidateTitle.includes(targetTitle) || targetTitle.includes(candidateTitle)) {
    score += 20;
  }

  if (language && candidate.language === language) score += 30;

  if (year) {
    const candidateYear = yearFromDate(candidate.publishDate) ?? candidate.firstPublishYear ?? null;
    if (candidateYear) {
      score += Math.max(0, 10 - Math.min(10, Math.abs(candidateYear - year)));
    }
  }

  if (!candidate.convertedFromIsbn10) score += 2;

  return score;
}

function normalizeIsbn13(value: string): string | null {
  const digits = value.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (!/^97[89]\d{10}$/.test(digits)) return null;

  const sum = digits
    .slice(0, 12)
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[12]) ? digits : null;
}

function normalizeIsbn10(value: string): string | null {
  const digits = value.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (!/^\d{9}[\dX]$/.test(digits)) return null;

  const sum = digits
    .split('')
    .reduce(
      (total, digit, index) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - index),
      0,
    );
  return sum % 11 === 0 ? digits : null;
}

function isbn10To13(isbn10: string): string | null {
  const base = `978${isbn10.slice(0, 9)}`;
  const sum = base
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return `${base}${check}`;
}

function normalizeLanguage(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  const aliases: Record<string, string> = {
    es: 'spa',
    spa: 'spa',
    español: 'spa',
    espanol: 'spa',
    castellano: 'spa',
    en: 'eng',
    eng: 'eng',
    inglés: 'eng',
    ingles: 'eng',
    fr: 'fre',
    fre: 'fre',
    fra: 'fre',
    francés: 'fre',
    frances: 'fre',
    de: 'ger',
    ger: 'ger',
    deu: 'ger',
    alemán: 'ger',
    aleman: 'ger',
    it: 'ita',
    ita: 'ita',
    italiano: 'ita',
    pt: 'por',
    por: 'por',
    portugués: 'por',
    portugues: 'por',
    ca: 'cat',
    cat: 'cat',
    catalán: 'cat',
    catalan: 'cat',
    gl: 'glg',
    glg: 'glg',
    gallego: 'glg',
    ru: 'rus',
    rus: 'rus',
    ruso: 'rus',
    ja: 'jpn',
    jpn: 'jpn',
    japonés: 'jpn',
    japones: 'jpn',
    zh: 'chi',
    chi: 'chi',
    zho: 'chi',
    chino: 'chi',
  };
  return aliases[normalized] ?? aliases[normalized.split(/[-_]/)[0]] ?? normalized;
}

function cleanBookTitle(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function yearFromDate(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

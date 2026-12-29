import { BadGatewayException, Injectable } from '@nestjs/common';
import { isbn10To13, normalizeIsbn10, normalizeIsbn13 } from '../isbn';
import { normalizeStoredLanguage } from '../../books/language';
import { normalizeLanguage } from '../normalize';
import { candidateScore } from '../ranking';
import type {
  MetadataCandidate,
  MetadataProvider,
  MetadataQuery,
  ProviderMetadataDetail,
  ProviderRuntimeConfig,
} from '../metadata-provider.interface';

const HARDCOVER_URL = 'https://api.hardcover.app/v1/graphql';
const SEARCH_LIMIT = 5;
const MAX_CANDIDATES = 30;
const USER_AGENT = 'Alejandria/0.1 (self-hosted library)';

const SEARCH_QUERY = `
  query SearchBooks($query: String!, $perPage: Int!) {
    search(query: $query, query_type: "Book", per_page: $perPage) {
      ids
    }
  }
`;

const BOOKS_QUERY = `
  query BooksWithEditions($ids: [Int!]!) {
    books(where: { id: { _in: $ids } }) {
      id
      title
      subtitle
      slug
      release_year
      release_date
      pages
      description
      rating
      ratings_count
      image {
        url
      }
      contributions {
        contribution
        author {
          name
        }
      }
      editions {
        id
        title
        subtitle
        isbn_10
        isbn_13
        release_date
        pages
        publisher {
          name
        }
        language {
          code2
          code3
          language
        }
        image {
          url
        }
      }
    }
  }
`;

interface GraphqlResponse<T> {
  data?: T;
  errors?: Array<{ message?: string }>;
}

interface HardcoverSearchResponse {
  search?: {
    ids?: number[];
  };
}

interface HardcoverBook {
  id: number;
  title?: string | null;
  subtitle?: string | null;
  slug?: string | null;
  release_year?: number | null;
  release_date?: string | null;
  pages?: number | null;
  description?: string | null;
  rating?: number | string | null;
  ratings_count?: number | null;
  image?: { url?: string | null } | null;
  contributions?: Array<{
    contribution?: string | null;
    author?: { name?: string | null } | null;
  }>;
  editions?: HardcoverEdition[];
}

interface HardcoverEdition {
  id: number;
  title?: string | null;
  subtitle?: string | null;
  isbn_10?: string | null;
  isbn_13?: string | null;
  release_date?: string | null;
  pages?: number | null;
  publisher?: { name?: string | null } | null;
  language?: { code2?: string | null; code3?: string | null; language?: string | null } | null;
  image?: { url?: string | null } | null;
}

interface HardcoverBooksResponse {
  books?: HardcoverBook[];
}

@Injectable()
export class HardcoverProvider implements MetadataProvider {
  readonly id = 'hardcover';
  readonly label = 'Hardcover';
  readonly description = 'Catálogo colaborativo con ediciones, series y valoraciones.';
  readonly capabilities = ['isbn'];
  readonly configFields = [
    {
      key: 'apiToken',
      label: 'Token de API',
      type: 'password' as const,
      required: true,
      placeholder: 'Pega el Personal Access Token de Hardcover',
    },
  ];
  readonly defaultEnabled = false;

  isConfigured(config: ProviderRuntimeConfig): boolean {
    return Boolean(config.apiToken);
  }

  async test(config: ProviderRuntimeConfig): Promise<void> {
    if (!config.apiToken) {
      throw new BadGatewayException('El token de Hardcover no está configurado.');
    }

    await this.graphql<HardcoverSearchResponse>(
      SEARCH_QUERY,
      { query: 'test', perPage: 1 },
      config.apiToken,
    );
  }

  async findIsbnCandidates(
    query: MetadataQuery,
    config: ProviderRuntimeConfig,
  ): Promise<MetadataCandidate[]> {
    if (!config.apiToken) return [];

    const search = await this.graphql<HardcoverSearchResponse>(
      SEARCH_QUERY,
      {
        query: [query.title, query.author].filter(Boolean).join(' '),
        perPage: SEARCH_LIMIT,
      },
      config.apiToken,
    );

    const ids = (search.search?.ids ?? []).filter((id) => Number.isInteger(id));
    if (ids.length === 0) return [];

    const booksResponse = await this.graphql<HardcoverBooksResponse>(
      BOOKS_QUERY,
      { ids },
      config.apiToken,
    );
    const rank = new Map(ids.map((id, index) => [id, index]));
    const books = [...(booksResponse.books ?? [])].sort(
      (a, b) =>
        (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
    const candidates: MetadataCandidate[] = [];
    const seen = new Set<string>();

    for (const book of books) {
      const authorNames = (book.contributions ?? [])
        .filter((entry) => !entry.contribution || entry.contribution.toLowerCase() === 'author')
        .map((entry) => entry.author?.name?.trim())
        .filter((name): name is string => Boolean(name));

      for (const edition of book.editions ?? []) {
        for (const source of editionIsbns(edition)) {
          if (seen.has(source.isbn13)) continue;
          seen.add(source.isbn13);

          const editionTitle = edition.title && edition.title !== book.title ? edition.title : null;
          const sourceUrl = `https://hardcover.app/books/${book.slug ?? book.id}`;
          const language = edition.language?.code3 ?? edition.language?.code2 ?? null;

          candidates.push({
            isbn13: source.isbn13,
            isbn10: source.isbn10,
            convertedFromIsbn10: source.convertedFromIsbn10,
            title: book.title ?? edition.title ?? '',
            editionTitle,
            authors: authorNames,
            firstPublishYear: book.release_year ?? null,
            publishDate: edition.release_date ?? null,
            publishers: edition.publisher?.name ? [edition.publisher.name] : [],
            language: normalizeLanguage(language),
            coverUrl: edition.image?.url ?? book.image?.url ?? null,
            provider: 'hardcover',
            providerLabel: 'Hardcover',
            sourceUrl,
          });
        }
      }
    }

    const targetLanguage = normalizeLanguage(query.language);

    return candidates
      .filter(
        (candidate) =>
          !targetLanguage ||
          !candidate.language ||
          normalizeLanguage(candidate.language) === targetLanguage,
      )
      .map((candidate) => ({
        candidate,
        score: candidateScore(candidate, query.title, targetLanguage, query.year),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_CANDIDATES)
      .map(({ candidate }) => candidate);
  }

  async findDetailsByIsbn(
    isbn13: string,
    config: ProviderRuntimeConfig,
  ): Promise<ProviderMetadataDetail | null> {
    if (!config.apiToken) return null;

    const isbn = normalizeIsbn13(isbn13);
    if (!isbn) return null;

    const search = await this.graphql<HardcoverSearchResponse>(
      SEARCH_QUERY,
      { query: isbn, perPage: SEARCH_LIMIT },
      config.apiToken,
    );
    const ids = (search.search?.ids ?? []).filter((id) => Number.isInteger(id));
    if (ids.length === 0) return null;

    const response = await this.graphql<HardcoverBooksResponse>(
      BOOKS_QUERY,
      { ids },
      config.apiToken,
    );

    for (const book of response.books ?? []) {
      const edition = (book.editions ?? []).find(
        (entry) => entry.isbn_13 && normalizeIsbn13(entry.isbn_13) === isbn,
      );
      if (!edition) continue;

      const authors = (book.contributions ?? [])
        .filter((entry) => !entry.contribution || entry.contribution.toLowerCase() === 'author')
        .map((entry) => entry.author?.name?.trim())
        .filter((name): name is string => Boolean(name));
      const editionTitle = edition.title?.trim() || null;
      const bookTitle = book.title?.trim() || null;
      const title = editionTitle ?? bookTitle;
      if (!title) continue;

      return {
        isbn13: isbn,
        sourceUrl: `https://hardcover.app/books/${book.slug ?? book.id}`,
        title,
        subtitle: edition.subtitle?.trim() || book.subtitle?.trim() || null,
        originalTitle: bookTitle && bookTitle !== title ? bookTitle : null,
        authors,
        seriesName: null,
        seriesIndex: null,
        publisher: edition.publisher?.name?.trim() || null,
        publishedDate: toIsoDate(edition.release_date ?? null),
        pageCount: edition.pages ?? book.pages ?? null,
        language: normalizeStoredLanguage(
          edition.language?.code3 ?? edition.language?.code2 ?? null,
        ),
        description: book.description?.trim() || null,
        rating: validRating(book.rating),
        ratingCount:
          book.ratings_count != null &&
          Number.isInteger(book.ratings_count) &&
          book.ratings_count >= 0
            ? book.ratings_count
            : null,
        coverUrl: edition.image?.url ?? book.image?.url ?? null,
      };
    }

    return null;
  }

  private async graphql<T>(
    query: string,
    variables: Record<string, unknown>,
    token: string,
  ): Promise<T> {
    let response: Response;

    try {
      response = await fetch(HARDCOVER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'User-Agent': USER_AGENT,
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new BadGatewayException('No se pudo conectar con Hardcover.');
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw new BadGatewayException('Hardcover rechazó el token. Revisa la configuración.');
      }
      if (response.status === 403) {
        throw new BadGatewayException(
          'El token de Hardcover no tiene permisos para consultar el catálogo.',
        );
      }
      if (response.status === 429) {
        throw new BadGatewayException('Hardcover ha limitado las peticiones. Inténtalo más tarde.');
      }
      if (response.status === 408 || response.status === 503) {
        throw new BadGatewayException('Hardcover no está disponible en este momento.');
      }
      throw new BadGatewayException(`Hardcover respondió ${response.status}.`);
    }

    const payload = (await response.json().catch(() => null)) as GraphqlResponse<T> | null;
    if (!payload) {
      throw new BadGatewayException('Hardcover devolvió una respuesta no válida.');
    }
    if (payload.errors?.length) {
      throw new BadGatewayException(
        payload.errors[0]?.message
          ? `Hardcover devolvió un error: ${payload.errors[0].message}`
          : 'Hardcover devolvió un error.',
      );
    }
    if (!payload.data) {
      throw new BadGatewayException('Hardcover no devolvió datos.');
    }

    return payload.data;
  }
}

interface EditionIsbn {
  isbn13: string;
  isbn10: string | null;
  convertedFromIsbn10: boolean;
}

function editionIsbns(edition: HardcoverEdition): EditionIsbn[] {
  const sources: EditionIsbn[] = [];
  const isbn13 = edition.isbn_13 ? normalizeIsbn13(edition.isbn_13) : null;
  const isbn10 = edition.isbn_10 ? normalizeIsbn10(edition.isbn_10) : null;

  if (isbn13) {
    sources.push({ isbn13, isbn10, convertedFromIsbn10: false });
  }

  if (isbn10) {
    const converted = isbn10To13(isbn10);
    if (converted && !sources.some((source) => source.isbn13 === converted)) {
      sources.push({ isbn13: converted, isbn10, convertedFromIsbn10: true });
    }
  }

  return sources;
}

function validRating(value: number | string | null | undefined): number | null {
  if (value == null) return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 5) return null;
  return numeric;
}

function toIsoDate(value: string | null): string | null {
  if (!value) return null;
  const iso = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

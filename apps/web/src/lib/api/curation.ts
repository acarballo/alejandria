import type {
  AuthorIssuesResponse,
  AuthorSummaryWithCount,
  BookCoverUploadResult,
  BookDeletionResult,
  BookLocation,
  BookIssuesResponse,
  BookMetadataDetailsResponse,
  BookMetadataImportRequest,
  BookMetadataImportResult,
  EpubCheckState,
  IsbnCandidatesResponse,
  LanguageCheckState,
  RatingRefreshState,
  RatingStats,
  SeriesDeletionResult,
  SeriesIssuesResponse,
} from '@alejandria/shared';
import { apiFetch } from './client';

export interface BookUpdatePayload {
  title?: string;
  subtitle?: string | null;
  originalTitle?: string | null;
  isbn13?: string | null;
  language?: string | null;
  publisher?: string | null;
  publishedDate?: string | null;
  description?: string | null;
  pageCount?: number | null;
  seriesId?: string | null;
  seriesName?: string | null;
  seriesIndex?: number | null;
}

export interface BookAuthorPayload {
  authorId?: string;
  name?: string;
  role?: 'AUTHOR' | 'TRANSLATOR' | 'ILLUSTRATOR' | 'EDITOR';
  position?: number;
}

export const curationApi = {
  authorIssues: () => apiFetch<AuthorIssuesResponse>('/admin/issues/authors'),
  bookIssues: () => apiFetch<BookIssuesResponse>('/admin/issues/books'),
  seriesIssues: () => apiFetch<SeriesIssuesResponse>('/admin/issues/series'),
  languageCheckState: () => apiFetch<LanguageCheckState>('/admin/issues/languages/state'),
  scanLanguages: () =>
    apiFetch<LanguageCheckState>('/admin/issues/languages/scan', {
      method: 'POST',
    }),
  epubCheckState: () => apiFetch<EpubCheckState>('/admin/issues/epub/state'),
  checkEpubs: () =>
    apiFetch<EpubCheckState>('/admin/issues/epub/scan', {
      method: 'POST',
    }),
  ratingRefreshState: () => apiFetch<RatingRefreshState>('/admin/books/ratings/state'),
  ratingStats: () => apiFetch<RatingStats>('/admin/books/ratings/stats'),
  refreshRatings: (limit: number) =>
    apiFetch<RatingRefreshState>('/admin/books/ratings/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit }),
    }),
  isbnCandidates: (bookId: string) =>
    apiFetch<IsbnCandidatesResponse>(`/admin/books/${bookId}/isbn-candidates`),
  bookLocation: (bookId: string) => apiFetch<BookLocation>(`/admin/books/${bookId}/location`),
  uploadBookCover: (bookId: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return apiFetch<BookCoverUploadResult>(`/admin/books/${bookId}/cover`, {
      method: 'POST',
      body,
    });
  },
  metadataDetails: (bookId: string) =>
    apiFetch<BookMetadataDetailsResponse>(`/admin/books/${bookId}/metadata-details`),
  importBookMetadata: (bookId: string, body: BookMetadataImportRequest) =>
    apiFetch<BookMetadataImportResult>(`/admin/books/${bookId}/metadata-import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  mergeAuthors: (targetId: string, sourceAuthorIds: string[]) =>
    apiFetch<AuthorSummaryWithCount>(`/admin/authors/${targetId}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceAuthorIds }),
    }),
  updateAuthor: (
    id: string,
    body: {
      name?: string;
      sortName?: string;
      bio?: string | null;
      externalUrl?: string | null;
    },
  ) =>
    apiFetch<AuthorSummaryWithCount>(`/admin/authors/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  updateBook: (id: string, body: BookUpdatePayload) =>
    apiFetch<void>(`/admin/books/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  updateBookAuthors: (id: string, authors: BookAuthorPayload[]) =>
    apiFetch<void>(`/admin/books/${id}/authors`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authors }),
    }),
  deleteBook: (id: string) =>
    apiFetch<BookDeletionResult>(`/admin/books/${id}`, {
      method: 'DELETE',
    }),
  deleteSeries: (id: string) =>
    apiFetch<SeriesDeletionResult>(`/admin/series/${id}`, {
      method: 'DELETE',
    }),
};

import type {
  AuthorDetail,
  AuthorSummaryWithCount,
  BookDetail,
  BookSummary,
  CategorySummaryWithCount,
  DecadeOption,
  LanguageOption,
  LibraryStats,
  Paginated,
  SeriesDetail,
  SeriesSummaryWithCount,
  TagSummaryWithCount,
} from '@alejandria/shared';
import { apiFetch } from './client';

type QueryValue = string | number | undefined | null;

function query(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }

  const result = search.toString();
  return result ? `?${result}` : '';
}

export interface BookListParams {
  search?: string;
  author?: string;
  series?: string;
  category?: string;
  tag?: string;
  language?: string;
  decade?: number;
  sort?: 'recent' | 'title' | 'author' | 'rating';
  page?: number;
  limit?: number;
}

export interface ListParams {
  search?: string;
  page?: number;
  limit?: number;
}

export const catalogApi = {
  books: (params: BookListParams = {}) =>
    apiFetch<Paginated<BookSummary>>(`/books${query({ ...params })}`),
  book: (id: string) => apiFetch<BookDetail>(`/books/${id}`),
  authors: (params: ListParams = {}) =>
    apiFetch<Paginated<AuthorSummaryWithCount>>(`/authors${query({ ...params })}`),
  author: (id: string, params: ListParams = {}) =>
    apiFetch<AuthorDetail>(`/authors/${id}${query({ ...params })}`),
  series: (params: ListParams = {}) =>
    apiFetch<Paginated<SeriesSummaryWithCount>>(`/series${query({ ...params })}`),
  seriesDetail: (id: string, params: ListParams = {}) =>
    apiFetch<SeriesDetail>(`/series/${id}${query({ ...params })}`),
  categories: () => apiFetch<CategorySummaryWithCount[]>('/categories'),
  tags: () => apiFetch<TagSummaryWithCount[]>('/tags'),
  languages: () => apiFetch<LanguageOption[]>('/languages'),
  decades: () => apiFetch<DecadeOption[]>('/books/decades'),
  stats: () => apiFetch<LibraryStats>('/stats'),
};

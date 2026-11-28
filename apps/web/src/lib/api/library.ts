import type {
  Paginated,
  ReadingBook,
  ReadingProgress,
  ReadingStatus,
  ShelfDetail,
  ShelfSummary,
} from '@alejandria/shared';
import { apiFetch } from './client';

function withQuery(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }

  const result = search.toString();
  return result ? `${path}?${result}` : path;
}

export interface ReadingListParams {
  status?: ReadingStatus;
  favorite?: boolean;
  page?: number;
  limit?: number;
}

export interface ReadingUpdate {
  cfi?: string;
  percentage?: number;
  status?: ReadingStatus;
  favorite?: boolean;
}

export interface ShelfDraft {
  name: string;
  description?: string;
  isPublic?: boolean;
}

export const libraryApi = {
  readingList: (params: ReadingListParams = {}) =>
    apiFetch<Paginated<ReadingBook>>(
      withQuery('/me/reading', {
        status: params.status,
        favorite: params.favorite,
        page: params.page,
        limit: params.limit,
      }),
    ),
  readingProgress: (bookId: string) => apiFetch<ReadingProgress | null>(`/me/reading/${bookId}`),
  setReading: (bookId: string, body: ReadingUpdate) =>
    apiFetch<ReadingProgress>(`/me/reading/${bookId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  clearReading: (bookId: string) => apiFetch<void>(`/me/reading/${bookId}`, { method: 'DELETE' }),
  shelves: () => apiFetch<ShelfSummary[]>('/me/shelves'),
  shelvesForBook: (bookId: string) => apiFetch<ShelfSummary[]>(`/me/shelves/book/${bookId}`),
  createShelf: (body: ShelfDraft) =>
    apiFetch<ShelfSummary>('/me/shelves', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  updateShelf: (id: string, body: Partial<ShelfDraft>) =>
    apiFetch<ShelfSummary>(`/me/shelves/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  deleteShelf: (id: string) => apiFetch<void>(`/me/shelves/${id}`, { method: 'DELETE' }),
  shelf: (id: string, params: { page?: number; limit?: number } = {}) =>
    apiFetch<ShelfDetail>(
      withQuery(`/me/shelves/${id}`, { page: params.page, limit: params.limit }),
    ),
  addToShelf: (shelfId: string, bookId: string) =>
    apiFetch<void>(`/me/shelves/${shelfId}/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId }),
    }),
  removeFromShelf: (shelfId: string, bookId: string) =>
    apiFetch<void>(`/me/shelves/${shelfId}/books/${bookId}`, { method: 'DELETE' }),
};

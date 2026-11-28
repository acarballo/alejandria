import type {
  AdminCategoryDetail,
  AdminTagDetail,
  TagDeletionResult,
  ThemesAdminResponse,
  ThemeSyncResult,
} from '@alejandria/shared';
import { apiFetch } from './client';

export const themesApi = {
  list: () => apiFetch<ThemesAdminResponse>('/admin/themes'),
  sync: () => apiFetch<ThemeSyncResult>('/admin/themes/sync', { method: 'POST' }),
  assignMapping: (tagId: string, categoryId: string) =>
    apiFetch<ThemesAdminResponse>('/admin/themes/mappings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tagId, categoryId }),
    }),
  createCategory: (payload: { name: string; code?: string; tagId?: string }) =>
    apiFetch<ThemesAdminResponse>('/admin/themes/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  categoryDetail: (categoryId: string) =>
    apiFetch<AdminCategoryDetail>(`/admin/themes/categories/${categoryId}`),
  tagBooks: (tagId: string) => apiFetch<AdminTagDetail>(`/admin/tags/${tagId}/books`),
  deleteTag: (tagId: string, cleanEpubs: boolean) =>
    apiFetch<TagDeletionResult>(`/admin/tags/${tagId}?cleanEpubs=${cleanEpubs}`, {
      method: 'DELETE',
    }),
};

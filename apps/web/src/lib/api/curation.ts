import type { AuthorIssuesResponse, AuthorSummaryWithCount } from '@alejandria/shared';
import { apiFetch } from './client';

export const curationApi = {
  authorIssues: () => apiFetch<AuthorIssuesResponse>('/admin/issues/authors'),
  mergeAuthors: (targetId: string, sourceAuthorIds: string[]) =>
    apiFetch<AuthorSummaryWithCount>(`/admin/authors/${targetId}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceAuthorIds }),
    }),
  updateAuthor: (id: string, body: { name?: string; sortName?: string }) =>
    apiFetch<AuthorSummaryWithCount>(`/admin/authors/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
};

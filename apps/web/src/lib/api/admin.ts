import type { AdminOverview } from '@alejandria/shared';
import { apiFetch } from './client';

export const adminApi = {
  overview: () => apiFetch<AdminOverview>('/admin/overview'),
};

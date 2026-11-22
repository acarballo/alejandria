import type { RescanState } from '@alejandria/shared';
import { apiFetch } from './client';

export const importApi = {
  rescan: (path?: string) =>
    apiFetch<RescanState>('/import/rescan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: path || undefined }),
    }),
  rescanState: () => apiFetch<RescanState>('/import/rescan'),
};

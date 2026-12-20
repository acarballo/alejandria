import type { AppSettings, StorageStatusResponse } from '@alejandria/shared';
import { apiFetch } from './client';

export const settingsApi = {
  get: () => apiFetch<AppSettings>('/settings'),
  storageStatus: () => apiFetch<StorageStatusResponse>('/settings/storage-status'),
  update: (body: { libraryDir?: string; importDir?: string }) =>
    apiFetch<AppSettings>('/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
};

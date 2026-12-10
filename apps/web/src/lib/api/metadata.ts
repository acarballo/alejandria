import type { MetadataProviderInfo } from '@alejandria/shared';
import { apiFetch } from './client';

export interface MetadataProviderUpdate {
  enabled?: boolean;
  apiToken?: string;
  clearToken?: boolean;
}

export const metadataApi = {
  providers: () => apiFetch<MetadataProviderInfo[]>('/admin/metadata/providers'),
  updateProvider: (id: string, body: MetadataProviderUpdate) =>
    apiFetch<MetadataProviderInfo>(`/admin/metadata/providers/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  testProvider: (id: string) =>
    apiFetch<{ ok: true }>(`/admin/metadata/providers/${id}/test`, {
      method: 'POST',
    }),
};

import type { ApiAccessCheck, ApiAccessInfo, OpdsCheck, UpdateInfo } from '@alejandria/shared';
import { apiFetch } from './client';

export const systemApi = {
  apiAccess: () => apiFetch<ApiAccessInfo>('/admin/system/api-access'),
  checkApiAccess: () =>
    apiFetch<ApiAccessCheck>('/admin/system/api-access/check', {
      method: 'POST',
    }),
  update: () => apiFetch<UpdateInfo>('/admin/system/update'),
  checkUpdate: () =>
    apiFetch<UpdateInfo>('/admin/system/update/check', {
      method: 'POST',
    }),
  checkOpds: () =>
    apiFetch<OpdsCheck>('/admin/system/opds/check', {
      method: 'POST',
    }),
};

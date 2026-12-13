import type { ApiAccessCheck, ApiAccessInfo } from '@alejandria/shared';
import { apiFetch } from './client';

export const systemApi = {
  apiAccess: () => apiFetch<ApiAccessInfo>('/admin/system/api-access'),
  checkApiAccess: () =>
    apiFetch<ApiAccessCheck>('/admin/system/api-access/check', {
      method: 'POST',
    }),
};

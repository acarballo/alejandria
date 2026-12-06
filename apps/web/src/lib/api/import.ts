import type {
  ImportJobSummary,
  ImportScanResult,
  ImportWatcherState,
  NormalizePlan,
  NormalizeState,
  RescanState,
} from '@alejandria/shared';
import { apiFetch } from './client';

export const importApi = {
  jobs: () => apiFetch<ImportJobSummary[]>('/import/jobs'),
  scan: () =>
    apiFetch<ImportScanResult>('/import/scan', {
      method: 'POST',
    }),
  watcher: () => apiFetch<ImportWatcherState>('/import/watcher'),
  rescan: (path?: string) =>
    apiFetch<RescanState>('/import/rescan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: path || undefined }),
    }),
  rescanState: () => apiFetch<RescanState>('/import/rescan'),
  normalizePreview: (path?: string) =>
    apiFetch<NormalizePlan>('/import/normalize/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: path || undefined }),
    }),
  normalizeApply: (path?: string) =>
    apiFetch<NormalizeState>('/import/normalize/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: path || undefined }),
    }),
  normalizeState: () => apiFetch<NormalizeState>('/import/normalize'),
};

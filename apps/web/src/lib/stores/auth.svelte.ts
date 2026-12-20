import type { SessionUser } from '@alejandria/shared';
import { apiFetch } from '#lib/api/client.js';

class AuthStore {
  user = $state<SessionUser | null>(null);
  loading = $state(true);
  initialized = $state(false);

  get isAuthenticated(): boolean {
    return this.user !== null;
  }

  get isAdmin(): boolean {
    return this.user?.role === 'ADMIN';
  }

  async load(): Promise<void> {
    if (this.initialized) return;

    this.loading = true;
    try {
      this.user = await apiFetch<SessionUser>('/auth/me');
    } catch {
      this.user = null;
    } finally {
      this.loading = false;
      this.initialized = true;
    }
  }

  async login(identifier: string, password: string): Promise<void> {
    this.user = await apiFetch<SessionUser>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    this.initialized = true;
  }

  setUser(user: SessionUser): void {
    this.user = user;
    this.initialized = true;
  }

  async logout(): Promise<void> {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      this.user = null;
      this.initialized = true;
    }
  }
}

export const auth = new AuthStore();

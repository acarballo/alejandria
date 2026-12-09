import { Injectable } from '@nestjs/common';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SettingsService } from '../settings/settings.service';
import type { ProviderRuntimeConfig } from './metadata-provider.interface';

interface StoredProviderConfig {
  enabled?: boolean;
  apiToken?: string | null;
}

interface StoredMetadataSettings {
  providers?: Record<string, StoredProviderConfig>;
}

export interface MetadataProviderPatch {
  enabled?: boolean;
  apiToken?: string;
  clearToken?: boolean;
}

type Listener = () => void | Promise<void>;

@Injectable()
export class MetadataSettingsService {
  private readonly file: string;
  private settings: StoredMetadataSettings;
  private readonly listeners = new Set<Listener>();

  constructor(settings: SettingsService) {
    this.file = path.join(path.dirname(settings.settingsFile), 'metadata-providers.json');
    this.settings = this.read();
  }

  getConfig(id: string, defaultEnabled: boolean): ProviderRuntimeConfig {
    const stored = this.settings.providers?.[id];
    return {
      enabled: stored?.enabled ?? defaultEnabled,
      apiToken: stored?.apiToken?.trim() || null,
    };
  }

  async update(id: string, patch: MetadataProviderPatch): Promise<void> {
    const current = this.settings.providers?.[id] ?? {};
    const next: StoredProviderConfig = { ...current };

    if (patch.enabled !== undefined) {
      next.enabled = patch.enabled;
    }

    if (patch.clearToken) {
      next.apiToken = null;
    } else if (patch.apiToken !== undefined) {
      const token = patch.apiToken.trim();
      next.apiToken = token || null;
    }

    this.settings = {
      ...this.settings,
      providers: {
        ...this.settings.providers,
        [id]: next,
      },
    };

    this.persist();
    await this.notify();
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async notify(): Promise<void> {
    for (const listener of this.listeners) {
      await listener();
    }
  }

  private read(): StoredMetadataSettings {
    try {
      if (!existsSync(this.file)) return {};
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as StoredMetadataSettings;
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  private persist(): void {
    writeFileSync(this.file, JSON.stringify(this.settings, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });

    try {
      chmodSync(this.file, 0o600);
    } catch {
      // Windows y algunos sistemas de archivos no aplican permisos POSIX.
    }
  }
}

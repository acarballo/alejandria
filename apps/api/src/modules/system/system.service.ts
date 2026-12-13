import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import type {
  ApiAccessAddress,
  ApiAccessCheck,
  ApiAccessInfo,
  UpdateInfo,
} from '@alejandria/shared';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const UPDATE_CACHE_MS = 15 * 60 * 1000;

@Injectable()
export class SystemService {
  private updateCache: { expiresAt: number; value: UpdateInfo } | null = null;

  constructor(private readonly config: ConfigService) {}

  info(): ApiAccessInfo {
    const configuredHost = this.config.get<string>('API_HOST') ?? '0.0.0.0';
    return {
      configuredHost,
      port: Number(this.config.get<string>('API_PORT') ?? 3000),
      loopbackOnly: LOOPBACK_HOSTS.has(configuredHost),
    };
  }

  async updateInfo(): Promise<UpdateInfo> {
    if (this.updateCache && this.updateCache.expiresAt > Date.now()) {
      return this.updateCache.value;
    }

    return this.fetchUpdateInfo();
  }

  async checkForUpdates(): Promise<UpdateInfo> {
    return this.fetchUpdateInfo();
  }

  private async fetchUpdateInfo(): Promise<UpdateInfo> {
    const currentVersion = this.currentVersion();
    const repository = this.config.get<string>('APP_REPOSITORY')?.trim() || 'acarballo/alejandria';
    const checkedAt = new Date().toISOString();

    try {
      const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Alejandria/update-check',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        throw new Error(
          response.status === 403
            ? 'GitHub ha limitado las comprobaciones. Inténtalo más tarde.'
            : `GitHub respondió ${response.status}.`,
        );
      }

      const release = (await response.json()) as {
        tag_name?: string;
        html_url?: string;
        published_at?: string | null;
      };
      const latestVersion = release.tag_name?.replace(/^v/, '') ?? null;
      const info: UpdateInfo = {
        currentVersion,
        latestVersion,
        updateAvailable: latestVersion ? compareVersions(latestVersion, currentVersion) > 0 : false,
        releaseUrl: release.html_url ?? null,
        publishedAt: release.published_at ?? null,
        checkedAt,
        error: null,
      };

      this.updateCache = { expiresAt: Date.now() + UPDATE_CACHE_MS, value: info };
      return info;
    } catch (error) {
      return {
        currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseUrl: null,
        publishedAt: null,
        checkedAt,
        error: error instanceof Error ? error.message : 'No se pudo comprobar la actualización.',
      };
    }
  }

  private currentVersion(): string {
    const candidates = [
      path.resolve(process.cwd(), 'package.json'),
      path.resolve(process.cwd(), '../package.json'),
      path.resolve(process.cwd(), '../../package.json'),
    ];

    for (const candidate of candidates) {
      try {
        if (!existsSync(candidate)) continue;
        const pkg = JSON.parse(readFileSync(candidate, 'utf8')) as { version?: string };
        if (pkg.version) return pkg.version;
      } catch {
        // Se prueba el siguiente candidato.
      }
    }

    return '0.0.0';
  }

  async checkApiAccess(): Promise<ApiAccessCheck> {
    const info = this.info();
    const addresses = this.localAddresses();

    if (addresses.length === 0) {
      return {
        checkedAt: new Date().toISOString(),
        exposedOnNetwork: null,
        addresses: [],
        error: 'No se encontró ninguna dirección IPv4 local para comprobar.',
      };
    }

    const results: ApiAccessAddress[] = [];
    for (const address of addresses) {
      let reachable = false;
      try {
        const response = await fetch(`http://${address}:${info.port}/api/health`, {
          signal: AbortSignal.timeout(2_000),
        });
        reachable = response.ok;
      } catch {
        reachable = false;
      }
      results.push({ address, reachable });
    }

    return {
      checkedAt: new Date().toISOString(),
      exposedOnNetwork: results.some((result) => result.reachable),
      addresses: results,
      error: null,
    };
  }

  private localAddresses(): string[] {
    return Object.values(networkInterfaces())
      .flat()
      .filter((entry): entry is NonNullable<typeof entry> =>
        Boolean(entry && entry.family === 'IPv4' && !entry.internal),
      )
      .map((entry) => entry.address)
      .filter((address) => !address.startsWith('169.254.'));
  }
}

function compareVersions(a: string, b: string): number {
  const left = a.split('.').map((part) => Number(part));
  const right = b.split('.').map((part) => Number(part));

  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff;
  }

  return 0;
}

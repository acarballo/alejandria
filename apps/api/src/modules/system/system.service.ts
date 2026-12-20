import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { XMLParser } from 'fast-xml-parser';
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import type {
  ApiAccessAddress,
  ApiAccessCheck,
  ApiAccessInfo,
  OpdsAuthCheck,
  OpdsCheck,
  OpdsFeedCheck,
  UpdateInfo,
} from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const UPDATE_CACHE_MS = 15 * 60 * 1000;

@Injectable()
export class SystemService {
  private updateCache: { expiresAt: number; value: UpdateInfo } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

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
      let reachable: boolean;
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

  async checkOpds(): Promise<OpdsCheck> {
    const port = Number(this.config.get<string>('API_PORT') ?? 3000);
    const base = `http://127.0.0.1:${port}`;

    const [v1, v2] = await Promise.all([
      this.checkOpdsFeed(
        'v1.2',
        'OPDS 1.2 (Atom)',
        `${base}/api/opds/v1.2`,
        'application/atom+xml',
        'application/atom+xml',
        'xml',
      ),
      this.checkOpdsFeed(
        'v2',
        'OPDS 2.0 (JSON)',
        `${base}/api/opds/v2`,
        'application/opds+json',
        'application/opds+json',
        'json',
      ),
    ]);

    const book = await this.prisma.book.findFirst({ select: { id: true } });
    const protectedDownload = book
      ? await this.checkOpdsProtectedDownload(`${base}/api/opds/v1.2/books/${book.id}/file`)
      : null;

    return {
      checkedAt: new Date().toISOString(),
      publicBaseUrl: this.config.get<string>('PUBLIC_BASE_URL')?.trim() || null,
      feeds: [v1, v2],
      protectedDownload,
    };
  }

  private async checkOpdsFeed(
    id: OpdsFeedCheck['id'],
    label: string,
    url: string,
    accept: string,
    expectedContentType: string,
    format: 'xml' | 'json',
  ): Promise<OpdsFeedCheck> {
    const startedAt = Date.now();

    try {
      const response = await fetch(url, {
        headers: { Accept: accept },
        signal: AbortSignal.timeout(5_000),
      });
      const contentType = response.headers.get('content-type');
      const body = await response.text();

      let itemCount: number | null = null;
      let validBody = false;

      if (format === 'xml') {
        const parsed = new XMLParser({ ignoreAttributes: true }).parse(body) as {
          feed?: { entry?: unknown };
        };
        const entries = parsed.feed?.entry;
        itemCount = Array.isArray(entries) ? entries.length : entries ? 1 : 0;
        validBody = Boolean(parsed.feed);
      } else {
        const parsed = JSON.parse(body) as {
          links?: unknown;
          navigation?: unknown;
          publications?: unknown;
        };
        const navigation = Array.isArray(parsed.navigation) ? parsed.navigation.length : 0;
        const publications = Array.isArray(parsed.publications) ? parsed.publications.length : 0;
        itemCount = navigation + publications;
        validBody = Array.isArray(parsed.links);
      }

      const contentTypeOk = Boolean(contentType?.includes(expectedContentType));
      return {
        id,
        label,
        ok: response.ok && contentTypeOk && validBody,
        status: response.status,
        contentType,
        latencyMs: Date.now() - startedAt,
        itemCount,
        error:
          response.ok && contentTypeOk && validBody
            ? null
            : `Respuesta no válida${response.ok ? '' : ` (${response.status})`}.`,
      };
    } catch (error) {
      return {
        id,
        label,
        ok: false,
        status: null,
        contentType: null,
        latencyMs: Date.now() - startedAt,
        itemCount: null,
        error: error instanceof Error ? error.message : 'No se pudo comprobar OPDS.',
      };
    }
  }

  private async checkOpdsProtectedDownload(url: string): Promise<OpdsAuthCheck> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      return {
        ok: response.status === 401,
        status: response.status,
        error:
          response.status === 401
            ? null
            : `La descarga sin credenciales devolvió ${response.status}.`,
      };
    } catch (error) {
      return {
        ok: false,
        status: null,
        error: error instanceof Error ? error.message : 'No se pudo comprobar la descarga.',
      };
    }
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

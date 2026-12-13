import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { networkInterfaces } from 'node:os';
import type { ApiAccessAddress, ApiAccessCheck, ApiAccessInfo } from '@alejandria/shared';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

@Injectable()
export class SystemService {
  constructor(private readonly config: ConfigService) {}

  info(): ApiAccessInfo {
    const configuredHost = this.config.get<string>('API_HOST') ?? '0.0.0.0';
    return {
      configuredHost,
      port: Number(this.config.get<string>('API_PORT') ?? 3000),
      loopbackOnly: LOOPBACK_HOSTS.has(configuredHost),
    };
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

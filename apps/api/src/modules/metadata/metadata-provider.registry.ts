import { Inject, Injectable } from '@nestjs/common';
import type { MetadataProvider } from './metadata-provider.interface';

export const METADATA_PROVIDERS = Symbol('METADATA_PROVIDERS');

@Injectable()
export class MetadataProviderRegistry {
  constructor(
    @Inject(METADATA_PROVIDERS)
    private readonly providers: MetadataProvider[],
  ) {}

  list(): MetadataProvider[] {
    return this.providers;
  }

  get(id: string): MetadataProvider | undefined {
    return this.providers.find((provider) => provider.id === id);
  }
}

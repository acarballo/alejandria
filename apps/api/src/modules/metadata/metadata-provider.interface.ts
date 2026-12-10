import type { IsbnCandidate, MetadataProviderConfigField } from '@alejandria/shared';

export interface MetadataQuery {
  title: string;
  author: string | null;
  year: number | null;
  language: string | null;
}

export interface ProviderRuntimeConfig {
  enabled: boolean;
  apiToken: string | null;
}

export type MetadataCandidate = Omit<IsbnCandidate, 'sources'>;

export interface MetadataProvider {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly capabilities: string[];
  readonly configFields: MetadataProviderConfigField[];
  readonly defaultEnabled: boolean;

  isConfigured(config: ProviderRuntimeConfig): boolean;
  findIsbnCandidates(
    query: MetadataQuery,
    config: ProviderRuntimeConfig,
  ): Promise<MetadataCandidate[]>;
  test?(config: ProviderRuntimeConfig): Promise<void>;
}

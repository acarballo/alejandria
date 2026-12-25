import type {
  IsbnCandidate,
  MetadataDetailFields,
  MetadataProviderConfigField,
} from '@alejandria/shared';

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

export interface ProviderMetadataDetail extends MetadataDetailFields {
  isbn13: string;
  sourceUrl: string;
}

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
  findDetailsByIsbn?(
    isbn13: string,
    config: ProviderRuntimeConfig,
  ): Promise<ProviderMetadataDetail | null>;
  test?(config: ProviderRuntimeConfig): Promise<void>;
}

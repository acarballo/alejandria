import { Module } from '@nestjs/common';
import { MetadataController } from './metadata.controller';
import type { MetadataProvider } from './metadata-provider.interface';
import { METADATA_PROVIDERS, MetadataProviderRegistry } from './metadata-provider.registry';
import { MetadataService } from './metadata.service';
import { MetadataSettingsService } from './metadata-settings.service';
import { OpenLibraryProvider } from './providers/open-library.provider';

@Module({
  controllers: [MetadataController],
  providers: [
    OpenLibraryProvider,
    MetadataSettingsService,
    MetadataService,
    MetadataProviderRegistry,
    {
      provide: METADATA_PROVIDERS,
      useFactory: (openLibrary: OpenLibraryProvider): MetadataProvider[] => [openLibrary],
      inject: [OpenLibraryProvider],
    },
  ],
  exports: [MetadataService],
})
export class MetadataModule {}

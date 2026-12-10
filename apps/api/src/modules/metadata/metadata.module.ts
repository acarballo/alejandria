import { Module } from '@nestjs/common';
import { MetadataController } from './metadata.controller';
import type { MetadataProvider } from './metadata-provider.interface';
import { METADATA_PROVIDERS, MetadataProviderRegistry } from './metadata-provider.registry';
import { MetadataService } from './metadata.service';
import { MetadataSettingsService } from './metadata-settings.service';
import { HardcoverProvider } from './providers/hardcover.provider';
import { OpenLibraryProvider } from './providers/open-library.provider';

@Module({
  controllers: [MetadataController],
  providers: [
    OpenLibraryProvider,
    HardcoverProvider,
    MetadataSettingsService,
    MetadataService,
    MetadataProviderRegistry,
    {
      provide: METADATA_PROVIDERS,
      useFactory: (
        openLibrary: OpenLibraryProvider,
        hardcover: HardcoverProvider,
      ): MetadataProvider[] => [openLibrary, hardcover],
      inject: [OpenLibraryProvider, HardcoverProvider],
    },
  ],
  exports: [MetadataService],
})
export class MetadataModule {}

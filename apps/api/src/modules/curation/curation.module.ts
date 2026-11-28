import { Module } from '@nestjs/common';
import { CurationController } from './curation.controller';
import { CurationService } from './curation.service';
import { OpenLibraryService } from './open-library.service';

@Module({
  controllers: [CurationController],
  providers: [CurationService, OpenLibraryService],
})
export class CurationModule {}

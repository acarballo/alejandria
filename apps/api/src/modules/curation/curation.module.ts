import { Module } from '@nestjs/common';
import { CurationController } from './curation.controller';
import { CurationService } from './curation.service';
import { LanguageCheckService } from './language-check.service';
import { MetadataModule } from '../metadata/metadata.module';

@Module({
  imports: [MetadataModule],
  controllers: [CurationController],
  providers: [CurationService, LanguageCheckService],
})
export class CurationModule {}

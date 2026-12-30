import { Module } from '@nestjs/common';
import { CurationController } from './curation.controller';
import { CurationService } from './curation.service';
import { LanguageCheckService } from './language-check.service';
import { BookRatingService } from './book-rating.service';
import { RatingRefreshService } from './rating-refresh.service';
import { EpubCheckService } from './epub-check.service';
import { MetadataModule } from '../metadata/metadata.module';

@Module({
  imports: [MetadataModule],
  controllers: [CurationController],
  providers: [
    CurationService,
    LanguageCheckService,
    EpubCheckService,
    BookRatingService,
    RatingRefreshService,
  ],
})
export class CurationModule {}

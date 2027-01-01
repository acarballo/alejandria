import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import type { Response } from 'express';
import type {
  AdminOverview,
  AuthorIssuesResponse,
  AuthorSummaryWithCount,
  BookCoverUploadResult,
  BookDeletionResult,
  BookLocation,
  BookIssuesResponse,
  BookMetadataDetailsResponse,
  BookMetadataImportResult,
  EpubCheckState,
  IsbnCandidatesResponse,
  LanguageCheckState,
  RatingRefreshState,
  RatingStats,
  SeriesDeletionResult,
  SeriesIssuesResponse,
} from '@alejandria/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurationService } from './curation.service';
import { MergeAuthorsDto } from './dto/merge-authors.dto';
import { UpdateAuthorDto } from './dto/update-author.dto';
import { UpdateBookAuthorsDto } from './dto/update-book-authors.dto';
import { UpdateBookDto } from './dto/update-book.dto';
import { MetadataService } from '../metadata/metadata.service';
import { ImportBookMetadataDto } from './dto/import-book-metadata.dto';
import { RefreshBookRatingsDto } from './dto/refresh-book-ratings.dto';
import { LanguageCheckService } from './language-check.service';
import { RatingRefreshService } from './rating-refresh.service';
import { BookRatingService } from './book-rating.service';
import { EpubCheckService } from './epub-check.service';

const MAX_COVER_BYTES = 10 * 1024 * 1024;

@Controller('admin')
@Roles('ADMIN')
export class CurationController {
  constructor(
    private readonly curationService: CurationService,
    private readonly metadataService: MetadataService,
    private readonly languageCheck: LanguageCheckService,
    private readonly ratingRefresh: RatingRefreshService,
    private readonly bookRatings: BookRatingService,
    private readonly epubCheck: EpubCheckService,
  ) {}

  @Get('overview')
  overview(): Promise<AdminOverview> {
    return this.curationService.overview();
  }

  @Get('issues/authors')
  authorIssues(): Promise<AuthorIssuesResponse> {
    return this.curationService.authorIssues();
  }

  @Get('issues/books')
  bookIssues(): Promise<BookIssuesResponse> {
    return this.curationService.bookIssues();
  }

  @Get('issues/series')
  seriesIssues(): Promise<SeriesIssuesResponse> {
    return this.curationService.seriesIssues();
  }

  @Post('issues/languages/scan')
  @HttpCode(202)
  scanLanguages(): LanguageCheckState {
    return this.languageCheck.start();
  }

  @Get('issues/languages/state')
  languageState(): LanguageCheckState {
    return this.languageCheck.getState();
  }

  @Post('issues/epub/scan')
  @HttpCode(202)
  scanEpub(): EpubCheckState {
    return this.epubCheck.start();
  }

  @Get('issues/epub/state')
  epubState(): EpubCheckState {
    return this.epubCheck.getState();
  }

  @Post('books/ratings/refresh')
  @HttpCode(202)
  refreshRatings(@Body() dto: RefreshBookRatingsDto): RatingRefreshState {
    return this.ratingRefresh.start(dto.limit);
  }

  @Get('books/ratings/state')
  ratingsState(): RatingRefreshState {
    return this.ratingRefresh.getState();
  }

  @Get('books/ratings/stats')
  ratingStats(): Promise<RatingStats> {
    return this.bookRatings.getStats();
  }

  @Get('books/:id/isbn-candidates')
  isbnCandidates(@Param('id') id: string): Promise<IsbnCandidatesResponse> {
    return this.metadataService.isbnCandidates(id);
  }

  @Get('books/:id/location')
  bookLocation(@Param('id') id: string): Promise<BookLocation> {
    return this.curationService.getBookLocation(id);
  }

  @Get('books/:id/metadata-details')
  metadataDetails(@Param('id') id: string): Promise<BookMetadataDetailsResponse> {
    return this.metadataService.bookDetails(id);
  }

  @Post('books/:id/metadata-import')
  @HttpCode(200)
  importMetadata(
    @Param('id') id: string,
    @Body() dto: ImportBookMetadataDto,
  ): Promise<BookMetadataImportResult> {
    return this.curationService.importBookMetadata(id, dto);
  }

  @Post('books/:id/cover')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_COVER_BYTES } }))
  uploadCover(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<BookCoverUploadResult> {
    if (!file) {
      throw new BadRequestException('Falta el fichero de imagen (campo "file")');
    }
    return this.curationService.uploadBookCover(id, file.buffer);
  }

  @Get('books/:id/cover')
  async cover(
    @Param('id') id: string,
    @Query('variant') variant: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const cover = await this.curationService.getBookCoverFile(
      id,
      variant === 'preview' ? 'preview' : 'full',
    );
    res.set({
      'Content-Type': cover.mimeType,
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(createReadStream(cover.filePath));
  }

  @Post('authors/:id/merge')
  merge(@Param('id') id: string, @Body() dto: MergeAuthorsDto): Promise<AuthorSummaryWithCount> {
    return this.curationService.mergeAuthors(id, dto);
  }

  @Patch('authors/:id')
  updateAuthor(
    @Param('id') id: string,
    @Body() dto: UpdateAuthorDto,
  ): Promise<AuthorSummaryWithCount> {
    return this.curationService.updateAuthor(id, dto);
  }

  @Patch('books/:id')
  @HttpCode(204)
  async updateBook(@Param('id') id: string, @Body() dto: UpdateBookDto): Promise<void> {
    await this.curationService.updateBook(id, dto);
  }

  @Delete('books/:id')
  deleteBook(@Param('id') id: string): Promise<BookDeletionResult> {
    return this.curationService.deleteBook(id);
  }

  @Delete('series/:id')
  deleteSeries(@Param('id') id: string): Promise<SeriesDeletionResult> {
    return this.curationService.deleteSeries(id);
  }

  @Put('books/:id/authors')
  @HttpCode(204)
  async updateBookAuthors(
    @Param('id') id: string,
    @Body() dto: UpdateBookAuthorsDto,
  ): Promise<void> {
    await this.curationService.updateBookAuthors(id, dto);
  }
}

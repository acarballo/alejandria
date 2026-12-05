import { Controller, Get, Param, Query, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { BooksService } from '../books/books.service';
import {
  OPDS2_TYPE,
  OPDS_ACQUISITION_TYPE,
  OPDS_NAVIGATION_TYPE,
  OPENSEARCH_TYPE,
} from './opds.constants';
import { OpdsBooksQueryDto, OpdsNavigationQueryDto } from './opds.dto';
import { OpdsAuthGuard } from './opds-auth.guard';
import { OpdsService } from './opds.service';

@Public()
@Controller('opds')
export class OpdsController {
  constructor(
    private readonly opdsService: OpdsService,
    private readonly booksService: BooksService,
  ) {}

  @Get()
  root(@Req() req: Request, @Res() res: Response): void {
    const accept = req.headers.accept ?? '';
    const wantsJson =
      accept.includes(OPDS2_TYPE) ||
      (accept.includes('application/json') && !accept.includes('application/atom+xml'));

    if (wantsJson) {
      this.sendJson(res, this.opdsService.rootV2(req));
      return;
    }

    this.sendXml(res, this.opdsService.rootV1(req), OPDS_NAVIGATION_TYPE);
  }

  @Get('v1.2')
  rootV1(@Req() req: Request, @Res() res: Response): void {
    this.sendXml(res, this.opdsService.rootV1(req), OPDS_NAVIGATION_TYPE);
  }

  @Get('v2')
  rootV2(@Req() req: Request, @Res() res: Response): void {
    this.sendJson(res, this.opdsService.rootV2(req));
  }

  @Get('v1.2/books')
  async booksV1(
    @Req() req: Request,
    @Query() query: OpdsBooksQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendXml(res, await this.opdsService.booksV1(req, query), OPDS_ACQUISITION_TYPE);
  }

  @Get('v1.2/search')
  async searchV1(
    @Req() req: Request,
    @Query() query: OpdsBooksQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendXml(res, await this.opdsService.booksV1(req, query), OPDS_ACQUISITION_TYPE);
  }

  @Get('v1.2/authors')
  async authorsV1(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendXml(res, await this.opdsService.authorsV1(req, query), OPDS_NAVIGATION_TYPE);
  }

  @Get('v1.2/series')
  async seriesV1(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendXml(res, await this.opdsService.seriesV1(req, query), OPDS_NAVIGATION_TYPE);
  }

  @Get('v1.2/categories')
  async categoriesV1(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendXml(res, await this.opdsService.categoriesV1(req, query), OPDS_NAVIGATION_TYPE);
  }

  @Get('v1.2/tags')
  async tagsV1(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendXml(res, await this.opdsService.tagsV1(req, query), OPDS_NAVIGATION_TYPE);
  }

  @Get('v1.2/opensearch.xml')
  openSearch(@Req() req: Request, @Res() res: Response): void {
    this.sendXml(res, this.opdsService.openSearch(req), OPENSEARCH_TYPE);
  }

  @Get('v2/books')
  async booksV2(
    @Req() req: Request,
    @Query() query: OpdsBooksQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendJson(res, await this.opdsService.booksV2(req, query));
  }

  @Get('v2/search')
  async searchV2(
    @Req() req: Request,
    @Query() query: OpdsBooksQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendJson(res, await this.opdsService.booksV2(req, query));
  }

  @Get('v2/authors')
  async authorsV2(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendJson(res, await this.opdsService.authorsV2(req, query));
  }

  @Get('v2/series')
  async seriesV2(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendJson(res, await this.opdsService.seriesV2(req, query));
  }

  @Get('v2/categories')
  async categoriesV2(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendJson(res, await this.opdsService.categoriesV2(req, query));
  }

  @Get('v2/tags')
  async tagsV2(
    @Req() req: Request,
    @Query() query: OpdsNavigationQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    this.sendJson(res, await this.opdsService.tagsV2(req, query));
  }

  @Get(['v1.2/books/:id/file', 'v2/books/:id/file'])
  @UseGuards(OpdsAuthGuard)
  async file(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const book = await this.booksService.getFile(id);

    res.set({
      'Content-Type': 'application/epub+zip',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(book.title)}.epub"`,
      'Cache-Control': 'private, no-store',
    });

    return new StreamableFile(createReadStream(book.filePath));
  }

  private sendXml(res: Response, body: string, contentType: string): void {
    res.setHeader('Content-Type', `${contentType}; charset=utf-8`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(body);
  }

  private sendJson(res: Response, body: unknown): void {
    res.setHeader('Content-Type', `${OPDS2_TYPE}; charset=utf-8`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  }
}

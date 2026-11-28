import { Controller, Get, Param, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import type { BookDetail, BookSummary, DecadeOption, Paginated } from '@alejandria/shared';
import { Public } from '../../common/decorators/public.decorator';
import { BooksService } from './books.service';
import { ListBooksQueryDto } from './dto/list-books-query.dto';

@Controller('books')
export class BooksController {
  constructor(private readonly booksService: BooksService) {}

  @Public()
  @Get()
  list(@Query() query: ListBooksQueryDto): Promise<Paginated<BookSummary>> {
    return this.booksService.list(query);
  }

  @Public()
  @Get('decades')
  decades(): Promise<DecadeOption[]> {
    return this.booksService.decades();
  }

  @Public()
  @Get(':id')
  findOne(@Param('id') id: string): Promise<BookDetail> {
    return this.booksService.findOne(id);
  }

  @Get(':id/file')
  async file(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const book = await this.booksService.getFile(id);

    res.set({
      'Content-Type': 'application/epub+zip',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(book.title)}.epub"`,
    });

    return new StreamableFile(createReadStream(book.filePath));
  }

  @Get(':id/content.epub')
  async content(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const book = await this.booksService.getFile(id);

    res.set({
      'Content-Type': 'application/epub+zip',
      'Content-Disposition': 'inline',
    });

    return new StreamableFile(createReadStream(book.filePath));
  }
}

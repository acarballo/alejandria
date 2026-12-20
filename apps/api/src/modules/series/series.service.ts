import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { Paginated, SeriesDetail, SeriesSummaryWithCount } from '@alejandria/shared';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SearchPaginationQueryDto } from '../../common/dto/search-pagination-query.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { toBookSummary } from '../books/book.mapper';
import { StorageService } from '../storage/storage.service';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

@Injectable()
export class SeriesService {
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(query: SearchPaginationQueryDto): Promise<Paginated<SeriesSummaryWithCount>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const where: Prisma.SeriesWhereInput = query.search
      ? { name: { contains: query.search.trim() } }
      : {};

    const [total, series] = await this.prisma.$transaction([
      this.prisma.series.count({ where }),
      this.prisma.series.findMany({
        where,
        orderBy: [{ sortName: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { books: true } } },
      }),
    ]);

    return {
      items: series.map((entry) => ({
        id: entry.id,
        name: entry.name,
        sortName: entry.sortName,
        bookCount: entry._count.books,
      })),
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, query: PaginationQueryDto): Promise<SeriesDetail> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;

    const series = await this.prisma.series.findUnique({
      where: { id },
      include: { _count: { select: { books: true } } },
    });

    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }

    const where: Prisma.BookWhereInput = { seriesId: id };
    const [total, books] = await this.prisma.$transaction([
      this.prisma.book.count({ where }),
      this.prisma.book.findMany({
        where,
        orderBy: [{ seriesIndex: 'asc' }, { sortTitle: 'asc' }, { title: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: SUMMARY_INCLUDE,
      }),
    ]);

    return {
      id: series.id,
      name: series.name,
      sortName: series.sortName,
      bookCount: series._count.books,
      books: {
        items: books.map((book) => toBookSummary(book, this.coverUrl)),
        total,
        page,
        limit,
      },
    };
  }
}

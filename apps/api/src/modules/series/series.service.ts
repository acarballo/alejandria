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
    const search = query.search?.trim();
    const where: Prisma.SeriesWhereInput = search ? { name: { contains: search } } : {};

    if (search) {
      const matches = await this.prisma.series.findMany({
        where,
        include: { _count: { select: { books: true } } },
      });
      const term = normalizeSeriesSearch(search);
      const sorted = matches.sort((a, b) => {
        const rankDiff = seriesSearchRank(a.name, term) - seriesSearchRank(b.name, term);
        if (rankDiff !== 0) return rankDiff;
        return (
          (a.sortName ?? a.name).localeCompare(b.sortName ?? b.name, 'es', {
            sensitivity: 'base',
          }) || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
        );
      });

      return {
        items: sorted.slice((page - 1) * limit, page * limit).map(toSeriesSummary),
        total: sorted.length,
        page,
        limit,
      };
    }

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
      items: series.map(toSeriesSummary),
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

function normalizeSeriesSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function seriesSearchRank(name: string, term: string): number {
  const normalized = normalizeSeriesSearch(name);
  if (normalized === term) return 0;
  if (normalized.startsWith(term)) return 1;
  return 2;
}

function toSeriesSummary(entry: {
  id: string;
  name: string;
  sortName: string | null;
  _count: { books: number };
}): SeriesSummaryWithCount {
  return {
    id: entry.id,
    name: entry.name,
    sortName: entry.sortName,
    bookCount: entry._count.books,
  };
}

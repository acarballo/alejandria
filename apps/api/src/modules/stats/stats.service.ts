import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { LibraryStats } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { toBookSummary } from '../books/book.mapper';
import { StorageService } from '../storage/storage.service';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

@Injectable()
export class StatsService {
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async get(): Promise<LibraryStats> {
    const [books, authors, categories, series, recent] = await this.prisma.$transaction([
      this.prisma.book.count(),
      this.prisma.author.count({ where: { mergedIntoId: null } }),
      this.prisma.category.count(),
      this.prisma.series.count(),
      this.prisma.book.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: SUMMARY_INCLUDE,
      }),
    ]);

    return {
      books,
      authors,
      categories,
      series,
      recentlyAdded: recent.map((book) => toBookSummary(book, this.coverUrl)),
    };
  }
}

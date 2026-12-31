import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type {
  BookDetail,
  BookSummary,
  DecadeOption,
  LanguageOption,
  Paginated,
} from '@alejandria/shared';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { BOOK_DETAIL_INCLUDE, toBookDetail, toBookSummary } from './book.mapper';
import { canonicalLanguage, languageVariants } from './language';
import { ListBooksQueryDto } from './dto/list-books-query.dto';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

@Injectable()
export class BooksService {
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(query: ListBooksQueryDto): Promise<Paginated<BookSummary>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const where = this.buildWhere(query);

    if (query.sort === 'author' || query.sort === 'rating') {
      const allBooks = await this.prisma.book.findMany({ where, include: SUMMARY_INCLUDE });
      if (query.sort === 'author') {
        allBooks.sort((a, b) => {
          const authorA = this.primaryAuthorKey(a);
          const authorB = this.primaryAuthorKey(b);
          return (
            authorA.localeCompare(authorB, 'es', { sensitivity: 'base' }) ||
            (a.sortTitle ?? a.title).localeCompare(b.sortTitle ?? b.title, 'es', {
              sensitivity: 'base',
            })
          );
        });
      } else {
        allBooks.sort((a, b) => {
          if (a.rating == null && b.rating == null) {
            return (a.sortTitle ?? a.title).localeCompare(b.sortTitle ?? b.title, 'es', {
              sensitivity: 'base',
            });
          }
          if (a.rating == null) return 1;
          if (b.rating == null) return -1;
          return (
            b.rating - a.rating ||
            (a.sortTitle ?? a.title).localeCompare(b.sortTitle ?? b.title, 'es', {
              sensitivity: 'base',
            })
          );
        });
      }

      return {
        items: allBooks
          .slice((page - 1) * limit, page * limit)
          .map((book) => toBookSummary(book, this.coverUrl)),
        total: allBooks.length,
        page,
        limit,
      };
    }

    const [total, books] = await this.prisma.$transaction([
      this.prisma.book.count({ where }),
      this.prisma.book.findMany({
        where,
        orderBy: this.buildOrder(query.sort),
        skip: (page - 1) * limit,
        take: limit,
        include: SUMMARY_INCLUDE,
      }),
    ]);

    return {
      items: books.map((book) => toBookSummary(book, this.coverUrl)),
      total,
      page,
      limit,
    };
  }

  async findOne(id: string): Promise<BookDetail> {
    const book = await this.prisma.book.findUnique({
      where: { id },
      include: BOOK_DETAIL_INCLUDE,
    });

    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    return toBookDetail(book, this.coverUrl);
  }

  async decades(): Promise<DecadeOption[]> {
    const rows = await this.prisma.$queryRaw<Array<{ decade: number | bigint; count: bigint }>>`
      SELECT FLOOR(YEAR(published_date) / 10) * 10 AS decade, COUNT(*) AS count
      FROM books
      WHERE published_date IS NOT NULL
      GROUP BY decade
      ORDER BY decade DESC
    `;

    return rows.map((row) => ({
      decade: Number(row.decade),
      bookCount: Number(row.count),
    }));
  }

  async languages(): Promise<LanguageOption[]> {
    const rows = await this.prisma.book.groupBy({
      by: ['language'],
      where: { language: { not: null } },
      _count: { _all: true },
    });

    const merged = new Map<string, number>();
    for (const row of rows) {
      const canonical = canonicalLanguage(row.language);
      if (!canonical) continue;
      merged.set(canonical, (merged.get(canonical) ?? 0) + row._count._all);
    }

    return [...merged.entries()]
      .map(([code, bookCount]) => ({ code, bookCount }))
      .sort((a, b) => b.bookCount - a.bookCount || a.code.localeCompare(b.code));
  }

  async getFile(id: string): Promise<{ filePath: string; title: string }> {
    const book = await this.prisma.book.findUnique({
      where: { id },
      select: { filePath: true, title: true },
    });

    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const resolved = path.resolve(book.filePath);
    if (!existsSync(resolved)) {
      throw new NotFoundException('El fichero EPUB no está disponible');
    }

    return { filePath: resolved, title: book.title };
  }

  private buildWhere(query: ListBooksQueryDto): Prisma.BookWhereInput {
    const filters: Prisma.BookWhereInput[] = [];

    if (query.search) {
      const search = query.search.trim();
      filters.push({
        OR: [
          { title: { contains: search } },
          { subtitle: { contains: search } },
          { authors: { some: { author: { name: { contains: search } } } } },
          { series: { name: { contains: search } } },
          { tags: { some: { tag: { name: { contains: search } } } } },
          { categories: { some: { category: { name: { contains: search } } } } },
        ],
      });
    }

    if (query.author) {
      filters.push({ authors: { some: { authorId: query.author } } });
    }

    if (query.series) {
      filters.push({ seriesId: query.series });
    }

    if (query.category) {
      filters.push({ categories: { some: { category: { slug: query.category } } } });
    }

    if (query.tag) {
      filters.push({ tags: { some: { tag: { slug: query.tag } } } });
    }

    if (query.language) {
      const canonical = canonicalLanguage(query.language);
      if (canonical) {
        const variants = languageVariants(canonical);
        filters.push({
          OR: [{ language: { in: variants } }, { language: { startsWith: `${canonical}-` } }],
        });
      }
    }

    if (query.decade != null) {
      filters.push({
        publishedDate: {
          gte: new Date(Date.UTC(query.decade, 0, 1)),
          lt: new Date(Date.UTC(query.decade + 10, 0, 1)),
        },
      });
    }

    return filters.length > 0 ? { AND: filters } : {};
  }

  private primaryAuthorKey(book: {
    authors: Array<{ author: { name: string; sortName: string | null }; role: string }>;
  }): string {
    const primary = book.authors.find((entry) => entry.role === 'AUTHOR') ?? book.authors[0];
    return primary?.author.name ?? '';
  }

  private buildOrder(sort?: string): Prisma.BookOrderByWithRelationInput[] {
    switch (sort) {
      case 'title':
        return [{ sortTitle: 'asc' }, { title: 'asc' }];
      default:
        return [{ createdAt: 'desc' }];
    }
  }
}

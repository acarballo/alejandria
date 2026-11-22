import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { BookDetail, BookSummary, LanguageOption, Paginated } from '@alejandria/shared';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { toBookDetail, toBookSummary } from './book.mapper';
import { canonicalLanguage, languageVariants } from './language';
import { ListBooksQueryDto } from './dto/list-books-query.dto';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

const DETAIL_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
  tags: { include: { tag: true } },
  categories: { include: { category: true } },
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
      include: DETAIL_INCLUDE,
    });

    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    return toBookDetail(book, this.coverUrl);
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

    return filters.length > 0 ? { AND: filters } : {};
  }

  private buildOrder(sort?: string): Prisma.BookOrderByWithRelationInput[] {
    switch (sort) {
      case 'title':
        return [{ sortTitle: 'asc' }, { title: 'asc' }];
      case 'series':
        return [{ series: { name: 'asc' } }, { seriesIndex: 'asc' }, { sortTitle: 'asc' }];
      default:
        return [{ createdAt: 'desc' }];
    }
  }
}

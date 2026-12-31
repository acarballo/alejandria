import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { AuthorDetail, AuthorSummaryWithCount, Paginated } from '@alejandria/shared';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SearchPaginationQueryDto } from '../../common/dto/search-pagination-query.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { toBookSummary } from '../books/book.mapper';
import { StorageService } from '../storage/storage.service';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

type AuthorBook = Prisma.BookGetPayload<{ include: typeof SUMMARY_INCLUDE }>;

@Injectable()
export class AuthorsService {
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(query: SearchPaginationQueryDto): Promise<Paginated<AuthorSummaryWithCount>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const where: Prisma.AuthorWhereInput = {
      mergedIntoId: null,
      ...(query.search ? { name: { contains: query.search.trim() } } : {}),
    };

    const [total, authors] = await this.prisma.$transaction([
      this.prisma.author.count({ where }),
      this.prisma.author.findMany({
        where,
        orderBy: [{ sortName: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { books: true } } },
      }),
    ]);

    return {
      items: authors.map((author) => ({
        id: author.id,
        name: author.name,
        sortName: author.sortName,
        bioSnippet: bioSnippet(author.bio),
        externalUrl: author.externalUrl,
        bookCount: author._count.books,
      })),
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, query: PaginationQueryDto): Promise<AuthorDetail> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;

    const author = await this.prisma.author.findUnique({
      where: { id },
      include: { _count: { select: { books: true } } },
    });

    if (!author) {
      throw new NotFoundException('Autor no encontrado');
    }

    const canonical = author.mergedIntoId
      ? await this.prisma.author.findUnique({
          where: { id: author.mergedIntoId },
          include: { _count: { select: { books: true } } },
        })
      : author;

    if (!canonical) {
      throw new NotFoundException('Autor no encontrado');
    }

    const where: Prisma.BookWhereInput = { authors: { some: { authorId: canonical.id } } };
    const [total, allBooks] = await this.prisma.$transaction([
      this.prisma.book.count({ where }),
      this.prisma.book.findMany({
        where,
        include: SUMMARY_INCLUDE,
      }),
    ]);
    const books = allBooks.sort(compareAuthorBooks);

    return {
      id: canonical.id,
      name: canonical.name,
      sortName: canonical.sortName,
      bio: canonical.bio,
      externalUrl: canonical.externalUrl,
      bookCount: canonical._count.books,
      books: {
        items: books
          .slice((page - 1) * limit, page * limit)
          .map((book) => toBookSummary(book, this.coverUrl)),
        total,
        page,
        limit,
      },
    };
  }
}

function compareAuthorBooks(a: AuthorBook, b: AuthorBook): number {
  if (a.series && b.series) {
    if (a.series.id !== b.series.id) {
      const seriesDiff = (a.series.sortName ?? a.series.name).localeCompare(
        b.series.sortName ?? b.series.name,
        'es',
        { sensitivity: 'base' },
      );
      if (seriesDiff !== 0) return seriesDiff;
      const nameDiff = a.series.name.localeCompare(b.series.name, 'es', {
        sensitivity: 'base',
      });
      if (nameDiff !== 0) return nameDiff;
    }

    const indexA = a.seriesIndex != null ? Number(a.seriesIndex) : null;
    const indexB = b.seriesIndex != null ? Number(b.seriesIndex) : null;
    if (indexA == null && indexB != null) return 1;
    if (indexA != null && indexB == null) return -1;
    if (indexA != null && indexB != null && indexA !== indexB) return indexA - indexB;
  } else if (a.series && !b.series) {
    return -1;
  } else if (!a.series && b.series) {
    return 1;
  }

  return compareBookTitle(a, b) || a.id.localeCompare(b.id);
}

function compareBookTitle(a: AuthorBook, b: AuthorBook): number {
  return (
    (a.sortTitle ?? a.title).localeCompare(b.sortTitle ?? b.title, 'es', {
      sensitivity: 'base',
    }) || a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })
  );
}

function bioSnippet(bio: string | null): string | null {
  if (!bio) return null;

  const clean = bio.replace(/\s+/g, ' ').trim();
  return clean.length > 180 ? `${clean.slice(0, 177).trimEnd()}…` : clean;
}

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
    const [total, books] = await this.prisma.$transaction([
      this.prisma.book.count({ where }),
      this.prisma.book.findMany({
        where,
        orderBy: [{ sortTitle: 'asc' }, { title: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: SUMMARY_INCLUDE,
      }),
    ]);

    return {
      id: canonical.id,
      name: canonical.name,
      sortName: canonical.sortName,
      bio: canonical.bio,
      externalUrl: canonical.externalUrl,
      bookCount: canonical._count.books,
      books: {
        items: books.map((book) => toBookSummary(book, this.coverUrl)),
        total,
        page,
        limit,
      },
    };
  }
}

function bioSnippet(bio: string | null): string | null {
  if (!bio) return null;

  const clean = bio.replace(/\s+/g, ' ').trim();
  return clean.length > 180 ? `${clean.slice(0, 177).trimEnd()}…` : clean;
}

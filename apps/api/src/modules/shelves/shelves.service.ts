import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { ShelfDetail, ShelfSummary } from '@alejandria/shared';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { toBookSummary } from '../books/book.mapper';
import { StorageService } from '../storage/storage.service';
import { CreateShelfDto } from './dto/create-shelf.dto';
import { UpdateShelfDto } from './dto/update-shelf.dto';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

interface ShelfWithCount {
  id: string;
  name: string;
  description: string | null;
  isPublic: boolean;
  _count: { books: number };
}

@Injectable()
export class ShelvesService {
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(userId: string): Promise<ShelfSummary[]> {
    const shelves = await this.prisma.shelf.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      include: { _count: { select: { books: true } } },
    });

    return shelves.map(toShelfSummary);
  }

  async listForBook(userId: string, bookId: string): Promise<ShelfSummary[]> {
    const shelves = await this.prisma.shelf.findMany({
      where: { userId, books: { some: { bookId } } },
      orderBy: { name: 'asc' },
      include: { _count: { select: { books: true } } },
    });

    return shelves.map(toShelfSummary);
  }

  async create(userId: string, dto: CreateShelfDto): Promise<ShelfSummary> {
    try {
      const shelf = await this.prisma.shelf.create({
        data: {
          userId,
          name: dto.name.trim(),
          description: dto.description,
          isPublic: dto.isPublic ?? false,
        },
        include: { _count: { select: { books: true } } },
      });

      return toShelfSummary(shelf);
    } catch (error) {
      this.handleUniqueError(error);
      throw error;
    }
  }

  async update(userId: string, id: string, dto: UpdateShelfDto): Promise<ShelfSummary> {
    await this.ensureOwned(userId, id);

    try {
      const shelf = await this.prisma.shelf.update({
        where: { id },
        data: {
          name: dto.name?.trim(),
          description: dto.description,
          isPublic: dto.isPublic,
        },
        include: { _count: { select: { books: true } } },
      });

      return toShelfSummary(shelf);
    } catch (error) {
      this.handleUniqueError(error);
      throw error;
    }
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.ensureOwned(userId, id);
    await this.prisma.shelf.delete({ where: { id } });
  }

  async detail(userId: string, id: string, query: PaginationQueryDto): Promise<ShelfDetail> {
    const shelf = await this.prisma.shelf.findFirst({ where: { id, userId } });
    if (!shelf) {
      throw new NotFoundException('Estante no encontrado');
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 36;
    const where: Prisma.ShelfBookWhereInput = { shelfId: id };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.shelfBook.count({ where }),
      this.prisma.shelfBook.findMany({
        where,
        orderBy: { addedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { book: { include: SUMMARY_INCLUDE } },
      }),
    ]);

    return {
      id: shelf.id,
      name: shelf.name,
      description: shelf.description,
      isPublic: shelf.isPublic,
      bookCount: total,
      books: {
        items: rows.map((row) => toBookSummary(row.book, this.coverUrl)),
        total,
        page,
        limit,
      },
    };
  }

  async addBook(userId: string, shelfId: string, bookId: string): Promise<void> {
    await this.ensureOwned(userId, shelfId);

    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    await this.prisma.shelfBook.upsert({
      where: { shelfId_bookId: { shelfId, bookId } },
      update: {},
      create: { shelfId, bookId },
    });
  }

  async removeBook(userId: string, shelfId: string, bookId: string): Promise<void> {
    await this.ensureOwned(userId, shelfId);
    await this.prisma.shelfBook.deleteMany({ where: { shelfId, bookId } });
  }

  private async ensureOwned(userId: string, id: string): Promise<void> {
    const shelf = await this.prisma.shelf.findFirst({
      where: { id, userId },
      select: { id: true },
    });

    if (!shelf) {
      throw new NotFoundException('Estante no encontrado');
    }
  }

  private handleUniqueError(error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('Ya tienes un estante con ese nombre');
    }
  }
}

function toShelfSummary(shelf: ShelfWithCount): ShelfSummary {
  return {
    id: shelf.id,
    name: shelf.name,
    description: shelf.description,
    isPublic: shelf.isPublic,
    bookCount: shelf._count.books,
  };
}

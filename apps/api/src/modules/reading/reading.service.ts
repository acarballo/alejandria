import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ReadingState, ReadingStatus } from '../../generated/prisma/client';
import type { Paginated, ReadingBook, ReadingProgress } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { toBookSummary } from '../books/book.mapper';
import { StorageService } from '../storage/storage.service';
import { ListReadingQueryDto } from './dto/list-reading-query.dto';
import { UpdateReadingDto } from './dto/update-reading.dto';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

@Injectable()
export class ReadingService {
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(userId: string, query: ListReadingQueryDto): Promise<Paginated<ReadingBook>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 36;
    const status = query.status ?? ReadingStatus.UNREAD;

    if (query.favorite) {
      const where: Prisma.ReadingStateWhereInput = { userId, favorite: true };
      const [total, rows] = await this.prisma.$transaction([
        this.prisma.readingState.count({ where }),
        this.prisma.readingState.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
          include: { book: { include: SUMMARY_INCLUDE } },
        }),
      ]);

      return {
        items: rows.map((row) => ({
          ...toBookSummary(row.book, this.coverUrl),
          readingStatus: row.status,
          readingPercentage: row.percentage,
          favorite: row.favorite,
        })),
        total,
        page,
        limit,
      };
    }

    if (status === ReadingStatus.UNREAD) {
      const where: Prisma.BookWhereInput = {
        OR: [
          { readingStates: { none: { userId } } },
          { readingStates: { some: { userId, status: ReadingStatus.UNREAD } } },
        ],
      };

      const [total, books] = await this.prisma.$transaction([
        this.prisma.book.count({ where }),
        this.prisma.book.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
          include: SUMMARY_INCLUDE,
        }),
      ]);

      return {
        items: books.map((book) => ({
          ...toBookSummary(book, this.coverUrl),
          readingStatus: ReadingStatus.UNREAD,
          readingPercentage: 0,
          favorite: false,
        })),
        total,
        page,
        limit,
      };
    }

    const where: Prisma.ReadingStateWhereInput = { userId, status };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.readingState.count({ where }),
      this.prisma.readingState.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { book: { include: SUMMARY_INCLUDE } },
      }),
    ]);

    return {
      items: rows.map((row) => ({
        ...toBookSummary(row.book, this.coverUrl),
        readingStatus: row.status,
        readingPercentage: row.percentage,
        favorite: row.favorite,
      })),
      total,
      page,
      limit,
    };
  }

  async get(userId: string, bookId: string): Promise<ReadingProgress | null> {
    const state = await this.prisma.readingState.findUnique({
      where: { userId_bookId: { userId, bookId } },
    });

    return state ? toProgress(state) : null;
  }

  async update(userId: string, bookId: string, dto: UpdateReadingDto): Promise<ReadingProgress> {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });

    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const existing = await this.prisma.readingState.findUnique({
      where: { userId_bookId: { userId, bookId } },
    });

    const hasProgress = dto.cfi !== undefined || dto.percentage !== undefined;
    let status = dto.status ?? existing?.status ?? ReadingStatus.UNREAD;
    if (!dto.status && hasProgress && status === ReadingStatus.UNREAD) {
      status = ReadingStatus.READING;
    }
    const favorite = dto.favorite ?? existing?.favorite ?? false;
    const resetProgress = status === ReadingStatus.UNREAD;
    const cfi = resetProgress ? null : (dto.cfi ?? existing?.cfi ?? null);
    const percentage = resetProgress ? 0 : (dto.percentage ?? existing?.percentage ?? 0);

    const state = await this.prisma.readingState.upsert({
      where: { userId_bookId: { userId, bookId } },
      update: {
        cfi,
        percentage,
        status,
        favorite,
      },
      create: {
        userId,
        bookId,
        cfi,
        percentage,
        status,
        favorite,
      },
    });

    return toProgress(state);
  }

  async remove(userId: string, bookId: string): Promise<void> {
    await this.prisma.readingState.deleteMany({ where: { userId, bookId } });
  }
}

function toProgress(state: ReadingState): ReadingProgress {
  return {
    bookId: state.bookId,
    cfi: state.cfi,
    percentage: state.percentage,
    status: state.status as ReadingProgress['status'],
    favorite: state.favorite,
    updatedAt: state.updatedAt.toISOString(),
  };
}

import { Injectable, NotFoundException } from '@nestjs/common';
import { ReadingState, ReadingStatus } from '@prisma/client';
import type { ReadingProgress } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateReadingDto } from './dto/update-reading.dto';

@Injectable()
export class ReadingService {
  constructor(private readonly prisma: PrismaService) {}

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

    const state = await this.prisma.readingState.upsert({
      where: { userId_bookId: { userId, bookId } },
      update: {
        cfi: dto.cfi ?? existing?.cfi ?? null,
        percentage: dto.percentage ?? existing?.percentage ?? 0,
        status,
      },
      create: {
        userId,
        bookId,
        cfi: dto.cfi ?? null,
        percentage: dto.percentage ?? 0,
        status,
      },
    });

    return toProgress(state);
  }
}

function toProgress(state: ReadingState): ReadingProgress {
  return {
    bookId: state.bookId,
    cfi: state.cfi,
    percentage: state.percentage,
    status: state.status as ReadingProgress['status'],
    updatedAt: state.updatedAt.toISOString(),
  };
}

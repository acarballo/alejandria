import { Injectable } from '@nestjs/common';
import type { RatingStats } from '@alejandria/shared';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface ProviderRatingInput {
  bookId: string;
  provider: string;
  rating: number | null;
  ratingsCount: number | null;
  checkedAt?: Date | null;
}

export interface RatingAggregate {
  rating: number | null;
  ratingCount: number | null;
  ratingSource: string | null;
}

@Injectable()
export class BookRatingService {
  constructor(private readonly prisma: PrismaService) {}

  async applyProviderRating(input: ProviderRatingInput): Promise<RatingAggregate> {
    const rating = normalizeRating(input.rating);
    const ratingsCount = normalizeCount(input.ratingsCount);
    const checkedAt = input.checkedAt === undefined ? new Date() : input.checkedAt;
    const provider = input.provider.trim().slice(0, 64);
    if (!provider) return { rating: null, ratingCount: null, ratingSource: null };

    return this.prisma.$transaction(async (tx) => {
      await tx.bookRating.upsert({
        where: { bookId_provider: { bookId: input.bookId, provider } },
        update: { rating, ratingsCount, checkedAt },
        create: {
          bookId: input.bookId,
          provider,
          rating,
          ratingsCount,
          checkedAt,
        },
      });
      return this.recomputeWith(tx, input.bookId);
    });
  }

  async getStats(): Promise<RatingStats> {
    const [totalBooks, ratedBooks, unratedWithoutIsbn] = await Promise.all([
      this.prisma.book.count(),
      this.prisma.book.count({ where: { rating: { not: null } } }),
      this.prisma.book.count({
        where: {
          rating: null,
          OR: [{ isbn13: null }, { isbn13: '' }],
        },
      }),
    ]);

    return {
      totalBooks,
      ratedBooks,
      unratedBooks: totalBooks - ratedBooks,
      unratedWithoutIsbn,
    };
  }

  async markProviderChecked(
    bookId: string,
    provider: string,
    checkedAt: Date = new Date(),
  ): Promise<void> {
    const normalizedProvider = provider.trim().slice(0, 64);
    if (!normalizedProvider) return;

    await this.prisma.bookRating.upsert({
      where: { bookId_provider: { bookId, provider: normalizedProvider } },
      update: { checkedAt },
      create: {
        bookId,
        provider: normalizedProvider,
        rating: null,
        ratingsCount: null,
        checkedAt,
      },
    });
  }

  private async recomputeWith(
    tx: Prisma.TransactionClient,
    bookId: string,
  ): Promise<RatingAggregate> {
    const rows = await tx.bookRating.findMany({
      where: { bookId, rating: { not: null } },
      orderBy: { provider: 'asc' },
    });

    let weightedSum = 0;
    let totalWeight = 0;
    let totalCount = 0;
    const providers: string[] = [];

    for (const row of rows) {
      const rating = normalizeRating(row.rating);
      if (rating == null) continue;
      const count = normalizeCount(row.ratingsCount) ?? 0;
      const weight = count > 0 ? count : 1;
      weightedSum += rating * weight;
      totalWeight += weight;
      totalCount += count;
      providers.push(row.provider);
    }

    const rating = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 100) / 100 : null;
    const ratingsCount = totalCount > 0 ? totalCount : null;
    const ratingSource =
      providers.length === 0 ? null : providers.length === 1 ? providers[0] : 'combined';

    await tx.book.update({
      where: { id: bookId },
      data: {
        rating,
        ratingCount: ratingsCount,
        ratingSource,
        ratingUpdatedAt: new Date(),
      },
    });

    return { rating, ratingCount: ratingsCount, ratingSource };
  }
}

function normalizeRating(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value < 0 || value > 5) return null;
  return value;
}

function normalizeCount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null;
  return Math.trunc(value);
}

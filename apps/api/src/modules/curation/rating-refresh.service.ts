import { ConflictException, Injectable } from '@nestjs/common';
import type { RatingRefreshState } from '@alejandria/shared';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MetadataService } from '../metadata/metadata.service';
import { BookRatingService } from './book-rating.service';

const HARDCOVER_PROVIDER = 'hardcover';
const RATING_REFRESH_CONCURRENCY = 1;
const RATING_REFRESH_DELAY_MS = 2000;
const MAX_ERRORS = 100;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

interface RefreshBookRow {
  id: string;
  title: string;
  isbn13: string;
  rating: number | null;
  ratingSource: string | null;
  ratingUpdatedAt: Date | string | null;
}

@Injectable()
export class RatingRefreshService {
  private state: RatingRefreshState = createState();

  constructor(
    private readonly prisma: PrismaService,
    private readonly metadataService: MetadataService,
    private readonly bookRatings: BookRatingService,
  ) {}

  start(limit = DEFAULT_LIMIT): RatingRefreshState {
    if (this.state.running) {
      throw new ConflictException('Ya hay una actualización de puntuaciones en curso');
    }

    this.metadataService.assertProviderAvailable(HARDCOVER_PROVIDER);
    const batchLimit = Math.min(MAX_LIMIT, Math.max(1, Math.trunc(limit || DEFAULT_LIMIT)));

    this.state = {
      ...createState(),
      running: true,
      startedAt: new Date().toISOString(),
    };

    void this.run(batchLimit);

    return this.getState();
  }

  getState(): RatingRefreshState {
    return {
      ...this.state,
      errors: [...this.state.errors],
      results: this.state.results.map((result) => ({ ...result })),
      withoutRatingResults: this.state.withoutRatingResults.map((result) => ({ ...result })),
    };
  }

  private async run(limit: number): Promise<void> {
    try {
      const books = await this.selectBooks(limit);
      this.state.total = books.length;
      const queue = [...books];

      const workers = Array.from(
        { length: Math.min(RATING_REFRESH_CONCURRENCY, Math.max(1, queue.length)) },
        async () => {
          while (queue.length > 0) {
            const book = queue.shift();
            if (!book) break;

            try {
              const detail = await this.metadataService.findProviderDetailByIsbn(
                HARDCOVER_PROVIDER,
                book.isbn13,
              );

              if (detail?.rating != null) {
                const aggregate = await this.bookRatings.applyProviderRating({
                  bookId: book.id,
                  provider: HARDCOVER_PROVIDER,
                  rating: detail.rating,
                  ratingsCount: detail.ratingCount ?? null,
                  checkedAt: new Date(),
                });
                this.state.updated += 1;
                if (aggregate.rating != null) {
                  this.state.results.push({
                    bookId: book.id,
                    title: book.title,
                    isbn13: book.isbn13,
                    rating: aggregate.rating,
                    ratingSource: aggregate.ratingSource,
                    previousRating: book.rating,
                    previousRatingSource: book.ratingSource,
                    previousRatingAt: toIsoString(book.ratingUpdatedAt),
                  });
                }
              } else {
                await this.bookRatings.markProviderChecked(book.id, HARDCOVER_PROVIDER);
                this.state.withoutRating += 1;
                this.state.withoutRatingResults.push({
                  bookId: book.id,
                  title: book.title,
                  isbn13: book.isbn13,
                });
              }
            } catch (error) {
              const message = messageOf(error);
              this.state.failed += 1;
              if (this.state.errors.length < MAX_ERRORS) {
                this.state.errors.push(`${book.title} (${book.isbn13}): ${message}`);
              }
              if (isRateLimitMessage(message)) {
                this.state.lastError = message;
                return;
              }
            } finally {
              this.state.processed += 1;
            }

            if (queue.length > 0) {
              await sleep(RATING_REFRESH_DELAY_MS);
            }
          }
        },
      );

      await Promise.all(workers);
    } catch (error) {
      this.state.lastError = messageOf(error);
    } finally {
      this.state.running = false;
      this.state.finishedAt = new Date().toISOString();
    }
  }

  private async selectBooks(limit: number): Promise<RefreshBookRow[]> {
    return this.prisma.$queryRaw<RefreshBookRow[]>(Prisma.sql`
      SELECT b.id, b.title, b.isbn13,
        b.rating, b.rating_source AS ratingSource, b.rating_updated_at AS ratingUpdatedAt
      FROM books b
      LEFT JOIN book_ratings r
        ON r.book_id = b.id AND r.provider = ${HARDCOVER_PROVIDER}
      WHERE b.isbn13 IS NOT NULL AND TRIM(b.isbn13) <> ''
      ORDER BY
        CASE WHEN r.checked_at IS NULL THEN 0 ELSE 1 END ASC,
        r.checked_at ASC,
        b.created_at ASC
      LIMIT ${limit}
    `);
  }
}

function createState(): RatingRefreshState {
  return {
    running: false,
    total: 0,
    processed: 0,
    updated: 0,
    withoutRating: 0,
    failed: 0,
    errors: [],
    results: [],
    withoutRatingResults: [],
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toIsoString(value: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isRateLimitMessage(message: string): boolean {
  const normalized = message.toLowerCase();
  return normalized.includes('limitado') || normalized.includes('429');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

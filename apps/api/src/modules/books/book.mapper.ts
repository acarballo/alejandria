import type { Prisma } from '../../generated/prisma/client';
import type { BookDetail, BookSummary } from '@alejandria/shared';

export type BookSummaryPayload = Prisma.BookGetPayload<{
  include: {
    authors: { include: { author: true } };
    series: true;
  };
}>;

export const BOOK_DETAIL_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
  tags: { include: { tag: true } },
  categories: { include: { category: true } },
} satisfies Prisma.BookInclude;

export type BookDetailPayload = Prisma.BookGetPayload<{
  include: typeof BOOK_DETAIL_INCLUDE;
}>;

export function toBookSummary(
  book: BookSummaryPayload,
  coverUrl: (hash: string) => string,
): BookSummary {
  return {
    id: book.id,
    title: book.title,
    subtitle: book.subtitle,
    authors: book.authors.map((entry) => ({
      author: { id: entry.author.id, name: entry.author.name },
      role: entry.role,
    })),
    series: book.series
      ? {
          id: book.series.id,
          name: book.series.name,
          index: book.seriesIndex != null ? Number(book.seriesIndex) : null,
        }
      : null,
    coverUrl: book.coverHash ? coverUrl(book.coverHash) : null,
  };
}

export function toBookDetail(
  book: BookDetailPayload,
  coverUrl: (hash: string) => string,
): BookDetail {
  return {
    ...toBookSummary(book, coverUrl),
    originalTitle: book.originalTitle,
    isbn13: book.isbn13,
    language: book.language,
    publisher: book.publisher,
    publishedDate: book.publishedDate ? book.publishedDate.toISOString() : null,
    description: book.description,
    pageCount: book.pageCount,
    categories: book.categories.map((entry) => ({
      id: entry.category.id,
      name: entry.category.name,
      slug: entry.category.slug,
      code: entry.category.code,
    })),
    tags: book.tags.map((entry) => ({
      id: entry.tag.id,
      name: entry.tag.name,
      slug: entry.tag.slug,
    })),
    readingStatus: null,
    readingPercentage: null,
    rating: book.rating,
    ratingCount: book.ratingCount,
    ratingSource: book.ratingSource,
  };
}

import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { CategoryStandard, type Prisma } from '../../generated/prisma/client';
import type {
  AdminCategoryDetail,
  AdminClassifiedTag,
  TagSummaryWithCount,
  ThemeCategoryAdmin,
  ThemeSyncResult,
  ThemesAdminResponse,
} from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { toBookSummary } from '../books/book.mapper';
import { slugify } from '../import/normalize';
import { StorageService } from '../storage/storage.service';
import { FALLBACK_THEME_SLUG, TAG_TO_THEME, THEME_DEFINITIONS } from './themes';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

interface ThemeTag {
  id: string;
  slug: string;
}

interface ThemeBook {
  id: string;
  tags: Array<{ tagId: string }>;
}

@Injectable()
export class ThemesService implements OnApplicationBootstrap {
  private taxonomyPromise?: Promise<Map<string, string>>;
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.ensureTaxonomy();

    const [bookCount, linkCount] = await Promise.all([
      this.prisma.book.count(),
      this.prisma.bookCategory.count(),
    ]);

    if (bookCount > 0 && linkCount === 0) {
      await this.syncAll();
    }
  }

  async getAdmin(): Promise<ThemesAdminResponse> {
    const [categories, classifiedMappings, unmappedTags, totalTags] = await Promise.all([
      this.prisma.category.findMany({
        orderBy: { name: 'asc' },
        include: { _count: { select: { books: true, tagMappings: true } } },
      }),
      this.prisma.categoryTag.findMany({
        include: {
          category: true,
          tag: { include: { _count: { select: { books: true } } } },
        },
      }),
      this.prisma.tag.findMany({
        where: { categoryMapping: { is: null } },
        orderBy: { name: 'asc' },
        include: { _count: { select: { books: true } } },
      }),
      this.prisma.tag.count(),
    ]);

    const classifiedTags = classifiedMappings
      .map(({ tag, category }): AdminClassifiedTag => ({
        id: tag.id,
        name: tag.name,
        slug: tag.slug,
        bookCount: tag._count.books,
        categoryId: category.id,
        categoryName: category.name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      categories: categories
        .map((category): ThemeCategoryAdmin => ({
          id: category.id,
          name: category.name,
          slug: category.slug,
          code: category.code,
          bookCount: category._count.books,
          tagCount: category._count.tagMappings,
        }))
        .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name)),
      classifiedTags,
      unmappedTags: unmappedTags.map((tag): TagSummaryWithCount => ({
        id: tag.id,
        name: tag.name,
        slug: tag.slug,
        bookCount: tag._count.books,
      })),
      totalTags,
      mappedTags: classifiedTags.length,
    };
  }

  async getCategoryDetail(categoryId: string): Promise<AdminCategoryDetail> {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      include: { _count: { select: { books: true, tagMappings: true } } },
    });
    if (!category) {
      throw new NotFoundException('Categoría no encontrada');
    }

    const [books, mappings] = await Promise.all([
      this.prisma.book.findMany({
        where: { categories: { some: { categoryId } } },
        orderBy: [{ sortTitle: 'asc' }, { title: 'asc' }],
        include: SUMMARY_INCLUDE,
      }),
      this.prisma.categoryTag.findMany({
        where: { categoryId },
        include: {
          tag: { include: { _count: { select: { books: true } } } },
        },
        orderBy: { tag: { name: 'asc' } },
      }),
    ]);

    return {
      category: {
        id: category.id,
        name: category.name,
        slug: category.slug,
        code: category.code,
        bookCount: category._count.books,
        tagCount: category._count.tagMappings,
      },
      books: books.map((book) => toBookSummary(book, this.coverUrl)),
      tags: mappings.map((entry) => ({
        id: entry.tag.id,
        name: entry.tag.name,
        slug: entry.tag.slug,
        bookCount: entry.tag._count.books,
      })),
    };
  }

  async syncAll(): Promise<ThemeSyncResult> {
    await this.ensureTaxonomy();
    const books = await this.prisma.book.findMany({ select: { id: true } });
    await this.recomputeBooks(books.map((book) => book.id));

    const [categories, mappedTags] = await Promise.all([
      this.prisma.category.count(),
      this.prisma.categoryTag.count(),
    ]);

    return {
      categories,
      mappedTags,
      linkedBooks: books.length,
    };
  }

  async assignMapping(tagId: string, categoryId: string): Promise<void> {
    const [tag, category] = await Promise.all([
      this.prisma.tag.findUnique({ where: { id: tagId } }),
      this.prisma.category.findUnique({ where: { id: categoryId } }),
    ]);

    if (!tag) {
      throw new NotFoundException('Etiqueta no encontrada');
    }
    if (!category) {
      throw new NotFoundException('Categoría no encontrada');
    }

    await this.prisma.categoryTag.upsert({
      where: { tagId },
      update: { categoryId },
      create: { tagId, categoryId },
    });

    const books = await this.prisma.book.findMany({
      where: { tags: { some: { tagId } } },
      select: { id: true },
    });
    await this.recomputeBooks(books.map((book) => book.id));
  }

  async createCategory(name: string, code?: string, tagId?: string): Promise<void> {
    const cleanName = name.trim();
    const slug = slugify(cleanName);

    if (!slug) {
      throw new ConflictException('El nombre de la categoría no es válido');
    }

    const [existing, tag] = await Promise.all([
      this.prisma.category.findUnique({ where: { slug } }),
      tagId ? this.prisma.tag.findUnique({ where: { id: tagId } }) : Promise.resolve(null),
    ]);

    if (existing) {
      throw new ConflictException('Ya existe una categoría con ese nombre');
    }
    if (tagId && !tag) {
      throw new NotFoundException('Etiqueta no encontrada');
    }

    const category = await this.prisma.category.create({
      data: {
        name: cleanName,
        slug,
        code: code?.trim() || null,
        standard: CategoryStandard.THEMA,
      },
    });

    if (tagId) {
      await this.assignMapping(tagId, category.id);
    }
  }

  async syncBook(bookId: string): Promise<void> {
    await this.recomputeBooks([bookId]);
  }

  async syncBooks(bookIds: string[]): Promise<void> {
    await this.recomputeBooks(bookIds);
  }

  private async ensureTaxonomy(): Promise<Map<string, string>> {
    if (!this.taxonomyPromise) {
      this.taxonomyPromise = this.createTaxonomy().catch((error) => {
        this.taxonomyPromise = undefined;
        throw error;
      });
    }

    return this.taxonomyPromise;
  }

  private async createTaxonomy(): Promise<Map<string, string>> {
    const categories = new Map<string, string>();

    for (const definition of THEME_DEFINITIONS) {
      const category = await this.prisma.category.upsert({
        where: { slug: definition.slug },
        update: {
          name: definition.name,
          code: definition.code,
          standard: CategoryStandard.THEMA,
        },
        create: {
          name: definition.name,
          slug: definition.slug,
          code: definition.code,
          standard: CategoryStandard.THEMA,
        },
      });
      categories.set(definition.slug, category.id);
    }

    return categories;
  }

  private async recomputeBooks(bookIds: string[]): Promise<void> {
    if (bookIds.length === 0) {
      return;
    }

    const categoryIds = await this.ensureTaxonomy();
    const books = await this.prisma.book.findMany({
      where: { id: { in: bookIds } },
      select: {
        id: true,
        tags: {
          select: {
            tagId: true,
            tag: { select: { slug: true } },
          },
        },
      },
    });

    const tagsById = new Map<string, ThemeTag>();
    for (const book of books) {
      for (const entry of book.tags) {
        tagsById.set(entry.tagId, { id: entry.tagId, slug: entry.tag.slug });
      }
    }

    const tags = [...tagsById.values()];
    await this.ensureDefaultMappings(tags, categoryIds);

    const mappings = await this.prisma.categoryTag.findMany({
      where: { tagId: { in: tags.map((tag) => tag.id) } },
      select: { tagId: true, categoryId: true },
    });
    const categoryByTag = new Map(mappings.map((entry) => [entry.tagId, entry.categoryId]));
    const fallbackId = categoryIds.get(FALLBACK_THEME_SLUG);

    if (!fallbackId) {
      throw new Error('Falta la categoría de respaldo');
    }

    const bookLinks: ThemeBook[] = books.map((book) => ({
      id: book.id,
      tags: book.tags.map((entry) => ({ tagId: entry.tagId })),
    }));
    const links = this.buildLinks(bookLinks, categoryByTag, fallbackId);

    await this.prisma.$transaction([
      this.prisma.bookCategory.deleteMany({ where: { bookId: { in: bookIds } } }),
      this.prisma.bookCategory.createMany({ data: links, skipDuplicates: true }),
    ]);
  }

  private async ensureDefaultMappings(
    tags: ThemeTag[],
    categoryIds: Map<string, string>,
  ): Promise<void> {
    if (tags.length === 0) {
      return;
    }

    const existing = await this.prisma.categoryTag.findMany({
      where: { tagId: { in: tags.map((tag) => tag.id) } },
      select: { tagId: true },
    });
    const mapped = new Set(existing.map((entry) => entry.tagId));
    const data: Array<{ tagId: string; categoryId: string }> = [];

    for (const tag of tags) {
      if (mapped.has(tag.id)) {
        continue;
      }

      const definition = TAG_TO_THEME.get(tag.slug);
      const categoryId = definition ? categoryIds.get(definition.slug) : undefined;
      if (categoryId) {
        data.push({ tagId: tag.id, categoryId });
      }
    }

    if (data.length > 0) {
      await this.prisma.categoryTag.createMany({ data, skipDuplicates: true });
    }
  }

  private buildLinks(
    books: ThemeBook[],
    categoryByTag: Map<string, string>,
    fallbackId: string,
  ): Array<{ bookId: string; categoryId: string }> {
    const links: Array<{ bookId: string; categoryId: string }> = [];

    for (const book of books) {
      const categoryIds = new Set<string>();

      for (const tag of book.tags) {
        const categoryId = categoryByTag.get(tag.tagId);
        if (categoryId) {
          categoryIds.add(categoryId);
        }
      }

      if (categoryIds.size === 0) {
        categoryIds.add(fallbackId);
      }

      for (const categoryId of categoryIds) {
        links.push({ bookId: book.id, categoryId });
      }
    }

    return links;
  }
}

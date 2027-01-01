import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorRole, Prisma, type Author } from '../../generated/prisma/client';
import type {
  AdminOverview,
  AuthorIssueGroup,
  AuthorIssuesResponse,
  AuthorSummaryWithCount,
  BookCoverUploadResult,
  BookDeletionResult,
  BookLocation,
  BookIssueGroup,
  BookIssueItem,
  BookIssueKind,
  BookIssuesResponse,
  BookMetadataImportResult,
  MetadataImportField,
  SeriesDeletionResult,
  SeriesGapGroup,
  SeriesIssuesResponse,
} from '@alejandria/shared';
import { copyFile, lstat, mkdir, readdir, realpath, rmdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PrismaService } from '../../prisma/prisma.service';
import { buildMetadataOpf } from '../import/epub/opf-writer';
import {
  authorIdentityKeys,
  isInvertedAuthorName,
  normalizeAuthorDisplayName,
  normalizeName,
  titleSort,
} from '../import/normalize';
import { buildBookSegments } from '../storage/naming';
import { StorageService } from '../storage/storage.service';
import { MergeAuthorsDto } from './dto/merge-authors.dto';
import { UpdateAuthorDto } from './dto/update-author.dto';
import { UpdateBookAuthorsDto, type BookAuthorInputDto } from './dto/update-book-authors.dto';
import { UpdateBookDto } from './dto/update-book.dto';
import { normalizeStoredLanguage } from '../books/language';
import { MetadataService } from '../metadata/metadata.service';
import { describeLanguageIssue, suggestLanguageCorrection } from './language-issue';
import { ImportBookMetadataDto } from './dto/import-book-metadata.dto';
import { BookRatingService } from './book-rating.service';

const COMBINED_PATTERN = /\s(?:y|e|and|&)\s|&/i;

const BOOK_ISSUE_LABELS: Record<BookIssueKind, string> = {
  'missing-cover': 'Sin portada',
  'missing-isbn': 'Sin ISBN',
  'missing-description': 'Sin descripción',
  'language-mismatch': 'Idioma no coincide',
  'multiple-authors': 'Varios autores',
  'combined-author': 'Autor combinado',
  'non-canonical-path': 'Ruta no canónica',
};

const BOOK_ISSUE_ORDER: BookIssueKind[] = [
  'missing-cover',
  'missing-isbn',
  'missing-description',
  'language-mismatch',
  'multiple-authors',
  'combined-author',
  'non-canonical-path',
];

type BookWithRelations = Prisma.BookGetPayload<{
  include: {
    authors: { include: { author: true } };
    series: true;
    tags: { include: { tag: true } };
  };
}>;

@Injectable()
export class CurationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly metadataService: MetadataService,
    private readonly bookRatings: BookRatingService,
  ) {}

  async overview(): Promise<AdminOverview> {
    const [users, books, authors, series, categories, authorIssues, seriesIssues, bookIssues] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.book.count(),
        this.prisma.author.count({ where: { mergedIntoId: null } }),
        this.prisma.series.count(),
        this.prisma.category.count(),
        this.authorIssues(),
        this.seriesIssues(),
        this.bookIssues(),
      ]);

    const byKind = Object.fromEntries(
      BOOK_ISSUE_ORDER.map((kind) => [
        kind,
        bookIssues.groups.find((group) => group.kind === kind)?.count ?? 0,
      ]),
    ) as Record<BookIssueKind, number>;

    return {
      users,
      books,
      authors,
      series,
      categories,
      authorIssues: {
        variants: authorIssues.variants.length,
        combined: authorIssues.combined.length,
      },
      bookIssues: {
        total: Object.values(byKind).reduce((total, count) => total + count, 0),
        byKind,
      },
      seriesIssues: {
        gaps: seriesIssues.gaps.length,
      },
      pendingImports: bookIssues.failedImports.length,
    };
  }

  async deleteSeries(id: string): Promise<SeriesDeletionResult> {
    const series = await this.prisma.series.findUnique({
      where: { id },
      include: {
        books: { select: { id: true, title: true }, orderBy: { sortTitle: 'asc' } },
      },
    });
    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.book.updateMany({
        where: { seriesId: id },
        data: { seriesId: null, seriesIndex: null },
      });
      await tx.series.delete({ where: { id } });
    });

    const warnings: string[] = [];
    let sidecarsUpdated = 0;
    for (const book of series.books) {
      try {
        await this.regenerateSidecars(book.id);
        sidecarsUpdated += 1;
      } catch (error) {
        warnings.push(`${book.title}: ${messageOf(error)}`);
      }
    }

    return {
      seriesId: series.id,
      seriesName: series.name,
      bookCount: series.books.length,
      sidecarsUpdated,
      warnings,
    };
  }

  async seriesIssues(): Promise<SeriesIssuesResponse> {
    const series = await this.prisma.series.findMany({
      include: {
        books: { select: { id: true, title: true, seriesIndex: true } },
      },
    });

    const gaps: SeriesGapGroup[] = [];
    for (const entry of series) {
      const present = new Set<number>();
      for (const book of entry.books) {
        if (book.seriesIndex == null) continue;
        const value = Number(book.seriesIndex);
        if (Number.isInteger(value) && value > 0) {
          present.add(value);
        }
      }

      if (present.size === 0) continue;

      const presentIndexes = [...present].sort((a, b) => a - b);
      const maxIndex = presentIndexes[presentIndexes.length - 1];
      if (maxIndex == null) continue;
      const missingIndexes: number[] = [];
      for (let index = 1; index <= maxIndex; index += 1) {
        if (!present.has(index)) missingIndexes.push(index);
      }
      if (missingIndexes.length === 0) continue;

      gaps.push({
        seriesId: entry.id,
        seriesName: entry.name,
        bookCount: entry.books.length,
        maxIndex,
        presentIndexes,
        missingIndexes,
      });
    }

    gaps.sort(
      (a, b) =>
        b.missingIndexes.length - a.missingIndexes.length ||
        a.seriesName.localeCompare(b.seriesName, 'es', { sensitivity: 'base' }),
    );

    return { gaps };
  }

  async authorIssues(): Promise<AuthorIssuesResponse> {
    const authors = await this.prisma.author.findMany({
      where: { mergedIntoId: null },
      include: { _count: { select: { books: true } } },
      orderBy: { name: 'asc' },
    });

    const summaries: AuthorSummaryWithCount[] = authors.map((author) => ({
      id: author.id,
      name: author.name,
      sortName: author.sortName,
      bookCount: author._count.books,
    }));

    const groups = new Map<string, AuthorSummaryWithCount[]>();
    for (const author of summaries) {
      if (author.bookCount === 0) continue;
      const key = looseKey(author.name);
      if (!key) continue;

      const list = groups.get(key) ?? [];
      list.push(author);
      groups.set(key, list);
    }

    const variants: AuthorIssueGroup[] = [...groups.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([key, list]): AuthorIssueGroup => ({
        key,
        reason: 'variant',
        authors: [...list].sort(compareAuthorVariants),
      }))
      .sort(
        (a, b) =>
          b.authors.length - a.authors.length || a.authors[0].name.localeCompare(b.authors[0].name),
      );

    const combined: AuthorIssueGroup[] = summaries
      .filter((author) => author.bookCount > 0 && COMBINED_PATTERN.test(author.name))
      .map((author): AuthorIssueGroup => ({
        key: `combined:${author.id}`,
        reason: 'combined',
        authors: [author],
      }));

    return { variants, combined };
  }

  async mergeAuthors(targetId: string, dto: MergeAuthorsDto): Promise<AuthorSummaryWithCount> {
    const target = await this.prisma.author.findUnique({ where: { id: targetId } });
    if (!target) {
      throw new NotFoundException('Autor no encontrado');
    }
    if (target.mergedIntoId) {
      throw new BadRequestException('El autor destino ya está fusionado en otro');
    }

    const sources = [...new Set(dto.sourceAuthorIds)].filter((id) => id !== targetId);
    if (sources.length === 0) {
      throw new BadRequestException('No hay autores que fusionar');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const sourceId of sources) {
        const source = await tx.author.findUnique({ where: { id: sourceId } });
        if (!source || source.mergedIntoId) continue;

        const links = await tx.bookAuthor.findMany({ where: { authorId: sourceId } });
        for (const link of links) {
          const existing = await tx.bookAuthor.findUnique({
            where: {
              bookId_authorId_role: {
                bookId: link.bookId,
                authorId: targetId,
                role: link.role,
              },
            },
          });

          await tx.bookAuthor.delete({
            where: {
              bookId_authorId_role: {
                bookId: link.bookId,
                authorId: sourceId,
                role: link.role,
              },
            },
          });

          if (!existing) {
            await tx.bookAuthor.create({
              data: {
                bookId: link.bookId,
                authorId: targetId,
                role: link.role,
                position: link.position,
              },
            });
          }
        }

        await tx.author.update({
          where: { id: sourceId },
          data: { mergedIntoId: targetId },
        });
      }
    });

    return this.summary(targetId);
  }

  async updateAuthor(id: string, dto: UpdateAuthorDto): Promise<AuthorSummaryWithCount> {
    const author = await this.prisma.author.findUnique({ where: { id } });
    if (!author) {
      throw new NotFoundException('Autor no encontrado');
    }
    if (author.mergedIntoId) {
      throw new BadRequestException('El autor está fusionado en otro; edita el autor canónico');
    }

    const name = dto.name?.trim();
    const sortName = dto.sortName?.trim();
    if (dto.name !== undefined && !name) {
      throw new BadRequestException('El nombre no puede estar vacío');
    }

    await this.prisma.author.update({
      where: { id },
      data: {
        name: name || undefined,
        sortName: sortName || undefined,
        ...(dto.bio !== undefined ? { bio: dto.bio?.trim() || null } : {}),
        ...(dto.externalUrl !== undefined ? { externalUrl: dto.externalUrl?.trim() || null } : {}),
      },
    });

    return this.summary(id);
  }

  async bookIssues(): Promise<BookIssuesResponse> {
    const books = await this.prisma.book.findMany({
      include: {
        authors: { orderBy: { position: 'asc' }, include: { author: true } },
        series: true,
        tags: { include: { tag: true } },
      },
      orderBy: { sortTitle: 'asc' },
    });

    const buckets = new Map<BookIssueKind, BookIssueItem[]>();
    const add = (kind: BookIssueKind, item: BookIssueItem): void => {
      const list = buckets.get(kind) ?? [];
      list.push(item);
      buckets.set(kind, list);
    };

    for (const book of books) {
      const authors = book.authors.map((entry) => ({
        id: entry.author.id,
        name: entry.author.name,
      }));
      const base: BookIssueItem = {
        id: book.id,
        title: book.title,
        authors,
        filePath: book.filePath,
        language: book.language,
        publishedDate: book.publishedDate?.toISOString() ?? null,
        coverUrl: book.coverHash ? this.storage.coverUrl(book.coverHash, 'sm') : null,
      };

      if (!book.coverHash) add('missing-cover', base);
      if (!book.isbn13) add('missing-isbn', base);
      if (!book.description) add('missing-description', base);

      const languageInput = {
        storedLanguage: book.language,
        declaredLanguage: book.declaredLanguage,
        detectedLanguage: book.detectedLanguage,
        languageConfidence: book.languageConfidence,
        languageCheckedAt: book.languageCheckedAt,
      };
      const languageDetail = describeLanguageIssue(languageInput);
      if (languageDetail) {
        const suggestion = suggestLanguageCorrection(languageInput);
        add('language-mismatch', {
          ...base,
          detail: languageDetail,
          suggestedLanguage: suggestion?.language ?? null,
          suggestedLanguageSource: suggestion?.source ?? null,
        });
      }

      const authorLinks = book.authors.filter((entry) => entry.role === 'AUTHOR');
      if (authorLinks.length > 1) {
        add('multiple-authors', {
          ...base,
          detail: authorLinks.map((entry) => entry.author.name).join(', '),
        });
      }

      const primary = authorLinks[0] ?? book.authors[0];
      if (primary && COMBINED_PATTERN.test(primary.author.name)) {
        add('combined-author', { ...base, detail: primary.author.name });
      }

      if (!this.isCanonicalPath(book)) {
        add('non-canonical-path', base);
      }
    }

    const groups: BookIssueGroup[] = BOOK_ISSUE_ORDER.filter(
      (kind) => (buckets.get(kind)?.length ?? 0) > 0,
    ).map((kind) => {
      const items = buckets.get(kind) ?? [];
      return {
        kind,
        label: BOOK_ISSUE_LABELS[kind],
        count: items.length,
        items: items.slice(0, 100),
      };
    });

    const bookPaths = new Set(books.map((book) => pathKey(book.filePath)));

    const failedJobs = await this.prisma.importJob.findMany({
      where: { status: 'FAILED' },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const latestByPath = new Map<string, (typeof failedJobs)[number]>();
    for (const job of failedJobs) {
      const key = pathKey(job.path);
      if (!latestByPath.has(key)) {
        latestByPath.set(key, job);
      }
    }

    const failedImports: BookIssuesResponse['failedImports'] = [];
    for (const job of latestByPath.values()) {
      if (failedImports.length >= 100) break;
      if (bookPaths.has(pathKey(job.path))) continue;
      if (!(await this.storage.pathExists(job.path))) continue;

      failedImports.push({
        id: job.id,
        path: job.path,
        message: job.message,
        createdAt: job.createdAt.toISOString(),
      });
    }

    return { groups, failedImports };
  }

  async updateBook(id: string, dto: UpdateBookDto): Promise<void> {
    const book = await this.prisma.book.findUnique({ where: { id } });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const data: Prisma.BookUpdateInput = {};

    if (dto.title !== undefined) {
      const title = dto.title.trim();
      if (!title) {
        throw new BadRequestException('El título no puede estar vacío');
      }
      data.title = title;
      data.sortTitle = titleSort(title);
    }
    if (dto.subtitle !== undefined) data.subtitle = clean(dto.subtitle);
    if (dto.originalTitle !== undefined) data.originalTitle = clean(dto.originalTitle);
    if (dto.isbn13 !== undefined) data.isbn13 = clean(dto.isbn13);
    if (dto.language !== undefined) data.language = normalizeStoredLanguage(dto.language);
    if (dto.publisher !== undefined) data.publisher = clean(dto.publisher);
    if (dto.description !== undefined) data.description = clean(dto.description);
    if (dto.pageCount !== undefined) data.pageCount = dto.pageCount ?? null;

    if (dto.publishedDate !== undefined) {
      if (!dto.publishedDate) {
        data.publishedDate = null;
      } else {
        const date = new Date(dto.publishedDate);
        if (Number.isNaN(date.getTime())) {
          throw new BadRequestException('Fecha no válida');
        }
        data.publishedDate = date;
      }
    }

    let seriesDisconnected = false;

    if (dto.seriesId !== undefined || dto.seriesName !== undefined) {
      const seriesId = clean(dto.seriesId);
      const name = clean(dto.seriesName);

      if (seriesId) {
        const series = await this.prisma.series.findUnique({
          where: { id: seriesId },
          select: { id: true },
        });
        if (!series) {
          throw new NotFoundException('Serie no encontrada');
        }
        data.series = { connect: { id: series.id } };
      } else if (name) {
        const series = await this.resolveOrCreateSeries(name);
        data.series = { connect: { id: series.id } };
      } else {
        data.series = { disconnect: true };
        data.seriesIndex = null;
        seriesDisconnected = true;
      }
    }

    if (!seriesDisconnected && dto.seriesIndex !== undefined) {
      data.seriesIndex = dto.seriesIndex ?? null;
    }

    await this.prisma.book.update({ where: { id }, data });
    await this.regenerateSidecars(id);
  }

  async uploadBookCover(id: string, buffer: Buffer): Promise<BookCoverUploadResult> {
    if (!buffer?.length) {
      throw new BadRequestException('El archivo de imagen está vacío');
    }

    const book = await this.prisma.book.findUnique({
      where: { id },
      select: { id: true, filePath: true, coverHash: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    let metadata: sharp.Metadata;
    try {
      metadata = await sharp(buffer, { failOn: 'error' }).metadata();
    } catch {
      throw new BadRequestException('El archivo no es una imagen válida');
    }

    const allowed = ['jpeg', 'png', 'webp'];
    if (!metadata.format || !allowed.includes(metadata.format)) {
      throw new BadRequestException('Formato de imagen no permitido. Usa JPEG, PNG o WebP.');
    }
    if (!metadata.width || !metadata.height) {
      throw new BadRequestException('La imagen no tiene unas dimensiones válidas');
    }

    let processed: Buffer;
    try {
      processed = await sharp(buffer, { failOn: 'error' })
        .rotate()
        .jpeg({ quality: 85 })
        .toBuffer();
    } catch {
      throw new BadRequestException('No se pudo procesar la imagen');
    }

    const processedMetadata = await sharp(processed).metadata();
    const coverHash = this.storage.sha256Buffer(processed);
    const directory = path.dirname(book.filePath);
    if (!(await this.storage.pathExists(directory))) {
      throw new BadRequestException('La carpeta del libro no existe');
    }

    try {
      const currentCover = path.join(directory, 'cover.jpg');
      if (await this.storage.pathExists(currentCover)) {
        const backupDir = path.join(path.dirname(this.storage.libraryDir), 'backups', 'covers');
        await mkdir(backupDir, { recursive: true });
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        await copyFile(currentCover, path.join(backupDir, `${timestamp}-${book.id}.jpg`));
      }
    } catch {
      // La copia de seguridad no debe bloquear la subida de la portada.
    }

    await this.storage.writeCoverVariants(processed, coverHash);
    const wroteCover = await this.storage.writeCoverJpegFromBuffer(processed, directory);
    if (!wroteCover) {
      throw new BadRequestException('No se pudo escribir la portada en la carpeta del libro');
    }

    await this.prisma.book.update({
      where: { id },
      data: { coverHash },
    });

    if (book.coverHash && book.coverHash !== coverHash) {
      const shared = await this.prisma.book.count({
        where: { coverHash: book.coverHash, id: { not: id } },
      });
      if (shared === 0) {
        const coverDir = path.resolve(this.storage.coverDir);
        for (const suffix of ['sm', 'md']) {
          const target = path.resolve(coverDir, `${book.coverHash}-${suffix}.webp`);
          if (isPathInside(coverDir, target)) {
            await unlink(target).catch(() => {});
          }
        }
      }
    }

    return {
      bookId: book.id,
      coverHash,
      coverUrl: this.storage.coverUrl(coverHash, 'sm'),
      width: processedMetadata.width ?? null,
      height: processedMetadata.height ?? null,
      format: 'jpeg',
      bytes: processed.length,
    };
  }

  async getBookLocation(id: string): Promise<BookLocation> {
    const book = await this.prisma.book.findUnique({
      where: { id },
      select: { id: true, filePath: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }
    return {
      bookId: book.id,
      filePath: book.filePath,
      directory: path.dirname(book.filePath),
    };
  }

  async getBookCoverFile(
    id: string,
    variant: 'full' | 'preview',
  ): Promise<{ filePath: string; mimeType: string }> {
    const book = await this.prisma.book.findUnique({
      where: { id },
      select: { id: true, filePath: true, coverHash: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const cover = await this.storage.findBookCoverFile(book, variant);
    if (!cover) {
      throw new NotFoundException('El libro no tiene portada');
    }
    return { filePath: cover.path, mimeType: cover.mimeType };
  }

  async importBookMetadata(
    id: string,
    dto: ImportBookMetadataDto,
  ): Promise<BookMetadataImportResult> {
    const book = await this.prisma.book.findUnique({
      where: { id },
      select: { id: true, filePath: true, fileSha256: true, coverHash: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const detail = await this.metadataService.bookDetailForImport(id, dto.provider);
    const fields = detail.fields;
    const appliedFields: MetadataImportField[] = [];
    const warnings: string[] = [];
    const data: Prisma.BookUpdateInput = {};
    let authorsToApply: string[] | null = null;
    let coverUrl: string | null = null;
    let ratingValue: number | null | undefined;
    let ratingCountValue: number | null | undefined;
    const ratingFields: MetadataImportField[] = [];

    for (const field of dto.fields) {
      switch (field) {
        case 'title': {
          const value = clean(fields.title);
          if (!value) {
            warnings.push('El proveedor no proporcionó un título válido.');
            break;
          }
          data.title = value;
          data.sortTitle = titleSort(value);
          appliedFields.push(field);
          break;
        }
        case 'subtitle': {
          const value = clean(fields.subtitle);
          if (value === null) {
            warnings.push('El proveedor no proporcionó subtítulo.');
            break;
          }
          data.subtitle = value;
          appliedFields.push(field);
          break;
        }
        case 'originalTitle': {
          const value = clean(fields.originalTitle);
          if (value === null) {
            warnings.push('El proveedor no proporcionó título original.');
            break;
          }
          data.originalTitle = value;
          appliedFields.push(field);
          break;
        }
        case 'authors': {
          const names = (fields.authors ?? []).map((name) => name.trim()).filter(Boolean);
          if (names.length === 0) {
            warnings.push('El proveedor no proporcionó autores.');
            break;
          }
          authorsToApply = names;
          break;
        }
        case 'seriesName': {
          const name = clean(fields.seriesName);
          if (!name) {
            warnings.push('El proveedor no proporcionó serie.');
            break;
          }
          const series = await this.resolveOrCreateSeries(name);
          data.series = { connect: { id: series.id } };
          appliedFields.push(field);
          break;
        }
        case 'seriesIndex': {
          if (fields.seriesIndex == null) {
            warnings.push('El proveedor no proporcionó número de serie.');
            break;
          }
          data.seriesIndex = fields.seriesIndex;
          appliedFields.push(field);
          break;
        }
        case 'publisher': {
          const value = clean(fields.publisher);
          if (value === null) {
            warnings.push('El proveedor no proporcionó editorial.');
            break;
          }
          data.publisher = value;
          appliedFields.push(field);
          break;
        }
        case 'publishedDate': {
          if (!fields.publishedDate) {
            warnings.push('El proveedor no proporcionó fecha de publicación.');
            break;
          }
          const date = new Date(fields.publishedDate);
          if (Number.isNaN(date.getTime())) {
            warnings.push('La fecha de publicación del proveedor no es válida.');
            break;
          }
          data.publishedDate = date;
          appliedFields.push(field);
          break;
        }
        case 'pageCount': {
          if (fields.pageCount == null || fields.pageCount < 0) {
            warnings.push('El proveedor no proporcionó un número de páginas válido.');
            break;
          }
          data.pageCount = Math.trunc(fields.pageCount);
          appliedFields.push(field);
          break;
        }
        case 'language': {
          const language = normalizeStoredLanguage(fields.language);
          if (!language) {
            warnings.push('El proveedor no proporcionó idioma.');
            break;
          }
          data.language = language;
          appliedFields.push(field);
          break;
        }
        case 'description': {
          const value = clean(fields.description);
          if (value === null) {
            warnings.push('El proveedor no proporcionó sinopsis.');
            break;
          }
          data.description = value;
          appliedFields.push(field);
          break;
        }
        case 'rating': {
          if (
            fields.rating == null ||
            !Number.isFinite(fields.rating) ||
            fields.rating < 0 ||
            fields.rating > 5
          ) {
            warnings.push('El proveedor no proporcionó una puntuación válida.');
            break;
          }
          ratingValue = fields.rating;
          ratingFields.push(field);
          break;
        }
        case 'ratingCount': {
          if (
            fields.ratingCount == null ||
            !Number.isFinite(fields.ratingCount) ||
            fields.ratingCount < 0
          ) {
            warnings.push('El proveedor no proporcionó número de valoraciones.');
            break;
          }
          ratingCountValue = Math.trunc(fields.ratingCount);
          ratingFields.push(field);
          break;
        }
        case 'coverUrl': {
          coverUrl = fields.coverUrl?.trim() || null;
          if (!coverUrl) {
            warnings.push('El proveedor no proporcionó portada.');
          }
          break;
        }
      }
    }

    if (Object.keys(data).length > 0) {
      await this.prisma.book.update({ where: { id }, data });
    }

    let ratingApplied = false;
    if (ratingFields.length > 0) {
      try {
        const existing = await this.prisma.bookRating.findUnique({
          where: { bookId_provider: { bookId: id, provider: dto.provider } },
        });
        await this.bookRatings.applyProviderRating({
          bookId: id,
          provider: dto.provider,
          rating: ratingValue !== undefined ? ratingValue : (existing?.rating ?? null),
          ratingsCount:
            ratingCountValue !== undefined ? ratingCountValue : (existing?.ratingsCount ?? null),
        });
        appliedFields.push(...ratingFields);
        ratingApplied = true;
      } catch (error) {
        warnings.push(`No se pudo actualizar la puntuación: ${messageOf(error)}`);
      }
    }

    let coverApplied = false;
    if (coverUrl) {
      try {
        const coverKey = await this.importCover({
          filePath: book.filePath,
          fileSha256: book.fileSha256,
          coverHash: book.coverHash,
          coverUrl,
        });
        await this.prisma.book.update({ where: { id }, data: { coverHash: coverKey } });
        appliedFields.push('coverUrl');
        coverApplied = true;
      } catch (error) {
        warnings.push(`No se pudo importar la portada: ${messageOf(error)}`);
      }
    }

    let authorsApplied = false;
    if (authorsToApply) {
      try {
        await this.updateBookAuthors(id, {
          authors: authorsToApply.map((name, index) => ({ name, role: 'AUTHOR', position: index })),
        });
        appliedFields.push('authors');
        authorsApplied = true;
      } catch (error) {
        warnings.push(`No se pudieron actualizar los autores: ${messageOf(error)}`);
      }
    }

    if (!authorsApplied && (Object.keys(data).length > 0 || ratingApplied || coverApplied)) {
      try {
        await this.regenerateSidecars(id);
      } catch (error) {
        warnings.push(`No se pudo regenerar metadata.opf: ${messageOf(error)}`);
      }
    }

    this.metadataService.invalidateBook(id);
    return { bookId: id, appliedFields, warnings };
  }

  async deleteBook(id: string): Promise<BookDeletionResult> {
    const book = await this.prisma.book.findUnique({
      where: { id },
      select: { id: true, title: true, filePath: true, coverHash: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const libraryDir = path.resolve(this.storage.libraryDir);
    const bookFile = path.resolve(book.filePath);
    if (!isPathInside(libraryDir, bookFile)) {
      throw new BadRequestException('La ruta del libro está fuera de la biblioteca');
    }

    const bookDir = path.dirname(bookFile);
    const libraryRealDir = await realpath(libraryDir).catch(() => libraryDir);
    const bookDirReal = await realpath(bookDir).catch(() => null);
    if (bookDirReal && !isSameOrInside(libraryRealDir, bookDirReal)) {
      throw new BadRequestException('La carpeta del libro apunta fuera de la biblioteca');
    }

    const dedicatedDir = path.resolve(bookDir) !== libraryDir;
    const coverHash = book.coverHash;
    const sharedCover = coverHash
      ? (await this.prisma.book.count({ where: { coverHash, id: { not: book.id } } })) > 0
      : false;

    await this.prisma.book.delete({ where: { id } });

    const result: BookDeletionResult = {
      bookId: book.id,
      title: book.title,
      removedFiles: [],
      removedCoverFiles: [],
      removedDirectory: null,
      warnings: [],
    };

    try {
      await this.removeBookStorage({
        bookFile,
        bookDir,
        dedicatedDir,
        coverHash,
        sharedCover,
        result,
      });
    } catch (error) {
      result.warnings.push(`No se pudieron eliminar los archivos del libro: ${messageOf(error)}`);
    }

    return result;
  }

  async updateBookAuthors(bookId: string, dto: UpdateBookAuthorsDto): Promise<void> {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    await this.prisma.$transaction(async (tx) => {
      const resolved = new Map<string, { authorId: string; role: AuthorRole; position: number }>();
      let index = 0;

      for (const input of dto.authors) {
        const author = await this.resolveAuthor(input, tx);
        const role = input.role ?? 'AUTHOR';
        const key = `${author.id}:${role}`;

        if (!resolved.has(key)) {
          resolved.set(key, {
            authorId: author.id,
            role,
            position: input.position ?? index,
          });
        }
        index += 1;
      }

      await tx.bookAuthor.deleteMany({ where: { bookId } });
      await tx.bookAuthor.createMany({
        data: [...resolved.values()].map((entry) => ({ bookId, ...entry })),
      });
    });

    await this.regenerateSidecars(bookId);
  }

  private async resolveAuthor(
    input: BookAuthorInputDto,
    db: Pick<Prisma.TransactionClient, 'author'> = this.prisma,
  ): Promise<Author> {
    let author: Author | null;

    if (input.authorId) {
      author = await db.author.findUnique({ where: { id: input.authorId } });
      if (!author) {
        throw new NotFoundException(`Autor no encontrado: ${input.authorId}`);
      }
    } else if (input.name?.trim()) {
      const rawName = input.name.trim();
      const identityKeys = authorIdentityKeys(rawName);
      if (identityKeys.length === 0) {
        throw new BadRequestException('Nombre de autor no válido');
      }
      author = await this.resolveOrCreateAuthor(
        identityKeys,
        normalizeAuthorDisplayName(rawName),
        db,
      );
    } else {
      throw new BadRequestException('Cada autor necesita authorId o name');
    }

    if (author.mergedIntoId) {
      const canonical = await db.author.findUnique({
        where: { id: author.mergedIntoId },
      });
      if (canonical) {
        author = canonical;
      }
    }

    return author;
  }

  private async resolveOrCreateAuthor(
    identityKeys: string[],
    name: string,
    db: Pick<Prisma.TransactionClient, 'author'> = this.prisma,
  ): Promise<Author> {
    const existing = await db.author.findFirst({
      where: { normalizedKey: { in: identityKeys } },
      orderBy: { createdAt: 'asc' },
    });
    if (existing) return existing;

    const normalizedKey = identityKeys[0];
    try {
      return await db.author.create({
        data: { name, sortName: name, normalizedKey },
      });
    } catch (error) {
      if (isUniqueConstraint(error)) {
        const byKey = await db.author.findUnique({ where: { normalizedKey } });
        if (byKey) return byKey;
        const retry = await db.author.findFirst({
          where: { normalizedKey: { in: identityKeys } },
          orderBy: { createdAt: 'asc' },
        });
        if (retry) return retry;
      }
      throw error;
    }
  }

  private async resolveOrCreateSeries(name: string): Promise<{ id: string }> {
    try {
      return await this.prisma.series.upsert({
        where: { name },
        update: {},
        create: { name, sortName: titleSort(name) },
      });
    } catch (error) {
      if (isUniqueConstraint(error)) {
        const existing = await this.prisma.series.findUnique({ where: { name } });
        if (existing) return existing;
      }
      throw error;
    }
  }

  private async importCover(input: {
    filePath: string;
    fileSha256: string;
    coverHash: string | null;
    coverUrl: string;
  }): Promise<string> {
    const url = new URL(input.coverUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('La URL de la portada no es válida');
    }

    const response = await fetch(url, {
      headers: { 'User-Agent': 'Alejandria/0.1 (self-hosted library)' },
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      throw new Error(`El proveedor respondió ${response.status} al descargar la portada`);
    }
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType && !contentType.startsWith('image/')) {
      throw new Error('La respuesta del proveedor no es una imagen');
    }
    const maxBytes = 10 * 1024 * 1024;
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > maxBytes) {
      throw new Error('La portada supera el tamaño máximo permitido');
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) {
      throw new Error('La portada supera el tamaño máximo permitido');
    }

    const coverKey = input.coverHash ?? input.fileSha256;
    await this.storage.writeCoverVariants(buffer, coverKey);
    const directory = path.dirname(input.filePath);
    if (await this.storage.pathExists(directory)) {
      await this.storage.writeCoverJpegFromHash(coverKey, directory);
    }
    return coverKey;
  }

  private async removeBookStorage(input: {
    bookFile: string;
    bookDir: string;
    dedicatedDir: boolean;
    coverHash: string | null;
    sharedCover: boolean;
    result: BookDeletionResult;
  }): Promise<void> {
    const { bookFile, bookDir, dedicatedDir, coverHash, sharedCover, result } = input;

    await this.unlinkBookFile(bookFile, true, result);

    if (dedicatedDir) {
      for (const name of ['metadata.opf', 'cover.jpg', 'cover.jpeg', 'cover.png']) {
        await this.unlinkBookFile(path.join(bookDir, name), false, result);
      }
      await this.removeBookDirectory(bookDir, result);
    }

    if (!coverHash || sharedCover) return;

    const coverDir = path.resolve(this.storage.coverDir);
    for (const suffix of ['sm', 'md']) {
      const target = path.resolve(path.join(coverDir, `${coverHash}-${suffix}.webp`));
      if (!isPathInside(coverDir, target)) {
        result.warnings.push(`No se eliminó una portada con ruta no válida: ${target}`);
        continue;
      }
      await this.unlinkCoverFile(target, result);
    }
  }

  private async unlinkBookFile(
    target: string,
    main: boolean,
    result: BookDeletionResult,
  ): Promise<void> {
    try {
      await unlink(target);
      result.removedFiles.push(target);
    } catch (error) {
      if (isEnoent(error)) {
        if (main) result.warnings.push(`El EPUB ya no existía: ${target}`);
        return;
      }
      result.warnings.push(`No se pudo eliminar ${target}: ${messageOf(error)}`);
    }
  }

  private async unlinkCoverFile(target: string, result: BookDeletionResult): Promise<void> {
    try {
      await unlink(target);
      result.removedCoverFiles.push(target);
    } catch (error) {
      if (!isEnoent(error)) {
        result.warnings.push(`No se pudo eliminar la portada ${target}: ${messageOf(error)}`);
      }
    }
  }

  private async removeBookDirectory(bookDir: string, result: BookDeletionResult): Promise<void> {
    try {
      const info = await lstat(bookDir);
      if (info.isSymbolicLink()) {
        result.warnings.push(`No se eliminó ${bookDir}: es un enlace simbólico.`);
        return;
      }
      if (!info.isDirectory()) {
        result.warnings.push(`No se eliminó ${bookDir}: no es un directorio.`);
        return;
      }

      const entries = await readdir(bookDir);
      if (entries.length === 0) {
        await rmdir(bookDir);
        result.removedDirectory = bookDir;
        return;
      }

      const visible = entries.slice(0, 8).join(', ');
      const extra = entries.length > 8 ? ` y ${entries.length - 8} más` : '';
      result.warnings.push(
        `No se eliminó la carpeta ${bookDir} porque todavía contiene: ${visible}${extra}.`,
      );
    } catch (error) {
      if (!isEnoent(error)) {
        result.warnings.push(`No se pudo eliminar la carpeta ${bookDir}: ${messageOf(error)}`);
      }
    }
  }

  private async regenerateSidecars(bookId: string): Promise<void> {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      include: {
        authors: { orderBy: { position: 'asc' }, include: { author: true } },
        series: true,
        tags: { include: { tag: true } },
      },
    });
    if (!book) return;

    const directory = path.dirname(book.filePath);
    if (!(await this.storage.pathExists(directory))) return;

    try {
      let hasCover = await this.storage.pathExists(path.join(directory, 'cover.jpg'));
      if (!hasCover && book.coverHash) {
        hasCover = await this.storage.writeCoverJpegFromHash(book.coverHash, directory);
      }

      const opf = buildMetadataOpf({
        title: book.title,
        creators: book.authors.map((entry) => ({
          name: entry.author.name,
          fileAs: entry.author.sortName ?? undefined,
          role: entry.role,
        })),
        language: book.language ?? undefined,
        publisher: book.publisher ?? undefined,
        publishedDate: book.publishedDate,
        description: book.description ?? undefined,
        isbn13: book.isbn13 ?? undefined,
        subjects: book.tags.map((entry) => entry.tag.name),
        seriesName: book.series?.name,
        seriesIndex: book.seriesIndex ? Number(book.seriesIndex) : undefined,
        hasCover,
        identifier: book.fileSha256,
      });

      await this.storage.writeOpf(directory, opf);
    } catch {
      // Los sidecars viven en la biblioteca; si es de solo lectura, la BD ya está actualizada.
    }
  }

  private isCanonicalPath(book: BookWithRelations): boolean {
    const sourceDir = path.dirname(book.filePath);
    const segments = buildBookSegments({
      title: book.title,
      authors: book.authors.map((entry) => ({
        name: entry.author.name,
        role: entry.role,
        position: entry.position,
      })),
      sha256: book.fileSha256,
    });
    const targetDir = path.join(this.storage.libraryDir, segments.authorDir, segments.titleDir);

    if (path.resolve(sourceDir) === path.resolve(targetDir)) {
      return true;
    }

    const parent = path.dirname(targetDir);
    const sourceName = path.basename(sourceDir);
    return (
      path.resolve(path.dirname(sourceDir)) === path.resolve(parent) &&
      sourceName.startsWith(`${segments.titleDir} [`) &&
      sourceName.endsWith(']')
    );
  }

  private async summary(id: string): Promise<AuthorSummaryWithCount> {
    const author = await this.prisma.author.findUnique({
      where: { id },
      include: { _count: { select: { books: true } } },
    });

    if (!author) {
      throw new NotFoundException('Autor no encontrado');
    }

    return {
      id: author.id,
      name: author.name,
      sortName: author.sortName,
      bookCount: author._count.books,
    };
  }
}

function isUniqueConstraint(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function looseKey(name: string): string {
  return normalizeName(name)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join('');
}

function compareAuthorVariants(a: AuthorSummaryWithCount, b: AuthorSummaryWithCount): number {
  const invertedDiff = Number(isInvertedAuthorName(a.name)) - Number(isInvertedAuthorName(b.name));
  if (invertedDiff !== 0) return invertedDiff;
  return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
}

function clean(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function pathKey(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isPathInside(parent: string, child: string): boolean {
  return isSameOrInside(parent, child, false);
}

function isSameOrInside(parent: string, child: string, allowSame = true): boolean {
  const relative = path.relative(parent, child);
  if (relative === '') return allowSame;
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function isEnoent(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

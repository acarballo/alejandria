import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { copyFile, mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Prisma } from '../../generated/prisma/client';
import type { AdminTagDetail, TagDeletionFailure, TagDeletionResult } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { toBookSummary } from '../books/book.mapper';
import { buildMetadataOpf } from '../import/epub/opf-writer';
import { removeSubjectFromEpub } from '../import/epub/epub-subjects';
import { StorageService } from '../storage/storage.service';
import { ThemesService } from './themes.service';

const SUMMARY_INCLUDE = {
  authors: { orderBy: { position: 'asc' }, include: { author: true } },
  series: true,
} satisfies Prisma.BookInclude;

class TagStageError extends Error {
  constructor(
    readonly stage: TagDeletionFailure['stage'],
    message: string,
  ) {
    super(message);
  }
}

@Injectable()
export class AdminTagsService {
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly themes: ThemesService,
  ) {}

  async getTagDetail(tagId: string): Promise<AdminTagDetail> {
    const tag = await this.prisma.tag.findUnique({
      where: { id: tagId },
      include: { _count: { select: { books: true } } },
    });
    if (!tag) {
      throw new NotFoundException('Etiqueta no encontrada');
    }

    const books = await this.prisma.book.findMany({
      where: { tags: { some: { tagId } } },
      orderBy: [{ sortTitle: 'asc' }, { title: 'asc' }],
      include: SUMMARY_INCLUDE,
    });

    return {
      tag: {
        id: tag.id,
        name: tag.name,
        slug: tag.slug,
        bookCount: tag._count.books,
      },
      books: books.map((book) => toBookSummary(book, this.coverUrl)),
    };
  }

  async deleteTag(tagId: string, cleanEpubs: boolean): Promise<TagDeletionResult> {
    const tag = await this.prisma.tag.findUnique({
      where: { id: tagId },
      include: {
        categoryMapping: true,
        _count: { select: { books: true } },
      },
    });
    if (!tag) {
      throw new NotFoundException('Etiqueta no encontrada');
    }
    if (tag.categoryMapping) {
      throw new BadRequestException(
        'Esta etiqueta está asignada a una categoría. Desasígnala antes de eliminarla.',
      );
    }

    const books = await this.prisma.book.findMany({
      where: { tags: { some: { tagId } } },
      select: { id: true, title: true, filePath: true },
      orderBy: [{ sortTitle: 'asc' }, { title: 'asc' }],
    });

    await this.prisma.tag.delete({ where: { id: tagId } });

    const failures: TagDeletionFailure[] = [];
    let epubsUpdated = 0;
    let epubsSkipped = 0;
    let sidecarsUpdated = 0;
    let backupDir: string | null = null;

    try {
      await this.themes.syncBooks(books.map((book) => book.id));
    } catch (error) {
      failures.push({
        bookId: null,
        title: null,
        stage: 'themes',
        message: messageOf(error),
      });
    }

    if (cleanEpubs && books.length > 0) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const folder = `${timestamp}-${tag.slug}`;
      backupDir = path.join(path.dirname(this.storage.libraryDir), 'backups', 'tags', folder);

      try {
        await mkdir(backupDir, { recursive: true });
      } catch (error) {
        failures.push({
          bookId: null,
          title: null,
          stage: 'backup',
          message: `No se pudo crear la carpeta de copias: ${messageOf(error)}`,
        });
        backupDir = null;
      }
    }

    for (const book of books) {
      if (cleanEpubs && backupDir) {
        try {
          const removal = await removeSubjectFromEpub(book.filePath, tag.name);
          if (!removal) {
            epubsSkipped += 1;
          } else {
            const backupPath = path.join(backupDir, `${book.id}.epub`);
            try {
              await copyFile(book.filePath, backupPath);
            } catch (error) {
              throw new TagStageError('backup', messageOf(error));
            }

            const hash = this.storage.sha256Buffer(removal.buffer);
            const duplicate = await this.prisma.book.findFirst({
              where: { fileSha256: hash, id: { not: book.id } },
              select: { id: true },
            });
            if (duplicate) {
              throw new TagStageError(
                'epub',
                'El EPUB resultante coincide con otro libro de la biblioteca',
              );
            }

            const temporary = `${book.filePath}.tmp-${process.pid}-${Date.now()}`;
            try {
              await writeFile(temporary, removal.buffer);
              await rename(temporary, book.filePath);
            } catch (error) {
              throw new TagStageError('epub', messageOf(error));
            }

            try {
              await this.prisma.book.update({
                where: { id: book.id },
                data: { fileSha256: hash },
              });
            } catch (error) {
              await copyFile(backupPath, book.filePath).catch(() => {});
              throw new TagStageError('epub', messageOf(error));
            }

            epubsUpdated += 1;
          }
        } catch (error) {
          failures.push({
            bookId: book.id,
            title: book.title,
            stage: stageOf(error),
            message: messageOf(error),
          });
        }
      }

      try {
        await this.regenerateSidecar(book.id);
        sidecarsUpdated += 1;
      } catch (error) {
        failures.push({
          bookId: book.id,
          title: book.title,
          stage: 'sidecar',
          message: messageOf(error),
        });
      }
    }

    const result: TagDeletionResult = {
      tagId: tag.id,
      tagName: tag.name,
      bookCount: books.length,
      epubsUpdated,
      epubsSkipped,
      sidecarsUpdated,
      backupDir,
      failures,
    };

    if (backupDir) {
      await writeFile(
        path.join(backupDir, 'report.json'),
        JSON.stringify(
          {
            tag: { id: tag.id, name: tag.name, slug: tag.slug },
            createdAt: new Date().toISOString(),
            ...result,
          },
          null,
          2,
        ),
        'utf8',
      ).catch(() => {});
    }

    return result;
  }

  private async regenerateSidecar(bookId: string): Promise<void> {
    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      include: {
        authors: { orderBy: { position: 'asc' }, include: { author: true } },
        series: true,
        tags: { include: { tag: true } },
      },
    });
    if (!book) {
      throw new Error('Libro no encontrado');
    }

    const directory = path.dirname(book.filePath);
    if (!(await this.storage.pathExists(directory))) {
      throw new Error('La carpeta del libro no existe');
    }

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
  }
}

function stageOf(error: unknown): TagDeletionFailure['stage'] {
  return error instanceof TagStageError ? error.stage : 'epub';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

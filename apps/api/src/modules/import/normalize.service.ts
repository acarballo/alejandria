import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { NormalizePlan, NormalizeState } from '@alejandria/shared';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { buildBookSegments, collisionSuffix, type BookSegments } from '../storage/naming';
import { StorageService } from '../storage/storage.service';
import { buildMetadataOpf } from './epub/opf-writer';

const SIDECAR_OPF = 'metadata.opf';
const SIDECAR_COVERS = ['cover.jpg', 'cover.jpeg', 'cover.png'];

type NormalizeBook = Prisma.BookGetPayload<{
  include: {
    authors: { include: { author: true } };
    series: true;
    tags: { include: { tag: true } };
  };
}>;

interface PlannedMove {
  book: NormalizeBook;
  segments: BookSegments;
  sourceDir: string;
  targetDir: string;
  targetFilePath: string;
}

@Injectable()
export class NormalizeService {
  private state: NormalizeState = createState();

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async preview(pathPrefix?: string): Promise<NormalizePlan> {
    const books = await this.fetchBooks(pathPrefix);
    const { plan } = await this.buildPlan(books);
    return plan;
  }

  start(pathPrefix?: string): NormalizeState {
    if (this.state.running) {
      throw new ConflictException('Ya hay una normalización en curso');
    }

    this.state = {
      running: true,
      total: 0,
      processed: 0,
      moved: 0,
      unchanged: 0,
      failed: 0,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      lastError: null,
    };

    void this.run(pathPrefix);

    return this.getState();
  }

  getState(): NormalizeState {
    return { ...this.state };
  }

  private async run(pathPrefix?: string): Promise<void> {
    try {
      const books = await this.fetchBooks(pathPrefix);
      const { plan, moves } = await this.buildPlan(books);
      this.state.total = moves.length;
      this.state.unchanged = plan.unchanged;

      for (const move of moves) {
        try {
          await this.applyMove(move);
          this.state.moved += 1;
        } catch {
          this.state.failed += 1;
        } finally {
          this.state.processed += 1;
        }
      }
    } catch (error) {
      this.state.lastError = error instanceof Error ? error.message : String(error);
    } finally {
      this.state.running = false;
      this.state.finishedAt = new Date().toISOString();
    }
  }

  private async fetchBooks(pathPrefix?: string): Promise<NormalizeBook[]> {
    const books = await this.prisma.book.findMany({
      include: {
        authors: { orderBy: { position: 'asc' }, include: { author: true } },
        series: true,
        tags: { include: { tag: true } },
      },
      orderBy: { sortTitle: 'asc' },
    });

    if (!pathPrefix) {
      return books;
    }

    const prefix = comparePath(pathPrefix);
    const boundary = prefix.endsWith(path.sep) ? prefix : `${prefix}${path.sep}`;

    return books.filter((book) => {
      const current = comparePath(book.filePath);
      return current === prefix || current.startsWith(boundary);
    });
  }

  private async buildPlan(
    books: NormalizeBook[],
  ): Promise<{ plan: NormalizePlan; moves: PlannedMove[] }> {
    const libraryDir = this.storage.libraryDir;
    const reserved = new Set<string>();
    const moves: PlannedMove[] = [];
    const errors: string[] = [];
    let unchanged = 0;

    for (const book of books) {
      try {
        const sourceDir = path.dirname(book.filePath);
        const folderName = path.basename(sourceDir);
        const title = this.normalizedTitle(book.title, folderName);
        const authors = book.authors.map((entry) => ({
          name: entry.author.name,
          role: entry.role,
          position: entry.position,
        }));

        let segments = buildBookSegments({ title, authors, sha256: book.fileSha256 });
        let targetDir = path.join(libraryDir, segments.authorDir, segments.titleDir);

        if (path.resolve(targetDir) === path.resolve(sourceDir)) {
          unchanged += 1;
          continue;
        }

        let attempt = 0;
        while (
          (await this.storage.pathExists(targetDir)) ||
          reserved.has(path.resolve(targetDir))
        ) {
          segments = buildBookSegments(
            { title, authors, sha256: book.fileSha256 },
            collisionSuffix(book.fileSha256, attempt),
          );
          targetDir = path.join(libraryDir, segments.authorDir, segments.titleDir);
          attempt += 1;

          if (attempt > 25) {
            throw new Error('No se pudo resolver una colisión de directorio');
          }
        }

        reserved.add(path.resolve(targetDir));
        moves.push({
          book,
          segments,
          sourceDir,
          targetDir,
          targetFilePath: path.join(targetDir, segments.fileName),
        });
      } catch (error) {
        errors.push(`${book.title}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    return {
      plan: {
        total: books.length,
        moves: moves.map((move) => ({
          bookId: move.book.id,
          title: move.book.title,
          from: move.book.filePath,
          to: move.targetFilePath,
        })),
        unchanged,
        errors,
      },
      moves,
    };
  }

  private async applyMove(move: PlannedMove): Promise<void> {
    const { book, sourceDir, targetDir, targetFilePath } = move;

    await mkdir(path.dirname(targetDir), { recursive: true });
    await mkdir(targetDir);

    await this.storage.movePath(book.filePath, targetFilePath);

    const sourceIsDedicated = path.resolve(sourceDir) !== path.resolve(this.storage.libraryDir);
    let opfMoved = false;
    let coverMoved = false;

    if (sourceIsDedicated) {
      const opfSource = path.join(sourceDir, SIDECAR_OPF);
      if (await this.storage.pathExists(opfSource)) {
        await this.storage.movePath(opfSource, path.join(targetDir, SIDECAR_OPF));
        opfMoved = true;
      }

      for (const name of SIDECAR_COVERS) {
        const coverSource = path.join(sourceDir, name);
        if (await this.storage.pathExists(coverSource)) {
          await this.storage.moveCoverAsJpeg(coverSource, targetDir);
          coverMoved = true;
          break;
        }
      }
    }

    if (!coverMoved && book.coverHash) {
      coverMoved = await this.storage.writeCoverJpegFromHash(book.coverHash, targetDir);
    }

    if (!opfMoved) {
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
        hasCover: coverMoved,
        identifier: book.fileSha256,
      });
      await this.storage.writeOpf(targetDir, opf);
    }

    await this.prisma.book.update({
      where: { id: book.id },
      data: { filePath: targetFilePath },
    });

    if (sourceIsDedicated && path.resolve(sourceDir) !== path.resolve(targetDir)) {
      await this.storage.removeEmptyDirectory(sourceDir);

      const parentDir = path.dirname(sourceDir);
      const parentResolved = path.resolve(parentDir);
      const protectedDirs = [
        path.resolve(this.storage.libraryDir),
        path.resolve(this.storage.importDir),
        path.resolve(this.storage.mediaDir),
        path.parse(parentResolved).root,
      ];

      if (!protectedDirs.includes(parentResolved)) {
        await this.storage.removeEmptyDirectory(parentDir);
      }
    }
  }

  private normalizedTitle(title: string, folderName: string): string {
    if (folderName !== title) {
      return title;
    }

    return title.replace(/\s+\(\d{1,6}\)\s*$/, '').trim() || title;
  }
}

function createState(): NormalizeState {
  return {
    running: false,
    total: 0,
    processed: 0,
    moved: 0,
    unchanged: 0,
    failed: 0,
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

function comparePath(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

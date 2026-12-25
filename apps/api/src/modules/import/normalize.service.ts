import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { NormalizePlan, NormalizeState } from '@alejandria/shared';
import { mkdir, readdir, rmdir } from 'node:fs/promises';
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
      removedDirectories: 0,
      warnings: [],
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
    const warnings = new Set<string>();

    try {
      const books = await this.fetchBooks(pathPrefix);
      const { plan, moves } = await this.buildPlan(books);
      this.state.total = moves.length;
      this.state.unchanged = plan.unchanged;

      for (const warning of plan.errors) warnings.add(warning);

      const preCleanup = await this.removeEmptyDirectories(plan.emptyDirectories);
      this.state.removedDirectories += preCleanup.removed;
      for (const warning of preCleanup.warnings) warnings.add(warning);

      const movedSources: string[] = [];
      for (const move of moves) {
        try {
          await this.applyMove(move);
          this.state.moved += 1;
          movedSources.push(move.sourceDir);
        } catch {
          this.state.failed += 1;
        } finally {
          this.state.processed += 1;
        }
      }

      const remaining = await this.findEmptyDirectories(
        path.resolve(this.storage.libraryDir),
        this.protectedDirectories(),
      );
      for (const warning of remaining.warnings) warnings.add(warning);
      const postCleanup = await this.removeEmptyDirectories(remaining.directories);
      this.state.removedDirectories += postCleanup.removed;
      for (const warning of postCleanup.warnings) warnings.add(warning);

      await this.warnOldSourceDirectories(movedSources, warnings);
    } catch (error) {
      this.state.lastError = error instanceof Error ? error.message : String(error);
    } finally {
      this.state.warnings = [...warnings];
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
    const libraryDir = path.resolve(this.storage.libraryDir);
    const reserved = new Set<string>();
    const moves: PlannedMove[] = [];
    const errors: string[] = [];
    let unchanged = 0;

    const emptyScan = await this.findEmptyDirectories(libraryDir, this.protectedDirectories());
    const emptyDirectories = emptyScan.directories;
    const emptySet = new Set(emptyDirectories.map(comparePath));
    errors.push(...emptyScan.warnings);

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
          ((await this.storage.pathExists(targetDir)) && !emptySet.has(comparePath(targetDir))) ||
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
        emptyDirectories,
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
  }

  private protectedDirectories(): string[] {
    return [this.storage.libraryDir, this.storage.importDir, this.storage.mediaDir].map((dir) =>
      path.resolve(dir),
    );
  }

  private async findEmptyDirectories(
    libraryDir: string,
    protectedDirs: string[],
  ): Promise<{ directories: string[]; warnings: string[] }> {
    const directories: string[] = [];
    const warnings: string[] = [];
    const protectedSet = new Set(protectedDirs.map((dir) => path.resolve(dir)));
    const root = path.resolve(libraryDir);

    const visit = async (dir: string): Promise<boolean> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        warnings.push(`No se pudo inspeccionar la carpeta ${dir}: ${messageOf(error)}`);
        return false;
      }

      let hasPendingContent = false;
      for (const entry of entries) {
        const child = path.join(dir, entry.name);
        if (entry.isSymbolicLink() || !entry.isDirectory()) {
          hasPendingContent = true;
          continue;
        }
        if (protectedSet.has(path.resolve(child))) {
          hasPendingContent = true;
          continue;
        }

        const childEmpty = await visit(child);
        if (childEmpty) directories.push(child);
        else hasPendingContent = true;
      }
      return !hasPendingContent;
    };

    let entries;
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch (error) {
      warnings.push(`No se pudo inspeccionar la biblioteca ${root}: ${messageOf(error)}`);
      return { directories, warnings };
    }

    for (const entry of entries) {
      const child = path.join(root, entry.name);
      if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
      if (protectedSet.has(path.resolve(child))) continue;

      const childEmpty = await visit(child);
      if (childEmpty) directories.push(child);
    }

    return { directories, warnings };
  }

  private async removeEmptyDirectories(
    directories: string[],
  ): Promise<{ removed: number; warnings: string[] }> {
    let removed = 0;
    const warnings: string[] = [];

    for (const directory of directories) {
      try {
        await rmdir(directory);
        removed += 1;
      } catch (error) {
        if (isEnoent(error)) continue;
        const entries = await readdir(directory).catch(() => []);
        warnings.push(
          entries.length > 0
            ? residualEntriesWarning('vacía', directory, entries)
            : `No se pudo eliminar la carpeta vacía ${directory}.`,
        );
      }
    }

    return { removed, warnings };
  }

  private async warnOldSourceDirectories(
    sourceDirs: string[],
    warnings: Set<string>,
  ): Promise<void> {
    const libraryDir = path.resolve(this.storage.libraryDir);
    const activeBooks = await this.prisma.book.findMany({ select: { filePath: true } });
    const activeDirs = activeBooks.map((book) => path.dirname(path.resolve(book.filePath)));

    for (const sourceDir of new Set(sourceDirs.map((dir) => path.resolve(dir)))) {
      if (sourceDir === libraryDir) continue;
      if (activeDirs.some((activeDir) => isSameOrInside(sourceDir, activeDir))) continue;

      let entries: string[];
      try {
        entries = await readdir(sourceDir);
      } catch (error) {
        if (!isEnoent(error)) {
          warnings.add(
            `No se pudo inspeccionar la carpeta antigua ${sourceDir}: ${messageOf(error)}`,
          );
        }
        continue;
      }

      if (entries.length === 0) continue;
      warnings.add(residualEntriesWarning('antigua', sourceDir, entries));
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
    removedDirectories: 0,
    warnings: [],
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

function comparePath(value: string): string {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSameOrInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

function isEnoent(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function listEntries(entries: string[]): string {
  const visible = entries.slice(0, 8).join(', ');
  return entries.length > 8 ? `${visible} y ${entries.length - 8} más` : visible;
}

const NFS_TEMPORARY_FILE = /^\.nfs[0-9a-f]+$/i;
const NFS_OPEN_HANDLE_HINT =
  'Puede haber una descarga, lectura OPDS, análisis de idiomas, copia de seguridad u otro proceso con el archivo abierto. Espera a que termine y vuelve a ejecutar Normalizar estructura. Si persisten tras reiniciar el LXC, revísalos antes de borrarlos manualmente.';

function isNfsTemporaryFile(name: string): boolean {
  return NFS_TEMPORARY_FILE.test(name);
}

function residualEntriesWarning(
  kind: 'vacía' | 'antigua',
  directory: string,
  entries: string[],
): string {
  const nfs = entries.filter(isNfsTemporaryFile);
  if (nfs.length === 0) {
    return `No se eliminó la carpeta ${kind} ${directory} porque todavía contiene: ${listEntries(entries)}.`;
  }

  const others = entries.filter((entry) => !isNfsTemporaryFile(entry));
  const details = [`archivos temporales NFS (${listEntries(nfs)})`];
  if (others.length > 0) {
    details.push(`otros archivos desconocidos (${listEntries(others)})`);
  }

  return `No se eliminó la carpeta ${kind} ${directory} porque todavía contiene ${details.join(' y ')}. ${NFS_OPEN_HANDLE_HINT}`;
}

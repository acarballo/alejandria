import { BadRequestException, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuthorRole, ImportJob, ImportSource } from '@prisma/client';
import { watch, type FSWatcher } from 'chokidar';
import { readFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import { parseEpub, type ParsedCreator } from './epub/epub-parser';
import { normalizeName, slugify, titleSort } from './normalize';

const IMPORT_CONCURRENCY = 2;

@Injectable()
export class ImportService implements OnModuleInit, OnModuleDestroy {
  private watcher?: FSWatcher;
  private unsubscribeSettings?: () => void;
  private readonly inFlight = new Set<string>();
  private readonly active = new Set<Promise<void>>();
  private readonly semaphore = new Semaphore(IMPORT_CONCURRENCY);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.storage.ensureDirs();
    this.unsubscribeSettings = this.settings.onChange(() => this.startWatcher());
    await this.startWatcher();
  }

  async onModuleDestroy(): Promise<void> {
    this.unsubscribeSettings?.();
    await this.watcher?.close();
    await this.waitForIdle();
  }

  async importUpload(file: Express.Multer.File, addedById: string): Promise<ImportJob> {
    if (!file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('El fichero está vacío');
    }

    const sha256 = this.storage.sha256Buffer(file.buffer);
    const duplicate = await this.prisma.book.findUnique({ where: { fileSha256: sha256 } });

    if (duplicate) {
      return this.prisma.importJob.create({
        data: {
          source: 'UPLOAD',
          path: file.originalname,
          status: 'SKIPPED',
          message: `Duplicado de «${duplicate.title}»`,
          finishedAt: new Date(),
        },
      });
    }

    const savedPath = await this.storage.saveToLibrary(file.buffer, file.originalname, sha256);

    this.inFlight.add(savedPath);
    try {
      const job = await this.importFromPath(savedPath, 'UPLOAD', addedById);

      if (!job) {
        throw new BadRequestException('No se pudo registrar la importación');
      }

      return job;
    } finally {
      this.inFlight.delete(savedPath);
    }
  }

  async importFromPath(
    filePath: string,
    source: ImportSource,
    addedById?: string,
  ): Promise<ImportJob | null> {
    if (source === 'WATCH') {
      const known = await this.prisma.book.findFirst({ where: { filePath } });
      if (known) {
        return null;
      }
    }

    const job = await this.prisma.importJob.create({
      data: { source, path: filePath, status: 'RUNNING' },
    });

    try {
      const sha256 = await this.storage.sha256File(filePath);
      const duplicate = await this.prisma.book.findUnique({ where: { fileSha256: sha256 } });

      if (duplicate) {
        return this.finishJob(job.id, 'SKIPPED', `Duplicado de «${duplicate.title}»`);
      }

      const buffer = await readFile(filePath);
      const parsed = await parseEpub(buffer);
      const coverHash = parsed.cover
        ? await this.storage.writeCoverVariants(parsed.cover.data, sha256)
        : null;

      const seriesId = await this.upsertSeries(parsed.seriesName);
      const authors = await this.upsertAuthors(parsed.creators);
      const tags = await this.upsertTags(parsed.subjects);

      const book = await this.prisma.book.create({
        data: {
          title: parsed.title,
          sortTitle: titleSort(parsed.title),
          seriesId,
          seriesIndex: parsed.seriesIndex ?? null,
          isbn13: parsed.isbn13,
          language: parsed.language,
          publisher: parsed.publisher,
          publishedDate: parsed.publishedDate,
          description: parsed.description,
          pageCount: parsed.pageCount,
          coverHash,
          filePath,
          fileSha256: sha256,
          addedById,
          authors: {
            create: authors.map((author, index) => ({
              authorId: author.id,
              role: author.role,
              position: index,
            })),
          },
          tags: {
            create: tags.map((tag) => ({ tagId: tag.id })),
          },
        },
      });

      return this.finishJob(job.id, 'SUCCESS', `Importado «${book.title}»`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return this.finishJob(job.id, 'FAILED', message);
    }
  }

  listJobs(limit = 50): Promise<ImportJob[]> {
    return this.prisma.importJob.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
  }

  async scanLibrary(): Promise<{ total: number; queued: number }> {
    const files = await listEpubFiles(this.storage.importDir);

    for (const file of files) {
      this.enqueue(file);
    }

    return { total: files.length, queued: files.length };
  }

  private async startWatcher(): Promise<void> {
    await this.watcher?.close();
    await this.storage.ensureDirs();

    this.watcher = watch(this.storage.importDir, {
      ignoreInitial: false,
      awaitWriteFinish: { stabilityThreshold: 1500, pollInterval: 200 },
    });

    this.watcher.on('add', (filePath) => {
      if (filePath.toLowerCase().endsWith('.epub')) {
        this.enqueue(filePath);
      }
    });

    this.watcher.on('error', (error) => {
      console.error('Watcher de importación:', error);
    });
  }

  private enqueue(filePath: string): void {
    if (this.inFlight.has(filePath)) return;
    this.inFlight.add(filePath);

    const task = this.runWatcherImport(filePath);
    this.active.add(task);
    void task.finally(() => this.active.delete(task));
  }

  private async runWatcherImport(filePath: string): Promise<void> {
    await this.semaphore.acquire();
    try {
      await this.processImportFile(filePath);
    } catch (error) {
      console.error(`Error importando ${filePath}:`, error);
    } finally {
      this.semaphore.release();
      this.inFlight.delete(filePath);
    }
  }

  private async processImportFile(filePath: string): Promise<void> {
    const sha256 = await this.storage.sha256File(filePath);
    const duplicate = await this.prisma.book.findUnique({ where: { fileSha256: sha256 } });

    if (duplicate) {
      await unlink(filePath).catch(() => {});
      await this.prisma.importJob.create({
        data: {
          source: 'WATCH',
          path: filePath,
          status: 'SKIPPED',
          message: `Duplicado de «${duplicate.title}»`,
          finishedAt: new Date(),
        },
      });
      return;
    }

    const destination = await this.storage.moveIntoLibrary(
      filePath,
      sha256,
      path.basename(filePath),
    );

    await this.importFromPath(destination, 'WATCH');
  }

  private async waitForIdle(): Promise<void> {
    while (this.active.size > 0) {
      await Promise.allSettled([...this.active]);
    }
  }

  private async upsertSeries(name?: string): Promise<string | null> {
    if (!name) return null;

    const series = await this.prisma.series.upsert({
      where: { name },
      update: {},
      create: { name, sortName: titleSort(name) },
    });

    return series.id;
  }

  private async upsertAuthors(
    creators: ParsedCreator[],
  ): Promise<Array<{ id: string; role: AuthorRole }>> {
    const byKey = new Map<string, { id: string; role: AuthorRole }>();

    for (const creator of creators) {
      const normalizedKey = normalizeName(creator.name);
      if (!normalizedKey) continue;

      const author = await this.prisma.author.upsert({
        where: { normalizedKey },
        update: {},
        create: {
          name: creator.name,
          sortName: creator.fileAs ?? creator.name,
          normalizedKey,
        },
      });

      if (!byKey.has(normalizedKey)) {
        byKey.set(normalizedKey, { id: author.id, role: mapAuthorRole(creator.role) });
      }
    }

    return [...byKey.values()];
  }

  private async upsertTags(subjects: string[]): Promise<Array<{ id: string }>> {
    const bySlug = new Map<string, { id: string }>();

    for (const subject of subjects) {
      const slug = slugify(subject);
      if (!slug || bySlug.has(slug)) continue;

      const tag = await this.prisma.tag.upsert({
        where: { slug },
        update: {},
        create: { name: subject, slug },
      });
      bySlug.set(slug, { id: tag.id });
    }

    return [...bySlug.values()];
  }

  private finishJob(
    id: string,
    status: 'SUCCESS' | 'FAILED' | 'SKIPPED',
    message: string,
  ): Promise<ImportJob> {
    return this.prisma.importJob.update({
      where: { id },
      data: { status, message, finishedAt: new Date() },
    });
  }
}

function mapAuthorRole(role?: string): AuthorRole {
  switch (role) {
    case 'trl':
    case 'translator':
      return 'TRANSLATOR';
    case 'ill':
    case 'illustrator':
      return 'ILLUSTRATOR';
    case 'edt':
    case 'editor':
      return 'EDITOR';
    default:
      return 'AUTHOR';
  }
}

async function listEpubFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listEpubFiles(fullPath)));
    } else if (entry.name.toLowerCase().endsWith('.epub')) {
      files.push(fullPath);
    }
  }

  return files;
}

class Semaphore {
  private available: number;
  private readonly waiters: Array<() => void> = [];

  constructor(size: number) {
    this.available = size;
  }

  async acquire(): Promise<void> {
    if (this.available > 0) {
      this.available -= 1;
      return;
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  release(): void {
    const next = this.waiters.shift();
    if (next) next();
    else this.available += 1;
  }
}

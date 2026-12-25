import {
  BadRequestException,
  ConflictException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuthorRole,
  ImportJob,
  ImportSource,
  Prisma,
  type Author,
  type Book,
  type Series,
  type Tag,
} from '../../generated/prisma/client';
import { watch, type FSWatcher } from 'chokidar';
import { readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ImportScanResult, ImportWatcherState, RescanState } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizeStoredLanguage } from '../books/language';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import { ThemesService } from '../themes/themes.service';
import {
  parseEpub,
  parseSidecarMetadata,
  type ParsedCreator,
  type ParsedEpub,
} from './epub/epub-parser';
import { buildMetadataOpf } from './epub/opf-writer';
import { authorIdentityKeys, normalizeAuthorDisplayName, slugify, titleSort } from './normalize';

const IMPORT_CONCURRENCY = 2;
const IMPORT_SWEEP_INTERVAL_MS = 60_000;
const WATCHER_RESTART_DELAY_MS = 5_000;

interface ResolvedAuthor {
  id: string;
  name: string;
  sortName: string | null;
  role: AuthorRole;
  position: number;
}

interface ImportBookInput {
  source: ImportSource;
  label: string;
  buffer: Buffer;
  sha256: string;
  path?: string;
  addedById?: string;
}

@Injectable()
export class ImportService implements OnModuleInit, OnModuleDestroy {
  private watcher?: FSWatcher;
  private unsubscribeSettings?: () => void;
  private readonly inFlight = new Set<string>();
  private readonly active = new Set<Promise<void>>();
  private readonly semaphore = new Semaphore(IMPORT_CONCURRENCY);
  private readonly usePolling: boolean;
  private scanPromise: Promise<ImportScanResult> | null = null;
  private sweepTimer?: NodeJS.Timeout;
  private watcherRestartTimer?: NodeJS.Timeout;
  private lastEventAt: string | null = null;
  private lastScanAt: string | null = null;
  private lastScan: ImportScanResult | null = null;
  private lastError: string | null = null;
  private lastErrorAt: string | null = null;
  private rescanState: RescanState = createRescanState();

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
    private readonly themes: ThemesService,
    config: ConfigService,
  ) {
    this.usePolling = config.get<string>('IMPORT_USE_POLLING') === 'true';
  }

  async onModuleInit(): Promise<void> {
    await this.storage.ensureDirs();
    this.unsubscribeSettings = this.settings.onChange(() => this.startWatcher());
    await this.startWatcher();
    this.startSafetySweep();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    if (this.watcherRestartTimer) clearTimeout(this.watcherRestartTimer);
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
      return this.createJob(
        'UPLOAD',
        file.originalname,
        'SKIPPED',
        `Duplicado de «${duplicate.title}»`,
      );
    }

    return this.importBook({
      source: 'UPLOAD',
      label: file.originalname,
      buffer: file.buffer,
      sha256,
      addedById,
    });
  }

  async saveUploadToImportDir(buffer: Buffer, originalName: string): Promise<string> {
    await this.storage.ensureDirs();

    const base = sanitizeUploadFileName(originalName);
    const stem = base.replace(/\.epub$/i, '') || 'libro';
    let fileName = `${stem}.epub`;
    let destination = path.join(this.storage.importDir, fileName);

    for (let attempt = 1; await this.storage.pathExists(destination); attempt += 1) {
      if (attempt > 100) {
        throw new Error('No se pudo reservar un nombre para el EPUB subido');
      }
      fileName = `${stem} (${attempt}).epub`;
      destination = path.join(this.storage.importDir, fileName);
    }

    const temporary = `${destination}.part`;
    await writeFile(temporary, buffer);
    await rename(temporary, destination);
    return fileName;
  }

  listJobs(limit = 50): Promise<ImportJob[]> {
    return this.prisma.importJob.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
  }

  async scanLibrary(): Promise<ImportScanResult> {
    if (this.scanPromise) {
      return this.scanPromise;
    }

    this.scanPromise = this.runImportScan();
    try {
      return await this.scanPromise;
    } finally {
      this.scanPromise = null;
    }
  }

  getWatcherState(): ImportWatcherState {
    return {
      importDir: this.storage.importDir,
      activeImports: this.active.size,
      lastEventAt: this.lastEventAt,
      lastScanAt: this.lastScanAt,
      lastScan: this.lastScan,
      lastError: this.lastError,
      lastErrorAt: this.lastErrorAt,
      usePolling: this.usePolling,
    };
  }

  private async runImportScan(): Promise<ImportScanResult> {
    const files = await listEpubFiles(this.storage.importDir);
    let queued = 0;
    let inFlight = 0;

    for (const file of files) {
      if (this.enqueue(file) === 'queued') {
        queued += 1;
      } else {
        inFlight += 1;
      }
    }

    const result: ImportScanResult = {
      total: files.length,
      queued,
      inFlight,
      scannedAt: new Date().toISOString(),
    };

    this.lastScanAt = result.scannedAt;
    this.lastScan = result;
    return result;
  }

  private async importBook(input: ImportBookInput): Promise<ImportJob> {
    const job = await this.prisma.importJob.create({
      data: { source: input.source, path: input.label, status: 'RUNNING' },
    });

    try {
      const parsed = await parseEpub(input.buffer);
      const authors = await this.upsertAuthors(parsed.creators);
      const seriesId = await this.upsertSeries(parsed.seriesName);
      const tags = await this.upsertTags(parsed.subjects);

      const reserved = await this.storage.reserveBookDirectory({
        title: parsed.title,
        authors: authors.map((author) => ({
          name: author.name,
          role: author.role,
          position: author.position,
        })),
        sha256: input.sha256,
      });

      const filePath = input.path
        ? await this.storage.moveEpubIntoReserved(input.path, reserved)
        : await this.storage.writeEpubFromBuffer(input.buffer, reserved);

      const opf = buildMetadataOpf({
        title: parsed.title,
        creators: authors.map((author) => ({
          name: author.name,
          fileAs: author.sortName ?? undefined,
          role: author.role,
        })),
        language: normalizeStoredLanguage(parsed.language) ?? undefined,
        publisher: parsed.publisher,
        publishedDate: parsed.publishedDate,
        description: parsed.description,
        isbn13: parsed.isbn13,
        subjects: parsed.subjects,
        seriesName: parsed.seriesName,
        seriesIndex: parsed.seriesIndex,
        hasCover: Boolean(parsed.cover),
        identifier: input.sha256,
      });
      await this.storage.writeSidecars(reserved.directory, opf, parsed.cover?.data);

      const coverHash = parsed.cover
        ? await this.storage.writeCoverVariants(parsed.cover.data, input.sha256)
        : null;

      const book = await this.persistBook({
        parsed,
        authors,
        seriesId,
        tags,
        sha256: input.sha256,
        filePath,
        coverHash,
        addedById: input.addedById,
      });
      await this.syncBookThemes(book.id);

      return this.finishJob(job.id, 'SUCCESS', `Importado «${book.title}»`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return this.finishJob(job.id, 'FAILED', message);
    }
  }

  private persistBook(input: {
    parsed: ParsedEpub;
    authors: ResolvedAuthor[];
    seriesId: string | null;
    tags: Array<{ id: string }>;
    sha256: string;
    filePath: string;
    coverHash: string | null;
    addedById?: string;
  }): Promise<Book> {
    const { parsed } = input;

    return this.prisma.book.create({
      data: {
        title: parsed.title,
        sortTitle: titleSort(parsed.title),
        seriesId: input.seriesId,
        seriesIndex: parsed.seriesIndex ?? null,
        isbn13: parsed.isbn13,
        language: normalizeStoredLanguage(parsed.language),
        publisher: parsed.publisher,
        publishedDate: parsed.publishedDate,
        description: parsed.description,
        pageCount: parsed.pageCount,
        coverHash: input.coverHash,
        filePath: input.filePath,
        fileSha256: input.sha256,
        addedById: input.addedById,
        authors: {
          create: input.authors.map((author) => ({
            authorId: author.id,
            role: author.role,
            position: author.position,
          })),
        },
        tags: {
          create: input.tags.map((tag) => ({ tagId: tag.id })),
        },
      },
    });
  }

  startRescan(pathInput?: string, addedById?: string): RescanState {
    if (this.rescanState.running) {
      throw new ConflictException('Ya hay un reescan en curso');
    }

    const target = pathInput?.trim() || this.storage.libraryDir;
    this.rescanState = {
      running: true,
      path: target,
      total: 0,
      processed: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      failures: [],
      startedAt: new Date().toISOString(),
      finishedAt: null,
      lastError: null,
    };

    void this.runRescan(target, addedById);

    return this.getRescanState();
  }

  getRescanState(): RescanState {
    return { ...this.rescanState };
  }

  private async runRescan(target: string, addedById?: string): Promise<void> {
    try {
      const files = await listEpubFiles(target);
      this.rescanState.total = files.length;

      const queue = [...files];
      const workers = Array.from({ length: Math.min(3, Math.max(1, queue.length)) }, async () => {
        while (queue.length > 0) {
          const file = queue.shift();
          if (!file) break;

          try {
            await this.rescanFile(file, addedById);
          } finally {
            this.rescanState.processed += 1;
          }
        }
      });

      await Promise.all(workers);
    } catch (error) {
      this.rescanState.lastError = error instanceof Error ? error.message : String(error);
    } finally {
      this.rescanState.running = false;
      this.rescanState.finishedAt = new Date().toISOString();
    }
  }

  private async rescanFile(filePath: string, addedById?: string): Promise<void> {
    const known = await this.prisma.book.findFirst({
      where: { filePath },
      select: { id: true },
    });
    if (known) {
      return;
    }

    const job = await this.prisma.importJob.create({
      data: { source: 'SCAN', path: filePath, status: 'RUNNING' },
    });

    try {
      const sha256 = await this.storage.sha256File(filePath);
      const duplicate = await this.prisma.book.findUnique({ where: { fileSha256: sha256 } });

      if (duplicate) {
        await this.finishJob(job.id, 'SKIPPED', `Duplicado de «${duplicate.title}»`);
        this.rescanState.skipped += 1;
        return;
      }

      const folder = path.dirname(filePath);
      let parsed = await parseSidecarMetadata(folder);

      if (!parsed) {
        parsed = await parseEpub(await readFile(filePath));
      }

      const authors = await this.upsertAuthors(parsed.creators);
      const seriesId = await this.upsertSeries(parsed.seriesName);
      const tags = await this.upsertTags(parsed.subjects);
      const coverHash = parsed.cover
        ? await this.storage.writeCoverVariants(parsed.cover.data, sha256)
        : null;

      const book = await this.persistBook({
        parsed,
        authors,
        seriesId,
        tags,
        sha256,
        filePath,
        coverHash,
        addedById,
      });
      await this.syncBookThemes(book.id);

      await this.finishJob(job.id, 'SUCCESS', `Importado «${book.title}»`);
      this.rescanState.imported += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.finishJob(job.id, 'FAILED', message);
      this.rescanState.failed += 1;
      if (this.rescanState.failures.length < 200) {
        this.rescanState.failures.push({ path: filePath, message });
      }
    }
  }

  private startSafetySweep(): void {
    this.sweepTimer = setInterval(() => {
      void this.scanLibrary().catch((error: unknown) => {
        this.recordError(error, 'Barrido de importación');
      });
    }, IMPORT_SWEEP_INTERVAL_MS);
    this.sweepTimer.unref();
  }

  private async startWatcher(): Promise<void> {
    await this.watcher?.close();
    await this.storage.ensureDirs();

    this.watcher = watch(this.storage.importDir, {
      ignoreInitial: false,
      awaitWriteFinish: { stabilityThreshold: 1500, pollInterval: 200 },
      usePolling: this.usePolling,
      ...(this.usePolling ? { interval: 2_000, binaryInterval: 2_000 } : {}),
    });

    this.watcher.on('add', (filePath) => {
      if (filePath.toLowerCase().endsWith('.epub')) {
        this.lastEventAt = new Date().toISOString();
        this.enqueue(filePath);
      }
    });

    this.watcher.on('error', (error) => {
      this.recordError(error, 'Watcher de importación');
      this.scheduleWatcherRestart();
    });
  }

  private scheduleWatcherRestart(): void {
    if (this.watcherRestartTimer) return;

    this.watcherRestartTimer = setTimeout(() => {
      this.watcherRestartTimer = undefined;
      void this.startWatcher().catch((error: unknown) => {
        this.recordError(error, 'Reinicio del watcher');
      });
    }, WATCHER_RESTART_DELAY_MS);
    this.watcherRestartTimer.unref();
  }

  private enqueue(filePath: string): 'queued' | 'inFlight' {
    const key = pathKey(filePath);
    if (this.inFlight.has(key)) return 'inFlight';
    this.inFlight.add(key);

    const task = this.runWatcherImport(filePath, key);
    this.active.add(task);
    void task.finally(() => this.active.delete(task));
    return 'queued';
  }

  private async runWatcherImport(filePath: string, key: string): Promise<void> {
    await this.semaphore.acquire();
    try {
      await this.processImportFile(filePath);
    } catch (error) {
      const message = this.recordError(error, `Importación de ${filePath}`);
      await this.createJob('WATCH', filePath, 'FAILED', message).catch(() => {});
    } finally {
      this.semaphore.release();
      this.inFlight.delete(key);
    }
  }

  private recordError(error: unknown, context?: string): string {
    const message = error instanceof Error ? error.message : String(error);
    this.lastError = context ? `${context}: ${message}` : message;
    this.lastErrorAt = new Date().toISOString();
    console.error(context ? `${context}:` : 'Error de importación:', error);
    return message;
  }

  private async processImportFile(filePath: string): Promise<void> {
    const sha256 = await this.storage.sha256File(filePath);
    const duplicate = await this.prisma.book.findUnique({ where: { fileSha256: sha256 } });

    if (duplicate) {
      await unlink(filePath).catch(() => {});
      await this.createJob('WATCH', filePath, 'SKIPPED', `Duplicado de «${duplicate.title}»`);
      return;
    }

    const buffer = await readFile(filePath);
    await this.importBook({
      source: 'WATCH',
      label: filePath,
      buffer,
      sha256,
      path: filePath,
    });
  }

  private async waitForIdle(): Promise<void> {
    while (this.active.size > 0) {
      await Promise.allSettled([...this.active]);
    }
  }

  private async upsertSeries(name?: string): Promise<string | null> {
    if (!name) return null;

    const series = await this.resolveOrCreateSeries(name);
    return series.id;
  }

  private async resolveOrCreateSeries(name: string): Promise<Series> {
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

  private async upsertAuthors(creators: ParsedCreator[]): Promise<ResolvedAuthor[]> {
    const byKey = new Map<string, ResolvedAuthor>();
    let position = 0;

    for (const creator of creators) {
      const identityKeys = authorIdentityKeys(creator.name);
      if (identityKeys.length === 0) continue;

      const author = await this.resolveOrCreateAuthor(identityKeys, {
        name: normalizeAuthorDisplayName(creator.name),
        sortName: creator.fileAs ?? creator.name,
      });

      let canonical = author;
      if (author.mergedIntoId) {
        const target = await this.prisma.author.findUnique({ where: { id: author.mergedIntoId } });
        if (target) {
          canonical = target;
        }
      }

      const identityKey = identityKeys[0];
      if (!byKey.has(identityKey)) {
        byKey.set(identityKey, {
          id: canonical.id,
          name: canonical.name,
          sortName: canonical.sortName,
          role: mapAuthorRole(creator.role),
          position: position++,
        });
      }
    }

    return [...byKey.values()];
  }

  private async resolveOrCreateAuthor(
    identityKeys: string[],
    data: { name: string; sortName: string },
  ): Promise<Author> {
    const existing = await this.findAuthorByIdentity(identityKeys);
    if (existing) return existing;

    const normalizedKey = identityKeys[0];
    try {
      return await this.prisma.author.create({
        data: { ...data, normalizedKey },
      });
    } catch (error) {
      if (isUniqueConstraint(error)) {
        const byKey = await this.prisma.author.findUnique({ where: { normalizedKey } });
        if (byKey) return byKey;
        const retry = await this.findAuthorByIdentity(identityKeys);
        if (retry) return retry;
      }
      throw error;
    }
  }

  private findAuthorByIdentity(identityKeys: string[]): Promise<Author | null> {
    return this.prisma.author.findFirst({
      where: { normalizedKey: { in: identityKeys } },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async upsertTags(subjects: string[]): Promise<Array<{ id: string }>> {
    const bySlug = new Map<string, { id: string }>();

    for (const subject of subjects) {
      const slug = slugify(subject);
      if (!slug || bySlug.has(slug)) continue;

      const tag = await this.resolveOrCreateTag(subject, slug);
      bySlug.set(slug, { id: tag.id });
    }

    return [...bySlug.values()];
  }

  private async resolveOrCreateTag(name: string, slug: string): Promise<Tag> {
    try {
      return await this.prisma.tag.upsert({
        where: { slug },
        update: {},
        create: { name, slug },
      });
    } catch (error) {
      if (isUniqueConstraint(error)) {
        const existing = await this.prisma.tag.findUnique({ where: { slug } });
        if (existing) return existing;
      }
      throw error;
    }
  }

  private createJob(
    source: ImportSource,
    label: string,
    status: 'SKIPPED' | 'FAILED',
    message: string,
  ): Promise<ImportJob> {
    return this.prisma.importJob.create({
      data: { source, path: label, status, message, finishedAt: new Date() },
    });
  }

  private async syncBookThemes(bookId: string): Promise<void> {
    try {
      await this.themes.syncBook(bookId);
    } catch (error) {
      console.error(`No se pudieron asignar categorías al libro ${bookId}:`, error);
    }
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

function createRescanState(): RescanState {
  return {
    running: false,
    path: null,
    total: 0,
    processed: 0,
    imported: 0,
    skipped: 0,
    failed: 0,
    failures: [],
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

function isUniqueConstraint(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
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

function pathKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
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

function sanitizeUploadFileName(value: string): string {
  const base = path.basename(value).normalize('NFC');
  const safe = base
    .replace(/[/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!safe) return 'libro.epub';
  return /\.epub$/i.test(safe) ? safe : `${safe}.epub`;
}

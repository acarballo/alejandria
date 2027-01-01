import { Injectable, OnModuleInit } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, copyFile, mkdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { SettingsService } from '../settings/settings.service';
import { buildBookSegments, collisionSuffix, type BookSegments, type NamingInput } from './naming';

export interface ReservedBook {
  segments: BookSegments;
  directory: string;
}

export interface BookCoverFile {
  path: string;
  mimeType: string;
  limited: boolean;
}

export interface CoverImageInfo {
  width: number | null;
  height: number | null;
  format: string | null;
}

export interface CoverFileInfo extends CoverImageInfo {
  bytes: number | null;
}

@Injectable()
export class StorageService implements OnModuleInit {
  constructor(private readonly settings: SettingsService) {}

  get libraryDir(): string {
    return this.settings.libraryDir;
  }

  get importDir(): string {
    return this.settings.importDir;
  }

  get mediaDir(): string {
    return this.settings.mediaDir;
  }

  get coverDir(): string {
    return path.join(this.mediaDir, 'covers');
  }

  async onModuleInit(): Promise<void> {
    await this.ensureDirs();
  }

  async ensureDirs(): Promise<void> {
    await mkdir(this.libraryDir, { recursive: true });
    await mkdir(this.importDir, { recursive: true });
    await mkdir(this.coverDir, { recursive: true });
  }

  sha256File(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = createHash('sha256');
      const stream = createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(hash.digest('hex')));
    });
  }

  sha256Buffer(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  async reserveBookDirectory(input: NamingInput): Promise<ReservedBook> {
    await mkdir(this.libraryDir, { recursive: true });

    for (let attempt = 0; attempt < 25; attempt += 1) {
      const suffix = attempt === 0 ? undefined : collisionSuffix(input.sha256, attempt - 1);
      const segments = buildBookSegments(input, suffix);
      const authorDirectory = path.join(this.libraryDir, segments.authorDir);
      await mkdir(authorDirectory, { recursive: true });

      const directory = path.join(authorDirectory, segments.titleDir);
      try {
        await mkdir(directory);
        return { segments, directory };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
          throw error;
        }
      }
    }

    throw new Error('No se pudo reservar un directorio único para el libro');
  }

  async writeEpubFromBuffer(buffer: Buffer, reserved: ReservedBook): Promise<string> {
    const filePath = path.join(reserved.directory, reserved.segments.fileName);
    await writeFile(filePath, buffer);
    return filePath;
  }

  async moveEpubIntoReserved(sourcePath: string, reserved: ReservedBook): Promise<string> {
    const filePath = path.join(reserved.directory, reserved.segments.fileName);

    try {
      await rename(sourcePath, filePath);
    } catch {
      await copyFile(sourcePath, filePath);
      await unlink(sourcePath);
    }

    return filePath;
  }

  async writeSidecars(directory: string, opf: string, cover?: Buffer): Promise<void> {
    if (cover) {
      await sharp(cover).rotate().jpeg({ quality: 85 }).toFile(path.join(directory, 'cover.jpg'));
    }

    await this.writeOpf(directory, opf);
  }

  async writeOpf(directory: string, opf: string): Promise<void> {
    const destination = path.join(directory, 'metadata.opf');
    const temporary = `${destination}.tmp`;
    await writeFile(temporary, opf, 'utf8');
    await rename(temporary, destination);
  }

  async writeCoverJpegFromBuffer(cover: Buffer, directory: string): Promise<boolean> {
    if (!(await this.pathExists(directory))) return false;

    const destination = path.join(directory, 'cover.jpg');
    const temporary = `${destination}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(temporary, cover);
    await rename(temporary, destination);
    return true;
  }

  async writeCoverJpegFromHash(coverHash: string, directory: string): Promise<boolean> {
    for (const size of ['md', 'sm']) {
      const webp = path.join(this.coverDir, `${coverHash}-${size}.webp`);
      if (!(await this.pathExists(webp))) continue;

      await sharp(webp).jpeg({ quality: 85 }).toFile(path.join(directory, 'cover.jpg'));
      return true;
    }

    return false;
  }

  async moveCoverAsJpeg(sourcePath: string, directory: string): Promise<void> {
    const destination = path.join(directory, 'cover.jpg');
    if (path.resolve(sourcePath) === path.resolve(destination)) {
      return;
    }

    await sharp(sourcePath).rotate().jpeg({ quality: 85 }).toFile(destination);
    await unlink(sourcePath);
  }

  async movePath(sourcePath: string, destinationPath: string): Promise<void> {
    try {
      await rename(sourcePath, destinationPath);
    } catch {
      await copyFile(sourcePath, destinationPath);
      await unlink(sourcePath);
    }
  }

  async findBookCoverFile(
    book: { filePath: string; coverHash: string | null },
    variant: 'full' | 'preview' = 'full',
  ): Promise<BookCoverFile | null> {
    const directory = path.dirname(book.filePath);
    const localCovers: BookCoverFile[] = [
      { path: path.join(directory, 'cover.jpg'), mimeType: 'image/jpeg', limited: false },
      { path: path.join(directory, 'cover.jpeg'), mimeType: 'image/jpeg', limited: false },
      { path: path.join(directory, 'cover.png'), mimeType: 'image/png', limited: false },
    ];
    const variants: BookCoverFile[] = book.coverHash
      ? [
          {
            path: path.join(this.coverDir, `${book.coverHash}-md.webp`),
            mimeType: 'image/webp',
            limited: true,
          },
          {
            path: path.join(this.coverDir, `${book.coverHash}-sm.webp`),
            mimeType: 'image/webp',
            limited: true,
          },
        ]
      : [];
    const candidates =
      variant === 'preview' ? [...variants, ...localCovers] : [...localCovers, ...variants];

    for (const candidate of candidates) {
      if (await this.pathExists(candidate.path)) return candidate;
    }
    return null;
  }

  async inspectCoverFile(filePath: string): Promise<CoverFileInfo> {
    const [info, metadata] = await Promise.all([stat(filePath), sharp(filePath).metadata()]);
    return {
      width: metadata.width ?? null,
      height: metadata.height ?? null,
      format: metadata.format ?? null,
      bytes: info.size,
    };
  }

  async inspectImageBuffer(buffer: Buffer): Promise<CoverImageInfo> {
    const metadata = await sharp(buffer).metadata();
    return {
      width: metadata.width ?? null,
      height: metadata.height ?? null,
      format: metadata.format ?? null,
    };
  }

  async pathExists(target: string): Promise<boolean> {
    try {
      await access(target);
      return true;
    } catch {
      return false;
    }
  }

  async writeCoverVariants(cover: Buffer, key: string): Promise<string> {
    await this.ensureDirs();

    const variants = [
      { suffix: 'sm', width: 200, quality: 80 },
      { suffix: 'md', width: 400, quality: 82 },
    ];

    for (const { suffix, width, quality } of variants) {
      await sharp(cover)
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality })
        .toFile(path.join(this.coverDir, `${key}-${suffix}.webp`));
    }

    return key;
  }

  coverUrl(key: string, size: 'sm' | 'md'): string {
    return `/media/covers/${key}-${size}.webp`;
  }
}

import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

@Injectable()
export class StorageService implements OnModuleInit {
  readonly libraryDir: string;
  readonly mediaDir: string;
  readonly coverDir: string;

  constructor(config: ConfigService) {
    this.libraryDir = path.resolve(config.get<string>('LIBRARY_DIR') ?? './storage/library');
    this.mediaDir = path.resolve(config.get<string>('MEDIA_DIR') ?? './storage/media');
    this.coverDir = path.join(this.mediaDir, 'covers');
  }

  async onModuleInit(): Promise<void> {
    await this.ensureDirs();
  }

  async ensureDirs(): Promise<void> {
    await mkdir(this.libraryDir, { recursive: true });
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

  async saveToLibrary(buffer: Buffer, originalName: string, sha256: string): Promise<string> {
    await this.ensureDirs();
    const base = safeBaseName(originalName);
    const fileName = `${sha256.slice(0, 16)}-${base}.epub`;
    const destination = path.join(this.libraryDir, fileName);
    await writeFile(destination, buffer);
    return destination;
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

function safeBaseName(originalName: string): string {
  const withoutExt = originalName.replace(/\.epub$/i, '');
  const safe = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  return safe || 'libro';
}

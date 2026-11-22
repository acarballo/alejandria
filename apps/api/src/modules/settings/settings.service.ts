import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { AppSettings } from '@alejandria/shared';

interface StoredSettings {
  libraryDir: string;
  importDir: string;
}

type Listener = () => void | Promise<void>;

@Injectable()
export class SettingsService {
  readonly mediaDir: string;
  readonly settingsFile: string;
  private libraryPath: string;
  private importPath: string;
  private readonly listeners = new Set<Listener>();

  constructor(config: ConfigService) {
    this.mediaDir = path.resolve(config.get<string>('MEDIA_DIR') ?? './storage/media');
    this.settingsFile = path.resolve(
      config.get<string>('SETTINGS_FILE') ?? './storage/settings.json',
    );

    this.libraryPath = path.resolve(config.get<string>('LIBRARY_DIR') ?? './storage/library');
    this.importPath = path.resolve(config.get<string>('IMPORT_DIR') ?? './storage/import');

    const stored = this.read();
    if (stored?.libraryDir) this.libraryPath = path.resolve(stored.libraryDir);
    if (stored?.importDir) this.importPath = path.resolve(stored.importDir);

    this.persist();
  }

  get libraryDir(): string {
    return this.libraryPath;
  }

  get importDir(): string {
    return this.importPath;
  }

  get(): AppSettings {
    return {
      libraryDir: this.libraryPath,
      importDir: this.importPath,
      mediaDir: this.mediaDir,
    };
  }

  async update(patch: { libraryDir?: string; importDir?: string }): Promise<AppSettings> {
    const nextLibrary = patch.libraryDir ? path.resolve(patch.libraryDir) : this.libraryPath;
    const nextImport = patch.importDir ? path.resolve(patch.importDir) : this.importPath;

    if (nextLibrary === nextImport) {
      throw new BadRequestException(
        'La carpeta de la biblioteca y la de importación deben ser distintas',
      );
    }

    try {
      await mkdir(nextLibrary, { recursive: true });
      await mkdir(nextImport, { recursive: true });
    } catch {
      throw new BadRequestException('No se pudieron crear los directorios indicados');
    }

    this.libraryPath = nextLibrary;
    this.importPath = nextImport;
    this.persist();
    await this.notify();

    return this.get();
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async notify(): Promise<void> {
    for (const listener of this.listeners) {
      await listener();
    }
  }

  private read(): Partial<StoredSettings> | null {
    try {
      if (!existsSync(this.settingsFile)) return null;
      const raw = JSON.parse(readFileSync(this.settingsFile, 'utf8')) as Partial<StoredSettings>;
      return raw && typeof raw === 'object' ? raw : null;
    } catch {
      return null;
    }
  }

  private persist(): void {
    mkdirSync(path.dirname(this.settingsFile), { recursive: true });
    const data: StoredSettings = {
      libraryDir: this.libraryPath,
      importDir: this.importPath,
    };
    writeFileSync(this.settingsFile, JSON.stringify(data, null, 2), 'utf8');
  }
}

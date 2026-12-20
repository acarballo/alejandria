import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { constants, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { access, mkdir, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import type {
  AppSettings,
  StoragePathKey,
  StoragePathStatus,
  StorageStatusResponse,
} from '@alejandria/shared';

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

  async checkStorage(): Promise<StorageStatusResponse> {
    const entries: Array<{ key: StoragePathKey; path: string }> = [
      { key: 'library', path: this.libraryPath },
      { key: 'import', path: this.importPath },
      { key: 'media', path: this.mediaDir },
    ];
    const paths = await Promise.all(entries.map((entry) => this.checkPath(entry.key, entry.path)));

    return { checkedAt: new Date().toISOString(), paths };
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

  private async checkPath(key: StoragePathKey, targetPath: string): Promise<StoragePathStatus> {
    const started = performance.now();
    let exists = false;
    let isDirectory = false;
    let readable = false;
    let writable = false;
    let filesystem: string | null = null;
    let freeBytes: number | null = null;
    let totalBytes: number | null = null;
    let error: string | null = null;
    let errorCode: string | null = null;

    try {
      const info = await stat(targetPath);
      exists = true;
      isDirectory = info.isDirectory();
      if (!isDirectory) {
        error = 'La ruta existe pero no es un directorio.';
        errorCode = 'ENOTDIR';
      }
    } catch (cause) {
      errorCode = errorCodeOf(cause);
      error = describeStorageError(cause, errorCode);
    }

    if (exists && isDirectory) {
      try {
        await access(targetPath, constants.R_OK);
        readable = true;
      } catch (cause) {
        const code = errorCodeOf(cause);
        if (!error) {
          errorCode = code;
          error = permissionError(cause, code, 'lectura');
        }
      }

      try {
        await access(targetPath, constants.W_OK);
        writable = true;
      } catch (cause) {
        const code = errorCodeOf(cause);
        if (!error) {
          errorCode = code;
          error = permissionError(cause, code, 'escritura');
        }
      }

      if (readable && writable) {
        try {
          const info = await statfs(targetPath);
          filesystem = describeFilesystem(info.type);
          totalBytes = finiteBytes(info.blocks * info.bsize);
          freeBytes = finiteBytes(info.bavail * info.bsize);
        } catch (cause) {
          const code = errorCodeOf(cause);
          if (code === 'ESTALE' || code === 'EIO' || code === 'EROFS') {
            errorCode = code;
            error = describeStorageError(cause, code);
          }
        }
      }
    }

    return {
      key,
      path: targetPath,
      ok: exists && isDirectory && readable && writable && !error,
      exists,
      isDirectory,
      readable,
      writable,
      filesystem,
      freeBytes,
      totalBytes,
      latencyMs: Math.round((performance.now() - started) * 10) / 10,
      error,
      errorCode,
      checkedAt: new Date().toISOString(),
    };
  }
}

function errorCodeOf(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return null;
}

function describeStorageError(error: unknown, code: string | null): string {
  switch (code) {
    case 'ENOENT':
      return 'La ruta no existe.';
    case 'EACCES':
    case 'EPERM':
      return 'Sin permisos para acceder a la ruta.';
    case 'ENOTDIR':
      return 'La ruta existe pero no es un directorio.';
    case 'ESTALE':
      return 'El montaje está obsoleto o desconectado.';
    case 'EROFS':
      return 'El sistema de archivos es de solo lectura.';
    case 'EIO':
      return 'Error de entrada/salida al acceder a la ruta.';
    case 'ETIMEDOUT':
      return 'La ruta no respondió a tiempo.';
    case 'ELOOP':
      return 'Demasiados enlaces simbólicos en la ruta.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'No se pudo comprobar la ruta.';
  }
}

function permissionError(
  error: unknown,
  code: string | null,
  operation: 'lectura' | 'escritura',
): string {
  if (code === 'EACCES' || code === 'EPERM') {
    return `Sin permisos de ${operation}.`;
  }
  return describeStorageError(error, code);
}

function finiteBytes(value: number): number | null {
  return Number.isFinite(value) && value >= 0 ? value : null;
}

const FILESYSTEM_NAMES: Record<number, string> = {
  0xef53: 'ext2/ext3/ext4',
  0x6969: 'NFS',
  0x517b: 'SMB',
  0xfe534d42: 'SMB2/SMB3',
  0x01021994: 'tmpfs',
  0x794c7630: 'overlayfs',
  0x58465342: 'XFS',
  0x9123683e: 'Btrfs',
  0x4d44: 'FAT',
  0x65735546: 'FUSE',
  0x2fc12fc1: 'ZFS',
  0x9fa0: 'proc',
};

function describeFilesystem(type: number): string | null {
  if (!type) return null;
  return FILESYSTEM_NAMES[type] ?? `0x${(type >>> 0).toString(16)}`;
}

import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import type {
  BookMetadataDetailsResponse,
  IsbnCandidate,
  IsbnCandidateSource,
  IsbnCandidatesResponse,
  MetadataCoverInfo,
  MetadataDetailResult,
  MetadataProviderInfo,
  MetadataProviderResult,
} from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { normalizeIsbn13 } from './isbn';
import { normalizeLanguage } from './normalize';
import { candidateScore } from './ranking';
import type {
  MetadataCandidate,
  MetadataProvider,
  MetadataQuery,
  ProviderMetadataDetail,
  ProviderRuntimeConfig,
} from './metadata-provider.interface';
import type { MetadataProviderPatch } from './metadata-settings.service';
import { MetadataSettingsService } from './metadata-settings.service';
import { MetadataProviderRegistry } from './metadata-provider.registry';

const CACHE_TTL_MS = 5 * 60 * 1000;
const PROVIDER_TIMEOUT_MS = 20_000;
const MAX_CANDIDATES = 30;

interface ProviderAnswer {
  provider: MetadataProvider;
  config: ProviderRuntimeConfig;
  status: MetadataProviderResult['status'];
  candidates: MetadataCandidate[];
  error?: string | null;
}

interface ProviderDetailAnswer {
  provider: MetadataProvider;
  config: ProviderRuntimeConfig;
  status: MetadataProviderResult['status'];
  detail: ProviderMetadataDetail | null;
  error?: string | null;
}

@Injectable()
export class MetadataService implements OnModuleDestroy {
  private readonly cache = new Map<string, { expiresAt: number; value: IsbnCandidatesResponse }>();
  private readonly detailCache = new Map<
    string,
    { expiresAt: number; value: BookMetadataDetailsResponse }
  >();
  private readonly unsubscribeSettings: () => void;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: MetadataProviderRegistry,
    private readonly metadataSettings: MetadataSettingsService,
    private readonly storage: StorageService,
  ) {
    this.unsubscribeSettings = this.metadataSettings.onChange(() => {
      this.cache.clear();
      this.detailCache.clear();
    });
  }

  onModuleDestroy(): void {
    this.unsubscribeSettings();
  }

  async isbnCandidates(bookId: string): Promise<IsbnCandidatesResponse> {
    const cached = this.cache.get(bookId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: {
        id: true,
        title: true,
        language: true,
        publishedDate: true,
        authors: {
          orderBy: { position: 'asc' },
          include: { author: true },
        },
      },
    });

    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const primaryAuthor = book.authors.find((entry) => entry.role === 'AUTHOR') ?? book.authors[0];
    const query: MetadataQuery = {
      title: book.title,
      author: primaryAuthor?.author.name ?? null,
      year: book.publishedDate?.getUTCFullYear() ?? null,
      language: book.language,
    };

    const answers = await Promise.all(
      this.registry.list().map((provider) => this.runProvider(provider, query)),
    );
    const candidates = this.mergeCandidates(answers, query);

    const response: IsbnCandidatesResponse = {
      bookId: book.id,
      query: {
        title: query.title,
        author: query.author,
        year: query.year,
      },
      providers: answers.map((answer) => ({
        id: answer.provider.id,
        label: answer.provider.label,
        enabled: answer.config.enabled,
        configured: answer.provider.isConfigured(answer.config),
        status: answer.status,
        count: answer.candidates.length,
        error: answer.error ?? null,
      })),
      candidates,
    };

    if (!answers.some((answer) => answer.status === 'error')) {
      this.cache.set(bookId, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        value: response,
      });
    }

    return response;
  }

  async bookDetails(bookId: string): Promise<BookMetadataDetailsResponse> {
    const cached = this.detailCache.get(bookId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const book = await this.prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true, isbn13: true, filePath: true, coverHash: true },
    });
    if (!book) {
      throw new NotFoundException('Libro no encontrado');
    }

    const isbn = normalizeIsbn13(book.isbn13 ?? '');
    if (!isbn) {
      throw new BadRequestException('El libro no tiene un ISBN válido');
    }

    const answers = await Promise.all(
      this.registry.list().map((provider) => this.runDetailProvider(provider, isbn)),
    );
    const details: MetadataDetailResult[] = [];

    for (const answer of answers) {
      if (answer.status !== 'ok' || !answer.detail) continue;
      const { isbn13, sourceUrl, ...fields } = answer.detail;
      details.push({
        provider: answer.provider.id,
        providerLabel: answer.provider.label,
        sourceUrl,
        isbn13,
        fields,
      });
    }

    const detailsWithCovers = await Promise.all(
      details.map(async (detail) => ({
        ...detail,
        cover: await this.inspectProviderCover(detail.fields.coverUrl ?? null),
      })),
    );
    const currentCover = await this.inspectCurrentCover({
      id: book.id,
      filePath: book.filePath,
      coverHash: book.coverHash,
    });

    const response: BookMetadataDetailsResponse = {
      bookId: book.id,
      isbn13: isbn,
      providers: answers.map((answer) => ({
        id: answer.provider.id,
        label: answer.provider.label,
        enabled: answer.config.enabled,
        configured: answer.provider.isConfigured(answer.config),
        status: answer.status,
        count: answer.detail ? 1 : 0,
        error: answer.error ?? null,
      })),
      details: detailsWithCovers,
      currentCover,
    };

    if (!answers.some((answer) => answer.status === 'error')) {
      this.detailCache.set(bookId, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        value: response,
      });
    }

    return response;
  }

  async bookDetailForImport(bookId: string, providerId: string): Promise<MetadataDetailResult> {
    const response = await this.bookDetails(bookId);
    const detail = response.details.find((entry) => entry.provider === providerId);
    if (!detail) {
      throw new NotFoundException('No hay metadatos disponibles para ese proveedor');
    }
    return detail;
  }

  invalidateBook(bookId: string): void {
    this.cache.delete(bookId);
    this.detailCache.delete(bookId);
  }

  assertProviderAvailable(providerId: string): void {
    const provider = this.registry.get(providerId);
    if (!provider) {
      throw new BadRequestException('Proveedor de metadatos no encontrado');
    }
    const config = this.metadataSettings.getConfig(provider.id, provider.defaultEnabled);
    if (!config.enabled) {
      throw new BadRequestException(`${provider.label} no está habilitado.`);
    }
    if (!provider.isConfigured(config)) {
      throw new BadRequestException(`${provider.label} no está configurado.`);
    }
  }

  async findProviderDetailByIsbn(
    providerId: string,
    isbn13: string,
  ): Promise<ProviderMetadataDetail | null> {
    const provider = this.registry.get(providerId);
    if (!provider?.findDetailsByIsbn) return null;
    const config = this.metadataSettings.getConfig(provider.id, provider.defaultEnabled);
    if (!config.enabled) {
      throw new BadRequestException(`${provider.label} no está habilitado.`);
    }
    if (!provider.isConfigured(config)) {
      throw new BadRequestException(`${provider.label} no está configurado.`);
    }
    const isbn = normalizeIsbn13(isbn13);
    if (!isbn) return null;
    return withTimeout(provider.findDetailsByIsbn(isbn, config), PROVIDER_TIMEOUT_MS);
  }

  private async inspectCurrentCover(book: {
    id: string;
    filePath: string;
    coverHash: string | null;
  }): Promise<MetadataCoverInfo | null> {
    const file = await this.storage.findBookCoverFile(book, 'full');
    if (!file) return null;

    const info: MetadataCoverInfo = {
      url: `/api/admin/books/${book.id}/cover?variant=preview`,
      fullUrl: `/api/admin/books/${book.id}/cover?variant=full`,
      width: null,
      height: null,
      bytes: null,
      format: null,
      limited: file.limited,
      error: null,
    };

    try {
      const metadata = await this.storage.inspectCoverFile(file.path);
      return { ...info, ...metadata };
    } catch (error) {
      return {
        ...info,
        limited: true,
        error: error instanceof Error ? error.message : 'No se pudo inspeccionar la portada',
      };
    }
  }

  private async inspectProviderCover(coverUrl: string | null): Promise<MetadataCoverInfo | null> {
    if (!coverUrl) return null;

    const info: MetadataCoverInfo = {
      url: coverUrl,
      fullUrl: coverUrl,
      width: null,
      height: null,
      bytes: null,
      format: null,
      limited: false,
      error: null,
    };

    try {
      const url = new URL(coverUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('La URL de la portada no es válida');
      }
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Alejandria/0.1 (self-hosted library)' },
        redirect: 'follow',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        throw new Error(`El proveedor respondió ${response.status}`);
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
      const metadata = await this.storage.inspectImageBuffer(buffer);
      return { ...info, ...metadata, bytes: buffer.length };
    } catch (error) {
      return {
        ...info,
        error: error instanceof Error ? error.message : 'No se pudo inspeccionar la portada',
      };
    }
  }

  listProviders(): MetadataProviderInfo[] {
    return this.registry.list().map((provider) => this.providerInfo(provider));
  }

  async updateProvider(id: string, patch: MetadataProviderPatch): Promise<MetadataProviderInfo> {
    const provider = this.registry.get(id);
    if (!provider) {
      throw new NotFoundException('Proveedor de metadatos no encontrado');
    }

    await this.metadataSettings.update(id, patch);
    return this.providerInfo(provider);
  }

  async testProvider(id: string): Promise<{ ok: true }> {
    const provider = this.registry.get(id);
    if (!provider) {
      throw new NotFoundException('Proveedor de metadatos no encontrado');
    }

    const config = this.metadataSettings.getConfig(provider.id, provider.defaultEnabled);
    if (!provider.isConfigured(config)) {
      throw new BadRequestException('El proveedor no está configurado.');
    }
    if (!provider.test) {
      throw new BadRequestException('Este proveedor no permite probar la conexión.');
    }

    await provider.test(config);
    return { ok: true };
  }

  private async runProvider(
    provider: MetadataProvider,
    query: MetadataQuery,
  ): Promise<ProviderAnswer> {
    const config = this.metadataSettings.getConfig(provider.id, provider.defaultEnabled);

    if (!config.enabled) {
      return { provider, config, status: 'disabled', candidates: [] };
    }

    if (!provider.isConfigured(config)) {
      return { provider, config, status: 'unconfigured', candidates: [] };
    }

    try {
      const candidates = await withTimeout(
        provider.findIsbnCandidates(query, config),
        PROVIDER_TIMEOUT_MS,
      );
      return { provider, config, status: 'ok', candidates };
    } catch (error) {
      const message =
        error instanceof HttpException
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Error consultando el proveedor';
      return { provider, config, status: 'error', candidates: [], error: message };
    }
  }

  private async runDetailProvider(
    provider: MetadataProvider,
    isbn13: string,
  ): Promise<ProviderDetailAnswer> {
    const config = this.metadataSettings.getConfig(provider.id, provider.defaultEnabled);

    if (!config.enabled) {
      return { provider, config, status: 'disabled', detail: null };
    }
    if (!provider.isConfigured(config)) {
      return { provider, config, status: 'unconfigured', detail: null };
    }
    if (!provider.findDetailsByIsbn) {
      return {
        provider,
        config,
        status: 'error',
        detail: null,
        error: 'Proveedor sin soporte de detalle',
      };
    }

    try {
      const detail = await withTimeout(
        provider.findDetailsByIsbn(isbn13, config),
        PROVIDER_TIMEOUT_MS,
      );
      return { provider, config, status: 'ok', detail };
    } catch (error) {
      const message =
        error instanceof HttpException
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Error consultando el proveedor';
      return { provider, config, status: 'error', detail: null, error: message };
    }
  }

  private mergeCandidates(answers: ProviderAnswer[], query: MetadataQuery): IsbnCandidate[] {
    const merged = new Map<string, IsbnCandidate>();
    const targetLanguage = normalizeLanguage(query.language);

    for (const answer of answers) {
      if (answer.status !== 'ok') continue;

      for (const candidate of answer.candidates) {
        const source: IsbnCandidateSource = {
          provider: answer.provider.id,
          providerLabel: answer.provider.label,
          sourceUrl: candidate.sourceUrl,
        };
        const existing = merged.get(candidate.isbn13);

        if (existing) {
          if (!existing.sources.some((entry) => entry.provider === source.provider)) {
            existing.sources.push(source);
          }
          continue;
        }

        merged.set(candidate.isbn13, {
          ...candidate,
          sources: [source],
        });
      }
    }

    return [...merged.values()]
      .map((candidate) => ({
        candidate,
        score: candidateScore(candidate, query.title, targetLanguage, query.year),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_CANDIDATES)
      .map(({ candidate }) => candidate);
  }

  private providerInfo(provider: MetadataProvider): MetadataProviderInfo {
    const config = this.metadataSettings.getConfig(provider.id, provider.defaultEnabled);
    const configured = provider.isConfigured(config);

    return {
      id: provider.id,
      label: provider.label,
      description: provider.description,
      capabilities: provider.capabilities,
      configFields: provider.configFields,
      enabled: config.enabled,
      configured,
      hasToken: Boolean(config.apiToken),
      tokenPreview: tokenPreview(config.apiToken),
      available: config.enabled && configured,
      testable: Boolean(provider.test),
    };
  }
}

function tokenPreview(token: string | null): string | null {
  if (!token) return null;
  return token.length <= 6 ? '••••••' : `${token.slice(0, 6)}…`;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('El proveedor tardó demasiado en responder'));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

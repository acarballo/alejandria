import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { BookDetail } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthorsService } from '../authors/authors.service';
import { BOOK_DETAIL_INCLUDE, toBookDetail } from '../books/book.mapper';
import { BooksService } from '../books/books.service';
import { ListBooksQueryDto } from '../books/dto/list-books-query.dto';
import { CategoriesService } from '../categories/categories.service';
import { SearchPaginationQueryDto } from '../../common/dto/search-pagination-query.dto';
import { SeriesService } from '../series/series.service';
import { StorageService } from '../storage/storage.service';
import { TagsService } from '../tags/tags.service';
import {
  OPDS2_TYPE,
  OPDS_ACQUISITION_TYPE,
  OPDS_NAVIGATION_TYPE,
  OPDS_V1,
  OPDS_V2,
  OPENSEARCH_TYPE,
} from './opds.constants';
import { OpdsBooksQueryDto, OpdsNavigationQueryDto } from './opds.dto';
import {
  renderAcquisitionFeed,
  renderNavigationFeed,
  renderOpenSearchDescription,
  renderOpds2AcquisitionFeed,
  renderOpds2NavigationFeed,
} from './opds.serializer';
import type {
  AcquisitionFeed,
  BookEntry,
  NavigationEntry,
  NavigationFeed,
  Opds2Feed,
} from './opds.types';

type FeedVersion = 'v1' | 'v2';

interface DetailedBook {
  book: BookDetail;
  updatedAt: string;
}

@Injectable()
export class OpdsService {
  private readonly defaultLimit = 30;
  private readonly maxLimit = 50;
  private readonly coverUrl = (hash: string) => this.storage.coverUrl(hash, 'sm');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly booksService: BooksService,
    private readonly authorsService: AuthorsService,
    private readonly seriesService: SeriesService,
    private readonly categoriesService: CategoriesService,
    private readonly tagsService: TagsService,
    private readonly config: ConfigService,
  ) {}

  rootV1(req: Request): string {
    return renderNavigationFeed(this.rootFeed(req, 'v1'));
  }

  rootV2(req: Request): Opds2Feed {
    return renderOpds2NavigationFeed(this.rootFeed(req, 'v2'));
  }

  async booksV1(req: Request, query: OpdsBooksQueryDto): Promise<string> {
    return renderAcquisitionFeed(await this.bookFeed(req, query, 'v1'));
  }

  async booksV2(req: Request, query: OpdsBooksQueryDto): Promise<Opds2Feed> {
    return renderOpds2AcquisitionFeed(await this.bookFeed(req, query, 'v2'));
  }

  async authorsV1(req: Request, query: OpdsNavigationQueryDto): Promise<string> {
    return renderNavigationFeed(await this.authorsFeed(req, query, 'v1'));
  }

  async authorsV2(req: Request, query: OpdsNavigationQueryDto): Promise<Opds2Feed> {
    return renderOpds2NavigationFeed(await this.authorsFeed(req, query, 'v2'));
  }

  async seriesV1(req: Request, query: OpdsNavigationQueryDto): Promise<string> {
    return renderNavigationFeed(await this.seriesFeed(req, query, 'v1'));
  }

  async seriesV2(req: Request, query: OpdsNavigationQueryDto): Promise<Opds2Feed> {
    return renderOpds2NavigationFeed(await this.seriesFeed(req, query, 'v2'));
  }

  async categoriesV1(req: Request, query: OpdsNavigationQueryDto): Promise<string> {
    return renderNavigationFeed(await this.categoriesFeed(req, query, 'v1'));
  }

  async categoriesV2(req: Request, query: OpdsNavigationQueryDto): Promise<Opds2Feed> {
    return renderOpds2NavigationFeed(await this.categoriesFeed(req, query, 'v2'));
  }

  async tagsV1(req: Request, query: OpdsNavigationQueryDto): Promise<string> {
    return renderNavigationFeed(await this.tagsFeed(req, query, 'v1'));
  }

  async tagsV2(req: Request, query: OpdsNavigationQueryDto): Promise<Opds2Feed> {
    return renderOpds2NavigationFeed(await this.tagsFeed(req, query, 'v2'));
  }

  openSearch(req: Request): string {
    const atomTemplate = `${this.absolute(req, `${OPDS_V1}/search`)}?q={searchTerms}`;
    const jsonTemplate = `${this.absolute(req, `${OPDS_V2}/books`)}?q={searchTerms}`;
    return renderOpenSearchDescription(atomTemplate, jsonTemplate);
  }

  private rootFeed(req: Request, version: FeedVersion): NavigationFeed {
    const base = this.base(version);
    const feedType = version === 'v1' ? OPDS_NAVIGATION_TYPE : OPDS2_TYPE;
    const acquisitionType = version === 'v1' ? OPDS_ACQUISITION_TYPE : OPDS2_TYPE;
    const updated = new Date().toISOString();

    const entries: NavigationEntry[] = [
      {
        id: 'urn:alejandria:opds:recent',
        title: 'Recientes',
        updated,
        summary: 'Últimas incorporaciones a la biblioteca',
        href: this.endpoint(req, `${base}/books`, { sort: 'recent' }),
        type: acquisitionType,
      },
      {
        id: 'urn:alejandria:opds:titles',
        title: 'Todos los libros',
        updated,
        summary: 'Catálogo completo ordenado por título',
        href: this.endpoint(req, `${base}/books`, { sort: 'title' }),
        type: acquisitionType,
      },
      {
        id: 'urn:alejandria:opds:by-author',
        title: 'Por autor',
        updated,
        summary: 'Catálogo completo ordenado por autor',
        href: this.endpoint(req, `${base}/books`, { sort: 'author' }),
        type: acquisitionType,
      },
      {
        id: 'urn:alejandria:opds:authors',
        title: 'Autores',
        updated,
        summary: 'Explorar la biblioteca por autor',
        href: this.endpoint(req, `${base}/authors`),
        type: feedType,
      },
      {
        id: 'urn:alejandria:opds:series',
        title: 'Series',
        updated,
        summary: 'Explorar la biblioteca por serie',
        href: this.endpoint(req, `${base}/series`),
        type: feedType,
      },
      {
        id: 'urn:alejandria:opds:categories',
        title: 'Categorías',
        updated,
        summary: 'Explorar la biblioteca por categoría',
        href: this.endpoint(req, `${base}/categories`),
        type: feedType,
      },
      {
        id: 'urn:alejandria:opds:tags',
        title: 'Etiquetas',
        updated,
        summary: 'Explorar la biblioteca por etiqueta',
        href: this.endpoint(req, `${base}/tags`),
        type: feedType,
      },
    ];

    return {
      id: `urn:alejandria:opds:${version}:root`,
      title: 'Alejandría',
      updated,
      selfHref: this.absolute(req, base),
      startHref: this.absolute(req, base),
      searchHref:
        version === 'v1'
          ? this.endpoint(req, `${base}/opensearch.xml`)
          : `${this.absolute(req, `${base}/books`)}{?q}`,
      searchType: version === 'v1' ? OPENSEARCH_TYPE : OPDS2_TYPE,
      searchTemplated: version === 'v2',
      entries,
    };
  }

  private async bookFeed(
    req: Request,
    query: OpdsBooksQueryDto,
    version: FeedVersion,
  ): Promise<AcquisitionFeed> {
    const normalized = this.normalizeBookQuery(query);
    const result = await this.booksService.list(normalized);
    const ids = result.items.map((item) => item.id);
    const detailed = await this.loadDetails(ids);
    const base = this.base(version);

    const entries: BookEntry[] = detailed.map((entry) => ({
      book: entry.book,
      updatedAt: entry.updatedAt,
      fileHref: this.endpoint(req, `${base}/books/${encodeURIComponent(entry.book.id)}/file`),
      imageHref: entry.book.coverUrl ? this.absolute(req, entry.book.coverUrl) : null,
      thumbnailHref: entry.book.coverUrl ? this.absolute(req, entry.book.coverUrl) : null,
    }));

    const page = result.page;
    const limit = result.limit;
    const nextHref = page * limit < result.total ? this.withPage(req, page + 1) : null;
    const prevHref = page > 1 ? this.withPage(req, page - 1) : null;

    return {
      id: `urn:alejandria:opds:${version}:books:${page}`,
      title: this.bookFeedTitle(normalized),
      updated: this.latestUpdate(entries),
      selfHref: this.requestUrl(req),
      startHref: this.absolute(req, this.base(version)),
      searchHref:
        version === 'v1'
          ? this.endpoint(req, `${base}/opensearch.xml`)
          : `${this.absolute(req, `${base}/books`)}{?q}`,
      searchType: version === 'v1' ? OPENSEARCH_TYPE : OPDS2_TYPE,
      searchTemplated: version === 'v2',
      upHref: this.absolute(req, this.base(version)),
      page,
      limit,
      total: result.total,
      nextHref,
      prevHref,
      entries,
    };
  }

  private async authorsFeed(
    req: Request,
    query: OpdsNavigationQueryDto,
    version: FeedVersion,
  ): Promise<NavigationFeed> {
    const normalized = this.normalizeNavigationQuery(query);
    const result = await this.authorsService.list(normalized);
    const base = this.base(version);
    const feedType = version === 'v1' ? OPDS_ACQUISITION_TYPE : OPDS2_TYPE;
    const updated = new Date().toISOString();

    const entries: NavigationEntry[] = result.items.map((author) => ({
      id: `urn:alejandria:author:${author.id}`,
      title: author.name,
      updated,
      summary: this.bookCountLabel(author.bookCount),
      bookCount: author.bookCount,
      href: this.endpoint(req, `${base}/books`, { author: author.id, sort: 'title' }),
      type: feedType,
    }));

    return this.navigationFeed(req, {
      version,
      title: 'Autores',
      section: 'authors',
      page: result.page,
      limit: result.limit,
      total: result.total,
      entries,
      nextHref:
        result.page * result.limit < result.total ? this.withPage(req, result.page + 1) : null,
      prevHref: result.page > 1 ? this.withPage(req, result.page - 1) : null,
    });
  }

  private async seriesFeed(
    req: Request,
    query: OpdsNavigationQueryDto,
    version: FeedVersion,
  ): Promise<NavigationFeed> {
    const normalized = this.normalizeNavigationQuery(query);
    const result = await this.seriesService.list(normalized);
    const base = this.base(version);
    const feedType = version === 'v1' ? OPDS_ACQUISITION_TYPE : OPDS2_TYPE;
    const updated = new Date().toISOString();

    const entries: NavigationEntry[] = result.items.map((series) => ({
      id: `urn:alejandria:series:${series.id}`,
      title: series.name,
      updated,
      summary: this.bookCountLabel(series.bookCount),
      bookCount: series.bookCount,
      href: this.endpoint(req, `${base}/books`, { series: series.id, sort: 'title' }),
      type: feedType,
    }));

    return this.navigationFeed(req, {
      version,
      title: 'Series',
      section: 'series',
      page: result.page,
      limit: result.limit,
      total: result.total,
      entries,
      nextHref:
        result.page * result.limit < result.total ? this.withPage(req, result.page + 1) : null,
      prevHref: result.page > 1 ? this.withPage(req, result.page - 1) : null,
    });
  }

  private async categoriesFeed(
    req: Request,
    query: OpdsNavigationQueryDto,
    version: FeedVersion,
  ): Promise<NavigationFeed> {
    const normalized = this.normalizeNavigationQuery(query);
    const all = await this.categoriesService.list();
    const filtered = this.filterByName(all, normalized.search);
    const result = this.paginate(filtered, normalized);
    const base = this.base(version);
    const feedType = version === 'v1' ? OPDS_ACQUISITION_TYPE : OPDS2_TYPE;
    const updated = new Date().toISOString();

    const entries: NavigationEntry[] = result.items.map((category) => ({
      id: `urn:alejandria:category:${category.id}`,
      title: category.name,
      updated,
      summary: this.bookCountLabel(category.bookCount),
      bookCount: category.bookCount,
      href: this.endpoint(req, `${base}/books`, { category: category.slug, sort: 'title' }),
      type: feedType,
    }));

    return this.navigationFeed(req, {
      version,
      title: 'Categorías',
      section: 'categories',
      page: result.page,
      limit: result.limit,
      total: result.total,
      entries,
      nextHref:
        result.page * result.limit < result.total ? this.withPage(req, result.page + 1) : null,
      prevHref: result.page > 1 ? this.withPage(req, result.page - 1) : null,
    });
  }

  private async tagsFeed(
    req: Request,
    query: OpdsNavigationQueryDto,
    version: FeedVersion,
  ): Promise<NavigationFeed> {
    const normalized = this.normalizeNavigationQuery(query);
    const all = await this.tagsService.list();
    const filtered = this.filterByName(all, normalized.search);
    const result = this.paginate(filtered, normalized);
    const base = this.base(version);
    const feedType = version === 'v1' ? OPDS_ACQUISITION_TYPE : OPDS2_TYPE;
    const updated = new Date().toISOString();

    const entries: NavigationEntry[] = result.items.map((tag) => ({
      id: `urn:alejandria:tag:${tag.id}`,
      title: tag.name,
      updated,
      summary: this.bookCountLabel(tag.bookCount),
      bookCount: tag.bookCount,
      href: this.endpoint(req, `${base}/books`, { tag: tag.slug, sort: 'title' }),
      type: feedType,
    }));

    return this.navigationFeed(req, {
      version,
      title: 'Etiquetas',
      section: 'tags',
      page: result.page,
      limit: result.limit,
      total: result.total,
      entries,
      nextHref:
        result.page * result.limit < result.total ? this.withPage(req, result.page + 1) : null,
      prevHref: result.page > 1 ? this.withPage(req, result.page - 1) : null,
    });
  }

  private navigationFeed(
    req: Request,
    input: {
      version: FeedVersion;
      title: string;
      section: string;
      page: number;
      limit: number;
      total: number;
      entries: NavigationEntry[];
      nextHref: string | null;
      prevHref: string | null;
    },
  ): NavigationFeed {
    return {
      id: `urn:alejandria:opds:${input.version}:${input.section}:${input.page}`,
      title: input.title,
      updated: new Date().toISOString(),
      selfHref: this.requestUrl(req),
      startHref: this.absolute(req, this.base(input.version)),
      searchHref:
        input.version === 'v1'
          ? this.endpoint(req, `${this.base(input.version)}/opensearch.xml`)
          : `${this.absolute(req, `${this.base(input.version)}/books`)}{?q}`,
      searchType: input.version === 'v1' ? OPENSEARCH_TYPE : OPDS2_TYPE,
      searchTemplated: input.version === 'v2',
      upHref: this.absolute(req, this.base(input.version)),
      page: input.page,
      limit: input.limit,
      total: input.total,
      nextHref: input.nextHref,
      prevHref: input.prevHref,
      entries: input.entries,
    };
  }

  private async loadDetails(ids: string[]): Promise<DetailedBook[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.prisma.book.findMany({
      where: { id: { in: ids } },
      include: BOOK_DETAIL_INCLUDE,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));

    return ids.flatMap((id) => {
      const row = byId.get(id);
      if (!row) return [];
      return [{ book: toBookDetail(row, this.coverUrl), updatedAt: row.updatedAt.toISOString() }];
    });
  }

  private normalizeBookQuery(query: OpdsBooksQueryDto): ListBooksQueryDto {
    const search = query.search ?? query.q ?? query.searchTerms ?? query.query;

    return {
      search: search?.trim() || undefined,
      author: query.author,
      series: query.series,
      category: query.category,
      tag: query.tag,
      language: query.language,
      decade: query.decade,
      sort: query.sort,
      page: Math.max(query.page ?? 1, 1),
      limit: Math.min(query.limit ?? this.defaultLimit, this.maxLimit),
    };
  }

  private normalizeNavigationQuery(query: OpdsNavigationQueryDto): SearchPaginationQueryDto {
    const search = query.search ?? query.q ?? query.searchTerms;

    return {
      search: search?.trim() || undefined,
      page: Math.max(query.page ?? 1, 1),
      limit: Math.min(query.limit ?? this.defaultLimit, this.maxLimit),
    };
  }

  private filterByName<T extends { name: string }>(items: T[], search?: string): T[] {
    if (!search) return items;
    const needle = search.toLocaleLowerCase('es');
    return items.filter((item) => item.name.toLocaleLowerCase('es').includes(needle));
  }

  private paginate<T>(
    items: T[],
    query: SearchPaginationQueryDto,
  ): { items: T[]; total: number; page: number; limit: number } {
    const page = query.page ?? 1;
    const limit = query.limit ?? this.defaultLimit;
    const start = (page - 1) * limit;

    return {
      items: items.slice(start, start + limit),
      total: items.length,
      page,
      limit,
    };
  }

  private bookFeedTitle(query: ListBooksQueryDto): string {
    if (query.search) {
      return `Búsqueda: ${query.search}`;
    }

    if (query.author) return 'Libros del autor';
    if (query.series) return 'Libros de la serie';
    if (query.category) return 'Libros de la categoría';
    if (query.tag) return 'Libros de la etiqueta';

    switch (query.sort) {
      case 'title':
        return 'Todos los libros';
      case 'author':
        return 'Libros por autor';
      default:
        return 'Recientes';
    }
  }

  private bookCountLabel(count: number): string {
    return `${count} ${count === 1 ? 'libro' : 'libros'}`;
  }

  private latestUpdate(entries: BookEntry[]): string {
    const latest = entries.reduce<string | null>(
      (current, entry) => (!current || entry.updatedAt > current ? entry.updatedAt : current),
      null,
    );

    return latest ?? new Date().toISOString();
  }

  private base(version: FeedVersion): string {
    return version === 'v1' ? OPDS_V1 : OPDS_V2;
  }

  private origin(req: Request): string {
    const configured = this.config.get<string>('PUBLIC_BASE_URL')?.trim();
    if (configured) {
      return configured.replace(/\/+$/, '');
    }

    const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
    const proto = forwardedProto || req.protocol;
    const host = forwardedHost || req.get('host') || 'localhost';

    return `${proto}://${host}`;
  }

  private absolute(req: Request, pathOrUrl: string): string {
    if (/^https?:\/\//i.test(pathOrUrl)) {
      return pathOrUrl;
    }

    return `${this.origin(req)}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  }

  private endpoint(
    req: Request,
    pathname: string,
    params: Record<string, string | number | undefined> = {},
  ): string {
    const url = new URL(pathname, this.origin(req));

    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }

    return url.toString();
  }

  private requestUrl(req: Request): string {
    return this.absolute(req, req.originalUrl);
  }

  private withPage(req: Request, page: number): string {
    const url = new URL(this.requestUrl(req));
    url.searchParams.set('page', String(page));
    return url.toString();
  }
}

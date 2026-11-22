import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';

export interface ParsedCreator {
  name: string;
  fileAs?: string;
  role?: string;
}

export interface ParsedMetadata {
  title: string;
  creators: ParsedCreator[];
  subjects: string[];
  language?: string;
  publisher?: string;
  publishedDate: Date | null;
  description?: string;
  isbn13?: string;
  seriesName?: string;
  seriesIndex?: number;
  pageCount?: number;
}

export interface ParsedEpub extends ParsedMetadata {
  cover?: { data: Buffer };
}

type XmlNode = Record<string, unknown>;

const ARRAY_TAGS = [
  'creator',
  'subject',
  'identifier',
  'meta',
  'item',
  'rootfile',
  'language',
  'publisher',
  'date',
  'title',
  'description',
];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ARRAY_TAGS.includes(name),
});

export async function parseEpub(buffer: Buffer): Promise<ParsedEpub> {
  const zip = await JSZip.loadAsync(buffer);

  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) {
    throw new Error('EPUB sin META-INF/container.xml');
  }

  const container = xmlParser.parse(await containerFile.async('string')) as XmlNode;
  const rootfiles = getPath(container, ['container', 'rootfiles', 'rootfile']);
  const opfPath = attr(first(rootfiles), 'full-path');
  if (!opfPath) {
    throw new Error('EPUB sin rootfile OPF');
  }

  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    throw new Error(`No se encuentra el OPF: ${opfPath}`);
  }

  const opf = xmlParser.parse(await opfFile.async('string')) as XmlNode;
  const metadata = parsePackageDocument(opf);
  const manifest = asNode(asNode(opf.package).manifest);

  const coverHref = extractCoverHref(asArray(metadataMeta(opf)), asArray(manifest.item));
  let cover: { data: Buffer } | undefined;

  if (coverHref) {
    const coverPath = resolveZipPath(opfPath, coverHref);
    const coverFile = zip.file(coverPath);
    if (coverFile) {
      cover = { data: await coverFile.async('nodebuffer') };
    }
  }

  return { ...metadata, cover };
}

export async function parseSidecarMetadata(folderPath: string): Promise<ParsedEpub | null> {
  const opfPath = path.join(folderPath, 'metadata.opf');
  if (!existsSync(opfPath)) {
    return null;
  }

  const opf = xmlParser.parse(await readFile(opfPath, 'utf8')) as XmlNode;
  const metadata = parsePackageDocument(opf);

  let cover: { data: Buffer } | undefined;
  for (const name of ['cover.jpg', 'cover.jpeg', 'cover.png']) {
    const coverPath = path.join(folderPath, name);
    if (existsSync(coverPath)) {
      cover = { data: await readFile(coverPath) };
      break;
    }
  }

  return { ...metadata, cover };
}

function parsePackageDocument(doc: XmlNode): ParsedMetadata {
  const metadata = asNode(asNode(doc.package).metadata);
  const metas = asArray(metadata.meta);

  const creators = asArray(metadata.creator)
    .map((node) => ({
      name: text(node) ?? '',
      fileAs: attr(node, 'file-as'),
      role: attr(node, 'role'),
    }))
    .filter((creator) => creator.name.length > 0);

  const subjects = asArray(metadata.subject)
    .map((node) => text(node))
    .filter((value): value is string => Boolean(value));

  const identifiers = asArray(metadata.identifier)
    .map((node) => text(node))
    .filter((value): value is string => Boolean(value));

  const isbn13 = identifiers
    .map((value) => value.replace(/[^0-9Xx]/g, ''))
    .find((value) => /^97[89]\d{10}$/.test(value));

  const series = extractSeries(metas);

  return {
    title: text(first(metadata.title)) ?? 'Sin título',
    creators,
    subjects,
    language: text(first(metadata.language)),
    publisher: text(first(metadata.publisher)),
    publishedDate: parseDate(text(first(metadata.date))),
    description: text(first(metadata.description)),
    isbn13,
    seriesName: series.name,
    seriesIndex: series.index,
    pageCount: extractPageCount(metas),
  };
}

function metadataMeta(doc: XmlNode): unknown {
  return asNode(asNode(doc.package).metadata).meta;
}

function extractSeries(metas: unknown[]): { name?: string; index?: number } {
  const calibreName = metas.find((meta) => attr(meta, 'name') === 'calibre:series');
  const calibreIndex = metas.find((meta) => attr(meta, 'name') === 'calibre:series_index');

  if (calibreName) {
    return {
      name: attr(calibreName, 'content') ?? text(calibreName),
      index: parseNumber(attr(calibreIndex, 'content')),
    };
  }

  const collection = metas.find((meta) => attr(meta, 'property') === 'belongs-to-collection');
  if (collection) {
    const position = metas.find((meta) => attr(meta, 'property') === 'group-position');
    return { name: text(collection), index: parseNumber(text(position)) };
  }

  return {};
}

function extractCoverHref(metas: unknown[], items: unknown[]): string | undefined {
  const coverId = attr(
    metas.find((meta) => attr(meta, 'name') === 'cover'),
    'content',
  );

  if (coverId) {
    const byId = items.find((item) => attr(item, 'id') === coverId);
    const href = attr(byId, 'href');
    if (href) return href;
  }

  const byProperties = items.find((item) =>
    (attr(item, 'properties') ?? '').split(/\s+/).includes('cover-image'),
  );

  return attr(byProperties, 'href');
}

function extractPageCount(metas: unknown[]): number | undefined {
  const pageMeta = metas.find((meta) =>
    ['rendition:page-count', 'schema:numberOfPages'].includes(attr(meta, 'property') ?? ''),
  );

  return parseNumber(text(pageMeta));
}

function resolveZipPath(opfPath: string, href: string): string {
  const clean = decodeURIComponent(href.split('#')[0]);
  const baseDir = path.posix.dirname(opfPath);
  const joined = clean.startsWith('/')
    ? clean.slice(1)
    : path.posix.join(baseDir === '.' ? '' : baseDir, clean);

  return path.posix.normalize(joined).replace(/^(\.\.\/)+/, '');
}

function parseDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseNumber(value?: string): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function asNode(value: unknown): XmlNode {
  return value && typeof value === 'object' ? (value as XmlNode) : {};
}

function text(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  if (typeof value === 'object') {
    const node = value as XmlNode;
    if (typeof node['#text'] === 'string') {
      const trimmed = node['#text'].trim();
      return trimmed || undefined;
    }
  }

  return undefined;
}

function attr(value: unknown, name: string): string | undefined {
  if (value && typeof value === 'object') {
    const found = (value as XmlNode)[`@_${name}`];
    if (typeof found === 'string') return found;
  }
  return undefined;
}

function getPath(node: XmlNode, keys: string[]): unknown {
  let current: unknown = node;
  for (const key of keys) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as XmlNode)[key];
  }
  return current;
}

import path from 'node:path';
import JSZip from 'jszip';
import { franc } from 'franc';
import { XMLParser } from 'fast-xml-parser';
import { canonicalLanguage } from '../../books/language';

export interface EpubLanguageInspection {
  declared: string[];
  detectedLanguage: string | null;
  confidence: number | null;
  sampleLength: number;
}

type XmlNode = Record<string, unknown>;

const MIN_SAMPLE_LENGTH = 1_000;
const FULL_CONFIDENCE_LENGTH = 2_000;
const MAX_SAMPLE_LENGTH = 12_000;
const MAX_DOCUMENTS = 8;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ['language', 'item', 'itemref', 'rootfile'].includes(name),
});

interface ManifestItem {
  id: string;
  href: string;
  mediaType: string;
  properties: string;
}

export async function inspectEpubLanguage(buffer: Buffer): Promise<EpubLanguageInspection> {
  const zip = await JSZip.loadAsync(buffer);
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) throw new Error('EPUB sin META-INF/container.xml');

  const container = xmlParser.parse(await containerFile.async('string')) as XmlNode;
  const rootfiles = asArray(getPath(container, ['container', 'rootfiles', 'rootfile']));
  const opfPath = attr(first(rootfiles), 'full-path');
  if (!opfPath) throw new Error('EPUB sin rootfile OPF');

  const opfFile = zip.file(opfPath);
  if (!opfFile) throw new Error(`No se encuentra el OPF: ${opfPath}`);

  const opf = xmlParser.parse(await opfFile.async('string')) as XmlNode;
  const pkg = asNode(opf.package);
  const metadata = asNode(pkg.metadata);
  const declared = asArray(metadata.language)
    .map((node) => text(node))
    .filter((value): value is string => Boolean(value));

  const manifest = new Map<string, ManifestItem>();
  for (const node of asArray(asNode(pkg.manifest).item)) {
    const id = attr(node, 'id');
    const href = attr(node, 'href');
    if (!id || !href) continue;
    manifest.set(id, {
      id,
      href,
      mediaType: attr(node, 'media-type') ?? '',
      properties: attr(node, 'properties') ?? '',
    });
  }

  const spineItems = asArray(asNode(pkg.spine).itemref)
    .map((node) => manifest.get(attr(node, 'idref') ?? ''))
    .filter((item): item is ManifestItem => Boolean(item && isHtmlItem(item)));

  const contentItems =
    spineItems.length > 0 ? spineItems : [...manifest.values()].filter((item) => isHtmlItem(item));

  const selected = selectSpread(contentItems, MAX_DOCUMENTS);
  let sample = '';
  for (const item of selected) {
    if (sample.length >= MAX_SAMPLE_LENGTH) break;
    const filePath = resolveZipPath(opfPath, item.href);
    const file = zip.file(filePath);
    if (!file) continue;
    const html = await file.async('string');
    const plain = plainTextFromHtml(html);
    if (!plain) continue;
    sample = sample ? `${sample} ${plain}` : plain;
    if (sample.length > MAX_SAMPLE_LENGTH) sample = sample.slice(0, MAX_SAMPLE_LENGTH);
  }

  const detectedRaw = sample.length >= MIN_SAMPLE_LENGTH ? franc(sample) : 'und';
  const detectedLanguage =
    detectedRaw && detectedRaw !== 'und' ? canonicalLanguage(detectedRaw) : null;
  const confidence = detectedLanguage ? Math.min(1, sample.length / FULL_CONFIDENCE_LENGTH) : null;

  return {
    declared,
    detectedLanguage,
    confidence,
    sampleLength: sample.length,
  };
}

function isHtmlItem(item: ManifestItem): boolean {
  if (item.properties.split(/\s+/).includes('nav')) return false;
  return (
    item.mediaType.toLowerCase().includes('html') ||
    /\.(xhtml|html|htm)$/i.test(item.href.split('#')[0])
  );
}

function selectSpread<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  const indices = new Set<number>();
  for (let index = 0; index < max; index += 1) {
    indices.add(Math.round((index * (items.length - 1)) / (max - 1)));
  }
  return [...indices].sort((a, b) => a - b).map((index) => items[index]);
}

function plainTextFromHtml(html: string): string {
  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim();
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const codePoint = Number.parseInt(hex, 16);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ' ';
    })
    .replace(/&#(\d+);/g, (_match, decimal: string) => {
      const codePoint = Number.parseInt(decimal, 10);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : ' ';
    });
}

function resolveZipPath(opfPath: string, href: string): string {
  const clean = decodeURIComponent(href.split('#')[0]);
  const baseDir = path.posix.dirname(opfPath);
  const joined = clean.startsWith('/')
    ? clean.slice(1)
    : path.posix.join(baseDir === '.' ? '' : baseDir, clean);

  return path.posix.normalize(joined).replace(/^(\.\.\/)+/, '');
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

function getPath(value: unknown, keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    current = asNode(current)[key];
  }
  return current;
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
    const node = value as XmlNode;
    const raw = node[`@_${name}`];
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  }
  return undefined;
}

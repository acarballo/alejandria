import type { AuthorRole } from '../../generated/prisma/client';
import path from 'node:path';

export interface NamingAuthor {
  name: string;
  role: AuthorRole;
  position: number;
}

export interface NamingInput {
  title: string;
  authors: NamingAuthor[];
  sha256: string;
}

export interface BookSegments {
  authorDir: string;
  titleDir: string;
  fileName: string;
  relativePath: string;
}

const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function sanitizeSegment(value: string, maxLength: number): string {
  const withoutControls = [...value.normalize('NFC')]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code < 0x20 || code === 0x7f ? ' ' : char;
    })
    .join('');

  let safe = withoutControls
    .replace(/[/\\:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+|[. ]+$/g, '');

  if (!safe) {
    safe = 'sin-nombre';
  }
  if (RESERVED_NAMES.test(safe)) {
    safe = `_${safe}`;
  }

  safe = safe
    .slice(0, maxLength)
    .trim()
    .replace(/[. ]+$/g, '');
  return safe || 'sin-nombre';
}

export function pickPrimaryAuthor(authors: NamingAuthor[]): NamingAuthor | undefined {
  if (authors.length === 0) return undefined;

  const sorted = [...authors].sort((a, b) => a.position - b.position);
  return sorted.find((author) => author.role === 'AUTHOR') ?? sorted[0];
}

export function buildBookSegments(input: NamingInput, suffix?: string): BookSegments {
  const author = pickPrimaryAuthor(input.authors)?.name ?? 'Autor desconocido';
  const baseTitle = input.title.trim() || 'Sin título';
  const title = suffix ? `${baseTitle} [${suffix}]` : baseTitle;

  return composeSegments(title, author);
}

export function collisionSuffix(sha256: string, attempt: number): string {
  const short = sha256.slice(0, 6);
  return attempt <= 0 ? short : `${short}-${attempt + 1}`;
}

function composeSegments(title: string, author: string): BookSegments {
  const authorDir = sanitizeSegment(author, 70);
  const titleDir = sanitizeSegment(title, 100);
  const fileBase = truncate(`${titleDir} - ${authorDir}`, 170);

  return {
    authorDir,
    titleDir,
    fileName: `${fileBase}.epub`,
    relativePath: path.posix.join(authorDir, titleDir, `${fileBase}.epub`),
  };
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return value
    .slice(0, maxLength)
    .trim()
    .replace(/[. ]+$/g, '');
}

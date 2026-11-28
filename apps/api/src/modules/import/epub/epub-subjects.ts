import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { normalizeName } from '../normalize';
import { parseEpub } from './epub-parser';

const SUBJECT_PATTERN = /<((?:[A-Za-z_][\w.-]*:)?subject)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
const ROOTFILE_PATTERN = /<(?:[\w.-]+:)?rootfile\b[^>]*\bfull-path="([^"]+)"/i;

export interface EpubSubjectRemoval {
  buffer: Buffer;
  removed: number;
}

export async function removeSubjectFromEpub(
  filePath: string,
  subject: string,
): Promise<EpubSubjectRemoval | null> {
  const zip = await JSZip.loadAsync(await readFile(filePath));
  const containerFile = zip.file('META-INF/container.xml');

  if (!containerFile) {
    throw new Error('El EPUB no tiene META-INF/container.xml');
  }

  const container = await containerFile.async('string');
  const opfPath = container.match(ROOTFILE_PATTERN)?.[1];
  if (!opfPath) {
    throw new Error('El EPUB no declara un OPF');
  }

  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    throw new Error(`No se encuentra el OPF: ${opfPath}`);
  }

  const opf = await opfFile.async('string');
  const target = normalizeName(subject);
  let removed = 0;

  const updated = opf.replace(SUBJECT_PATTERN, (full, _name: string, inner: string) => {
    if (normalizeName(readableXmlText(inner)) === target) {
      removed += 1;
      return '';
    }
    return full;
  });

  if (removed === 0) {
    return null;
  }

  zip.file(opfPath, updated);

  const mimetype = zip.file('mimetype');
  if (mimetype) {
    const data = await mimetype.async('nodebuffer');
    zip.file('mimetype', data, { compression: 'STORE' });
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  assertValidEpub(buffer);
  const parsed = await parseEpub(buffer);
  if (parsed.subjects.some((value) => normalizeName(value) === target)) {
    throw new Error(`No se pudo eliminar «${subject}» del OPF`);
  }

  return { buffer, removed };
}

function assertValidEpub(buffer: Buffer): void {
  if (buffer.length < 30 || buffer.readUInt32LE(0) !== 0x04034b50) {
    throw new Error('El EPUB generado no tiene una cabecera ZIP válida');
  }

  const nameLength = buffer.readUInt16LE(26);
  const name = buffer.subarray(30, 30 + nameLength).toString('utf8');

  if (name !== 'mimetype' || buffer.readUInt16LE(8) !== 0) {
    throw new Error(`El EPUB generado tiene un mimetype inválido (${name})`);
  }
}

function readableXmlText(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, decimal: string) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ');
}

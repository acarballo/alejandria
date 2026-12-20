import type { AuthorRole } from '../../../generated/prisma/client';

export interface OpfCreator {
  name: string;
  fileAs?: string;
  role: AuthorRole;
}

export interface OpfInput {
  title: string;
  creators: OpfCreator[];
  language?: string;
  publisher?: string;
  publishedDate?: Date | null;
  description?: string;
  isbn13?: string;
  subjects: string[];
  seriesName?: string;
  seriesIndex?: number;
  hasCover: boolean;
  identifier: string;
}

export function buildMetadataOpf(input: OpfInput): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">',
    '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">',
    `    <dc:identifier id="bookid" opf:scheme="SHA256">${escapeXml(input.identifier)}</dc:identifier>`,
    `    <dc:title>${escapeXml(input.title)}</dc:title>`,
  ];

  for (const creator of input.creators) {
    const fileAs = creator.fileAs ? ` opf:file-as="${escapeXml(creator.fileAs)}"` : '';
    lines.push(
      `    <dc:creator opf:role="${roleToOpf(creator.role)}"${fileAs}>${escapeXml(creator.name)}</dc:creator>`,
    );
  }

  if (input.language) {
    lines.push(`    <dc:language>${escapeXml(input.language)}</dc:language>`);
  }
  if (input.publisher) {
    lines.push(`    <dc:publisher>${escapeXml(input.publisher)}</dc:publisher>`);
  }
  if (input.publishedDate) {
    lines.push(`    <dc:date>${input.publishedDate.toISOString().slice(0, 10)}</dc:date>`);
  }
  if (input.isbn13) {
    lines.push(`    <dc:identifier opf:scheme="ISBN">${escapeXml(input.isbn13)}</dc:identifier>`);
  }
  for (const subject of input.subjects) {
    lines.push(`    <dc:subject>${escapeXml(subject)}</dc:subject>`);
  }
  if (input.description) {
    lines.push(`    <dc:description>${escapeXml(input.description)}</dc:description>`);
  }
  if (input.seriesName) {
    lines.push(`    <meta name="calibre:series" content="${escapeXml(input.seriesName)}"/>`);
  }
  if (input.seriesIndex !== undefined) {
    lines.push(
      `    <meta name="calibre:series_index" content="${escapeXml(String(input.seriesIndex))}"/>`,
    );
  }
  if (input.hasCover) {
    lines.push('    <meta name="cover" content="cover"/>');
  }

  lines.push('  </metadata>', '  <manifest>');
  if (input.hasCover) {
    lines.push('    <item id="cover" href="cover.jpg" media-type="image/jpeg"/>');
  }
  lines.push('  </manifest>', '  <spine/>', '</package>', '');

  return lines.join('\n');
}

function roleToOpf(role: AuthorRole): string {
  switch (role) {
    case 'TRANSLATOR':
      return 'trl';
    case 'ILLUSTRATOR':
      return 'ill';
    case 'EDITOR':
      return 'edt';
    default:
      return 'aut';
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

import path from 'node:path';
import JSZip from 'jszip';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

type XmlNode = Record<string, unknown>;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ['rootfile', 'item', 'itemref'].includes(name),
});

const MAX_MANIFEST_MISSING_DETAILS = 5;

export async function inspectEpubIntegrity(buffer: Buffer): Promise<string[]> {
  if (buffer.length === 0) return ['El archivo está vacío.'];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  } catch (error) {
    return [`El ZIP del EPUB no es válido: ${messageOf(error)}`];
  }

  const problems: string[] = [];
  const mimetype = zip.file('mimetype');
  if (!mimetype) {
    problems.push('Falta el archivo mimetype.');
  } else {
    try {
      const value = (await mimetype.async('string')).trim();
      if (value !== 'application/epub+zip') {
        problems.push('El archivo mimetype no declara «application/epub+zip».');
      }
    } catch (error) {
      problems.push(`No se pudo leer el archivo mimetype: ${messageOf(error)}`);
    }
  }

  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) {
    return [...problems, 'Falta META-INF/container.xml.'];
  }

  let containerText: string;
  try {
    containerText = await containerFile.async('string');
  } catch (error) {
    return [...problems, `No se pudo leer META-INF/container.xml: ${messageOf(error)}`];
  }

  const containerXmlError = validateXml(containerText, 'META-INF/container.xml');
  if (containerXmlError) return [...problems, containerXmlError];

  const container = xmlParser.parse(containerText) as XmlNode;
  const rootfiles = asArray(getPath(container, ['container', 'rootfiles', 'rootfile']));
  const opfPathRaw = attr(first(rootfiles), 'full-path');
  if (!opfPathRaw) {
    return [...problems, 'META-INF/container.xml no declara ningún rootfile OPF.'];
  }

  const opfPath = normalizeZipPath(opfPathRaw);
  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    return [...problems, `No se encuentra el OPF declarado: ${opfPath}`];
  }

  let opfText: string;
  try {
    opfText = await opfFile.async('string');
  } catch (error) {
    return [...problems, `No se pudo leer el OPF ${opfPath}: ${messageOf(error)}`];
  }

  const opfXmlError = validateXml(opfText, `el OPF ${opfPath}`);
  if (opfXmlError) return [...problems, opfXmlError];

  const opf = xmlParser.parse(opfText) as XmlNode;
  const pkg = asNode(opf.package);
  if (!opf.package) {
    return [...problems, 'El OPF no contiene el elemento package.'];
  }

  const manifest = new Map<string, ManifestItem>();
  const manifestItems = asArray(asNode(pkg.manifest).item);
  if (manifestItems.length === 0) {
    problems.push('El OPF no contiene elementos en el manifiesto.');
  }

  for (const node of manifestItems) {
    const id = attr(node, 'id');
    const href = attr(node, 'href');
    if (!id || !href) {
      problems.push('El manifiesto contiene un elemento sin id o href.');
      continue;
    }
    manifest.set(id, { id, href });
  }

  const missingResources = new Set<string>();
  const spineItemrefs = asArray(asNode(pkg.spine).itemref);
  if (spineItemrefs.length === 0) {
    problems.push('El OPF no contiene elementos en la espina.');
  }

  for (const itemref of spineItemrefs) {
    const idref = attr(itemref, 'idref');
    if (!idref) {
      problems.push('La espina contiene un itemref sin idref.');
      continue;
    }
    const item = manifest.get(idref);
    if (!item) {
      problems.push(`La espina referencia un documento que no está en el manifiesto: ${idref}`);
      continue;
    }

    const filePath = resolveZipPath(opfPath, item.href);
    const file = zip.file(filePath);
    if (!file) {
      if (!missingResources.has(filePath)) {
        missingResources.add(filePath);
        problems.push(`Falta el documento de la espina: ${filePath}`);
      }
      continue;
    }

    try {
      const data = await file.async('nodebuffer');
      if (data.length === 0) {
        problems.push(`El documento de la espina está vacío: ${filePath}`);
      }
    } catch (error) {
      problems.push(`No se pudo leer el documento de la espina ${filePath}: ${messageOf(error)}`);
    }
  }

  let totalMissingManifest = 0;
  let detailedMissing = 0;
  for (const item of manifest.values()) {
    if (isExternalReference(item.href)) continue;
    const filePath = resolveZipPath(opfPath, item.href);
    if (zip.file(filePath)) continue;
    totalMissingManifest += 1;
    if (missingResources.has(filePath)) continue;
    missingResources.add(filePath);
    if (detailedMissing < MAX_MANIFEST_MISSING_DETAILS) {
      problems.push(`Falta un recurso del manifiesto: ${filePath}`);
      detailedMissing += 1;
    }
  }
  if (totalMissingManifest > MAX_MANIFEST_MISSING_DETAILS) {
    const extra = totalMissingManifest - MAX_MANIFEST_MISSING_DETAILS;
    problems.push(
      `Faltan ${extra} ${extra === 1 ? 'recurso adicional' : 'recursos adicionales'} del manifiesto.`,
    );
  }

  return problems;
}

interface ManifestItem {
  id: string;
  href: string;
}

function validateXml(text: string, label: string): string | null {
  try {
    const result = XMLValidator.validate(text, { allowBooleanAttributes: true });
    if (result === true) return null;
    const detail = result.err?.msg ? `: ${result.err.msg}` : '';
    return `${label} no es XML válido${detail}`;
  } catch (error) {
    return `${label} no es XML válido: ${messageOf(error)}`;
  }
}

function normalizeZipPath(value: string): string {
  return path.posix.normalize(decodeURIComponent(value).replace(/^\/+/, ''));
}

function resolveZipPath(opfPath: string, href: string): string {
  const clean = decodeURIComponent(href.split('#')[0]);
  const baseDir = path.posix.dirname(opfPath);
  const joined = clean.startsWith('/')
    ? clean.slice(1)
    : path.posix.join(baseDir === '.' ? '' : baseDir, clean);
  return path.posix.normalize(joined).replace(/^(\.\.\/)+/, '');
}

function isExternalReference(href: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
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

function attr(value: unknown, name: string): string | undefined {
  if (value && typeof value === 'object') {
    const raw = (value as XmlNode)[`@_${name}`];
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  }
  return undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

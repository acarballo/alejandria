import {
  OPDS_ACQUISITION_TYPE,
  OPDS2_TYPE,
  OPDS_NAVIGATION_TYPE,
  OPENSEARCH_TYPE,
} from './opds.constants';
import type {
  AcquisitionFeed,
  BookEntry,
  NavigationEntry,
  NavigationFeed,
  Opds2Feed,
  Opds2Link,
  Opds2Navigation,
  Opds2Publication,
} from './opds.types';

function escapeXml(value: unknown): string {
  return Array.from(String(value ?? ''))
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return (
        code === 0x09 ||
        code === 0x0a ||
        code === 0x0d ||
        (code >= 0x20 && !(code >= 0x7f && code <= 0x9f))
      );
    })
    .join('')
    .replace(
      /[<>&'"]/g,
      (character) =>
        ({
          '<': '&lt;',
          '>': '&gt;',
          '&': '&amp;',
          "'": '&apos;',
          '"': '&quot;',
        })[character] ?? character,
    );
}

function renderAttributes(attributes: Record<string, unknown>): string {
  return Object.entries(attributes)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([name, value]) => ` ${name}="${escapeXml(value)}"`)
    .join('');
}

function element(name: string, attributes: Record<string, unknown>, content?: string): string {
  const open = `<${name}${renderAttributes(attributes)}`;
  return content === undefined ? `${open}/>` : `${open}>${content}</${name}>`;
}

function renderAtomLink(href: string, rel: string, type: string, templated = false): string {
  return element('link', { rel, href, type, ...(templated ? { templated: 'true' } : {}) });
}

function renderFeedLinks(feed: NavigationFeed | AcquisitionFeed, feedType: string): string[] {
  const links = [
    renderAtomLink(feed.selfHref, 'self', feedType),
    renderAtomLink(feed.startHref, 'start', OPDS_NAVIGATION_TYPE),
  ];

  if (feed.upHref) {
    links.push(renderAtomLink(feed.upHref, 'up', OPDS_NAVIGATION_TYPE));
  }

  if (feed.searchHref) {
    links.push(
      renderAtomLink(
        feed.searchHref,
        'search',
        feed.searchType ?? OPENSEARCH_TYPE,
        feed.searchTemplated,
      ),
    );
  }

  if (feed.nextHref) {
    links.push(renderAtomLink(feed.nextHref, 'next', feedType));
  }

  if (feed.prevHref) {
    links.push(renderAtomLink(feed.prevHref, 'previous', feedType));
  }

  return links;
}

function renderOpenSearch(feed: NavigationFeed | AcquisitionFeed): string[] {
  if (feed.page === undefined || feed.limit === undefined || feed.total === undefined) {
    return [];
  }

  return [
    element('opensearch:totalResults', {}, String(feed.total)),
    element('opensearch:startIndex', {}, String((feed.page - 1) * feed.limit + 1)),
    element('opensearch:itemsPerPage', {}, String(feed.limit)),
  ];
}

function renderNavigationEntry(entry: NavigationEntry): string {
  const content = [
    element('title', {}, escapeXml(entry.title)),
    element('id', {}, escapeXml(entry.id)),
    element('updated', {}, escapeXml(entry.updated)),
    entry.summary ? element('content', { type: 'text' }, escapeXml(entry.summary)) : '',
    renderAtomLink(entry.href, 'subsection', entry.type),
  ];

  return element('entry', {}, content.join(''));
}

function renderBookEntry(entry: BookEntry): string {
  const { book } = entry;
  const authors = book.authors
    .map((author) => element('author', {}, element('name', {}, escapeXml(author.author.name))))
    .join('');

  const metadata = [
    book.isbn13
      ? element('dc:identifier', {}, escapeXml(`urn:isbn:${book.isbn13}`))
      : element('dc:identifier', {}, escapeXml(`urn:alejandria:book:${book.id}`)),
    book.language ? element('dc:language', {}, escapeXml(book.language)) : '',
    book.publisher ? element('dc:publisher', {}, escapeXml(book.publisher)) : '',
    book.publishedDate ? element('dc:issued', {}, escapeXml(book.publishedDate.slice(0, 10))) : '',
  ].join('');

  const subjects = [...book.categories, ...book.tags]
    .map((subject) => element('category', { term: subject.slug, label: subject.name }))
    .join('');

  const links = [
    entry.imageHref
      ? renderAtomLink(entry.imageHref, 'http://opds-spec.org/image', 'image/webp')
      : '',
    entry.thumbnailHref
      ? renderAtomLink(entry.thumbnailHref, 'http://opds-spec.org/image/thumbnail', 'image/webp')
      : '',
    renderAtomLink(entry.fileHref, 'http://opds-spec.org/acquisition', 'application/epub+zip'),
  ].join('');

  const summary =
    book.description ??
    `${book.title}${book.authors.length ? ` — ${book.authors.map((author) => author.author.name).join(', ')}` : ''}`;

  const content = [
    element('title', {}, escapeXml(book.title)),
    element('id', {}, escapeXml(`urn:alejandria:book:${book.id}`)),
    element('updated', {}, escapeXml(entry.updatedAt)),
    authors,
    element('summary', { type: 'text' }, escapeXml(summary)),
    metadata,
    subjects,
    links,
  ];

  return element('entry', {}, content.join(''));
}

function renderFeed(
  feed: NavigationFeed | AcquisitionFeed,
  entries: Array<NavigationEntry | BookEntry>,
  feedType: string,
): string {
  const entryXml = entries
    .map((entry) => ('book' in entry ? renderBookEntry(entry) : renderNavigationEntry(entry)))
    .join('');

  const content = [
    element('id', {}, escapeXml(feed.id)),
    element('title', {}, escapeXml(feed.title)),
    element('updated', {}, escapeXml(feed.updated)),
    element('author', {}, element('name', {}, 'Alejandría')),
    ...renderFeedLinks(feed, feedType),
    ...renderOpenSearch(feed),
    entryXml,
  ];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom"',
    ' xmlns:dc="http://purl.org/dc/terms/"',
    ' xmlns:opds="http://opds-spec.org/2010/catalog"',
    ' xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/">',
    content.join(''),
    '</feed>',
  ].join('');
}

export function renderNavigationFeed(feed: NavigationFeed): string {
  return renderFeed(feed, feed.entries, OPDS_NAVIGATION_TYPE);
}

export function renderAcquisitionFeed(feed: AcquisitionFeed): string {
  return renderFeed(feed, feed.entries, OPDS_ACQUISITION_TYPE);
}

function toOpds2Navigation(entry: NavigationEntry): Opds2Navigation {
  return {
    href: entry.href,
    type: entry.type,
    title: entry.title,
    ...(entry.bookCount === undefined ? {} : { properties: { numberOfItems: entry.bookCount } }),
  };
}

function toOpds2Publication(entry: BookEntry): Opds2Publication {
  const { book } = entry;
  const authors = book.authors.map((author) => ({
    '@type': 'http://schema.org/Person',
    name: author.author.name,
  }));
  const subjects = [...book.categories, ...book.tags].map((subject) => ({
    name: subject.name,
    ...('code' in subject && subject.code ? { code: subject.code } : {}),
  }));

  const metadata: Record<string, unknown> = {
    '@type': 'http://schema.org/Book',
    identifier: book.isbn13 ? `urn:isbn:${book.isbn13}` : `urn:alejandria:book:${book.id}`,
    title: book.title,
    ...(book.subtitle ? { subtitle: book.subtitle } : {}),
    ...(authors.length > 0 ? { author: authors } : {}),
    ...(book.language ? { language: book.language } : {}),
    ...(book.publisher ? { publisher: book.publisher } : {}),
    ...(book.publishedDate ? { published: book.publishedDate } : {}),
    ...(book.description ? { description: book.description } : {}),
    ...(book.pageCount ? { numberOfPages: book.pageCount } : {}),
    ...(subjects.length > 0 ? { subject: subjects } : {}),
    ...(book.series
      ? {
          belongsTo: {
            series: [
              {
                name: book.series.name,
                ...(book.series.index != null ? { position: book.series.index } : {}),
              },
            ],
          },
        }
      : {}),
    modified: entry.updatedAt,
  };

  const links: Opds2Link[] = [
    {
      rel: 'http://opds-spec.org/acquisition',
      href: entry.fileHref,
      type: 'application/epub+zip',
    },
  ];

  const images: Array<{ href: string; type: string }> = [];
  if (entry.imageHref) {
    images.push({ href: entry.imageHref, type: 'image/webp' });
  }

  return {
    metadata,
    links,
    ...(images.length > 0 ? { images } : {}),
  };
}

function feedLinks(feed: NavigationFeed | AcquisitionFeed): Opds2Link[] {
  const links: Opds2Link[] = [
    { rel: 'self', href: feed.selfHref, type: OPDS2_TYPE },
    { rel: 'start', href: feed.startHref, type: OPDS2_TYPE },
  ];

  if (feed.upHref) {
    links.push({ rel: 'up', href: feed.upHref, type: OPDS2_TYPE });
  }

  if (feed.searchHref) {
    links.push({
      rel: 'search',
      href: feed.searchHref,
      type: feed.searchType ?? OPDS2_TYPE,
      ...(feed.searchTemplated ? { templated: true } : {}),
    });
  }

  if (feed.nextHref) {
    links.push({ rel: 'next', href: feed.nextHref, type: OPDS2_TYPE });
  }

  if (feed.prevHref) {
    links.push({ rel: 'previous', href: feed.prevHref, type: OPDS2_TYPE });
  }

  return links;
}

function feedMetadata(feed: NavigationFeed | AcquisitionFeed): Record<string, unknown> {
  return {
    identifier: feed.id,
    title: feed.title,
    modified: feed.updated,
    ...(feed.page === undefined
      ? {}
      : {
          numberOfItems: feed.total,
          itemsPerPage: feed.limit,
          currentPage: feed.page,
        }),
  };
}

export function renderOpds2NavigationFeed(feed: NavigationFeed): Opds2Feed {
  return {
    metadata: feedMetadata(feed),
    links: feedLinks(feed),
    navigation: feed.entries.map(toOpds2Navigation),
  };
}

export function renderOpds2AcquisitionFeed(feed: AcquisitionFeed): Opds2Feed {
  return {
    metadata: feedMetadata(feed),
    links: feedLinks(feed),
    publications: feed.entries.map(toOpds2Publication),
  };
}

export function renderOpenSearchDescription(atomTemplate: string, jsonTemplate: string): string {
  const urls = [
    element('Url', { type: OPDS_ACQUISITION_TYPE, template: atomTemplate }),
    element('Url', { type: OPDS2_TYPE, template: jsonTemplate }),
  ].join('');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">',
    element('ShortName', {}, escapeXml('Alejandría')),
    element('Description', {}, escapeXml('Buscar en la biblioteca de Alejandría')),
    element('InputEncoding', {}, 'UTF-8'),
    urls,
    '</OpenSearchDescription>',
  ].join('');
}

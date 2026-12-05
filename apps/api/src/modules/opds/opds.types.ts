import type { BookDetail } from '@alejandria/shared';

export interface NavigationEntry {
  id: string;
  title: string;
  updated: string;
  summary?: string;
  bookCount?: number;
  href: string;
  type: string;
}

export interface BookEntry {
  book: BookDetail;
  updatedAt: string;
  fileHref: string;
  imageHref: string | null;
  thumbnailHref: string | null;
}

export interface NavigationFeed {
  id: string;
  title: string;
  updated: string;
  selfHref: string;
  startHref: string;
  searchHref?: string;
  searchType?: string;
  searchTemplated?: boolean;
  upHref?: string;
  page?: number;
  limit?: number;
  total?: number;
  nextHref?: string | null;
  prevHref?: string | null;
  entries: NavigationEntry[];
}

export interface AcquisitionFeed {
  id: string;
  title: string;
  updated: string;
  selfHref: string;
  startHref: string;
  searchHref?: string;
  searchType?: string;
  searchTemplated?: boolean;
  upHref?: string;
  page: number;
  limit: number;
  total: number;
  nextHref?: string | null;
  prevHref?: string | null;
  entries: BookEntry[];
}

export interface Opds2Link {
  rel: string;
  href: string;
  type: string;
  templated?: boolean;
}

export interface Opds2Navigation {
  href: string;
  type: string;
  title: string;
  properties?: {
    numberOfItems?: number;
  };
}

export interface Opds2Publication {
  metadata: Record<string, unknown>;
  links: Opds2Link[];
  images?: Array<{ href: string; type: string }>;
}

export interface Opds2Feed {
  metadata: Record<string, unknown>;
  links: Opds2Link[];
  navigation?: Opds2Navigation[];
  publications?: Opds2Publication[];
}

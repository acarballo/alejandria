export type UserRole = 'ADMIN' | 'READER';

export type AuthorRole = 'AUTHOR' | 'TRANSLATOR' | 'ILLUSTRATOR' | 'EDITOR';

export type ReadingStatus = 'UNREAD' | 'WANT_TO_READ' | 'READING' | 'READ';

export type CategoryStandard = 'THEMA' | 'BISAC';

export interface AuthorSummary {
  id: string;
  name: string;
}

export interface SeriesSummary {
  id: string;
  name: string;
}

export interface BookAuthorSummary {
  author: AuthorSummary;
  role: AuthorRole;
}

export interface BookSummary {
  id: string;
  title: string;
  subtitle?: string | null;
  authors: BookAuthorSummary[];
  series?: (SeriesSummary & { index?: number | null }) | null;
  coverUrl?: string | null;
}

export interface CategorySummary {
  id: string;
  name: string;
  slug: string;
  code?: string | null;
}

export interface TagSummary {
  id: string;
  name: string;
  slug: string;
}

export interface AuthorSummaryWithCount extends AuthorSummary {
  sortName?: string | null;
  bookCount: number;
}

export interface SeriesSummaryWithCount extends SeriesSummary {
  sortName?: string | null;
  bookCount: number;
}

export interface CategorySummaryWithCount extends CategorySummary {
  parentId?: string | null;
  standard: CategoryStandard;
  bookCount: number;
}

export interface TagSummaryWithCount extends TagSummary {
  bookCount: number;
}

export interface LanguageOption {
  code: string;
  bookCount: number;
}

export interface AuthorDetail extends AuthorSummaryWithCount {
  bio?: string | null;
  books: Paginated<BookSummary>;
}

export interface SeriesDetail extends SeriesSummaryWithCount {
  books: Paginated<BookSummary>;
}

export interface BookDetail extends BookSummary {
  isbn13?: string | null;
  language?: string | null;
  publisher?: string | null;
  publishedDate?: string | null;
  description?: string | null;
  pageCount?: number | null;
  categories: CategorySummary[];
  tags: TagSummary[];
  readingStatus?: ReadingStatus | null;
  readingPercentage?: number | null;
}

export interface ReadingProgress {
  bookId: string;
  cfi: string | null;
  percentage: number;
  status: ReadingStatus;
  updatedAt?: string;
}

export interface ReadingBook extends BookSummary {
  readingStatus: ReadingStatus;
  readingPercentage: number;
}

export interface ShelfSummary {
  id: string;
  name: string;
  description?: string | null;
  isPublic: boolean;
  bookCount: number;
}

export interface ShelfDetail extends ShelfSummary {
  books: Paginated<BookSummary>;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface LibraryStats {
  books: number;
  authors: number;
  categories: number;
  series: number;
  recentlyAdded?: BookSummary[];
}

export interface ApiErrorBody {
  statusCode: number;
  message: string | string[];
  error?: string;
}

export interface SessionUser {
  id: string;
  email: string;
  username: string;
  role: UserRole;
}

export interface AppSettings {
  libraryDir: string;
  importDir: string;
  mediaDir: string;
}

export interface RescanFailure {
  path: string;
  message: string;
}

export interface RescanState {
  running: boolean;
  path: string | null;
  total: number;
  processed: number;
  imported: number;
  skipped: number;
  failed: number;
  failures: RescanFailure[];
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
}

export interface NormalizeMove {
  bookId: string;
  title: string;
  from: string;
  to: string;
}

export interface NormalizePlan {
  total: number;
  moves: NormalizeMove[];
  unchanged: number;
  errors: string[];
}

export interface NormalizeState {
  running: boolean;
  total: number;
  processed: number;
  moved: number;
  unchanged: number;
  failed: number;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
}

export interface AuthorIssueGroup {
  key: string;
  reason: 'variant' | 'combined';
  authors: AuthorSummaryWithCount[];
}

export interface AuthorIssuesResponse {
  variants: AuthorIssueGroup[];
  combined: AuthorIssueGroup[];
}

export type BookIssueKind =
  | 'missing-cover'
  | 'missing-isbn'
  | 'missing-description'
  | 'multiple-authors'
  | 'combined-author'
  | 'non-canonical-path';

export interface BookIssueItem {
  id: string;
  title: string;
  authors: Array<{ id: string; name: string }>;
  filePath: string;
  coverUrl?: string | null;
  detail?: string | null;
}

export interface BookIssueGroup {
  kind: BookIssueKind;
  label: string;
  count: number;
  items: BookIssueItem[];
}

export interface FailedImportItem {
  id: string;
  path: string;
  message: string | null;
  createdAt: string;
}

export interface BookIssuesResponse {
  groups: BookIssueGroup[];
  failedImports: FailedImportItem[];
}

export interface AdminOverview {
  users: number;
  books: number;
  authors: number;
  series: number;
  categories: number;
  authorIssues: {
    variants: number;
    combined: number;
  };
  bookIssues: {
    total: number;
    byKind: Record<BookIssueKind, number>;
  };
  pendingImports: number;
}

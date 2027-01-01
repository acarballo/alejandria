export type UserRole = 'ADMIN' | 'READER';

export const THEME_IDS = ['light', 'dark'] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export type AuthorRole = 'AUTHOR' | 'TRANSLATOR' | 'ILLUSTRATOR' | 'EDITOR';

export type ReadingStatus = 'UNREAD' | 'READING' | 'READ';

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
  rating?: number | null;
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
  bioSnippet?: string | null;
  externalUrl?: string | null;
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

export interface DecadeOption {
  decade: number;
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
  originalTitle?: string | null;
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
  ratingCount?: number | null;
  ratingSource?: string | null;
}

export interface BookLocation {
  bookId: string;
  filePath: string;
  directory: string;
}

export interface BookCoverUploadResult {
  bookId: string;
  coverHash: string;
  coverUrl: string;
  width: number | null;
  height: number | null;
  format: string;
  bytes: number;
}

export interface BookDeletionResult {
  bookId: string;
  title: string;
  removedFiles: string[];
  removedCoverFiles: string[];
  removedDirectory: string | null;
  warnings: string[];
}

export interface ReadingProgress {
  bookId: string;
  cfi: string | null;
  percentage: number;
  status: ReadingStatus;
  favorite: boolean;
  updatedAt?: string;
}

export interface ReadingBook extends BookSummary {
  readingStatus: ReadingStatus;
  readingPercentage: number;
  favorite: boolean;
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
  canUpload: boolean;
  theme: ThemeId;
}

export interface AppSettings {
  libraryDir: string;
  importDir: string;
  mediaDir: string;
}

export type StoragePathKey = 'library' | 'import' | 'media';

export interface StoragePathStatus {
  key: StoragePathKey;
  path: string;
  ok: boolean;
  exists: boolean;
  isDirectory: boolean;
  readable: boolean;
  writable: boolean;
  filesystem: string | null;
  freeBytes: number | null;
  totalBytes: number | null;
  latencyMs: number;
  error: string | null;
  errorCode: string | null;
  checkedAt: string;
}

export interface StorageStatusResponse {
  checkedAt: string;
  paths: StoragePathStatus[];
}

export interface ImportScanResult {
  total: number;
  queued: number;
  inFlight: number;
  scannedAt: string;
}

export interface ImportJobSummary {
  id: string;
  source: 'WATCH' | 'UPLOAD' | 'SCAN';
  path: string;
  status: 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED';
  message: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface ImportWatcherState {
  importDir: string;
  activeImports: number;
  lastEventAt: string | null;
  lastScanAt: string | null;
  lastScan: ImportScanResult | null;
  lastError: string | null;
  lastErrorAt: string | null;
  usePolling: boolean;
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
  emptyDirectories: string[];
  errors: string[];
}

export interface NormalizeState {
  running: boolean;
  total: number;
  processed: number;
  moved: number;
  unchanged: number;
  failed: number;
  removedDirectories: number;
  warnings: string[];
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
}

export interface LanguageCheckState {
  running: boolean;
  total: number;
  processed: number;
  checked: number;
  mismatches: number;
  inconclusive: number;
  failed: number;
  errors: string[];
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
}

export interface RatingRefreshItem {
  bookId: string;
  title: string;
  isbn13: string;
  rating: number;
  ratingSource: string | null;
  previousRating: number | null;
  previousRatingSource: string | null;
  previousRatingAt: string | null;
}

export interface RatingWithoutResult {
  bookId: string;
  title: string;
  isbn13: string;
}

export interface RatingStats {
  totalBooks: number;
  ratedBooks: number;
  unratedBooks: number;
  unratedWithoutIsbn: number;
}

export interface RatingRefreshState {
  running: boolean;
  total: number;
  processed: number;
  updated: number;
  withoutRating: number;
  failed: number;
  errors: string[];
  results: RatingRefreshItem[];
  withoutRatingResults: RatingWithoutResult[];
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
}

export interface EpubCheckProblem {
  bookId: string;
  title: string;
  filePath: string;
  errors: string[];
}

export interface EpubCheckState {
  running: boolean;
  total: number;
  processed: number;
  valid: number;
  problematic: number;
  problems: EpubCheckProblem[];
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

export interface SeriesGapGroup {
  seriesId: string;
  seriesName: string;
  bookCount: number;
  maxIndex: number;
  presentIndexes: number[];
  missingIndexes: number[];
}

export interface SeriesIssuesResponse {
  gaps: SeriesGapGroup[];
}

export interface SeriesDeletionResult {
  seriesId: string;
  seriesName: string;
  bookCount: number;
  sidecarsUpdated: number;
  warnings: string[];
}

export type BookIssueKind =
  | 'missing-cover'
  | 'missing-isbn'
  | 'missing-description'
  | 'multiple-authors'
  | 'combined-author'
  | 'non-canonical-path'
  | 'language-mismatch';

export interface BookIssueItem {
  id: string;
  title: string;
  authors: Array<{ id: string; name: string }>;
  filePath: string;
  language?: string | null;
  publishedDate?: string | null;
  coverUrl?: string | null;
  detail?: string | null;
  suggestedLanguage?: string | null;
  suggestedLanguageSource?: 'detected' | 'epub' | null;
}

export interface BookIssueGroup {
  kind: BookIssueKind;
  label: string;
  count: number;
  items: BookIssueItem[];
}

export interface IsbnCandidateSource {
  provider: string;
  providerLabel: string;
  sourceUrl: string;
}

export interface IsbnCandidate {
  isbn13: string;
  isbn10: string | null;
  convertedFromIsbn10: boolean;
  title: string;
  editionTitle: string | null;
  authors: string[];
  firstPublishYear: number | null;
  publishDate: string | null;
  publishers: string[];
  language: string | null;
  coverUrl: string | null;
  provider: string;
  providerLabel: string;
  sourceUrl: string;
  sources: IsbnCandidateSource[];
}

export type MetadataProviderStatus = 'ok' | 'disabled' | 'unconfigured' | 'error';

export interface MetadataProviderResult {
  id: string;
  label: string;
  enabled: boolean;
  configured: boolean;
  status: MetadataProviderStatus;
  count: number;
  error?: string | null;
}

export interface IsbnCandidatesResponse {
  bookId: string;
  query: {
    title: string;
    author: string | null;
    year: number | null;
  };
  providers: MetadataProviderResult[];
  candidates: IsbnCandidate[];
}

export interface MetadataProviderConfigField {
  key: string;
  label: string;
  type: 'password' | 'text';
  required: boolean;
  placeholder?: string;
}

export type MetadataImportField =
  | 'title'
  | 'subtitle'
  | 'originalTitle'
  | 'authors'
  | 'seriesName'
  | 'seriesIndex'
  | 'publisher'
  | 'publishedDate'
  | 'pageCount'
  | 'language'
  | 'description'
  | 'rating'
  | 'ratingCount'
  | 'coverUrl';

export interface MetadataDetailFields {
  title?: string | null;
  subtitle?: string | null;
  originalTitle?: string | null;
  authors?: string[];
  seriesName?: string | null;
  seriesIndex?: number | null;
  publisher?: string | null;
  publishedDate?: string | null;
  pageCount?: number | null;
  language?: string | null;
  description?: string | null;
  rating?: number | null;
  ratingCount?: number | null;
  coverUrl?: string | null;
}

export interface MetadataCoverInfo {
  url: string | null;
  fullUrl: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  format: string | null;
  limited: boolean;
  error: string | null;
}

export interface MetadataDetailResult {
  provider: string;
  providerLabel: string;
  sourceUrl: string;
  isbn13: string;
  fields: MetadataDetailFields;
  cover?: MetadataCoverInfo | null;
}

export interface BookMetadataDetailsResponse {
  bookId: string;
  isbn13: string;
  providers: MetadataProviderResult[];
  details: MetadataDetailResult[];
  currentCover?: MetadataCoverInfo | null;
}

export interface BookMetadataImportRequest {
  provider: string;
  fields: MetadataImportField[];
}

export interface BookMetadataImportResult {
  bookId: string;
  appliedFields: MetadataImportField[];
  warnings: string[];
}

export interface MetadataProviderInfo {
  id: string;
  label: string;
  description: string;
  capabilities: string[];
  configFields: MetadataProviderConfigField[];
  enabled: boolean;
  configured: boolean;
  hasToken: boolean;
  tokenPreview: string | null;
  available: boolean;
  testable: boolean;
}

export interface OpdsFeedCheck {
  id: 'v1.2' | 'v2';
  label: string;
  ok: boolean;
  status: number | null;
  contentType: string | null;
  latencyMs: number;
  itemCount: number | null;
  error: string | null;
}

export interface OpdsAuthCheck {
  ok: boolean;
  status: number | null;
  error: string | null;
}

export interface OpdsCheck {
  checkedAt: string;
  publicBaseUrl: string | null;
  feeds: OpdsFeedCheck[];
  protectedDownload: OpdsAuthCheck | null;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  publishedAt: string | null;
  checkedAt: string;
  error: string | null;
}

export interface ApiAccessInfo {
  configuredHost: string;
  port: number;
  loopbackOnly: boolean;
}

export interface ApiAccessAddress {
  address: string;
  reachable: boolean;
}

export interface ApiAccessCheck {
  checkedAt: string;
  exposedOnNetwork: boolean | null;
  addresses: ApiAccessAddress[];
  error: string | null;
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
  seriesIssues: {
    gaps: number;
  };
  pendingImports: number;
}

export interface ThemeCategoryAdmin {
  id: string;
  name: string;
  slug: string;
  code: string | null;
  bookCount: number;
  tagCount: number;
}

export interface AdminClassifiedTag extends TagSummaryWithCount {
  categoryId: string;
  categoryName: string;
}

export interface ThemesAdminResponse {
  categories: ThemeCategoryAdmin[];
  classifiedTags: AdminClassifiedTag[];
  unmappedTags: TagSummaryWithCount[];
  totalTags: number;
  mappedTags: number;
}

export interface ThemeSyncResult {
  categories: number;
  mappedTags: number;
  linkedBooks: number;
}

export interface AdminTagDetail {
  tag: TagSummaryWithCount;
  books: BookSummary[];
}

export interface AdminCategoryDetail {
  category: ThemeCategoryAdmin;
  books: BookSummary[];
  tags: TagSummaryWithCount[];
}

export type TagDeletionStage = 'backup' | 'epub' | 'sidecar' | 'themes';

export interface TagDeletionFailure {
  bookId: string | null;
  title: string | null;
  stage: TagDeletionStage;
  message: string;
}

export interface TagDeletionResult {
  tagId: string;
  tagName: string;
  bookCount: number;
  epubsUpdated: number;
  epubsSkipped: number;
  sidecarsUpdated: number;
  backupDir: string | null;
  failures: TagDeletionFailure[];
}

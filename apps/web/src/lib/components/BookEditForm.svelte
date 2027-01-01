<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import type {
    AuthorSummaryWithCount,
    BookDetail,
    BookLocation,
    IsbnCandidate,
    SeriesSummaryWithCount,
  } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import { curationApi, type BookAuthorPayload } from '#lib/api/curation.js';
  import CoverImage from '#lib/components/CoverImage.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import IsbnLookupModal from '#lib/components/IsbnLookupModal.svelte';
  import MetadataImportModal from '#lib/components/MetadataImportModal.svelte';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';
  import { auth } from '#lib/stores/auth.svelte.js';

  type AuthorRole = NonNullable<BookAuthorPayload['role']>;

  interface AuthorRow {
    key: string;
    authorId?: string;
    name: string;
    role: AuthorRole;
  }

  interface SelectedSeries {
    id: string;
    name: string;
    bookCount: number | null;
  }

  type SeriesOption =
    { kind: 'existing'; series: SeriesSummaryWithCount } | { kind: 'create'; name: string };

  type AuthorOption =
    { kind: 'existing'; author: AuthorSummaryWithCount } | { kind: 'create'; name: string };

  let {
    bookId,
    onsaved,
    oncoverchanged,
  }: { bookId: string; onsaved?: () => void; oncoverchanged?: () => void } = $props();

  const ROLES: Array<{ value: AuthorRole; label: string }> = [
    { value: 'AUTHOR', label: 'Autor' },
    { value: 'TRANSLATOR', label: 'Traductor' },
    { value: 'ILLUSTRATOR', label: 'Ilustrador' },
    { value: 'EDITOR', label: 'Editor' },
  ];

  let book = $state<BookDetail | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let isbnLookupOpen = $state(false);
  let metadataImportOpen = $state(false);
  let statusEl = $state<HTMLElement | null>(null);
  let savingMeta = $state(false);
  let savingAuthors = $state(false);
  let location = $state<BookLocation | null>(null);
  let locationLoading = $state(false);
  let locationError = $state<string | null>(null);
  let locationCopied = $state(false);
  let locationCopyTimer: ReturnType<typeof setTimeout> | undefined;
  let coverFile = $state<File | null>(null);
  let coverPreviewUrl = $state<string | null>(null);
  let coverUploading = $state(false);
  let coverError = $state<string | null>(null);
  let coverSuccess = $state<string | null>(null);
  let coverInput = $state<HTMLInputElement | null>(null);
  let coverObjectUrl: string | null = null;

  let title = $state('');
  let subtitle = $state('');
  let originalTitle = $state('');
  let isbn13 = $state('');
  let language = $state('');
  let publisher = $state('');
  let publishedDate = $state('');
  let pageCount = $state<string | number>('');
  let selectedSeries = $state<SelectedSeries | null>(null);
  let seriesEditing = $state(false);
  let seriesDraft = $state('');
  let seriesResults = $state<SeriesSummaryWithCount[]>([]);
  let seriesLoading = $state(false);
  let seriesError = $state<string | null>(null);
  let seriesOpen = $state(false);
  let seriesActiveIndex = $state(0);
  let seriesAnnouncement = $state('');
  let seriesIndex = $state<string | number>('');
  let seriesIndexNotice = $state<string | null>(null);
  let seriesInput = $state<HTMLInputElement | null>(null);
  let seriesSearchTimer: ReturnType<typeof setTimeout> | undefined;
  let seriesSearchToken = 0;
  let description = $state('');

  let authors = $state<AuthorRow[]>([]);
  let authorSearch = $state('');
  let authorResults = $state<AuthorSummaryWithCount[]>([]);
  let authorLoading = $state(false);
  let authorError = $state<string | null>(null);
  let authorOpen = $state(false);
  let authorActiveIndex = $state(0);
  let authorAnnouncement = $state('');
  let authorInput = $state<HTMLInputElement | null>(null);
  let authorSearchTimer: ReturnType<typeof setTimeout> | undefined;
  let authorSearchToken = 0;
  let nextKey = 0;

  const savedIsbn = $derived(book?.isbn13?.trim() ?? '');
  const formIsbn = $derived(isbn13.trim());
  const metadataIsbnAvailable = $derived(Boolean(savedIsbn) && formIsbn === savedIsbn);
  const metadataIsbnHint = $derived(
    !savedIsbn
      ? 'Guarda un ISBN para buscar metadatos.'
      : formIsbn !== savedIsbn
        ? 'Guarda el ISBN para buscar metadatos con el nuevo valor.'
        : '',
  );
  const descriptionHasHtml = $derived(/<[a-z][^>]*>/i.test(description));
  const seriesTerm = $derived(seriesDraft.trim());
  const normalizedSeriesDraft = $derived(normalizeLookupKey(seriesTerm));
  const exactSeriesMatch = $derived(
    seriesTerm.length >= 2
      ? (seriesResults.find((entry) => normalizeLookupKey(entry.name) === normalizedSeriesDraft) ??
          null)
      : null,
  );
  const seriesOptions = $derived.by<SeriesOption[]>(() => {
    const options: SeriesOption[] = seriesResults.map((series) => ({
      kind: 'existing' as const,
      series,
    }));
    if (seriesTerm.length >= 2 && !exactSeriesMatch) {
      options.push({ kind: 'create', name: seriesTerm });
    }
    return options;
  });
  const hasSeriesTarget = $derived(Boolean(selectedSeries || seriesTerm));
  const showSeriesInput = $derived(!selectedSeries || seriesEditing);
  const pendingNewSeries = $derived(
    !selectedSeries &&
      Boolean(seriesTerm) &&
      !exactSeriesMatch &&
      normalizeLookupKey(book?.series?.name ?? '') !== normalizedSeriesDraft,
  );
  const authorTerm = $derived(authorSearch.trim());
  const normalizedAuthorTerm = $derived(normalizeLookupKey(authorTerm));
  const authorExactResult = $derived(
    authorTerm.length >= 2
      ? (authorResults.find((entry) => normalizeLookupKey(entry.name) === normalizedAuthorTerm) ??
          null)
      : null,
  );
  const authorAlreadyAdded = $derived(
    Boolean(authorTerm) &&
      authors.some((entry) => normalizeLookupKey(entry.name) === normalizedAuthorTerm),
  );
  const authorOptions = $derived.by<AuthorOption[]>(() => {
    const options: AuthorOption[] = authorResults
      .filter((author) => !authors.some((entry) => entry.authorId === author.id))
      .map((author) => ({ kind: 'existing' as const, author }));
    if (authorTerm.length >= 2 && !authorExactResult && !authorAlreadyAdded) {
      options.push({ kind: 'create', name: authorTerm });
    }
    return options;
  });
  const primaryAuthorIndex = $derived(authors.findIndex((entry) => entry.role === 'AUTHOR'));

  $effect(() => {
    const message = success ?? error;
    if (!message) return;
    void tick().then(() => statusEl?.scrollIntoView({ block: 'nearest' }));
  });

  onMount(() => {
    void (async () => {
      await auth.load();
      await load();
    })();
  });

  onDestroy(() => {
    if (authorSearchTimer) clearTimeout(authorSearchTimer);
    if (seriesSearchTimer) clearTimeout(seriesSearchTimer);
    if (locationCopyTimer) clearTimeout(locationCopyTimer);
    if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
  });

  async function load(): Promise<void> {
    if (!bookId) return;

    loading = true;
    error = null;
    location = null;
    locationError = null;
    locationCopied = false;
    clearCoverSelection();
    coverError = null;
    coverSuccess = null;

    try {
      const detail = await catalogApi.book(bookId);
      book = detail;
      title = detail.title;
      subtitle = detail.subtitle ?? '';
      originalTitle = detail.originalTitle ?? '';
      isbn13 = detail.isbn13 ?? '';
      language = detail.language ?? '';
      publisher = detail.publisher ?? '';
      publishedDate = detail.publishedDate ? detail.publishedDate.slice(0, 10) : '';
      pageCount = detail.pageCount != null ? String(detail.pageCount) : '';
      selectedSeries = detail.series
        ? { id: detail.series.id, name: detail.series.name, bookCount: null }
        : null;
      seriesEditing = false;
      seriesDraft = detail.series?.name ?? '';
      seriesResults = [];
      seriesLoading = false;
      seriesError = null;
      seriesOpen = false;
      seriesActiveIndex = 0;
      seriesAnnouncement = '';
      seriesIndexNotice = null;
      seriesIndex = detail.series?.index != null ? String(detail.series.index) : '';
      description = detail.description ?? '';
      authors = detail.authors.map((entry) => {
        nextKey += 1;
        return {
          key: `author-${nextKey}`,
          authorId: entry.author.id,
          name: entry.author.name,
          role: entry.role,
        };
      });
      authorSearch = '';
      authorResults = [];
      authorLoading = false;
      authorError = null;
      authorOpen = false;
      authorActiveIndex = 0;
      authorAnnouncement = '';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo cargar el libro';
    } finally {
      loading = false;
    }

    if (auth.isAdmin) {
      locationLoading = true;
      try {
        location = await curationApi.bookLocation(bookId);
      } catch (cause) {
        locationError = cause instanceof Error ? cause.message : 'No se pudo cargar la ruta';
      } finally {
        locationLoading = false;
      }
    }
  }

  async function copyLocation(): Promise<void> {
    if (!location?.filePath) return;
    try {
      await navigator.clipboard.writeText(location.filePath);
      locationCopied = true;
      if (locationCopyTimer) clearTimeout(locationCopyTimer);
      locationCopyTimer = setTimeout(() => (locationCopied = false), 2000);
    } catch {
      locationError = 'No se pudo copiar la ruta al portapapeles.';
    }
  }

  function revokeCoverPreview(): void {
    if (coverObjectUrl) {
      URL.revokeObjectURL(coverObjectUrl);
      coverObjectUrl = null;
    }
    coverPreviewUrl = null;
  }

  function clearCoverSelection(resetInput = true): void {
    revokeCoverPreview();
    coverFile = null;
    if (resetInput && coverInput) {
      coverInput.value = '';
    }
  }

  function handleCoverFile(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    coverError = null;
    coverSuccess = null;

    if (!file) {
      clearCoverSelection(false);
      return;
    }

    const extensionAllowed = /\.(jpe?g|png|webp)$/i.test(file.name);
    const mimeAllowed = /^image\/(jpeg|png|webp)$/i.test(file.type);
    if (!extensionAllowed && !mimeAllowed) {
      clearCoverSelection();
      coverError = 'Formato no permitido. Usa una imagen JPEG, PNG o WebP.';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      clearCoverSelection();
      coverError = 'La imagen supera el límite de 10 MB.';
      return;
    }

    revokeCoverPreview();
    coverFile = file;
    coverObjectUrl = URL.createObjectURL(file);
    coverPreviewUrl = coverObjectUrl;
  }

  function formatCoverFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function uploadCover(): Promise<void> {
    if (!book || !coverFile || coverUploading) return;
    if (
      !(await askConfirm({
        title: 'Sustituir portada',
        message: `¿Sustituir la portada de «${book.title}»?`,
        details: [
          'Se sustituirá cover.jpg y se regenerarán las variantes WebP de la portada.',
          'La portada anterior se guardará en la carpeta de copias de seguridad.',
          'El EPUB y metadata.opf no se modifican.',
        ],
        confirmLabel: 'Subir portada',
      }))
    ) {
      return;
    }

    coverUploading = true;
    coverError = null;
    coverSuccess = null;
    try {
      const result = await curationApi.uploadBookCover(bookId, coverFile);
      book = { ...book, coverUrl: result.coverUrl };
      clearCoverSelection();
      coverSuccess = 'Portada actualizada.';
      oncoverchanged?.();
    } catch (cause) {
      coverError = cause instanceof Error ? cause.message : 'No se pudo subir la nueva portada';
    } finally {
      coverUploading = false;
    }
  }

  async function handleMetadataImported(): Promise<void> {
    metadataImportOpen = false;
    error = null;
    success = 'Metadatos importados.';
    await load();
    onsaved?.();
  }

  function selectIsbn(candidate: IsbnCandidate): void {
    isbn13 = candidate.isbn13;
    isbnLookupOpen = false;
    error = null;
    success = `ISBN ${candidate.isbn13} seleccionado. Guarda los metadatos para aplicarlo.`;
  }

  function normalizeLookupKey(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function closeSeriesList(): void {
    seriesOpen = false;
  }

  function resetSeriesSearch(): void {
    if (seriesSearchTimer) {
      clearTimeout(seriesSearchTimer);
      seriesSearchTimer = undefined;
    }
    seriesSearchToken += 1;
    seriesResults = [];
    seriesLoading = false;
    seriesError = null;
    seriesOpen = false;
    seriesActiveIndex = 0;
  }

  function handleSeriesInput(): void {
    if (selectedSeries && seriesDraft.trim() !== selectedSeries.name) {
      selectedSeries = null;
      seriesEditing = false;
    }
    seriesIndexNotice = null;

    if (seriesSearchTimer) {
      clearTimeout(seriesSearchTimer);
      seriesSearchTimer = undefined;
    }

    seriesSearchToken += 1;
    const token = seriesSearchToken;
    const term = seriesDraft.trim();
    seriesError = null;
    seriesOpen = true;
    seriesActiveIndex = 0;

    if (term.length < 2) {
      seriesResults = [];
      seriesLoading = false;
      return;
    }

    seriesLoading = true;
    seriesSearchTimer = setTimeout(() => {
      void catalogApi
        .series({ search: term, limit: 10 })
        .then((result) => {
          if (token !== seriesSearchToken) return;
          seriesResults = result.items;
          seriesLoading = false;
          seriesActiveIndex = 0;
          seriesAnnouncement =
            result.items.length === 0
              ? `Sin resultados para «${term}».`
              : `${result.items.length} ${result.items.length === 1 ? 'serie encontrada' : 'series encontradas'}.`;
        })
        .catch(() => {
          if (token !== seriesSearchToken) return;
          seriesResults = [];
          seriesLoading = false;
          seriesError = 'No se pudieron buscar series. Puedes reintentar o crear una nueva.';
          seriesAnnouncement = 'Error al buscar series.';
        });
    }, 300);
  }

  function handleSeriesFocus(): void {
    if (seriesTerm.length >= 2) {
      seriesOpen = true;
      if (!seriesLoading && !seriesError && seriesResults.length === 0) {
        handleSeriesInput();
      }
    }
  }

  function handleSeriesKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (seriesOpen) {
        event.preventDefault();
        event.stopPropagation();
        closeSeriesList();
      }
      return;
    }

    if (event.key === 'Tab') {
      closeSeriesList();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!seriesOpen) {
        if (seriesTerm.length >= 2) {
          event.preventDefault();
          seriesOpen = true;
        }
        return;
      }
      event.preventDefault();
      if (seriesOptions.length === 0) return;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      seriesActiveIndex =
        (seriesActiveIndex + direction + seriesOptions.length) % seriesOptions.length;
      return;
    }

    if (event.key === 'Enter') {
      if (seriesOpen) {
        event.preventDefault();
        const option = seriesOptions[seriesActiveIndex];
        if (option) chooseSeriesOption(option);
        return;
      }
      if (seriesTerm.length >= 2 && !selectedSeries) {
        event.preventDefault();
        seriesOpen = true;
        if (!seriesLoading && !seriesError && seriesResults.length === 0) {
          handleSeriesInput();
        }
      }
    }
  }

  function chooseSeriesOption(option: SeriesOption): void {
    if (option.kind === 'existing') {
      selectExistingSeries(option.series);
    } else {
      selectNewSeries(option.name);
    }
  }

  function setSeriesIndexNotice(previousName: string | null, nextName: string): void {
    const hasIndex =
      seriesIndex !== '' &&
      seriesIndex != null &&
      Number.isFinite(typeof seriesIndex === 'number' ? seriesIndex : Number(seriesIndex));
    if (
      previousName &&
      normalizeLookupKey(previousName) !== normalizeLookupKey(nextName) &&
      hasIndex
    ) {
      seriesIndexNotice = `Revisa el Nº: estaba en «${previousName}».`;
    } else {
      seriesIndexNotice = null;
    }
  }

  function selectExistingSeries(series: SeriesSummaryWithCount): void {
    const previousName = selectedSeries?.name ?? book?.series?.name ?? null;
    selectedSeries = { id: series.id, name: series.name, bookCount: series.bookCount };
    seriesEditing = false;
    seriesDraft = series.name;
    resetSeriesSearch();
    setSeriesIndexNotice(previousName, series.name);
    seriesAnnouncement = `Serie «${series.name}» seleccionada.`;
  }

  function selectNewSeries(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    const previousName = selectedSeries?.name ?? book?.series?.name ?? null;
    selectedSeries = null;
    seriesEditing = false;
    seriesDraft = trimmed;
    resetSeriesSearch();
    setSeriesIndexNotice(previousName, trimmed);
    seriesAnnouncement = `Se creará «${trimmed}» al guardar.`;
  }

  function startEditingSeries(): void {
    if (!selectedSeries) return;
    seriesEditing = true;
    seriesDraft = selectedSeries.name;
    resetSeriesSearch();
    seriesIndexNotice = null;
    void tick().then(() => seriesInput?.focus());
  }

  function clearSeries(): void {
    const hadSeries = Boolean(selectedSeries || seriesTerm);
    const hadIndex = seriesIndex !== '' && seriesIndex != null;
    selectedSeries = null;
    seriesEditing = false;
    seriesDraft = '';
    resetSeriesSearch();
    if (hadSeries) {
      seriesIndex = '';
      seriesIndexNotice = hadIndex
        ? 'Se quitará también el Nº de serie al guardar.'
        : 'Al guardar se quitará la serie del libro.';
    } else {
      seriesIndexNotice = null;
    }
    seriesAnnouncement = 'Serie quitada.';
  }

  function seriesPayload(): { seriesId: string | null; seriesName: string | null } {
    if (selectedSeries) {
      return { seriesId: selectedSeries.id, seriesName: null };
    }
    if (!seriesTerm) {
      return { seriesId: null, seriesName: null };
    }
    if (exactSeriesMatch) {
      return { seriesId: exactSeriesMatch.id, seriesName: null };
    }
    return { seriesId: null, seriesName: seriesTerm };
  }

  async function saveMetadata(event: SubmitEvent): Promise<void> {
    event.preventDefault();

    error = null;
    success = null;

    const pages = pageCount === '' ? null : Number(pageCount);
    const index = seriesIndex === '' ? null : Number(seriesIndex);
    if (
      (pages !== null && !Number.isFinite(pages)) ||
      (index !== null && !Number.isFinite(index))
    ) {
      error = 'Páginas y número de serie deben ser numéricos';
      return;
    }

    const details = [
      'Se sobrescribirá metadata.opf en la carpeta del libro.',
      'Si falta cover.jpg, puede generarse desde la portada guardada.',
      'El EPUB y la carpeta no se modifican.',
      'Cambiar el título no renombra la carpeta.',
    ];
    if (pendingNewSeries) {
      details.push(`Se creará la serie «${seriesTerm}».`);
    } else if (!selectedSeries && !seriesTerm && book?.series) {
      details.push('Se quitará la serie actual y su Nº de serie.');
    }

    if (
      !(await askConfirm({
        title: 'Guardar metadatos',
        message: 'Se actualizará la ficha del libro y se regenerarán sus sidecars.',
        details,
        confirmLabel: 'Guardar metadatos',
      }))
    ) {
      return;
    }

    savingMeta = true;

    try {
      const series = seriesPayload();
      await curationApi.updateBook(bookId, {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        originalTitle: originalTitle.trim() || null,
        isbn13: isbn13.trim() || null,
        language: language.trim() || null,
        publisher: publisher.trim() || null,
        publishedDate: publishedDate || null,
        pageCount: pages,
        seriesId: series.seriesId,
        seriesName: series.seriesName,
        seriesIndex: index,
        description: description.trim() || null,
      });

      success = 'Metadatos guardados y sidecars actualizados.';
      await load();
      onsaved?.();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron guardar los metadatos';
    } finally {
      savingMeta = false;
    }
  }

  async function saveAuthors(): Promise<void> {
    const validationError = validateAuthors();
    if (validationError) {
      error = validationError;
      return;
    }

    error = null;
    success = null;

    if (
      !(await askConfirm({
        title: 'Guardar autores',
        message: 'Se actualizarán los autores y se regenerarán los sidecars del libro.',
        details: [
          'Se sobrescribirá metadata.opf en la carpeta del libro.',
          'Si falta cover.jpg, puede generarse desde la portada guardada.',
          'El EPUB y la carpeta no se modifican.',
        ],
        confirmLabel: 'Guardar autores',
      }))
    ) {
      return;
    }

    savingAuthors = true;

    try {
      await curationApi.updateBookAuthors(
        bookId,
        authors.map((entry, index) => ({
          authorId: entry.authorId,
          name: entry.authorId ? undefined : entry.name.trim(),
          role: entry.role,
          position: index,
        })),
      );

      success = 'Autores actualizados y sidecars regenerados.';
      await load();
      onsaved?.();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron guardar los autores';
    } finally {
      savingAuthors = false;
    }
  }

  function authorDisplayName(entry: AuthorRow, index: number): string {
    return entry.name.trim() || `autor ${index + 1}`;
  }

  function isPrimaryAuthor(entry: AuthorRow, index: number): boolean {
    return entry.role === 'AUTHOR' && primaryAuthorIndex === index;
  }

  function validateAuthors(): string | null {
    if (authors.length === 0) {
      return 'Debe haber al menos un autor';
    }

    const seen = new Set<string>();
    for (const [index, entry] of authors.entries()) {
      const name = entry.name.trim();
      if (!name) {
        return `El autor ${index + 1} no puede tener el nombre vacío.`;
      }
      const key = `${normalizeLookupKey(name)}:${entry.role}`;
      if (seen.has(key)) {
        return `El autor «${name}» está repetido con el mismo rol.`;
      }
      seen.add(key);
    }

    return null;
  }

  function moveAuthor(index: number, direction: -1 | 1): void {
    const target = index + direction;
    if (target < 0 || target >= authors.length) return;
    const next = [...authors];
    const [entry] = next.splice(index, 1);
    if (!entry) return;
    next.splice(target, 0, entry);
    authors = next;
    authorAnnouncement = `«${authorDisplayName(entry, target)}» movido a la posición ${target + 1}.`;
  }

  function removeAuthor(index: number): void {
    const entry = authors[index];
    if (!entry) return;
    authors = authors.filter((_, current) => current !== index);
    authorAnnouncement = `Autor «${authorDisplayName(entry, index)}» quitado.`;
  }

  function resetAuthorSearch(): void {
    if (authorSearchTimer) {
      clearTimeout(authorSearchTimer);
      authorSearchTimer = undefined;
    }
    authorSearchToken += 1;
    authorResults = [];
    authorLoading = false;
    authorError = null;
    authorOpen = false;
    authorActiveIndex = 0;
  }

  function closeAuthorList(): void {
    authorOpen = false;
  }

  function handleAuthorInput(): void {
    if (authorSearchTimer) {
      clearTimeout(authorSearchTimer);
      authorSearchTimer = undefined;
    }

    authorSearchToken += 1;
    const token = authorSearchToken;
    const term = authorSearch.trim();
    authorError = null;
    authorOpen = true;
    authorActiveIndex = 0;

    if (term.length < 2) {
      authorResults = [];
      authorLoading = false;
      return;
    }

    authorLoading = true;
    authorSearchTimer = setTimeout(() => {
      void catalogApi
        .authors({ search: term, limit: 10 })
        .then((result) => {
          if (token !== authorSearchToken) return;
          const normalized = normalizeLookupKey(term);
          authorResults = [...result.items].sort((a, b) => {
            const rankA =
              normalizeLookupKey(a.name) === normalized
                ? 0
                : normalizeLookupKey(a.name).startsWith(normalized)
                  ? 1
                  : 2;
            const rankB =
              normalizeLookupKey(b.name) === normalized
                ? 0
                : normalizeLookupKey(b.name).startsWith(normalized)
                  ? 1
                  : 2;
            return rankA - rankB || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
          });
          authorLoading = false;
          authorActiveIndex = 0;
          authorAnnouncement =
            result.items.length === 0
              ? `Sin resultados para «${term}».`
              : `${result.items.length} ${result.items.length === 1 ? 'autor encontrado' : 'autores encontrados'}.`;
        })
        .catch(() => {
          if (token !== authorSearchToken) return;
          authorResults = [];
          authorLoading = false;
          authorError = 'No se pudieron buscar autores. Puedes reintentar o crear uno nuevo.';
          authorAnnouncement = 'Error al buscar autores.';
        });
    }, 300);
  }

  function handleAuthorFocus(): void {
    if (authorTerm.length >= 2) {
      authorOpen = true;
      if (!authorLoading && !authorError && authorResults.length === 0) {
        handleAuthorInput();
      }
    }
  }

  function handleAuthorKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (authorOpen) {
        event.preventDefault();
        event.stopPropagation();
        closeAuthorList();
      }
      return;
    }

    if (event.key === 'Tab') {
      closeAuthorList();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!authorOpen) {
        if (authorTerm.length >= 2) {
          event.preventDefault();
          authorOpen = true;
        }
        return;
      }
      event.preventDefault();
      if (authorOptions.length === 0) return;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      authorActiveIndex =
        (authorActiveIndex + direction + authorOptions.length) % authorOptions.length;
      return;
    }

    if (event.key === 'Enter') {
      if (authorOpen) {
        event.preventDefault();
        const option = authorOptions[authorActiveIndex];
        if (option) chooseAuthorOption(option);
        return;
      }
      if (authorTerm.length >= 2) {
        event.preventDefault();
        authorOpen = true;
        if (!authorLoading && !authorError && authorResults.length === 0) {
          handleAuthorInput();
        }
      }
    }
  }

  function chooseAuthorOption(option: AuthorOption): void {
    if (option.kind === 'existing') {
      addExistingAuthor(option.author);
    } else {
      addNewAuthor(option.name);
    }
  }

  function addExistingAuthor(author: AuthorSummaryWithCount): void {
    if (authors.some((entry) => entry.authorId === author.id && entry.role === 'AUTHOR')) {
      authorAnnouncement = `«${author.name}» ya está en la lista.`;
      closeAuthorList();
      return;
    }

    nextKey += 1;
    authors = [
      ...authors,
      {
        key: `author-${nextKey}`,
        authorId: author.id,
        name: author.name,
        role: 'AUTHOR',
      },
    ];
    resetAuthorSearch();
    authorSearch = '';
    authorAnnouncement = `Autor «${author.name}» añadido.`;
    void tick().then(() => authorInput?.focus());
  }

  function addNewAuthor(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (
      authors.some(
        (entry) =>
          entry.role === 'AUTHOR' && normalizeLookupKey(entry.name) === normalizeLookupKey(trimmed),
      )
    ) {
      authorAnnouncement = `«${trimmed}» ya está en la lista.`;
      closeAuthorList();
      return;
    }

    nextKey += 1;
    authors = [...authors, { key: `new-${nextKey}`, name: trimmed, role: 'AUTHOR' }];
    resetAuthorSearch();
    authorSearch = '';
    authorAnnouncement = `Se creará «${trimmed}» al guardar.`;
    void tick().then(() => authorInput?.focus());
  }
</script>

<div class="form-status" bind:this={statusEl}>
  {#if success}
    <p class="badge ok" role="status" aria-live="polite">{success}</p>
  {/if}
  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
</div>

{#if loading && !book}
  <p class="muted">Cargando…</p>
{:else if book}
  {#if auth.isAdmin}
    <section class="section cover-edit-section">
      <h2>Portada</h2>
      <div class="cover-edit-layout">
        <div class="cover-edit-preview">
          {#if coverPreviewUrl}
            <div class="cover cover-edit-cover">
              <img src={coverPreviewUrl} alt="Vista previa de la nueva portada" />
            </div>
          {:else}
            <CoverImage src={book.coverUrl} alt={`Portada de ${book.title}`} sizes="160px" />
          {/if}
        </div>
        <div class="cover-edit-controls">
          <p class="muted">
            Sustituye la portada de la biblioteca. Se guardará como cover.jpg y se generarán las
            variantes WebP; el EPUB no se modifica.
          </p>
          <label class="btn btn-ghost cover-file-button">
            {coverFile ? 'Elegir otra imagen' : 'Seleccionar imagen'}
            <input
              bind:this={coverInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Seleccionar imagen de portada"
              onchange={handleCoverFile}
              disabled={coverUploading}
            />
          </label>
          {#if coverFile}
            <p class="muted cover-file-meta">
              {coverFile.name} · {formatCoverFileSize(coverFile.size)}
            </p>
          {/if}
          {#if coverFile}
            <div class="actions">
              <button
                class="btn"
                type="button"
                onclick={() => void uploadCover()}
                disabled={coverUploading}
                aria-busy={coverUploading}
              >
                {coverUploading ? 'Subiendo…' : 'Subir portada'}
              </button>
              <button
                class="btn btn-ghost"
                type="button"
                onclick={() => clearCoverSelection()}
                disabled={coverUploading}
              >
                Cancelar selección
              </button>
            </div>
          {/if}
          {#if coverError}
            <p class="error" role="alert">{coverError}</p>
          {/if}
          {#if coverSuccess}
            <p class="badge ok" role="status" aria-live="polite">{coverSuccess}</p>
          {/if}
        </div>
      </div>
    </section>
  {/if}

  <form class="form panel" onsubmit={saveMetadata}>
    <div class="form-grid">
      <label class="full">Título <input bind:value={title} required /></label>
      <label class="full">Subtítulo <input bind:value={subtitle} /></label>
      <label class="full">Título original <input bind:value={originalTitle} /></label>
      <div class="isbn-field-row">
        <label>ISBN <input bind:value={isbn13} /></label>
        <button
          class="btn btn-ghost"
          type="button"
          onclick={() => (isbnLookupOpen = true)}
          disabled={!book}
        >
          <Icon name="search" size={14} />
          Buscar ISBN
        </button>
        <button
          class="btn btn-ghost"
          type="button"
          onclick={() => (metadataImportOpen = true)}
          disabled={!metadataIsbnAvailable}
          title={metadataIsbnHint || undefined}
        >
          <Icon name="search" size={14} />
          Buscar metadatos
        </button>
        {#if metadataIsbnHint}
          <span class="isbn-metadata-hint muted">{metadataIsbnHint}</span>
        {/if}
      </div>
      <label>
        Idioma
        <input bind:value={language} placeholder="Código ISO: es, en, fr…" />
      </label>
      <label>Editorial <input bind:value={publisher} /></label>
      <label>Fecha <input type="date" bind:value={publishedDate} /></label>
      <label>Páginas <input type="number" min="0" bind:value={pageCount} /></label>
      <div class="series-field">
        <span class="field-label" id="series-label">Serie</span>
        {#if selectedSeries && !seriesEditing}
          <div class="series-selected">
            <div class="series-selected-copy">
              <strong>{selectedSeries.name}</strong>
              <span class="muted">
                {selectedSeries.bookCount != null
                  ? `${selectedSeries.bookCount} ${selectedSeries.bookCount === 1 ? 'libro' : 'libros'}`
                  : 'Serie existente'}
              </span>
            </div>
            <div class="series-selected-actions">
              <button class="chip" type="button" onclick={startEditingSeries}>Cambiar</button>
              <button class="chip chip-clear" type="button" onclick={clearSeries}>Quitar</button>
            </div>
          </div>
        {:else}
          <div class="series-combobox">
            <div class="series-combobox-control">
              <input
                bind:this={seriesInput}
                bind:value={seriesDraft}
                oninput={handleSeriesInput}
                onfocus={handleSeriesFocus}
                onblur={closeSeriesList}
                onkeydown={handleSeriesKeydown}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={seriesOpen}
                aria-controls={seriesOpen ? 'series-listbox' : undefined}
                aria-activedescendant={seriesOpen &&
                !seriesLoading &&
                !seriesError &&
                seriesOptions.length > 0
                  ? `series-option-${seriesActiveIndex}`
                  : undefined}
                aria-labelledby="series-label"
                placeholder="Buscar o escribir una serie…"
                autocomplete="off"
              />
              {#if seriesDraft.trim()}
                <button class="chip chip-clear" type="button" onclick={clearSeries}>Quitar</button>
              {/if}
            </div>

            {#if seriesTerm}
              <p class="series-hint muted">
                {#if pendingNewSeries}
                  <span class="badge">Nueva</span>
                  Se creará «{seriesTerm}» al guardar.
                {:else if exactSeriesMatch}
                  Se usará la serie existente «{exactSeriesMatch.name}».
                {:else if seriesTerm.length < 2}
                  Escribe al menos 2 letras para buscar.
                {:else}
                  Elige una serie existente o crea «{seriesTerm}».
                {/if}
              </p>
            {:else}
              <p class="series-hint muted">
                Escribe al menos 2 letras para buscar una serie existente o crear una nueva.
              </p>
            {/if}

            {#if seriesOpen}
              <div class="series-combobox-popover">
                {#if seriesLoading}
                  <p class="muted series-status" role="status" aria-live="polite">
                    <span class="loading-spinner" aria-hidden="true"></span>
                    Buscando…
                  </p>
                {:else if seriesError}
                  <p class="error" role="alert">{seriesError}</p>
                  <button
                    class="btn btn-ghost"
                    type="button"
                    onmousedown={(event) => event.preventDefault()}
                    onclick={handleSeriesInput}
                  >
                    Reintentar
                  </button>
                  {#if seriesTerm.length >= 2}
                    <button
                      class="btn btn-ghost"
                      type="button"
                      onmousedown={(event) => event.preventDefault()}
                      onclick={() => selectNewSeries(seriesTerm)}
                    >
                      Crear «{seriesTerm}»
                    </button>
                  {/if}
                {:else if seriesTerm.length > 0 && seriesTerm.length < 2}
                  <p class="muted series-status">Escribe al menos 2 letras.</p>
                {:else}
                  <div id="series-listbox" role="listbox" aria-label="Series" class="series-list">
                    {#if seriesOptions.length === 0}
                      <p class="muted series-status">Sin resultados para «{seriesTerm}».</p>
                    {:else}
                      {#each seriesOptions as option, index (option.kind === 'existing' ? `s-${option.series.id}` : `new-${option.name}`)}
                        <button
                          type="button"
                          id={`series-option-${index}`}
                          role="option"
                          aria-selected={seriesActiveIndex === index}
                          class="series-option"
                          class:active={seriesActiveIndex === index}
                          class:series-option-create={option.kind === 'create'}
                          onmousedown={(event) => event.preventDefault()}
                          onclick={() => chooseSeriesOption(option)}
                        >
                          {#if option.kind === 'existing'}
                            <span class="series-option-name">{option.series.name}</span>
                            <span class="muted">
                              {option.series.bookCount}
                              {option.series.bookCount === 1 ? 'libro' : 'libros'}
                            </span>
                          {:else}
                            <span class="series-option-name">Crear «{option.name}»</span>
                          {/if}
                        </button>
                      {/each}
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        <p class="sr-only" aria-live="polite">{seriesAnnouncement}</p>
        {#if seriesIndexNotice}
          <p class="series-index-notice" role="status" aria-live="polite">{seriesIndexNotice}</p>
        {/if}
      </div>
      <label>
        Nº serie
        <input type="number" step="0.01" bind:value={seriesIndex} disabled={!hasSeriesTarget} />
      </label>
      <label class="full">
        Descripción <textarea bind:value={description} rows="5"></textarea>
      </label>
      {#if descriptionHasHtml}
        <p class="muted form-hint full">
          La descripción contiene HTML; se conservará tal cual al guardar.
        </p>
      {/if}
    </div>

    <div class="actions">
      <button class="btn" type="submit" disabled={savingMeta}>
        {savingMeta ? 'Guardando…' : 'Guardar metadatos'}
      </button>
    </div>

    <p class="muted">Cambiar el título no renombra la carpeta. Ejecuta la normalización después.</p>
  </form>

  {#if auth.isAdmin}
    <section class="section book-location-section">
      <h2>Ubicación del EPUB</h2>
      {#if locationLoading}
        <p class="muted">Cargando ruta…</p>
      {:else if location}
        <div class="location-field">
          <span class="field-label">Ruta del EPUB</span>
          <div class="location-row">
            <input
              class="location-input"
              readonly
              value={location.filePath}
              aria-label="Ruta del EPUB"
              onfocus={(event) => event.currentTarget.select()}
            />
            <button class="btn btn-ghost" type="button" onclick={() => void copyLocation()}>
              {locationCopied ? 'Copiada' : 'Copiar ruta'}
            </button>
          </div>
          <p class="muted location-hint">
            La ruta no se edita desde aquí. Para mover el archivo usa Normalizar estructura.
          </p>
        </div>
        {#if locationError}
          <p class="error" role="alert">{locationError}</p>
        {/if}
      {:else if locationError}
        <p class="muted">No se pudo cargar la ubicación: {locationError}</p>
      {/if}
    </section>
  {/if}

  <section class="section author-section">
    <div class="author-section-head">
      <div>
        <h2>Autores</h2>
        <p class="muted">El orden define el autor principal. Los cambios se aplican al guardar.</p>
      </div>
      <span class="badge">
        {authors.length}
        {authors.length === 1 ? 'autor' : 'autores'}
      </span>
    </div>

    <ul class="author-editor">
      {#each authors as entry, index (entry.key)}
        <li class="author-card">
          <span class="author-position" aria-hidden="true">{index + 1}</span>

          <div class="author-main">
            {#if entry.authorId}
              <span class="author-name">{entry.name}</span>
            {:else}
              <input
                class="author-name-input"
                bind:value={entry.name}
                placeholder="Nombre del autor"
                aria-label={`Nombre del autor ${index + 1}`}
                disabled={savingAuthors}
              />
            {/if}
            <div class="author-badges">
              {#if entry.authorId}
                <span class="badge">Existente</span>
              {:else}
                <span class="badge">Nuevo</span>
              {/if}
              {#if isPrimaryAuthor(entry, index)}
                <span class="badge ok">Autor principal</span>
              {/if}
            </div>
          </div>

          <label class="author-role">
            <span>Rol</span>
            <select
              bind:value={entry.role}
              aria-label={`Rol de ${authorDisplayName(entry, index)}`}
              disabled={savingAuthors}
            >
              {#each ROLES as role (role.value)}
                <option value={role.value}>{role.label}</option>
              {/each}
            </select>
          </label>

          <div class="author-actions">
            <button
              class="icon-btn author-move"
              type="button"
              aria-label={`Subir «${authorDisplayName(entry, index)}»`}
              title="Subir"
              disabled={index === 0 || savingAuthors}
              onclick={() => moveAuthor(index, -1)}
            >
              <Icon name="arrow-up" size={16} />
            </button>
            <button
              class="icon-btn author-move"
              type="button"
              aria-label={`Bajar «${authorDisplayName(entry, index)}»`}
              title="Bajar"
              disabled={index === authors.length - 1 || savingAuthors}
              onclick={() => moveAuthor(index, 1)}
            >
              <Icon name="arrow-down" size={16} />
            </button>
            <button
              class="chip chip-clear author-remove"
              type="button"
              aria-label={`Quitar «${authorDisplayName(entry, index)}»`}
              disabled={savingAuthors}
              onclick={() => removeAuthor(index)}
            >
              Quitar
            </button>
          </div>
        </li>
      {/each}
    </ul>

    {#if authors.length === 0}
      <p class="muted">Añade al menos un autor para poder guardar.</p>
    {/if}

    <div class="author-add">
      <label class="field-label" for="author-add-input">Añadir autor</label>
      <div class="author-combobox">
        <input
          id="author-add-input"
          bind:this={authorInput}
          bind:value={authorSearch}
          oninput={handleAuthorInput}
          onfocus={handleAuthorFocus}
          onblur={closeAuthorList}
          onkeydown={handleAuthorKeydown}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={authorOpen}
          aria-controls={authorOpen ? 'author-listbox' : undefined}
          aria-activedescendant={authorOpen &&
          !authorLoading &&
          !authorError &&
          authorOptions.length > 0
            ? `author-option-${authorActiveIndex}`
            : undefined}
          placeholder="Buscar autor existente o escribir uno nuevo…"
          autocomplete="off"
          disabled={savingAuthors}
        />
      </div>

      {#if authorTerm}
        <p class="series-hint muted">
          {#if authorAlreadyAdded}
            <span class="badge">En la lista</span>
            «{authorTerm}» ya está añadido.
          {:else if authorExactResult}
            Hay un autor existente con ese nombre: «{authorExactResult.name}».
          {:else if authorTerm.length < 2}
            Escribe al menos 2 letras para buscar.
          {:else}
            Elige un autor existente o crea «{authorTerm}».
          {/if}
        </p>
      {:else}
        <p class="series-hint muted">
          Busca por nombre para añadir uno existente o escribe uno nuevo. Los autores nuevos no se
          crean hasta guardar.
        </p>
      {/if}

      {#if authorOpen}
        <div class="series-combobox-popover author-combobox-popover">
          {#if authorLoading}
            <p class="muted series-status" role="status" aria-live="polite">
              <span class="loading-spinner" aria-hidden="true"></span>
              Buscando…
            </p>
          {:else if authorError}
            <p class="error" role="alert">{authorError}</p>
            <button
              class="btn btn-ghost"
              type="button"
              onmousedown={(event) => event.preventDefault()}
              onclick={handleAuthorInput}
            >
              Reintentar
            </button>
            {#if authorTerm.length >= 2 && !authorAlreadyAdded}
              <button
                class="btn btn-ghost"
                type="button"
                onmousedown={(event) => event.preventDefault()}
                onclick={() => addNewAuthor(authorTerm)}
              >
                Crear «{authorTerm}»
              </button>
            {/if}
          {:else if authorTerm.length > 0 && authorTerm.length < 2}
            <p class="muted series-status">Escribe al menos 2 letras.</p>
          {:else}
            <div id="author-listbox" role="listbox" aria-label="Autores" class="series-list">
              {#if authorOptions.length === 0}
                <p class="muted series-status">
                  {#if authorTerm}
                    Sin resultados para «{authorTerm}».
                  {:else}
                    Escribe un nombre para buscar autores.
                  {/if}
                </p>
              {:else}
                {#each authorOptions as option, index (option.kind === 'existing' ? `a-${option.author.id}` : `new-${option.name}`)}
                  <button
                    type="button"
                    id={`author-option-${index}`}
                    role="option"
                    aria-selected={authorActiveIndex === index}
                    class="series-option"
                    class:active={authorActiveIndex === index}
                    class:series-option-create={option.kind === 'create'}
                    onmousedown={(event) => event.preventDefault()}
                    onclick={() => chooseAuthorOption(option)}
                  >
                    {#if option.kind === 'existing'}
                      <span class="series-option-name">{option.author.name}</span>
                      <span class="muted">
                        {option.author.bookCount}
                        {option.author.bookCount === 1 ? 'libro' : 'libros'}
                      </span>
                    {:else}
                      <span class="series-option-name">Crear «{option.name}»</span>
                    {/if}
                  </button>
                {/each}
              {/if}
            </div>
          {/if}
        </div>
      {/if}

      <p class="sr-only" aria-live="polite">{authorAnnouncement}</p>
    </div>

    <div class="actions">
      <button class="btn" type="button" onclick={() => void saveAuthors()} disabled={savingAuthors}>
        {savingAuthors ? 'Guardando…' : 'Guardar autores'}
      </button>
    </div>
  </section>
{/if}

{#if metadataImportOpen && book}
  <MetadataImportModal
    {book}
    onclose={() => (metadataImportOpen = false)}
    onsaved={() => void handleMetadataImported()}
  />
{/if}

{#if isbnLookupOpen && book}
  <IsbnLookupModal
    book={{
      id: book.id,
      title: book.title,
      authors: book.authors.map((entry) => entry.author),
      language: book.language,
      publishedDate: book.publishedDate,
      coverUrl: book.coverUrl,
    }}
    onclose={() => (isbnLookupOpen = false)}
    onselect={selectIsbn}
  />
{/if}

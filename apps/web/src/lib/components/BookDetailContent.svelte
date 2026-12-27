<script lang="ts">
  import { page } from '$app/state';
  import type {
    BookDetail,
    ReadingProgress,
    ReadingStatus,
    ShelfSummary,
  } from '@alejandria/shared';
  import DOMPurify from 'dompurify';
  import { libraryApi } from '#lib/api/library.js';
  import { safeInternalPath } from '#lib/navigation.js';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { languageLabel } from '#lib/language.js';
  import CoverImage from './CoverImage.svelte';
  import StarIcon from './StarIcon.svelte';

  let {
    book,
    variant = 'page',
    onedit,
    ondelete,
  }: {
    book: BookDetail;
    variant?: 'page' | 'drawer';
    onedit?: () => void;
    ondelete?: () => void;
  } = $props();

  const from = $derived(safeInternalPath(page.url.searchParams.get('from')));
  const returnTo = $derived(from ?? '/explorar');
  const backLabel = $derived(from ? '← Volver' : '← Explorar');

  const DESCRIPTION_TAGS = [
    'p',
    'br',
    'em',
    'i',
    'strong',
    'b',
    'u',
    's',
    'blockquote',
    'ul',
    'ol',
    'li',
    'a',
    'span',
    'hr',
    'sub',
    'sup',
  ];
  const DESCRIPTION_ATTRS = ['href', 'title'];

  let purifierReady = false;

  function sanitizeDescription(html: string): string {
    if (typeof window === 'undefined') return '';

    if (!purifierReady) {
      DOMPurify.addHook('afterSanitizeAttributes', (node: Element) => {
        if (node.tagName === 'A') {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        }
      });
      purifierReady = true;
    }

    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: DESCRIPTION_TAGS,
      ALLOWED_ATTR: DESCRIPTION_ATTRS,
    });
  }

  const descriptionHtml = $derived(book.description ? sanitizeDescription(book.description) : '');

  const STATUS_OPTIONS: Array<{ value: ReadingStatus; label: string }> = [
    { value: 'READING', label: 'Leyendo' },
    { value: 'READ', label: 'Leído' },
    { value: 'UNREAD', label: 'Sin empezar' },
  ];

  let progress = $state<ReadingProgress | null>(null);
  let shelves = $state<ShelfSummary[]>([]);
  let bookShelves = $state<ShelfSummary[]>([]);
  let shelfPickerOpen = $state(false);
  let updatingShelf = $state<string | null>(null);
  let shelfMessage = $state<string | null>(null);
  let statusError = $state<string | null>(null);
  let loadedBookId = '';

  const bookShelfIds = $derived(new Set(bookShelves.map((shelf) => shelf.id)));

  $effect(() => {
    const id = book.id;
    if (id === loadedBookId) return;

    loadedBookId = id;
    progress = null;
    bookShelves = [];
    statusError = null;
    shelfMessage = null;
    shelfPickerOpen = false;
    updatingShelf = null;

    void (async () => {
      await auth.load();
      if (auth.user) {
        await Promise.all([loadProgress(id), loadShelves(), loadBookShelves(id)]);
      }
    })();
  });

  async function loadProgress(id: string): Promise<void> {
    progress = await libraryApi.readingProgress(id).catch(() => null);
  }

  async function loadShelves(): Promise<void> {
    shelves = await libraryApi.shelves().catch(() => []);
  }

  async function loadBookShelves(id: string): Promise<void> {
    bookShelves = await libraryApi.shelvesForBook(id).catch(() => []);
  }

  async function setStatus(status: ReadingStatus): Promise<void> {
    statusError = null;

    try {
      progress = await libraryApi.setReading(book.id, { status });
    } catch (cause) {
      statusError = cause instanceof Error ? cause.message : 'No se pudo actualizar el estado';
    }
  }

  async function toggleFavorite(): Promise<void> {
    statusError = null;

    try {
      progress = await libraryApi.setReading(book.id, { favorite: !progress?.favorite });
    } catch (cause) {
      statusError = cause instanceof Error ? cause.message : 'No se pudo actualizar favoritos';
    }
  }

  async function toggleShelf(shelf: ShelfSummary): Promise<void> {
    if (updatingShelf) return;

    const contains = bookShelfIds.has(shelf.id);
    updatingShelf = shelf.id;
    shelfMessage = null;

    try {
      if (contains) {
        await libraryApi.removeFromShelf(shelf.id, book.id);
      } else {
        await libraryApi.addToShelf(shelf.id, book.id);
      }
      await loadBookShelves(book.id);
      shelfMessage = contains ? `Quitado de «${shelf.name}»` : `Añadido a «${shelf.name}»`;
    } catch (cause) {
      shelfMessage = cause instanceof Error ? cause.message : 'No se pudo actualizar el estante';
      await loadBookShelves(book.id);
    } finally {
      updatingShelf = null;
    }
  }

  function formatDate(value?: string | null): string | null {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function download(): void {
    window.location.href = `/api/books/${book.id}/file`;
  }

  function openReader(event: MouseEvent): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }

    event.preventDefault();
    const url = `/books/${book.id}/read`;
    const opened = window.open(url, '_blank');
    if (!opened) {
      window.location.href = url;
    }
  }
</script>

<article class="book-detail">
  <div class="detail-cover">
    <CoverImage src={book.coverUrl} alt={book.title} sizes="(max-width: 720px) 132px, 260px" />

    <div class="detail-actions">
      {#if auth.user}
        <a class="btn" href={`/books/${book.id}/read`} onclick={openReader}>Leer online</a>
        <button class="btn btn-ghost" onclick={download}>Descargar EPUB</button>
        <button
          class="btn btn-ghost favorite-button"
          class:active={progress?.favorite}
          type="button"
          aria-pressed={Boolean(progress?.favorite)}
          onclick={toggleFavorite}
        >
          <StarIcon filled={Boolean(progress?.favorite)} size={17} />
          Favoritos
        </button>
        {#if auth.isAdmin && onedit}
          <button class="btn btn-ghost" type="button" onclick={onedit}>Editar libro</button>
        {/if}
        {#if auth.isAdmin && ondelete}
          <button class="btn btn-danger" type="button" onclick={ondelete}>Eliminar libro</button>
        {/if}
      {:else}
        <a class="btn" href={`/login?redirectTo=/books/${book.id}/read`}>
          Inicia sesión para leer o descargar
        </a>
        <span class="muted">Modo consulta: puedes explorar el catálogo sin cuenta.</span>
      {/if}

      {#if variant === 'drawer'}
        <a
          class="btn btn-ghost"
          href={`/books/${book.id}`}
          target="_blank"
          rel="noopener"
          aria-label="Abrir ficha completa en una pestaña nueva"
        >
          Abrir ficha completa (nueva pestaña)
        </a>
        {#if auth.isAdmin}
          <a class="btn btn-ghost" href={`/admin/calidad/libros/${book.id}`}>Editar libro</a>
        {/if}
      {/if}
    </div>
  </div>

  <div class="detail-body">
    {#if variant === 'page'}
      <a class="back" href={returnTo}>{backLabel}</a>
    {/if}

    {#if variant === 'page'}
      <h1>{book.title}</h1>
    {:else}
      <h2 class="detail-title">{book.title}</h2>
    {/if}
    {#if book.subtitle}
      <p class="lead">{book.subtitle}</p>
    {/if}
    {#if book.originalTitle}
      <p class="original-title">Título original: {book.originalTitle}</p>
    {/if}

    <p class="book-authors">
      {#each book.authors as entry, index (entry.author.id + entry.role)}
        {#if index > 0}<span class="sep">, </span>{/if}
        <a href={`/authors/${entry.author.id}`}>{entry.author.name}</a>
        {#if entry.role !== 'AUTHOR'}
          <span class="muted"> ({entry.role.toLowerCase()})</span>
        {/if}
      {/each}
    </p>

    {#if book.series}
      <p>
        <a class="series-badge" href={`/series/${book.series.id}`}>
          {book.series.name}{#if book.series.index != null}
            · #{book.series.index}{/if}
        </a>
      </p>
    {/if}

    {#if auth.user}
      <section class="reading-panel">
        <div class="reading-panel-head">
          <h3>Lectura</h3>
        </div>

        <div class="filters">
          {#each STATUS_OPTIONS as option (option.value)}
            <button
              class="chip"
              class:active={(progress?.status ?? 'UNREAD') === option.value}
              onclick={() => setStatus(option.value)}
            >
              {option.label}
            </button>
          {/each}
        </div>

        {#if statusError}
          <p class="error" role="alert">{statusError}</p>
        {/if}
      </section>

      <section class="reading-panel">
        <div class="reading-panel-head">
          <h3>Estantes</h3>
        </div>

        {#if bookShelves.length > 0}
          <div class="filters">
            {#each bookShelves as shelf (shelf.id)}
              <a class="chip" href={`/mi-biblioteca/estantes/${shelf.id}`}>{shelf.name}</a>
            {/each}
          </div>
        {:else}
          <p class="muted">Este libro no está en ningún estante.</p>
        {/if}

        {#if shelves.length > 0}
          <div class="shelf-picker-wrap">
            <button
              class="btn btn-ghost"
              type="button"
              aria-expanded={shelfPickerOpen}
              onclick={() => (shelfPickerOpen = !shelfPickerOpen)}
            >
              {shelfPickerOpen ? 'Cerrar selector' : 'Añadir a estante'}
            </button>

            {#if shelfPickerOpen}
              <div class="shelf-picker">
                {#each shelves as shelf (shelf.id)}
                  <label class="shelf-option">
                    <input
                      type="checkbox"
                      checked={bookShelfIds.has(shelf.id)}
                      disabled={updatingShelf === shelf.id}
                      onchange={() => toggleShelf(shelf)}
                    />
                    <span>{shelf.name}</span>
                  </label>
                {/each}
              </div>
            {/if}
          </div>
        {:else}
          <p class="muted">
            Aún no tienes estantes. <a href="/mi-biblioteca">Crea uno</a>.
          </p>
        {/if}

        {#if shelfMessage}
          <p class="muted">{shelfMessage}</p>
        {/if}
      </section>
    {/if}

    <dl class="meta">
      {#if book.publisher}
        <div>
          <dt>Editorial</dt>
          <dd>{book.publisher}</dd>
        </div>
      {/if}
      {#if formatDate(book.publishedDate)}
        <div>
          <dt>Publicado</dt>
          <dd>{formatDate(book.publishedDate)}</dd>
        </div>
      {/if}
      {#if book.language}
        <div>
          <dt>Idioma</dt>
          <dd>{languageLabel(book.language)}</dd>
        </div>
      {/if}
      {#if book.pageCount}
        <div>
          <dt>Páginas</dt>
          <dd>{book.pageCount}</dd>
        </div>
      {/if}
      {#if book.rating != null}
        <div>
          <dt>Puntuación</dt>
          <dd>
            {book.rating.toFixed(1)}{#if book.ratingCount != null}
              · {book.ratingCount} valoraciones{/if}
          </dd>
        </div>
      {/if}
      {#if book.isbn13}
        <div>
          <dt>ISBN</dt>
          <dd>{book.isbn13}</dd>
        </div>
      {/if}
      {#if book.categories.length > 0}
        <div class="meta-taxonomy">
          <dt>Categorías</dt>
          <dd>
            <div class="filters">
              {#each book.categories as entry (entry.id)}
                <a class="chip" href={`/explorar?category=${entry.slug}`}>{entry.name}</a>
              {/each}
            </div>
          </dd>
        </div>
      {/if}
      {#if book.tags.length > 0}
        <div class="meta-taxonomy">
          <dt>Etiquetas</dt>
          <dd>
            <div class="filters">
              {#each book.tags as entry (entry.id)}
                <a class="chip" href={`/explorar?search=${encodeURIComponent(entry.name)}`}>
                  {entry.name}
                </a>
              {/each}
            </div>
          </dd>
        </div>
      {/if}
    </dl>

    {#if descriptionHtml}
      <div class="description">
        <h2>Sinopsis</h2>
        <div class="description-text">{@html descriptionHtml}</div>
      </div>
    {/if}
  </div>
</article>

<style>
  .reading-panel {
    gap: 0.3rem;
    padding: 0.35rem 0.55rem 0.55rem;
  }

  .reading-panel-head h3 {
    margin: 0;
  }
</style>

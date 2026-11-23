<script lang="ts">
  import type {
    BookDetail,
    ReadingProgress,
    ReadingStatus,
    ShelfSummary,
  } from '@alejandria/shared';
  import DOMPurify from 'dompurify';
  import { libraryApi } from '$lib/api/library';
  import { auth } from '$lib/stores/auth.svelte';
  import CoverImage from './CoverImage.svelte';

  let { book, variant = 'page' }: { book: BookDetail; variant?: 'page' | 'drawer' } = $props();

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

  const descriptionHtml = $derived(
    book.description ? sanitizeDescription(book.description) : '',
  );

  const STATUS_OPTIONS: Array<{ value: ReadingStatus; label: string }> = [
    { value: 'WANT_TO_READ', label: 'Por leer' },
    { value: 'READING', label: 'Leyendo' },
    { value: 'READ', label: 'Leído' },
    { value: 'UNREAD', label: 'Sin empezar' },
  ];

  let progress = $state<ReadingProgress | null>(null);
  let shelves = $state<ShelfSummary[]>([]);
  let selectedShelf = $state('');
  let shelfMessage = $state<string | null>(null);
  let statusError = $state<string | null>(null);
  let loadedBookId = '';

  $effect(() => {
    const id = book.id;
    if (id === loadedBookId) return;

    loadedBookId = id;
    progress = null;
    statusError = null;
    shelfMessage = null;
    selectedShelf = '';

    void (async () => {
      await auth.load();
      if (auth.user) {
        await Promise.all([loadProgress(id), loadShelves()]);
      }
    })();
  });

  async function loadProgress(id: string): Promise<void> {
    progress = await libraryApi.readingProgress(id).catch(() => null);
  }

  async function loadShelves(): Promise<void> {
    const value = await libraryApi.shelves().catch(() => []);
    shelves = value;
    if (!selectedShelf && value.length > 0) {
      selectedShelf = value[0].id;
    }
  }

  async function setStatus(status: ReadingStatus): Promise<void> {
    statusError = null;

    try {
      progress = await libraryApi.setReading(book.id, { status });
    } catch (cause) {
      statusError = cause instanceof Error ? cause.message : 'No se pudo actualizar el estado';
    }
  }

  async function clearStatus(): Promise<void> {
    statusError = null;

    try {
      await libraryApi.clearReading(book.id);
      progress = null;
    } catch (cause) {
      statusError = cause instanceof Error ? cause.message : 'No se pudo quitar el estado';
    }
  }

  async function addToShelf(): Promise<void> {
    if (!selectedShelf) return;
    shelfMessage = null;

    try {
      await libraryApi.addToShelf(selectedShelf, book.id);
      const shelf = shelves.find((item) => item.id === selectedShelf);
      shelfMessage = shelf ? `Añadido a «${shelf.name}»` : 'Añadido al estante';
      await loadShelves();
    } catch (cause) {
      shelfMessage = cause instanceof Error ? cause.message : 'No se pudo añadir al estante';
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
    <CoverImage src={book.coverUrl} alt={book.title} />
  </div>

  <div class="detail-body">
    {#if variant === 'page'}
      <a class="back" href="/">← Biblioteca</a>
    {/if}

    <h1>{book.title}</h1>
    {#if book.subtitle}
      <p class="lead">{book.subtitle}</p>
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

    <div class="actions">
      {#if auth.user}
        <a class="btn" href={`/books/${book.id}/read`} onclick={openReader}>Leer online</a>
        <button class="btn btn-ghost" onclick={download}>Descargar EPUB</button>
      {:else}
        <a class="btn" href={`/login?redirectTo=/books/${book.id}/read`}>
          Inicia sesión para leer o descargar
        </a>
        <span class="muted">Modo consulta: puedes explorar el catálogo sin cuenta.</span>
      {/if}

      {#if variant === 'drawer'}
        <a class="btn btn-ghost" href={`/books/${book.id}`} target="_blank" rel="noopener">
          Abrir ficha completa
        </a>
      {/if}
    </div>

    {#if auth.user}
      <div class="reading-panel">
        <div class="filters">
          <span class="muted">Mi lectura:</span>
          {#each STATUS_OPTIONS as option (option.value)}
            <button
              class="chip"
              class:active={progress?.status === option.value}
              onclick={() => setStatus(option.value)}
            >
              {option.label}
            </button>
          {/each}
          {#if progress}
            <button class="chip chip-clear" onclick={clearStatus}>Quitar</button>
          {/if}
        </div>

        {#if statusError}
          <p class="error">{statusError}</p>
        {/if}

        <div class="filters">
          {#if shelves.length > 0}
            <select class="select" bind:value={selectedShelf} aria-label="Estante">
              {#each shelves as shelf (shelf.id)}
                <option value={shelf.id}>{shelf.name}</option>
              {/each}
            </select>
            <button class="btn btn-ghost" onclick={addToShelf} disabled={!selectedShelf}>
              Añadir a estante
            </button>
          {:else}
            <span class="muted">
              Aún no tienes estantes. <a href="/mi-biblioteca">Crea uno</a>.
            </span>
          {/if}
          {#if shelfMessage}
            <span class="muted">{shelfMessage}</span>
          {/if}
        </div>
      </div>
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
          <dd>{book.language}</dd>
        </div>
      {/if}
      {#if book.pageCount}
        <div>
          <dt>Páginas</dt>
          <dd>{book.pageCount}</dd>
        </div>
      {/if}
      {#if book.isbn13}
        <div>
          <dt>ISBN</dt>
          <dd>{book.isbn13}</dd>
        </div>
      {/if}
    </dl>

    {#if book.tags.length > 0}
      <div class="filters">
        {#each book.tags as entry (entry.id)}
          <a class="chip" href={`/?tag=${entry.slug}`}>{entry.name}</a>
        {/each}
      </div>
    {/if}

    {#if book.categories.length > 0}
      <div class="filters">
        {#each book.categories as entry (entry.id)}
          <a class="chip" href={`/?category=${entry.slug}`}>{entry.name}</a>
        {/each}
      </div>
    {/if}

    {#if descriptionHtml}
      <div class="description">
        <h2>Sinopsis</h2>
        <div class="description-text">{@html descriptionHtml}</div>
      </div>
    {/if}
  </div>
</article>

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type {
    AuthorSummaryWithCount,
    BookSummary,
    CategorySummaryWithCount,
    DecadeOption,
    LanguageOption,
    Paginated,
  } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import BookGrid from '#lib/components/BookGrid.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import { themeIcon } from '#lib/themes.js';

  type Sort = 'recent' | 'title' | 'author' | 'rating';

  const LIMIT = 12;

  const params = $derived(page.url.searchParams);
  const search = $derived(params.get('search') ?? '');
  const category = $derived(params.get('category') ?? '');
  const tag = $derived(params.get('tag') ?? '');
  const author = $derived(params.get('author') ?? '');
  const language = $derived(params.get('language') ?? '');
  const decadeParam = $derived(params.get('decade') ?? '');
  const decade = $derived(
    decadeParam && Number.isFinite(Number(decadeParam)) ? Number(decadeParam) : undefined,
  );
  const sortParam = $derived(params.get('sort'));
  const sort = $derived<Sort>(
    sortParam === 'title' || sortParam === 'author' || sortParam === 'rating'
      ? sortParam
      : 'recent',
  );
  const currentPage = $derived(Math.max(1, Number(params.get('page') ?? '1') || 1));

  let searchInput = $state('');
  let books = $state<Paginated<BookSummary> | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);

  let categories = $state<CategorySummaryWithCount[]>([]);
  let languages = $state<LanguageOption[]>([]);
  let decades = $state<DecadeOption[]>([]);

  let authorQuery = $state('');
  let authorLabel = $state('');
  let authorResults = $state<AuthorSummaryWithCount[]>([]);
  let authorSearchTimer: ReturnType<typeof setTimeout> | undefined;
  let lastAuthor = '';
  let filtersOpen = $state(false);
  let filterPanel = $state<HTMLElement | null>(null);
  let filterCloseButton = $state<HTMLButtonElement | null>(null);
  let resultsElement = $state<HTMLElement | null>(null);

  let requestToken = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let lastUrlSearch = '';

  $effect(() => {
    if (!filtersOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = filterPanel;
    const results = resultsElement;
    document.body.style.overflow = 'hidden';
    results?.toggleAttribute('inert', true);

    const focusableSelector =
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        filtersOpen = false;
        return;
      }
      if (event.key !== 'Tab' || !panel) return;

      const focusables = [...panel.querySelectorAll<HTMLElement>(focusableSelector)].filter(
        (element) => element.tabIndex !== -1,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeydown);
    void tick().then(() => filterCloseButton?.focus());

    return () => {
      document.body.style.overflow = previousOverflow;
      results?.removeAttribute('inert');
      window.removeEventListener('keydown', handleKeydown);
      previousFocus?.focus();
    };
  });

  const hasFilters = $derived(
    Boolean(search || category || tag || author || language || decade != null),
  );
  const activeFilterCount = $derived(
    [search, category, tag, author, language, decade != null ? '1' : ''].filter(Boolean).length,
  );
  const themes = $derived(
    categories
      .filter((entry) => entry.bookCount > 0 && entry.slug !== 'otras-tematicas')
      .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name)),
  );
  const selectedCategory = $derived(
    categories.find((entry) => entry.slug === category)?.name ?? '',
  );

  onMount(() => {
    void catalogApi
      .categories()
      .then((value) => (categories = value))
      .catch(() => {});
    void catalogApi
      .languages()
      .then((value) => (languages = value))
      .catch(() => {});
    void catalogApi
      .decades()
      .then((value) => (decades = value))
      .catch(() => {});
  });

  $effect(() => {
    if (search !== lastUrlSearch) {
      lastUrlSearch = search;
      if (document.activeElement?.tagName !== 'INPUT') {
        searchInput = search;
      }
    }
  });

  $effect(() => {
    if (author && author !== lastAuthor) {
      lastAuthor = author;
      void loadAuthorLabel(author);
    } else if (!author) {
      lastAuthor = '';
      authorLabel = '';
    }
  });

  $effect(() => {
    const token = ++requestToken;
    loading = true;
    error = null;

    catalogApi
      .books({
        search,
        category,
        tag,
        author,
        language,
        decade,
        sort,
        page: currentPage,
        limit: LIMIT,
      })
      .then((value) => {
        if (token === requestToken) books = value;
      })
      .catch((cause) => {
        if (token === requestToken) {
          error = cause instanceof Error ? cause.message : 'No se pudo cargar el catálogo';
        }
      })
      .finally(() => {
        if (token === requestToken) loading = false;
      });
  });

  async function loadAuthorLabel(id: string): Promise<void> {
    try {
      const detail = await catalogApi.author(id, { limit: 1 });
      if (id === lastAuthor) authorLabel = detail.name;
    } catch {
      if (id === lastAuthor) authorLabel = 'Autor seleccionado';
    }
  }

  function scheduleSearch(): void {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      updateQuery({ search: searchInput.trim() || undefined }, true);
    }, 350);
  }

  function scheduleAuthorSearch(): void {
    if (authorSearchTimer) clearTimeout(authorSearchTimer);
    const query = authorQuery.trim();

    if (query.length < 2) {
      authorResults = [];
      return;
    }

    authorSearchTimer = setTimeout(() => {
      void catalogApi
        .authors({ search: query, limit: 8 })
        .then((value) => (authorResults = value.items))
        .catch(() => {
          authorResults = [];
        });
    }, 250);
  }

  function selectAuthor(entry: AuthorSummaryWithCount): void {
    authorQuery = '';
    authorResults = [];
    authorLabel = entry.name;
    filtersOpen = false;
    updateQuery({ author: entry.id }, true);
  }

  function updateQuery(patch: Record<string, string | undefined>, resetPage = false): void {
    const next = new URLSearchParams(page.url.search);

    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }

    if (resetPage) next.delete('page');

    const queryString = next.toString();
    void goto(queryString ? `/explorar?${queryString}` : '/explorar', {
      replace: true,
      reset: false,
    });
  }

  function selectCategory(slug: string): void {
    filtersOpen = false;
    updateQuery({ category: category === slug ? undefined : slug }, true);
  }

  function changeSort(value: string): void {
    updateQuery({ sort: value === 'recent' ? undefined : value }, true);
  }

  function changeLanguage(value: string): void {
    filtersOpen = false;
    updateQuery({ language: value || undefined }, true);
  }

  function changeDecade(value: string): void {
    filtersOpen = false;
    updateQuery({ decade: value || undefined }, true);
  }

  function clearAuthor(): void {
    updateQuery({ author: undefined }, true);
  }

  function clearFilters(): void {
    searchInput = '';
    authorQuery = '';
    authorResults = [];
    authorLabel = '';
    filtersOpen = false;
    updateQuery(
      {
        search: undefined,
        category: undefined,
        tag: undefined,
        author: undefined,
        language: undefined,
        decade: undefined,
      },
      true,
    );
  }

  let languageNames: Intl.DisplayNames | undefined;
  function languageLabel(code: string): string {
    try {
      languageNames ??= new Intl.DisplayNames(['es'], { type: 'language' });
      const name = languageNames.of(code) ?? code;
      return name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
      return code;
    }
  }

  function decadeLabel(value: number): string {
    return `${value}s`;
  }
</script>

<svelte:head>
  <title>Explorar · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Explorar</h1>
    <p class="muted">
      {#if selectedCategory}{selectedCategory} ·
      {/if}
      {books ? `${books.total} libros` : 'Cargando…'}
    </p>
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/authors">Autores</a>
    <a class="btn btn-ghost" href="/series">Series</a>
  </div>
</section>

<div class="explore-layout">
  {#if filtersOpen}
    <button
      class="filter-backdrop"
      type="button"
      aria-label="Cerrar filtros"
      onclick={() => (filtersOpen = false)}
    ></button>
  {/if}

  <aside
    id="filter-panel"
    bind:this={filterPanel}
    class="filter-panel"
    class:open={filtersOpen}
    role={filtersOpen ? 'dialog' : undefined}
    aria-modal={filtersOpen ? 'true' : undefined}
    aria-label="Filtros avanzados"
  >
    <div class="filter-panel-head">
      <h2>Filtros avanzados</h2>
      <button
        class="icon-button filters-close"
        bind:this={filterCloseButton}
        type="button"
        aria-label="Cerrar filtros"
        onclick={() => (filtersOpen = false)}
      >
        <Icon name="close" size={18} />
      </button>
    </div>

    <section class="filter-section">
      <h3>Categorías</h3>
      <div class="theme-filter-list">
        {#each themes as entry (entry.id)}
          <button
            class="theme-filter"
            class:active={category === entry.slug}
            type="button"
            onclick={() => selectCategory(entry.slug)}
          >
            <span class="theme-filter-icon"><Icon name={themeIcon(entry)} size={17} /></span>
            <span class="theme-filter-name">{entry.name}</span>
            <span class="theme-filter-count">{entry.bookCount}</span>
          </button>
        {/each}
        {#if themes.length === 0}
          <p class="muted">Sin categorías clasificadas.</p>
        {/if}
      </div>
    </section>

    <section class="filter-section">
      <h3>Autor</h3>
      {#if author}
        <div class="author-selected">
          <span>{authorLabel || 'Autor seleccionado'}</span>
          <button class="icon-button" type="button" aria-label="Quitar autor" onclick={clearAuthor}>
            <Icon name="close" size={15} />
          </button>
        </div>
      {:else}
        <div class="author-search">
          <div class="author-search-input">
            <Icon name="search" size={15} />
            <input
              bind:value={authorQuery}
              placeholder="Buscar autor…"
              aria-label="Filtrar por autor"
              oninput={scheduleAuthorSearch}
            />
          </div>
          {#if authorResults.length > 0}
            <ul class="author-suggestions">
              {#each authorResults as entry (entry.id)}
                <li>
                  <button type="button" onclick={() => selectAuthor(entry)}>
                    <span>{entry.name}</span>
                    <span class="muted">{entry.bookCount}</span>
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
    </section>

    <section class="filter-section">
      <h3>Década</h3>
      <select
        class="select"
        aria-label="Filtrar por década"
        value={decadeParam}
        onchange={(event) => changeDecade(event.currentTarget.value)}
      >
        <option value="">Todas las décadas</option>
        {#each decades as entry (entry.decade)}
          <option value={String(entry.decade)}>
            {decadeLabel(entry.decade)} · {entry.bookCount}
          </option>
        {/each}
      </select>
    </section>

    <section class="filter-section">
      <h3>Idioma</h3>
      <select
        class="select"
        aria-label="Filtrar por idioma"
        value={language}
        onchange={(event) => changeLanguage(event.currentTarget.value)}
      >
        <option value="">Todos los idiomas</option>
        {#each languages as entry (entry.code)}
          <option value={entry.code}>{languageLabel(entry.code)} · {entry.bookCount}</option>
        {/each}
      </select>
    </section>

    <div class="filter-panel-actions">
      {#if hasFilters}
        <button class="btn btn-ghost filter-clear" type="button" onclick={clearFilters}>
          Limpiar filtros
        </button>
      {/if}
      <button class="btn filters-apply" type="button" onclick={() => (filtersOpen = false)}>
        Aplicar filtros
      </button>
    </div>
  </aside>

  <div class="explore-results" bind:this={resultsElement}>
    <div class="explore-toolbar">
      <div class="search-field">
        <Icon name="search" size={18} />
        <input
          type="search"
          placeholder="Buscar por título, autor o categoría…"
          aria-label="Buscar libros"
          bind:value={searchInput}
          oninput={scheduleSearch}
        />
      </div>

      <select
        class="select"
        aria-label="Ordenar"
        value={sort}
        onchange={(event) => changeSort(event.currentTarget.value)}
      >
        <option value="recent">Recientes</option>
        <option value="title">Título</option>
        <option value="author">Autor</option>
        <option value="rating">Puntuación</option>
      </select>

      <button
        class="btn btn-ghost filters-toggle"
        type="button"
        aria-expanded={filtersOpen}
        aria-controls="filter-panel"
        onclick={() => (filtersOpen = !filtersOpen)}
      >
        <Icon name="sliders" size={16} />
        Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
      </button>
    </div>

    {#if error}
      <p class="error" role="alert">{error}</p>
    {:else if loading && !books}
      <p class="muted">Cargando libros…</p>
    {:else if books}
      <BookGrid books={books.items} />
      <Pagination
        page={books.page}
        total={books.total}
        limit={books.limit}
        onchange={(value) => updateQuery({ page: value > 1 ? String(value) : undefined })}
      />
    {/if}
  </div>
</div>

<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type {
    BookSummary,
    CategorySummaryWithCount,
    LanguageOption,
    Paginated,
    TagSummaryWithCount,
  } from '@alejandria/shared';
  import { catalogApi } from '$lib/api/catalog';
  import BookGrid from '$lib/components/BookGrid.svelte';
  import Pagination from '$lib/components/Pagination.svelte';

  type Sort = 'recent' | 'title' | 'series';

  const LIMIT = 36;

  const params = $derived(page.url.searchParams);
  const search = $derived(params.get('search') ?? '');
  const tag = $derived(params.get('tag') ?? '');
  const category = $derived(params.get('category') ?? '');
  const language = $derived(params.get('language') ?? '');
  const sort = $derived((params.get('sort') as Sort | null) ?? 'recent');
  const currentPage = $derived(Math.max(1, Number(params.get('page') ?? '1') || 1));

  let searchInput = $state('');
  let books = $state<Paginated<BookSummary> | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let categories = $state<CategorySummaryWithCount[]>([]);
  let tags = $state<TagSummaryWithCount[]>([]);
  let languages = $state<LanguageOption[]>([]);
  let requestToken = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let lastUrlSearch = '';

  onMount(() => {
    void catalogApi
      .categories()
      .then((value) => (categories = value))
      .catch(() => {});
    void catalogApi
      .tags()
      .then((value) => (tags = value))
      .catch(() => {});
    void catalogApi
      .languages()
      .then((value) => (languages = value))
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

  function scheduleSearch(): void {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      updateQuery({ search: searchInput.trim() || undefined }, true);
    }, 350);
  }

  $effect(() => {
    const token = ++requestToken;
    loading = true;
    error = null;

    catalogApi
      .books({ search, tag, category, language, sort, page: currentPage, limit: LIMIT })
      .then((value) => {
        if (token === requestToken) books = value;
      })
      .catch((cause) => {
        if (token === requestToken) {
          error = cause instanceof Error ? cause.message : 'No se pudo cargar la biblioteca';
        }
      })
      .finally(() => {
        if (token === requestToken) loading = false;
      });
  });

  function updateQuery(patch: Record<string, string | undefined>, resetPage = false): void {
    const next = new URLSearchParams(page.url.searchParams);

    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, value);
    }

    if (resetPage) next.delete('page');

    const queryString = next.toString();
    void goto(queryString ? `/?${queryString}` : '/', {
      replaceState: true,
      keepFocus: true,
      noScroll: true,
    });
  }

  function changeSort(value: string): void {
    updateQuery({ sort: value === 'recent' ? undefined : value }, true);
  }

  function toggleTag(slug: string): void {
    updateQuery({ tag: tag === slug ? undefined : slug }, true);
  }

  function changeCategory(value: string): void {
    updateQuery({ category: value || undefined }, true);
  }

  function changeLanguage(value: string): void {
    updateQuery({ language: value || undefined }, true);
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

  function clearFilters(): void {
    searchInput = '';
    updateQuery(
      { search: undefined, tag: undefined, category: undefined, language: undefined },
      true,
    );
  }
</script>

<svelte:head>
  <title>Biblioteca · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Biblioteca</h1>
    <p class="muted">{books ? `${books.total} libros` : 'Cargando…'}</p>
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/authors">Autores</a>
    <a class="btn btn-ghost" href="/series">Series</a>
  </div>
</section>

<div class="toolbar">
  <input
    class="search-input"
    type="search"
    placeholder="Buscar por título, autor, serie o etiqueta…"
    aria-label="Buscar libros"
    bind:value={searchInput}
    oninput={scheduleSearch}
  />
  <select
    class="select"
    aria-label="Ordenar"
    value={sort}
    onchange={(event) => changeSort(event.currentTarget.value)}
  >
    <option value="recent">Recientes</option>
    <option value="title">Título</option>
    <option value="series">Serie</option>
  </select>
</div>

{#if tags.length > 0 || languages.length > 0 || search || tag || category || language}
  <div class="filters">
    {#each tags as entry (entry.id)}
      <button class="chip" class:active={tag === entry.slug} onclick={() => toggleTag(entry.slug)}>
        {entry.name} · {entry.bookCount}
      </button>
    {/each}

    {#if categories.length > 0}
      <select
        class="select"
        aria-label="Categoría"
        value={category}
        onchange={(event) => changeCategory(event.currentTarget.value)}
      >
        <option value="">Todas las categorías</option>
        {#each categories as entry (entry.id)}
          <option value={entry.slug}>{entry.name}</option>
        {/each}
      </select>
    {/if}

    {#if languages.length > 0}
      <select
        class="select"
        aria-label="Idioma"
        value={language}
        onchange={(event) => changeLanguage(event.currentTarget.value)}
      >
        <option value="">Todos los idiomas</option>
        {#each languages as entry (entry.code)}
          <option value={entry.code}>{languageLabel(entry.code)} · {entry.bookCount}</option>
        {/each}
      </select>
    {/if}

    {#if search || tag || category || language}
      <button class="chip chip-clear" onclick={clearFilters}>Limpiar filtros</button>
    {/if}
  </div>
{/if}

{#if error}
  <p class="error">{error}</p>
{:else if loading && !books}
  <p class="muted">Cargando libros…</p>
{:else if books}
  <BookGrid books={books.items} />
  <Pagination
    page={books.page}
    total={books.total}
    limit={books.limit}
    onchange={(value) => updateQuery({ page: String(value) })}
  />
{/if}

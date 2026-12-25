<script lang="ts">
  import { onMount } from 'svelte';
  import type { AuthorSummaryWithCount, Paginated } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import Pagination from '#lib/components/Pagination.svelte';

  const LIMIT = 40;

  let authors = $state<Paginated<AuthorSummaryWithCount> | null>(null);
  let search = $state('');
  let currentPage = $state(1);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      authors = await catalogApi.authors({
        search: search.trim() || undefined,
        page: currentPage,
        limit: LIMIT,
      });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron cargar los autores';
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });

  function scheduleSearch(): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      currentPage = 1;
      void load();
    }, 300);
  }

  function changePage(value: number): void {
    currentPage = value;
    void load();
  }
</script>

<svelte:head>
  <title>Autores · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Autores</h1>
    <p class="muted">{authors ? `${authors.total} autores` : 'Cargando…'}</p>
  </div>
  <a class="btn btn-ghost" href="/explorar">Explorar</a>
</section>

<div class="toolbar">
  <input
    class="search-input"
    type="search"
    placeholder="Buscar autor…"
    aria-label="Buscar autor"
    bind:value={search}
    oninput={scheduleSearch}
  />
</div>

{#if error}
  <p class="error" role="alert">{error}</p>
{:else if loading && !authors}
  <p class="muted">Cargando autores…</p>
{:else if authors}
  <ul class="entity-list">
    {#each authors.items as author (author.id)}
      <li class="author-list-item">
        <div class="author-list-main">
          <a href={`/authors/${author.id}`}>{author.name}</a>
          {#if author.bioSnippet}
            <span class="author-bio-snippet">{author.bioSnippet}</span>
          {/if}
        </div>
        <div class="author-list-side">
          <span class="muted">
            {author.bookCount}
            {author.bookCount === 1 ? 'libro' : 'libros'}
          </span>
          {#if author.externalUrl}
            <a
              class="author-external-link"
              href={author.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Más información
            </a>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
  <Pagination
    page={authors.page}
    total={authors.total}
    limit={authors.limit}
    onchange={changePage}
  />
{/if}

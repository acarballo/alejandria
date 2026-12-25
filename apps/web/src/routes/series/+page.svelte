<script lang="ts">
  import { onMount } from 'svelte';
  import type { Paginated, SeriesSummaryWithCount } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import Pagination from '#lib/components/Pagination.svelte';

  const LIMIT = 40;

  let series = $state<Paginated<SeriesSummaryWithCount> | null>(null);
  let search = $state('');
  let currentPage = $state(1);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      series = await catalogApi.series({
        search: search.trim() || undefined,
        page: currentPage,
        limit: LIMIT,
      });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron cargar las series';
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
  <title>Series · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Series</h1>
    <p class="muted">{series ? `${series.total} series` : 'Cargando…'}</p>
  </div>
  <a class="btn btn-ghost" href="/explorar">Explorar</a>
</section>

<div class="toolbar">
  <input
    class="search-input"
    type="search"
    placeholder="Buscar serie…"
    aria-label="Buscar serie"
    bind:value={search}
    oninput={scheduleSearch}
  />
</div>

{#if error}
  <p class="error" role="alert">{error}</p>
{:else if loading && !series}
  <p class="muted">Cargando series…</p>
{:else if series}
  <ul class="entity-list">
    {#each series.items as entry (entry.id)}
      <li>
        <a href={`/series/${entry.id}`}>{entry.name}</a>
        <span class="muted">
          {entry.bookCount}
          {entry.bookCount === 1 ? 'libro' : 'libros'}
        </span>
      </li>
    {/each}
  </ul>
  <Pagination page={series.page} total={series.total} limit={series.limit} onchange={changePage} />
{/if}

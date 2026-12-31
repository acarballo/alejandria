<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { SeriesDetail } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import { curationApi } from '#lib/api/curation.js';
  import BookGrid from '#lib/components/BookGrid.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';
  import { auth } from '#lib/stores/auth.svelte.js';

  const LIMIT = 36;

  let data = $state<SeriesDetail | null>(null);
  let currentPage = $state(1);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let deleting = $state(false);
  let deleteError = $state<string | null>(null);
  let deletionWarnings = $state<string[]>([]);
  let deletedSeriesName = $state('');
  let requestToken = 0;
  let lastId: string | undefined;

  onMount(() => {
    void auth.load();
  });

  $effect(() => {
    const id = page.params.id;
    if (id && id !== lastId) {
      lastId = id;
      currentPage = 1;
    }
  });

  $effect(() => {
    const id = page.params.id;
    const pageNumber = currentPage;
    if (!id) return;

    const token = ++requestToken;
    loading = true;
    error = null;

    catalogApi
      .seriesDetail(id, { page: pageNumber, limit: LIMIT })
      .then((value) => {
        if (token === requestToken) data = value;
      })
      .catch((cause) => {
        if (token === requestToken) {
          error = cause instanceof Error ? cause.message : 'No se pudo cargar la serie';
        }
      })
      .finally(() => {
        if (token === requestToken) loading = false;
      });
  });

  async function deleteSeries(): Promise<void> {
    if (!data || deleting) return;
    const target = data;
    if (
      !(await askConfirm({
        title: 'Eliminar serie',
        message: `¿Eliminar la serie «${target.name}»?`,
        details: [
          `Se quitará la serie y el número de serie de ${target.bookCount} ${target.bookCount === 1 ? 'libro' : 'libros'}.`,
          'Se regenerará metadata.opf de los libros afectados.',
          'Los libros no se eliminan y el EPUB no se modifica.',
          'Esta acción no se puede deshacer.',
        ],
        acknowledgement: 'Entiendo que se quitará la serie de todos sus libros.',
        confirmLabel: 'Eliminar serie',
        danger: true,
      }))
    ) {
      return;
    }

    deleting = true;
    deleteError = null;
    try {
      const result = await curationApi.deleteSeries(target.id);
      if (result.warnings.length > 0) {
        deletedSeriesName = result.seriesName;
        deletionWarnings = result.warnings;
        data = null;
      } else {
        await goto('/series');
      }
    } catch (cause) {
      deleteError = cause instanceof Error ? cause.message : 'No se pudo eliminar la serie';
    } finally {
      deleting = false;
    }
  }
</script>

<svelte:head>
  <title>{data ? `${data.name} · Alejandría` : 'Serie · Alejandría'}</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>{data?.name ?? (deletedSeriesName || 'Serie')}</h1>
    {#if data}
      <p class="muted">{data.bookCount} {data.bookCount === 1 ? 'libro' : 'libros'}</p>
    {:else if deletedSeriesName}
      <p class="muted">Serie eliminada.</p>
    {/if}
  </div>
  <div class="head-links">
    {#if auth.isAdmin && data}
      <button
        class="btn btn-danger"
        type="button"
        onclick={() => void deleteSeries()}
        disabled={deleting}
      >
        {deleting ? 'Eliminando…' : 'Eliminar serie'}
      </button>
    {/if}
    <a class="btn btn-ghost" href="/series">Todas las series</a>
  </div>
</section>

{#if deleteError}
  <p class="error" role="alert">{deleteError}</p>
{/if}

{#if deletionWarnings.length > 0}
  <section class="section">
    <h2>Serie eliminada con avisos</h2>
    <p class="muted">La serie se eliminó, pero hubo problemas al regenerar algunos sidecars.</p>
    <ul class="move-list">
      {#each deletionWarnings as warning (warning)}
        <li>{warning}</li>
      {/each}
    </ul>
    <div class="actions">
      <a class="btn" href="/series">Volver a series</a>
    </div>
  </section>
{:else if error}
  <p class="error" role="alert">{error}</p>
{:else if loading && !data}
  <p class="muted">Cargando…</p>
{:else if data}
  <BookGrid books={data.books.items} />
  <Pagination
    page={data.books.page}
    total={data.books.total}
    limit={data.books.limit}
    onchange={(value) => (currentPage = value)}
  />
{/if}

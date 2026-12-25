<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import type { Paginated, ReadingBook, ReadingStatus, ShelfSummary } from '@alejandria/shared';
  import { libraryApi } from '#lib/api/library.js';
  import BookGrid from '#lib/components/BookGrid.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import { auth } from '#lib/stores/auth.svelte.js';

  const LIMIT = 36;
  type LibraryTab = 'FAVORITES' | ReadingStatus;

  const STATUS_TABS: Array<{ value: LibraryTab; label: string }> = [
    { value: 'FAVORITES', label: 'Favoritos' },
    { value: 'READING', label: 'Leyendo' },
    { value: 'READ', label: 'Leídos' },
    { value: 'UNREAD', label: 'Sin empezar' },
  ];

  let status = $state<LibraryTab>('FAVORITES');
  let list = $state<Paginated<ReadingBook> | null>(null);
  let currentPage = $state(1);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let shelves = $state<ShelfSummary[]>([]);
  let newShelfName = $state('');
  let shelfError = $state<string | null>(null);
  let creating = $state(false);
  let requestToken = 0;

  const currentLabel = $derived(
    STATUS_TABS.find((tab) => tab.value === status)?.label ?? 'Lectura',
  );

  onMount(() => {
    void (async () => {
      await auth.load();
      if (!auth.user) {
        await goto('/login?redirectTo=/mi-biblioteca');
        return;
      }
      await Promise.all([loadList(), loadShelves()]);
    })();
  });

  async function loadList(): Promise<void> {
    const token = ++requestToken;
    loading = true;
    error = null;

    try {
      const value = await libraryApi.readingList(
        status === 'FAVORITES'
          ? { favorite: true, page: currentPage, limit: LIMIT }
          : { status, page: currentPage, limit: LIMIT },
      );
      if (token === requestToken) list = value;
    } catch (cause) {
      if (token === requestToken) {
        error = cause instanceof Error ? cause.message : 'No se pudo cargar la lista';
      }
    } finally {
      if (token === requestToken) loading = false;
    }
  }

  async function loadShelves(): Promise<void> {
    shelves = await libraryApi.shelves().catch(() => []);
  }

  function selectStatus(value: LibraryTab): void {
    if (status === value) return;
    status = value;
    currentPage = 1;
    void loadList();
  }

  function changePage(value: number): void {
    currentPage = value;
    void loadList();
  }

  async function createShelf(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const name = newShelfName.trim();
    if (!name) return;

    creating = true;
    shelfError = null;

    try {
      await libraryApi.createShelf({ name });
      newShelfName = '';
      await loadShelves();
    } catch (cause) {
      shelfError = cause instanceof Error ? cause.message : 'No se pudo crear el estante';
    } finally {
      creating = false;
    }
  }
</script>

<svelte:head>
  <title>Mi biblioteca · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Mi biblioteca</h1>
    <p class="muted">Tus favoritos, lecturas y estantes personalizados.</p>
  </div>
  <a class="btn btn-ghost" href="/explorar">Catálogo</a>
</section>

<section class="section">
  <div class="filters">
    {#each STATUS_TABS as tab (tab.value)}
      <button
        class="chip"
        class:active={status === tab.value}
        onclick={() => selectStatus(tab.value)}
      >
        {tab.label}
      </button>
    {/each}
  </div>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if loading && !list}
    <p class="muted">Cargando…</p>
  {:else if list}
    {#if list.items.length === 0}
      <p class="empty">No hay libros en «{currentLabel}».</p>
    {:else}
      <BookGrid books={list.items} />
    {/if}
    <Pagination page={list.page} total={list.total} limit={list.limit} onchange={changePage} />
  {/if}
</section>

<section class="section">
  <h2>Mis estantes</h2>

  <form class="form inline" onsubmit={createShelf}>
    <label>
      Nuevo estante
      <input
        bind:value={newShelfName}
        placeholder="Favoritos, Ciencia ficción…"
        maxlength="80"
        required
      />
    </label>
    <button class="btn" type="submit" disabled={creating}>
      {creating ? 'Creando…' : 'Crear estante'}
    </button>
  </form>

  {#if shelfError}
    <p class="error" role="alert">{shelfError}</p>
  {/if}

  {#if shelves.length === 0}
    <p class="muted">Todavía no tienes estantes personalizados.</p>
  {:else}
    <ul class="entity-list">
      {#each shelves as shelf (shelf.id)}
        <li>
          <a href={`/mi-biblioteca/estantes/${shelf.id}`}>{shelf.name}</a>
          <span class="muted">
            {shelf.bookCount}
            {shelf.bookCount === 1 ? 'libro' : 'libros'}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

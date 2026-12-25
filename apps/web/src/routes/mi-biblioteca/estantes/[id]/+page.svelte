<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { ShelfDetail } from '@alejandria/shared';
  import { libraryApi } from '#lib/api/library.js';
  import BookCard from '#lib/components/BookCard.svelte';
  import BookDetailModal from '#lib/components/BookDetailModal.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';

  const LIMIT = 36;

  let shelf = $state<ShelfDetail | null>(null);
  let selectedBookId = $state<string | null>(null);
  let currentPage = $state(1);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let removing = $state<string | null>(null);
  let requestToken = 0;
  let lastId: string | undefined;

  onMount(() => {
    void (async () => {
      await auth.load();
      if (!auth.user) {
        await goto(`/login?redirectTo=/mi-biblioteca/estantes/${page.params.id}`);
      }
    })();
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
    if (!id || !auth.user) return;

    const token = ++requestToken;
    loading = true;
    error = null;

    libraryApi
      .shelf(id, { page: pageNumber, limit: LIMIT })
      .then((value) => {
        if (token === requestToken) shelf = value;
      })
      .catch((cause) => {
        if (token === requestToken) {
          error = cause instanceof Error ? cause.message : 'No se pudo cargar el estante';
        }
      })
      .finally(() => {
        if (token === requestToken) loading = false;
      });
  });

  async function removeBook(bookId: string): Promise<void> {
    const id = page.params.id;
    if (!id) return;

    removing = bookId;
    error = null;

    try {
      await libraryApi.removeFromShelf(id, bookId);

      if (shelf && shelf.books.items.length === 1 && currentPage > 1) {
        currentPage -= 1;
      } else {
        shelf = await libraryApi.shelf(id, { page: currentPage, limit: LIMIT });
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo quitar el libro';
    } finally {
      removing = null;
    }
  }

  async function deleteShelf(): Promise<void> {
    const id = page.params.id;
    if (!id) return;

    if (
      !(await askConfirm({
        title: 'Eliminar estante',
        message: '¿Eliminar este estante? Los libros no se borran.',
        confirmLabel: 'Eliminar',
        danger: true,
      }))
    ) {
      return;
    }

    try {
      await libraryApi.deleteShelf(id);
      await goto('/mi-biblioteca');
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo eliminar el estante';
    }
  }
</script>

<svelte:head>
  <title>{shelf ? `${shelf.name} · Mi biblioteca` : 'Estante · Alejandría'}</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>{shelf?.name ?? 'Estante'}</h1>
    {#if shelf}
      <p class="muted">
        {shelf.bookCount}
        {shelf.bookCount === 1 ? 'libro' : 'libros'}
      </p>
    {/if}
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/mi-biblioteca">Mi biblioteca</a>
    <button class="btn btn-danger" onclick={deleteShelf}>Eliminar estante</button>
  </div>
</section>

{#if shelf?.description}
  <p class="description">{shelf.description}</p>
{/if}

{#if error}
  <p class="error" role="alert">{error}</p>
{:else if loading && !shelf}
  <p class="muted">Cargando…</p>
{:else if shelf}
  {#if shelf.books.items.length === 0}
    <p class="empty">Este estante está vacío. Añade libros desde su ficha.</p>
  {:else}
    <div class="book-grid">
      {#each shelf.books.items as book (book.id)}
        <div class="shelf-item">
          <BookCard {book} onselect={(id) => (selectedBookId = id)} />
          <button
            class="chip chip-clear"
            onclick={() => removeBook(book.id)}
            disabled={removing === book.id}
          >
            {removing === book.id ? 'Quitando…' : 'Quitar'}
          </button>
        </div>
      {/each}
    </div>
  {/if}
  <Pagination
    page={shelf.books.page}
    total={shelf.books.total}
    limit={shelf.books.limit}
    onchange={(value) => (currentPage = value)}
  />
{/if}

<BookDetailModal bookId={selectedBookId} onclose={() => (selectedBookId = null)} />

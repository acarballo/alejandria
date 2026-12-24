<script lang="ts">
  import { page } from '$app/state';
  import type { BookDetail } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import BookDetailContent from '#lib/components/BookDetailContent.svelte';
  import BookEditModal from '#lib/components/BookEditModal.svelte';

  let book = $state<BookDetail | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let requestToken = 0;
  let editOpen = $state(false);
  let refreshToken = $state(0);

  $effect(() => {
    const id = page.params.id;
    void refreshToken;
    if (!id) return;

    const token = ++requestToken;
    loading = true;
    error = null;

    catalogApi
      .book(id)
      .then((value) => {
        if (token === requestToken) book = value;
      })
      .catch((cause) => {
        if (token === requestToken) {
          error = cause instanceof Error ? cause.message : 'No se pudo cargar el libro';
        }
      })
      .finally(() => {
        if (token === requestToken) loading = false;
      });
  });
</script>

<svelte:head>
  <title>{book ? `${book.title} · Alejandría` : 'Libro · Alejandría'}</title>
</svelte:head>

{#if loading && !book}
  <p class="muted">Cargando…</p>
{:else if error}
  <p class="error">{error}</p>
{:else if book}
  <BookDetailContent {book} variant="page" onedit={() => (editOpen = true)} />
{/if}

<BookEditModal
  bookId={editOpen && book ? book.id : null}
  onclose={() => (editOpen = false)}
  onsaved={() => {
    editOpen = false;
    refreshToken += 1;
  }}
/>

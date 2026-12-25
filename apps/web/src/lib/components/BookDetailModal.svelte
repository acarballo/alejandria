<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { BookDetail } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import BookDetailContent from './BookDetailContent.svelte';

  let {
    bookId,
    onclose,
  }: {
    bookId: string | null;
    onclose: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let book = $state<BookDetail | null>(null);
  let loading = $state(false);
  let error = $state<string | null>(null);
  let requestToken = 0;
  let lastFocused: HTMLElement | null = null;
  let previousOverflow = '';

  $effect(() => {
    const id = bookId;

    if (!id) {
      if (dialog?.open) {
        dialog.close();
      }
      return;
    }

    if (!dialog?.open) {
      openDialog();
    }

    void load(id);
  });

  onDestroy(() => {
    document.body.style.overflow = previousOverflow;
  });

  async function load(id: string): Promise<void> {
    const token = ++requestToken;
    loading = true;
    error = null;
    book = null;

    try {
      const value = await catalogApi.book(id);
      if (token === requestToken) book = value;
    } catch (cause) {
      if (token === requestToken) {
        error = cause instanceof Error ? cause.message : 'No se pudo cargar el libro';
      }
    } finally {
      if (token === requestToken) loading = false;
    }
  }

  function openDialog(): void {
    if (!dialog || dialog.open) return;

    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
  }

  function closeDialog(): void {
    if (dialog?.open) {
      dialog.close();
    }
  }

  function handleDialogClose(): void {
    document.body.style.overflow = previousOverflow;
    lastFocused?.focus?.();
    onclose();
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === dialog) {
      closeDialog();
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="book-drawer"
  aria-label={book?.title ?? 'Ficha del libro'}
  onclose={handleDialogClose}
  onclick={handleBackdrop}
>
  <div class="drawer-bar">
    <strong>Ficha del libro</strong>
    <button class="btn btn-ghost" type="button" onclick={closeDialog}>Cerrar</button>
  </div>

  <div class="drawer-body">
    {#if loading && !book}
      <p class="muted">Cargando…</p>
    {:else if error}
      <p class="error" role="alert">{error}</p>
    {:else if book}
      <BookDetailContent {book} variant="drawer" />
    {/if}
  </div>
</dialog>

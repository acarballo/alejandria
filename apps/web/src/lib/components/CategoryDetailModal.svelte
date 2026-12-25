<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { AdminCategoryDetail, BookSummary, ThemeCategoryAdmin } from '@alejandria/shared';
  import Icon from './Icon.svelte';

  let {
    category,
    detail,
    loading,
    error,
    initialTab,
    onclose,
  }: {
    category: ThemeCategoryAdmin | null;
    detail: AdminCategoryDetail | null;
    loading: boolean;
    error: string | null;
    initialTab: 'books' | 'tags';
    onclose: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let previousOverflow = '';
  let lastCategoryId = '';
  let tab = $state<'books' | 'tags'>('books');

  $effect(() => {
    if (category) {
      if (category.id !== lastCategoryId) {
        lastCategoryId = category.id;
        tab = initialTab;
      }
      open();
    } else {
      lastCategoryId = '';
      if (dialog?.open) {
        dialog.close();
      }
    }
  });

  onDestroy(() => {
    restoreBody();
  });

  function open(): void {
    if (!dialog || dialog.open) return;

    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
  }

  function close(): void {
    dialog?.close();
  }

  function handleClose(): void {
    restoreBody();
    onclose();
  }

  function restoreBody(): void {
    document.body.style.overflow = previousOverflow;
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === dialog) {
      close();
    }
  }

  function authorsLabel(book: BookSummary): string {
    const authors = book.authors
      .filter((entry) => entry.role === 'AUTHOR')
      .map((entry) => entry.author.name);
    const fallback = book.authors.map((entry) => entry.author.name);
    return (authors.length > 0 ? authors : fallback).join(', ');
  }
</script>

<dialog class="tag-books-dialog" bind:this={dialog} onclose={handleClose} onclick={handleBackdrop}>
  <div class="tag-dialog-bar">
    <div>
      <h2>Categoría «{category?.name ?? ''}»</h2>
      <span class="muted">
        {category?.code ?? 'Sin código'} · {category?.bookCount ?? 0} libros ·
        {category?.tagCount ?? 0} etiquetas
      </span>
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={close}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body">
    <div class="filters">
      <button
        class="chip"
        class:active={tab === 'books'}
        type="button"
        onclick={() => (tab = 'books')}
      >
        Libros ({detail?.category.bookCount ?? category?.bookCount ?? 0})
      </button>
      <button
        class="chip"
        class:active={tab === 'tags'}
        type="button"
        onclick={() => (tab = 'tags')}
      >
        Etiquetas ({detail?.category.tagCount ?? category?.tagCount ?? 0})
      </button>
    </div>

    {#if loading}
      <p class="muted">Cargando categoría…</p>
    {:else if error}
      <p class="error" role="alert">{error}</p>
    {:else if detail && tab === 'books'}
      {#if detail.books.length === 0}
        <p class="muted">No hay libros en esta categoría.</p>
      {:else}
        <ul class="entity-list tag-book-list">
          {#each detail.books as book (book.id)}
            <li>
              <a href={`/books/${book.id}`} target="_blank" rel="noopener">{book.title}</a>
              <span class="muted">{authorsLabel(book)}</span>
            </li>
          {/each}
        </ul>
      {/if}
    {:else if detail && tab === 'tags'}
      {#if detail.tags.length === 0}
        <p class="muted">No hay etiquetas asignadas a esta categoría.</p>
      {:else}
        <ul class="entity-list tag-book-list">
          {#each detail.tags as tag (tag.id)}
            <li>
              <span>
                <strong>{tag.name}</strong>
                <span class="muted block">{tag.slug}</span>
              </span>
              <span class="muted">
                {tag.bookCount}
                {tag.bookCount === 1 ? 'libro' : 'libros'}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>
</dialog>

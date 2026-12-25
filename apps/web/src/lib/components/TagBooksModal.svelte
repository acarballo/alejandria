<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { AdminTagDetail, BookSummary, TagSummaryWithCount } from '@alejandria/shared';
  import Icon from './Icon.svelte';

  let {
    tag,
    detail,
    loading,
    error,
    onclose,
  }: {
    tag: TagSummaryWithCount | null;
    detail: AdminTagDetail | null;
    loading: boolean;
    error: string | null;
    onclose: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let previousOverflow = '';

  $effect(() => {
    if (tag) {
      open();
    } else if (dialog?.open) {
      dialog.close();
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
      <h2>Libros con «{tag?.name ?? ''}»</h2>
      <span class="muted">
        {tag?.bookCount ?? 0}
        {tag?.bookCount === 1 ? 'libro' : 'libros'}
      </span>
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={close}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body">
    {#if loading}
      <p class="muted">Cargando libros…</p>
    {:else if error}
      <p class="error" role="alert">{error}</p>
    {:else if detail && detail.books.length === 0}
      <p class="muted">No hay libros asociados a esta etiqueta.</p>
    {:else if detail}
      <ul class="entity-list tag-book-list">
        {#each detail.books as book (book.id)}
          <li>
            <a href={`/books/${book.id}`} target="_blank" rel="noopener">{book.title}</a>
            <span class="muted">{authorsLabel(book)}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</dialog>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import BookEditForm from './BookEditForm.svelte';
  import Icon from './Icon.svelte';

  let {
    bookId,
    onclose,
    onsaved,
    oncoverchanged,
  }: {
    bookId: string | null;
    onclose: () => void;
    onsaved?: () => void;
    oncoverchanged?: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let previousOverflow = '';
  let lastFocused: HTMLElement | null = null;

  $effect(() => {
    if (!bookId) {
      if (dialog?.open) {
        dialog.close();
      }
      return;
    }

    if (!dialog?.open) {
      lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      dialog.showModal();
    }
  });

  onDestroy(() => {
    document.body.style.overflow = previousOverflow;
  });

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

  function handleSaved(): void {
    onsaved?.();
    closeDialog();
  }
</script>

<dialog
  bind:this={dialog}
  class="tag-books-dialog book-edit-dialog"
  aria-labelledby="book-edit-title"
  onclose={handleDialogClose}
  onclick={handleBackdrop}
>
  <div class="tag-dialog-bar">
    <div>
      <h2 id="book-edit-title">Editar libro</h2>
      <p class="muted">Corrige metadatos y autores. Los sidecars se actualizan al guardar.</p>
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={closeDialog}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body">
    {#if bookId}
      {#key bookId}
        <BookEditForm {bookId} onsaved={handleSaved} {oncoverchanged} />
      {/key}
    {/if}
  </div>
</dialog>

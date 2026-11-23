<script lang="ts">
  import type { BookSummary } from '@alejandria/shared';
  import BookCard from './BookCard.svelte';
  import BookDetailModal from './BookDetailModal.svelte';

  let { books }: { books: BookSummary[] } = $props();

  let selectedBookId = $state<string | null>(null);
</script>

{#if books.length === 0}
  <p class="empty">No hay libros que mostrar.</p>
{:else}
  <div class="book-grid">
    {#each books as book (book.id)}
      <BookCard {book} onselect={(id) => (selectedBookId = id)} />
    {/each}
  </div>
{/if}

<BookDetailModal bookId={selectedBookId} onclose={() => (selectedBookId = null)} />

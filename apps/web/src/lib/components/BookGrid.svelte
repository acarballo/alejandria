<script lang="ts">
  import type { BookSummary } from '@alejandria/shared';
  import BookCard from './BookCard.svelte';

  let { books }: { books: BookSummary[] } = $props();
</script>

{#if books.length === 0}
  <p class="empty">No hay libros que mostrar.</p>
{:else}
  <div class="book-grid">
    {#each books as book (book.id)}
      <BookCard {book} />
    {/each}
  </div>
{/if}

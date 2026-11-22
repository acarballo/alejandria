<script lang="ts">
  import type { BookSummary } from '@alejandria/shared';
  import CoverImage from './CoverImage.svelte';

  let { book }: { book: BookSummary } = $props();

  const primaryAuthors = $derived(
    book.authors.some((entry) => entry.role === 'AUTHOR')
      ? book.authors.filter((entry) => entry.role === 'AUTHOR')
      : book.authors,
  );
</script>

<article class="book-card">
  <a class="book-cover-link" href={`/books/${book.id}`} aria-label={book.title}>
    <CoverImage src={book.coverUrl} alt={book.title} />
  </a>

  <div class="book-info">
    <a class="book-title" href={`/books/${book.id}`}>{book.title}</a>

    {#if book.subtitle}
      <p class="book-subtitle">{book.subtitle}</p>
    {/if}

    <p class="book-authors">
      {#each primaryAuthors as entry, index (entry.author.id + entry.role)}
        {#if index > 0}<span class="sep">, </span>{/if}
        <a href={`/authors/${entry.author.id}`}>{entry.author.name}</a>
      {/each}
    </p>

    {#if book.series}
      <a class="series-badge" href={`/series/${book.series.id}`}>
        {book.series.name}{#if book.series.index != null}
          · #{book.series.index}{/if}
      </a>
    {/if}
  </div>
</article>

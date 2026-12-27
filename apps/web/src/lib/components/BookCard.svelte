<script lang="ts">
  import { page } from '$app/state';
  import type { BookSummary } from '@alejandria/shared';
  import CoverImage from './CoverImage.svelte';
  import RatingStars from './RatingStars.svelte';

  let {
    book,
    onselect,
  }: {
    book: BookSummary;
    onselect?: (id: string) => void;
  } = $props();

  const primaryAuthors = $derived(
    book.authors.some((entry) => entry.role === 'AUTHOR')
      ? book.authors.filter((entry) => entry.role === 'AUTHOR')
      : book.authors,
  );

  const bookHref = $derived(
    page.url.pathname.startsWith('/books/')
      ? `/books/${book.id}`
      : `/books/${book.id}?from=${encodeURIComponent(page.url.pathname + page.url.search)}`,
  );

  function openBook(node: HTMLAnchorElement) {
    const handleClick = (event: MouseEvent): void => {
      if (!onselect) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      onselect(book.id);
    };

    node.addEventListener('click', handleClick, true);

    return {
      destroy() {
        node.removeEventListener('click', handleClick, true);
      },
    };
  }
</script>

<article class="book-card">
  <a
    class="book-cover-link"
    href={bookHref}
    aria-hidden="true"
    tabindex="-1"
    aria-haspopup={onselect ? 'dialog' : undefined}
    use:openBook
  >
    <CoverImage src={book.coverUrl} alt={book.title} />
  </a>

  <div class="book-info">
    <a
      class="book-title"
      href={bookHref}
      aria-haspopup={onselect ? 'dialog' : undefined}
      use:openBook
    >
      {book.title}
    </a>

    {#if book.subtitle}
      <p class="book-subtitle">{book.subtitle}</p>
    {/if}

    <p class="book-authors">
      {#each primaryAuthors as entry, index (entry.author.id + entry.role)}
        {#if index > 0}<span class="sep">, </span>{/if}
        <a href={`/authors/${entry.author.id}`}>{entry.author.name}</a>
      {/each}
    </p>

    {#if book.rating != null}
      <RatingStars rating={book.rating} size={14} />
    {/if}

    {#if book.series}
      <a class="series-badge" href={`/series/${book.series.id}`}>
        {book.series.name}{#if book.series.index != null}
          · #{book.series.index}{/if}
      </a>
    {/if}
  </div>
</article>

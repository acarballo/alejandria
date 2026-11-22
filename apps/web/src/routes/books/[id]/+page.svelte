<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { BookDetail } from '@alejandria/shared';
  import { catalogApi } from '$lib/api/catalog';
  import CoverImage from '$lib/components/CoverImage.svelte';
  import { auth } from '$lib/stores/auth.svelte';

  let book = $state<BookDetail | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let requestToken = 0;

  onMount(() => {
    void auth.load();
  });

  $effect(() => {
    const id = page.params.id;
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

  function formatDate(value?: string | null): string | null {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function download(): void {
    if (!book) return;
    window.location.href = `/api/books/${book.id}/file`;
  }
</script>

<svelte:head>
  <title>{book ? `${book.title} · Alejandría` : 'Libro · Alejandría'}</title>
</svelte:head>

{#if loading && !book}
  <p class="muted">Cargando…</p>
{:else if error}
  <p class="error">{error}</p>
{:else if book}
  <article class="book-detail">
    <div class="detail-cover">
      <CoverImage src={book.coverUrl} alt={book.title} />
    </div>

    <div class="detail-body">
      <a class="back" href="/">← Biblioteca</a>
      <h1>{book.title}</h1>
      {#if book.subtitle}
        <p class="lead">{book.subtitle}</p>
      {/if}

      <p class="book-authors">
        {#each book.authors as entry, index (entry.author.id + entry.role)}
          {#if index > 0}<span class="sep">, </span>{/if}
          <a href={`/authors/${entry.author.id}`}>{entry.author.name}</a>
          {#if entry.role !== 'AUTHOR'}
            <span class="muted"> ({entry.role.toLowerCase()})</span>
          {/if}
        {/each}
      </p>

      {#if book.series}
        <p>
          <a class="series-badge" href={`/series/${book.series.id}`}>
            {book.series.name}{#if book.series.index != null}
              · #{book.series.index}{/if}
          </a>
        </p>
      {/if}

      <div class="actions">
        {#if auth.user}
          <a class="btn" href={`/books/${book.id}/read`}>Leer online</a>
          <button class="btn btn-ghost" onclick={download}>Descargar EPUB</button>
        {:else}
          <a class="btn" href={`/login?redirectTo=/books/${book.id}/read`}>
            Inicia sesión para leer o descargar
          </a>
          <span class="muted">Modo consulta: puedes explorar el catálogo sin cuenta.</span>
        {/if}
      </div>

      <dl class="meta">
        {#if book.publisher}
          <div>
            <dt>Editorial</dt>
            <dd>{book.publisher}</dd>
          </div>
        {/if}
        {#if formatDate(book.publishedDate)}
          <div>
            <dt>Publicado</dt>
            <dd>{formatDate(book.publishedDate)}</dd>
          </div>
        {/if}
        {#if book.language}
          <div>
            <dt>Idioma</dt>
            <dd>{book.language}</dd>
          </div>
        {/if}
        {#if book.pageCount}
          <div>
            <dt>Páginas</dt>
            <dd>{book.pageCount}</dd>
          </div>
        {/if}
        {#if book.isbn13}
          <div>
            <dt>ISBN</dt>
            <dd>{book.isbn13}</dd>
          </div>
        {/if}
      </dl>

      {#if book.tags.length > 0}
        <div class="filters">
          {#each book.tags as entry (entry.id)}
            <a class="chip" href={`/?tag=${entry.slug}`}>{entry.name}</a>
          {/each}
        </div>
      {/if}

      {#if book.categories.length > 0}
        <div class="filters">
          {#each book.categories as entry (entry.id)}
            <a class="chip" href={`/?category=${entry.slug}`}>{entry.name}</a>
          {/each}
        </div>
      {/if}

      {#if book.description}
        <div class="description">
          <h2>Sinopsis</h2>
          <p>{book.description}</p>
        </div>
      {/if}
    </div>
  </article>
{/if}

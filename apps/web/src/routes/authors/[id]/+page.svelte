<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { AuthorDetail } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import AuthorEditModal from '#lib/components/AuthorEditModal.svelte';
  import BookGrid from '#lib/components/BookGrid.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import { auth } from '#lib/stores/auth.svelte.js';

  const LIMIT = 36;

  let data = $state<AuthorDetail | null>(null);
  let currentPage = $state(1);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let requestToken = 0;
  let lastId: string | undefined;
  let editOpen = $state(false);
  let refreshToken = $state(0);

  onMount(() => {
    void auth.load();
  });

  $effect(() => {
    const id = page.params.id;
    if (id && id !== lastId) {
      lastId = id;
      currentPage = 1;
    }
  });

  $effect(() => {
    const id = page.params.id;
    const pageNumber = currentPage;
    void refreshToken;
    if (!id) return;

    const token = ++requestToken;
    loading = true;
    error = null;

    catalogApi
      .author(id, { page: pageNumber, limit: LIMIT })
      .then((value) => {
        if (token === requestToken) data = value;
      })
      .catch((cause) => {
        if (token === requestToken) {
          error = cause instanceof Error ? cause.message : 'No se pudo cargar el autor';
        }
      })
      .finally(() => {
        if (token === requestToken) loading = false;
      });
  });
</script>

<svelte:head>
  <title>{data ? `${data.name} · Alejandría` : 'Autor · Alejandría'}</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>{data?.name ?? 'Autor'}</h1>
    {#if data}
      <p class="muted">{data.bookCount} {data.bookCount === 1 ? 'libro' : 'libros'}</p>
      <p class="muted author-order-note">
        Ordenados por serie y número de volumen; los libros sin serie, por título.
      </p>
    {/if}
  </div>
  <div class="head-links">
    {#if auth.isAdmin && data}
      <button class="btn btn-ghost" type="button" onclick={() => (editOpen = true)}>
        Editar autor
      </button>
    {/if}
    <a class="btn btn-ghost" href="/authors">Todos los autores</a>
  </div>
</section>

{#if error}
  <p class="error" role="alert">{error}</p>
{:else if loading && !data}
  <p class="muted">Cargando…</p>
{:else if data}
  {#if data.bio}
    <p class="description">{data.bio}</p>
  {/if}
  {#if data.externalUrl}
    <p>
      <a
        class="author-external-link"
        href={data.externalUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        Más información
      </a>
    </p>
  {/if}
  <BookGrid books={data.books.items} />
  <Pagination
    page={data.books.page}
    total={data.books.total}
    limit={data.books.limit}
    onchange={(value) => (currentPage = value)}
  />
{/if}

<AuthorEditModal
  authorId={editOpen && data ? data.id : null}
  onclose={() => (editOpen = false)}
  onsaved={() => {
    editOpen = false;
    refreshToken += 1;
  }}
/>

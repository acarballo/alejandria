<script lang="ts">
  import { page } from '$app/state';
  import BookEditForm from '#lib/components/BookEditForm.svelte';
</script>

<svelte:head>
  <title>Editar libro · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Editar libro</h1>
    <p class="muted">Corrige metadatos y autores. Los sidecars se actualizan al guardar.</p>
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/admin/calidad">Calidad de datos</a>
    <a class="btn btn-ghost" href={`/books/${page.params.id}`}>Ver ficha</a>
  </div>
</section>

{#if page.params.id}
  {#key page.params.id}
    <BookEditForm bookId={page.params.id} />
  {/key}
{/if}

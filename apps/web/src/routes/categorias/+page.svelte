<script lang="ts">
  import { onMount } from 'svelte';
  import type { CategorySummaryWithCount } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import ThemeCard from '#lib/components/ThemeCard.svelte';

  let categories = $state<CategorySummaryWithCount[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  const rankedCategories = $derived(
    categories
      .filter((entry) => entry.bookCount > 0 && entry.slug !== 'otras-tematicas')
      .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name)),
  );

  onMount(() => {
    void (async () => {
      try {
        categories = await catalogApi.categories();
      } catch (cause) {
        error = cause instanceof Error ? cause.message : 'No se pudieron cargar las categorías';
      } finally {
        loading = false;
      }
    })();
  });
</script>

<svelte:head>
  <title>Categorías · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Categorías</h1>
    <p class="muted">Explora la biblioteca agrupada por categorías.</p>
  </div>
  <a class="btn btn-ghost" href="/explorar">Explorar todo</a>
</section>

<section class="collections-intro">
  <p>
    Cada categoría reúne los libros clasificados dentro de un mismo grupo. Al abrir una categoría
    puedes seguir filtrando por autor, década o idioma.
  </p>
</section>

{#if loading}
  <p class="muted">Cargando categorías…</p>
{:else if error}
  <p class="error" role="alert">{error}</p>
{:else if rankedCategories.length === 0}
  <p class="empty">Todavía no hay categorías con libros.</p>
{:else}
  <div class="theme-grid collections-grid">
    {#each rankedCategories as category (category.id)}
      <ThemeCard {category} />
    {/each}
  </div>
{/if}

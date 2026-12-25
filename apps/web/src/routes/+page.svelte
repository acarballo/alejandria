<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { BookSummary, CategorySummaryWithCount, LibraryStats } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import BookGrid from '#lib/components/BookGrid.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import ThemeCard from '#lib/components/ThemeCard.svelte';

  const LEGACY_FILTERS = ['search', 'tag', 'category', 'language', 'decade', 'sort', 'page'];

  let recent = $state<BookSummary[]>([]);
  let popular = $state<CategorySummaryWithCount[]>([]);
  let stats = $state<LibraryStats | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);

  onMount(() => {
    void (async () => {
      const params = page.url.searchParams;
      if (LEGACY_FILTERS.some((key) => params.has(key))) {
        await goto(`/explorar?${params.toString()}`, { replace: true });
        return;
      }

      try {
        const [books, categories, library] = await Promise.all([
          catalogApi.books({ sort: 'recent', limit: 5 }),
          catalogApi.categories().catch(() => []),
          catalogApi.stats().catch(() => null),
        ]);

        recent = books.items;
        stats = library;
        popular = categories
          .filter((category) => category.bookCount > 0 && category.slug !== 'otras-tematicas')
          .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name))
          .slice(0, 5);
      } catch (cause) {
        error = cause instanceof Error ? cause.message : 'No se pudo cargar el inicio';
      } finally {
        loading = false;
      }
    })();
  });
</script>

<svelte:head>
  <title>Inicio · Alejandría</title>
</svelte:head>

<section class="home-hero">
  <div class="home-hero-content">
    <p class="hero-brand">ALEJANDRÍA</p>
    <h1>Tu próxima lectura te espera.</h1>
    <p class="lead">
      Explora el catálogo, descubre nuevas categorías y guarda tus lecturas en un solo lugar.
    </p>

    {#if stats}
      <div class="home-stats">
        <span><strong>{stats.books}</strong> libros</span>
        <span><strong>{stats.authors}</strong> autores</span>
        <span><strong>{stats.series}</strong> series</span>
      </div>
    {/if}

    <a class="btn home-cta" href="/explorar">
      Explorar biblioteca
      <Icon name="arrow-right" size={16} />
    </a>
  </div>
</section>

{#if loading}
  <p class="muted section">Cargando novedades…</p>
{:else if error}
  <p class="error" role="alert">{error}</p>
{:else}
  <section class="section home-section">
    <div class="section-head">
      <div>
        <h2>Novedades</h2>
        <p class="muted">Los últimos libros incorporados a la biblioteca.</p>
      </div>
      <a class="section-link" href="/explorar">Ver todo</a>
    </div>
    <BookGrid books={recent} columns={5} />
  </section>

  <section class="section home-section">
    <div class="section-head">
      <div>
        <h2>Categorías populares</h2>
        <p class="muted">Las categorías con más libros disponibles.</p>
      </div>
      <a class="section-link" href="/categorias">Ver todas las categorías</a>
    </div>

    {#if popular.length > 0}
      <div class="theme-grid home-theme-grid">
        {#each popular as category (category.id)}
          <ThemeCard {category} />
        {/each}
      </div>
    {:else}
      <p class="empty">Todavía no hay categorías clasificadas.</p>
    {/if}
  </section>
{/if}

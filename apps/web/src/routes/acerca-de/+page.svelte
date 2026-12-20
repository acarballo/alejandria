<script lang="ts">
  import { onMount } from 'svelte';
  import type { LibraryStats } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import Icon from '#lib/components/Icon.svelte';

  const appVersion = __APP_VERSION__;
  let stats = $state<LibraryStats | null>(null);

  onMount(() => {
    void catalogApi
      .stats()
      .then((value) => (stats = value))
      .catch(() => {});
  });
</script>

<svelte:head>
  <title>Acerca de · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Acerca de Alejandría</h1>
    <p class="muted">Una biblioteca personal para organizar, descubrir y leer ePubs.</p>
  </div>
</section>

<div class="about-grid">
  <section class="panel about-main">
    <h2>Una biblioteca que puedes llevar contigo</h2>
    <p>
      Alejandría nace como un espacio personal para reunir libros electrónicos, ordenarlos por
      autores, series y categorías, y tener siempre a mano la próxima lectura. El catálogo está
      pensado para explorarse sin prisa: portadas, sinopsis, categorías y filtros que ayudan a
      encontrar lo que apetece.
    </p>
    <p>
      La aplicación es autoalojada: tus libros, tus portadas y tu progreso de lectura viven en tu
      propio servidor. No hay recomendaciones opacas ni un feed infinito; solo tu biblioteca.
    </p>
  </section>

  <aside class="panel about-stats">
    <h2>La biblioteca en cifras</h2>
    {#if stats}
      <dl class="about-stat-list">
        <div>
          <dt>Libros</dt>
          <dd>{stats.books}</dd>
        </div>
        <div>
          <dt>Autores</dt>
          <dd>{stats.authors}</dd>
        </div>
        <div>
          <dt>Series</dt>
          <dd>{stats.series}</dd>
        </div>
        <div>
          <dt>Categorías</dt>
          <dd>{stats.categories}</dd>
        </div>
      </dl>
    {:else}
      <p class="muted">Cargando cifras…</p>
    {/if}
  </aside>
</div>

<section class="section">
  <h2>Cómo funciona</h2>
  <div class="feature-grid">
    <article class="feature-card">
      <span class="feature-icon"><Icon name="refresh" size={20} /></span>
      <h3>Importación cuidada</h3>
      <p class="muted">
        Los EPUB se analizan, se deduplican y se guardan con una estructura clara de autor y título,
        junto a sus metadatos y portada.
      </p>
    </article>
    <article class="feature-card">
      <span class="feature-icon"><Icon name="layers" size={20} /></span>
      <h3>Categorías</h3>
      <p class="muted">
        Las categorías agrupan la biblioteca para descubrir libros por afinidad, sin perder los
        filtros por autor, década o idioma.
      </p>
    </article>
    <article class="feature-card">
      <span class="feature-icon"><Icon name="bookmark" size={20} /></span>
      <h3>Tu lectura, a tu ritmo</h3>
      <p class="muted">
        Marca estados de lectura, crea estantes propios y retoma cada libro justo donde lo dejaste.
      </p>
    </article>
  </div>
</section>

<section class="section">
  <h2>Tecnología</h2>
  <p class="muted">
    Interfaz en SvelteKit, API en NestJS, base de datos MariaDB y lector basado en epub.js. La
    versión actual es la {appVersion}.
  </p>
</section>

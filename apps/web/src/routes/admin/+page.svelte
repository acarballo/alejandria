<script lang="ts">
  import { onMount } from 'svelte';
  import type { AdminOverview, BookIssueKind } from '@alejandria/shared';
  import { adminApi } from '#lib/api/admin.js';
  import Icon from '#lib/components/Icon.svelte';

  const ISSUE_LABELS: Record<BookIssueKind, string> = {
    'missing-cover': 'Sin portada',
    'missing-isbn': 'Sin ISBN',
    'missing-description': 'Sin descripción',
    'language-mismatch': 'Idioma no coincide',
    'multiple-authors': 'Varios autores',
    'combined-author': 'Autor combinado',
    'non-canonical-path': 'Ruta no canónica',
  };
  const ISSUE_KINDS: BookIssueKind[] = [
    'missing-cover',
    'missing-isbn',
    'missing-description',
    'language-mismatch',
    'multiple-authors',
    'combined-author',
    'non-canonical-path',
  ];

  let overview = $state<AdminOverview | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);

  onMount(() => {
    void (async () => {
      try {
        overview = await adminApi.overview();
      } catch (cause) {
        error = cause instanceof Error ? cause.message : 'No se pudo cargar el resumen';
      } finally {
        loading = false;
      }
    })();
  });

  const authorIssueCount = $derived(
    (overview?.authorIssues.variants ?? 0) + (overview?.authorIssues.combined ?? 0),
  );
  const seriesIssueCount = $derived(overview?.seriesIssues.gaps ?? 0);
  const totalIssues = $derived(
    (overview?.bookIssues.total ?? 0) +
      authorIssueCount +
      seriesIssueCount +
      (overview?.pendingImports ?? 0),
  );
</script>

<svelte:head>
  <title>Administración · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Resumen</h1>
    <p class="muted">Estado general de la biblioteca y tareas pendientes.</p>
  </div>
</section>

{#if loading}
  <p class="muted">Cargando…</p>
{:else if error}
  <p class="error" role="alert">{error}</p>
{:else if overview}
  <div class="admin-grid">
    <article class="admin-card">
      <h2>Usuarios</h2>
      <p class="admin-stat">{overview.users}</p>
      <p class="muted">Cuentas con acceso.</p>
      <a class="btn btn-ghost" href="/admin/users">Gestionar</a>
    </article>

    <article class="admin-card">
      <h2>Configuración</h2>
      <p class="admin-stat">{overview.books}</p>
      <p class="muted">
        {overview.authors} autores · {overview.series} series · {overview.categories} categorías
      </p>
      <a class="btn btn-ghost" href="/admin/config">Configurar</a>
    </article>

    <article class="admin-card">
      <h2>Calidad de datos</h2>
      <p class="admin-stat">{totalIssues}</p>
      <p class="muted">incidencias actuales</p>
      <div class="admin-substat">
        <span>Autores: {authorIssueCount}</span>
        <span>Libros: {overview.bookIssues.total}</span>
        <span>Series: {seriesIssueCount}</span>
        <span>Importaciones: {overview.pendingImports}</span>
      </div>
      <a class="btn btn-ghost" href="/admin/calidad">Revisar</a>
    </article>

    <article class="admin-card">
      <h2>Categorías</h2>
      <p class="admin-stat">{overview.categories}</p>
      <p class="muted">categorías disponibles.</p>
      <a class="btn btn-ghost" href="/admin/categorias">Gestionar</a>
    </article>
  </div>

  <section class="section">
    <h2>Incidencias de libros</h2>
    {#if overview.bookIssues.total === 0}
      <p class="empty">Sin incidencias de libros.</p>
    {:else}
      <ul class="admin-issue-list">
        {#each ISSUE_KINDS as kind (kind)}
          {@const count = overview.bookIssues.byKind[kind]}
          {#if count > 0}
            <li>
              <a class="admin-issue-link" href={`/admin/calidad?tab=books&issue=${kind}`}>
                <span>{ISSUE_LABELS[kind]}</span>
                <span class="admin-issue-count">{count}</span>
                <Icon name="arrow-right" size={15} />
              </a>
            </li>
          {/if}
        {/each}
      </ul>
    {/if}
  </section>
{/if}

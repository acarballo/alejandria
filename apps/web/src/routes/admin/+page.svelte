<script lang="ts">
  import { onMount } from 'svelte';
  import type { AdminOverview, BookIssueKind } from '@alejandria/shared';
  import { adminApi } from '$lib/api/admin';

  const ISSUE_LABELS: Record<BookIssueKind, string> = {
    'missing-cover': 'Sin portada',
    'missing-isbn': 'Sin ISBN',
    'missing-description': 'Sin descripción',
    'multiple-authors': 'Varios autores',
    'combined-author': 'Autor combinado',
    'non-canonical-path': 'Ruta no canónica',
  };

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
  const totalIssues = $derived(
    (overview?.bookIssues.total ?? 0) + authorIssueCount + (overview?.pendingImports ?? 0),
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
  <p class="error">{error}</p>
{:else if overview}
  <div class="admin-grid">
    <article class="admin-card">
      <h2>Usuarios</h2>
      <p class="admin-stat">{overview.users}</p>
      <p class="muted">Cuentas con acceso.</p>
      <a class="btn btn-ghost" href="/admin/users">Gestionar</a>
    </article>

    <article class="admin-card">
      <h2>Biblioteca</h2>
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
        <span>Importaciones: {overview.pendingImports}</span>
      </div>
      <a class="btn btn-ghost" href="/admin/calidad">Revisar</a>
    </article>
  </div>

  <section class="section">
    <h2>Acciones rápidas</h2>
    <div class="admin-actions">
      <a class="btn" href="/admin/users?new=1">Nuevo usuario</a>
      <a class="btn btn-ghost" href="/admin/config?tab=mantenimiento"> Reescanear / Normalizar </a>
    </div>
  </section>

  <section class="section">
    <h2>Incidencias de libros</h2>
    <div class="admin-substat">
      {#each Object.entries(overview.bookIssues.byKind) as [kind, count] (kind)}
        {#if count > 0}
          <span>{ISSUE_LABELS[kind as BookIssueKind]}: {count}</span>
        {/if}
      {/each}
      {#if overview.bookIssues.total === 0}
        <span>Sin incidencias de libros.</span>
      {/if}
    </div>
  </section>
{/if}

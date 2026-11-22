<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import type { AuthorIssuesResponse, BookIssuesResponse } from '@alejandria/shared';
  import { curationApi } from '$lib/api/curation';
  import AuthorIssueGroup from '$lib/components/AuthorIssueGroup.svelte';
  import { auth } from '$lib/stores/auth.svelte';

  type Tab = 'authors' | 'books' | 'imports';

  let tab = $state<Tab>('authors');
  let authorIssues = $state<AuthorIssuesResponse | null>(null);
  let bookIssues = $state<BookIssuesResponse | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);

  const authorCount = $derived(
    (authorIssues?.variants.length ?? 0) + (authorIssues?.combined.length ?? 0),
  );
  const bookCount = $derived(
    (bookIssues?.groups ?? []).reduce((total, group) => total + group.count, 0),
  );
  const importCount = $derived(bookIssues?.failedImports.length ?? 0);

  onMount(() => {
    void (async () => {
      await auth.load();
      if (!auth.isAdmin) {
        await goto('/login?redirectTo=/admin/incidencias');
        return;
      }
      await load();
    })();
  });

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      const [authors, books] = await Promise.all([
        curationApi.authorIssues(),
        curationApi.bookIssues(),
      ]);
      authorIssues = authors;
      bookIssues = books;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron cargar las incidencias';
    } finally {
      loading = false;
    }
  }

  async function merge(targetId: string, sourceIds: string[]): Promise<void> {
    await curationApi.mergeAuthors(targetId, sourceIds);
    success = 'Autores fusionados. Las importaciones futuras usarán el autor canónico.';
    await load();
  }

  async function rename(id: string, name: string): Promise<void> {
    await curationApi.updateAuthor(id, { name });
    success = 'Autor renombrado. Relanza la normalización para actualizar las carpetas.';
    await load();
  }
</script>

<svelte:head>
  <title>Incidencias · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Incidencias</h1>
    <p class="muted">
      Problemas actuales para corregir. Lo que ya está resuelto desaparece de aquí.
    </p>
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/admin/users">Usuarios</a>
    <a class="btn btn-ghost" href="/admin/settings">Ajustes</a>
    <button class="btn btn-ghost" onclick={() => void load()}>Recargar</button>
  </div>
</section>

<div class="filters">
  <button class="chip" class:active={tab === 'authors'} onclick={() => (tab = 'authors')}>
    Autores ({authorCount})
  </button>
  <button class="chip" class:active={tab === 'books'} onclick={() => (tab = 'books')}>
    Libros ({bookCount})
  </button>
  <button class="chip" class:active={tab === 'imports'} onclick={() => (tab = 'imports')}>
    Importaciones pendientes ({importCount})
  </button>
</div>

{#if success}
  <p class="badge ok">{success}</p>
{/if}

{#if error}
  <p class="error">{error}</p>
{/if}

{#if loading && !authorIssues && !bookIssues}
  <p class="muted">Analizando…</p>
{:else if tab === 'authors' && authorIssues}
  <section class="section">
    <h2>Variantes de autor ({authorIssues.variants.length})</h2>
    {#if authorIssues.variants.length === 0}
      <p class="muted">Sin variantes detectadas.</p>
    {/if}
    {#each authorIssues.variants as group (group.key)}
      <AuthorIssueGroup {group} onmerge={merge} onrename={rename} />
    {/each}
  </section>

  <section class="section">
    <h2>Nombres combinados ({authorIssues.combined.length})</h2>
    {#if authorIssues.combined.length === 0}
      <p class="muted">Sin nombres combinados detectados.</p>
    {/if}
    {#each authorIssues.combined as group (group.key)}
      <AuthorIssueGroup {group} onmerge={merge} onrename={rename} />
    {/each}
  </section>
{:else if tab === 'books' && bookIssues}
  {#if bookIssues.groups.length === 0}
    <p class="muted">Sin incidencias de libros.</p>
  {/if}
  {#each bookIssues.groups as group (group.kind)}
    <section class="section">
      <h2>{group.label} ({group.count})</h2>
      <ul class="entity-list">
        {#each group.items as item (item.id)}
          <li>
            <a href={`/admin/incidencias/libros/${item.id}`}>{item.title}</a>
            <span class="muted">
              {item.authors.map((author) => author.name).join(', ')}{#if item.detail}
                · {item.detail}{/if}
            </span>
          </li>
        {/each}
      </ul>
      {#if group.count > group.items.length}
        <p class="muted">Mostrando {group.items.length} de {group.count}.</p>
      {/if}
    </section>
  {/each}
{:else if tab === 'imports' && bookIssues}
  <p class="muted">
    Solo se listan fallos cuyo fichero sigue presente y no está ya en la biblioteca.
  </p>
  {#if bookIssues.failedImports.length === 0}
    <p class="muted">No hay importaciones pendientes.</p>
  {:else}
    <ul class="move-list">
      {#each bookIssues.failedImports as job (job.id)}
        <li>
          <strong>{job.path}</strong>
          <br />
          {job.message ?? 'Error'} · {new Date(job.createdAt).toLocaleString('es-ES')}
        </li>
      {/each}
    </ul>
  {/if}
{/if}

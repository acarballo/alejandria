<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import type { AuthorIssuesResponse } from '@alejandria/shared';
  import { curationApi } from '$lib/api/curation';
  import AuthorIssueGroup from '$lib/components/AuthorIssueGroup.svelte';
  import { auth } from '$lib/stores/auth.svelte';

  let issues = $state<AuthorIssuesResponse | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);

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
      issues = await curationApi.authorIssues();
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
    <p class="muted">Revisa y corrige autores duplicados o combinados.</p>
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/admin/users">Usuarios</a>
    <a class="btn btn-ghost" href="/admin/settings">Ajustes</a>
    <button class="btn btn-ghost" onclick={() => void load()}>Recargar</button>
  </div>
</section>

{#if success}
  <p class="badge ok">{success}</p>
{/if}

{#if error}
  <p class="error">{error}</p>
{/if}

{#if loading && !issues}
  <p class="muted">Analizando autores…</p>
{:else if issues}
  <section class="section">
    <h2>Variantes de autor ({issues.variants.length})</h2>
    {#if issues.variants.length === 0}
      <p class="muted">Sin variantes detectadas.</p>
    {/if}
    {#each issues.variants as group (group.key)}
      <AuthorIssueGroup {group} onmerge={merge} onrename={rename} />
    {/each}
  </section>

  <section class="section">
    <h2>Nombres combinados ({issues.combined.length})</h2>
    {#if issues.combined.length === 0}
      <p class="muted">Sin nombres combinados detectados.</p>
    {/if}
    {#each issues.combined as group (group.key)}
      <AuthorIssueGroup {group} onmerge={merge} onrename={rename} />
    {/each}
  </section>
{/if}

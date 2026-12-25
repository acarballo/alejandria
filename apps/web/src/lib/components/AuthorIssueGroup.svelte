<script lang="ts">
  import type { AuthorIssueGroup } from '@alejandria/shared';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';

  let {
    group,
    onmerge,
    onrename,
    onedit,
  }: {
    group: AuthorIssueGroup;
    onmerge: (targetId: string, sourceIds: string[]) => Promise<void>;
    onrename: (id: string, name: string) => Promise<void>;
    onedit: (id: string) => void;
  } = $props();

  let targetId = $state('');
  let renameValue = $state('');
  let busy = $state(false);
  let error = $state<string | null>(null);
  let syncedAuthorId = '';

  $effect(() => {
    const first = group.authors[0];
    if (!first || first.id === syncedAuthorId) return;

    syncedAuthorId = first.id;
    targetId = first.id;
    renameValue = first.name;
  });

  const targetName = $derived(group.authors.find((author) => author.id === targetId)?.name ?? '');

  async function merge(): Promise<void> {
    const sourceIds = group.authors
      .filter((author) => author.id !== targetId)
      .map((author) => author.id);
    if (sourceIds.length === 0) return;
    if (
      !(await askConfirm({
        title: 'Fusionar autores',
        message: `¿Fusionar ${sourceIds.length} autor(es) en «${targetName}»?`,
        confirmLabel: 'Fusionar',
        danger: true,
      }))
    ) {
      return;
    }

    busy = true;
    error = null;

    try {
      await onmerge(targetId, sourceIds);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo fusionar';
    } finally {
      busy = false;
    }
  }

  async function rename(): Promise<void> {
    const id = group.authors[0]?.id;
    if (!id) return;

    busy = true;
    error = null;

    try {
      await onrename(id, renameValue);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo renombrar';
    } finally {
      busy = false;
    }
  }
</script>

{#if group.reason === 'variant'}
  <div class="issue-group">
    <h3>Posible variante · {group.authors.length} autores</h3>

    <ul class="issue-authors">
      {#each group.authors as author (author.id)}
        <li>
          <label>
            <input type="radio" name={group.key} bind:group={targetId} value={author.id} />
            <strong>{author.name}</strong>
            <span class="muted">
              {author.bookCount} libros{#if author.sortName}
                · {author.sortName}{/if}
            </span>
          </label>
        </li>
      {/each}
    </ul>

    <div class="actions">
      <button class="btn" onclick={merge} disabled={busy || group.authors.length < 2}>
        {busy ? 'Fusionando…' : `Fusionar en «${targetName}»`}
      </button>
      <button
        class="btn btn-ghost"
        type="button"
        onclick={() => onedit(targetId)}
        disabled={!targetId || busy}
      >
        Editar autor seleccionado
      </button>
    </div>

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
  </div>
{:else}
  <div class="issue-group">
    <h3>Nombre combinado</h3>

    <form
      class="form inline"
      onsubmit={(event) => {
        event.preventDefault();
        void rename();
      }}
    >
      <label>
        Nombre canónico
        <input bind:value={renameValue} required />
      </label>
      <button class="btn" type="submit" disabled={busy}>
        {busy ? 'Guardando…' : 'Renombrar'}
      </button>
    </form>

    <div class="actions">
      <button
        class="btn btn-ghost"
        type="button"
        onclick={() => onedit(group.authors[0].id)}
        disabled={busy}
      >
        Editar autor
      </button>
    </div>

    <p class="muted">
      Para separar en varios autores, reasigna los autores desde la ficha del libro.
    </p>

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
  </div>
{/if}

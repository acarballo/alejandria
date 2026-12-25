<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { AuthorSummaryWithCount } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import { curationApi } from '#lib/api/curation.js';
  import Icon from './Icon.svelte';

  let {
    authorId,
    onclose,
    onsaved,
  }: {
    authorId: string | null;
    onclose: () => void;
    onsaved: (author: AuthorSummaryWithCount) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let previousOverflow = '';
  let lastFocused: HTMLElement | null = null;
  let loadedId = '';
  let loading = $state(false);
  let saving = $state(false);
  let error = $state<string | null>(null);
  let name = $state('');
  let sortName = $state('');
  let bio = $state('');
  let externalUrl = $state('');

  $effect(() => {
    const id = authorId;

    if (!id) {
      loadedId = '';
      if (dialog?.open) {
        dialog.close();
      }
      return;
    }

    if (!dialog?.open) {
      lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      dialog.showModal();
    }

    if (id !== loadedId) {
      loadedId = id;
      void load(id);
    }
  });

  onDestroy(() => {
    document.body.style.overflow = previousOverflow;
  });

  async function load(id: string): Promise<void> {
    loading = true;
    error = null;

    try {
      const author = await catalogApi.author(id, { limit: 1 });
      if (loadedId !== id) return;

      name = author.name;
      sortName = author.sortName ?? '';
      bio = author.bio ?? '';
      externalUrl = author.externalUrl ?? '';
    } catch (cause) {
      if (loadedId === id) {
        error = cause instanceof Error ? cause.message : 'No se pudo cargar el autor';
      }
    } finally {
      if (loadedId === id) {
        loading = false;
      }
    }
  }

  function closeDialog(): void {
    if (dialog?.open) {
      dialog.close();
    }
  }

  function handleDialogClose(): void {
    document.body.style.overflow = previousOverflow;
    lastFocused?.focus?.();
    onclose();
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === dialog) {
      closeDialog();
    }
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!authorId) return;

    saving = true;
    error = null;

    try {
      const author = await curationApi.updateAuthor(authorId, {
        name: name.trim(),
        sortName: sortName.trim() || undefined,
        bio: bio.trim() || null,
        externalUrl: externalUrl.trim() || null,
      });
      onsaved(author);
      closeDialog();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo guardar el autor';
    } finally {
      saving = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="tag-books-dialog form-dialog"
  aria-labelledby="author-edit-title"
  onclose={handleDialogClose}
  onclick={handleBackdrop}
>
  <div class="tag-dialog-bar">
    <div>
      <h2 id="author-edit-title">Editar autor</h2>
      <p class="muted">Biografía y enlace externo del autor.</p>
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={closeDialog}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body">
    {#if loading}
      <p class="muted">Cargando autor…</p>
    {:else}
      <form class="form" onsubmit={save}>
        <label>Nombre <input bind:value={name} required maxlength="200" /></label>

        <label>
          Nombre de ordenación
          <input bind:value={sortName} maxlength="200" placeholder="Opcional" />
        </label>

        <label>
          Biografía
          <textarea
            bind:value={bio}
            rows="6"
            maxlength="10000"
            placeholder="Información biográfica del autor"></textarea>
        </label>

        <label>
          Enlace externo
          <input
            type="url"
            bind:value={externalUrl}
            maxlength="500"
            placeholder="https://es.wikipedia.org/wiki/..."
          />
        </label>

        <p class="muted">
          Se mostrará como «Más información» en la ficha y en el listado de autores.
        </p>

        {#if error}
          <p class="error" role="alert">{error}</p>
        {/if}

        <div class="actions">
          <button class="btn" type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar autor'}
          </button>
          <button class="btn btn-ghost" type="button" onclick={closeDialog} disabled={saving}>
            Cancelar
          </button>
        </div>
      </form>
    {/if}
  </div>
</dialog>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { TagSummaryWithCount, ThemesAdminResponse } from '@alejandria/shared';
  import { themesApi } from '#lib/api/themes.js';
  import Icon from './Icon.svelte';

  let {
    open,
    tags,
    onclose,
    oncreated,
  }: {
    open: boolean;
    tags: TagSummaryWithCount[];
    onclose: () => void;
    oncreated: (result: ThemesAdminResponse, categoryName: string) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let nameInput: HTMLInputElement;
  let previousOverflow = '';
  let name = $state('');
  let code = $state('');
  let tagId = $state('');
  let creating = $state(false);
  let error = $state<string | null>(null);

  $effect(() => {
    if (open) {
      openDialog();
    } else if (dialog?.open) {
      dialog.close();
    }
  });

  onDestroy(() => {
    restoreBody();
  });

  function openDialog(): void {
    if (!dialog || dialog.open) return;

    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    queueMicrotask(() => nameInput?.focus());
  }

  function close(): void {
    dialog?.close();
  }

  function handleClose(): void {
    restoreBody();
    reset();
    onclose();
  }

  function restoreBody(): void {
    document.body.style.overflow = previousOverflow;
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === dialog) {
      close();
    }
  }

  function reset(): void {
    name = '';
    code = '';
    tagId = '';
    error = null;
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const categoryName = name.trim();

    if (!categoryName) return;

    creating = true;
    error = null;

    try {
      const result = await themesApi.createCategory({
        name: categoryName,
        code: code.trim() || undefined,
        tagId: tagId || undefined,
      });
      reset();
      oncreated(result, categoryName);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo crear la categoría';
    } finally {
      creating = false;
    }
  }
</script>

<dialog
  class="tag-books-dialog form-dialog"
  bind:this={dialog}
  aria-labelledby="create-category-title"
  onclose={handleClose}
  onclick={handleBackdrop}
>
  <div class="tag-dialog-bar">
    <div>
      <h2 id="create-category-title">Nueva categoría</h2>
      <span class="muted">Crea una categoría y, si quieres, asigna una etiqueta pendiente.</span>
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={close}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body">
    <form class="form" onsubmit={submit}>
      <div class="form-grid">
        <label>
          Nombre
          <input
            bind:this={nameInput}
            bind:value={name}
            required
            minlength="2"
            placeholder="Ciencia y naturaleza"
          />
        </label>
        <label>
          Código Thema (opcional)
          <input bind:value={code} placeholder="PD" />
        </label>
        <label class="full">
          Asignar etiqueta (opcional)
          <select bind:value={tagId}>
            <option value="">Sin asignar</option>
            {#each tags as tag (tag.id)}
              <option value={tag.id}>{tag.name} · {tag.bookCount}</option>
            {/each}
          </select>
        </label>
      </div>

      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}

      <div class="actions">
        <button class="btn" type="submit" disabled={creating}>
          {creating ? 'Creando…' : 'Crear categoría'}
        </button>
        <button class="btn btn-ghost" type="button" onclick={close} disabled={creating}>
          Cancelar
        </button>
      </div>
    </form>
  </div>
</dialog>

<script lang="ts">
  import { onMount } from 'svelte';
  import type {
    AdminCategoryDetail,
    AdminTagDetail,
    TagDeletionFailure,
    TagDeletionResult,
    TagSummaryWithCount,
    ThemeCategoryAdmin,
    ThemesAdminResponse,
  } from '@alejandria/shared';
  import { themesApi } from '#lib/api/themes.js';
  import CategoryDetailModal from '#lib/components/CategoryDetailModal.svelte';
  import CreateCategoryModal from '#lib/components/CreateCategoryModal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import TagBooksModal from '#lib/components/TagBooksModal.svelte';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';
  import { themeIcon } from '#lib/themes.js';

  type AdminTab = 'categories' | 'classified' | 'pending';

  let data = $state<ThemesAdminResponse | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let syncing = $state(false);
  let assigning = $state<string | null>(null);
  let activeTab = $state<AdminTab>('categories');
  let createOpen = $state(false);

  let tagDetail = $state<AdminTagDetail | null>(null);
  let booksTag = $state<TagSummaryWithCount | null>(null);
  let booksLoading = $state(false);
  let booksError = $state<string | null>(null);
  let categoryTarget = $state<ThemeCategoryAdmin | null>(null);
  let categoryDetail = $state<AdminCategoryDetail | null>(null);
  let categoryLoading = $state(false);
  let categoryError = $state<string | null>(null);
  let categoryInitialTab = $state<'books' | 'tags'>('books');
  let deleteTarget = $state<TagSummaryWithCount | null>(null);
  let cleanEpubs = $state(false);
  let deleting = $state(false);
  let deletion = $state<TagDeletionResult | null>(null);

  const STAGE_LABELS: Record<TagDeletionFailure['stage'], string> = {
    backup: 'copia de seguridad',
    epub: 'EPUB',
    sidecar: 'sidecar',
    themes: 'categorías',
  };

  const assignableCategories = $derived(
    (data?.categories ?? []).filter((category) => category.slug !== 'otras-tematicas'),
  );

  onMount(() => {
    void load();
  });

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      data = await themesApi.list();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron cargar las categorías';
    } finally {
      loading = false;
    }
  }

  async function viewBooks(tag: TagSummaryWithCount): Promise<void> {
    if (booksTag?.id === tag.id) {
      booksTag = null;
      tagDetail = null;
      return;
    }

    booksTag = tag;
    tagDetail = null;
    booksLoading = true;
    booksError = null;
    categoryTarget = null;
    deleteTarget = null;
    cleanEpubs = false;

    try {
      tagDetail = await themesApi.tagBooks(tag.id);
    } catch (cause) {
      booksError =
        cause instanceof Error ? cause.message : 'No se pudieron cargar los libros de la etiqueta';
    } finally {
      booksLoading = false;
    }
  }

  async function openCategory(category: ThemeCategoryAdmin, tab: 'books' | 'tags'): Promise<void> {
    categoryTarget = category;
    categoryInitialTab = tab;
    categoryDetail = null;
    categoryLoading = true;
    categoryError = null;
    booksTag = null;
    tagDetail = null;

    try {
      categoryDetail = await themesApi.categoryDetail(category.id);
    } catch (cause) {
      categoryError = cause instanceof Error ? cause.message : 'No se pudo cargar la categoría';
    } finally {
      categoryLoading = false;
    }
  }

  function openDelete(tag: TagSummaryWithCount): void {
    deleteTarget = tag;
    cleanEpubs = false;
    deletion = null;
    error = null;
    success = null;
    booksTag = null;
    tagDetail = null;
    categoryTarget = null;
  }

  function cancelDelete(): void {
    deleteTarget = null;
    cleanEpubs = false;
  }

  async function confirmDelete(): Promise<void> {
    if (!deleteTarget) return;

    const target = deleteTarget;
    const withEpubs = cleanEpubs;
    const count = target.bookCount;
    const details = [
      'La etiqueta se eliminará de la base de datos.',
      'Se regenerará metadata.opf en las carpetas de los libros afectados.',
      withEpubs
        ? count === 1
          ? 'Se reescribirá 1 EPUB existente.'
          : `Se reescribirán ${count} EPUBs existentes.`
        : 'El contenido de los EPUB no se modificará.',
    ];

    if (withEpubs) {
      details.push('Se guardará una copia de seguridad de cada EPUB antes de modificarlo.');
    }

    if (
      !(await askConfirm({
        title: `Eliminar etiqueta «${target.name}»`,
        message: `Se eliminará la etiqueta y se actualizarán los sidecars de ${count} ${count === 1 ? 'libro' : 'libros'}.`,
        details,
        acknowledgement: withEpubs
          ? 'Entiendo que se modificarán archivos EPUB existentes.'
          : undefined,
        confirmLabel: 'Eliminar etiqueta',
        danger: true,
      }))
    ) {
      return;
    }

    deleting = true;
    error = null;
    success = null;
    deletion = null;

    try {
      const result = await themesApi.deleteTag(target.id, withEpubs);
      deletion = result;
      success = `Etiqueta «${result.tagName}» eliminada.`;
      deleteTarget = null;
      cleanEpubs = false;
      booksTag = null;
      tagDetail = null;
      categoryTarget = null;
      data = await themesApi.list();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo eliminar la etiqueta';
    } finally {
      deleting = false;
    }
  }

  async function sync(): Promise<void> {
    syncing = true;
    error = null;
    success = null;

    try {
      const result = await themesApi.sync();
      data = await themesApi.list();
      success = `Categorías sincronizadas: ${result.linkedBooks} libros, ${result.mappedTags} etiquetas y ${result.categories} categorías.`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron sincronizar las categorías';
    } finally {
      syncing = false;
    }
  }

  async function assign(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const formData = new FormData(form);
    const tag = String(formData.get('tagId') ?? '');
    const category = String(formData.get('categoryId') ?? '');

    if (!tag || !category) {
      return;
    }

    assigning = tag;
    error = null;
    success = null;

    try {
      data = await themesApi.assignMapping(tag, category);
      success = 'Etiqueta asignada y libros reclasificados.';
      form.reset();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo asignar la etiqueta';
    } finally {
      assigning = null;
    }
  }

  function handleCategoryCreated(result: ThemesAdminResponse, categoryName: string): void {
    data = result;
    success = `Categoría «${categoryName}» creada.`;
    activeTab = 'categories';
    createOpen = false;
  }
</script>

<svelte:head>
  <title>Categorías · Administración · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Categorías</h1>
    <p class="muted">Gestiona las categorías y clasifica las etiquetas de la biblioteca.</p>
  </div>
  <div class="head-links">
    <button class="btn" type="button" onclick={() => (createOpen = true)} disabled={loading}>
      <Icon name="plus" size={16} />
      Nueva categoría
    </button>
    <button class="btn btn-ghost" type="button" onclick={sync} disabled={syncing || loading}>
      <Icon name="refresh" size={16} />
      {syncing ? 'Sincronizando…' : 'Reclasificar biblioteca'}
    </button>
  </div>
</section>

{#if error}
  <p class="error" role="alert">{error}</p>
{/if}
{#if success}
  <p class="badge ok" role="status" aria-live="polite">{success}</p>
{/if}

{#if loading}
  <p class="muted">Cargando categorías…</p>
{:else if data}
  <div class="admin-grid admin-tabs">
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={activeTab === 'categories'}
      onclick={() => (activeTab = 'categories')}
    >
      <span class="admin-tab-title">Categorías</span>
      <span class="admin-stat">{data.categories.length}</span>
      <span class="muted">categorías creadas.</span>
    </button>
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={activeTab === 'classified'}
      onclick={() => (activeTab = 'classified')}
    >
      <span class="admin-tab-title">Etiquetas clasificadas</span>
      <span class="admin-stat">{data.mappedTags}</span>
      <span class="muted">de {data.totalTags} etiquetas.</span>
    </button>
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={activeTab === 'pending'}
      onclick={() => (activeTab = 'pending')}
    >
      <span class="admin-tab-title">Etiquetas pendientes</span>
      <span class="admin-stat">{data.unmappedTags.length}</span>
      <span class="muted">sin categoría asignada.</span>
    </button>
  </div>

  {#if activeTab === 'categories'}
    <section class="section">
      <h2>Categorías</h2>
      <p class="muted">Categorías disponibles en la biblioteca.</p>

      {#if data.categories.length === 0}
        <p class="empty">Todavía no hay categorías. Crea una para empezar.</p>
      {:else}
        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>Categoría</th>
                <th>Código</th>
                <th>Libros</th>
                <th>Etiquetas</th>
              </tr>
            </thead>
            <tbody>
              {#each data.categories as category (category.id)}
                <tr>
                  <td>
                    <span class="theme-table-name">
                      <Icon name={themeIcon(category)} size={17} />
                      <strong>{category.name}</strong>
                    </span>
                  </td>
                  <td>{category.code ?? '—'}</td>
                  <td>
                    <button
                      class="book-count-button"
                      type="button"
                      aria-label={`Ver libros de ${category.name}`}
                      onclick={() => openCategory(category, 'books')}
                    >
                      {category.bookCount}
                    </button>
                  </td>
                  <td>
                    <button
                      class="book-count-button"
                      type="button"
                      aria-label={`Ver etiquetas de ${category.name}`}
                      onclick={() => openCategory(category, 'tags')}
                    >
                      {category.tagCount}
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {:else if activeTab === 'classified'}
    <section class="section">
      <h2>Etiquetas clasificadas</h2>
      <p class="muted">Etiquetas que ya están asignadas a una categoría.</p>

      {#if data.classifiedTags.length === 0}
        <p class="empty">Todavía no hay etiquetas clasificadas.</p>
      {:else}
        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>Etiqueta</th>
                <th>Categoría</th>
                <th>Libros</th>
              </tr>
            </thead>
            <tbody>
              {#each data.classifiedTags as tag (tag.id)}
                <tr>
                  <td>
                    <strong>{tag.name}</strong>
                    <span class="muted block">{tag.slug}</span>
                  </td>
                  <td>{tag.categoryName}</td>
                  <td>
                    <button
                      class="book-count-button"
                      type="button"
                      aria-label={`Ver libros con ${tag.name}`}
                      onclick={() => viewBooks(tag)}
                    >
                      {tag.bookCount}
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {:else}
    {#if deleteTarget}
      <section class="panel tag-delete-panel">
        <h2>Eliminar «{deleteTarget.name}»</h2>
        <p>
          Se eliminará de la base de datos y se regenerarán los metadatos extraídos de
          {deleteTarget.bookCount}
          {deleteTarget.bookCount === 1 ? 'libro' : 'libros'}. Esta acción no se puede deshacer.
        </p>
        <label class="checkbox-row">
          <input type="checkbox" bind:checked={cleanEpubs} />
          <span>Quitar también de los archivos EPUB</span>
        </label>
        {#if cleanEpubs}
          <p class="muted">
            Se guardará una copia de cada EPUB en la carpeta de backups antes de modificarlo.
          </p>
        {/if}
        <div class="actions">
          <button class="btn btn-danger" type="button" onclick={confirmDelete} disabled={deleting}>
            {deleting ? 'Eliminando…' : 'Eliminar etiqueta'}
          </button>
          <button class="btn btn-ghost" type="button" onclick={cancelDelete} disabled={deleting}>
            Cancelar
          </button>
        </div>
      </section>
    {/if}

    {#if deletion}
      <section class="panel tag-detail-panel">
        <h2>Resultado de la eliminación</h2>
        <p>
          Libros: {deletion.bookCount} · EPUB actualizados: {deletion.epubsUpdated} · Omitidos:
          {deletion.epubsSkipped} · Sidecars actualizados: {deletion.sidecarsUpdated}
        </p>
        {#if deletion.backupDir}
          <p class="muted">Copias de seguridad: <code>{deletion.backupDir}</code></p>
        {/if}
        {#if deletion.failures.length > 0}
          <h3>Fallos</h3>
          <ul class="tag-failures">
            {#each deletion.failures as failure, index (index)}
              <li>
                <strong>{STAGE_LABELS[failure.stage]}</strong>
                {#if failure.title}
                  · {failure.title}
                {/if}
                : {failure.message}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}

    <section class="section">
      <h2>Etiquetas pendientes</h2>
      <p class="muted">
        Cuando llegue una etiqueta nueva, asígnala a una categoría existente o crea una categoría
        nueva.
      </p>

      {#if data.unmappedTags.length === 0}
        <p class="empty">Todas las etiquetas están clasificadas.</p>
      {:else}
        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>Etiqueta</th>
                <th>Libros</th>
                <th>Categoría</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {#each data.unmappedTags as tag (tag.id)}
                <tr>
                  <td>
                    <strong>{tag.name}</strong>
                    <span class="muted block">{tag.slug}</span>
                  </td>
                  <td>
                    <button
                      class="book-count-button"
                      type="button"
                      aria-label={`Ver libros con ${tag.name}`}
                      onclick={() => viewBooks(tag)}
                    >
                      {tag.bookCount}
                    </button>
                  </td>
                  <td>
                    <form class="inline-form" onsubmit={assign}>
                      <input type="hidden" name="tagId" value={tag.id} />
                      <select name="categoryId" aria-label={`Categoría para ${tag.name}`} required>
                        <option value="">Elegir categoría…</option>
                        {#each assignableCategories as category (category.id)}
                          <option value={category.id}>{category.name}</option>
                        {/each}
                      </select>
                      <button class="btn btn-ghost" type="submit" disabled={assigning === tag.id}>
                        {assigning === tag.id ? 'Asignando…' : 'Asignar'}
                      </button>
                    </form>
                  </td>
                  <td>
                    <div class="row-actions">
                      <button class="btn btn-danger" type="button" onclick={() => openDelete(tag)}>
                        Eliminar
                      </button>
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {/if}
{/if}

<CreateCategoryModal
  open={createOpen}
  tags={data?.unmappedTags ?? []}
  onclose={() => (createOpen = false)}
  oncreated={handleCategoryCreated}
/>

<TagBooksModal
  tag={booksTag}
  detail={tagDetail}
  loading={booksLoading}
  error={booksError}
  onclose={() => (booksTag = null)}
/>

<CategoryDetailModal
  category={categoryTarget}
  detail={categoryDetail}
  loading={categoryLoading}
  error={categoryError}
  initialTab={categoryInitialTab}
  onclose={() => (categoryTarget = null)}
/>

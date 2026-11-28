<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { AuthorSummaryWithCount, BookDetail } from '@alejandria/shared';
  import { catalogApi } from '$lib/api/catalog';
  import { curationApi, type BookAuthorPayload } from '$lib/api/curation';
  import { askConfirm } from '$lib/stores/confirm.svelte';

  type AuthorRole = NonNullable<BookAuthorPayload['role']>;

  interface AuthorRow {
    key: string;
    authorId?: string;
    name: string;
    role: AuthorRole;
  }

  const ROLES: Array<{ value: AuthorRole; label: string }> = [
    { value: 'AUTHOR', label: 'Autor' },
    { value: 'TRANSLATOR', label: 'Traductor' },
    { value: 'ILLUSTRATOR', label: 'Ilustrador' },
    { value: 'EDITOR', label: 'Editor' },
  ];

  let book = $state<BookDetail | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let savingMeta = $state(false);
  let savingAuthors = $state(false);

  let title = $state('');
  let subtitle = $state('');
  let isbn13 = $state('');
  let language = $state('');
  let publisher = $state('');
  let publishedDate = $state('');
  let pageCount = $state<string | number>('');
  let seriesName = $state('');
  let seriesIndex = $state<string | number>('');
  let description = $state('');

  let authors = $state<AuthorRow[]>([]);
  let authorSearch = $state('');
  let authorResults = $state<AuthorSummaryWithCount[]>([]);
  let newAuthorName = $state('');
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  let nextKey = 0;

  onMount(() => {
    void load();
  });

  async function load(): Promise<void> {
    const id = page.params.id;
    if (!id) return;

    loading = true;
    error = null;

    try {
      const detail = await catalogApi.book(id);
      book = detail;
      title = detail.title;
      subtitle = detail.subtitle ?? '';
      isbn13 = detail.isbn13 ?? '';
      language = detail.language ?? '';
      publisher = detail.publisher ?? '';
      publishedDate = detail.publishedDate ? detail.publishedDate.slice(0, 10) : '';
      pageCount = detail.pageCount != null ? String(detail.pageCount) : '';
      seriesName = detail.series?.name ?? '';
      seriesIndex = detail.series?.index != null ? String(detail.series.index) : '';
      description = detail.description ?? '';
      authors = detail.authors.map((entry) => ({
        key: entry.author.id,
        authorId: entry.author.id,
        name: entry.author.name,
        role: entry.role,
      }));
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo cargar el libro';
    } finally {
      loading = false;
    }
  }

  async function saveMetadata(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const id = page.params.id;
    if (!id) return;

    error = null;
    success = null;

    const pages = pageCount === '' ? null : Number(pageCount);
    const index = seriesIndex === '' ? null : Number(seriesIndex);
    if (
      (pages !== null && !Number.isFinite(pages)) ||
      (index !== null && !Number.isFinite(index))
    ) {
      error = 'Páginas y número de serie deben ser numéricos';
      return;
    }

    if (
      !(await askConfirm({
        title: 'Guardar metadatos',
        message: 'Se actualizará la ficha del libro y se regenerarán sus sidecars.',
        details: [
          'Se sobrescribirá metadata.opf en la carpeta del libro.',
          'Si falta cover.jpg, puede generarse desde la portada guardada.',
          'El EPUB y la carpeta no se modifican.',
          'Cambiar el título no renombra la carpeta.',
        ],
        confirmLabel: 'Guardar metadatos',
      }))
    ) {
      return;
    }

    savingMeta = true;

    try {
      await curationApi.updateBook(id, {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        isbn13: isbn13.trim() || null,
        language: language.trim() || null,
        publisher: publisher.trim() || null,
        publishedDate: publishedDate || null,
        pageCount: pages,
        seriesName: seriesName.trim() || null,
        seriesIndex: index,
        description: description.trim() || null,
      });

      success = 'Metadatos guardados y sidecars actualizados.';
      await load();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron guardar los metadatos';
    } finally {
      savingMeta = false;
    }
  }

  async function saveAuthors(): Promise<void> {
    const id = page.params.id;
    if (!id) return;

    if (authors.length === 0) {
      error = 'Debe haber al menos un autor';
      return;
    }

    error = null;
    success = null;

    if (
      !(await askConfirm({
        title: 'Guardar autores',
        message: 'Se actualizarán los autores y se regenerarán los sidecars del libro.',
        details: [
          'Se sobrescribirá metadata.opf en la carpeta del libro.',
          'Si falta cover.jpg, puede generarse desde la portada guardada.',
          'El EPUB y la carpeta no se modifican.',
        ],
        confirmLabel: 'Guardar autores',
      }))
    ) {
      return;
    }

    savingAuthors = true;

    try {
      await curationApi.updateBookAuthors(
        id,
        authors.map((entry, index) => ({
          authorId: entry.authorId,
          name: entry.authorId ? undefined : entry.name,
          role: entry.role,
          position: index,
        })),
      );

      success = 'Autores actualizados y sidecars regenerados.';
      await load();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron guardar los autores';
    } finally {
      savingAuthors = false;
    }
  }

  function removeAuthor(index: number): void {
    authors = authors.filter((_, current) => current !== index);
  }

  function scheduleAuthorSearch(): void {
    if (searchTimer) clearTimeout(searchTimer);
    const term = authorSearch.trim();
    if (!term) {
      authorResults = [];
      return;
    }

    searchTimer = setTimeout(() => {
      void catalogApi
        .authors({ search: term, limit: 10 })
        .then((result) => {
          authorResults = result.items;
        })
        .catch(() => {
          authorResults = [];
        });
    }, 300);
  }

  function addExisting(author: AuthorSummaryWithCount): void {
    if (!authors.some((entry) => entry.authorId === author.id)) {
      authors = [
        ...authors,
        {
          key: author.id,
          authorId: author.id,
          name: author.name,
          role: 'AUTHOR',
        },
      ];
    }
    authorSearch = '';
    authorResults = [];
  }

  function addNew(): void {
    const name = newAuthorName.trim();
    if (!name) return;

    nextKey += 1;
    authors = [...authors, { key: `new-${nextKey}`, name, role: 'AUTHOR' }];
    newAuthorName = '';
  }
</script>

<svelte:head>
  <title>{book ? `${book.title} · Editar` : 'Editar libro'} · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>{book ? book.title : 'Editar libro'}</h1>
    <p class="muted">Corrige metadatos y autores. Los sidecars se actualizan al guardar.</p>
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/admin/calidad">Calidad de datos</a>
    <a class="btn btn-ghost" href={`/books/${page.params.id}`}>Ver ficha</a>
  </div>
</section>

{#if success}
  <p class="badge ok">{success}</p>
{/if}
{#if error}
  <p class="error">{error}</p>
{/if}

{#if loading && !book}
  <p class="muted">Cargando…</p>
{:else if book}
  <form class="form panel" onsubmit={saveMetadata}>
    <div class="form-grid">
      <label class="full">Título <input bind:value={title} required /></label>
      <label class="full">Subtítulo <input bind:value={subtitle} /></label>
      <label>ISBN <input bind:value={isbn13} /></label>
      <label>Idioma <input bind:value={language} /></label>
      <label>Editorial <input bind:value={publisher} /></label>
      <label>Fecha <input type="date" bind:value={publishedDate} /></label>
      <label>Páginas <input type="number" min="0" bind:value={pageCount} /></label>
      <label>Serie <input bind:value={seriesName} /></label>
      <label>Nº serie <input type="number" step="0.01" bind:value={seriesIndex} /></label>
      <label class="full">Descripción <textarea bind:value={description} rows="5"></textarea></label
      >
    </div>

    <div class="actions">
      <button class="btn" type="submit" disabled={savingMeta}>
        {savingMeta ? 'Guardando…' : 'Guardar metadatos'}
      </button>
    </div>

    <p class="muted">Cambiar el título no renombra la carpeta. Ejecuta la normalización después.</p>
  </form>

  <section class="section">
    <h2>Autores</h2>

    <ul class="author-editor">
      {#each authors as entry, index (entry.key)}
        <li>
          {#if entry.authorId}
            <span>{entry.name}</span>
          {:else}
            <input bind:value={entry.name} placeholder="Nombre del autor" />
          {/if}

          <select bind:value={entry.role} aria-label="Rol">
            {#each ROLES as role (role.value)}
              <option value={role.value}>{role.label}</option>
            {/each}
          </select>

          <button class="chip chip-clear" type="button" onclick={() => removeAuthor(index)}>
            Quitar
          </button>
        </li>
      {/each}
    </ul>

    <div class="form-grid">
      <div>
        <label>
          Añadir autor existente
          <input bind:value={authorSearch} oninput={scheduleAuthorSearch} placeholder="Buscar…" />
        </label>

        {#if authorResults.length > 0}
          <ul class="entity-list">
            {#each authorResults as result (result.id)}
              <li>
                <span>{result.name}</span>
                <button class="chip" type="button" onclick={() => addExisting(result)}>
                  Añadir
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <form
        class="form"
        onsubmit={(event) => {
          event.preventDefault();
          addNew();
        }}
      >
        <label>Nuevo autor <input bind:value={newAuthorName} placeholder="Nombre completo" /></label
        >
        <button class="btn btn-ghost" type="submit">Añadir nuevo</button>
      </form>
    </div>

    <div class="actions">
      <button class="btn" type="button" onclick={() => void saveAuthors()} disabled={savingAuthors}>
        {savingAuthors ? 'Guardando…' : 'Guardar autores'}
      </button>
    </div>
  </section>
{/if}

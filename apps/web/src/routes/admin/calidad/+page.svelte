<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type {
    AuthorIssuesResponse,
    BookIssueItem,
    BookIssueKind,
    BookIssuesResponse,
    IsbnCandidate,
  } from '@alejandria/shared';
  import { curationApi } from '$lib/api/curation';
  import AuthorEditModal from '$lib/components/AuthorEditModal.svelte';
  import AuthorIssueGroup from '$lib/components/AuthorIssueGroup.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import IsbnLookupModal from '$lib/components/IsbnLookupModal.svelte';

  type Tab = 'authors' | 'books' | 'imports';
  type AuthorSection = 'variants' | 'combined';

  const BOOK_ISSUE_KINDS: BookIssueKind[] = [
    'missing-cover',
    'missing-isbn',
    'missing-description',
    'multiple-authors',
    'combined-author',
    'non-canonical-path',
  ];

  let tab = $state<Tab>('authors');
  let requestedBookKind = $state<BookIssueKind | null>(null);
  let authorSection = $state<AuthorSection>('variants');
  let bookKind = $state<BookIssueKind | null>(null);
  let authorIssues = $state<AuthorIssuesResponse | null>(null);
  let bookIssues = $state<BookIssuesResponse | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let isbnTarget = $state<BookIssueItem | null>(null);
  let authorEditId = $state<string | null>(null);

  const authorCount = $derived(
    (authorIssues?.variants.length ?? 0) + (authorIssues?.combined.length ?? 0),
  );
  const bookGroups = $derived(bookIssues?.groups ?? []);
  const bookCount = $derived(bookGroups.reduce((total, group) => total + group.count, 0));
  const importCount = $derived(bookIssues?.failedImports.length ?? 0);
  const activeBookGroup = $derived(
    bookGroups.find((group) => group.kind === bookKind) ?? bookGroups[0] ?? null,
  );
  const visibleAuthorGroups = $derived(
    authorSection === 'variants' ? (authorIssues?.variants ?? []) : (authorIssues?.combined ?? []),
  );
  const allClear = $derived(
    Boolean(authorIssues || bookIssues) &&
      authorCount === 0 &&
      bookCount === 0 &&
      importCount === 0,
  );

  $effect(() => {
    if (bookGroups.length === 0) {
      bookKind = null;
      return;
    }
    if (!bookGroups.some((group) => group.kind === bookKind)) {
      bookKind = bookGroups[0].kind;
    }
  });

  $effect(() => {
    const variants = authorIssues?.variants.length ?? 0;
    const combined = authorIssues?.combined.length ?? 0;
    if (authorSection === 'variants' && variants === 0 && combined > 0) {
      authorSection = 'combined';
    } else if (authorSection === 'combined' && combined === 0 && variants > 0) {
      authorSection = 'variants';
    }
  });

  onMount(() => {
    const params = page.url.searchParams;
    const requestedTab = params.get('tab');
    const requestedSection = params.get('section');
    const requestedIssue = params.get('issue');

    if (requestedTab === 'authors' || requestedTab === 'books' || requestedTab === 'imports') {
      tab = requestedTab;
    }
    if (requestedSection === 'variants' || requestedSection === 'combined') {
      authorSection = requestedSection;
    }
    if (requestedIssue && BOOK_ISSUE_KINDS.includes(requestedIssue as BookIssueKind)) {
      tab = 'books';
      requestedBookKind = requestedIssue as BookIssueKind;
    }

    void load();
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

      if (requestedBookKind && books.groups.some((group) => group.kind === requestedBookKind)) {
        bookKind = requestedBookKind;
      }
      requestedBookKind = null;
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

  function handleIsbnApplied(candidate: IsbnCandidate): void {
    const title = isbnTarget?.title ?? 'libro';
    success = `ISBN ${candidate.isbn13} asignado a «${title}».`;
    isbnTarget = null;
    void load();
  }
</script>

<svelte:head>
  <title>Calidad de datos · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Calidad de datos</h1>
    <p class="muted">
      Autores, libros e importaciones que requieren revisión. Lo que ya está resuelto desaparece de
      aquí.
    </p>
  </div>
  <div class="head-links">
    <button class="btn btn-ghost" type="button" onclick={() => void load()} disabled={loading}>
      <Icon name="refresh" size={16} />
      {loading ? 'Recargando…' : 'Recargar'}
    </button>
  </div>
</section>

{#if success}
  <p class="badge ok">{success}</p>
{/if}

{#if error}
  <p class="error">{error}</p>
{/if}

{#if loading && !authorIssues && !bookIssues}
  <p class="muted">Analizando…</p>
{:else if authorIssues || bookIssues}
  <div class="admin-grid admin-tabs">
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={tab === 'authors'}
      onclick={() => (tab = 'authors')}
    >
      <span class="admin-tab-title">Autores</span>
      <span class="admin-stat">{authorCount}</span>
      <span class="muted">grupos por revisar.</span>
    </button>
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={tab === 'books'}
      onclick={() => (tab = 'books')}
    >
      <span class="admin-tab-title">Libros</span>
      <span class="admin-stat">{bookCount}</span>
      <span class="muted">incidencias detectadas.</span>
    </button>
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={tab === 'imports'}
      onclick={() => (tab = 'imports')}
    >
      <span class="admin-tab-title">Importaciones</span>
      <span class="admin-stat">{importCount}</span>
      <span class="muted">fallos pendientes.</span>
    </button>
  </div>

  {#if allClear}
    <p class="empty">No hay incidencias pendientes.</p>
  {/if}

  {#if tab === 'authors' && authorIssues}
    <div class="filters admin-subfilters" role="group" aria-label="Tipo de incidencia de autor">
      <button
        class="chip"
        class:active={authorSection === 'variants'}
        type="button"
        aria-pressed={authorSection === 'variants'}
        onclick={() => (authorSection = 'variants')}
      >
        Variantes ({authorIssues.variants.length})
      </button>
      <button
        class="chip"
        class:active={authorSection === 'combined'}
        type="button"
        aria-pressed={authorSection === 'combined'}
        onclick={() => (authorSection = 'combined')}
      >
        Nombres combinados ({authorIssues.combined.length})
      </button>
    </div>

    <section class="section">
      <h2>
        {authorSection === 'variants' ? 'Variantes de autor' : 'Nombres combinados'}
        ({visibleAuthorGroups.length})
      </h2>
      {#if visibleAuthorGroups.length === 0}
        <p class="muted">
          {authorSection === 'variants'
            ? 'Sin variantes detectadas.'
            : 'Sin nombres combinados detectados.'}
        </p>
      {/if}
      {#each visibleAuthorGroups as group (group.key)}
        <AuthorIssueGroup
          {group}
          onmerge={merge}
          onrename={rename}
          onedit={(id) => (authorEditId = id)}
        />
      {/each}
    </section>
  {:else if tab === 'books' && bookIssues}
    {#if bookGroups.length === 0}
      <p class="empty">Sin incidencias de libros.</p>
    {:else}
      <div class="filters admin-subfilters" role="group" aria-label="Tipo de incidencia de libro">
        {#each bookGroups as group (group.kind)}
          <button
            class="chip"
            class:active={activeBookGroup?.kind === group.kind}
            type="button"
            aria-pressed={activeBookGroup?.kind === group.kind}
            onclick={() => (bookKind = group.kind)}
          >
            {group.label} ({group.count})
          </button>
        {/each}
      </div>

      {#if activeBookGroup}
        <section class="section">
          <h2>{activeBookGroup.label} ({activeBookGroup.count})</h2>
          <ul class="entity-list">
            {#each activeBookGroup.items as item (item.id)}
              <li class="issue-book-row">
                <div class="issue-book-main">
                  <a href={`/admin/calidad/libros/${item.id}`}>{item.title}</a>
                  <span class="muted">
                    {item.authors.map((author) => author.name).join(', ')}{#if item.detail}
                      · {item.detail}{/if}
                  </span>
                </div>
                {#if activeBookGroup.kind === 'missing-isbn'}
                  <button
                    class="btn btn-ghost issue-isbn-button"
                    type="button"
                    onclick={() => (isbnTarget = item)}
                  >
                    <Icon name="search" size={14} />
                    Buscar ISBN
                  </button>
                {/if}
              </li>
            {/each}
          </ul>
          {#if activeBookGroup.count > activeBookGroup.items.length}
            <p class="muted">
              Mostrando {activeBookGroup.items.length} de {activeBookGroup.count}.
            </p>
          {/if}
        </section>
      {/if}
    {/if}
  {:else if tab === 'imports' && bookIssues}
    <section class="section">
      <h2>Importaciones pendientes ({importCount})</h2>
      <p class="muted">
        Solo se listan fallos cuyo fichero sigue presente y no está ya en la biblioteca.
      </p>
      {#if bookIssues.failedImports.length === 0}
        <p class="empty">No hay importaciones pendientes.</p>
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
    </section>
  {/if}
{:else}
  <p class="muted">No se pudieron cargar las incidencias.</p>
{/if}

{#if isbnTarget}
  <IsbnLookupModal
    book={isbnTarget}
    onclose={() => (isbnTarget = null)}
    onapplied={handleIsbnApplied}
  />
{/if}

<AuthorEditModal
  authorId={authorEditId}
  onclose={() => (authorEditId = null)}
  onsaved={() => {
    authorEditId = null;
    success = 'Autor actualizado.';
    void load();
  }}
/>

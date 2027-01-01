<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type {
    AuthorIssuesResponse,
    BookIssueItem,
    BookIssueKind,
    BookIssuesResponse,
    IsbnCandidate,
    LanguageCheckState,
    SeriesIssuesResponse,
  } from '@alejandria/shared';
  import { curationApi } from '#lib/api/curation.js';
  import AuthorEditModal from '#lib/components/AuthorEditModal.svelte';
  import AuthorIssueGroup from '#lib/components/AuthorIssueGroup.svelte';
  import BookEditModal from '#lib/components/BookEditModal.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import IsbnLookupModal from '#lib/components/IsbnLookupModal.svelte';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';
  import { languageLabel, languageName } from '#lib/language.js';

  type Tab = 'authors' | 'books' | 'series' | 'imports';

  const BOOK_ISSUE_KINDS: BookIssueKind[] = [
    'missing-cover',
    'missing-isbn',
    'missing-description',
    'language-mismatch',
    'multiple-authors',
    'combined-author',
    'non-canonical-path',
  ];

  let tab = $state<Tab>('authors');
  let requestedBookKind = $state<BookIssueKind | null>(null);
  let bookKind = $state<BookIssueKind | null>(null);
  let authorIssues = $state<AuthorIssuesResponse | null>(null);
  let bookIssues = $state<BookIssuesResponse | null>(null);
  let seriesIssues = $state<SeriesIssuesResponse | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let isbnTarget = $state<BookIssueItem | null>(null);
  let authorEditId = $state<string | null>(null);
  let bookEditId = $state<string | null>(null);
  let languageCheck = $state<LanguageCheckState | null>(null);
  let languageCheckError = $state<string | null>(null);
  let languageFixing = $state<string | null>(null);
  let bookMessage = $state<{ kind: 'ok' | 'error'; text: string } | null>(null);
  let bookStatusEl = $state<HTMLElement | null>(null);
  let languagePollTimer: ReturnType<typeof setTimeout> | undefined;

  const authorCount = $derived(
    (authorIssues?.variants.length ?? 0) + (authorIssues?.combined.length ?? 0),
  );
  const bookGroups = $derived(bookIssues?.groups ?? []);
  const bookCount = $derived(bookGroups.reduce((total, group) => total + group.count, 0));
  const seriesGapCount = $derived(seriesIssues?.gaps.length ?? 0);
  const importCount = $derived(bookIssues?.failedImports.length ?? 0);
  const activeBookGroup = $derived(
    bookGroups.find((group) => group.kind === bookKind) ?? bookGroups[0] ?? null,
  );
  const allClear = $derived(
    Boolean(authorIssues || bookIssues || seriesIssues) &&
      authorCount === 0 &&
      bookCount === 0 &&
      seriesGapCount === 0 &&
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

  onMount(() => {
    const params = page.url.searchParams;
    const requestedTab = params.get('tab');
    const requestedIssue = params.get('issue');
    const deleted = params.get('deleted');

    if (deleted) {
      success = `Libro «${deleted}» eliminado de la biblioteca.`;
    }

    if (
      requestedTab === 'authors' ||
      requestedTab === 'books' ||
      requestedTab === 'series' ||
      requestedTab === 'imports'
    ) {
      tab = requestedTab;
    }
    if (requestedIssue && BOOK_ISSUE_KINDS.includes(requestedIssue as BookIssueKind)) {
      tab = 'books';
      requestedBookKind = requestedIssue as BookIssueKind;
    }

    void load();
    void refreshLanguageCheck();
  });

  onDestroy(() => {
    if (languagePollTimer) clearTimeout(languagePollTimer);
  });

  $effect(() => {
    if (!bookMessage) return;
    void tick().then(() => bookStatusEl?.scrollIntoView({ block: 'nearest' }));
  });

  function updateUrl(nextTab: Tab, nextBookKind: BookIssueKind | null): void {
    const params = new URLSearchParams();
    if (nextTab !== 'authors') {
      params.set('tab', nextTab);
    }
    if (nextTab === 'books' && nextBookKind) {
      params.set('issue', nextBookKind);
    }

    const query = params.toString();
    void goto(query ? `/admin/calidad?${query}` : '/admin/calidad', {
      replace: true,
      reset: false,
    });
  }

  function setTab(nextTab: Tab): void {
    tab = nextTab;
    if (nextTab !== 'books') {
      bookKind = null;
    }
    updateUrl(nextTab, bookKind);
  }

  function setBookKind(nextKind: BookIssueKind): void {
    bookKind = nextKind;
    updateUrl('books', nextKind);
  }

  function openBookEdit(event: MouseEvent, id: string): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }

    event.preventDefault();
    bookEditId = id;
  }

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      const [authors, books, series] = await Promise.all([
        curationApi.authorIssues(),
        curationApi.bookIssues(),
        curationApi.seriesIssues(),
      ]);
      authorIssues = authors;
      bookIssues = books;
      seriesIssues = series;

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

  async function refreshLanguageCheck(loadOnFinish = false): Promise<void> {
    const wasRunning = Boolean(languageCheck?.running);
    try {
      languageCheck = await curationApi.languageCheckState();
    } catch {
      // El estado del análisis de idiomas no es crítico para el resto de la pantalla.
    }

    if (loadOnFinish && wasRunning && languageCheck && !languageCheck.running) {
      success = 'Análisis de idiomas completado.';
      await load();
    }
    scheduleLanguagePoll();
  }

  function scheduleLanguagePoll(): void {
    if (languagePollTimer) clearTimeout(languagePollTimer);
    if (languageCheck?.running) {
      languagePollTimer = setTimeout(() => {
        void refreshLanguageCheck(true);
      }, 1500);
    }
  }

  async function startLanguageCheck(): Promise<void> {
    languageCheckError = null;
    try {
      languageCheck = await curationApi.scanLanguages();
      scheduleLanguagePoll();
    } catch (cause) {
      languageCheckError =
        cause instanceof Error ? cause.message : 'No se pudo iniciar el análisis de idiomas';
    }
  }

  function formatDateTime(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  }

  function formatNumberRanges(values: number[]): string {
    if (values.length === 0) return '—';
    const parts: string[] = [];
    let start = values[0];
    let previous = values[0];
    for (const [index, value] of values.entries()) {
      if (index === 0) continue;
      if (value === previous + 1) {
        previous = value;
        continue;
      }
      parts.push(start === previous ? String(start) : `${start}–${previous}`);
      start = value;
      previous = value;
    }
    parts.push(start === previous ? String(start) : `${start}–${previous}`);
    return parts.join(', ');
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

  async function fixLanguage(item: BookIssueItem): Promise<void> {
    const suggested = item.suggestedLanguage;
    if (!suggested || languageFixing) return;

    const source =
      item.suggestedLanguageSource === 'detected'
        ? 'detectado en el contenido'
        : 'declarado en el EPUB';
    const current = languageLabel(item.language);
    const proposed = languageLabel(suggested);

    if (
      !(await askConfirm({
        title: 'Corregir idioma',
        message: `¿Aplicar ${proposed} a «${item.title}»?`,
        details: [
          `Idioma actual: ${current}`,
          `Idioma propuesto (${source}): ${proposed}`,
          'Se actualizará el idioma del libro y se regenerará metadata.opf.',
          'El EPUB no se modifica.',
        ],
        confirmLabel: 'Aplicar idioma',
      }))
    ) {
      return;
    }

    languageFixing = item.id;
    bookMessage = null;
    try {
      await curationApi.updateBook(item.id, { language: suggested });
      bookMessage = {
        kind: 'ok',
        text: `Idioma de «${item.title}» actualizado a ${proposed}.`,
      };
      await load();
    } catch (cause) {
      bookMessage = {
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'No se pudo actualizar el idioma',
      };
    } finally {
      languageFixing = null;
    }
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
    <a class="btn btn-ghost" href="/admin/config?tab=mantenimiento#normalizar-estructura">
      <Icon name="folder" size={16} />
      Normalizar estructura
    </a>
    <button
      class="btn btn-ghost"
      type="button"
      onclick={() => void startLanguageCheck()}
      disabled={languageCheck?.running}
    >
      <Icon name="search" size={16} />
      {languageCheck?.running
        ? `Analizando idiomas (${languageCheck.processed}/${languageCheck.total})…`
        : 'Analizar idiomas'}
    </button>
    <button class="btn btn-ghost" type="button" onclick={() => void load()} disabled={loading}>
      <Icon name="refresh" size={16} />
      {loading ? 'Recargando…' : 'Recargar'}
    </button>
  </div>
</section>

{#if success}
  <p class="badge ok" role="status" aria-live="polite">{success}</p>
{/if}

{#if error}
  <p class="error" role="alert">{error}</p>
{/if}

{#if languageCheckError}
  <p class="error" role="alert">{languageCheckError}</p>
{/if}

{#if languageCheck}
  <p class="muted language-check-status">
    {#if languageCheck.running}
      Analizando idiomas: {languageCheck.processed} de {languageCheck.total} libros…
    {:else if languageCheck.finishedAt}
      Último análisis de idiomas: {formatDateTime(languageCheck.finishedAt)} · Comprobados:
      {languageCheck.checked} · No concluyentes: {languageCheck.inconclusive} · Diferencias:
      {languageCheck.mismatches}{#if languageCheck.failed}
        · Fallidos: {languageCheck.failed}{/if}
    {:else}
      Sin análisis de idiomas todavía.
    {/if}
  </p>
  {#if languageCheck.errors.length > 0}
    <details class="moves">
      <summary>Errores del análisis de idiomas ({languageCheck.errors.length})</summary>
      <ul class="move-list">
        {#each languageCheck.errors as message (message)}
          <li>{message}</li>
        {/each}
      </ul>
    </details>
  {/if}
{/if}

{#if loading && !authorIssues && !bookIssues && !seriesIssues}
  <p class="muted">Analizando…</p>
{:else if authorIssues || bookIssues || seriesIssues}
  <div class="admin-grid admin-tabs">
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={tab === 'authors'}
      onclick={() => setTab('authors')}
    >
      <span class="admin-tab-title">Autores</span>
      <span class="admin-stat">{authorCount}</span>
      <span class="muted">grupos por revisar.</span>
    </button>
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={tab === 'books'}
      onclick={() => setTab('books')}
    >
      <span class="admin-tab-title">Libros</span>
      <span class="admin-stat">{bookCount}</span>
      <span class="muted">incidencias detectadas.</span>
    </button>
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={tab === 'series'}
      onclick={() => setTab('series')}
    >
      <span class="admin-tab-title">Series</span>
      <span class="admin-stat">{seriesGapCount}</span>
      <span class="muted">con huecos de numeración.</span>
    </button>
    <button
      class="admin-card admin-tab"
      type="button"
      aria-pressed={tab === 'imports'}
      onclick={() => setTab('imports')}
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
    <section class="section">
      <h2>Variantes de autor ({authorIssues.variants.length})</h2>
      {#if authorIssues.variants.length === 0}
        <p class="muted">Sin variantes detectadas.</p>
      {/if}
      {#each authorIssues.variants as group (group.key)}
        <AuthorIssueGroup
          {group}
          onmerge={merge}
          onrename={rename}
          onedit={(id) => (authorEditId = id)}
        />
      {/each}
    </section>

    <section class="section">
      <h2>Nombres combinados ({authorIssues.combined.length})</h2>
      {#if authorIssues.combined.length === 0}
        <p class="muted">Sin nombres combinados detectados.</p>
      {/if}
      {#each authorIssues.combined as group (group.key)}
        <AuthorIssueGroup
          {group}
          onmerge={merge}
          onrename={rename}
          onedit={(id) => (authorEditId = id)}
        />
      {/each}
    </section>
  {:else if tab === 'books' && bookIssues}
    <section class="config-section-card quality-normalize-callout">
      <div class="config-section-head">
        <div class="config-section-title">
          <Icon name="folder" size={18} />
          <div>
            <h2>¿Rutas no canónicas o carpetas vacías?</h2>
            <p class="muted">
              Normalizar estructura mueve los EPUB y sidecars a <code>Autor/Título</code>, limpia
              carpetas vacías antiguas y permite revisar el resultado antes de aplicar. La edición
              de la ficha no mueve la carpeta del libro.
            </p>
          </div>
        </div>
        <a class="btn" href="/admin/config?tab=mantenimiento#normalizar-estructura">
          Abrir Normalizar estructura
        </a>
      </div>
    </section>

    {#if bookMessage}
      <p
        class={bookMessage.kind === 'ok' ? 'badge ok' : 'error'}
        role={bookMessage.kind === 'ok' ? 'status' : 'alert'}
        aria-live={bookMessage.kind === 'ok' ? 'polite' : undefined}
        bind:this={bookStatusEl}
      >
        {bookMessage.text}
      </p>
    {/if}

    {#if bookGroups.length === 0}
      <p class="empty">Sin incidencias de libros.</p>
    {:else}
      <ul class="admin-issue-list" aria-label="Tipos de incidencia de libro">
        {#each bookGroups as group (group.kind)}
          <li>
            <button
              class="admin-issue-link"
              class:active={activeBookGroup?.kind === group.kind}
              type="button"
              aria-pressed={activeBookGroup?.kind === group.kind}
              onclick={() => setBookKind(group.kind)}
            >
              <span>{group.label}</span>
              <span class="admin-issue-count">{group.count}</span>
              <Icon name="arrow-right" size={15} />
            </button>
          </li>
        {/each}
      </ul>

      {#if activeBookGroup}
        <section class="section">
          <h2>{activeBookGroup.label} ({activeBookGroup.count})</h2>
          {#if activeBookGroup.kind === 'non-canonical-path'}
            <p class="muted">
              Editar el libro solo corrige sus metadatos; para mover la carpeta a la ruta correcta
              usa <a href="/admin/config?tab=mantenimiento#normalizar-estructura">
                Normalizar estructura
              </a>.
            </p>
          {/if}
          <ul class="entity-list">
            {#each activeBookGroup.items as item (item.id)}
              <li class="issue-book-row">
                <div class="issue-book-main">
                  <a
                    href={`/admin/calidad/libros/${item.id}`}
                    onclick={(event) => openBookEdit(event, item.id)}
                  >
                    {item.title}
                  </a>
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
                {#if activeBookGroup.kind === 'language-mismatch' && item.suggestedLanguage}
                  <button
                    class="btn btn-ghost issue-isbn-button"
                    type="button"
                    onclick={() => void fixLanguage(item)}
                    disabled={Boolean(languageFixing)}
                  >
                    {languageFixing === item.id
                      ? 'Guardando…'
                      : item.suggestedLanguageSource === 'detected'
                        ? `Usar detectado (${languageName(item.suggestedLanguage)})`
                        : `Usar EPUB (${languageName(item.suggestedLanguage)})`}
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
  {:else if tab === 'series' && seriesIssues}
    <section class="section">
      <h2>Huecos de numeración ({seriesGapCount})</h2>
      <p class="muted">
        Series con números de volumen enteros que faltan entre el 1 y el último número presente.
      </p>
      {#if seriesIssues.gaps.length === 0}
        <p class="empty">Sin huecos de numeración detectados.</p>
      {:else}
        <ul class="entity-list">
          {#each seriesIssues.gaps as gap (gap.seriesId)}
            <li class="issue-book-row">
              <div class="issue-book-main">
                <a href={`/series/${gap.seriesId}`}>{gap.seriesName}</a>
                <span class="muted">
                  {gap.bookCount}
                  {gap.bookCount === 1 ? 'libro' : 'libros'} · Hasta el nº
                  {gap.maxIndex} · Presentes: {formatNumberRanges(gap.presentIndexes)}
                </span>
              </div>
              <span class="badge warn series-gap-missing">
                Faltan: {formatNumberRanges(gap.missingIndexes)}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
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

<BookEditModal
  bookId={bookEditId}
  onclose={() => (bookEditId = null)}
  oncoverchanged={() => void load()}
  onsaved={() => {
    bookEditId = null;
    success = 'Libro actualizado.';
    void load();
  }}
/>

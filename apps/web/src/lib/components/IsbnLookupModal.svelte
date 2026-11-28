<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { BookIssueItem, IsbnCandidate, IsbnCandidatesResponse } from '@alejandria/shared';
  import { curationApi } from '$lib/api/curation';
  import Icon from './Icon.svelte';

  let {
    book,
    onclose,
    onapplied,
  }: {
    book: BookIssueItem;
    onclose: () => void;
    onapplied: (candidate: IsbnCandidate) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let previousOverflow = '';
  let lookup = $state<IsbnCandidatesResponse | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let selectedIsbn = $state('');
  let applying = $state(false);
  let applyError = $state<string | null>(null);

  const selectedCandidate = $derived(
    lookup?.candidates.find((candidate) => candidate.isbn13 === selectedIsbn) ?? null,
  );
  const authorsLabel = $derived(
    book.authors.map((author) => author.name).join(', ') || 'No indicado',
  );
  const bookYear = $derived(
    book.publishedDate ? new Date(book.publishedDate).getUTCFullYear() : null,
  );

  onMount(() => {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    void loadCandidates();
  });

  onDestroy(() => {
    restoreBody();
  });

  async function loadCandidates(): Promise<void> {
    loading = true;
    error = null;

    try {
      lookup = await curationApi.isbnCandidates(book.id);
      selectedIsbn = lookup.candidates[0]?.isbn13 ?? '';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo consultar Open Library';
    } finally {
      loading = false;
    }
  }

  function close(): void {
    dialog?.close();
  }

  function handleClose(): void {
    restoreBody();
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

  async function apply(): Promise<void> {
    if (!selectedCandidate) return;

    applying = true;
    applyError = null;

    try {
      await curationApi.updateBook(book.id, { isbn13: selectedCandidate.isbn13 });
      onapplied(selectedCandidate);
    } catch (cause) {
      applyError = cause instanceof Error ? cause.message : 'No se pudo guardar el ISBN';
    } finally {
      applying = false;
    }
  }

  function candidateMeta(candidate: IsbnCandidate): string {
    return [
      candidate.publishers.join(', '),
      candidate.publishDate,
      languageLabel(candidate.language),
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function languageLabel(code: string | null): string | null {
    if (!code) return null;
    const labels: Record<string, string> = {
      es: 'Español',
      spa: 'Español',
      en: 'Inglés',
      eng: 'Inglés',
      fr: 'Francés',
      fre: 'Francés',
      fra: 'Francés',
      de: 'Alemán',
      ger: 'Alemán',
      deu: 'Alemán',
      it: 'Italiano',
      ita: 'Italiano',
      pt: 'Portugués',
      por: 'Portugués',
      ca: 'Catalán',
      cat: 'Catalán',
      gl: 'Gallego',
      glg: 'Gallego',
      ru: 'Ruso',
      rus: 'Ruso',
      ja: 'Japonés',
      jpn: 'Japonés',
      zh: 'Chino',
      chi: 'Chino',
      zho: 'Chino',
    };
    return labels[code] ?? code.toUpperCase();
  }
</script>

<dialog
  class="tag-books-dialog isbn-dialog"
  bind:this={dialog}
  aria-labelledby="isbn-dialog-title"
  onclose={handleClose}
  onclick={handleBackdrop}
>
  <div class="tag-dialog-bar">
    <div class="isbn-dialog-heading">
      <h2 id="isbn-dialog-title">Buscar ISBN</h2>
      <dl class="isbn-book-meta">
        <div>
          <dt>Título</dt>
          <dd>{book.title}</dd>
        </div>
        <div>
          <dt>Autor</dt>
          <dd>{authorsLabel}</dd>
        </div>
        <div>
          <dt>Idioma</dt>
          <dd>{languageLabel(book.language ?? null) ?? 'No indicado'}</dd>
        </div>
        <div>
          <dt>Año</dt>
          <dd>{bookYear ?? 'No indicado'}</dd>
        </div>
      </dl>
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={close}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body isbn-dialog-body">
    {#if loading}
      <p class="muted">Consultando Open Library…</p>
    {:else if error}
      <p class="error">{error}</p>
      <div class="actions">
        <button class="btn btn-ghost" type="button" onclick={() => void loadCandidates()}>
          Reintentar
        </button>
      </div>
    {:else if lookup && lookup.candidates.length === 0}
      <p class="empty">No se encontraron ISBN para este libro en Open Library.</p>
    {:else if lookup}
      <p class="muted isbn-dialog-intro">
        {lookup.candidates.length}
        {lookup.candidates.length === 1 ? 'candidato' : 'candidatos'} encontrados. Elige el ISBN que corresponda
        a esta edición.
      </p>

      <ul class="isbn-candidate-list" role="radiogroup" aria-label="ISBN encontrados">
        {#each lookup.candidates as candidate, index (candidate.isbn13)}
          <li class="isbn-candidate">
            <label
              class="isbn-candidate-label"
              class:selected={selectedIsbn === candidate.isbn13}
              for={`isbn-${index}`}
            >
              <input
                id={`isbn-${index}`}
                type="radio"
                name="isbn-candidate"
                bind:group={selectedIsbn}
                value={candidate.isbn13}
              />
              {#if candidate.coverUrl}
                <img
                  class="isbn-candidate-cover"
                  src={candidate.coverUrl}
                  alt=""
                  loading="lazy"
                  width="44"
                  height="62"
                />
              {:else}
                <span class="isbn-candidate-cover isbn-cover-placeholder" aria-hidden="true">
                  ISBN
                </span>
              {/if}
              <span class="isbn-candidate-info">
                <strong>{candidate.title}</strong>
                {#if candidate.editionTitle}
                  <span class="muted">Edición: {candidate.editionTitle}</span>
                {/if}
                {#if candidate.authors.length > 0}
                  <span class="muted">{candidate.authors.join(', ')}</span>
                {/if}
                <span class="isbn-candidate-meta">
                  ISBN-13: {candidate.isbn13}{#if candidate.convertedFromIsbn10 && candidate.isbn10}
                    · desde ISBN-10 {candidate.isbn10}{/if}
                </span>
                {#if candidateMeta(candidate)}
                  <span class="muted">{candidateMeta(candidate)}</span>
                {/if}
              </span>
            </label>
            <a
              class="isbn-candidate-link"
              href={candidate.openLibraryUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Library
            </a>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  {#if lookup && lookup.candidates.length > 0}
    <div class="isbn-dialog-footer">
      {#if applyError}
        <p class="error">{applyError}</p>
      {/if}
      <p class="muted isbn-sidecar-warning">
        Al aplicar el ISBN se actualizará metadata.opf; el EPUB no se modifica.
      </p>
      <div class="actions">
        <span class="muted isbn-selected-label">
          {selectedIsbn ? `ISBN seleccionado: ${selectedIsbn}` : 'Selecciona un ISBN'}
        </span>
        <button class="btn" type="button" onclick={apply} disabled={!selectedCandidate || applying}>
          {applying ? 'Guardando…' : 'Usar ISBN seleccionado'}
        </button>
        <button class="btn btn-ghost" type="button" onclick={close} disabled={applying}>
          Cancelar
        </button>
      </div>
    </div>
  {/if}
</dialog>

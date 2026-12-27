<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { IsbnCandidate, IsbnCandidatesResponse } from '@alejandria/shared';
  import { curationApi } from '#lib/api/curation.js';
  import CoverImage from './CoverImage.svelte';
  import Icon from './Icon.svelte';

  interface IsbnLookupBook {
    id: string;
    title: string;
    authors: Array<{ name: string }>;
    language?: string | null;
    publishedDate?: string | null;
    coverUrl?: string | null;
  }

  let {
    book,
    onclose,
    onapplied,
    onselect,
  }: {
    book: IsbnLookupBook;
    onclose: () => void;
    onapplied?: (candidate: IsbnCandidate) => void;
    onselect?: (candidate: IsbnCandidate) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let previousOverflow = '';
  let lookup = $state<IsbnCandidatesResponse | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let selectedIsbn = $state('');
  let applying = $state(false);
  let applyError = $state<string | null>(null);
  let providerFilter = $state('all');

  const providerOptions = $derived(
    [
      ...new Map(
        (lookup?.candidates ?? []).flatMap((candidate) =>
          candidate.sources.map((source) => [source.provider, source.providerLabel] as const),
        ),
      ).entries(),
    ].map(([id, label]) => ({ id, label })),
  );
  const visibleCandidates = $derived(
    !lookup
      ? []
      : providerFilter === 'all'
        ? lookup.candidates
        : lookup.candidates.filter((candidate) =>
            candidate.sources.some((source) => source.provider === providerFilter),
          ),
  );
  const selectedCandidate = $derived(
    visibleCandidates.find((candidate) => candidate.isbn13 === selectedIsbn) ?? null,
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
      providerFilter = 'all';
      selectedIsbn = lookup.candidates[0]?.isbn13 ?? '';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo consultar los proveedores';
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

    if (onselect) {
      onselect(selectedCandidate);
      return;
    }

    if (!onapplied) return;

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

  function selectProvider(provider: string): void {
    providerFilter = provider;
    const available =
      provider === 'all'
        ? (lookup?.candidates ?? [])
        : (lookup?.candidates ?? []).filter((candidate) =>
            candidate.sources.some((source) => source.provider === provider),
          );
    selectedIsbn = available[0]?.isbn13 ?? '';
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
      <div class="isbn-current-cover">
        <CoverImage src={book.coverUrl} alt={`Portada actual de ${book.title}`} sizes="56px" />
        <span class="isbn-current-caption">Actual</span>
      </div>
      <div class="isbn-dialog-copy">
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
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={close}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body isbn-dialog-body">
    {#if loading}
      <p class="muted loading-state" role="status" aria-live="polite">
        <span class="loading-spinner" aria-hidden="true"></span>
        Consultando proveedores…
      </p>
    {:else if error}
      <p class="error" role="alert">{error}</p>
      <div class="actions">
        <button class="btn btn-ghost" type="button" onclick={() => void loadCandidates()}>
          Reintentar
        </button>
      </div>
    {:else if lookup}
      {#if lookup.providers.some((provider) => provider.status === 'error' || provider.status === 'unconfigured')}
        <div class="isbn-dialog-intro">
          {#each lookup.providers.filter((provider) => provider.status === 'error' || provider.status === 'unconfigured') as provider (provider.id)}
            <p class="error" role="alert">
              {provider.label}: {provider.error ?? 'falta configuración del proveedor'}.
            </p>
          {/each}
        </div>
      {/if}

      {#if providerOptions.length > 1}
        <div class="actions">
          <button
            class="chip"
            class:active={providerFilter === 'all'}
            type="button"
            onclick={() => selectProvider('all')}
          >
            Todos
          </button>
          {#each providerOptions as provider (provider.id)}
            <button
              class="chip"
              class:active={providerFilter === provider.id}
              type="button"
              onclick={() => selectProvider(provider.id)}
            >
              {provider.label}
            </button>
          {/each}
        </div>
      {/if}

      {#if visibleCandidates.length === 0}
        <p class="empty">No se encontraron ISBN en los proveedores seleccionados.</p>
      {:else}
        <p class="muted isbn-dialog-intro">
          {visibleCandidates.length}
          {visibleCandidates.length === 1 ? 'candidato' : 'candidatos'} encontrados. Elige el ISBN que
          corresponda a esta edición.
        </p>

        <ul class="isbn-candidate-list" role="radiogroup" aria-label="ISBN encontrados">
          {#each visibleCandidates as candidate, index (candidate.isbn13)}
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
                  <strong>{candidate.editionTitle ?? candidate.title}</strong>
                  <span class="badge">{candidate.providerLabel}</span>
                  {#if candidate.editionTitle}
                    <span class="muted">Obra: {candidate.title}</span>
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
              <div class="isbn-candidate-link">
                {#each candidate.sources as source (source.provider)}
                  <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {source.providerLabel}
                  </a>
                {/each}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>

  {#if selectedCandidate}
    <div class="isbn-dialog-footer">
      {#if applyError}
        <p class="error" role="alert">{applyError}</p>
      {/if}
      <p class="muted isbn-sidecar-warning">
        {#if onselect}
          El ISBN se copiará al formulario; no se guardará hasta pulsar «Guardar metadatos».
        {:else}
          Al aplicar el ISBN se actualizará metadata.opf; el EPUB no se modifica.
        {/if}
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

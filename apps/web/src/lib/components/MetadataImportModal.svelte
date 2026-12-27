<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type {
    BookDetail,
    BookMetadataDetailsResponse,
    MetadataCoverInfo,
    MetadataDetailFields,
    MetadataImportField,
  } from '@alejandria/shared';
  import { curationApi } from '#lib/api/curation.js';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';
  import CoverViewer from './CoverViewer.svelte';
  import Icon from './Icon.svelte';

  const FIELDS: Array<{ key: MetadataImportField; label: string }> = [
    { key: 'title', label: 'Título' },
    { key: 'subtitle', label: 'Subtítulo' },
    { key: 'originalTitle', label: 'Título original' },
    { key: 'authors', label: 'Autores' },
    { key: 'seriesName', label: 'Serie' },
    { key: 'seriesIndex', label: 'Nº de serie' },
    { key: 'publisher', label: 'Editorial' },
    { key: 'publishedDate', label: 'Fecha de publicación' },
    { key: 'pageCount', label: 'Páginas' },
    { key: 'language', label: 'Idioma' },
    { key: 'description', label: 'Sinopsis' },
    { key: 'rating', label: 'Puntuación' },
    { key: 'ratingCount', label: 'Nº de valoraciones' },
    { key: 'coverUrl', label: 'Portada' },
  ];

  let {
    book,
    onclose,
    onsaved,
  }: {
    book: BookDetail;
    onclose: () => void;
    onsaved?: () => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let previousOverflow = '';
  let loading = $state(true);
  let error = $state<string | null>(null);
  let response = $state<BookMetadataDetailsResponse | null>(null);
  let selectedProvider = $state('');
  let selectedFields = $state<Partial<Record<MetadataImportField, boolean>>>({});
  let importing = $state(false);
  let importError = $state<string | null>(null);
  let importWarnings = $state<string[]>([]);
  let importApplied = $state(false);
  let coverViewerOpen = $state(false);

  const detail = $derived(
    response?.details.find((entry) => entry.provider === selectedProvider) ?? null,
  );
  const selectedKeys = $derived(
    FIELDS.filter((field) => selectedFields[field.key]).map((field) => field.key),
  );
  const providerErrors = $derived(
    (response?.providers ?? []).filter(
      (provider) => provider.status === 'error' || provider.status === 'unconfigured',
    ),
  );
  const currentCoverDisplay = $derived<MetadataCoverInfo | null>(
    response?.currentCover ??
      (book.coverUrl
        ? {
            url: book.coverUrl,
            fullUrl: book.coverUrl,
            width: null,
            height: null,
            bytes: null,
            format: null,
            limited: true,
            error: null,
          }
        : null),
  );
  const providerCoverDisplay = $derived<MetadataCoverInfo | null>(
    detail?.cover ??
      (detail?.fields.coverUrl
        ? {
            url: detail.fields.coverUrl,
            fullUrl: detail.fields.coverUrl,
            width: null,
            height: null,
            bytes: null,
            format: null,
            limited: false,
            error: null,
          }
        : null),
  );

  onMount(() => {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    void load();
  });

  onDestroy(() => {
    document.body.style.overflow = previousOverflow;
  });

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      const value = await curationApi.metadataDetails(book.id);
      response = value;
      const first = value.details[0];
      if (first) {
        selectedProvider = first.provider;
        selectedFields = defaultSelection(first.fields);
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron consultar los metadatos';
    } finally {
      loading = false;
    }
  }

  function chooseProvider(provider: string): void {
    const next = response?.details.find((entry) => entry.provider === provider);
    if (!next || importing) return;
    selectedProvider = provider;
    selectedFields = defaultSelection(next.fields);
    importError = null;
  }

  function defaultSelection(
    fields: MetadataDetailFields,
  ): Partial<Record<MetadataImportField, boolean>> {
    const selected: Partial<Record<MetadataImportField, boolean>> = {};
    for (const field of FIELDS) {
      if (!hasFieldValue(field.key, fields)) continue;
      selected[field.key] = isCurrentEmpty(field.key);
    }
    return selected;
  }

  function hasFieldValue(key: MetadataImportField, fields: MetadataDetailFields): boolean {
    switch (key) {
      case 'authors':
        return Array.isArray(fields.authors) && fields.authors.some((name) => name.trim());
      case 'seriesIndex':
        return fields.seriesIndex != null;
      case 'pageCount':
        return fields.pageCount != null;
      case 'rating':
        return fields.rating != null;
      case 'ratingCount':
        return fields.ratingCount != null;
      case 'coverUrl':
        return Boolean(fields.coverUrl);
      default: {
        const value = fields[key];
        return typeof value === 'string' && value.trim().length > 0;
      }
    }
  }

  function isCurrentEmpty(key: MetadataImportField): boolean {
    switch (key) {
      case 'title':
        return !book.title.trim();
      case 'subtitle':
        return !book.subtitle;
      case 'originalTitle':
        return !book.originalTitle;
      case 'authors':
        return book.authors.length === 0;
      case 'seriesName':
        return !book.series?.name;
      case 'seriesIndex':
        return book.series?.index == null;
      case 'publisher':
        return !book.publisher;
      case 'publishedDate':
        return !book.publishedDate;
      case 'pageCount':
        return book.pageCount == null;
      case 'language':
        return !book.language;
      case 'description':
        return !book.description;
      case 'rating':
        return book.rating == null;
      case 'ratingCount':
        return book.ratingCount == null;
      case 'coverUrl':
        return !book.coverUrl;
    }
  }

  function currentText(key: MetadataImportField): string {
    switch (key) {
      case 'authors':
        return book.authors.map((entry) => entry.author.name).join(', ') || '—';
      case 'seriesName':
        return book.series?.name ?? '—';
      case 'seriesIndex':
        return book.series?.index != null ? String(book.series.index) : '—';
      case 'publishedDate':
        return book.publishedDate ? book.publishedDate.slice(0, 10) : '—';
      case 'pageCount':
        return book.pageCount != null ? String(book.pageCount) : '—';
      case 'rating':
        return book.rating != null ? book.rating.toFixed(1) : '—';
      case 'ratingCount':
        return book.ratingCount != null ? String(book.ratingCount) : '—';
      case 'coverUrl':
        return book.coverUrl ? 'Portada actual' : 'Sin portada';
      default: {
        const value = book[key];
        return typeof value === 'string' && value.trim() ? value : '—';
      }
    }
  }

  function proposedText(key: MetadataImportField): string {
    const fields = detail?.fields;
    if (!fields) return '—';
    switch (key) {
      case 'authors':
        return fields.authors?.join(', ') || '—';
      case 'seriesName':
        return fields.seriesName?.trim() || '—';
      case 'seriesIndex':
        return fields.seriesIndex != null ? String(fields.seriesIndex) : '—';
      case 'publishedDate':
        return fields.publishedDate ?? '—';
      case 'pageCount':
        return fields.pageCount != null ? String(fields.pageCount) : '—';
      case 'rating':
        return fields.rating != null ? fields.rating.toFixed(1) : '—';
      case 'ratingCount':
        return fields.ratingCount != null ? String(fields.ratingCount) : '—';
      case 'coverUrl':
        return fields.coverUrl ? 'Portada propuesta' : '—';
      default: {
        const value = fields[key];
        return typeof value === 'string' && value.trim() ? value : '—';
      }
    }
  }

  function formatBytes(bytes: number | null): string {
    if (bytes == null || !Number.isFinite(bytes)) return '—';
    const units = ['B', 'KB', 'MB', 'GB'];
    let amount = bytes;
    let unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
      amount /= 1024;
      unit += 1;
    }
    return `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(amount)} ${units[unit]}`;
  }

  function coverDetails(info: MetadataCoverInfo | null): string {
    if (!info) return 'Sin portada';
    const parts = [
      info.format ? info.format.toUpperCase() : null,
      info.width != null && info.height != null ? `${info.width} × ${info.height} px` : null,
      info.bytes != null ? formatBytes(info.bytes) : null,
      info.limited ? 'Máximo disponible' : null,
    ].filter((part): part is string => Boolean(part));
    if (parts.length > 0) return parts.join(' · ');
    return info.error ?? 'Sin datos de la imagen';
  }

  function toggleField(key: MetadataImportField, checked: boolean): void {
    selectedFields = { ...selectedFields, [key]: checked };
  }

  function close(): void {
    if (importing) return;
    dialog?.close();
  }

  function handleClose(): void {
    document.body.style.overflow = previousOverflow;
    if (importApplied) {
      importApplied = false;
      onsaved?.();
      return;
    }
    onclose();
  }

  function handleCancel(event: Event): void {
    event.preventDefault();
    if (importing) return;
    close();
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === dialog) close();
  }

  async function apply(): Promise<void> {
    if (!detail || selectedKeys.length === 0 || importing) return;

    const labels = selectedKeys.map(
      (key) => FIELDS.find((field) => field.key === key)?.label ?? key,
    );
    const overwrites = selectedKeys.filter((key) => !isCurrentEmpty(key));
    const willOverwrite = overwrites.length > 0 || selectedKeys.includes('coverUrl');
    const details = [
      `Campos seleccionados: ${labels.join(', ')}.`,
      ...(overwrites.length > 0
        ? [
            `Se sobrescribirán valores actuales de: ${overwrites.map((key) => FIELDS.find((f) => f.key === key)?.label ?? key).join(', ')}.`,
          ]
        : []),
      'Se regenerará metadata.opf y, si se importa la portada, cover.jpg.',
      'El EPUB no se modifica.',
      'Los campos no seleccionados permanecen intactos.',
    ];

    if (
      !(await askConfirm({
        title: 'Importar metadatos',
        message: `Se aplicarán ${selectedKeys.length} ${selectedKeys.length === 1 ? 'campo' : 'campos'} a «${book.title}».`,
        details,
        acknowledgement: willOverwrite
          ? 'Entiendo que se sobrescribirán los datos seleccionados y el sidecar del libro.'
          : undefined,
        confirmLabel: 'Importar metadatos',
        danger: willOverwrite,
      }))
    ) {
      return;
    }

    importing = true;
    importError = null;
    importWarnings = [];

    try {
      const result = await curationApi.importBookMetadata(book.id, {
        provider: selectedProvider,
        fields: selectedKeys,
      });
      importApplied = true;
      if (result.warnings.length > 0) {
        importWarnings = result.warnings;
      } else {
        onsaved?.();
      }
    } catch (cause) {
      importError =
        cause instanceof Error ? cause.message : 'No se pudieron importar los metadatos';
    } finally {
      importing = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="tag-books-dialog metadata-import-dialog"
  aria-labelledby="metadata-import-title"
  onclose={handleClose}
  oncancel={handleCancel}
  onclick={handleBackdrop}
>
  <div class="tag-dialog-bar">
    <div>
      <h2 id="metadata-import-title">Buscar metadatos</h2>
      <p class="muted">
        {book.title}
        {#if book.isbn13}· ISBN {book.isbn13}{/if}
      </p>
    </div>
    <button class="icon-button" type="button" aria-label="Cerrar" onclick={close}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="tag-dialog-body metadata-import-body">
    {#if loading}
      <p class="muted loading-state" role="status" aria-live="polite">
        <span class="loading-spinner" aria-hidden="true"></span>
        Consultando proveedores…
      </p>
    {:else if error}
      <p class="error" role="alert">{error}</p>
      <div class="actions">
        <button class="btn btn-ghost" type="button" onclick={() => void load()}>Reintentar</button>
      </div>
    {:else if response}
      {#if providerErrors.length > 0}
        {#each providerErrors as provider (provider.id)}
          <p class="error" role="alert">
            {provider.label}: {provider.error ?? 'falta configuración del proveedor'}.
          </p>
        {/each}
      {/if}

      {#if response.details.length === 0}
        <p class="empty">No se encontraron metadatos para este ISBN en los proveedores activos.</p>
      {:else}
        {#if response.details.length > 1}
          <div class="actions metadata-import-providers" role="group" aria-label="Proveedor">
            {#each response.details as entry (entry.provider)}
              <button
                class="chip"
                class:active={selectedProvider === entry.provider}
                type="button"
                aria-pressed={selectedProvider === entry.provider}
                onclick={() => chooseProvider(entry.provider)}
                disabled={importing}
              >
                {entry.providerLabel}
              </button>
            {/each}
          </div>
        {/if}

        <p class="muted metadata-import-note">
          Revisa los valores y marca solo los campos que quieras importar. Los campos vacíos se
          marcan por defecto; los existentes quedan desmarcados para evitar sobrescrituras.
        </p>

        <ul class="metadata-import-list">
          {#each FIELDS as field (field.key)}
            {@const available = detail ? hasFieldValue(field.key, detail.fields) : false}
            <li class="metadata-import-row" class:unavailable={!available}>
              <label class="metadata-import-check">
                <input
                  type="checkbox"
                  checked={Boolean(selectedFields[field.key])}
                  disabled={!available || importing}
                  onchange={(event) => toggleField(field.key, event.currentTarget.checked)}
                />
                <strong>{field.label}</strong>
              </label>
              <div class="metadata-import-value">
                <span class="metadata-import-label">Actual</span>
                {#if field.key === 'coverUrl'}
                  {#if currentCoverDisplay?.url}
                    <button
                      class="metadata-cover-button"
                      type="button"
                      aria-label="Ver portada actual en grande"
                      onclick={() => (coverViewerOpen = true)}
                    >
                      <img
                        class="metadata-import-cover"
                        src={currentCoverDisplay.url}
                        alt="Portada actual"
                      />
                    </button>
                    <span class="metadata-cover-details">
                      {coverDetails(currentCoverDisplay)}
                    </span>
                  {:else}
                    <span class="muted">Sin portada</span>
                  {/if}
                {:else}
                  <span class="metadata-import-text">{currentText(field.key)}</span>
                {/if}
              </div>
              <div class="metadata-import-value">
                <span class="metadata-import-label">Proveedor</span>
                {#if !available}
                  <span class="muted">No disponible</span>
                {:else if field.key === 'coverUrl'}
                  {#if providerCoverDisplay?.url}
                    <button
                      class="metadata-cover-button"
                      type="button"
                      aria-label="Ver portada del proveedor en grande"
                      onclick={() => (coverViewerOpen = true)}
                    >
                      <img
                        class="metadata-import-cover"
                        src={providerCoverDisplay.url}
                        alt="Portada propuesta"
                      />
                    </button>
                    <span class="metadata-cover-details">
                      {coverDetails(providerCoverDisplay)}
                    </span>
                  {:else}
                    <span class="muted">Sin portada</span>
                  {/if}
                {:else}
                  <span class="metadata-import-text">{proposedText(field.key)}</span>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}

      {#if importWarnings.length > 0}
        <div class="metadata-import-warnings">
          <p class="badge ok" role="status" aria-live="polite">Metadatos importados con avisos.</p>
          <ul class="move-list">
            {#each importWarnings as warning (warning)}
              <li>{warning}</li>
            {/each}
          </ul>
          <button class="btn" type="button" onclick={() => onsaved?.()}>Cerrar y recargar</button>
        </div>
      {:else if importError}
        <p class="error" role="alert">{importError}</p>
      {/if}
    {/if}
  </div>

  {#if !loading && !error && response && response.details.length > 0 && importWarnings.length === 0}
    <div class="tag-dialog-actions metadata-import-footer">
      <span class="muted">
        {selectedKeys.length}
        {selectedKeys.length === 1 ? 'campo seleccionado' : 'campos seleccionados'}
      </span>
      <button class="btn btn-ghost" type="button" onclick={close} disabled={importing}>
        Cancelar
      </button>
      <button
        class="btn"
        type="button"
        onclick={() => void apply()}
        disabled={selectedKeys.length === 0 || importing}
        aria-busy={importing}
      >
        {#if importing}
          <span class="loading-spinner" aria-hidden="true"></span>
        {/if}
        {importing ? 'Importando…' : 'Importar campos seleccionados'}
      </button>
    </div>
  {/if}
</dialog>

{#if coverViewerOpen}
  <CoverViewer
    current={currentCoverDisplay}
    provider={providerCoverDisplay}
    onclose={() => (coverViewerOpen = false)}
  />
{/if}

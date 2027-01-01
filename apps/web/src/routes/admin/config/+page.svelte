<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { page } from '$app/state';
  import type {
    AppSettings,
    EpubCheckState,
    ImportJobSummary,
    ImportScanResult,
    ImportWatcherState,
    NormalizePlan,
    NormalizeState,
    RatingRefreshState,
    RatingStats,
    RescanState,
    StoragePathKey,
    StorageStatusResponse,
  } from '@alejandria/shared';
  import { importApi } from '#lib/api/import.js';
  import { settingsApi } from '#lib/api/settings.js';
  import { curationApi } from '#lib/api/curation.js';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';
  import Icon from '#lib/components/Icon.svelte';
  import RatingStars from '#lib/components/RatingStars.svelte';
  import MetadataProvidersPanel from '#lib/components/MetadataProvidersPanel.svelte';
  import ApiAccessPanel from '#lib/components/ApiAccessPanel.svelte';
  import OpdsCheckPanel from '#lib/components/OpdsCheckPanel.svelte';
  import UpdatePanel from '#lib/components/UpdatePanel.svelte';

  type ConfigTab = 'rutas' | 'mantenimiento' | 'metadatos' | 'sistema';

  const CONFIG_TABS: Array<{
    id: ConfigTab;
    label: string;
    title: string;
    description: string;
  }> = [
    {
      id: 'rutas',
      label: 'Rutas',
      title: 'Rutas de almacenamiento',
      description: 'Carpetas de biblioteca, importación y portadas.',
    },
    {
      id: 'mantenimiento',
      label: 'Mantenimiento',
      title: 'Mantenimiento de la biblioteca',
      description:
        'Procesos de importación, mantenimiento de archivos y salud de la base de datos.',
    },
    {
      id: 'metadatos',
      label: 'Metadatos',
      title: 'Proveedores de metadatos',
      description: 'Motores de búsqueda de ISBN, tokens y estado de los proveedores.',
    },
    {
      id: 'sistema',
      label: 'Sistema',
      title: 'Sistema',
      description: 'Acceso a la API, actualizaciones y comprobaciones del servidor.',
    },
  ];

  const IMPORT_STATUS_LABELS: Record<ImportJobSummary['status'], string> = {
    PENDING: 'Pendiente',
    RUNNING: 'En curso',
    SUCCESS: 'Importado',
    FAILED: 'Fallido',
    SKIPPED: 'Omitido',
  };

  const STORAGE_PATH_LABELS: Record<StoragePathKey, string> = {
    library: 'Biblioteca',
    import: 'Importación',
    media: 'Portadas',
  };

  const requestedTab = $derived(page.url.searchParams.get('tab'));
  const activeTab = $derived<ConfigTab>(
    CONFIG_TABS.some((tab) => tab.id === requestedTab) ? (requestedTab as ConfigTab) : 'rutas',
  );
  const activeTabInfo = $derived(CONFIG_TABS.find((tab) => tab.id === activeTab) ?? CONFIG_TABS[0]);

  let settings = $state<AppSettings | null>(null);
  let libraryDir = $state('');
  let importDir = $state('');
  let loading = $state(true);
  let saving = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);

  let storageStatus = $state<StorageStatusResponse | null>(null);
  let storageChecking = $state(false);
  let storageError = $state<string | null>(null);

  let rescan = $state<RescanState | null>(null);
  let rescanError = $state<string | null>(null);
  let pollTimer: ReturnType<typeof setTimeout> | undefined;

  let normalizePlan = $state<NormalizePlan | null>(null);
  let normalize = $state<NormalizeState | null>(null);
  let normalizeError = $state<string | null>(null);
  let normalizePreviewing = $state(false);
  let normalizePollTimer: ReturnType<typeof setTimeout> | undefined;

  let importScan = $state<ImportScanResult | null>(null);
  let importScanning = $state(false);
  let importScanError = $state<string | null>(null);
  let watcher = $state<ImportWatcherState | null>(null);
  let importJobs = $state<ImportJobSummary[]>([]);
  let importJobsError = $state<string | null>(null);
  let importPollTimer: ReturnType<typeof setTimeout> | undefined;

  let ratings = $state<RatingRefreshState | null>(null);
  let ratingStats = $state<RatingStats | null>(null);
  let ratingLimit = $state<string | number>(20);
  let ratingsError = $state<string | null>(null);
  let ratingsStarting = $state(false);
  let ratingsPollTimer: ReturnType<typeof setTimeout> | undefined;

  let epubCheck = $state<EpubCheckState | null>(null);
  let epubCheckError = $state<string | null>(null);
  let epubCheckStarting = $state(false);
  let epubCheckPollTimer: ReturnType<typeof setTimeout> | undefined;

  const lastImportScan = $derived(importScan ?? watcher?.lastScan ?? null);

  onMount(() => {
    void (async () => {
      await load();
      await refreshRescan();
      await refreshNormalize();
      await refreshImportStatus();
      await refreshRatingStats();
      await refreshRatingsState();
      await refreshEpubCheck();
      await scrollToHash();
    })();
  });

  async function scrollToHash(): Promise<void> {
    const hash = page.url.hash;
    if (!hash) return;
    await tick();
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }

  onDestroy(() => {
    if (pollTimer) clearTimeout(pollTimer);
    if (normalizePollTimer) clearTimeout(normalizePollTimer);
    if (importPollTimer) clearTimeout(importPollTimer);
    if (ratingsPollTimer) clearTimeout(ratingsPollTimer);
    if (epubCheckPollTimer) clearTimeout(epubCheckPollTimer);
  });

  $effect(() => {
    if (activeTab === 'rutas') {
      void checkStorage();
    }
  });

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      const value = await settingsApi.get();
      settings = value;
      libraryDir = value.libraryDir;
      importDir = value.importDir;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo cargar la configuración';
    } finally {
      loading = false;
    }
  }

  async function checkStorage(): Promise<void> {
    storageChecking = true;
    storageError = null;

    try {
      storageStatus = await settingsApi.storageStatus();
    } catch (cause) {
      storageError =
        cause instanceof Error ? cause.message : 'No se pudo comprobar el estado de las rutas';
    } finally {
      storageChecking = false;
    }
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    saving = true;
    error = null;
    success = null;

    try {
      const value = await settingsApi.update({
        libraryDir: libraryDir.trim(),
        importDir: importDir.trim(),
      });
      settings = value;
      libraryDir = value.libraryDir;
      importDir = value.importDir;
      success = 'Configuración guardada. El watcher de importación se ha reiniciado.';
      void checkStorage();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo guardar';
    } finally {
      saving = false;
    }
  }

  async function refreshRescan(): Promise<void> {
    try {
      rescan = await importApi.rescanState();
    } catch {
      // El estado del reescan no es crítico.
    } finally {
      schedulePoll();
    }
  }

  function schedulePoll(): void {
    if (pollTimer) clearTimeout(pollTimer);
    if (rescan?.running) {
      pollTimer = setTimeout(() => {
        void refreshRescan();
      }, 2000);
    }
  }

  async function startRescan(): Promise<void> {
    rescanError = null;

    try {
      rescan = await importApi.rescan();
      schedulePoll();
    } catch (cause) {
      rescanError = cause instanceof Error ? cause.message : 'No se pudo iniciar el reescan';
    }
  }

  async function refreshImportStatus(): Promise<void> {
    try {
      watcher = await importApi.watcher();
    } catch {
      // El estado del watcher no es crítico.
    }

    try {
      importJobs = await importApi.jobs();
      importJobsError = null;
    } catch (cause) {
      importJobsError =
        cause instanceof Error
          ? cause.message
          : 'No se pudieron cargar los trabajos de importación';
    } finally {
      scheduleImportPoll();
    }
  }

  function scheduleImportPoll(): void {
    if (importPollTimer) clearTimeout(importPollTimer);
    if (watcher && watcher.activeImports > 0) {
      importPollTimer = setTimeout(() => {
        void refreshImportStatus();
      }, 2000);
    }
  }

  async function forceImport(): Promise<void> {
    importScanning = true;
    importScanError = null;

    try {
      importScan = await importApi.scan();
      await refreshImportStatus();
    } catch (cause) {
      importScanError = cause instanceof Error ? cause.message : 'No se pudo forzar la importación';
    } finally {
      importScanning = false;
    }
  }

  function formatDateTime(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleString('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }

  function ratingSourceLabel(source: string | null): string {
    switch (source) {
      case 'hardcover':
        return 'Hardcover';
      case 'openlibrary':
        return 'Open Library';
      case 'combined':
        return 'Combinada';
      default:
        return source ?? '—';
    }
  }

  function formatBytes(value: number): string {
    if (!Number.isFinite(value) || value < 0) return '—';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let amount = value;
    let unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
      amount /= 1024;
      unit += 1;
    }
    const formatted = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(amount);
    return `${formatted} ${units[unit]}`;
  }

  async function refreshRatingStats(): Promise<void> {
    try {
      ratingStats = await curationApi.ratingStats();
    } catch {
      // Las estadísticas globales no son críticas para el resto de la pantalla.
    }
  }

  async function refreshRatingsState(): Promise<void> {
    try {
      ratings = await curationApi.ratingRefreshState();
      if (ratings && !ratings.running) {
        await refreshRatingStats();
      }
    } catch {
      // El estado del refresco de puntuaciones no es crítico.
    } finally {
      scheduleRatingsPoll();
    }
  }

  function scheduleRatingsPoll(): void {
    if (ratingsPollTimer) clearTimeout(ratingsPollTimer);
    if (ratings?.running) {
      ratingsPollTimer = setTimeout(() => {
        void refreshRatingsState();
      }, 2000);
    }
  }

  async function refreshEpubCheck(): Promise<void> {
    try {
      epubCheck = await curationApi.epubCheckState();
    } catch {
      // El estado de la revisión de EPUB no es crítico.
    } finally {
      scheduleEpubCheckPoll();
    }
  }

  function scheduleEpubCheckPoll(): void {
    if (epubCheckPollTimer) clearTimeout(epubCheckPollTimer);
    if (epubCheck?.running) {
      epubCheckPollTimer = setTimeout(() => {
        void refreshEpubCheck();
      }, 2000);
    }
  }

  async function startEpubCheck(): Promise<void> {
    epubCheckError = null;
    epubCheckStarting = true;
    try {
      epubCheck = await curationApi.checkEpubs();
      scheduleEpubCheckPoll();
    } catch (cause) {
      epubCheckError =
        cause instanceof Error ? cause.message : 'No se pudo iniciar la revisión de EPUB';
    } finally {
      epubCheckStarting = false;
    }
  }

  async function startRatingsRefresh(): Promise<void> {
    ratingsError = null;
    const limit = Math.trunc(Number(ratingLimit));
    if (!Number.isFinite(limit) || limit < 1 || limit > 100) {
      ratingsError = 'El límite debe estar entre 1 y 100 libros.';
      return;
    }

    ratingsStarting = true;
    try {
      ratings = await curationApi.refreshRatings(limit);
      scheduleRatingsPoll();
    } catch (cause) {
      ratingsError = cause instanceof Error ? cause.message : 'No se pudo iniciar la actualización';
    } finally {
      ratingsStarting = false;
    }
  }

  async function refreshNormalize(): Promise<void> {
    try {
      normalize = await importApi.normalizeState();
    } catch {
      // El estado de la normalización no es crítico.
    } finally {
      scheduleNormalizePoll();
    }
  }

  function scheduleNormalizePoll(): void {
    if (normalizePollTimer) clearTimeout(normalizePollTimer);
    if (normalize?.running) {
      normalizePollTimer = setTimeout(() => {
        void refreshNormalize();
      }, 2000);
    }
  }

  async function previewNormalize(): Promise<void> {
    if (normalizePreviewing || normalize?.running) return;

    normalizePreviewing = true;
    normalizeError = null;
    normalizePlan = null;

    try {
      normalizePlan = await importApi.normalizePreview();
    } catch (cause) {
      normalizeError = cause instanceof Error ? cause.message : 'No se pudo previsualizar';
    } finally {
      normalizePreviewing = false;
    }
  }

  async function applyNormalize(): Promise<void> {
    if (!normalizePlan) return;

    const moves = normalizePlan.moves.length;
    const emptyDirs = normalizePlan.emptyDirectories.length;
    const details: string[] = [];

    if (moves > 0) {
      details.push(
        'Se moverán los EPUB y sus sidecars (metadata.opf y cover.jpg).',
        'Se crearán carpetas nuevas y se eliminarán las carpetas que queden vacías.',
        'Se actualizarán las rutas de los libros en la base de datos.',
      );
    } else {
      details.push('No hay libros que mover.');
    }
    if (emptyDirs > 0) {
      details.push(
        `Se eliminarán ${emptyDirs} ${emptyDirs === 1 ? 'carpeta vacía' : 'carpetas vacías'} antigua${emptyDirs === 1 ? '' : 's'}.`,
      );
    }
    details.push('Haz una copia de seguridad antes de continuar.');

    const message =
      moves > 0
        ? `${moves === 1 ? 'Se moverá' : 'Se moverán'} ${moves} ${moves === 1 ? 'libro' : 'libros'} a la estructura Autor/Título.`
        : `Se eliminarán ${emptyDirs} ${emptyDirs === 1 ? 'carpeta vacía' : 'carpetas vacías'} antiguas.`;
    const confirmLabel =
      moves > 0
        ? moves === 1
          ? 'Mover 1 libro'
          : `Mover ${moves} libros`
        : emptyDirs === 1
          ? 'Eliminar 1 carpeta'
          : `Eliminar ${emptyDirs} carpetas`;

    if (
      !(await askConfirm({
        title: 'Normalizar biblioteca',
        message,
        details,
        acknowledgement: 'Entiendo que se moverán o eliminarán archivos y carpetas existentes.',
        confirmLabel,
        danger: true,
      }))
    ) {
      return;
    }

    normalizeError = null;

    try {
      normalize = await importApi.normalizeApply();
      normalizePlan = null;
      scheduleNormalizePoll();
    } catch (cause) {
      normalizeError =
        cause instanceof Error ? cause.message : 'No se pudo iniciar la normalización';
    }
  }
</script>

<svelte:head>
  <title>Configuración · Alejandría</title>
</svelte:head>

<nav class="breadcrumb" aria-label="Migas de pan">
  <a href="/admin">Administración</a>
  <span aria-hidden="true">/</span>
  <a href="/admin/config">Configuración</a>
  <span aria-hidden="true">/</span>
  <span>{activeTabInfo.label}</span>
</nav>

<section class="page-head">
  <div>
    <h1>{activeTabInfo.title}</h1>
    <p class="muted">{activeTabInfo.description}</p>
  </div>
</section>

<nav class="admin-section-tabs" aria-label="Secciones de configuración">
  {#each CONFIG_TABS as tab (tab.id)}
    <a
      href={tab.id === 'rutas' ? '/admin/config' : `/admin/config?tab=${tab.id}`}
      class:active={activeTab === tab.id}
      aria-current={activeTab === tab.id ? 'page' : undefined}
    >
      {tab.label}
    </a>
  {/each}
</nav>

{#if loading}
  <p class="muted">Cargando…</p>
{:else if activeTab === 'rutas'}
  <section class="config-section-card">
    <div class="config-section-head">
      <div class="config-section-title">
        <Icon name="folder" size={18} />
        <div>
          <h2>Estado de las rutas</h2>
          <p class="muted">
            Comprobación de solo lectura de las rutas efectivas de almacenamiento.
          </p>
        </div>
      </div>
      <button
        class="btn btn-ghost"
        type="button"
        onclick={() => void checkStorage()}
        disabled={storageChecking}
      >
        {storageChecking ? 'Comprobando…' : 'Volver a comprobar'}
      </button>
    </div>

    {#if storageError}
      <p class="error" role="alert">{storageError}</p>
    {/if}

    {#if storageStatus}
      <ul class="storage-status-list">
        {#each storageStatus.paths as entry (entry.key)}
          <li class="storage-status-item" class:unavailable={!entry.ok}>
            <div class="storage-status-head">
              <div>
                <strong>{STORAGE_PATH_LABELS[entry.key]}</strong>
                <code>{entry.path}</code>
              </div>
              <span class="badge {entry.ok ? 'ok' : 'warn'}">
                {entry.ok ? 'Disponible' : 'No disponible'}
              </span>
            </div>
            <div class="storage-status-meta">
              <span>Lectura: {entry.readable ? 'sí' : 'no'}</span>
              <span>Escritura: {entry.writable ? 'sí' : 'no'}</span>
              {#if entry.filesystem}
                <span>Sistema: {entry.filesystem}</span>
              {/if}
              {#if entry.freeBytes != null && entry.totalBytes != null}
                <span>
                  Libre: {formatBytes(entry.freeBytes)} de {formatBytes(entry.totalBytes)}
                </span>
              {/if}
              <span>Última comprobación: {formatDateTime(entry.checkedAt)}</span>
            </div>
            {#if entry.error}
              <p class="error" role="alert">
                {entry.errorCode ? `${entry.errorCode}: ` : ''}{entry.error}
              </p>
            {/if}
          </li>
        {/each}
      </ul>
    {:else if storageChecking}
      <p class="muted">Comprobando rutas…</p>
    {/if}
  </section>

  <form class="form panel" onsubmit={save}>
    <label>
      Carpeta de la biblioteca (EPUB importados)
      <input bind:value={libraryDir} required />
    </label>

    <label>
      Carpeta de importación automática
      <input bind:value={importDir} required />
    </label>

    {#if settings}
      <label>
        Carpeta de portadas (solo lectura)
        <input value={settings.mediaDir} readonly />
      </label>
    {/if}

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
    {#if success}
      <p class="badge ok" role="status" aria-live="polite">{success}</p>
    {/if}

    <div class="actions">
      <button class="btn" type="submit" disabled={saving}>
        {saving ? 'Guardando…' : 'Guardar'}
      </button>
    </div>

    <p class="muted">
      Los EPUB que dejes en la carpeta de importación se procesan automáticamente y se mueven a la
      biblioteca. Cambiar la carpeta de la biblioteca no mueve los libros ya importados.
    </p>
  </form>
{:else if activeTab === 'mantenimiento'}
  <section class="config-section-card">
    <div class="config-section-head">
      <div class="config-section-title">
        <Icon name="folder" size={18} />
        <div>
          <h2>Importación automática</h2>
          <p class="muted">
            Procesa los EPUB que estén en la carpeta de importación y los mueve a la biblioteca.
          </p>
        </div>
      </div>
      <span class="badge {watcher?.lastError ? 'warn' : watcher ? 'ok' : 'muted'}">
        {watcher?.lastError
          ? 'Watcher con error'
          : watcher
            ? 'Watcher activo'
            : 'Watcher sin datos'}
      </span>
    </div>

    <p class="config-route">
      <Icon name="folder" size={14} />
      <span>Carpeta: <code>{watcher?.importDir ?? settings?.importDir ?? '—'}</code></span>
    </p>
    <p class="config-inline-meta">
      <Icon name="clock" size={14} />
      <span>
        Último evento: {formatDateTime(watcher?.lastEventAt ?? null)} · Último barrido:
        {formatDateTime(watcher?.lastScanAt ?? null)}
      </span>
    </p>

    <div class="config-stat-grid">
      <div class="config-stat">
        <span>Encontrados</span>
        <strong>{lastImportScan?.total ?? 0}</strong>
      </div>
      <div class="config-stat">
        <span>En curso</span>
        <strong>{lastImportScan?.queued ?? 0}</strong>
      </div>
      <div class="config-stat">
        <span>Ya en curso</span>
        <strong>{lastImportScan?.inFlight ?? 0}</strong>
      </div>
    </div>

    <div class="actions">
      <button class="btn" type="button" onclick={forceImport} disabled={importScanning}>
        {importScanning ? 'Importando…' : 'Escanear carpeta ahora'}
      </button>
      <button
        class="btn btn-ghost"
        type="button"
        onclick={() => void refreshImportStatus()}
        disabled={importScanning}
      >
        Refrescar estado
      </button>
    </div>

    {#if importScanError}
      <p class="error" role="alert">{importScanError}</p>
    {/if}
    {#if watcher?.lastError}
      <p class="error" role="alert">
        Último error del watcher: {watcher.lastError} ({formatDateTime(watcher.lastErrorAt)})
      </p>
    {/if}
    {#if lastImportScan?.total === 0}
      <p class="empty">No hay EPUB en la carpeta de importación.</p>
    {:else if lastImportScan && lastImportScan.queued === 0}
      <p class="muted">No había archivos nuevos que encolar.</p>
    {/if}

    {#if importJobsError}
      <p class="error" role="alert">{importJobsError}</p>
    {:else if importJobs.length > 0}
      <details class="moves">
        <summary>Últimos trabajos de importación ({importJobs.length})</summary>
        <ul class="move-list">
          {#each importJobs.slice(0, 20) as job (job.id)}
            <li>
              <strong>{job.path}</strong>
              <span class="badge">{IMPORT_STATUS_LABELS[job.status]}</span>
              <br />
              <span class="muted">
                {job.message ?? 'Sin mensaje'} · {formatDateTime(job.createdAt)}
              </span>
            </li>
          {/each}
        </ul>
      </details>
    {:else}
      <p class="muted">Todavía no hay trabajos de importación.</p>
    {/if}
  </section>

  <section class="config-section-card">
    <div class="config-section-head">
      <div class="config-section-title">
        <Icon name="refresh" size={18} />
        <div>
          <h2>Reescanear biblioteca</h2>
          <p class="muted">
            Importa en sitio los EPUB que ya están en la biblioteca, sin moverlos.
          </p>
        </div>
      </div>
    </div>

    <p class="config-route">
      <Icon name="folder" size={14} />
      <span>
        Ruta de la biblioteca:
        <code>{settings?.libraryDir ?? rescan?.path ?? '—'}</code>
      </span>
    </p>

    <div class="actions">
      <button class="btn" type="button" onclick={startRescan} disabled={rescan?.running}>
        {rescan?.running ? 'Reescaneando…' : 'Reescanear biblioteca'}
      </button>
    </div>

    <p class="muted">
      Usa <code>metadata.opf</code> y <code>cover.jpg</code> si existen; si no, lee el EPUB.
    </p>

    {#if rescanError}
      <p class="error" role="alert">{rescanError}</p>
    {/if}

    {#if rescan}
      <div class="config-stat-grid config-stat-grid-wide">
        <div class="config-stat">
          <span>Total</span>
          <strong>{rescan.total}</strong>
        </div>
        <div class="config-stat">
          <span>Procesados</span>
          <strong>{rescan.processed}</strong>
        </div>
        <div class="config-stat">
          <span>Importados</span>
          <strong>{rescan.imported}</strong>
        </div>
        <div class="config-stat">
          <span>Omitidos</span>
          <strong>{rescan.skipped}</strong>
        </div>
        <div class="config-stat">
          <span>Fallidos</span>
          <strong>{rescan.failed}</strong>
        </div>
      </div>

      {#if rescan.running}
        <p class="badge muted">En curso…</p>
      {:else if rescan.finishedAt}
        <p class="badge ok" role="status" aria-live="polite">Finalizado</p>
      {/if}
      {#if rescan.lastError}
        <p class="error" role="alert">{rescan.lastError}</p>
      {/if}
      {#if rescan.failures.length > 0}
        <details class="moves">
          <summary>Ver fallos ({rescan.failures.length})</summary>
          <ul class="move-list">
            {#each rescan.failures as failure (failure.path)}
              <li>
                <strong>{failure.path}</strong>
                <br />
                {failure.message}
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    {/if}
  </section>

  <section class="config-section-card">
    <div class="config-section-head">
      <div class="config-section-title">
        <Icon name="book" size={18} />
        <div>
          <h2>Integridad de EPUB</h2>
          <p class="muted">
            Revisa todos los EPUB de la biblioteca para detectar archivos dañados o estructuras
            incompletas.
          </p>
        </div>
      </div>
    </div>

    <div class="actions">
      <button
        class="btn"
        type="button"
        onclick={() => void startEpubCheck()}
        disabled={epubCheck?.running || epubCheckStarting}
      >
        {epubCheck?.running || epubCheckStarting ? 'Revisando…' : 'Revisar todos los EPUB'}
      </button>
      <button
        class="btn btn-ghost"
        type="button"
        onclick={() => void refreshEpubCheck()}
        disabled={epubCheck?.running || epubCheckStarting}
      >
        Refrescar estado
      </button>
    </div>

    <p class="muted">
      Comprueba el archivo, el ZIP, <code>container.xml</code>, el OPF, el manifiesto, la espina y
      los recursos referenciados. No modifica ningún archivo.
    </p>

    {#if epubCheckError}
      <p class="error" role="alert">{epubCheckError}</p>
    {/if}

    {#if epubCheck}
      <div class="config-stat-grid config-stat-grid-wide">
        <div class="config-stat">
          <span>Total</span>
          <strong>{epubCheck.total}</strong>
        </div>
        <div class="config-stat">
          <span>Procesados</span>
          <strong>{epubCheck.processed}</strong>
        </div>
        <div class="config-stat">
          <span>Correctos</span>
          <strong>{epubCheck.valid}</strong>
        </div>
        <div class="config-stat">
          <span>Con problemas</span>
          <strong>{epubCheck.problematic}</strong>
        </div>
      </div>

      {#if epubCheck.running}
        <p class="badge muted">En curso…</p>
      {:else if epubCheck.finishedAt}
        <p class="badge ok" role="status" aria-live="polite">Finalizado</p>
      {/if}
      {#if epubCheck.lastError}
        <p class="error" role="alert">{epubCheck.lastError}</p>
      {/if}

      {#if epubCheck.finishedAt && epubCheck.problematic === 0}
        <p class="muted">No se detectaron problemas en los EPUB revisados.</p>
      {/if}

      {#if epubCheck.problems.length > 0}
        <details class="moves" open>
          <summary>Ver libros con problemas ({epubCheck.problematic})</summary>
          {#if epubCheck.problems.length < epubCheck.problematic}
            <p class="muted">
              Mostrando los primeros {epubCheck.problems.length} de {epubCheck.problematic}.
            </p>
          {/if}
          <ul class="move-list">
            {#each epubCheck.problems as problem (problem.bookId)}
              <li>
                <a href={`/books/${problem.bookId}`}>{problem.title}</a>
                <ul class="epub-problem-list">
                  {#each problem.errors as message (message)}
                    <li>{message}</li>
                  {/each}
                </ul>
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    {/if}
  </section>

  <section class="config-section-card">
    <div class="config-section-head">
      <div class="config-section-title">
        <Icon name="sparkles" size={18} />
        <div>
          <h2>Puntuaciones de libros</h2>
          <p class="muted">
            Consulta Hardcover para revisar X libros con ISBN y recalcular la media ponderada por
            votos.
          </p>
        </div>
      </div>
    </div>

    <div class="actions">
      <label class="rating-limit-field">
        Libros a revisar
        <input type="number" min="1" max="100" bind:value={ratingLimit} />
      </label>
      <button
        class="btn"
        type="button"
        onclick={() => void startRatingsRefresh()}
        disabled={ratings?.running || ratingsStarting}
      >
        {ratings?.running || ratingsStarting ? 'Actualizando…' : 'Actualizar puntuaciones'}
      </button>
      <button
        class="btn btn-ghost"
        type="button"
        onclick={() => void refreshRatingsState()}
        disabled={ratings?.running || ratingsStarting}
      >
        Refrescar estado
      </button>
    </div>

    <p class="muted">
      Configura el token de Hardcover en
      <a href="/admin/config?tab=metadatos">Configuración → Metadatos</a>. Se procesan primero los
      libros sin comprobar y después los que tienen una comprobación más antigua.
    </p>

    {#if ratingStats}
      <h3 class="ratings-block-title">Estado de la biblioteca</h3>
      <div class="config-stat-grid">
        <div class="config-stat">
          <span>Total</span>
          <strong>{ratingStats.totalBooks}</strong>
        </div>
        <div class="config-stat">
          <span>Puntuados</span>
          <strong>{ratingStats.ratedBooks}</strong>
        </div>
        <div class="config-stat">
          <span>Sin puntuar</span>
          <strong>{ratingStats.unratedBooks}</strong>
        </div>
      </div>
      {#if ratingStats.unratedWithoutIsbn > 0}
        <p class="muted">
          De los no puntuados, {ratingStats.unratedWithoutIsbn} no tienen ISBN y no entran en el refresco
          automático.
        </p>
      {/if}
    {/if}

    {#if ratingsError}
      <p class="error" role="alert">{ratingsError}</p>
    {/if}

    {#if ratings}
      <h3 class="ratings-block-title">Resultado del último lote</h3>
      <div class="config-stat-grid config-stat-grid-wide">
        <div class="config-stat">
          <span>Total</span>
          <strong>{ratings.total}</strong>
        </div>
        <div class="config-stat">
          <span>Procesados</span>
          <strong>{ratings.processed}</strong>
        </div>
        <div class="config-stat">
          <span>Actualizados</span>
          <strong>{ratings.updated}</strong>
        </div>
        <div class="config-stat">
          <span>Sin puntuación</span>
          <strong>{ratings.withoutRating}</strong>
        </div>
        <div class="config-stat">
          <span>Fallidos</span>
          <strong>{ratings.failed}</strong>
        </div>
      </div>

      {#if ratings.running}
        <p class="badge muted">En curso…</p>
      {:else if ratings.finishedAt}
        <p class="badge ok" role="status" aria-live="polite">Finalizado</p>
      {/if}
      {#if ratings.lastError}
        <p class="error" role="alert">{ratings.lastError}</p>
      {/if}
      {#if ratings.errors.length > 0}
        <details class="moves">
          <summary>Ver fallos ({ratings.errors.length})</summary>
          <ul class="move-list">
            {#each ratings.errors as message (message)}
              <li>{message}</li>
            {/each}
          </ul>
        </details>
      {/if}

      {#if ratings.results.length > 0}
        <details class="moves" open>
          <summary>Puntuaciones cargadas ({ratings.results.length})</summary>
          <ul class="move-list">
            {#each ratings.results as result (result.bookId)}
              <li>
                <a href={`/books/${result.bookId}`}>{result.title}</a>
                <div class="rating-result-line">
                  <RatingStars rating={result.rating} size={14} />
                  <span>Fuente: {ratingSourceLabel(result.ratingSource)}</span>
                </div>
                <span class="rating-previous">
                  {#if result.previousRating != null}
                    Anterior: {result.previousRating.toFixed(1).replace('.', ',')}
                    {#if result.previousRatingSource}
                      · {ratingSourceLabel(result.previousRatingSource)}
                    {/if}
                    · {result.previousRatingAt
                      ? formatDateTime(result.previousRatingAt)
                      : 'Fecha desconocida'}
                  {:else}
                    Sin puntuación previa
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
        </details>
      {:else if ratings.finishedAt}
        <p class="muted">No se cargaron puntuaciones nuevas.</p>
      {/if}

      {#if ratings.withoutRatingResults.length > 0}
        <details class="moves" open>
          <summary>Libros sin puntuación ({ratings.withoutRatingResults.length})</summary>
          <ul class="move-list">
            {#each ratings.withoutRatingResults as item (item.bookId)}
              <li>
                <a href={`/books/${item.bookId}`}>{item.title}</a>
                <span class="rating-without-isbn">ISBN {item.isbn13}</span>
              </li>
            {/each}
          </ul>
        </details>
      {:else if ratings.finishedAt && ratings.withoutRating > 0}
        <p class="muted">No se recibió el detalle de los libros sin puntuación de este lote.</p>
      {/if}
    {/if}
  </section>

  <section id="normalizar-estructura" class="config-section-card config-section-card-critical">
    <div class="config-section-head">
      <div class="config-section-title">
        <Icon name="alert-triangle" size={18} />
        <div>
          <h2>Normalizar estructura</h2>
          <p class="muted">
            Mueve EPUB y sidecars a <code>Autor/Título</code> y actualiza la base de datos.
          </p>
        </div>
      </div>
      <span class="badge warn">Acción crítica</span>
    </div>

    <p class="config-route">
      <Icon name="folder" size={14} />
      <span>Alcance: toda la biblioteca configurada.</span>
    </p>

    <div class="actions">
      <button
        class="btn btn-ghost"
        type="button"
        onclick={previewNormalize}
        disabled={normalize?.running || normalizePreviewing}
        aria-busy={normalizePreviewing}
      >
        {normalizePreviewing ? 'Calculando…' : 'Previsualizar'}
      </button>
      <button
        class="btn"
        type="button"
        onclick={applyNormalize}
        title={normalizePlan ? undefined : 'Previsualiza primero para revisar los cambios'}
        disabled={normalize?.running ||
          normalizePreviewing ||
          !normalizePlan ||
          (normalizePlan.moves.length === 0 && normalizePlan.emptyDirectories.length === 0)}
      >
        Aplicar
      </button>
    </div>

    {#if normalizePreviewing}
      <p class="muted normalize-loading" role="status" aria-live="polite">
        <span class="loading-spinner" aria-hidden="true"></span>
        Calculando previsualización…
      </p>
    {/if}

    <p class="muted">Haz una copia de seguridad antes de aplicar.</p>

    {#if normalizeError}
      <p class="error" role="alert">{normalizeError}</p>
    {/if}

    {#if normalizePlan}
      <div class="config-stat-grid config-stat-grid-four">
        <div class="config-stat">
          <span>Libros</span>
          <strong>{normalizePlan.total}</strong>
        </div>
        <div class="config-stat">
          <span>A mover</span>
          <strong>{normalizePlan.moves.length}</strong>
        </div>
        <div class="config-stat">
          <span>Sin cambios</span>
          <strong>{normalizePlan.unchanged}</strong>
        </div>
        <div class="config-stat">
          <span>Carpetas vacías</span>
          <strong>{normalizePlan.emptyDirectories.length}</strong>
        </div>
      </div>

      {#if normalizePlan.errors.length > 0}
        {#each normalizePlan.errors as message (message)}
          <p class="error" role="alert">{message}</p>
        {/each}
      {/if}

      {#if normalizePlan.moves.length > 0}
        <details class="moves">
          <summary>Ver movimientos ({normalizePlan.moves.length})</summary>
          <ul class="move-list">
            {#each normalizePlan.moves.slice(0, 200) as move (move.bookId)}
              <li>
                <strong>{move.title}</strong>
                <br />
                {move.from} → {move.to}
              </li>
            {/each}
          </ul>
          {#if normalizePlan.moves.length > 200}
            <p class="muted">Mostrando 200 de {normalizePlan.moves.length}.</p>
          {/if}
        </details>
      {/if}

      {#if normalizePlan.emptyDirectories.length > 0}
        <details class="moves">
          <summary>
            Ver carpetas vacías que se eliminarán ({normalizePlan.emptyDirectories.length})
          </summary>
          <ul class="move-list">
            {#each normalizePlan.emptyDirectories.slice(0, 200) as directory (directory)}
              <li>{directory}</li>
            {/each}
          </ul>
          {#if normalizePlan.emptyDirectories.length > 200}
            <p class="muted">Mostrando 200 de {normalizePlan.emptyDirectories.length}.</p>
          {/if}
        </details>
      {/if}
    {/if}

    {#if normalize}
      <div class="config-stat-grid config-stat-grid-wide">
        <div class="config-stat">
          <span>Total</span>
          <strong>{normalize.total}</strong>
        </div>
        <div class="config-stat">
          <span>Procesados</span>
          <strong>{normalize.processed}</strong>
        </div>
        <div class="config-stat">
          <span>Movidos</span>
          <strong>{normalize.moved}</strong>
        </div>
        <div class="config-stat">
          <span>Fallidos</span>
          <strong>{normalize.failed}</strong>
        </div>
        <div class="config-stat">
          <span>Carpetas eliminadas</span>
          <strong>{normalize.removedDirectories}</strong>
        </div>
      </div>

      {#if normalize.running}
        <p class="badge muted">En curso…</p>
      {:else if normalize.finishedAt}
        <p class="badge ok" role="status" aria-live="polite">Finalizado</p>
      {/if}
      {#if normalize.lastError}
        <p class="error" role="alert">{normalize.lastError}</p>
      {/if}
      {#if normalize.warnings.length > 0}
        <details class="moves" open>
          <summary>Avisos de limpieza ({normalize.warnings.length})</summary>
          <ul class="move-list">
            {#each normalize.warnings as warning (warning)}
              <li>{warning}</li>
            {/each}
          </ul>
        </details>
      {/if}
    {/if}
  </section>
{:else if activeTab === 'metadatos'}
  <MetadataProvidersPanel />
{:else}
  <div>
    <ApiAccessPanel />
    <OpdsCheckPanel />
    <UpdatePanel />
  </div>
{/if}

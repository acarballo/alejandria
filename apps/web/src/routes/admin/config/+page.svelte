<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { AppSettings, NormalizePlan, NormalizeState, RescanState } from '@alejandria/shared';
  import { importApi } from '$lib/api/import';
  import { settingsApi } from '$lib/api/settings';
  import { askConfirm } from '$lib/stores/confirm.svelte';

  type ConfigTab = 'rutas' | 'mantenimiento';

  const requestedTab = $derived(page.url.searchParams.get('tab'));
  const activeTab = $derived<ConfigTab>(
    requestedTab === 'mantenimiento' ? 'mantenimiento' : 'rutas',
  );

  let settings = $state<AppSettings | null>(null);
  let libraryDir = $state('');
  let importDir = $state('');
  let loading = $state(true);
  let saving = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);

  let rescanPath = $state('');
  let rescan = $state<RescanState | null>(null);
  let rescanError = $state<string | null>(null);
  let pollTimer: ReturnType<typeof setTimeout> | undefined;

  let normalizePath = $state('');
  let normalizePlan = $state<NormalizePlan | null>(null);
  let normalize = $state<NormalizeState | null>(null);
  let normalizeError = $state<string | null>(null);
  let normalizePollTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    void (async () => {
      await load();
      await refreshRescan();
      await refreshNormalize();
    })();
  });

  onDestroy(() => {
    if (pollTimer) clearTimeout(pollTimer);
    if (normalizePollTimer) clearTimeout(normalizePollTimer);
  });

  function setTab(tab: ConfigTab): void {
    const url = tab === 'mantenimiento' ? '/admin/config?tab=mantenimiento' : '/admin/config';
    void goto(url, { replaceState: true, keepFocus: true, noScroll: true });
  }

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      const value = await settingsApi.get();
      settings = value;
      libraryDir = value.libraryDir;
      importDir = value.importDir;
      if (!rescanPath) {
        rescanPath = value.libraryDir;
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo cargar la configuración';
    } finally {
      loading = false;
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
      rescan = await importApi.rescan(rescanPath.trim() || undefined);
      schedulePoll();
    } catch (cause) {
      rescanError = cause instanceof Error ? cause.message : 'No se pudo iniciar el reescan';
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
    normalizeError = null;

    try {
      normalizePlan = await importApi.normalizePreview(normalizePath.trim() || undefined);
    } catch (cause) {
      normalizeError = cause instanceof Error ? cause.message : 'No se pudo previsualizar';
    }
  }

  async function applyNormalize(): Promise<void> {
    if (!normalizePlan) return;

    const moves = normalizePlan.moves.length;

    if (
      !(await askConfirm({
        title: 'Normalizar biblioteca',
        message: `${moves === 1 ? 'Se moverá' : 'Se moverán'} ${moves} ${moves === 1 ? 'libro' : 'libros'} a la estructura Autor/Título.`,
        details: [
          'Se moverán los EPUB y sus sidecars (metadata.opf y cover.jpg).',
          'Se crearán carpetas nuevas y se eliminarán las carpetas que queden vacías.',
          'Se actualizarán las rutas de los libros en la base de datos.',
          'Haz una copia de seguridad antes de continuar.',
        ],
        acknowledgement: 'Entiendo que se moverán archivos y carpetas existentes.',
        confirmLabel: moves === 1 ? 'Mover 1 libro' : `Mover ${moves} libros`,
        danger: true,
      }))
    ) {
      return;
    }

    normalizeError = null;

    try {
      normalize = await importApi.normalizeApply(normalizePath.trim() || undefined);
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

<section class="page-head">
  <div>
    <h1>Configuración</h1>
    <p class="muted">Rutas de almacenamiento, importación y mantenimiento.</p>
  </div>
</section>

<div class="filters">
  <button
    class="chip"
    class:active={activeTab === 'rutas'}
    type="button"
    onclick={() => setTab('rutas')}
  >
    Rutas
  </button>
  <button
    class="chip"
    class:active={activeTab === 'mantenimiento'}
    type="button"
    onclick={() => setTab('mantenimiento')}
  >
    Mantenimiento
  </button>
</div>

{#if loading}
  <p class="muted">Cargando…</p>
{:else if activeTab === 'rutas'}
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
      <p class="error">{error}</p>
    {/if}
    {#if success}
      <p class="badge ok">{success}</p>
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
{:else}
  <section class="section">
    <h2>Reescanear biblioteca</h2>

    <form
      class="form inline"
      onsubmit={(event) => {
        event.preventDefault();
        void startRescan();
      }}
    >
      <label>
        Reescanear carpeta
        <input bind:value={rescanPath} placeholder={settings?.libraryDir ?? ''} />
      </label>
      <button class="btn" type="submit" disabled={rescan?.running}>
        {rescan?.running ? 'Reescaneando…' : 'Reescan biblioteca'}
      </button>
    </form>

    <p class="muted">
      Importa en sitio los EPUB que ya están en esa carpeta, sin moverlos. Usa
      <code>metadata.opf</code> y <code>cover.jpg</code> si existen; si no, lee el EPUB.
    </p>

    {#if rescanError}
      <p class="error">{rescanError}</p>
    {/if}

    {#if rescan}
      <div class="rescan-status">
        <p class="muted">Ruta: {rescan.path ?? '—'}</p>
        <p>
          Total: {rescan.total} · Procesados: {rescan.processed} · Importados: {rescan.imported} · Omitidos:
          {rescan.skipped} · Fallidos: {rescan.failed}
        </p>
        {#if rescan.running}
          <p class="badge muted">En curso…</p>
        {:else if rescan.finishedAt}
          <p class="badge ok">Finalizado</p>
        {/if}
        {#if rescan.lastError}
          <p class="error">{rescan.lastError}</p>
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
      </div>
    {/if}
  </section>

  <section class="section">
    <h2>Normalizar estructura</h2>

    <form
      class="form inline"
      onsubmit={(event) => {
        event.preventDefault();
        void previewNormalize();
      }}
    >
      <label>
        Ruta a normalizar (opcional)
        <input bind:value={normalizePath} placeholder="Todas las rutas de la base de datos" />
      </label>
      <button class="btn btn-ghost" type="submit" disabled={normalize?.running}>
        Previsualizar
      </button>
      <button
        class="btn"
        type="button"
        onclick={applyNormalize}
        disabled={normalize?.running || !normalizePlan || normalizePlan.moves.length === 0}
      >
        Aplicar
      </button>
    </form>

    <p class="muted">
      Mueve EPUB y sidecars a <code>Autor/Título</code> y actualiza la base de datos. Haz una copia de
      seguridad antes de aplicar.
    </p>

    {#if normalizeError}
      <p class="error">{normalizeError}</p>
    {/if}

    {#if normalizePlan}
      <div class="rescan-status">
        <p>
          Libros: {normalizePlan.total} · A mover: {normalizePlan.moves.length} · Sin cambios:
          {normalizePlan.unchanged}
        </p>
        {#if normalizePlan.errors.length > 0}
          {#each normalizePlan.errors as message (message)}
            <p class="error">{message}</p>
          {/each}
        {/if}
      </div>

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
    {/if}

    {#if normalize}
      <div class="rescan-status">
        <p>
          Total: {normalize.total} · Procesados: {normalize.processed} · Movidos: {normalize.moved} ·
          Sin cambios: {normalize.unchanged} · Fallidos: {normalize.failed}
        </p>
        {#if normalize.running}
          <p class="badge muted">En curso…</p>
        {:else if normalize.finishedAt}
          <p class="badge ok">Finalizado</p>
        {/if}
        {#if normalize.lastError}
          <p class="error">{normalize.lastError}</p>
        {/if}
      </div>
    {/if}
  </section>
{/if}

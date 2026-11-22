<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import type { AppSettings, RescanState } from '@alejandria/shared';
  import { importApi } from '$lib/api/import';
  import { settingsApi } from '$lib/api/settings';
  import { auth } from '$lib/stores/auth.svelte';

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

  onMount(() => {
    void (async () => {
      await auth.load();
      if (!auth.isAdmin) {
        await goto('/login?redirectTo=/admin/settings');
        return;
      }
      await load();
      await refreshRescan();
    })();
  });

  onDestroy(() => {
    if (pollTimer) clearTimeout(pollTimer);
  });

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
</script>

<svelte:head>
  <title>Ajustes · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Ajustes</h1>
    <p class="muted">Rutas de almacenamiento e importación automática.</p>
  </div>
  <div class="head-links">
    <a class="btn btn-ghost" href="/admin/users">Usuarios</a>
  </div>
</section>

{#if loading}
  <p class="muted">Cargando…</p>
{:else}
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

  <section class="section">
    <h2>Mantenimiento</h2>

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
      </div>
    {/if}
  </section>
{/if}

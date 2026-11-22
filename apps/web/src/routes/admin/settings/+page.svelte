<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import type { AppSettings } from '@alejandria/shared';
  import { settingsApi } from '$lib/api/settings';
  import { auth } from '$lib/stores/auth.svelte';

  let settings = $state<AppSettings | null>(null);
  let libraryDir = $state('');
  let importDir = $state('');
  let loading = $state(true);
  let saving = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);

  onMount(() => {
    void (async () => {
      await auth.load();
      if (!auth.isAdmin) {
        await goto('/login?redirectTo=/admin/settings');
        return;
      }
      await load();
    })();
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
{/if}

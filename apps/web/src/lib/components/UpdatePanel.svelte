<script lang="ts">
  import { onMount } from 'svelte';
  import type { UpdateInfo } from '@alejandria/shared';
  import { systemApi } from '#lib/api/system.js';

  let info = $state<UpdateInfo | null>(null);
  let loading = $state(true);
  let checking = $state(false);
  let error = $state<string | null>(null);

  onMount(() => {
    void load();
  });

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      info = await systemApi.update();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo comprobar la actualización';
    } finally {
      loading = false;
    }
  }

  async function check(): Promise<void> {
    checking = true;
    error = null;

    try {
      info = await systemApi.checkUpdate();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo comprobar la actualización';
    } finally {
      checking = false;
    }
  }

  function dateLabel(value: string | null): string {
    return value ? new Date(value).toLocaleString('es-ES') : '—';
  }
</script>

<section class="section">
  <h2>Actualizaciones</h2>
  <p class="muted">
    Comprueba si hay una release más reciente. La actualización se sigue haciendo desde la consola
    con <code>ALEJANDRIA_VERSION</code>.
  </p>

  {#if loading}
    <p class="muted">Comprobando versión…</p>
  {:else if info}
    <div class="rescan-status">
      <p>
        Versión actual: <code>{info.currentVersion}</code> · Última disponible:
        <code>{info.latestVersion ?? '—'}</code>
      </p>
      <p>
        Estado:
        <span class="badge {info.error ? 'muted' : info.updateAvailable ? 'warn' : 'ok'}">
          {info.error
            ? 'No se pudo comprobar'
            : info.updateAvailable
              ? 'Actualización disponible'
              : 'Actualizado'}
        </span>
      </p>
      <p class="muted">
        Comprobado: {dateLabel(info.checkedAt)}
        {#if info.publishedAt}
          · Publicado: {dateLabel(info.publishedAt)}
        {/if}
      </p>
      {#if info.releaseUrl}
        <p>
          <a class="btn btn-ghost" href={info.releaseUrl} target="_blank" rel="noopener noreferrer">
            Ver release
          </a>
        </p>
      {/if}
      {#if info.error}
        <p class="error" role="alert">{info.error}</p>
      {/if}
    </div>
  {:else if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <div class="actions">
    <button class="btn" type="button" onclick={check} disabled={checking || loading}>
      {checking ? 'Comprobando…' : 'Comprobar de nuevo'}
    </button>
  </div>
</section>

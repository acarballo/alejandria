<script lang="ts">
  import type { OpdsCheck } from '@alejandria/shared';
  import { systemApi } from '#lib/api/system.js';

  let result = $state<OpdsCheck | null>(null);
  let checking = $state(false);
  let error = $state<string | null>(null);

  async function check(): Promise<void> {
    checking = true;
    error = null;

    try {
      result = await systemApi.checkOpds();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo comprobar OPDS';
    } finally {
      checking = false;
    }
  }

  function formatDate(value: string): string {
    return new Date(value).toLocaleString('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }
</script>

<section class="section">
  <h2>OPDS</h2>
  <p class="muted">
    Comprueba que los feeds OPDS 1.2 y 2.0 responden y que la descarga de EPUB requiere
    autenticación.
  </p>

  <div class="actions">
    <button class="btn" type="button" onclick={check} disabled={checking}>
      {checking ? 'Comprobando…' : 'Comprobar OPDS'}
    </button>
  </div>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  {#if result}
    <div class="rescan-status">
      <p class="muted">
        Comprobado: {formatDate(result.checkedAt)}
        {#if result.publicBaseUrl}
          · Base pública: <code>{result.publicBaseUrl}</code>
        {/if}
      </p>
    </div>

    <ul class="entity-list">
      {#each result.feeds as feed (feed.id)}
        <li class="opds-check-row">
          <div class="opds-check-main">
            <strong>{feed.label}</strong>
            <span class="muted">
              HTTP {feed.status ?? '—'} · {feed.contentType ?? 'sin content-type'} · {feed.itemCount ??
                '—'} elementos · {feed.latencyMs} ms
            </span>
            {#if feed.error}
              <span class="error" role="alert">{feed.error}</span>
            {/if}
          </div>
          <span class="badge {feed.ok ? 'ok' : 'warn'}">
            {feed.ok ? 'Correcto' : 'Error'}
          </span>
        </li>
      {/each}

      {#if result.protectedDownload}
        <li class="opds-check-row">
          <div class="opds-check-main">
            <strong>Descarga protegida</strong>
            <span class="muted">
              HTTP {result.protectedDownload.status ?? '—'} · sin credenciales
            </span>
            {#if result.protectedDownload.error}
              <span class="error" role="alert">{result.protectedDownload.error}</span>
            {/if}
          </div>
          <span class="badge {result.protectedDownload.ok ? 'ok' : 'warn'}">
            {result.protectedDownload.ok ? 'Correcto' : 'Error'}
          </span>
        </li>
      {/if}
    </ul>
  {/if}
</section>

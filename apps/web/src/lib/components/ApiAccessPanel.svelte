<script lang="ts">
  import { onMount } from 'svelte';
  import type { ApiAccessCheck, ApiAccessInfo } from '@alejandria/shared';
  import { systemApi } from '#lib/api/system.js';

  let info = $state<ApiAccessInfo | null>(null);
  let check = $state<ApiAccessCheck | null>(null);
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
      info = await systemApi.apiAccess();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo consultar el acceso a la API';
    } finally {
      loading = false;
    }
  }

  async function checkAccess(): Promise<void> {
    checking = true;
    error = null;

    try {
      check = await systemApi.checkApiAccess();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo comprobar el acceso';
    } finally {
      checking = false;
    }
  }

  function exposedLabel(value: boolean | null): string {
    if (value === null) return 'No se pudo comprobar';
    return value ? 'Expuesta en la red' : 'No accesible desde la red';
  }

  function exposedClass(value: boolean | null): string {
    if (value === null) return 'muted';
    return value ? 'warn' : 'ok';
  }
</script>

<section class="section">
  <h2>Acceso a la API</h2>
  <p class="muted">
    La API debe escuchar solo en local en LXC y quedar dentro de la red privada en Docker. En LXC,
    Nginx sigue siendo el único punto de entrada público.
  </p>

  {#if loading}
    <p class="muted">Cargando estado…</p>
  {:else if info}
    <div class="rescan-status">
      <p>
        Host configurado: <code>{info.configuredHost}</code> · Puerto:
        <code>{info.port}</code>
      </p>
      <p>
        Modo:
        <span class="badge {info.loopbackOnly ? 'ok' : 'warn'}">
          {info.loopbackOnly ? 'Solo local' : 'Todas las interfaces'}
        </span>
      </p>
    </div>
  {/if}

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <div class="actions">
    <button class="btn" type="button" onclick={checkAccess} disabled={checking}>
      {checking ? 'Comprobando…' : 'Comprobar acceso'}
    </button>
  </div>

  {#if check}
    <div class="rescan-status">
      <p>
        Resultado:
        <span class="badge {exposedClass(check.exposedOnNetwork)}">
          {exposedLabel(check.exposedOnNetwork)}
        </span>
      </p>
      <p class="muted">Comprobado: {new Date(check.checkedAt).toLocaleString('es-ES')}</p>
      {#each check.addresses as address (address.address)}
        <p class="muted">
          <code>{address.address}</code>: {address.reachable ? 'responde' : 'no responde'}
        </p>
      {/each}
      {#if check.error}
        <p class="error" role="alert">{check.error}</p>
      {/if}
    </div>
  {/if}
</section>

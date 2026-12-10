<script lang="ts">
  import { onMount } from 'svelte';
  import type { MetadataProviderInfo } from '@alejandria/shared';
  import { metadataApi } from '$lib/api/metadata';

  let providers = $state<MetadataProviderInfo[]>([]);
  let tokens = $state<Record<string, string>>({});
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let savingId = $state<string | null>(null);
  let testingId = $state<string | null>(null);

  onMount(() => {
    void load();
  });

  async function load(): Promise<void> {
    loading = true;
    error = null;

    try {
      providers = await metadataApi.providers();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudieron cargar los proveedores';
    } finally {
      loading = false;
    }
  }

  async function save(provider: MetadataProviderInfo): Promise<void> {
    savingId = provider.id;
    error = null;
    success = null;

    const token = tokens[provider.id]?.trim();

    try {
      await metadataApi.updateProvider(provider.id, {
        enabled: provider.enabled,
        ...(token ? { apiToken: token } : {}),
      });
      tokens = { ...tokens, [provider.id]: '' };
      await load();
      success = `${provider.label} actualizado.`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo guardar el proveedor';
    } finally {
      savingId = null;
    }
  }

  async function testProvider(provider: MetadataProviderInfo): Promise<void> {
    testingId = provider.id;
    error = null;
    success = null;

    try {
      await metadataApi.testProvider(provider.id);
      success = `Conexión con ${provider.label} correcta.`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo probar la conexión';
    } finally {
      testingId = null;
    }
  }

  async function clearToken(provider: MetadataProviderInfo): Promise<void> {
    savingId = provider.id;
    error = null;
    success = null;

    try {
      await metadataApi.updateProvider(provider.id, {
        enabled: provider.enabled,
        clearToken: true,
      });
      await load();
      success = `Token de ${provider.label} eliminado.`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo eliminar el token';
    } finally {
      savingId = null;
    }
  }

  function statusLabel(provider: MetadataProviderInfo): string {
    if (!provider.enabled) return 'Desactivado';
    if (!provider.configured) return 'Falta configuración';
    return 'Disponible';
  }

  function statusClass(provider: MetadataProviderInfo): string {
    if (!provider.enabled) return 'muted';
    if (!provider.configured) return 'warn';
    return 'ok';
  }
</script>

<section class="section">
  <h2>Motores de búsqueda de metadatos</h2>
  <p class="muted">
    Decide qué proveedores se usan al buscar ISBN. Los tokens se guardan solo en el servidor y nunca
    se devuelven al navegador.
  </p>

  {#if loading}
    <p class="muted">Cargando proveedores…</p>
  {:else}
    {#if error}
      <p class="error">{error}</p>
    {/if}
    {#if success}
      <p class="badge ok">{success}</p>
    {/if}

    <div class="admin-grid">
      {#each providers as provider (provider.id)}
        <form
          class="form panel"
          onsubmit={(event) => {
            event.preventDefault();
            void save(provider);
          }}
        >
          <div class="isbn-dialog-heading">
            <div>
              <h3>{provider.label}</h3>
              <p class="muted">{provider.description}</p>
            </div>
            <span class="badge {statusClass(provider)}">{statusLabel(provider)}</span>
          </div>

          <label class="checkbox-row">
            <input
              type="checkbox"
              bind:checked={provider.enabled}
              disabled={savingId !== null || testingId !== null}
            />
            Usar este proveedor
          </label>

          {#each provider.configFields as field (field.key)}
            <label>
              {field.label}
              <input
                type={field.type}
                bind:value={tokens[provider.id]}
                placeholder={provider.hasToken
                  ? 'Configurado; escribe para reemplazarlo'
                  : field.placeholder}
                disabled={savingId !== null || testingId !== null}
              />
            </label>
          {/each}

          {#if provider.configFields.length > 0}
            <p class="muted">
              {provider.hasToken ? 'Token configurado.' : 'Todavía no hay token configurado.'}
            </p>
          {/if}

          <div class="actions">
            <button class="btn" type="submit" disabled={savingId !== null || testingId !== null}>
              {savingId === provider.id ? 'Guardando…' : 'Guardar'}
            </button>
            {#if provider.testable}
              <button
                class="btn btn-ghost"
                type="button"
                onclick={() => void testProvider(provider)}
                disabled={!provider.configured || savingId !== null || testingId !== null}
              >
                {testingId === provider.id ? 'Probando…' : 'Probar conexión'}
              </button>
            {/if}
            {#if provider.hasToken}
              <button
                class="btn btn-ghost"
                type="button"
                onclick={() => void clearToken(provider)}
                disabled={savingId !== null || testingId !== null}
              >
                Borrar token
              </button>
            {/if}
          </div>
        </form>
      {/each}
    </div>
  {/if}
</section>

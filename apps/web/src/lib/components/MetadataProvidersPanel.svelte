<script lang="ts">
  import { onMount } from 'svelte';
  import type { MetadataProviderInfo } from '@alejandria/shared';
  import { metadataApi } from '#lib/api/metadata.js';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';

  let providers = $state<MetadataProviderInfo[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let savingId = $state<string | null>(null);
  let testingId = $state<string | null>(null);
  let editingId = $state<string | null>(null);
  let tokenInput = $state('');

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

  function updateProvider(updated: MetadataProviderInfo): void {
    providers = providers.map((provider) => (provider.id === updated.id ? updated : provider));
  }

  async function toggle(provider: MetadataProviderInfo, enabled: boolean): Promise<void> {
    const previous = provider.enabled;
    providers = providers.map((entry) =>
      entry.id === provider.id ? { ...entry, enabled } : entry,
    );
    savingId = provider.id;
    error = null;
    success = null;

    try {
      const updated = await metadataApi.updateProvider(provider.id, { enabled });
      updateProvider(updated);
      success = `${provider.label} ${enabled ? 'activado' : 'desactivado'}.`;
    } catch (cause) {
      providers = providers.map((entry) =>
        entry.id === provider.id ? { ...entry, enabled: previous } : entry,
      );
      error = cause instanceof Error ? cause.message : 'No se pudo guardar el proveedor';
    } finally {
      savingId = null;
    }
  }

  function startEdit(provider: MetadataProviderInfo): void {
    editingId = provider.id;
    tokenInput = '';
    error = null;
    success = null;
  }

  function cancelEdit(): void {
    editingId = null;
    tokenInput = '';
  }

  async function saveToken(event: SubmitEvent, provider: MetadataProviderInfo): Promise<void> {
    event.preventDefault();
    const token = tokenInput.trim();
    if (!token) {
      error = 'El token no puede estar vacío.';
      return;
    }

    savingId = provider.id;
    error = null;
    success = null;

    try {
      const updated = await metadataApi.updateProvider(provider.id, { apiToken: token });
      updateProvider(updated);
      editingId = null;
      tokenInput = '';
      success = `Token de ${provider.label} actualizado.`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo guardar el token';
    } finally {
      savingId = null;
    }
  }

  async function clearToken(provider: MetadataProviderInfo): Promise<void> {
    if (
      !(await askConfirm({
        title: `Borrar token de ${provider.label}`,
        message: 'El proveedor dejará de estar configurado hasta que añadas otro token.',
        confirmLabel: 'Borrar token',
        danger: true,
      }))
    ) {
      return;
    }

    savingId = provider.id;
    error = null;
    success = null;

    try {
      const updated = await metadataApi.updateProvider(provider.id, { clearToken: true });
      updateProvider(updated);
      success = `Token de ${provider.label} eliminado.`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo eliminar el token';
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
      <p class="error" role="alert">{error}</p>
    {/if}
    {#if success}
      <p class="badge ok" role="status" aria-live="polite">{success}</p>
    {/if}

    <div class="admin-grid">
      {#each providers as provider (provider.id)}
        <article class="panel metadata-provider-card">
          <div class="metadata-provider-head">
            <div>
              <h3>{provider.label}</h3>
              <p class="muted">{provider.description}</p>
            </div>
            <span class="badge {statusClass(provider)}">{statusLabel(provider)}</span>
          </div>

          <label class="switch-control">
            <input
              type="checkbox"
              checked={provider.enabled}
              disabled={savingId !== null || testingId !== null}
              onchange={(event) => void toggle(provider, event.currentTarget.checked)}
            />
            <span class="switch-track" aria-hidden="true"></span>
            <span>Activo</span>
          </label>

          {#if provider.configFields.length > 0}
            {@const field = provider.configFields[0]}
            <div class="metadata-token">
              <span class="metadata-token-label">{field.label}</span>

              {#if editingId === provider.id}
                <form
                  class="metadata-token-form"
                  onsubmit={(event) => void saveToken(event, provider)}
                >
                  <input
                    type={field.type}
                    bind:value={tokenInput}
                    placeholder={field.placeholder}
                    autocomplete="off"
                    disabled={savingId !== null}
                  />
                  <button class="btn" type="submit" disabled={savingId !== null}>
                    {savingId === provider.id ? 'Guardando…' : 'Guardar token'}
                  </button>
                  <button
                    class="btn btn-ghost"
                    type="button"
                    onclick={cancelEdit}
                    disabled={savingId !== null}
                  >
                    Cancelar
                  </button>
                </form>
              {:else if provider.hasToken}
                <div class="metadata-token-summary">
                  <code>{provider.tokenPreview ?? '••••••'}</code>
                  <button class="btn btn-ghost" type="button" onclick={() => startEdit(provider)}>
                    Editar
                  </button>
                  <button
                    class="btn btn-ghost"
                    type="button"
                    onclick={() => void clearToken(provider)}
                    disabled={savingId !== null}
                  >
                    Borrar
                  </button>
                </div>
              {:else}
                <div class="metadata-token-summary">
                  <span class="muted">Sin token configurado.</span>
                  <button class="btn btn-ghost" type="button" onclick={() => startEdit(provider)}>
                    Añadir token
                  </button>
                </div>
              {/if}
            </div>
          {/if}

          <div class="actions">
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
          </div>
        </article>
      {/each}
    </div>
  {/if}
</section>

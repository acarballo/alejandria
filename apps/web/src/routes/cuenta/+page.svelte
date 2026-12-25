<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { SessionUser, ThemeId } from '@alejandria/shared';
  import { apiFetch } from '#lib/api/client.js';
  import { APP_THEMES } from '#lib/app-themes.js';
  import Icon from '#lib/components/Icon.svelte';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { theme } from '#lib/stores/theme.svelte.js';

  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmPassword = $state('');
  let saving = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let savingTheme = $state(false);
  let themeError = $state<string | null>(null);

  onMount(() => {
    void (async () => {
      await auth.load();
      if (!auth.user) {
        await goto(`/login?redirectTo=${encodeURIComponent(page.url.pathname)}`);
      }
    })();
  });

  async function selectTheme(id: ThemeId): Promise<void> {
    if (theme.current === id || savingTheme) {
      return;
    }

    const previous = theme.current;
    savingTheme = true;
    themeError = null;
    theme.apply(id);

    try {
      const updated = await apiFetch<SessionUser>('/auth/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: id }),
      });
      auth.setUser(updated);
    } catch (e) {
      theme.apply(previous);
      themeError = e instanceof Error ? e.message : 'No se pudo guardar la apariencia';
    } finally {
      savingTheme = false;
    }
  }

  async function changePassword(event: SubmitEvent) {
    event.preventDefault();
    error = null;
    success = null;

    if (newPassword !== confirmPassword) {
      error = 'Las contraseñas no coinciden';
      return;
    }

    saving = true;

    try {
      await apiFetch<void>('/auth/password', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      currentPassword = '';
      newPassword = '';
      confirmPassword = '';
      success = 'Contraseña actualizada.';
    } catch (e) {
      error = e instanceof Error ? e.message : 'Error al cambiar la contraseña';
    } finally {
      saving = false;
    }
  }
</script>

<svelte:head>
  <title>Mi cuenta · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Mi cuenta</h1>
    <p class="muted">Datos de tu sesión y cambio de contraseña.</p>
  </div>
</section>

{#if auth.user}
  <div class="account-grid">
    <section class="panel">
      <h2>Cuenta</h2>
      <dl class="account-data">
        <dt>Usuario</dt>
        <dd>{auth.user.username}</dd>
        <dt>Email</dt>
        <dd>{auth.user.email}</dd>
        <dt>Rol</dt>
        <dd>{auth.user.role === 'ADMIN' ? 'Administrador' : 'Lector'}</dd>
      </dl>
    </section>

    <section class="panel">
      <h2>Cambiar contraseña</h2>

      <form class="form" onsubmit={changePassword}>
        <label>
          Contraseña actual
          <input
            type="password"
            bind:value={currentPassword}
            required
            autocomplete="current-password"
          />
        </label>

        <label>
          Nueva contraseña
          <input
            type="password"
            bind:value={newPassword}
            required
            minlength="8"
            autocomplete="new-password"
          />
        </label>

        <label>
          Repetir contraseña
          <input
            type="password"
            bind:value={confirmPassword}
            required
            minlength="8"
            autocomplete="new-password"
          />
        </label>

        {#if error}
          <p class="error" role="alert">{error}</p>
        {/if}
        {#if success}
          <p class="badge ok" role="status" aria-live="polite">{success}</p>
        {/if}

        <div class="actions">
          <button class="btn" type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Cambiar contraseña'}
          </button>
        </div>
      </form>
    </section>

    <section class="panel account-theme-panel">
      <h2>Apariencia</h2>
      <p class="muted">Elige cómo quieres ver Alejandría. La apariencia se guarda en tu cuenta.</p>

      {#if themeError}
        <p class="error" role="alert">{themeError}</p>
      {/if}

      <div class="appearance-options">
        {#each APP_THEMES as option (option.id)}
          <button
            class="appearance-option"
            class:active={theme.current === option.id}
            type="button"
            aria-pressed={theme.current === option.id}
            disabled={savingTheme}
            onclick={() => selectTheme(option.id)}
          >
            <span class="appearance-preview" data-theme={option.id} aria-hidden="true"></span>
            <span class="appearance-option-copy">
              <strong>{option.name}</strong>
              <span class="muted">{option.description}</span>
            </span>
            {#if theme.current === option.id}
              <span class="appearance-check"><Icon name="check" size={16} /></span>
            {/if}
          </button>
        {/each}
      </div>
    </section>
  </div>
{:else if !auth.loading}
  <p class="muted">Inicia sesión para gestionar tu cuenta.</p>
{/if}

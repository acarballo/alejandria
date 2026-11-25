<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { apiFetch } from '$lib/api/client';
  import { auth } from '$lib/stores/auth.svelte';

  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmPassword = $state('');
  let saving = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);

  onMount(() => {
    void (async () => {
      await auth.load();
      if (!auth.user) {
        await goto(`/login?redirectTo=${encodeURIComponent(page.url.pathname)}`);
      }
    })();
  });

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
          <p class="error">{error}</p>
        {/if}
        {#if success}
          <p class="badge ok">{success}</p>
        {/if}

        <div class="actions">
          <button class="btn" type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Cambiar contraseña'}
          </button>
        </div>
      </form>
    </section>
  </div>
{:else if !auth.loading}
  <p class="muted">Inicia sesión para gestionar tu cuenta.</p>
{/if}

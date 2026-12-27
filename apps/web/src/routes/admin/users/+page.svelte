<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { SessionUser, UserRole } from '@alejandria/shared';
  import { apiFetch } from '#lib/api/client.js';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';

  let users = $state<SessionUser[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);

  let newUserOpen = $state(false);
  let email = $state('');
  let username = $state('');
  let password = $state('');
  let role = $state<UserRole>('READER');
  let canUpload = $state(false);
  let creating = $state(false);
  let updatingUploadId = $state<string | null>(null);

  let passwordUser = $state<SessionUser | null>(null);
  let newPassword = $state('');
  let confirmPassword = $state('');
  let savingPassword = $state(false);
  let passwordInput = $state<HTMLInputElement | null>(null);

  onMount(() => {
    if (page.url.searchParams.get('new') === '1') {
      newUserOpen = true;
    }
    void refresh();
  });

  async function refresh() {
    loading = true;
    try {
      users = await apiFetch<SessionUser[]>('/users');
    } catch (e) {
      error = e instanceof Error ? e.message : 'Error al cargar usuarios';
    } finally {
      loading = false;
    }
  }

  function toggleNewUser() {
    if (newUserOpen) {
      closeNewUser();
    } else {
      closePassword();
      error = null;
      success = null;
      newUserOpen = true;
    }
  }

  function closeNewUser() {
    newUserOpen = false;
    if (page.url.searchParams.has('new')) {
      void goto('/admin/users', { replace: true, reset: false });
    }
  }

  function openPassword(user: SessionUser) {
    if (newUserOpen) {
      closeNewUser();
    }
    passwordUser = user;
    newPassword = '';
    confirmPassword = '';
    error = null;
    success = null;
    void tick().then(() => {
      passwordInput?.scrollIntoView({ block: 'center' });
      passwordInput?.focus();
    });
  }

  function closePassword() {
    passwordUser = null;
    newPassword = '';
    confirmPassword = '';
    error = null;
  }

  async function changePassword(event: SubmitEvent) {
    event.preventDefault();
    if (!passwordUser) {
      return;
    }

    error = null;
    success = null;

    if (newPassword !== confirmPassword) {
      error = 'Las contraseñas no coinciden';
      return;
    }

    savingPassword = true;

    try {
      await apiFetch<SessionUser>(`/users/${passwordUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword }),
      });
      success = `Contraseña actualizada para ${passwordUser.username}.`;
      closePassword();
    } catch (e) {
      error = e instanceof Error ? e.message : 'Error al cambiar la contraseña';
    } finally {
      savingPassword = false;
    }
  }

  async function createUser(event: SubmitEvent) {
    event.preventDefault();
    creating = true;
    error = null;
    success = null;

    try {
      const created = await apiFetch<SessionUser>('/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, username, password, role, canUpload }),
      });
      email = '';
      username = '';
      password = '';
      role = 'READER';
      canUpload = false;
      closeNewUser();
      await refresh();
      success = `Usuario ${created.username} creado.`;
    } catch (e) {
      error = e instanceof Error ? e.message : 'Error al crear usuario';
    } finally {
      creating = false;
    }
  }

  async function toggleUpload(user: SessionUser, value: boolean): Promise<void> {
    if (user.role === 'ADMIN') return;

    const previous = user.canUpload;
    users = users.map((entry) => (entry.id === user.id ? { ...entry, canUpload: value } : entry));
    updatingUploadId = user.id;
    error = null;
    success = null;

    try {
      const updated = await apiFetch<SessionUser>(`/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ canUpload: value }),
      });
      users = users.map((entry) => (entry.id === updated.id ? updated : entry));
      success = `Permiso de subida ${value ? 'activado' : 'desactivado'} para ${user.username}.`;
    } catch (e) {
      users = users.map((entry) =>
        entry.id === user.id ? { ...entry, canUpload: previous } : entry,
      );
      error = e instanceof Error ? e.message : 'Error al actualizar el permiso de subida';
    } finally {
      updatingUploadId = null;
    }
  }

  async function removeUser(user: SessionUser) {
    if (
      !(await askConfirm({
        title: 'Eliminar usuario',
        message: `¿Eliminar a ${user.username}?`,
        confirmLabel: 'Eliminar',
        danger: true,
      }))
    ) {
      return;
    }

    error = null;
    success = null;
    try {
      await apiFetch<void>(`/users/${user.id}`, { method: 'DELETE' });
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : 'Error al eliminar usuario';
    }
  }
</script>

<svelte:head>
  <title>Usuarios · Alejandría</title>
</svelte:head>

<section class="page-head">
  <div>
    <h1>Usuarios</h1>
    <p class="muted">Altas, roles y accesos.</p>
  </div>
  <div class="head-links">
    <button class="btn" onclick={toggleNewUser}>
      {newUserOpen ? 'Cerrar' : 'Nuevo usuario'}
    </button>
  </div>
</section>

{#if error}
  <p class="error" role="alert">{error}</p>
{/if}

{#if success}
  <p class="badge ok" role="status" aria-live="polite">{success}</p>
{/if}

{#if newUserOpen}
  <form class="form panel" onsubmit={createUser}>
    <h2>Nuevo usuario</h2>
    <label>Email <input type="email" bind:value={email} required /></label>
    <label>Usuario <input bind:value={username} required minlength="3" /></label>
    <label>Contraseña <input type="password" bind:value={password} required minlength="8" /></label>
    <label>
      Rol
      <select bind:value={role}>
        <option value="READER">Lector</option>
        <option value="ADMIN">Administrador</option>
      </select>
    </label>
    <label class="checkbox-row">
      <input type="checkbox" bind:checked={canUpload} disabled={role === 'ADMIN'} />
      Puede subir EPUB
    </label>
    <div class="actions">
      <button class="btn" type="submit" disabled={creating}>
        {creating ? 'Creando…' : 'Crear usuario'}
      </button>
      <button class="btn btn-ghost" type="button" onclick={closeNewUser}>Cancelar</button>
    </div>
  </form>
{/if}

{#if passwordUser}
  <form class="form panel" onsubmit={changePassword}>
    <h2>Cambiar contraseña</h2>
    <p class="muted">Usuario: <strong>{passwordUser.username}</strong></p>
    <label>
      Nueva contraseña
      <input
        bind:this={passwordInput}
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
    <div class="actions">
      <button class="btn" type="submit" disabled={savingPassword}>
        {savingPassword ? 'Guardando…' : 'Cambiar contraseña'}
      </button>
      <button class="btn btn-ghost" type="button" onclick={closePassword}>Cancelar</button>
    </div>
  </form>
{/if}

{#if loading}
  <p class="muted loading-state" role="status" aria-live="polite">
    <span class="loading-spinner" aria-hidden="true"></span>
    Cargando…
  </p>
{:else}
  <div class="table-scroll">
    <table class="table users-table">
      <thead>
        <tr><th>Usuario</th><th>Email</th><th>Rol</th><th>Subida</th><th></th></tr>
      </thead>
      <tbody>
        {#each users as user (user.id)}
          <tr>
            <td data-label="Usuario">{user.username}</td>
            <td data-label="Email">{user.email}</td>
            <td data-label="Rol">{user.role === 'ADMIN' ? 'Administrador' : 'Lector'}</td>
            <td data-label="Subida">
              <label class="switch-control">
                <input
                  type="checkbox"
                  checked={user.role === 'ADMIN' || user.canUpload}
                  disabled={user.role === 'ADMIN' || updatingUploadId === user.id}
                  onchange={(event) => void toggleUpload(user, event.currentTarget.checked)}
                />
                <span class="switch-track" aria-hidden="true"></span>
                <span>{user.role === 'ADMIN' || user.canUpload ? 'Sí' : 'No'}</span>
              </label>
            </td>
            <td data-label="Acciones">
              <div class="row-actions">
                <button class="btn btn-ghost" onclick={() => openPassword(user)}>Contraseña</button>
                {#if user.id !== auth.user?.id}
                  <button class="btn btn-danger" onclick={() => removeUser(user)}>Eliminar</button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

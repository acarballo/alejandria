<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { SessionUser, UserRole } from '@alejandria/shared';
  import { apiFetch } from '$lib/api/client';
  import { auth } from '$lib/stores/auth.svelte';
  import { askConfirm } from '$lib/stores/confirm.svelte';

  let users = $state<SessionUser[]>([]);
  let loading = $state(true);
  let error = $state<string | null>(null);

  let newUserOpen = $state(false);
  let email = $state('');
  let username = $state('');
  let password = $state('');
  let role = $state<UserRole>('READER');
  let creating = $state(false);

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
      newUserOpen = true;
    }
  }

  function closeNewUser() {
    newUserOpen = false;
    if (page.url.searchParams.has('new')) {
      void goto('/admin/users', { replaceState: true, keepFocus: true, noScroll: true });
    }
  }

  async function createUser(event: SubmitEvent) {
    event.preventDefault();
    creating = true;
    error = null;

    try {
      await apiFetch<SessionUser>('/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, username, password, role }),
      });
      email = '';
      username = '';
      password = '';
      role = 'READER';
      closeNewUser();
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : 'Error al crear usuario';
    } finally {
      creating = false;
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
  <p class="error">{error}</p>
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
    <div class="actions">
      <button class="btn" type="submit" disabled={creating}>
        {creating ? 'Creando…' : 'Crear usuario'}
      </button>
      <button class="btn btn-ghost" type="button" onclick={closeNewUser}>Cancelar</button>
    </div>
  </form>
{/if}

{#if loading}
  <p class="muted">Cargando…</p>
{:else}
  <table class="table">
    <thead>
      <tr><th>Usuario</th><th>Email</th><th>Rol</th><th></th></tr>
    </thead>
    <tbody>
      {#each users as user (user.id)}
        <tr>
          <td>{user.username}</td>
          <td>{user.email}</td>
          <td>{user.role === 'ADMIN' ? 'Administrador' : 'Lector'}</td>
          <td>
            {#if user.id !== auth.user?.id}
              <button class="btn btn-danger" onclick={() => removeUser(user)}>Eliminar</button>
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { auth } from '#lib/stores/auth.svelte.js';
  import Icon from './Icon.svelte';

  let menu = $state<HTMLDetailsElement>();

  const initial = $derived(auth.user?.username.charAt(0).toUpperCase() ?? '');

  onMount(() => {
    const handlePointer = (event: MouseEvent): void => {
      if (menu?.open && !menu.contains(event.target as Node)) {
        menu.open = false;
      }
    };
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && menu?.open) {
        menu.open = false;
      }
    };

    document.addEventListener('click', handlePointer);
    document.addEventListener('keydown', handleKey);

    return () => {
      document.removeEventListener('click', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  });

  function close(): void {
    if (menu) {
      menu.open = false;
    }
  }

  async function logout(): Promise<void> {
    close();
    await auth.logout();
    await goto('/login');
  }
</script>

{#if auth.loading}
  <span class="user-loading" aria-label="Cargando sesión">…</span>
{:else if auth.user}
  <details class="user-menu" bind:this={menu}>
    <summary aria-label="Menú de usuario" title={auth.user.username}>
      <span class="user-avatar">{initial}</span>
    </summary>

    <div class="user-menu-panel">
      <div class="user-menu-head">
        <strong>{auth.user.username}</strong>
        <span class="muted">{auth.user.email}</span>
      </div>

      <a href="/cuenta" onclick={close}>Mi cuenta</a>
      {#if auth.isAdmin}
        <a href="/admin" onclick={close}>Administración</a>
      {/if}
      <button type="button" onclick={logout}>Salir</button>
    </div>
  </details>
{:else}
  <a class="btn btn-ghost account-login" href="/login">
    <Icon name="user" size={16} />
    Entrar
  </a>
{/if}

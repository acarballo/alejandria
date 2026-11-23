<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { auth } from '$lib/stores/auth.svelte';
  import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';

  let { children } = $props();

  const isReader = $derived(/^\/books\/[^/]+\/read\/?$/.test(page.url.pathname));

  onMount(() => {
    void auth.load();
  });

  async function handleLogout() {
    await auth.logout();
    await goto('/login');
  }
</script>

{#if isReader}
  {@render children()}
{:else}
  <div class="app">
    <header class="topbar">
      <a class="brand" href="/">Alejandría</a>
      <nav>
        <a href="/" aria-current={page.url.pathname === '/' ? 'page' : undefined}>Biblioteca</a>
        <a
          href="/authors"
          aria-current={page.url.pathname.startsWith('/authors') ? 'page' : undefined}
        >
          Autores
        </a>
        <a
          href="/series"
          aria-current={page.url.pathname.startsWith('/series') ? 'page' : undefined}
        >
          Series
        </a>
        {#if auth.user}
          <a
            href="/mi-biblioteca"
            aria-current={page.url.pathname.startsWith('/mi-biblioteca') ? 'page' : undefined}
          >
            Mi biblioteca
          </a>
        {/if}
        {#if auth.isAdmin}
          <a
            href="/admin/users"
            aria-current={page.url.pathname.startsWith('/admin/users') ? 'page' : undefined}
          >
            Usuarios
          </a>
          <a
            href="/admin/incidencias"
            title="Problemas actuales para corregir"
            aria-current={page.url.pathname.startsWith('/admin/incidencias') ? 'page' : undefined}
          >
            Incidencias
          </a>
          <a
            href="/admin/settings"
            aria-current={page.url.pathname.startsWith('/admin/settings') ? 'page' : undefined}
          >
            Ajustes
          </a>
        {/if}
      </nav>
      <div class="session">
        {#if auth.loading}
          <span class="muted">…</span>
        {:else if auth.user}
          <span class="muted">{auth.user.username}</span>
          <button class="btn btn-ghost" onclick={handleLogout}>Salir</button>
        {:else}
          <span class="badge muted" title="Puedes explorar el catálogo sin cuenta">
            Modo consulta
          </span>
          <a class="btn btn-ghost" href="/login">Entrar</a>
        {/if}
      </div>
    </header>
    <main>
      {@render children()}
    </main>
  </div>
{/if}

<ConfirmDialog />

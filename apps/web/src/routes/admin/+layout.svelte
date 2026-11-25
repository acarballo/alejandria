<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { auth } from '$lib/stores/auth.svelte';

  let { children } = $props();

  let ready = $state(false);

  const links = [
    { href: '/admin', label: 'Resumen', matches: (path: string) => path === '/admin' },
    {
      href: '/admin/users',
      label: 'Usuarios',
      matches: (path: string) => path.startsWith('/admin/users'),
    },
    {
      href: '/admin/config',
      label: 'Configuración',
      matches: (path: string) =>
        path.startsWith('/admin/config') || path.startsWith('/admin/settings'),
    },
    {
      href: '/admin/calidad',
      label: 'Calidad de datos',
      matches: (path: string) =>
        path.startsWith('/admin/calidad') || path.startsWith('/admin/incidencias'),
    },
  ];

  onMount(() => {
    void (async () => {
      await auth.load();

      if (auth.isAdmin) {
        ready = true;
        return;
      }

      if (auth.user) {
        await goto('/');
        return;
      }

      await goto(`/login?redirectTo=${encodeURIComponent(page.url.pathname + page.url.search)}`);
    })();
  });
</script>

{#if ready}
  <div class="admin-shell">
    <aside class="admin-nav" aria-label="Administración">
      {#each links as link (link.href)}
        <a href={link.href} aria-current={link.matches(page.url.pathname) ? 'page' : undefined}>
          {link.label}
        </a>
      {/each}
    </aside>

    <div class="admin-content">
      {@render children()}
    </div>
  </div>
{:else}
  <p class="muted">Comprobando permisos…</p>
{/if}

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import Icon from '#lib/components/Icon.svelte';
  import { auth } from '#lib/stores/auth.svelte.js';

  interface AdminNavLink {
    href: string;
    label: string;
    matches: (path: string) => boolean;
    children?: Array<{
      href: string;
      label: string;
      matches: (path: string, tab: string | null) => boolean;
    }>;
  }

  let { children } = $props();

  let ready = $state(false);
  let denied = $state(false);
  let configOpen = $state(false);
  let nav = $state<HTMLElement | null>(null);

  const links: AdminNavLink[] = [
    { href: '/admin', label: 'Resumen', matches: (path) => path === '/admin' },
    {
      href: '/admin/users',
      label: 'Usuarios',
      matches: (path) => path.startsWith('/admin/users'),
    },
    {
      href: '/admin/config',
      label: 'Configuración',
      matches: (path) => path.startsWith('/admin/config') || path.startsWith('/admin/settings'),
      children: [
        {
          href: '/admin/config',
          label: 'Rutas',
          matches: (path, tab) => path === '/admin/config' && (!tab || tab === 'rutas'),
        },
        {
          href: '/admin/config?tab=mantenimiento',
          label: 'Mantenimiento',
          matches: (path, tab) => path === '/admin/config' && tab === 'mantenimiento',
        },
        {
          href: '/admin/config?tab=metadatos',
          label: 'Metadatos',
          matches: (path, tab) => path === '/admin/config' && tab === 'metadatos',
        },
        {
          href: '/admin/config?tab=sistema',
          label: 'Sistema',
          matches: (path, tab) => path === '/admin/config' && tab === 'sistema',
        },
      ],
    },
    {
      href: '/admin/calidad',
      label: 'Calidad de datos',
      matches: (path) => path.startsWith('/admin/calidad') || path.startsWith('/admin/incidencias'),
    },
    {
      href: '/admin/categorias',
      label: 'Categorías',
      matches: (path) => path.startsWith('/admin/categorias') || path.startsWith('/admin/temas'),
    },
  ];

  const currentPath = $derived(page.url.pathname);
  const currentTab = $derived(page.url.searchParams.get('tab'));
  const configActive = $derived(
    currentPath.startsWith('/admin/config') || currentPath.startsWith('/admin/settings'),
  );

  $effect(() => {
    if (configActive) {
      configOpen = true;
    }
  });

  $effect(() => {
    const path = currentPath;
    const tab = currentTab;
    const open = configOpen;
    if (!ready || !nav) return;

    const currentNav = nav;
    void tick().then(() => {
      const active = currentNav.querySelector<HTMLElement>('a[aria-current="page"]');
      active?.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  });

  onMount(() => {
    void (async () => {
      await auth.load();

      if (auth.isAdmin) {
        ready = true;
        return;
      }

      if (auth.user) {
        denied = true;
        return;
      }

      await goto(`/login?redirectTo=${encodeURIComponent(page.url.pathname + page.url.search)}`);
    })();
  });
</script>

{#if ready}
  <div class="admin-shell">
    <aside class="admin-nav" aria-label="Administración" bind:this={nav}>
      {#each links as link (link.href)}
        {#if link.children}
          <div class="admin-nav-group">
            <div class="admin-nav-parent" class:active={link.matches(currentPath)}>
              <a href={link.href} aria-current={link.matches(currentPath) ? 'page' : undefined}>
                {link.label}
              </a>
              <button
                class="admin-nav-toggle"
                type="button"
                aria-label={configOpen ? 'Plegar Configuración' : 'Desplegar Configuración'}
                aria-expanded={configOpen}
                aria-controls="admin-config-nav"
                onclick={() => (configOpen = !configOpen)}
              >
                <Icon name="chevron-down" size={14} />
              </button>
            </div>

            {#if configOpen}
              <div id="admin-config-nav" class="admin-nav-sub">
                {#each link.children as child (child.href)}
                  <a
                    href={child.href}
                    aria-current={child.matches(currentPath, currentTab) ? 'page' : undefined}
                  >
                    {child.label}
                  </a>
                {/each}
              </div>
            {/if}
          </div>
        {:else}
          <a href={link.href} aria-current={link.matches(currentPath) ? 'page' : undefined}>
            {link.label}
          </a>
        {/if}
      {/each}
    </aside>

    <div class="admin-content">
      {@render children()}
    </div>
  </div>
{:else if denied}
  <section class="panel narrow">
    <h1>Sin permisos</h1>
    <p class="muted">Tu cuenta no tiene permisos de administración.</p>
    <div class="head-links">
      <a class="btn" href="/">Inicio</a>
      <a class="btn btn-ghost" href="/mi-biblioteca">Mi biblioteca</a>
    </div>
  </section>
{:else}
  <p class="muted">Comprobando permisos…</p>
{/if}

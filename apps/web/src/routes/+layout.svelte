<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import UserMenu from '$lib/components/UserMenu.svelte';
  import { auth } from '$lib/stores/auth.svelte';
  import { theme } from '$lib/stores/theme.svelte';

  let { children } = $props();

  const isReader = $derived(/^\/books\/[^/]+\/read\/?$/.test(page.url.pathname));
  const appTheme = $derived(theme.definition);
  const catalogActive = $derived(
    ['/explorar', '/books', '/authors', '/series'].some(
      (prefix) => page.url.pathname === prefix || page.url.pathname.startsWith(`${prefix}/`),
    ),
  );
  const canUpload = $derived(
    Boolean(auth.user && (auth.user.role === 'ADMIN' || auth.user.canUpload)),
  );
  let navOpen = $state(false);
  let navEl = $state<HTMLElement>();
  let navToggle = $state<HTMLButtonElement>();

  if (browser) {
    theme.init();
  }

  onMount(() => {
    void auth.load();

    const closeOnPointer = (event: PointerEvent): void => {
      if (!navOpen) return;
      const target = event.target as Node | null;
      if (target && (navEl?.contains(target) || navToggle?.contains(target))) return;
      navOpen = false;
    };
    const closeOnKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') navOpen = false;
    };

    document.addEventListener('pointerdown', closeOnPointer);
    document.addEventListener('keydown', closeOnKey);

    return () => {
      document.removeEventListener('pointerdown', closeOnPointer);
      document.removeEventListener('keydown', closeOnKey);
    };
  });

  $effect(() => {
    const userTheme = auth.user?.theme;
    if (userTheme) {
      theme.apply(userTheme);
    }
  });

  afterNavigate(() => {
    navOpen = false;
  });
</script>

{#if isReader}
  {@render children()}
{:else}
  <div class="app">
    <header class="topbar">
      <a class="brand" href="/">
        <img class="brand-mark" src={appTheme.logo} alt="" />
        <span>Alejandría</span>
      </a>

      <button
        class="nav-toggle"
        bind:this={navToggle}
        type="button"
        aria-label={navOpen ? 'Cerrar menú' : 'Abrir menú'}
        aria-expanded={navOpen}
        aria-controls="main-nav"
        onclick={() => (navOpen = !navOpen)}
      >
        <Icon name={navOpen ? 'close' : 'menu'} size={22} />
      </button>

      <nav id="main-nav" class:open={navOpen} bind:this={navEl}>
        <a href="/" aria-current={page.url.pathname === '/' ? 'page' : undefined}>Inicio</a>
        <a href="/explorar" aria-current={catalogActive ? 'page' : undefined}>Explorar</a>
        <a
          href="/categorias"
          aria-current={page.url.pathname.startsWith('/categorias') ? 'page' : undefined}
        >
          Categorías
        </a>
        <a
          href="/mi-biblioteca"
          aria-current={page.url.pathname.startsWith('/mi-biblioteca') ? 'page' : undefined}
        >
          Mi Biblioteca
        </a>
        {#if canUpload}
          <a
            href="/importar"
            aria-current={page.url.pathname.startsWith('/importar') ? 'page' : undefined}
          >
            Importar
          </a>
        {/if}
        <a
          href="/acerca-de"
          aria-current={page.url.pathname.startsWith('/acerca-de') ? 'page' : undefined}
        >
          Acerca de
        </a>
      </nav>

      <div class="session">
        <UserMenu />
      </div>
    </header>

    {#if navOpen}
      <button
        class="nav-backdrop"
        type="button"
        aria-label="Cerrar menú"
        onclick={() => (navOpen = false)}
      ></button>
    {/if}

    <main class:home-main={page.url.pathname === '/'}>
      {@render children()}
    </main>
  </div>
{/if}

<ConfirmDialog />

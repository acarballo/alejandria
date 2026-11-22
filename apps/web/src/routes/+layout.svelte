<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';

  let { children } = $props();
</script>

<div class="app">
  <header class="topbar">
    <a class="brand" href="/">Alejandría</a>
    <nav>
      <a href="/" aria-current={page.url.pathname === '/' ? 'page' : undefined}>Biblioteca</a>
    </nav>
  </header>
  <main>
    {@render children()}
  </main>
</div>

<script lang="ts">
  import { onMount } from 'svelte';
  import { auth } from '$lib/stores/auth.svelte';

  onMount(() => {
    void auth.load();
  });
</script>

<section class="hero">
  <h1>Alejandría</h1>
  <p class="lead">Biblioteca personal de ePubs.</p>

  {#if auth.loading}
    <p class="badge muted">Cargando…</p>
  {:else if auth.user}
    <p class="badge ok">Sesión iniciada como {auth.user.username} · {auth.user.role}</p>
  {:else}
    <p class="badge muted">No has iniciado sesión.</p>
    <a class="btn" href="/login">Entrar</a>
  {/if}
</section>

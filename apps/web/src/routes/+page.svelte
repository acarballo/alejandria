<script lang="ts">
  import { onMount } from 'svelte';
  import { apiFetch } from '$lib/api/client';

  interface Health {
    status: string;
    service: string;
    timestamp: string;
  }

  let health: Health | null = null;
  let error: string | null = null;

  onMount(async () => {
    try {
      health = await apiFetch<Health>('/health');
    } catch (e) {
      error = e instanceof Error ? e.message : 'Error desconocido';
    }
  });
</script>

<section class="hero">
  <h1>Alejandría</h1>
  <p class="lead">Biblioteca personal de ePubs.</p>

  {#if health}
    <p class="badge ok">API conectada · {health.service} ({health.status})</p>
  {:else if error}
    <p class="badge warn">API no disponible · {error}</p>
  {:else}
    <p class="badge muted">Comprobando conexión con la API…</p>
  {/if}
</section>

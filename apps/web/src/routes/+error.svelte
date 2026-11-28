<script lang="ts">
  import { page } from '$app/state';

  const title = $derived(page.status === 404 ? 'Página no encontrada' : 'Algo ha salido mal');
  const message = $derived(
    page.status === 404
      ? 'La página que buscas no existe o ya no está disponible.'
      : (page.error?.message ?? 'No se pudo completar la operación.'),
  );
</script>

<svelte:head>
  <title>{title} · Alejandría</title>
</svelte:head>

<section class="panel narrow">
  <span class="badge muted">{page.status}</span>
  <h1>{title}</h1>
  <p class="muted">{message}</p>
  <div class="head-links">
    <a class="btn" href="/">Inicio</a>
    <a class="btn btn-ghost" href="/explorar">Explorar</a>
  </div>
</section>

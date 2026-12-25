<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { auth } from '#lib/stores/auth.svelte.js';
  import { safeInternalPath } from '#lib/navigation.js';

  let identifier = $state('');
  let password = $state('');
  let error = $state<string | null>(null);
  let submitting = $state(false);

  onMount(async () => {
    await auth.load();
    if (auth.user) {
      await goto(redirectTarget());
    }
  });

  function redirectTarget(): string {
    return safeInternalPath(page.url.searchParams.get('redirectTo')) ?? '/';
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    submitting = true;
    error = null;

    try {
      await auth.login(identifier, password);
      await goto(redirectTarget());
    } catch (e) {
      error = e instanceof Error ? e.message : 'No se pudo iniciar sesión';
    } finally {
      submitting = false;
    }
  }
</script>

<svelte:head>
  <title>Entrar · Alejandría</title>
</svelte:head>

<section class="panel narrow">
  <h1>Entrar</h1>

  <form class="form" onsubmit={submit}>
    <label>
      Usuario o email
      <input bind:value={identifier} autocomplete="username" required />
    </label>
    <label>
      Contraseña
      <input type="password" bind:value={password} autocomplete="current-password" required />
    </label>

    {#if error}<p class="error" role="alert">{error}</p>{/if}

    <button class="btn" type="submit" disabled={submitting} aria-busy={submitting}>
      {#if submitting}
        <span class="loading-spinner" aria-hidden="true"></span>
      {/if}
      {submitting ? 'Entrando…' : 'Entrar'}
    </button>
  </form>
</section>

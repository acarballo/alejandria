<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { apiFetch } from '#lib/api/client.js';
  import { auth } from '#lib/stores/auth.svelte.js';

  let checking = $state(true);
  let uploading = $state(false);
  let dragActive = $state(false);
  let error = $state<string | null>(null);
  let success = $state<string | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);

  const allowed = $derived(
    Boolean(auth.user && (auth.user.role === 'ADMIN' || auth.user.canUpload)),
  );

  onMount(() => {
    void (async () => {
      await auth.load();

      if (!auth.user) {
        await goto('/login?redirectTo=/importar');
        return;
      }

      checking = false;
    })();
  });

  async function uploadFiles(files: FileList | File[]): Promise<void> {
    const list = [...files];
    const epubs = list.filter((file) => file.name.toLowerCase().endsWith('.epub'));

    if (epubs.length === 0) {
      error = 'Selecciona al menos un archivo .epub.';
      return;
    }

    if (epubs.length !== list.length) {
      error = 'Se han ignorado archivos que no son .epub.';
    } else {
      error = null;
    }
    success = null;
    uploading = true;

    let uploaded = 0;

    try {
      for (const file of epubs) {
        const formData = new FormData();
        formData.append('file', file);
        await apiFetch('/import/upload', { method: 'POST', body: formData });
        uploaded += 1;
      }

      success =
        uploaded === 1
          ? 'EPUB recibido. Se procesará en segundo plano.'
          : `${uploaded} EPUB recibidos. Se procesarán en segundo plano.`;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'No se pudo subir el EPUB';
      error = uploaded > 0 ? `${uploaded} EPUB subidos. ${message}` : message;
    } finally {
      uploading = false;
      if (fileInput) fileInput.value = '';
    }
  }

  function handleChange(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files?.length) {
      void uploadFiles(input.files);
    }
  }

  function handleDrop(event: DragEvent): void {
    event.preventDefault();
    dragActive = false;
    if (event.dataTransfer?.files.length) {
      void uploadFiles(event.dataTransfer.files);
    }
  }
</script>

<svelte:head>
  <title>Importar EPUB · Alejandría</title>
</svelte:head>

{#if checking}
  <p class="muted">Comprobando permisos…</p>
{:else if !allowed}
  <section class="panel narrow">
    <h1>Sin permisos</h1>
    <p class="muted">Tu cuenta no tiene permiso para subir EPUB.</p>
    <a class="btn btn-ghost" href="/mi-biblioteca">Volver a Mi Biblioteca</a>
  </section>
{:else}
  <section class="page-head">
    <div>
      <h1>Importar EPUB</h1>
      <p class="muted">
        Sube uno o varios EPUB. Se guardarán en la carpeta de importación y se procesarán en segundo
        plano.
      </p>
    </div>
    <a class="btn btn-ghost" href="/mi-biblioteca">Mi Biblioteca</a>
  </section>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  {#if success}
    <p class="badge ok" role="status" aria-live="polite">{success}</p>
  {/if}

  <section class="panel upload-card">
    <div
      class="upload-dropzone"
      class:dragging={dragActive}
      role="region"
      aria-label="Zona para subir EPUB"
      ondragover={(event) => {
        event.preventDefault();
        dragActive = true;
      }}
      ondragleave={() => (dragActive = false)}
      ondrop={handleDrop}
    >
      <p>Arrastra aquí tus EPUB o selecciónalos desde el dispositivo.</p>
      <button class="btn" type="button" onclick={() => fileInput?.click()} disabled={uploading}>
        {uploading ? 'Subiendo…' : 'Seleccionar EPUB'}
      </button>
      <input
        bind:this={fileInput}
        class="upload-file-input"
        type="file"
        accept=".epub,application/epub+zip"
        multiple
        onchange={handleChange}
        disabled={uploading}
      />
    </div>

    <p class="muted">
      Solo se admiten archivos <code>.epub</code>. Los duplicados se omitirán durante la
      importación.
    </p>
  </section>
{/if}

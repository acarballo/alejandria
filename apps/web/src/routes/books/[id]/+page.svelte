<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import type { BookDeletionResult, BookDetail } from '@alejandria/shared';
  import { catalogApi } from '#lib/api/catalog.js';
  import { curationApi } from '#lib/api/curation.js';
  import BookDetailContent from '#lib/components/BookDetailContent.svelte';
  import BookEditModal from '#lib/components/BookEditModal.svelte';
  import { askConfirm } from '#lib/stores/confirm.svelte.js';

  let book = $state<BookDetail | null>(null);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let requestToken = 0;
  let editOpen = $state(false);
  let refreshToken = $state(0);
  let deleting = $state(false);
  let deleteError = $state<string | null>(null);
  let deletionResult = $state<BookDeletionResult | null>(null);

  $effect(() => {
    const id = page.params.id;
    void refreshToken;
    if (!id) return;

    const token = ++requestToken;
    loading = true;
    error = null;

    catalogApi
      .book(id)
      .then((value) => {
        if (token === requestToken) book = value;
      })
      .catch((cause) => {
        if (token === requestToken) {
          error = cause instanceof Error ? cause.message : 'No se pudo cargar el libro';
        }
      })
      .finally(() => {
        if (token === requestToken) loading = false;
      });
  });

  async function deleteBook(): Promise<void> {
    if (!book || deleting) return;

    const target = book;
    const authors = target.authors.map((entry) => entry.author.name).join(', ');

    if (
      !(await askConfirm({
        title: 'Eliminar libro',
        message: `Se eliminará «${target.title}» de forma permanente.`,
        details: [
          authors ? `Autores: ${authors}.` : 'Sin autores registrados.',
          'Se borrará el registro de la biblioteca, el progreso de lectura y su presencia en estantes.',
          'Se eliminarán el EPUB, metadata.opf y la portada de la carpeta del libro.',
          'También se eliminarán las variantes de portada si ningún otro libro las usa.',
          'La carpeta se eliminará solo si queda vacía; los archivos desconocidos se conservarán.',
          'Esta acción no se puede deshacer.',
        ],
        acknowledgement: 'Entiendo que se eliminará el libro y sus archivos de forma permanente.',
        confirmLabel: 'Eliminar libro',
        danger: true,
      }))
    ) {
      return;
    }

    deleting = true;
    deleteError = null;

    try {
      const result = await curationApi.deleteBook(target.id);
      if (result.warnings.length > 0) {
        deletionResult = result;
        book = null;
        return;
      }
      await goto(`/admin/calidad?tab=books&deleted=${encodeURIComponent(result.title)}`);
    } catch (cause) {
      deleteError = cause instanceof Error ? cause.message : 'No se pudo eliminar el libro';
    } finally {
      deleting = false;
    }
  }
</script>

<svelte:head>
  <title>{book ? `${book.title} · Alejandría` : 'Libro · Alejandría'}</title>
</svelte:head>

{#if deletionResult}
  <section class="page-head">
    <div>
      <h1>Libro eliminado</h1>
      <p class="muted">«{deletionResult.title}» se ha eliminado de la biblioteca.</p>
    </div>
    <div class="head-links">
      <a class="btn" href="/explorar">Ir al catálogo</a>
      <a class="btn btn-ghost" href="/admin/calidad?tab=books">Calidad de datos</a>
    </div>
  </section>

  {#if deletionResult.warnings.length > 0}
    <section class="config-section-card config-section-card-critical">
      <div class="config-section-head">
        <div class="config-section-title">
          <div>
            <h2>Avisos de limpieza</h2>
            <p class="muted">El registro se eliminó, pero quedaron pendientes estos archivos.</p>
          </div>
        </div>
      </div>
      <ul class="move-list">
        {#each deletionResult.warnings as warning (warning)}
          <li>{warning}</li>
        {/each}
      </ul>
    </section>
  {/if}
{:else}
  {#if deleteError}
    <p class="error" role="alert">{deleteError}</p>
  {/if}

  {#if loading && !book}
    <p class="muted">Cargando…</p>
  {:else if error}
    <p class="error" role="alert">{error}</p>
  {:else if book}
    <BookDetailContent
      {book}
      variant="page"
      onedit={() => (editOpen = true)}
      ondelete={() => void deleteBook()}
    />
  {/if}
{/if}

<BookEditModal
  bookId={editOpen && book ? book.id : null}
  onclose={() => (editOpen = false)}
  oncoverchanged={() => (refreshToken += 1)}
  onsaved={() => {
    editOpen = false;
    refreshToken += 1;
  }}
/>

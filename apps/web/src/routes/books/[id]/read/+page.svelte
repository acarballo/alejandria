<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import ePub, { type Book, type Location, type NavItem, type Rendition } from 'epubjs';
  import type { ReadingProgress } from '@alejandria/shared';
  import { apiFetch } from '$lib/api/client';
  import { auth } from '$lib/stores/auth.svelte';

  let host: HTMLDivElement;
  let book: Book | null = null;
  let rendition: Rendition | null = null;
  let bookId = '';
  let loading = $state(true);
  let error = $state<string | null>(null);
  let title = $state('Lector');
  let percentage = $state(0);
  let locationsReady = false;
  let currentCfi: string | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  interface TocEntry {
    key: string;
    href: string;
    label: string;
    depth: number;
  }

  let toc = $state<TocEntry[]>([]);
  let tocOpen = $state(false);
  let currentHref = $state<string | null>(null);

  onMount(() => {
    window.addEventListener('keydown', handleKeydown);

    void (async () => {
      await auth.load();
      const id = page.params.id;

      if (!id) {
        error = 'Libro no encontrado';
        loading = false;
        return;
      }

      if (!auth.user) {
        await goto(`/login?redirectTo=/books/${id}/read`);
        return;
      }

      bookId = id;
      await openReader();
    })();
  });

  onDestroy(() => {
    window.removeEventListener('keydown', handleKeydown);
    if (saveTimer) clearTimeout(saveTimer);
    void saveProgress();
    rendition?.destroy();
    book?.destroy();
  });

  async function openReader(): Promise<void> {
    try {
      const progress = await apiFetch<ReadingProgress | null>(`/me/reading/${bookId}`).catch(
        () => null,
      );

      const instance = ePub(`/api/books/${bookId}/content.epub`, { openAs: 'epub' });
      book = instance;

      rendition = instance.renderTo(host, {
        width: '100%',
        height: '100%',
        flow: 'paginated',
        spread: 'auto',
        minSpreadWidth: 1000,
      });
      rendition.themes.default({
        'img, svg': {
          'max-width': '100%',
          'max-height': '100%',
          'object-fit': 'contain',
        },
      });
      rendition.on('relocated', handleRelocated);
      rendition.on('keydown', handleKeydown);

      if (progress) {
        percentage = progress.percentage;
        currentCfi = progress.cfi;
      }

      await rendition.display(progress?.cfi ?? undefined);
      loading = false;

      void instance.loaded.metadata
        .then((metadata) => {
          if (metadata?.title) title = metadata.title;
        })
        .catch(() => {});

      void instance.loaded.navigation
        .then((navigation) => {
          toc = flattenToc(navigation.toc);
        })
        .catch(() => {});

      void instance.locations
        .generate(1200)
        .then(() => {
          locationsReady = true;
        })
        .catch(() => {});
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'No se pudo abrir el libro';
      loading = false;
    }
  }

  function handleRelocated(location: Location): void {
    const start = location.start;
    currentCfi = start.cfi ?? currentCfi;
    currentHref = start.href;

    let value = -1;
    if (locationsReady && book) {
      value = book.locations.percentageFromCfi(start.cfi) * 100;
    }

    if (!Number.isFinite(value) || value < 0) {
      const total = book ? (book.spine as unknown as { length: number }).length : 0;
      if (total > 0) value = ((start.index + 1) / total) * 100;
    }

    if (!Number.isFinite(value) || value < 0) {
      value = (start.percentage ?? 0) * 100;
    }

    percentage = Math.min(100, Math.max(0, Math.round(value)));
    scheduleSave();
  }

  function scheduleSave(): void {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void saveProgress();
    }, 800);
  }

  async function saveProgress(): Promise<void> {
    if (!bookId || !currentCfi) return;

    try {
      await apiFetch(`/me/reading/${bookId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cfi: currentCfi, percentage }),
      });
    } catch {
      // El guardado de progreso no debe interrumpir la lectura.
    }
  }

  function prev(): void {
    void rendition?.prev();
  }

  function next(): void {
    void rendition?.next();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && tocOpen) {
      tocOpen = false;
      return;
    }

    if (event.key === 'ArrowLeft') prev();
    else if (event.key === 'ArrowRight') next();
  }

  function flattenToc(items: NavItem[], depth = 0): TocEntry[] {
    const entries: TocEntry[] = [];

    for (const item of items) {
      const label = (item.label ?? '').replace(/\s+/g, ' ').trim();
      if (item.href) {
        entries.push({
          key: `${entries.length}-${item.id ?? item.href}`,
          href: item.href,
          label: label || 'Sin título',
          depth,
        });
      }

      if (item.subitems?.length) {
        entries.push(...flattenToc(item.subitems, depth + 1));
      }
    }

    return entries;
  }

  function goToChapter(href: string): void {
    tocOpen = false;
    void rendition?.display(href);
  }

  function isCurrentChapter(href: string): boolean {
    const current = currentHref?.split('#')[0];
    return Boolean(current) && current === href.split('#')[0];
  }

  function download(): void {
    if (!bookId) return;
    window.location.href = `/api/books/${bookId}/file`;
  }
</script>

<svelte:head>
  <title>{title} · Lector · Alejandría</title>
</svelte:head>

<div class="reader">
  <header class="reader-bar">
    <a class="back" href={`/books/${page.params.id}`}>← Ficha</a>
    <span class="reader-title">{title}</span>
    <span class="muted">{percentage}%</span>
    <button class="btn btn-ghost" onclick={() => (tocOpen = !tocOpen)} aria-expanded={tocOpen}>
      Capítulos
    </button>
    <div class="reader-nav">
      <button class="btn btn-ghost" onclick={prev} aria-label="Página anterior">Anterior</button>
      <button class="btn btn-ghost" onclick={next} aria-label="Página siguiente">Siguiente</button>
      <button class="btn btn-ghost" onclick={download}>Descargar</button>
    </div>
  </header>

  {#if error}
    <p class="error">{error}</p>
  {/if}

  <div class="reader-stage">
    {#if tocOpen}
      <nav class="toc-panel" aria-label="Índice de capítulos">
        <div class="toc-head">
          <strong>Capítulos</strong>
          <button class="chip" onclick={() => (tocOpen = false)}>Cerrar</button>
        </div>

        {#if toc.length === 0}
          <p class="muted">Este EPUB no incluye un índice navegable.</p>
        {:else}
          <ul class="toc-list">
            {#each toc as entry (entry.key)}
              <li style={`padding-left: ${entry.depth * 0.85}rem`}>
                <button
                  class="toc-item"
                  class:active={isCurrentChapter(entry.href)}
                  onclick={() => goToChapter(entry.href)}
                >
                  {entry.label}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </nav>
    {/if}

    {#if loading && !error}
      <p class="reader-loading muted">Abriendo libro…</p>
    {/if}
    <div class="reader-viewport" bind:this={host}></div>
  </div>
</div>

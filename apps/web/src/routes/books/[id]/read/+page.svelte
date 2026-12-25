<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import ePub, {
    type Book,
    type Contents,
    type Location,
    type NavItem,
    type Rendition,
  } from 'epubjs';
  import type { ReadingProgress } from '@alejandria/shared';
  import { apiFetch } from '#lib/api/client.js';
  import ReaderIcon from '#lib/components/ReaderIcon.svelte';
  import { auth } from '#lib/stores/auth.svelte.js';

  type ReaderTheme = 'light' | 'sepia' | 'dark';
  type ReaderFont = 'original' | 'serif' | 'sans';
  type ReaderLineHeight = 'original' | '1.2' | '1.4' | '1.6' | '1.8' | '2' | '2.2';

  interface ReaderPrefs {
    theme: ReaderTheme;
    fontSize: number;
    font: ReaderFont;
    lineHeight: ReaderLineHeight;
  }

  interface TocEntry {
    key: string;
    href: string;
    label: string;
    depth: number;
  }

  const PREFS_KEY = 'alejandria:reader-prefs';
  const MIN_SPREAD_WIDTH = 1000;
  const PAGE_TURN_ZONE_RATIO = 0.2;
  const SWIPE_THRESHOLD_PX = 48;
  const TAP_MAX_DISTANCE_PX = 12;
  const TAP_MAX_DURATION_MS = 450;
  const INTERACTIVE_SELECTOR =
    'a, button, input, textarea, select, option, label, [contenteditable="true"], [role="button"]';
  const DEFAULT_PREFS: ReaderPrefs = {
    theme: 'light',
    fontSize: 100,
    font: 'original',
    lineHeight: 'original',
  };
  const LINE_HEIGHT_OPTIONS: Array<{ value: ReaderLineHeight; label: string }> = [
    { value: 'original', label: 'Original del libro' },
    { value: '1.2', label: 'Compacto · 1,2' },
    { value: '1.4', label: '1,4' },
    { value: '1.6', label: '1,6' },
    { value: '1.8', label: '1,8' },
    { value: '2', label: '2,0' },
    { value: '2.2', label: 'Amplio · 2,2' },
  ];
  const PALETTES: Record<ReaderTheme, { bg: string; fg: string; link: string; divider: string }> = {
    light: { bg: '#ffffff', fg: '#1f2937', link: '#1d4ed8', divider: 'rgba(15, 23, 42, 0.14)' },
    sepia: { bg: '#f4ecd8', fg: '#433422', link: '#8a5a2b', divider: 'rgba(67, 52, 34, 0.2)' },
    dark: { bg: '#111827', fg: '#e5e7eb', link: '#93c5fd', divider: 'rgba(255, 255, 255, 0.16)' },
  };
  const FONT_STACKS: Record<'serif' | 'sans', string> = {
    serif: 'Georgia, "Times New Roman", serif',
    sans: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  };

  let shell: HTMLDivElement;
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
  let navigationQueue: Promise<void> = Promise.resolve();
  const gestureCleanups = new Map<Document, () => void>();

  let toc = $state<TocEntry[]>([]);
  let tocOpen = $state(false);
  let currentHref = $state<string | null>(null);

  let prefs = $state<ReaderPrefs>({ ...DEFAULT_PREFS });
  let settingsOpen = $state(false);
  let isFullscreen = $state(false);

  const palette = $derived(PALETTES[prefs.theme]);

  onMount(() => {
    prefs = loadPrefs();
    window.addEventListener('keydown', handleKeydown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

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
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
    if (saveTimer) clearTimeout(saveTimer);
    saveProgressOnClose();
    cleanupGestures();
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
        minSpreadWidth: MIN_SPREAD_WIDTH,
      });
      rendition.on('relocated', handleRelocated);
      rendition.on('keydown', handleKeydown);
      rendition.on('rendered', handleRendered);
      rendition.on('removed', handleRemoved);

      applyPreferences();

      if (progress) {
        percentage = progress.percentage;
        currentCfi = progress.cfi;
      }

      await rendition.display(progress?.cfi ?? undefined);
      applyPreferences();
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

  function handleRendered(_section: unknown, view: { contents?: Contents }): void {
    if (view.contents) {
      attachContentGestures(view.contents);
    }
  }

  function attachCurrentContents(): void {
    if (!rendition) return;

    const contents = rendition.getContents();
    const list = Array.isArray(contents) ? contents : contents ? [contents] : [];
    for (const item of list) {
      attachContentGestures(item);
    }
  }

  function handleRemoved(_section: unknown, view: { contents?: Contents }): void {
    if (view.contents) {
      cleanupContent(view.contents);
    }
  }

  function attachContentGestures(contents: Contents): void {
    const doc = contents.document;
    const win = contents.window;
    if (gestureCleanups.has(doc)) return;

    let start: {
      id: number;
      x: number;
      y: number;
      time: number;
      target: EventTarget | null;
    } | null = null;

    const reset = (): void => {
      start = null;
    };

    const handlePointerDown = (event: PointerEvent): void => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) {
        return;
      }
      if (isInteractiveTarget(event.target)) {
        start = null;
        return;
      }

      start = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        time: Date.now(),
        target: event.target,
      };
    };

    const handlePointerUp = (event: PointerEvent): void => {
      if (!start || start.id !== event.pointerId) return;

      const initial = start;
      start = null;
      const dx = event.clientX - initial.x;
      const dy = event.clientY - initial.y;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const duration = Date.now() - initial.time;

      if (
        isInteractiveTarget(initial.target) ||
        isInteractiveTarget(event.target) ||
        !isSelectionCollapsed(win)
      ) {
        return;
      }

      if (absX >= SWIPE_THRESHOLD_PX && absX > absY * 1.25 && duration <= 1200) {
        if (dx < 0) next();
        else prev();
        return;
      }

      if (
        absX <= TAP_MAX_DISTANCE_PX &&
        absY <= TAP_MAX_DISTANCE_PX &&
        duration <= TAP_MAX_DURATION_MS
      ) {
        const { x, width } = viewportPosition(win, event.clientX);
        if (x <= width * PAGE_TURN_ZONE_RATIO) {
          prev();
        } else if (x >= width * (1 - PAGE_TURN_ZONE_RATIO)) {
          next();
        }
      }
    };

    doc.addEventListener('pointerdown', handlePointerDown, true);
    doc.addEventListener('pointerup', handlePointerUp, true);
    doc.addEventListener('pointercancel', reset, true);
    doc.addEventListener('pointerleave', reset, true);

    gestureCleanups.set(doc, () => {
      doc.removeEventListener('pointerdown', handlePointerDown, true);
      doc.removeEventListener('pointerup', handlePointerUp, true);
      doc.removeEventListener('pointercancel', reset, true);
      doc.removeEventListener('pointerleave', reset, true);
    });
  }

  function cleanupContent(contents: Contents): void {
    const cleanup = gestureCleanups.get(contents.document);
    cleanup?.();
    gestureCleanups.delete(contents.document);
  }

  function cleanupGestures(): void {
    for (const cleanup of gestureCleanups.values()) {
      cleanup();
    }
    gestureCleanups.clear();
  }

  function isInteractiveTarget(target: EventTarget | null): boolean {
    const node = target as Node | null;
    if (!node) return false;

    const element =
      node.nodeType === 1 ? (node as Element) : (node.parentElement as Element | null);
    return Boolean(element?.closest(INTERACTIVE_SELECTOR));
  }

  function isSelectionCollapsed(win: Window): boolean {
    const selection = win.getSelection();
    return !selection || selection.isCollapsed || selection.toString().trim() === '';
  }

  function viewportPosition(win: Window, clientX: number): { x: number; width: number } {
    const frame = win.frameElement as HTMLIFrameElement | null;
    const frameRect = frame?.getBoundingClientRect();
    const parent = win.parent;
    const width =
      frameRect && parent && parent !== win
        ? parent.innerWidth
        : (frameRect?.width ?? win.innerWidth);
    const x = frameRect ? frameRect.left + clientX : clientX;

    return { x, width };
  }

  function handleRelocated(location: Location): void {
    attachCurrentContents();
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

  function saveProgressOnClose(): void {
    if (!bookId || !currentCfi) return;

    void fetch(`/api/me/reading/${bookId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify({ cfi: currentCfi, percentage }),
    }).catch(() => {});
  }

  function applyPreferences(): void {
    if (!rendition) return;

    const paletteValue = PALETTES[prefs.theme];
    const styles: Record<string, Record<string, string>> = {
      'html, body': {
        background: `${paletteValue.bg} !important`,
        color: `${paletteValue.fg} !important`,
      },
      'p, div, span, li, blockquote, h1, h2, h3, h4, h5, h6': {
        color: `${paletteValue.fg} !important`,
      },
      a: { color: `${paletteValue.link} !important` },
    };

    if (prefs.font !== 'original') {
      styles['html, body']['font-family'] = `${FONT_STACKS[prefs.font]} !important`;
    }

    if (prefs.lineHeight !== 'original') {
      const lineHeight = `${prefs.lineHeight} !important`;
      styles['html, body']['line-height'] = lineHeight;
      styles['p, div, li, blockquote'] = { 'line-height': lineHeight };
    }

    rendition.themes.default(styles);
    const fontSize = Math.min(160, Math.max(80, Number(prefs.fontSize) || 100));
    rendition.themes.fontSize(`${fontSize}%`);
  }

  function setTheme(theme: ReaderTheme): void {
    prefs = { ...prefs, theme };
    persistPrefs();
    applyPreferences();
  }

  function onPrefsChange(): void {
    persistPrefs();
    applyPreferences();
  }

  function persistPrefs(): void {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Preferencias no persistentes.
    }
  }

  function loadPrefs(): ReaderPrefs {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFS };

      const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
      const theme: ReaderTheme =
        parsed.theme === 'dark' || parsed.theme === 'sepia' || parsed.theme === 'light'
          ? parsed.theme
          : DEFAULT_PREFS.theme;
      const font: ReaderFont =
        parsed.font === 'serif' || parsed.font === 'sans' || parsed.font === 'original'
          ? parsed.font
          : DEFAULT_PREFS.font;
      const rawSize = Number(parsed.fontSize);
      const fontSize = Number.isFinite(rawSize)
        ? Math.min(160, Math.max(80, Math.round(rawSize / 10) * 10))
        : DEFAULT_PREFS.fontSize;
      const lineHeight = LINE_HEIGHT_OPTIONS.some((option) => option.value === parsed.lineHeight)
        ? (parsed.lineHeight as ReaderLineHeight)
        : DEFAULT_PREFS.lineHeight;

      return { theme, font, fontSize, lineHeight };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  async function toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await shell?.requestFullscreen();
      }
    } catch {
      // El navegador puede rechazar la pantalla completa.
    }
  }

  function handleFullscreenChange(): void {
    isFullscreen = Boolean(document.fullscreenElement);
  }

  function closeReader(): void {
    if (saveTimer) clearTimeout(saveTimer);
    saveProgressOnClose();

    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }

    window.close();
    window.setTimeout(() => {
      if (!window.closed) {
        window.location.href = bookId ? `/books/${bookId}` : '/';
      }
    }, 250);
  }

  function toggleToc(): void {
    tocOpen = !tocOpen;
    if (tocOpen) settingsOpen = false;
  }

  function toggleSettings(): void {
    settingsOpen = !settingsOpen;
    if (settingsOpen) tocOpen = false;
  }

  function enqueueNavigation(direction: 'prev' | 'next'): void {
    navigationQueue = navigationQueue
      .then(async () => {
        if (!rendition) return;
        if (direction === 'prev') await rendition.prev();
        else await rendition.next();
      })
      .catch(() => {});
  }

  function prev(): void {
    enqueueNavigation('prev');
  }

  function next(): void {
    enqueueNavigation('next');
  }

  function handleKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) {
      return;
    }

    if (event.key === 'Escape') {
      if (settingsOpen) {
        settingsOpen = false;
        return;
      }
      if (tocOpen) {
        tocOpen = false;
        return;
      }
    }

    if (settingsOpen) return;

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

<div
  class="reader-shell"
  bind:this={shell}
  style={`--reader-bg: ${palette.bg}; --reader-fg: ${palette.fg}; --reader-divider: ${palette.divider};`}
>
  <header class="reader-toolbar">
    <div class="toolbar-group">
      <button
        class="icon-btn"
        type="button"
        onclick={closeReader}
        aria-label="Cerrar lector"
        title="Cerrar lector"
      >
        <ReaderIcon name="close" />
      </button>
      <span class="reader-title">{title}</span>
      <span class="reader-percent">{percentage}%</span>
    </div>

    <div class="toolbar-group toolbar-right">
      <button
        class="icon-btn"
        class:active={tocOpen}
        type="button"
        onclick={toggleToc}
        aria-label="Capítulos"
        title="Capítulos"
      >
        <ReaderIcon name="list" />
      </button>
      <button
        class="icon-btn"
        type="button"
        onclick={prev}
        aria-label="Página anterior"
        title="Anterior (←)"
      >
        <ReaderIcon name="chevron-left" />
      </button>
      <button
        class="icon-btn"
        type="button"
        onclick={next}
        aria-label="Página siguiente"
        title="Siguiente (→)"
      >
        <ReaderIcon name="chevron-right" />
      </button>
      <button
        class="icon-btn"
        class:active={settingsOpen}
        type="button"
        onclick={toggleSettings}
        aria-label="Ajustes de lectura"
        title="Ajustes de lectura"
      >
        <ReaderIcon name="sliders" />
      </button>
      <button
        class="icon-btn"
        type="button"
        onclick={toggleFullscreen}
        aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
        title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
      >
        <ReaderIcon name={isFullscreen ? 'compress' : 'expand'} />
      </button>
    </div>
  </header>

  {#if settingsOpen}
    <div class="reader-settings" role="dialog" aria-label="Ajustes de lectura">
      <div class="settings-group">
        <span class="settings-label">Fondo</span>
        <div class="theme-options">
          <button
            class="theme-swatch light"
            class:active={prefs.theme === 'light'}
            type="button"
            onclick={() => setTheme('light')}
          >
            Claro
          </button>
          <button
            class="theme-swatch sepia"
            class:active={prefs.theme === 'sepia'}
            type="button"
            onclick={() => setTheme('sepia')}
          >
            Sepia
          </button>
          <button
            class="theme-swatch dark"
            class:active={prefs.theme === 'dark'}
            type="button"
            onclick={() => setTheme('dark')}
          >
            Oscuro
          </button>
        </div>
      </div>

      <label class="settings-group">
        <span class="settings-label">Tamaño · {prefs.fontSize}%</span>
        <input
          type="range"
          min="80"
          max="160"
          step="10"
          bind:value={prefs.fontSize}
          oninput={onPrefsChange}
        />
      </label>

      <label class="settings-group">
        <span class="settings-label">Fuente</span>
        <select bind:value={prefs.font} onchange={onPrefsChange}>
          <option value="original">Original del libro</option>
          <option value="serif">Serif</option>
          <option value="sans">Sans</option>
        </select>
      </label>

      <label class="settings-group">
        <span class="settings-label">Interlineado</span>
        <select bind:value={prefs.lineHeight} onchange={onPrefsChange}>
          {#each LINE_HEIGHT_OPTIONS as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>

      <button class="btn btn-ghost" type="button" onclick={download}>
        <ReaderIcon name="download" />
        Descargar EPUB
      </button>

      <button class="chip" type="button" onclick={() => (settingsOpen = false)}>
        Cerrar ajustes
      </button>
    </div>
  {/if}

  <div class="reader-stage">
    {#if tocOpen}
      <nav class="toc-panel" aria-label="Índice de capítulos">
        <div class="toc-head">
          <strong>Capítulos</strong>
          <button class="chip" type="button" onclick={() => (tocOpen = false)}>Cerrar</button>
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
                  type="button"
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
      <p class="reader-loading" role="status" aria-live="polite">
        <span class="loading-spinner" aria-hidden="true"></span>
        <span>Abriendo libro…</span>
      </p>
    {/if}

    {#if error}
      <p class="reader-error" role="alert">{error}</p>
    {/if}

    <div class="reader-viewport" bind:this={host}></div>
    <div class="spread-divider" aria-hidden="true"></div>
  </div>
</div>

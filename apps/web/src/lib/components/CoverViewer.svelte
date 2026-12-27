<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import type { MetadataCoverInfo } from '@alejandria/shared';
  import Icon from './Icon.svelte';

  let {
    current,
    provider,
    onclose,
  }: {
    current: MetadataCoverInfo | null;
    provider: MetadataCoverInfo | null;
    onclose: () => void;
  } = $props();

  let viewer: HTMLElement;
  let previousOverflow = '';
  let previousFocus: HTMLElement | null = null;

  const coverSections = $derived([
    { key: 'current', label: 'Portada actual', info: current },
    { key: 'provider', label: 'Portada del proveedor', info: provider },
  ]);

  onMount(() => {
    previousOverflow = document.body.style.overflow;
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onclose();
      }
    };
    window.addEventListener('keydown', handleKeydown);
    void tick().then(() => viewer?.focus());

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeydown);
    };
  });

  onDestroy(() => {
    document.body.style.overflow = previousOverflow;
    previousFocus?.focus();
  });

  function formatBytes(bytes: number | null): string {
    if (bytes == null || !Number.isFinite(bytes)) return '—';
    const units = ['B', 'KB', 'MB', 'GB'];
    let amount = bytes;
    let unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
      amount /= 1024;
      unit += 1;
    }
    return `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(amount)} ${units[unit]}`;
  }

  function formatResolution(info: MetadataCoverInfo | null): string {
    if (!info || info.width == null || info.height == null) return 'No disponible';
    return `${info.width} × ${info.height} px`;
  }

  function formatFormat(info: MetadataCoverInfo | null): string {
    return info?.format ? info.format.toUpperCase() : 'No disponible';
  }
</script>

<div
  class="cover-viewer-backdrop"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onclose();
  }}
>
  <div
    class="cover-viewer"
    role="dialog"
    aria-modal="true"
    aria-labelledby="cover-viewer-title"
    tabindex="-1"
    bind:this={viewer}
  >
    <div class="cover-viewer-head">
      <div>
        <h2 id="cover-viewer-title">Comparar portadas</h2>
        <p class="muted">Compara la calidad y abre cada imagen en tamaño original.</p>
      </div>
      <button class="icon-button" type="button" aria-label="Cerrar visor" onclick={onclose}>
        <Icon name="close" size={18} />
      </button>
    </div>

    <div class="cover-viewer-grid">
      {#each coverSections as section (section.key)}
        {@const info = section.info}
        <section class="cover-viewer-column" aria-label={section.label}>
          <div class="cover-viewer-column-head">
            <h3>{section.label}</h3>
            {#if info?.limited}
              <span class="badge warn">Máximo disponible</span>
            {/if}
          </div>

          {#if info?.fullUrl}
            <a
              class="cover-viewer-image-link"
              href={info.fullUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir ${section.label.toLowerCase()} en tamaño original`}
            >
              <img class="cover-viewer-image" src={info.fullUrl} alt={section.label} />
            </a>
          {:else}
            <p class="muted cover-viewer-empty">No hay portada disponible.</p>
          {/if}

          {#if info?.error}
            <p class="error" role="alert">{info.error}</p>
          {/if}

          <dl class="cover-viewer-meta">
            <div>
              <dt>Resolución</dt>
              <dd>{formatResolution(info)}</dd>
            </div>
            <div>
              <dt>Peso</dt>
              <dd>{formatBytes(info?.bytes ?? null)}</dd>
            </div>
            <div>
              <dt>Formato</dt>
              <dd>{formatFormat(info)}</dd>
            </div>
          </dl>
        </section>
      {/each}
    </div>
  </div>
</div>

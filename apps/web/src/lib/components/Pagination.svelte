<script lang="ts">
  import Icon from './Icon.svelte';

  let {
    page,
    total,
    limit,
    onchange,
  }: {
    page: number;
    total: number;
    limit: number;
    onchange: (page: number) => void;
  } = $props();

  const totalPages = $derived(Math.max(1, Math.ceil(total / limit)));
  const canPrev = $derived(page > 1);
  const canNext = $derived(page < totalPages);

  type PageItem = number | 'ellipsis';

  const pages = $derived.by(() => {
    if (totalPages <= 1) return [];
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const candidates = [1, page - 1, page, page + 1, totalPages]
      .filter((value) => value >= 1 && value <= totalPages)
      .sort((a, b) => a - b);

    const unique = [...new Set(candidates)];
    const result: PageItem[] = [];

    unique.forEach((value, index) => {
      const previous = unique[index - 1];
      if (previous !== undefined && value - previous > 1) {
        result.push('ellipsis');
      }
      result.push(value);
    });

    return result;
  });
</script>

{#if totalPages > 1}
  <nav class="pagination" aria-label="Paginación">
    <button
      class="page-btn page-arrow"
      type="button"
      disabled={!canPrev}
      aria-label="Página anterior"
      onclick={() => onchange(page - 1)}
    >
      <Icon name="chevron-left" size={16} />
    </button>

    {#each pages as item, index (typeof item === 'number' ? `page-${item}` : `gap-${index}`)}
      {#if item === 'ellipsis'}
        <span class="page-ellipsis" aria-hidden="true">…</span>
      {:else}
        <button
          class="page-btn"
          class:active={item === page}
          type="button"
          aria-label={`Página ${item}`}
          aria-current={item === page ? 'page' : undefined}
          onclick={() => onchange(item)}
        >
          {item}
        </button>
      {/if}
    {/each}

    <button
      class="page-btn page-arrow"
      type="button"
      disabled={!canNext}
      aria-label="Página siguiente"
      onclick={() => onchange(page + 1)}
    >
      <Icon name="chevron-right" size={16} />
    </button>
  </nav>
{/if}

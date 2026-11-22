<script lang="ts">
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
</script>

{#if totalPages > 1}
  <nav class="pagination" aria-label="Paginación">
    <button class="btn btn-ghost" disabled={!canPrev} onclick={() => onchange(page - 1)}>
      Anterior
    </button>
    <span class="muted">Página {page} de {totalPages}</span>
    <button class="btn btn-ghost" disabled={!canNext} onclick={() => onchange(page + 1)}>
      Siguiente
    </button>
  </nav>
{/if}

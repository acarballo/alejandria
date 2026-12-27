<script lang="ts">
  import StarIcon from './StarIcon.svelte';

  let { rating = null, size = 16 }: { rating?: number | null; size?: number } = $props();

  const value = $derived(
    rating != null && Number.isFinite(rating) ? Math.max(0, Math.min(5, rating)) : null,
  );
  const percent = $derived(value == null ? 0 : (value / 5) * 100);
  const stars = [0, 1, 2, 3, 4];
</script>

{#if value != null}
  <span
    class="rating-stars"
    role="img"
    aria-label={`Puntuación: ${value.toFixed(1)} de 5`}
    title={`${value.toFixed(1)} de 5`}
  >
    <span class="rating-stars-track" aria-hidden="true">
      <span class="rating-stars-empty">
        {#each stars as star (star)}
          <StarIcon filled={false} {size} />
        {/each}
      </span>
      <span class="rating-stars-filled" style={`width: ${percent}%`}>
        <span class="rating-stars-filled-row">
          {#each stars as star (star)}
            <StarIcon filled {size} />
          {/each}
        </span>
      </span>
    </span>
    <span class="rating-stars-value" aria-hidden="true">{value.toFixed(1)}</span>
  </span>
{/if}

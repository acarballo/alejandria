<script lang="ts">
  import type { CategorySummaryWithCount } from '@alejandria/shared';
  import { themeIcon } from '#lib/themes.js';
  import Icon from './Icon.svelte';

  let { category }: { category: CategorySummaryWithCount } = $props();
</script>

<a class="theme-card" href={`/explorar?category=${category.slug}`}>
  <span class="theme-card-icon">
    <Icon name={themeIcon(category)} size={24} />
  </span>
  <span class="theme-card-body">
    <strong>{category.name}</strong>
    <span class="muted">
      {category.bookCount}
      {category.bookCount === 1 ? 'libro' : 'libros'}
    </span>
  </span>
  <span class="theme-card-arrow">
    <Icon name="arrow-right" size={16} />
  </span>
</a>

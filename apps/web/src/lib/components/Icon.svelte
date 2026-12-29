<script lang="ts">
  import type { IconName } from '#lib/icons.js';

  let { name, size = 18 }: { name: IconName; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'home'}
    <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z" />
  {:else if name === 'compass'}
    <circle cx="12" cy="12" r="9" />
    <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
  {:else if name === 'layers'}
    <path d="m12 3 9 5-9 5-9-5 9-5Z" />
    <path d="m3 12 9 5 9-5" />
    <path d="m3 16 9 5 9-5" />
  {:else if name === 'bookmark'}
    <path d="M6 3h12v18l-6-4-6 4V3Z" />
  {:else if name === 'info'}
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  {:else if name === 'user'}
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  {:else if name === 'search'}
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  {:else if name === 'sliders'}
    <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
    <path d="M1 14h6M9 8h6M17 16h6" />
  {:else if name === 'close'}
    <path d="M18 6 6 18M6 6l12 12" />
  {:else if name === 'menu'}
    <path d="M4 7h16M4 12h16M4 17h16" />
  {:else if name === 'book'}
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5Z" />
    <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z" />
  {:else if name === 'landmark'}
    <path d="m3 10 9-6 9 6" />
    <path d="M5 10v9M9 10v9M15 10v9M19 10v9M3 21h18M3 19h18" />
  {:else if name === 'flask'}
    <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
    <path d="M7 15h10" />
  {:else if name === 'palette'}
    <path
      d="M12 3a9 9 0 0 0 0 18h1.5a1.8 1.8 0 0 0 1.4-3l-.4-.6a1.8 1.8 0 0 1 1.4-2.9H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3Z"
    />
    <path d="M7.5 10h.01M10 7h.01M14 7h.01M16.5 10h.01" />
  {:else if name === 'heart'}
    <path
      d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"
    />
  {:else if name === 'ghost'}
    <path d="M5 21V9a7 7 0 0 1 14 0v12l-2.5-2-2.5 2-2-2-2 2-2.5-2L5 21Z" />
    <path d="M9 10h.01M15 10h.01" />
  {:else if name === 'pen'}
    <path d="m4 20 4-1 10-10a2.8 2.8 0 0 0-4-4L4 15v5Z" />
    <path d="m13.5 6.5 4 4" />
  {:else if name === 'clock'}
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  {:else if name === 'theatre'}
    <path d="M3 4h8v7a4 4 0 0 1-8 0V4ZM13 4h8v7a4 4 0 0 1-8 0V4Z" />
    <path d="M6 8h.01M9 8h.01M16 8h.01M19 8h.01M5 13c1.3 1 2.4 1 3.7 0M15 13c1.3 1 2.4 1 3.7 0" />
  {:else if name === 'sparkles'}
    <path d="m12 3 1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3Z" />
    <path d="m19 15 .7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7L19 15Z" />
  {:else if name === 'brain'}
    <path
      d="M9.5 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5.2 3 3 0 0 0 2 5.3 3 3 0 0 0 5.5 1.5V5.5A2 2 0 0 0 9.5 4Z"
    />
    <path
      d="M14.5 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5.2 3 3 0 0 1-2 5.3 3 3 0 0 1-5.5 1.5V5.5A2 2 0 0 1 14.5 4Z"
    />
  {:else if name === 'bulb'}
    <path d="M9 18h6M10 21h4" />
    <path d="M8.5 14.5A6 6 0 1 1 15.5 14.5c-.9.7-1.5 1.5-1.5 2.5h-4c0-1-.6-1.8-1.5-2.5Z" />
  {:else if name === 'tag'}
    <path d="M20 13 11 22 2 13V4h9l9 9Z" />
    <path d="M7 8h.01" />
  {:else if name === 'scroll'}
    <path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6" />
    <path d="M6 4a2 2 0 0 0-2 2v1h2v13H4a2 2 0 0 0 2 2h1V4Z" />
    <path d="M9 8h6M9 12h6" />
  {:else if name === 'atom'}
    <circle cx="12" cy="12" r="1.2" />
    <ellipse cx="12" cy="12" rx="9" ry="3.5" />
    <ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(60 12 12)" />
    <ellipse cx="12" cy="12" rx="9" ry="3.5" transform="rotate(120 12 12)" />
  {:else if name === 'arrow-up'}
    <path d="M12 19V5M6 11l6-6 6 6" />
  {:else if name === 'arrow-down'}
    <path d="M12 5v14M6 13l6 6 6-6" />
  {:else if name === 'chevron-down'}
    <path d="m6 9 6 6 6-6" />
  {:else if name === 'chevron-left'}
    <path d="m15 18-6-6 6-6" />
  {:else if name === 'chevron-right'}
    <path d="m9 18 6-6-6-6" />
  {:else if name === 'arrow-right'}
    <path d="M5 12h14M13 6l6 6-6 6" />
  {:else if name === 'check'}
    <path d="m5 12 4 4L19 6" />
  {:else if name === 'plus'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'refresh'}
    <path d="M20 11a8 8 0 1 0 2 5.3" />
    <path d="M20 4v7h-7" />
  {:else if name === 'calendar'}
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M8 3v4M16 3v4M3 10h18" />
  {:else if name === 'folder'}
    <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
  {:else if name === 'alert-triangle'}
    <path
      d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"
    />
    <path d="M12 9v4M12 17h.01" />
  {/if}
</svg>

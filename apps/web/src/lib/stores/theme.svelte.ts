import { browser } from '$app/environment';
import { THEME_IDS, type ThemeId } from '@alejandria/shared';
import { DEFAULT_THEME, themeById, type AppTheme } from '$lib/app-themes';

const STORAGE_KEY = 'alejandria-theme';

function isThemeId(value: string | null): value is ThemeId {
  return value !== null && (THEME_IDS as readonly string[]).includes(value);
}

class ThemeStore {
  current = $state<ThemeId>(DEFAULT_THEME);
  initialized = $state(false);

  get definition(): AppTheme {
    return themeById(this.current);
  }

  init(): void {
    if (this.initialized || !browser) {
      return;
    }

    const stored = localStorage.getItem(STORAGE_KEY);
    this.apply(isThemeId(stored) ? stored : DEFAULT_THEME, false);
    this.initialized = true;
  }

  apply(theme: ThemeId, persist = true): void {
    this.current = theme;

    if (!browser) {
      return;
    }

    document.documentElement.dataset.theme = theme;

    if (persist) {
      localStorage.setItem(STORAGE_KEY, theme);
    }

    const definition = themeById(theme);
    document.documentElement.style.setProperty(
      '--app-background-image',
      definition.backgroundImage ? `url("${definition.backgroundImage}")` : 'none',
    );
    document.documentElement.style.setProperty(
      '--hero-image',
      definition.heroImage ? `url("${definition.heroImage}")` : 'none',
    );

    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#0f172a' : '#ffffff');
  }
}

export const theme = new ThemeStore();

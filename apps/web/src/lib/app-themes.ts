import type { ThemeId } from '@alejandria/shared';

export interface AppTheme {
  id: ThemeId;
  name: string;
  description: string;
  logo: string;
  backgroundImage: string | null;
  heroImage: string | null;
}

export const APP_THEMES: AppTheme[] = [
  {
    id: 'light',
    name: 'Claro',
    description: 'Fondo claro con ilustración y contraste suave para el día.',
    logo: '/themes/light/logo.svg',
    backgroundImage: '/themes/light/background.webp',
    heroImage: '/themes/light/hero.webp',
  },
  {
    id: 'dark',
    name: 'Oscuro',
    description: 'Ilustración nocturna y tonos azulados para poca luz.',
    logo: '/themes/dark/logo.svg',
    backgroundImage: '/themes/dark/background.webp',
    heroImage: '/themes/dark/hero.webp',
  },
];

export const DEFAULT_THEME: ThemeId = 'light';

export function themeById(id: ThemeId | string | null | undefined): AppTheme {
  return APP_THEMES.find((theme) => theme.id === id) ?? APP_THEMES[0];
}

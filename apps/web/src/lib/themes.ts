import type { IconName } from './icons';

const BY_CODE: Record<string, IconName> = {
  FBA: 'book',
  FF: 'search',
  FL: 'atom',
  FM: 'sparkles',
  FV: 'clock',
  NH: 'landmark',
  DD: 'theatre',
  FJ: 'compass',
  FBC: 'scroll',
  D: 'pen',
  PD: 'flask',
  QD: 'brain',
  FR: 'heart',
  FK: 'ghost',
  VS: 'bulb',
  AC: 'palette',
};

const BY_SLUG: Record<string, IconName> = {
  'otras-tematicas': 'tag',
  historia: 'landmark',
  'ciencia-ficcion': 'atom',
  'ciencia-y-divulgacion': 'flask',
  'filosofia-y-espiritualidad': 'brain',
  'drama-y-teatro': 'theatre',
  'novela-historica': 'clock',
};

export function themeIcon(category: { code?: string | null; slug: string }): IconName {
  if (category.code && BY_CODE[category.code]) {
    return BY_CODE[category.code];
  }
  return BY_SLUG[category.slug] ?? 'tag';
}

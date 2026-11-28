export interface ThemeDefinition {
  code: string | null;
  name: string;
  slug: string;
  tagSlugs: string[];
}

export const THEME_DEFINITIONS: ThemeDefinition[] = [
  {
    code: 'FBA',
    name: 'Novela y narrativa',
    slug: 'novela-y-narrativa',
    tagSlugs: [
      'novela',
      'fiction',
      'general',
      'realista',
      'literary',
      'relato',
      'prose-contemporary',
      'otros',
    ],
  },
  {
    code: 'FF',
    name: 'Intriga y policíaco',
    slug: 'intriga-y-policiaco',
    tagSlugs: [
      'intriga',
      'policiaco',
      'policial',
      'policiaca',
      'novela-negra',
      'mystery-detective',
      'det-espionage',
      'thrillers',
      'suspense',
      'ficcao-cipriota-thriller-suspense',
    ],
  },
  {
    code: 'FL',
    name: 'Ciencia ficción',
    slug: 'ciencia-ficcion',
    tagSlugs: ['ciencia-ficcion', 'sf-social', 'viajes-en-el-tiempo'],
  },
  {
    code: 'FM',
    name: 'Fantasía',
    slug: 'fantasia',
    tagSlugs: ['literatura-fantastica', 'absurdist'],
  },
  {
    code: 'FV',
    name: 'Novela histórica',
    slug: 'novela-historica',
    tagSlugs: ['novela-historica'],
  },
  {
    code: 'NH',
    name: 'Historia',
    slug: 'historia',
    tagSlugs: ['historico', 'historical'],
  },
  {
    code: 'DD',
    name: 'Drama y teatro',
    slug: 'drama-y-teatro',
    tagSlugs: ['drama', 'teatro'],
  },
  {
    code: 'FJ',
    name: 'Aventuras',
    slug: 'aventuras',
    tagSlugs: ['aventuras', 'adventure'],
  },
  {
    code: 'FBC',
    name: 'Clásicos',
    slug: 'clasicos',
    tagSlugs: ['clasico'],
  },
  {
    code: 'D',
    name: 'Ensayo y no ficción',
    slug: 'ensayo-y-no-ficcion',
    tagSlugs: ['ensayo', 'general-interest', 'cronica', 'memorias'],
  },
  {
    code: 'PD',
    name: 'Ciencia y divulgación',
    slug: 'ciencia-y-divulgacion',
    tagSlugs: ['ciencias-naturales', 'ciencias-sociales', 'divulgacion'],
  },
  {
    code: 'QD',
    name: 'Filosofía y espiritualidad',
    slug: 'filosofia-y-espiritualidad',
    tagSlugs: ['filosofia', 'filosofico', 'psicologia', 'espiritualidad', 'religion-esoterics'],
  },
  {
    code: 'FR',
    name: 'Romance',
    slug: 'romance',
    tagSlugs: ['romance', 'romantico'],
  },
  {
    code: 'FK',
    name: 'Terror',
    slug: 'terror',
    tagSlugs: ['terror-y-sobrenatural', 'disaster'],
  },
  {
    code: 'VS',
    name: 'Autoayuda',
    slug: 'autoayuda',
    tagSlugs: ['autoayuda'],
  },
  {
    code: 'AC',
    name: 'Arte',
    slug: 'arte',
    tagSlugs: [],
  },
  {
    code: null,
    name: 'Otras categorías',
    slug: 'otras-tematicas',
    tagSlugs: [],
  },
];

export const FALLBACK_THEME_SLUG = 'otras-tematicas';

export const TAG_TO_THEME = new Map(
  THEME_DEFINITIONS.flatMap((theme) => theme.tagSlugs.map((slug) => [slug, theme] as const)),
);

const ISO3_TO_ISO1: Record<string, string> = {
  afr: 'af',
  alb: 'sq',
  sqi: 'sq',
  ara: 'ar',
  arg: 'an',
  arm: 'hy',
  hye: 'hy',
  ast: 'ast',
  aze: 'az',
  baq: 'eu',
  eus: 'eu',
  bel: 'be',
  ben: 'bn',
  bos: 'bs',
  bre: 'br',
  bul: 'bg',
  bur: 'my',
  mya: 'my',
  cat: 'ca',
  ces: 'cs',
  cze: 'cs',
  chi: 'zh',
  zho: 'zh',
  cor: 'kw',
  cos: 'co',
  cym: 'cy',
  wel: 'cy',
  dan: 'da',
  deu: 'de',
  ger: 'de',
  dut: 'nl',
  nld: 'nl',
  ell: 'el',
  gre: 'el',
  eng: 'en',
  epo: 'eo',
  est: 'et',
  fao: 'fo',
  fas: 'fa',
  per: 'fa',
  fil: 'fil',
  fin: 'fi',
  fra: 'fr',
  fre: 'fr',
  fur: 'fur',
  geo: 'ka',
  kat: 'ka',
  gla: 'gd',
  gle: 'ga',
  glg: 'gl',
  glv: 'gv',
  grn: 'gn',
  guj: 'gu',
  heb: 'he',
  hin: 'hi',
  hrv: 'hr',
  hun: 'hu',
  ice: 'is',
  isl: 'is',
  iku: 'iu',
  ind: 'id',
  ita: 'it',
  jpn: 'ja',
  kal: 'kl',
  kaz: 'kk',
  khm: 'km',
  kor: 'ko',
  lao: 'lo',
  lat: 'la',
  lav: 'lv',
  lit: 'lt',
  lmo: 'lmo',
  ltz: 'lb',
  mac: 'mk',
  mkd: 'mk',
  mar: 'mr',
  may: 'ms',
  msa: 'ms',
  mlt: 'mt',
  mon: 'mn',
  nah: 'nah',
  nap: 'nap',
  nep: 'ne',
  nor: 'no',
  oci: 'oc',
  pan: 'pa',
  pms: 'pms',
  pol: 'pl',
  por: 'pt',
  que: 'qu',
  roh: 'rm',
  ron: 'ro',
  rum: 'ro',
  rus: 'ru',
  san: 'sa',
  scn: 'scn',
  sin: 'si',
  slk: 'sk',
  slo: 'sk',
  slv: 'sl',
  spa: 'es',
  srd: 'sc',
  srp: 'sr',
  swa: 'sw',
  swe: 'sv',
  tam: 'ta',
  tel: 'te',
  tha: 'th',
  tur: 'tr',
  ukr: 'uk',
  urd: 'ur',
  uzb: 'uz',
  vec: 'vec',
  vie: 'vi',
};

const LANGUAGE_NAME_ALIASES: Record<string, string> = {
  español: 'es',
  espanol: 'es',
  castellano: 'es',
  inglés: 'en',
  ingles: 'en',
  francés: 'fr',
  frances: 'fr',
  alemán: 'de',
  aleman: 'de',
  italiano: 'it',
  portugués: 'pt',
  portugues: 'pt',
  catalán: 'ca',
  catalan: 'ca',
  gallego: 'gl',
  ruso: 'ru',
  japonés: 'ja',
  japones: 'ja',
  chino: 'zh',
};

const ISO1_VALUES = new Set(Object.values(ISO3_TO_ISO1));
const CANONICAL_CODES = new Map<string, Set<string>>();

for (const [iso3, iso1] of Object.entries(ISO3_TO_ISO1)) {
  const set = CANONICAL_CODES.get(iso1) ?? new Set<string>();
  set.add(iso1);
  set.add(iso3);
  CANONICAL_CODES.set(iso1, set);
}

export function knownCanonicalLanguage(code?: string | null): string | null {
  if (!code) return null;

  const trimmed = code.trim();
  if (!trimmed) return null;

  const normalized = trimmed.toLowerCase().replace(/_/g, '-');
  const base = normalized.split('-')[0] ?? '';

  const byName = LANGUAGE_NAME_ALIASES[normalized] ?? LANGUAGE_NAME_ALIASES[base];
  if (byName) return byName;
  if (ISO3_TO_ISO1[base]) return ISO3_TO_ISO1[base];
  if (ISO1_VALUES.has(base)) return base;

  return null;
}

export function normalizeStoredLanguage(value?: string | null): string | null {
  if (!value) return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  return knownCanonicalLanguage(trimmed) ?? trimmed;
}

export function canonicalLanguage(code?: string | null): string | null {
  if (!code) return null;

  const known = knownCanonicalLanguage(code);
  if (known) return known;

  const base = code.trim().toLowerCase().split(/[-_]/)[0];
  return base || null;
}

export function languageVariants(canonical: string): string[] {
  const codes = CANONICAL_CODES.get(canonical);
  return codes ? [...codes] : [canonical];
}

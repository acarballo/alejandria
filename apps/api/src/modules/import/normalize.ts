const LEADING_ARTICLE = /^(el|la|los|las|un|una|unos|unas|the|a|an|le|les|der|die|das)\s+/i;

export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const AUTHOR_SUFFIX = /\b(?:jr|sr|ii|iii|iv|v)\.?$/i;

function splitInvertedAuthorName(name: string): { family: string; given: string } | null {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const comma = trimmed.indexOf(',');
  if (comma <= 0 || comma === trimmed.length - 1) return null;
  if (trimmed.indexOf(',', comma + 1) !== -1) return null;

  const family = trimmed.slice(0, comma).trim();
  const given = trimmed.slice(comma + 1).trim();
  if (!family || !given) return null;
  if (AUTHOR_SUFFIX.test(given)) return null;
  if (!/\p{L}/u.test(family) || !/\p{L}/u.test(given)) return null;

  return { family, given };
}

export function isInvertedAuthorName(name: string): boolean {
  return splitInvertedAuthorName(name) !== null;
}

export function normalizeAuthorDisplayName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const split = splitInvertedAuthorName(trimmed);
  return split ? `${split.given} ${split.family}` : trimmed;
}

export function authorIdentityKeys(name: string): string[] {
  const displayName = normalizeAuthorDisplayName(name);
  const normalized = normalizeName(displayName);
  if (!normalized) return [];

  const keys = new Set<string>([normalized]);
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    for (let index = 0; index < tokens.length; index += 1) {
      keys.add([...tokens.slice(index), ...tokens.slice(0, index)].join(' '));
    }
  }

  const raw = normalizeName(name);
  if (raw) keys.add(raw);
  return [...keys];
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function titleSort(title: string): string {
  return title.replace(LEADING_ARTICLE, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

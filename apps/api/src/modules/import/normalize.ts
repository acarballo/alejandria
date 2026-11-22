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

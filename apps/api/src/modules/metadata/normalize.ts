export function normalizeLanguage(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  const aliases: Record<string, string> = {
    es: 'spa',
    spa: 'spa',
    español: 'spa',
    espanol: 'spa',
    castellano: 'spa',
    en: 'eng',
    eng: 'eng',
    inglés: 'eng',
    ingles: 'eng',
    fr: 'fre',
    fre: 'fre',
    fra: 'fre',
    francés: 'fre',
    frances: 'fre',
    de: 'ger',
    ger: 'ger',
    deu: 'ger',
    alemán: 'ger',
    aleman: 'ger',
    it: 'ita',
    ita: 'ita',
    italiano: 'ita',
    pt: 'por',
    por: 'por',
    portugués: 'por',
    portugues: 'por',
    ca: 'cat',
    cat: 'cat',
    catalán: 'cat',
    catalan: 'cat',
    gl: 'glg',
    glg: 'glg',
    gallego: 'glg',
    ru: 'rus',
    rus: 'rus',
    ruso: 'rus',
    ja: 'jpn',
    jpn: 'jpn',
    japonés: 'jpn',
    japones: 'jpn',
    zh: 'chi',
    chi: 'chi',
    zho: 'chi',
    chino: 'chi',
  };
  return aliases[normalized] ?? aliases[normalized.split(/[-_]/)[0]] ?? normalized;
}

export function cleanBookTitle(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function yearFromDate(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/\b(1[5-9]\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

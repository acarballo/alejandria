const LANGUAGE_ALIASES: Record<string, string> = {
  spa: 'es',
  eng: 'en',
  fra: 'fr',
  fre: 'fr',
  deu: 'de',
  ger: 'de',
  ita: 'it',
  por: 'pt',
  cat: 'ca',
  glg: 'gl',
  rus: 'ru',
  jpn: 'ja',
  zho: 'zh',
  chi: 'zh',
};

const languageNames = new Intl.DisplayNames(['es'], { type: 'language' });

export function languageName(code?: string | null): string | null {
  if (!code) return null;
  const base = code.trim().toLowerCase().split(/[-_]/)[0];
  if (!base) return null;
  const canonical = LANGUAGE_ALIASES[base] ?? base;
  try {
    const name = languageNames.of(canonical);
    if (name && name !== canonical) {
      return name.charAt(0).toUpperCase() + name.slice(1);
    }
  } catch {
    // Código no reconocido por Intl.
  }
  return code.trim();
}

export function languageLabel(code?: string | null): string {
  if (!code) return 'Sin idioma';
  const name = languageName(code);
  return name && name !== code.trim() ? `${name} (${code.trim()})` : code.trim();
}

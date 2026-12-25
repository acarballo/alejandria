import { canonicalLanguage } from '../books/language';

const MIN_CONFIDENCE = 0.5;

const languageNames = new Intl.DisplayNames(['es'], { type: 'language' });

export interface LanguageIssueInput {
  storedLanguage?: string | null;
  declaredLanguage?: string | null;
  detectedLanguage?: string | null;
  languageConfidence?: number | null;
  languageCheckedAt?: Date | null;
}

export function normalizeDeclaredLanguages(values: string[]): string[] {
  const result = new Set<string>();
  for (const value of values) {
    const canonical = canonicalLanguage(value);
    if (canonical && canonical !== 'und') result.add(canonical);
  }
  return [...result];
}

export function parseDeclaredLanguages(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return normalizeDeclaredLanguages(
      parsed.filter((item): item is string => typeof item === 'string'),
    );
  } catch {
    return [];
  }
}

export interface LanguageCorrection {
  language: string;
  source: 'detected' | 'epub';
}

export function describeLanguageIssue(input: LanguageIssueInput): string | null {
  if (!input.languageCheckedAt) return null;

  const { stored, declared, detected } = languageState(input);
  const detectedMismatch = detected !== null && stored !== detected;
  const declaredMismatch = declared.length > 0 && (!stored || !declared.includes(stored));
  const mismatch = detected !== null ? detectedMismatch : declaredMismatch;
  if (!mismatch) return null;

  const parts = [
    `Registrado: ${languageLabel(stored)}`,
    `EPUB: ${declared.length > 0 ? declared.map(languageLabel).join(', ') : 'no indicado'}`,
    `Detectado: ${
      detected
        ? `${languageLabel(detected)} (confianza ${Math.round((input.languageConfidence ?? 0) * 100)} %)`
        : 'no concluyente'
    }`,
  ];

  return parts.join(' · ');
}

export function suggestLanguageCorrection(input: LanguageIssueInput): LanguageCorrection | null {
  const { stored, declared, detected } = languageState(input);

  if (detected && detected !== stored) {
    return { language: detected, source: 'detected' };
  }
  if (!detected && declared.length > 0 && (!stored || !declared.includes(stored))) {
    return { language: declared[0], source: 'epub' };
  }
  return null;
}

function languageState(input: LanguageIssueInput): {
  stored: string | null;
  declared: string[];
  detected: string | null;
} {
  const stored = canonicalLanguage(input.storedLanguage);
  const declared = parseDeclaredLanguages(input.declaredLanguage);
  const detectedRaw = canonicalLanguage(input.detectedLanguage);
  const detected =
    detectedRaw && (input.languageConfidence == null || input.languageConfidence >= MIN_CONFIDENCE)
      ? detectedRaw
      : null;
  return { stored, declared, detected };
}

function languageLabel(code: string | null): string {
  if (!code) return 'sin idioma';
  if (code === 'und') return 'sin determinar';
  try {
    const name = languageNames.of(code);
    return name && name !== code ? `${name} (${code})` : code;
  } catch {
    return code;
  }
}

import type { IsbnCandidate } from '@alejandria/shared';
import { normalizeText, yearFromDate } from './normalize';

type RankableCandidate = Pick<
  IsbnCandidate,
  'title' | 'language' | 'publishDate' | 'firstPublishYear' | 'convertedFromIsbn10'
>;

export function candidateScore(
  candidate: RankableCandidate,
  title: string,
  language: string | null,
  year: number | null,
): number {
  let score = 0;
  const candidateTitle = normalizeText(candidate.title);
  const targetTitle = normalizeText(title);

  if (candidateTitle === targetTitle) score += 50;
  else if (candidateTitle.includes(targetTitle) || targetTitle.includes(candidateTitle)) {
    score += 20;
  }

  if (language && candidate.language === language) score += 30;

  if (year) {
    const candidateYear = yearFromDate(candidate.publishDate) ?? candidate.firstPublishYear ?? null;
    if (candidateYear) {
      score += Math.max(0, 10 - Math.min(10, Math.abs(candidateYear - year)));
    }
  }

  if (!candidate.convertedFromIsbn10) score += 2;

  return score;
}

import { JitenCardState } from '@shared/jiten/types';
import { getReadestWords } from '../integration/frames';
import { Registry } from '../integration/registry';
import { StatusBarStats } from './types';

export type CoverageStats = {
  total: number;
  known: number;
  young: number;
  uniqueTotal: number;
  uniqueKnown: number;
  uniqueYoung: number;
};

function getWordKey(element: Element): string {
  return `${element.getAttribute('wordId')}/${element.getAttribute('readingIndex')}`;
}

export function calculateStats(): StatusBarStats {
  const stats: StatusBarStats = {
    total: 0,
    mastered: 0,
    mature: 0,
    young: 0,
    blacklisted: 0,
    new: 0,
    due: 0,
  };

  const words = new Map<string, string[]>();

  for (const [key, card] of Registry.getAllCards()) {
    words.set(key, card.cardState);
  }

  for (const element of getReadestWords()) {
    if (element.matches('[wordId][readingIndex]')) {
      words.set(getWordKey(element), Array.from(element.classList));
    }
  }

  for (const states of words.values()) {
    stats.total++;

    if (states.includes(JitenCardState.MATURE)) {
      stats.mature++;
    }

    if (states.includes(JitenCardState.YOUNG)) {
      stats.young++;
    }

    if (states.includes(JitenCardState.BLACKLISTED)) {
      stats.blacklisted++;
    }

    if (states.includes(JitenCardState.MASTERED)) {
      stats.mastered++;
    }

    if (states.includes(JitenCardState.DUE)) {
      stats.due++;
    }

    if (states.includes(JitenCardState.NEW)) {
      stats.new++;
    }
  }

  return stats;
}

export function calculateCoverageFromDOM(): CoverageStats {
  const stats: CoverageStats = {
    total: 0,
    known: 0,
    young: 0,
    uniqueTotal: 0,
    uniqueKnown: 0,
    uniqueYoung: 0,
  };
  const seenWords = new Set<string>();

  const elements = [...document.querySelectorAll('.jiten-word'), ...getReadestWords()];

  for (const element of elements) {
    if (element.classList.contains('unparsed') || element.classList.contains('misparsed')) {
      continue;
    }

    stats.total++;

    const key = getWordKey(element);
    const isUnique = !seenWords.has(key);

    if (isUnique) {
      seenWords.add(key);
      stats.uniqueTotal++;
    }

    if (
      element.classList.contains('mature') ||
      element.classList.contains('mastered') ||
      element.classList.contains('blacklisted')
    ) {
      stats.known++;

      if (isUnique) {
        stats.uniqueKnown++;
      }
    } else if (element.classList.contains('young')) {
      stats.young++;

      if (isUnique) {
        stats.uniqueYoung++;
      }
    }
  }

  return stats;
}

function toPercentage(part: number, whole: number): number {
  if (whole === 0) {
    return 0;
  }

  return Math.round((part / whole) * 100);
}

export function calculateCoverage(stats: CoverageStats): number {
  return toPercentage(stats.known, stats.total);
}

export function calculateUniqueCoverage(stats: CoverageStats): number {
  return toPercentage(stats.uniqueKnown, stats.uniqueTotal);
}

// Derived from the rounded combined figure so coverage plus young coverage never exceeds 100.
export function calculateYoungCoverage(stats: CoverageStats): number {
  return toPercentage(stats.known + stats.young, stats.total) - calculateCoverage(stats);
}

export function calculateUniqueYoungCoverage(stats: CoverageStats): number {
  return (
    toPercentage(stats.uniqueKnown + stats.uniqueYoung, stats.uniqueTotal) -
    calculateUniqueCoverage(stats)
  );
}

export function getCoverageColour(percentage: number): string {
  const hue = Math.round(percentage * 1.42);

  return `hsl(${hue}, 78%, 52%)`;
}

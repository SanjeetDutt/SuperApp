import { diffLines, diffWords } from 'diff';
import type {
  ChangeDecision,
  ChangeDetectionMode,
  ChangeStatus,
  ChangeSummary,
  DiffMetrics,
  StoredSnapshot,
} from '../types';

export interface ChangeDetectionOptions {
  mode: ChangeDetectionMode;
  firstRunStatus: ChangeStatus;
  majorChangeThreshold: number;
  minChangedWords: number;
  minAddedWords: number;
}

const LINE_PAIR_SIMILARITY_THRESHOLD = 0.45;
const MIN_ADDITION_LINE_WORDS = 3;
const MIN_CONTIGUOUS_EXPANSION_WORDS = 5;
const MAX_LOGGED_LINES = 20;
const MAX_LOGGED_LINE_CHARS = 300;

const ZERO_METRICS: DiffMetrics = {
  totalWords: 0,
  changedWords: 0,
  changeRatio: 0,
  pureAdditionWords: 0,
  pureAdditionChars: 0,
};

function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed === '') return 0;
  return trimmed.split(/\s+/).length;
}

function countNonWhitespaceChars(text: string): number {
  return text.replace(/\s+/g, '').length;
}

function splitNonEmptyLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function toWordSet(line: string): Set<string> {
  return new Set(
    line
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length > 0),
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  return intersection / (a.size + b.size - intersection);
}

function cancelMovedLines(
  removedLines: readonly string[],
  addedLines: readonly string[],
): { unmatchedRemoved: string[]; unmatchedAdded: string[] } {
  const removedCounts = new Map<string, number>();
  for (const line of removedLines) {
    removedCounts.set(line, (removedCounts.get(line) ?? 0) + 1);
  }

  const matchedCounts = new Map<string, number>();
  const unmatchedAdded: string[] = [];
  for (const line of addedLines) {
    const remaining = removedCounts.get(line) ?? 0;
    if (remaining > 0) {
      removedCounts.set(line, remaining - 1);
      matchedCounts.set(line, (matchedCounts.get(line) ?? 0) + 1);
    } else {
      unmatchedAdded.push(line);
    }
  }

  const unmatchedRemoved: string[] = [];
  for (const line of removedLines) {
    const matched = matchedCounts.get(line) ?? 0;
    if (matched > 0) {
      matchedCounts.set(line, matched - 1);
    } else {
      unmatchedRemoved.push(line);
    }
  }

  return { unmatchedRemoved, unmatchedAdded };
}

function diffPairedLine(removedLine: string, addedLine: string): {
  removedWords: number;
  addedWords: number;
  expansionWords: number;
  expansionChars: number;
} {
  const wordChanges = diffWords(removedLine, addedLine);
  let removedWords = 0;
  let addedWords = 0;
  let expansionWords = 0;
  let expansionChars = 0;

  for (const part of wordChanges) {
    const words = countWords(part.value);
    if (part.removed) {
      removedWords += words;
    } else if (part.added) {
      addedWords += words;
      if (words >= MIN_CONTIGUOUS_EXPANSION_WORDS) {
        expansionWords += words;
        expansionChars += countNonWhitespaceChars(part.value);
      }
    }
  }

  const netExpansionWords = Math.max(0, addedWords - removedWords);
  return {
    removedWords,
    addedWords,
    expansionWords: Math.min(expansionWords, netExpansionWords),
    expansionChars: netExpansionWords >= MIN_CONTIGUOUS_EXPANSION_WORDS ? expansionChars : 0,
  };
}

function truncateLine(line: string): string {
  if (line.length <= MAX_LOGGED_LINE_CHARS) return line;
  return `${line.slice(0, MAX_LOGGED_LINE_CHARS)}...`;
}

function buildChangeSummary(
  unmatchedRemoved: readonly string[],
  unmatchedAdded: readonly string[],
): ChangeSummary {
  return {
    added: unmatchedAdded.slice(0, MAX_LOGGED_LINES).map(truncateLine),
    removed: unmatchedRemoved.slice(0, MAX_LOGGED_LINES).map(truncateLine),
    totalAddedLines: unmatchedAdded.length,
    totalRemovedLines: unmatchedRemoved.length,
    truncated:
      unmatchedAdded.length > MAX_LOGGED_LINES || unmatchedRemoved.length > MAX_LOGGED_LINES,
  };
}

function extractChangedLines(
  previousText: string,
  currentText: string,
): { unmatchedRemoved: string[]; unmatchedAdded: string[] } {
  const lineChanges = diffLines(previousText, currentText, { ignoreWhitespace: true });
  const removedLines: string[] = [];
  const addedLines: string[] = [];
  for (const part of lineChanges) {
    if (part.removed) removedLines.push(...splitNonEmptyLines(part.value));
    else if (part.added) addedLines.push(...splitNonEmptyLines(part.value));
  }
  return cancelMovedLines(removedLines, addedLines);
}

function analyzeDiff(
  previousText: string,
  currentText: string,
): { metrics: DiffMetrics; changes: ChangeSummary } {
  const oldWords = countWords(previousText);
  const newWords = countWords(currentText);
  const { unmatchedRemoved, unmatchedAdded } = extractChangedLines(previousText, currentText);
  const changes = buildChangeSummary(unmatchedRemoved, unmatchedAdded);

  if (unmatchedRemoved.length === 0 && unmatchedAdded.length === 0) {
    return { metrics: { ...ZERO_METRICS, totalWords: oldWords }, changes };
  }

  const removedSets = unmatchedRemoved.map(toWordSet);
  const usedRemoved = new Set<number>();

  let removedWords = 0;
  let addedWords = 0;
  let pureAdditionWords = 0;
  let pureAdditionChars = 0;

  for (const addedLine of unmatchedAdded) {
    const addedSet = toWordSet(addedLine);
    let bestIdx = -1;
    let bestScore = LINE_PAIR_SIMILARITY_THRESHOLD;

    for (let idx = 0; idx < unmatchedRemoved.length; idx += 1) {
      if (usedRemoved.has(idx)) continue;
      const score = jaccardSimilarity(removedSets[idx]!, addedSet);
      if (score >= bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }

    if (bestIdx >= 0) {
      usedRemoved.add(bestIdx);
      const pair = diffPairedLine(unmatchedRemoved[bestIdx]!, addedLine);
      removedWords += pair.removedWords;
      addedWords += pair.addedWords;
      pureAdditionWords += pair.expansionWords;
      pureAdditionChars += pair.expansionChars;
    } else {
      const words = countWords(addedLine);
      addedWords += words;
      if (words >= MIN_ADDITION_LINE_WORDS) {
        pureAdditionWords += words;
        pureAdditionChars += countNonWhitespaceChars(addedLine);
      }
    }
  }

  for (let idx = 0; idx < unmatchedRemoved.length; idx += 1) {
    if (!usedRemoved.has(idx)) {
      removedWords += countWords(unmatchedRemoved[idx]!);
    }
  }

  const changedWords = Math.max(removedWords, addedWords);
  const changeRatio = (removedWords + addedWords) / Math.max(oldWords + newWords, 1);

  return {
    metrics: {
      totalWords: oldWords,
      changedWords,
      changeRatio,
      pureAdditionWords,
      pureAdditionChars,
    },
    changes,
  };
}

export function computeDiffMetrics(previousText: string, currentText: string): DiffMetrics {
  return analyzeDiff(previousText, currentText).metrics;
}

export function selectComparableSnapshot(
  stored: StoredSnapshot | null,
  currentUrl: string,
): StoredSnapshot | null {
  if (stored === null) return null;
  return stored.url === currentUrl ? stored : null;
}

export function evaluateChange(
  previousText: string | null,
  previousHash: string | null,
  currentText: string,
  currentHash: string,
  options: ChangeDetectionOptions,
): ChangeDecision {
  if (previousText === null || previousHash === null) {
    return {
      status: options.firstRunStatus,
      reason: 'first_run',
      shouldUpdateBaseline: true,
      metrics: { ...ZERO_METRICS, totalWords: countWords(currentText) },
    };
  }

  if (previousHash === currentHash || previousText === currentText) {
    return {
      status: 'NO_CHANGES',
      reason: 'identical_hash',
      shouldUpdateBaseline: previousHash !== currentHash,
      metrics: { ...ZERO_METRICS, totalWords: countWords(previousText) },
    };
  }

  const { metrics, changes } = analyzeDiff(previousText, currentText);

  if (options.mode === 'strict') {
    return {
      status: 'CHANGE_DETECTED',
      reason: 'strict_hash_mismatch',
      shouldUpdateBaseline: true,
      metrics,
      changes,
    };
  }

  if (metrics.pureAdditionWords >= options.minAddedWords) {
    return {
      status: 'CHANGE_DETECTED',
      reason: 'new_addition',
      shouldUpdateBaseline: true,
      metrics,
      changes,
    };
  }

  const effectiveMinChanged = Math.min(
    options.minChangedWords,
    Math.max(1, Math.ceil(metrics.totalWords * options.majorChangeThreshold)),
  );
  if (
    metrics.changeRatio >= options.majorChangeThreshold &&
    metrics.changedWords >= effectiveMinChanged
  ) {
    return {
      status: 'CHANGE_DETECTED',
      reason: 'major_update',
      shouldUpdateBaseline: true,
      metrics,
      changes,
    };
  }

  return {
    status: 'NO_CHANGES',
    reason: 'minor_change_ignored',
    shouldUpdateBaseline: false,
    metrics,
    changes,
  };
}

/**
 * Legacy helper kept for direct hash-only comparisons.
 */
export function detectChange(
  previous: StoredSnapshot | null,
  currentHash: string,
  firstRunStatus: ChangeStatus,
): ChangeStatus {
  if (previous === null) return firstRunStatus;
  return previous.contentHash === currentHash ? 'NO_CHANGES' : 'CHANGE_DETECTED';
}

import { describe, expect, it } from 'vitest';
import {
  detectChange,
  evaluateChange,
  selectComparableSnapshot,
  type ChangeDetectionOptions,
} from '../src/services/changeDetector';
import type { StoredSnapshot } from '../src/types';

const snapshot: StoredSnapshot = {
  watchId: 'w1',
  url: 'https://a.test/',
  contentHash: 'h1',
  content: 'c',
  contentFormat: 'text',
  firstSeenAt: 't',
  updatedAt: 't',
};

const defaultOptions: ChangeDetectionOptions = {
  mode: 'smart',
  firstRunStatus: 'NO_CHANGES',
  majorChangeThreshold: 0.15,
  minChangedWords: 10,
  minAddedWords: 15,
};

function makeParagraphs(count: number, prefix = 'Section'): string {
  return Array.from({ length: count }, (_, idx) => `${prefix} ${idx + 1}: steady content words stay the same across crawls here.`).join('\n');
}

describe('changeDetector', () => {
  it('uses the first-run status when nothing is stored', () => {
    expect(detectChange(null, 'h1', 'NO_CHANGES')).toBe('NO_CHANGES');
    expect(detectChange(null, 'h1', 'CHANGE_DETECTED')).toBe('CHANGE_DETECTED');
  });

  it('reports NO_CHANGES for an identical hash', () => {
    expect(detectChange(snapshot, 'h1', 'NO_CHANGES')).toBe('NO_CHANGES');
  });

  it('reports CHANGE_DETECTED for a different hash', () => {
    expect(detectChange(snapshot, 'h2', 'NO_CHANGES')).toBe('CHANGE_DETECTED');
  });

  it('treats a snapshot stored for another URL as a new baseline', () => {
    expect(selectComparableSnapshot(snapshot, 'https://b.test/')).toBeNull();
    expect(selectComparableSnapshot(snapshot, 'https://a.test/')).toBe(snapshot);
    expect(selectComparableSnapshot(null, 'https://a.test/')).toBeNull();
  });
});

describe('evaluateChange', () => {
  it('returns firstRunStatus and updates baseline on first run', () => {
    const decision = evaluateChange(null, null, 'hello world', 'h1', defaultOptions);
    expect(decision.status).toBe('NO_CHANGES');
    expect(decision.reason).toBe('first_run');
    expect(decision.shouldUpdateBaseline).toBe(true);
  });

  it('returns NO_CHANGES without updating baseline when hash matches', () => {
    const decision = evaluateChange('hello world', 'h1', 'hello world', 'h1', defaultOptions);
    expect(decision.status).toBe('NO_CHANGES');
    expect(decision.reason).toBe('identical_hash');
    expect(decision.shouldUpdateBaseline).toBe(false);
  });

  it('ignores minor word or counter updates below thresholds', () => {
    const base = `${makeParagraphs(12)}\nActive readers: 142`;
    const minor = `${makeParagraphs(12)}\nActive readers: 149`;
    const decision = evaluateChange(base, 'h1', minor, 'h2', defaultOptions);
    expect(decision.status).toBe('NO_CHANGES');
    expect(decision.reason).toBe('minor_change_ignored');
    expect(decision.shouldUpdateBaseline).toBe(false);
  });

  it('ignores reordered identical blocks', () => {
    const a = `${makeParagraphs(5, 'Alpha')}\n${makeParagraphs(5, 'Beta')}`;
    const b = `${makeParagraphs(5, 'Beta')}\n${makeParagraphs(5, 'Alpha')}`;
    const decision = evaluateChange(a, 'h1', b, 'h2', defaultOptions);
    expect(decision.status).toBe('NO_CHANGES');
    expect(decision.metrics.changedWords).toBe(0);
  });

  it('detects new additions even on a large page', () => {
    const base = makeParagraphs(30);
    const withAddition =
      `${base}\nBreaking Update: New legislative policy announced for public infrastructure investments across all major metropolitan districts starting next quarter.`;
    const decision = evaluateChange(base, 'h1', withAddition, 'h2', defaultOptions);
    expect(decision.status).toBe('CHANGE_DETECTED');
    expect(decision.reason).toBe('new_addition');
    expect(decision.shouldUpdateBaseline).toBe(true);
  });

  it('detects a new headline even when an older headline rolls off a fixed-length feed', () => {
    const older = 'Archive story: regional transport authority publishes routine quarterly timetable update for suburban rail commuters.';
    const newer = 'Breaking news: central bank announces surprise benchmark interest rate cut following emergency monetary policy committee meeting.';
    const middle = makeParagraphs(25);
    const decision = evaluateChange(`${middle}\n${older}`, 'h1', `${newer}\n${middle}`, 'h2', defaultOptions);
    expect(decision.status).toBe('CHANGE_DETECTED');
    expect(decision.reason).toBe('new_addition');
  });

  it('detects major updates exceeding the threshold ratio', () => {
    const base = makeParagraphs(10, 'Original');
    const rewrittenLines = [
      'New policy update completely changes earlier guidance across every department.',
      'Revised quarterly financial outlook reflects shifted manufacturing demand worldwide.',
      'Updated safety framework introduces mandatory audits for regional operators.',
      'Expanded transit schedule adds express commuter routes during peak hours.',
    ];
    const rewritten = `${makeParagraphs(6, 'Original')}\n${rewrittenLines.join('\n')}`;
    const decision = evaluateChange(base, 'h1', rewritten, 'h2', defaultOptions);
    expect(decision.status).toBe('CHANGE_DETECTED');
    expect(decision.shouldUpdateBaseline).toBe(true);
  });

  it('detects full replacement on tiny pages', () => {
    const decision = evaluateChange('one', 'h1', 'two', 'h2', defaultOptions);
    expect(decision.status).toBe('CHANGE_DETECTED');
    expect(decision.reason).toBe('major_update');
  });

  it('falls back to exact hash matching in strict mode', () => {
    const decision = evaluateChange('Views: 10', 'h1', 'Views: 11', 'h2', {
      ...defaultOptions,
      mode: 'strict',
    });
    expect(decision.status).toBe('CHANGE_DETECTED');
    expect(decision.reason).toBe('strict_hash_mismatch');
    expect(decision.changes).toEqual({
      added: ['Views: 11'],
      removed: ['Views: 10'],
      totalAddedLines: 1,
      totalRemovedLines: 1,
      truncated: false,
    });
  });

  it('caps logged diff lines and marks truncated when over 20 lines change', () => {
    const base = 'Anchor line stays constant.';
    const added = Array.from({ length: 25 }, (_, idx) => `New line number ${idx + 1} with enough words.`);
    const decision = evaluateChange(base, 'h1', `${base}\n${added.join('\n')}`, 'h2', defaultOptions);
    expect(decision.status).toBe('CHANGE_DETECTED');
    expect(decision.changes?.added).toHaveLength(20);
    expect(decision.changes?.totalAddedLines).toBe(25);
    expect(decision.changes?.truncated).toBe(true);
  });
});

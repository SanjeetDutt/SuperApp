import type { Browser } from 'playwright';
import { describe, expect, it, vi } from 'vitest';
import type { WatchApi } from '../src/api/watchApi';
import { runCrawl, selectActiveItems, summarizeOutcomes } from '../src/services/crawlRunner';
import type { WatchProcessor } from '../src/services/watchProcessor';
import type { ProcessOutcome, WatchItem } from '../src/types';
import { createLogger } from '../src/utils/logger';

const logger = createLogger('silent', 'test');

const item = (id: string, isPaused: boolean): WatchItem => ({ id, label: id, URL: `https://${id}.test/`, isPaused });

describe('crawlRunner', () => {
  it('filters paused items', () => {
    const result = selectActiveItems([item('a', false), item('b', true)]);
    expect(result.map((i) => i.id)).toEqual(['a']);
  });

  it('summarizes outcomes', () => {
    const outcomes: ProcessOutcome[] = [
      { id: '1', label: '1', status: 'CHANGE_DETECTED', reported: true },
      { id: '2', label: '2', status: 'NO_CHANGES', reported: true },
      { id: '3', label: '3', status: 'ERROR', reported: false },
    ];
    expect(summarizeOutcomes(outcomes, 5, 2)).toEqual({
      total: 5, paused: 2, processed: 3, changeDetected: 1, noChanges: 1, errors: 1, reportFailures: 1,
    });
  });

  it('processes only active items and always closes the browser', async () => {
    const fakeBrowser = {} as Browser;
    const api: WatchApi = {
      getWatchList: async () => [item('a', false), item('b', true), item('c', false)],
      reportCrawlStatus: async () => undefined,
    };
    const processor: WatchProcessor = {
      process: vi.fn(async (_b, i) => ({ id: i.id, label: i.label, status: 'NO_CHANGES' as const, reported: true })),
    };
    const closeBrowser = vi.fn(async () => undefined);

    const summary = await runCrawl({
      api, processor, launchBrowser: async () => fakeBrowser, closeBrowser,
      concurrency: 2, signal: new AbortController().signal, logger,
    });

    expect(summary.processed).toBe(2);
    expect(summary.paused).toBe(1);
    expect(closeBrowser).toHaveBeenCalledTimes(1);
  });

  it('does not launch a browser when there is nothing to crawl', async () => {
    const launchBrowser = vi.fn();
    const summary = await runCrawl({
      api: { getWatchList: async () => [item('a', true)], reportCrawlStatus: async () => undefined },
      processor: { process: vi.fn() },
      launchBrowser, closeBrowser: async () => undefined,
      concurrency: 1, signal: new AbortController().signal, logger,
    });
    expect(summary.processed).toBe(0);
    expect(launchBrowser).not.toHaveBeenCalled();
  });
});

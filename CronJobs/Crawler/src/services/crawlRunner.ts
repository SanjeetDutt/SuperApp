import pLimit from 'p-limit';
import type { Browser } from 'playwright';
import type { WatchApi } from '../api/watchApi';
import type { ProcessOutcome, RunSummary, WatchItem } from '../types';
import type { Logger } from '../utils/logger';
import type { WatchProcessor } from './watchProcessor';

export interface CrawlRunnerDeps {
  api: WatchApi;
  processor: WatchProcessor;
  launchBrowser: () => Promise<Browser>;
  closeBrowser: (browser: Browser) => Promise<void>;
  concurrency: number;
  signal: AbortSignal;
  logger: Logger;
}

export function selectActiveItems(items: WatchItem[]): WatchItem[] {
  return items.filter((item) => !item.isPaused);
}

export function summarizeOutcomes(
  outcomes: ProcessOutcome[],
  total: number,
  paused: number,
): RunSummary {
  const count = (predicate: (outcome: ProcessOutcome) => boolean): number =>
    outcomes.filter(predicate).length;
  return {
    total,
    paused,
    processed: outcomes.length,
    changeDetected: count((o) => o.status === 'CHANGE_DETECTED'),
    noChanges: count((o) => o.status === 'NO_CHANGES'),
    errors: count((o) => o.status === 'ERROR'),
    reportFailures: count((o) => !o.reported),
  };
}

async function processAll(
  browser: Browser,
  items: WatchItem[],
  deps: CrawlRunnerDeps,
): Promise<ProcessOutcome[]> {
  const limit = pLimit(deps.concurrency);
  const results = await Promise.all(
    items.map((item) =>
      limit(async (): Promise<ProcessOutcome | null> => {
        if (deps.signal.aborted) return null;
        return deps.processor.process(browser, item);
      }),
    ),
  );
  return results.filter((outcome): outcome is ProcessOutcome => outcome !== null);
}

async function processWithBrowser(items: WatchItem[], deps: CrawlRunnerDeps): Promise<ProcessOutcome[]> {
  const browser = await deps.launchBrowser();
  try {
    return await processAll(browser, items, deps);
  } finally {
    await deps.closeBrowser(browser);
  }
}

export async function runCrawl(deps: CrawlRunnerDeps): Promise<RunSummary> {
  const all = await deps.api.getWatchList();
  const active = selectActiveItems(all);
  const paused = all.length - active.length;
  deps.logger.info({ total: all.length, active: active.length, paused }, 'Watch list fetched');

  if (active.length === 0) return summarizeOutcomes([], all.length, paused);

  const outcomes = await processWithBrowser(active, deps);
  return summarizeOutcomes(outcomes, all.length, paused);
}

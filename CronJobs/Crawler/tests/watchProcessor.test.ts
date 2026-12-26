import type { Browser } from 'playwright';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import type { WatchApi } from '../src/api/watchApi';
import { runMigrations } from '../src/db/migrations';
import { createSnapshotRepository } from '../src/db/snapshotRepository';
import { createWatchProcessor } from '../src/services/watchProcessor';
import type { CrawlStatus, WatchItem } from '../src/types';
import type { Logger } from '../src/utils/logger';
import { createLogger } from '../src/utils/logger';

const browser = {} as Browser;
const item: WatchItem = { id: 'w1', label: 'Test', URL: 'https://a.test/', isPaused: false };

function makeArticlePage(paragraphs: string[], timestamp: string): string {
  const body = paragraphs.map((text) => `<p>${text}</p>`).join('');
  return `<html><body><header>Updated: ${timestamp}</header><main>${body}</main></body></html>`;
}

function setup(pages: Array<string | Error>, reportFails = false, seedLegacyHtml?: string, loggerOverride?: Logger) {
  const db = new DatabaseSync(':memory:');
  runMigrations(db);
  const repository = createSnapshotRepository(db);
  if (seedLegacyHtml !== undefined) {
    repository.upsertSnapshot({
      watchId: item.id,
      url: item.URL,
      contentHash: 'legacy-html-hash',
      content: seedLegacyHtml,
      contentFormat: 'html',
    });
  }
  const reported: CrawlStatus[] = [];
  const api: WatchApi = {
    getWatchList: async () => [],
    reportCrawlStatus: async (_id, status) => {
      if (reportFails) throw new Error('api down');
      reported.push(status);
    },
  };
  const queue = [...pages];
  const fetchPage = vi.fn(async () => {
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next ?? '';
  });
  const processor = createWatchProcessor({
    api,
    repository,
    fetchPage,
    firstRunStatus: 'NO_CHANGES',
    logger: loggerOverride ?? createLogger('silent', 'test'),
  });
  return { processor, repository, reported };
}

describe('watchProcessor', () => {
  it('reports NO_CHANGES on the first run, then NO_CHANGES / CHANGE_DETECTED', async () => {
    const { processor, reported } = setup(['<p>one</p>', '<p>one</p>', '<p>two</p>']);
    await processor.process(browser, item);
    await processor.process(browser, item);
    await processor.process(browser, item);
    expect(reported).toEqual(['NO_CHANGES', 'NO_CHANGES', 'CHANGE_DETECTED']);
  });

  it('ignores date and time updates across runs', async () => {
    const baseParagraphs = [
      'Headline one covers local infrastructure development plans for the city.',
      'Headline two summarizes national economic growth metrics and trade policy.',
    ];
    const { processor, reported } = setup([
      makeArticlePage(baseParagraphs, 'Dec 18, 2026 10:00 AM IST'),
      makeArticlePage(baseParagraphs, 'Dec 19, 2026 4:45 PM IST'),
    ]);
    await processor.process(browser, item);
    await processor.process(browser, item);
    expect(reported).toEqual(['NO_CHANGES', 'NO_CHANGES']);
  });

  it('preserves baseline on minor updates so cumulative edits eventually trigger CHANGE_DETECTED', async () => {
    const lines = Array.from(
      { length: 20 },
      (_, idx) => `Story ${idx + 1} reports steady progress on regional energy distribution targets.`,
    );
    const edit1 = [...lines];
    edit1[0] = 'Story 1 reports rapid progress on regional energy distribution targets.';
    const edit2 = [...edit1];
    edit2[1] = 'Story 2 announces major overhaul across solar microgrid storage facilities.';
    edit2[2] = 'Story 3 details expanded battery capacity across northern transmission lines.';
    edit2[3] = 'Story 4 outlines new regulatory incentives for clean industrial heating.';

    const { processor, repository, reported } = setup([
      makeArticlePage(lines, '10:00 AM'),
      makeArticlePage(edit1, '10:15 AM'),
      makeArticlePage(edit2, '10:30 AM'),
    ]);
    await processor.process(browser, item);
    const baselineAfterRun1 = repository.getSnapshot(item.id)?.content;
    await processor.process(browser, item);
    expect(repository.getSnapshot(item.id)?.content).toBe(baselineAfterRun1);
    await processor.process(browser, item);
    expect(reported).toEqual(['NO_CHANGES', 'NO_CHANGES', 'CHANGE_DETECTED']);
    expect(repository.getSnapshot(item.id)?.content).not.toBe(baselineAfterRun1);
  });

  it('detects new additions on a large page', async () => {
    const lines = Array.from(
      { length: 25 },
      (_, idx) => `Item ${idx + 1}: routine summary text covering existing market conditions.`,
    );
    const withNewStory = [
      ...lines,
      'Breaking Alert: Aviation regulators issued an immediate nationwide safety directive impacting regional commuter flights throughout the upcoming holiday weekend.',
    ];
    const { processor, reported } = setup([
      makeArticlePage(lines, '10:00 AM'),
      makeArticlePage(withNewStory, '10:30 AM'),
    ]);
    await processor.process(browser, item);
    await processor.process(browser, item);
    expect(reported).toEqual(['NO_CHANGES', 'CHANGE_DETECTED']);
  });

  it('upgrades legacy html snapshots smoothly without false CHANGE_DETECTED', async () => {
    const legacyHtml = '<div><h1>Headline</h1><p>Stable story body stays identical.</p></div>';
    const nextHtml = '<section><h1>Headline</h1><p>Stable story body stays identical.</p></section>';
    const { processor, repository, reported } = setup([nextHtml], false, legacyHtml);
    await processor.process(browser, item);
    expect(reported).toEqual(['NO_CHANGES']);
    expect(repository.getSnapshot(item.id)?.contentFormat).toBe('text');
  });

  it('reports ERROR when the crawl fails', async () => {
    const { processor, reported } = setup([new Error('timeout')]);
    const outcome = await processor.process(browser, item);
    expect(outcome.status).toBe('ERROR');
    expect(reported).toEqual(['ERROR']);
  });

  it('reports ERROR for empty content and does not overwrite the baseline', async () => {
    const { processor, reported } = setup(['<p>one</p>', '<script>x</script>', '<p>one</p>']);
    await processor.process(browser, item);
    await processor.process(browser, item);
    await processor.process(browser, item);
    expect(reported).toEqual(['NO_CHANGES', 'ERROR', 'NO_CHANGES']);
  });

  it('flags outcomes whose report call failed', async () => {
    const { processor } = setup(['<p>one</p>'], true);
    const outcome = await processor.process(browser, item);
    expect(outcome.reported).toBe(false);
  });

  it('logs added and removed lines when CHANGE_DETECTED occurs', async () => {
    const infoSpy = vi.fn();
    const debugSpy = vi.fn();
    const logger = {
      ...createLogger('silent', 'test'),
      info: infoSpy,
      debug: debugSpy,
      error: vi.fn(),
    } as unknown as Logger;

    const { processor } = setup(
      ['<p>Alpha baseline story</p>', '<p>Beta completely different headline</p>'],
      false,
      undefined,
      logger,
    );
    await processor.process(browser, item);
    await processor.process(browser, item);

    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        watchId: 'w1',
        changes: {
          added: ['Beta completely different headline'],
          removed: ['Alpha baseline story'],
          totalAddedLines: 1,
          totalRemovedLines: 1,
          truncated: false,
        },
      }),
      'Detected page changes',
    );
  });
});

import { createHttpClient } from './api/httpClient';
import { createWatchApi } from './api/watchApi';
import type { AppConfig } from './config/env';
import { closeBrowserQuietly, launchBrowser } from './crawler/browser';
import { fetchRenderedContent } from './crawler/pageFetcher';
import { closeDatabase, openDatabase } from './db/connection';
import { runMigrations } from './db/migrations';
import { createSnapshotRepository } from './db/snapshotRepository';
import { runCrawl } from './services/crawlRunner';
import { createWatchProcessor } from './services/watchProcessor';
import type { RunSummary } from './types';
import type { Logger } from './utils/logger';

export async function runApplication(
  config: AppConfig,
  logger: Logger,
  signal: AbortSignal,
): Promise<RunSummary> {
  const db = openDatabase(config.db.path);
  try {
    runMigrations(db);
    const api = createWatchApi(createHttpClient(config.api, logger), logger);
    const processor = createWatchProcessor({
      api,
      repository: createSnapshotRepository(db),
      fetchPage: (browser, url) =>
        fetchRenderedContent(browser, url, {
          pageTimeoutMs: config.crawl.pageTimeoutMs,
          contentSelector: config.crawl.contentSelector,
          userAgent: config.crawl.userAgent,
        }),
      firstRunStatus: config.crawl.firstRunStatus,
      changeDetectionMode: config.crawl.changeDetectionMode,
      majorChangeThreshold: config.crawl.majorChangeThreshold,
      minChangedWords: config.crawl.minChangedWords,
      minAddedWords: config.crawl.minAddedWords,
      ignoreDatesAndTimes: config.crawl.ignoreDatesAndTimes,
      ignoreSelectors: config.crawl.ignoreSelectors,
      logger,
    });

    return await runCrawl({
      api,
      processor,
      launchBrowser: () => launchBrowser({ noSandbox: config.crawl.noSandbox }),
      closeBrowser: closeBrowserQuietly,
      concurrency: config.crawl.concurrency,
      signal,
      logger,
    });
  } finally {
    closeDatabase(db);
  }
}

import type { Browser } from 'playwright';
import type { WatchApi } from '../api/watchApi';
import { normalizeContent, toNormalizedPage, type PageNormalizeOptions } from '../content/pageContent';
import type { SnapshotRepository } from '../db/snapshotRepository';
import type {
  ChangeDecision,
  ChangeDetectionMode,
  ChangeStatus,
  ContentFormat,
  CrawlStatus,
  ProcessOutcome,
  StoredSnapshot,
  WatchItem,
} from '../types';
import type { Logger } from '../utils/logger';
import {
  evaluateChange,
  selectComparableSnapshot,
  type ChangeDetectionOptions,
} from './changeDetector';

export interface WatchProcessorDeps {
  api: WatchApi;
  repository: SnapshotRepository;
  fetchPage: (browser: Browser, url: string) => Promise<string>;
  firstRunStatus: ChangeStatus;
  changeDetectionMode?: ChangeDetectionMode;
  majorChangeThreshold?: number;
  minChangedWords?: number;
  minAddedWords?: number;
  ignoreDatesAndTimes?: boolean;
  ignoreSelectors?: readonly string[];
  logger: Logger;
}

export interface WatchProcessor {
  process(browser: Browser, item: WatchItem): Promise<ProcessOutcome>;
}

function resolveComparableContent(
  previous: StoredSnapshot | null,
  targetFormat: ContentFormat,
  normalizeOptions: PageNormalizeOptions,
): { text: string; hash: string } | null {
  if (previous === null) return null;
  if (previous.contentFormat === targetFormat) {
    return { text: previous.content, hash: previous.contentHash };
  }
  if (previous.contentFormat === 'html' && targetFormat === 'text') {
    const converted = normalizeContent(previous.content, normalizeOptions).content;
    return { text: converted, hash: previous.contentHash };
  }
  return null;
}

export function createWatchProcessor(deps: WatchProcessorDeps): WatchProcessor {
  const { api, repository, fetchPage, logger } = deps;

  const normalizeOptions: PageNormalizeOptions = {
    mode: deps.changeDetectionMode ?? 'smart',
    ignoreDatesAndTimes: deps.ignoreDatesAndTimes ?? true,
    ignoreSelectors: deps.ignoreSelectors ?? [],
  };

  const detectionOptions: ChangeDetectionOptions = {
    mode: normalizeOptions.mode,
    firstRunStatus: deps.firstRunStatus,
    majorChangeThreshold: deps.majorChangeThreshold ?? 0.15,
    minChangedWords: deps.minChangedWords ?? 10,
    minAddedWords: deps.minAddedWords ?? 15,
  };

  async function crawlAndStore(browser: Browser, item: WatchItem): Promise<ChangeDecision> {
    const html = await fetchPage(browser, item.URL);
    const page = toNormalizedPage(html, normalizeOptions);
    if (page.content === '') throw new Error('Page returned empty content');

    const previous = selectComparableSnapshot(repository.getSnapshot(item.id), item.URL);
    const comparable = resolveComparableContent(previous, page.format, normalizeOptions);
    const decision = evaluateChange(
      comparable?.text ?? null,
      comparable?.hash ?? null,
      page.content,
      page.hash,
      detectionOptions,
    );

    if (decision.shouldUpdateBaseline) {
      repository.upsertSnapshot({
        watchId: item.id,
        url: item.URL,
        contentHash: page.hash,
        content: page.content,
        contentFormat: page.format,
      });
    }
    return decision;
  }

  async function resolveStatus(
    browser: Browser,
    item: WatchItem,
  ): Promise<{ status: CrawlStatus; decision?: ChangeDecision }> {
    try {
      const decision = await crawlAndStore(browser, item);
      return { status: decision.status, decision };
    } catch (error) {
      logger.error({ err: error, watchId: item.id, url: item.URL }, 'Crawl failed');
      return { status: 'ERROR' };
    }
  }

  async function reportStatus(item: WatchItem, status: CrawlStatus): Promise<boolean> {
    try {
      await api.reportCrawlStatus(item.id, status);
      return true;
    } catch (error) {
      logger.error({ err: error, watchId: item.id, status }, 'Failed to report crawl status');
      return false;
    }
  }

  function logDetectedChanges(item: WatchItem, decision: ChangeDecision): void {
    if (!decision.changes) return;
    if (decision.status === 'CHANGE_DETECTED') {
      logger.info(
        {
          watchId: item.id,
          label: item.label,
          url: item.URL,
          reason: decision.reason,
          diff: decision.metrics,
          changes: decision.changes,
        },
        'Detected page changes',
      );
    } else if (decision.reason === 'minor_change_ignored') {
      logger.debug(
        {
          watchId: item.id,
          label: item.label,
          url: item.URL,
          diff: decision.metrics,
          changes: decision.changes,
        },
        'Ignored minor page changes',
      );
    }
  }

  async function process(browser: Browser, item: WatchItem): Promise<ProcessOutcome> {
    const { status, decision } = await resolveStatus(browser, item);
    if (decision) logDetectedChanges(item, decision);
    const reported = await reportStatus(item, status);
    logger.info(
      {
        watchId: item.id,
        label: item.label,
        url: item.URL,
        status,
        reported,
        ...(decision ? { reason: decision.reason, diff: decision.metrics } : {}),
      },
      'Watch item processed',
    );
    return { id: item.id, label: item.label, status, reported };
  }

  return { process };
}

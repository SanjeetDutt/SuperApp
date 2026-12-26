import type { CrawlStatus, WatchItem } from '../types';
import type { Logger } from '../utils/logger';
import type { HttpClient } from './httpClient';
import { parseWatchList } from './schemas';

export interface WatchApi {
  getWatchList(): Promise<WatchItem[]>;
  reportCrawlStatus(id: string, status: CrawlStatus): Promise<void>;
}

const WATCH_LIST_PATH = '/api/v1/web-watch';

export function buildCrawlPath(id: string): string {
  return `${WATCH_LIST_PATH}/${encodeURIComponent(id)}/crawl`;
}

export function createWatchApi(client: HttpClient, logger: Logger): WatchApi {
  async function getWatchList(): Promise<WatchItem[]> {
    const payload = await client.get(WATCH_LIST_PATH);
    const { items, invalidCount } = parseWatchList(payload);
    if (invalidCount > 0) {
      logger.warn({ invalidCount }, 'Ignored watch entries that failed validation');
    }
    return items;
  }

  async function reportCrawlStatus(id: string, status: CrawlStatus): Promise<void> {
    await client.post(buildCrawlPath(id), { status });
  }

  return { getWatchList, reportCrawlStatus };
}

import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config/env';

describe('loadConfig', () => {
  it('applies defaults', () => {
    const config = loadConfig({ API_BASE_URL: 'http://api.test:3000/' });
    expect(config.api.baseUrl).toBe('http://api.test:3000');
    expect(config.api.apiKey).toBeUndefined();
    expect(config.crawl.concurrency).toBe(3);
    expect(config.crawl.firstRunStatus).toBe('NO_CHANGES');
    expect(config.crawl.failOnItemError).toBe(false);
    expect(config.crawl.changeDetectionMode).toBe('smart');
    expect(config.crawl.majorChangeThreshold).toBe(0.15);
    expect(config.crawl.minChangedWords).toBe(10);
    expect(config.crawl.minAddedWords).toBe(15);
    expect(config.crawl.ignoreDatesAndTimes).toBe(true);
    expect(config.crawl.ignoreSelectors).toEqual([]);
    expect(config.lock.path).toBe(path.join(path.dirname(config.db.path), 'crawler.lock'));
  });

  it('treats empty strings as unset', () => {
    const config = loadConfig({
      API_BASE_URL: 'http://a.test',
      API_KEY: '',
      CONTENT_SELECTOR: '  ',
      CRAWL_CONCURRENCY: '',
      IGNORE_SELECTORS: ' , ',
    });
    expect(config.api.apiKey).toBeUndefined();
    expect(config.crawl.contentSelector).toBeUndefined();
    expect(config.crawl.concurrency).toBe(3);
    expect(config.crawl.ignoreSelectors).toEqual([]);
  });

  it('parses overrides', () => {
    const config = loadConfig({
      API_BASE_URL: 'http://a.test',
      CRAWL_CONCURRENCY: '5',
      FAIL_ON_ITEM_ERROR: 'TRUE',
      FIRST_RUN_STATUS: 'CHANGE_DETECTED',
      CHANGE_DETECTION_MODE: 'STRICT',
      MAJOR_CHANGE_THRESHOLD: '0.25',
      MIN_CHANGED_WORDS: '8',
      MIN_ADDED_WORDS: '20',
      IGNORE_DATES_AND_TIMES: 'false',
      IGNORE_SELECTORS: '.clock, footer , [data-live]',
      DB_PATH: '/data/x.db',
    });
    expect(config.crawl.concurrency).toBe(5);
    expect(config.crawl.failOnItemError).toBe(true);
    expect(config.crawl.firstRunStatus).toBe('CHANGE_DETECTED');
    expect(config.crawl.changeDetectionMode).toBe('strict');
    expect(config.crawl.majorChangeThreshold).toBe(0.25);
    expect(config.crawl.minChangedWords).toBe(8);
    expect(config.crawl.minAddedWords).toBe(20);
    expect(config.crawl.ignoreDatesAndTimes).toBe(false);
    expect(config.crawl.ignoreSelectors).toEqual(['.clock', 'footer', '[data-live]']);
    expect(config.lock.path).toBe(path.resolve('/data/crawler.lock'));
  });

  it('fails fast on invalid values', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({ API_BASE_URL: 'not a url' })).toThrow(/API_BASE_URL/);
    expect(() => loadConfig({ API_BASE_URL: 'http://a.test', CRAWL_CONCURRENCY: '0' })).toThrow(/CRAWL_CONCURRENCY/);
    expect(() => loadConfig({ API_BASE_URL: 'http://a.test', MAJOR_CHANGE_THRESHOLD: '0' })).toThrow(/MAJOR_CHANGE_THRESHOLD/);
    expect(() => loadConfig({ API_BASE_URL: 'http://a.test', MAJOR_CHANGE_THRESHOLD: '1.5' })).toThrow(/MAJOR_CHANGE_THRESHOLD/);
    expect(() => loadConfig({ API_BASE_URL: 'http://a.test', MIN_ADDED_WORDS: '0' })).toThrow(/MIN_ADDED_WORDS/);
  });
});

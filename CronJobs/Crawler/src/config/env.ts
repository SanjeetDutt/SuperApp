import path from 'node:path';
import { z } from 'zod';
import type { ChangeDetectionMode, ChangeStatus } from '../types';

export interface ApiConfig {
  baseUrl: string;
  apiKey: string | undefined;
  timeoutMs: number;
  maxRetries: number;
}

export interface CrawlConfig {
  concurrency: number;
  pageTimeoutMs: number;
  contentSelector: string | undefined;
  userAgent: string | undefined;
  firstRunStatus: ChangeStatus;
  failOnItemError: boolean;
  noSandbox: boolean;
  changeDetectionMode: ChangeDetectionMode;
  majorChangeThreshold: number;
  minChangedWords: number;
  minAddedWords: number;
  ignoreDatesAndTimes: boolean;
  ignoreSelectors: string[];
}

export interface AppConfig {
  appEnv: string;
  logLevel: string;
  api: ApiConfig;
  crawl: CrawlConfig;
  db: { path: string };
  lock: { path: string; staleMs: number };
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function emptyToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function lowerCasedOrUndefined(value: unknown): unknown {
  const normalized = emptyToUndefined(value);
  return typeof normalized === 'string' ? normalized.toLowerCase() : normalized;
}

const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const stringWithDefault = (fallback: string) =>
  z.preprocess(emptyToUndefined, z.string().default(fallback));

const intWithDefault = (fallback: number, min: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().min(min).default(fallback));

const ratioWithDefault = (fallback: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().gt(0).max(1).default(fallback));

const flagWithDefault = (fallback: boolean) =>
  z.preprocess(
    lowerCasedOrUndefined,
    z
      .enum(['true', 'false'])
      .default(fallback ? 'true' : 'false')
      .transform((value) => value === 'true'),
  );

const csvList = z.preprocess(emptyToUndefined, z.string().optional()).transform((value) =>
  value
    ? value
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0)
    : [],
);

const envSchema = z.object({
  APP_ENV: stringWithDefault('development'),
  LOG_LEVEL: z.preprocess(
    emptyToUndefined,
    z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  ),
  API_BASE_URL: z.string().url(),
  API_KEY: optionalString,
  API_TIMEOUT_MS: intWithDefault(15000, 1),
  API_MAX_RETRIES: intWithDefault(3, 0),
  CRAWL_CONCURRENCY: intWithDefault(3, 1),
  PAGE_TIMEOUT_MS: intWithDefault(45000, 1),
  CONTENT_SELECTOR: optionalString,
  USER_AGENT: optionalString,
  BROWSER_NO_SANDBOX: flagWithDefault(false),
  FIRST_RUN_STATUS: z.preprocess(
    emptyToUndefined,
    z.enum(['NO_CHANGES', 'CHANGE_DETECTED']).default('NO_CHANGES'),
  ),
  CHANGE_DETECTION_MODE: z.preprocess(
    lowerCasedOrUndefined,
    z.enum(['smart', 'strict']).default('smart'),
  ),
  MAJOR_CHANGE_THRESHOLD: ratioWithDefault(0.15),
  MIN_CHANGED_WORDS: intWithDefault(10, 1),
  MIN_ADDED_WORDS: intWithDefault(15, 1),
  IGNORE_DATES_AND_TIMES: flagWithDefault(true),
  IGNORE_SELECTORS: csvList,
  FAIL_ON_ITEM_ERROR: flagWithDefault(false),
  DB_PATH: stringWithDefault('./data/crawler.db'),
  LOCK_PATH: optionalString,
  LOCK_STALE_MS: intWithDefault(7_200_000, 1),
});

type RawEnv = z.infer<typeof envSchema>;

function formatIssues(error: z.ZodError): string {
  const lines = error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
  return `Invalid environment configuration:\n${lines.join('\n')}`;
}

function parseEnv(env: NodeJS.ProcessEnv): RawEnv {
  const result = envSchema.safeParse(env);
  if (!result.success) throw new ConfigError(formatIssues(result.error));
  return result.data;
}

function resolveLockPath(lockPath: string | undefined, dbPath: string): string {
  return lockPath ?? path.join(path.dirname(dbPath), 'crawler.lock');
}

function buildConfig(env: RawEnv): AppConfig {
  const dbPath = path.resolve(env.DB_PATH);
  return {
    appEnv: env.APP_ENV,
    logLevel: env.LOG_LEVEL,
    api: {
      baseUrl: env.API_BASE_URL.replace(/\/+$/, ''),
      apiKey: env.API_KEY,
      timeoutMs: env.API_TIMEOUT_MS,
      maxRetries: env.API_MAX_RETRIES,
    },
    crawl: {
      concurrency: env.CRAWL_CONCURRENCY,
      pageTimeoutMs: env.PAGE_TIMEOUT_MS,
      contentSelector: env.CONTENT_SELECTOR,
      userAgent: env.USER_AGENT,
      firstRunStatus: env.FIRST_RUN_STATUS,
      failOnItemError: env.FAIL_ON_ITEM_ERROR,
      noSandbox: env.BROWSER_NO_SANDBOX,
      changeDetectionMode: env.CHANGE_DETECTION_MODE,
      majorChangeThreshold: env.MAJOR_CHANGE_THRESHOLD,
      minChangedWords: env.MIN_CHANGED_WORDS,
      minAddedWords: env.MIN_ADDED_WORDS,
      ignoreDatesAndTimes: env.IGNORE_DATES_AND_TIMES,
      ignoreSelectors: env.IGNORE_SELECTORS,
    },
    db: { path: dbPath },
    lock: {
      path: path.resolve(resolveLockPath(env.LOCK_PATH, dbPath)),
      staleMs: env.LOCK_STALE_MS,
    },
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return buildConfig(parseEnv(env));
}

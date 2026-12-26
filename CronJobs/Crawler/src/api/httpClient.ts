import type { ApiConfig } from '../config/env';
import type { Logger } from '../utils/logger';
import { withRetry } from '../utils/retry';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export interface HttpClient {
  get(path: string): Promise<unknown>;
  post(path: string, body: unknown): Promise<unknown>;
}

type HttpMethod = 'GET' | 'POST';

const RETRY_BASE_DELAY_MS = 500;

export function isRetryableError(error: unknown): boolean {
  if (error instanceof HttpError) {
    return error.status >= 500 || error.status === 408 || error.status === 429;
  }
  return true;
}

function buildHeaders(apiKey: string | undefined, hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (hasBody) headers['Content-Type'] = 'application/json';
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function sendOnce(
  config: ApiConfig,
  method: HttpMethod,
  path: string,
  body: unknown,
): Promise<unknown> {
  const url = `${config.baseUrl}${path}`;
  const hasBody = body !== undefined;
  const response = await fetch(url, {
    method,
    headers: buildHeaders(config.apiKey, hasBody),
    body: hasBody ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(config.timeoutMs),
  });
  if (!response.ok) {
    throw new HttpError(response.status, `${method} ${url} failed with status ${response.status}`);
  }
  return parseResponseBody(response);
}

export function createHttpClient(config: ApiConfig, logger: Logger): HttpClient {
  const request = (method: HttpMethod, path: string, body?: unknown): Promise<unknown> =>
    withRetry(() => sendOnce(config, method, path, body), {
      retries: config.maxRetries,
      baseDelayMs: RETRY_BASE_DELAY_MS,
      shouldRetry: isRetryableError,
      onRetry: (error, attempt, delayMs) =>
        logger.warn({ err: error, method, path, attempt, delayMs }, 'API request failed; retrying'),
    });

  return {
    get: (path: string) => request('GET', path),
    post: (path: string, body: unknown) => request('POST', path, body),
  };
}

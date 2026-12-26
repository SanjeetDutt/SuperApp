import { describe, expect, it, vi } from 'vitest';
import { HttpError, isRetryableError } from '../src/api/httpClient';
import { backoffDelay, withRetry } from '../src/utils/retry';

const noSleep = async (): Promise<void> => undefined;

describe('retry', () => {
  it('doubles the delay each attempt', () => {
    expect([0, 1, 2].map((a) => backoffDelay(100, a))).toEqual([100, 200, 400]);
  });

  it('retries until success', async () => {
    const op = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue('ok');
    const result = await withRetry(op, { retries: 3, baseDelayMs: 1, shouldRetry: () => true, sleep: noSleep });
    expect(result).toBe('ok');
    expect(op).toHaveBeenCalledTimes(2);
  });

  it('gives up after the configured retries', async () => {
    const op = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(
      withRetry(op, { retries: 2, baseDelayMs: 1, shouldRetry: () => true, sleep: noSleep }),
    ).rejects.toThrow('boom');
    expect(op).toHaveBeenCalledTimes(3);
  });

  it('does not retry when shouldRetry is false', async () => {
    const op = vi.fn().mockRejectedValue(new Error('no'));
    await expect(
      withRetry(op, { retries: 5, baseDelayMs: 1, shouldRetry: () => false, sleep: noSleep }),
    ).rejects.toThrow('no');
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('classifies HTTP errors', () => {
    expect(isRetryableError(new HttpError(500, 'x'))).toBe(true);
    expect(isRetryableError(new HttpError(429, 'x'))).toBe(true);
    expect(isRetryableError(new HttpError(404, 'x'))).toBe(false);
    expect(isRetryableError(new Error('network'))).toBe(true);
  });
});

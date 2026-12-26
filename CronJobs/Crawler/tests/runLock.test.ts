import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquireRunLock, isLockStale } from '../src/lock/runLock';

describe('runLock', () => {
  let dir: string;
  let lockPath: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lock-'));
    lockPath = path.join(dir, 'crawler.lock');
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('acquires and releases', () => {
    const lock = acquireRunLock(lockPath, 60_000);
    expect(lock).not.toBeNull();
    expect(fs.existsSync(lockPath)).toBe(true);
    lock?.release();
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it('refuses a second holder from another host', () => {
    fs.writeFileSync(lockPath, JSON.stringify({ pid: 1, hostname: 'other-host', startedAt: 'x' }));
    expect(acquireRunLock(lockPath, 60_000)).toBeNull();
  });

  it('takes over a lock older than the stale threshold', () => {
    fs.writeFileSync(lockPath, JSON.stringify({ pid: 1, hostname: 'other-host', startedAt: 'x' }));
    const future = Date.now() + 120_000;
    expect(acquireRunLock(lockPath, 60_000, future)).not.toBeNull();
  });

  it('classifies staleness', () => {
    const info = { pid: process.pid, hostname: 'h', startedAt: 'x' };
    expect(isLockStale(info, 10, 100, 'other')).toBe(false);
    expect(isLockStale(info, 101, 100, 'other')).toBe(true);
    expect(isLockStale(info, 10, 100, 'h')).toBe(true);
    expect(isLockStale(null, 10, 100, 'h')).toBe(false);
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface LockInfo {
  pid: number;
  hostname: string;
  startedAt: string;
}

export interface RunLock {
  release(): void;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export function isLockStale(
  info: LockInfo | null,
  ageMs: number,
  staleMs: number,
  currentHost: string,
): boolean {
  if (ageMs > staleMs) return true;
  if (info === null || info.hostname !== currentHost) return false;
  return info.pid === process.pid || !isProcessAlive(info.pid);
}

function readLockInfo(lockPath: string): LockInfo | null {
  try {
    return JSON.parse(fs.readFileSync(lockPath, 'utf8')) as LockInfo;
  } catch {
    return null;
  }
}

function getLockAgeMs(lockPath: string, nowMs: number): number {
  try {
    return nowMs - fs.statSync(lockPath).mtimeMs;
  } catch {
    return 0;
  }
}

function tryCreateLock(lockPath: string): boolean {
  try {
    const info: LockInfo = {
      pid: process.pid,
      hostname: os.hostname(),
      startedAt: new Date().toISOString(),
    };
    fs.writeFileSync(lockPath, JSON.stringify(info), { flag: 'wx' });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
}

function removeLockFile(lockPath: string): void {
  try {
    fs.unlinkSync(lockPath);
  } catch {
    // Already removed.
  }
}

export function acquireRunLock(
  lockPath: string,
  staleMs: number,
  nowMs: number = Date.now(),
): RunLock | null {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const release = (): void => removeLockFile(lockPath);

  if (tryCreateLock(lockPath)) return { release };

  const info = readLockInfo(lockPath);
  if (!isLockStale(info, getLockAgeMs(lockPath, nowMs), staleMs, os.hostname())) return null;

  removeLockFile(lockPath);
  return tryCreateLock(lockPath) ? { release } : null;
}

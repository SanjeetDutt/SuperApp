import type { RunSummary } from './types';

export const ExitCode = {
  OK: 0,
  FATAL: 1,
  LOCKED: 2,
  INTERRUPTED: 130,
} as const;

export function decideExitCode(summary: RunSummary, failOnItemError: boolean): number {
  if (failOnItemError && summary.errors > 0) return ExitCode.FATAL;
  return ExitCode.OK;
}

export type CrawlStatus = 'CHANGE_DETECTED' | 'NO_CHANGES' | 'ERROR';

export type ChangeStatus = Exclude<CrawlStatus, 'ERROR'>;

export type ChangeDetectionMode = 'smart' | 'strict';

export type ContentFormat = 'html' | 'text';

export type ChangeReason =
  | 'first_run'
  | 'identical_hash'
  | 'strict_hash_mismatch'
  | 'minor_change_ignored'
  | 'major_update'
  | 'new_addition';

export interface DiffMetrics {
  totalWords: number;
  changedWords: number;
  changeRatio: number;
  pureAdditionWords: number;
  pureAdditionChars: number;
}

export interface ChangeSummary {
  added: string[];
  removed: string[];
  totalAddedLines: number;
  totalRemovedLines: number;
  truncated: boolean;
}

export interface ChangeDecision {
  status: ChangeStatus;
  reason: ChangeReason;
  shouldUpdateBaseline: boolean;
  metrics: DiffMetrics;
  changes?: ChangeSummary;
}

export interface WatchItem {
  id: string;
  label: string;
  URL: string;
  isPaused: boolean;
}

export interface StoredSnapshot {
  watchId: string;
  url: string;
  contentHash: string;
  content: string;
  contentFormat: ContentFormat;
  firstSeenAt: string;
  updatedAt: string;
}

export interface SnapshotInput {
  watchId: string;
  url: string;
  contentHash: string;
  content: string;
  contentFormat: ContentFormat;
}

export interface NormalizedPage {
  content: string;
  hash: string;
  format: ContentFormat;
}

export interface ProcessOutcome {
  id: string;
  label: string;
  status: CrawlStatus;
  reported: boolean;
}

export interface RunSummary {
  total: number;
  paused: number;
  processed: number;
  changeDetected: number;
  noChanges: number;
  errors: number;
  reportFailures: number;
}

import type { ContentFormat, SnapshotInput, StoredSnapshot } from '../types';
import type { Db } from './connection';

interface SnapshotRow {
  watch_id: string;
  url: string;
  content_hash: string;
  content: string;
  content_format: string;
  first_seen_at: string;
  updated_at: string;
}

export interface SnapshotRepository {
  getSnapshot(watchId: string): StoredSnapshot | null;
  upsertSnapshot(input: SnapshotInput, now?: Date): void;
}

const SELECT_SQL = `
  SELECT watch_id, url, content_hash, content, content_format, first_seen_at, updated_at
  FROM page_snapshots WHERE watch_id = ?
`;

const UPSERT_SQL = `
  INSERT INTO page_snapshots (watch_id, url, content_hash, content, content_format, first_seen_at, updated_at)
  VALUES (@watchId, @url, @contentHash, @content, @contentFormat, @now, @now)
  ON CONFLICT(watch_id) DO UPDATE SET
    url            = excluded.url,
    content_hash   = excluded.content_hash,
    content        = excluded.content,
    content_format = excluded.content_format,
    updated_at     = excluded.updated_at
`;

function toContentFormat(value: string): ContentFormat {
  return value === 'text' ? 'text' : 'html';
}

function mapRow(row: SnapshotRow): StoredSnapshot {
  return {
    watchId: row.watch_id,
    url: row.url,
    contentHash: row.content_hash,
    content: row.content,
    contentFormat: toContentFormat(row.content_format),
    firstSeenAt: row.first_seen_at,
    updatedAt: row.updated_at,
  };
}

export function createSnapshotRepository(db: Db): SnapshotRepository {
  const selectStatement = db.prepare(SELECT_SQL);
  const upsertStatement = db.prepare(UPSERT_SQL);

  function getSnapshot(watchId: string): StoredSnapshot | null {
    const row = selectStatement.get(watchId) as unknown as SnapshotRow | undefined;
    return row ? mapRow(row) : null;
  }

  function upsertSnapshot(input: SnapshotInput, now: Date = new Date()): void {
    upsertStatement.run({
      watchId: input.watchId,
      url: input.url,
      contentHash: input.contentHash,
      content: input.content,
      contentFormat: input.contentFormat,
      now: now.toISOString(),
    });
  }

  return { getSnapshot, upsertSnapshot };
}

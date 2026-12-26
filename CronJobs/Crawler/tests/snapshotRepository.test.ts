import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/db/migrations';
import { createSnapshotRepository, type SnapshotRepository } from '../src/db/snapshotRepository';

describe('snapshotRepository', () => {
  let repository: SnapshotRepository;

  beforeEach(() => {
    const db = new DatabaseSync(':memory:');
    runMigrations(db);
    repository = createSnapshotRepository(db);
  });

  it('returns null when nothing is stored', () => {
    expect(repository.getSnapshot('missing')).toBeNull();
  });

  it('inserts on first write', () => {
    repository.upsertSnapshot(
      { watchId: 'w1', url: 'https://a.test/', contentHash: 'h1', content: 'c1', contentFormat: 'text' },
      new Date('2026-01-01T00:00:00Z'),
    );
    const stored = repository.getSnapshot('w1');
    expect(stored?.contentHash).toBe('h1');
    expect(stored?.contentFormat).toBe('text');
    expect(stored?.firstSeenAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('updates in place and keeps first_seen_at', () => {
    const input = {
      watchId: 'w1',
      url: 'https://a.test/',
      contentHash: 'h1',
      content: 'c1',
      contentFormat: 'text' as const,
    };
    repository.upsertSnapshot(input, new Date('2026-01-01T00:00:00Z'));
    repository.upsertSnapshot({ ...input, contentHash: 'h2', content: 'c2' }, new Date('2026-01-02T00:00:00Z'));
    const stored = repository.getSnapshot('w1');
    expect(stored?.contentHash).toBe('h2');
    expect(stored?.content).toBe('c2');
    expect(stored?.firstSeenAt).toBe('2026-01-01T00:00:00.000Z');
    expect(stored?.updatedAt).toBe('2026-01-02T00:00:00.000Z');
  });

  it('migrates legacy tables without content_format as html', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE page_snapshots (
        watch_id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        content TEXT NOT NULL,
        first_seen_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO page_snapshots (watch_id, url, content_hash, content, first_seen_at, updated_at)
      VALUES ('legacy1', 'https://a.test/', 'h0', '<p>old</p>', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);
    runMigrations(db);
    const repo = createSnapshotRepository(db);
    const stored = repo.getSnapshot('legacy1');
    expect(stored?.contentFormat).toBe('html');
    expect(stored?.content).toBe('<p>old</p>');
  });
});

import type { Db } from './connection';

interface TableColumnInfo {
  name: string;
}

const CREATE_SNAPSHOTS_TABLE = `
  CREATE TABLE IF NOT EXISTS page_snapshots (
    watch_id       TEXT PRIMARY KEY,
    url            TEXT NOT NULL,
    content_hash   TEXT NOT NULL,
    content        TEXT NOT NULL,
    content_format TEXT NOT NULL DEFAULT 'text',
    first_seen_at  TEXT NOT NULL,
    updated_at     TEXT NOT NULL
  )
`;

function hasColumn(db: Db, tableName: string, columnName: string): boolean {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all() as unknown as TableColumnInfo[];
  return columns.some((column) => column.name === columnName);
}

export function runMigrations(db: Db): void {
  db.exec(CREATE_SNAPSHOTS_TABLE);
  if (!hasColumn(db, 'page_snapshots', 'content_format')) {
    db.exec("ALTER TABLE page_snapshots ADD COLUMN content_format TEXT NOT NULL DEFAULT 'html'");
  }
}

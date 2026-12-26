import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Db = DatabaseSync;

function ensureParentDirectory(filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function applyPragmas(db: Db): void {
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = NORMAL');
}

export function openDatabase(filePath: string): Db {
  ensureParentDirectory(filePath);
  const db = new DatabaseSync(filePath);
  applyPragmas(db);
  return db;
}

export function closeDatabase(db: Db): void {
  db.close();
}

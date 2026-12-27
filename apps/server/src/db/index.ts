import fs from "node:fs";
import path from "node:path";
import Database, { type Database as SqliteDatabase } from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { schema } from "./schema.js";

export type LearnForgeDb = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
  db: LearnForgeDb;
  sqlite: SqliteDatabase;
}

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS unit_progress (
  module_id   TEXT NOT NULL,
  unit_id     TEXT NOT NULL,
  unit_type   TEXT NOT NULL,
  status      TEXT NOT NULL,
  score       REAL,
  commit_sha  TEXT,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (module_id, unit_id)
);

CREATE TABLE IF NOT EXISTS learning_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id   TEXT NOT NULL,
  unit_id     TEXT NOT NULL,
  event_type  TEXT NOT NULL,
  meta_json   TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mistake_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id   TEXT NOT NULL,
  domain      TEXT NOT NULL,
  topic_tag   TEXT NOT NULL,
  symptom     TEXT NOT NULL,
  root_cause  TEXT NOT NULL,
  takeaway    TEXT NOT NULL,
  review_cnt  INTEGER NOT NULL DEFAULT 0,
  last_review INTEGER,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS test_attempts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id    TEXT NOT NULL,
  test_type    TEXT NOT NULL,
  score        REAL NOT NULL,
  answers_json TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id          TEXT PRIMARY KEY,
  module_id   TEXT NOT NULL,
  unit_id     TEXT NOT NULL,
  mode        TEXT NOT NULL,
  hint_level  INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id    TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role          TEXT NOT NULL,
  content       TEXT NOT NULL,
  snapshot_meta TEXT,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS owner_auth (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  username        TEXT NOT NULL,
  password_hash   TEXT NOT NULL,
  session_version INTEGER NOT NULL DEFAULT 1,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_questions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id     TEXT NOT NULL,
  test_type     TEXT NOT NULL CHECK (test_type IN ('pretest', 'posttest')),
  question_id   TEXT NOT NULL,
  question_json TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  UNIQUE (module_id, test_type, question_id)
);

CREATE TABLE IF NOT EXISTS custom_question_sets (
  module_id            TEXT NOT NULL,
  test_type            TEXT NOT NULL CHECK (test_type IN ('pretest', 'posttest')),
  ordered_ids_json     TEXT NOT NULL DEFAULT '[]',
  hidden_base_ids_json TEXT NOT NULL DEFAULT '[]',
  updated_at           INTEGER NOT NULL,
  PRIMARY KEY (module_id, test_type)
);

CREATE TABLE IF NOT EXISTS custom_modules (
  module_id            TEXT PRIMARY KEY,
  source               TEXT NOT NULL CHECK (source IN ('git_override', 'custom')),
  config_json          TEXT NOT NULL,
  lessons_json         TEXT NOT NULL,
  lessons_id_json      TEXT NOT NULL DEFAULT '{}',
  capstone_readme      TEXT,
  capstone_readme_id   TEXT,
  capstone_rubric_json TEXT,
  starter_files_json   TEXT NOT NULL DEFAULT '{}',
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_path_placements (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id       TEXT NOT NULL,
  path_id         TEXT NOT NULL,
  milestone_id    TEXT NOT NULL,
  milestone_title TEXT,
  position        INTEGER NOT NULL DEFAULT 0,
  updated_at      INTEGER NOT NULL,
  UNIQUE (module_id, path_id, milestone_id)
);

CREATE TABLE IF NOT EXISTS hidden_git_modules (
  module_id TEXT PRIMARY KEY,
  hidden_at INTEGER NOT NULL
);
`;

export function initializeSchema(sqlite: SqliteDatabase): void {
  sqlite.exec(INIT_SQL);

  // Backfill bilingual overlay columns safely for existing SQLite databases.
  const columns = sqlite
    .prepare("PRAGMA table_info(custom_modules)")
    .all() as Array<{ name: string }>;
  const colNames = new Set(columns.map((c) => c.name));
  if (!colNames.has("lessons_id_json")) {
    sqlite.exec(
      "ALTER TABLE custom_modules ADD COLUMN lessons_id_json TEXT NOT NULL DEFAULT '{}';",
    );
  }
  if (!colNames.has("capstone_readme_id")) {
    sqlite.exec(
      "ALTER TABLE custom_modules ADD COLUMN capstone_readme_id TEXT;",
    );
  }
}

export function createDatabase(
  dbPath: string = process.env.DB_PATH ?? "./data/db/learnforge.db",
): DatabaseHandle {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  initializeSchema(sqlite);

  const db = drizzle(sqlite, { schema });
  return { db, sqlite };
}

export * from "./schema.js";

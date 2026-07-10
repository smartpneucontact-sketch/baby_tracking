'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// On Railway, attach a Volume (e.g. mounted at /data) and set
// DATABASE_PATH=/data/baby.db so the data survives redeploys.
// Locally it defaults to ./data/baby.db.
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, 'data', 'baby.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const CREATED_AT_DEFAULT = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

// Fresh installs get the full schema straight away. Existing databases keep
// their old schema here (CREATE ... IF NOT EXISTS is a no-op) and are upgraded
// by migrate() below without touching the stored rows.
db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    type         TEXT NOT NULL CHECK (type IN ('drink', 'poop', 'breast', 'vitd')),
    amount_ml    INTEGER,
    duration_min INTEGER,
    occurred_at  TEXT NOT NULL,
    note         TEXT,
    created_at   TEXT NOT NULL DEFAULT (${CREATED_AT_DEFAULT})
  );
`);

/**
 * Upgrade an older database (created before breastfeeding + vitamin D) in place.
 *
 * SQLite cannot alter a CHECK constraint or add a column to an existing CHECK,
 * so we rebuild the table. This is done inside a single transaction with a
 * row-count assertion: every existing feed/poop row is copied first, and the
 * old table is only dropped once the copy is verified. If anything fails the
 * whole transaction rolls back, so stored data is never lost.
 */
function migrate() {
  const cols = db.prepare("PRAGMA table_info('events')").all();
  const names = cols.map((c) => c.name);
  const hasDuration = names.includes('duration_min');

  const tableSql =
    db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='events'").get()?.sql || '';
  const checkAllowsNewTypes = /breast/i.test(tableSql);

  // Already up to date (fresh install or previously migrated).
  if (hasDuration && checkAllowsNewTypes) return;

  const copyCols = ['id', 'type', 'amount_ml', 'occurred_at', 'note', 'created_at'].filter((c) =>
    names.includes(c));

  const run = db.transaction(() => {
    const before = db.prepare('SELECT COUNT(*) AS n FROM events').get().n;

    db.exec(`
      CREATE TABLE events_migrate (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        type         TEXT NOT NULL CHECK (type IN ('drink', 'poop', 'breast', 'vitd')),
        amount_ml    INTEGER,
        duration_min INTEGER,
        occurred_at  TEXT NOT NULL,
        note         TEXT,
        created_at   TEXT NOT NULL DEFAULT (${CREATED_AT_DEFAULT})
      );
    `);
    db.exec(`INSERT INTO events_migrate (${copyCols.join(', ')})
             SELECT ${copyCols.join(', ')} FROM events;`);

    const after = db.prepare('SELECT COUNT(*) AS n FROM events_migrate').get().n;
    if (after !== before) {
      throw new Error(`Migration aborted: row count ${before} -> ${after}`);
    }

    db.exec('DROP TABLE events;');
    db.exec('ALTER TABLE events_migrate RENAME TO events;');
  });

  run();
  console.log('DB upgraded: breastfeeding + vitamin D supported (existing rows preserved).');
}

migrate();

db.exec('CREATE INDEX IF NOT EXISTS idx_events_occurred_at ON events (occurred_at);');

module.exports = db;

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

db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    type        TEXT NOT NULL CHECK (type IN ('drink', 'poop')),
    amount_ml   INTEGER,
    occurred_at TEXT NOT NULL,
    note        TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_events_occurred_at ON events (occurred_at);
`);

module.exports = db;

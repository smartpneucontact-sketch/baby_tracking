'use strict';

const path = require('path');
const express = require('express');
const db = require('./db');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---- Prepared statements --------------------------------------------------
const stmts = {
  insert: db.prepare(`
    INSERT INTO events (type, amount_ml, duration_min, occurred_at, note)
    VALUES (@type, @amount_ml, @duration_min, @occurred_at, @note)
    RETURNING *
  `),
  update: db.prepare(`
    UPDATE events
    SET type = @type, amount_ml = @amount_ml, duration_min = @duration_min,
        occurred_at = @occurred_at, note = @note
    WHERE id = @id
    RETURNING *
  `),
  getById: db.prepare('SELECT * FROM events WHERE id = ?'),
  listSince: db.prepare('SELECT * FROM events WHERE occurred_at >= ? ORDER BY occurred_at DESC'),
  listAll: db.prepare('SELECT * FROM events ORDER BY occurred_at DESC LIMIT 1000'),
  remove: db.prepare('DELETE FROM events WHERE id = ?'),
};

// ---- Validation & normalization -------------------------------------------
const TYPES = ['drink', 'poop', 'breast', 'vitd'];

function normalize(input) {
  const type = input.type;
  if (!TYPES.includes(type)) {
    return { error: 'type must be one of: drink, breast, poop, vitd' };
  }

  const when = new Date(input.occurred_at);
  if (!input.occurred_at || Number.isNaN(when.getTime())) {
    return { error: 'occurred_at must be a valid date/time' };
  }

  let amount_ml = null;
  let duration_min = null;

  if (type === 'drink') {
    const n = Number(input.amount_ml);
    if (!Number.isFinite(n) || n < 0) {
      return { error: 'amount_ml must be a number of 0 or more' };
    }
    amount_ml = Math.round(n);
  } else if (type === 'breast') {
    const n = Number(input.duration_min);
    if (!Number.isFinite(n) || n < 0) {
      return { error: 'duration_min must be a number of 0 or more' };
    }
    duration_min = Math.round(n);
  }

  let note = null;
  if (input.note != null && String(input.note).trim() !== '') {
    note = String(input.note).trim().slice(0, 500);
  }

  return {
    value: {
      type,
      amount_ml,
      duration_min,
      occurred_at: when.toISOString(),
      note,
    },
  };
}

// ---- Routes ---------------------------------------------------------------
app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/events', (req, res) => {
  const rows = req.query.since
    ? stmts.listSince.all(String(req.query.since))
    : stmts.listAll.all();
  res.json(rows);
});

app.post('/api/events', (req, res) => {
  const { error, value } = normalize(req.body || {});
  if (error) return res.status(400).json({ error });
  const row = stmts.insert.get(value);
  res.status(201).json(row);
});

app.put('/api/events/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = stmts.getById.get(id);
  if (!existing) return res.status(404).json({ error: 'event not found' });

  const merged = {
    type: req.body.type ?? existing.type,
    amount_ml: req.body.amount_ml ?? existing.amount_ml,
    duration_min: req.body.duration_min ?? existing.duration_min,
    occurred_at: req.body.occurred_at ?? existing.occurred_at,
    note: req.body.note ?? existing.note,
  };
  const { error, value } = normalize(merged);
  if (error) return res.status(400).json({ error });

  const row = stmts.update.get({ id, ...value });
  res.json(row);
});

app.delete('/api/events/:id', (req, res) => {
  const info = stmts.remove.run(Number(req.params.id));
  if (info.changes === 0) return res.status(404).json({ error: 'event not found' });
  res.status(204).end();
});

// SPA fallback: any non-API GET returns the app shell.
app.get(/^\/(?!api\/).*/, (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`🍼 Baby tracker listening on http://localhost:${port}`);
});

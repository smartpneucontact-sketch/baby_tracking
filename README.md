# 🍼 Baby Tracker

A simple, mobile-first web app to track your baby's **feeds (in mL)** and
**poops**, with a clean analytics dashboard. Built to deploy on
[Railway](https://railway.app) straight from GitHub.

![Two big buttons — Drink and Poop — a Today summary, daily totals, and 7/14/30-day charts.](https://img.shields.io/badge/mobile-first-2a78d6)

## Features

- **🍼 Drink** and **💩 Poop** buttons, always in reach at the bottom of the screen.
- Every entry defaults to the **current date & time**, which you can edit (there's
  a "Now" shortcut too).
- Amount presets (30–240 mL) so logging a feed is one or two taps.
- **Analytics**: milk today, feeds/poops today, time since last feed, time since
  last poop, average per feed, plus **milk-per-day** and **feeds & poops-per-day**
  charts (7 / 14 / 30-day range toggle).
- **Daily totals** on every day in the History list (e.g. `905 mL · 7🍼 · 3💩`).
- Tap any history entry to **edit or delete** it.
- Works great installed to your phone's home screen; light & dark mode.

## Tech

- **Node.js + Express** — one small service, no build step.
- **SQLite** via `better-sqlite3`, stored on a **persistent Railway volume** so
  your data survives every redeploy.
- Vanilla HTML/CSS/JS frontend with hand-drawn SVG charts (no external CDNs).

---

## Deploy to Railway (via GitHub)

### 1. Push this folder to GitHub

```bash
cd tracking
git init
git add -A
git commit -m "Baby tracker"
git branch -M main
# create an empty repo on github.com first, then:
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

### 2. Create the Railway project

1. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo**.
2. Pick your repo. Railway auto-detects Node and builds it (uses `npm start`).

### 3. ⭐ Add a Volume so your data is never lost

This is the important step — without it, a redeploy would reset the database.

1. Open your service → **Variables** tab → add:
   ```
   DATABASE_PATH = /data/baby.db
   ```
2. Open the service → **Settings** (or the **+** in the canvas) → **Add Volume**.
   - **Mount path:** `/data`
3. Redeploy. From now on all feeds/poops live on that volume and persist across
   every deploy, restart, and code change.

### 4. Open it

Service → **Settings** → **Networking** → **Generate Domain**. Open that URL on
your phone and tap **Share → Add to Home Screen** for an app-like experience.

> **Data safety tip:** the whole database is the single file `baby.db` on the
> volume. To back it up, you can download it from the Railway volume, or copy it
> via the Railway shell.

---

## Run locally

```bash
npm install
npm start          # http://localhost:3000
```

The database is created at `./data/baby.db` by default (override with
`DATABASE_PATH`). `npm run dev` restarts on file changes.

## API

| Method | Path | Body |
|--------|------|------|
| `GET`  | `/api/events?since=<ISO>` | — (lists events, newest first) |
| `POST` | `/api/events` | `{ type: "drink"\|"poop", amount_ml?, occurred_at, note? }` |
| `PUT`  | `/api/events/:id` | any of the above fields to change |
| `DELETE` | `/api/events/:id` | — |
| `GET`  | `/api/health` | — (used by Railway health checks) |

`occurred_at` is an ISO 8601 timestamp; `amount_ml` is required for `drink` and
ignored for `poop`.

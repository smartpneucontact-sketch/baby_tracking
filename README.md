# 🍼 Baby Tracker

A simple, mobile-first web app to track your baby's **feeds (in mL)** and
**poops**, with a clean analytics dashboard. Built to deploy on
[Railway](https://railway.app) straight from GitHub.

![Two big buttons — Drink and Poop — a Today summary, daily totals, and 7/14/30-day charts.](https://img.shields.io/badge/mobile-first-2a78d6)

## Features

Four one-tap buttons, always in reach at the bottom of the screen:

- **🍼 Drink** — bottle feed, logged in **mL** (presets 30–240).
- **🤱 Breast** — breastfeeding, logged as a **duration in minutes** (presets 5–45).
- **💩 Poop** — diaper change.
- **💊 Vit D** — vitamin D dose: confirm the time and tap **Done**.

Plus:

- Every entry defaults to the **current date & time**, which you can edit (there's
  a "Now" shortcut too).
- **Analytics**: bottle milk today, breastfeeding minutes today, time since last
  feed (bottle *or* breast), time since last poop, whether vitamin D was given
  today, average per bottle, plus **bottle-milk-per-day**, **breastfeeding-per-day**
  and **feeds & poops-per-day** charts (7 / 14 / 30-day range toggle).
- **Daily totals** on every day in the History list (e.g. `905 mL · 60 min · 3💩 · 💊`).
- Tap any history entry to **edit or delete** it.
- Works great installed to your phone's home screen; light & dark mode.

> **Upgrading an existing deployment?** The database schema upgrades itself
> automatically on first start after this change — every existing feed and poop
> is copied into the new table inside a single transaction (with a row-count
> check) before the old one is dropped, so **no stored data is lost**. The
> upgrade runs once and is skipped on every later start.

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
| `POST` | `/api/events` | `{ type, amount_ml?, duration_min?, occurred_at, note? }` |
| `PUT`  | `/api/events/:id` | any of the above fields to change |
| `DELETE` | `/api/events/:id` | — |
| `GET`  | `/api/health` | — (used by Railway health checks) |

`type` is one of `drink`, `breast`, `poop`, `vitd`. `occurred_at` is an ISO 8601
timestamp. `amount_ml` is required for `drink`; `duration_min` is required for
`breast`; both are ignored for `poop` and `vitd`.

'use strict';

/* ------------------------------------------------------------------ state */
const RANGES = [7, 14, 30];
const PRESETS = [30, 60, 90, 120, 150, 180, 210, 240];
const FETCH_DAYS = 60;

const state = {
  events: [],
  rangeIdx: 0,
  selectedPreset: null,
};

const $ = (id) => document.getElementById(id);

/* ---------------------------------------------------------------- helpers */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pad(n) { return String(n).padStart(2, '0'); }

function toLocalInput(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function fmtTime(date) {
  return new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function fmtSince(ms) {
  if (ms < 0) ms = 0;
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rm = mins % 60;
  if (h < 24) return rm ? `${h}h ${rm}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}
function fmtMl(n) { return Number(n).toLocaleString(); }

function dayLabelFull(key) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const todayKey = dayKey(new Date());
  const yestKey = dayKey(new Date(Date.now() - 86400000));
  if (key === todayKey) return 'Today';
  if (key === yestKey) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2200);
}

/* -------------------------------------------------------------------- api */
async function api(path, opts) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) {
    let msg = 'Something went wrong';
    try { msg = (await res.json()).error || msg; } catch (_) {}
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

async function loadEvents() {
  const since = new Date(Date.now() - FETCH_DAYS * 86400000).toISOString();
  state.events = await api(`/api/events?since=${encodeURIComponent(since)}`);
  renderAll();
}

/* ---------------------------------------------------------- day bucketing */
function buildDays(n) {
  const days = [];
  const base = startOfToday();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    days.push({ key: dayKey(d), date: d, milk: 0, feeds: 0, poops: 0, isToday: i === 0 });
  }
  const index = new Map(days.map((d) => [d.key, d]));
  for (const ev of state.events) {
    const bucket = index.get(dayKey(ev.occurred_at));
    if (!bucket) continue;
    if (ev.type === 'drink') { bucket.feeds++; bucket.milk += ev.amount_ml || 0; }
    else { bucket.poops++; }
  }
  return days;
}

/* ------------------------------------------------------------- summary UI */
function renderSummary() {
  const todayKey = dayKey(new Date());
  let ml = 0, feeds = 0, poops = 0;
  let lastFeed = null, lastPoop = null;

  for (const ev of state.events) {
    if (ev.type === 'drink' && !lastFeed) lastFeed = ev;
    if (ev.type === 'poop' && !lastPoop) lastPoop = ev;
    if (dayKey(ev.occurred_at) === todayKey) {
      if (ev.type === 'drink') { feeds++; ml += ev.amount_ml || 0; }
      else { poops++; }
    }
  }

  $('today-ml').textContent = fmtMl(ml);
  $('today-feeds').textContent = feeds;
  $('today-poops').textContent = poops;
  $('avg-feed').textContent = feeds ? `${Math.round(ml / feeds)} mL` : '—';
  const now = Date.now();
  $('since-feed').textContent = lastFeed ? fmtSince(now - new Date(lastFeed.occurred_at)) : '—';
  $('since-poop').textContent = lastPoop ? fmtSince(now - new Date(lastPoop.occurred_at)) : '—';
}

/* --------------------------------------------------------------- charting */
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * p;
}
function barPath(x, y, w, h, r) {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} `
       + `L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}
function xLabel(day, count) {
  if (count <= 7) return day.date.toLocaleDateString([], { weekday: 'short' });
  if (count <= 14) return day.date.toLocaleDateString([], { weekday: 'narrow' });
  return `${day.date.getMonth() + 1}/${day.date.getDate()}`;
}
function showEvery(count) { return count <= 14 ? 1 : 5; }

// Single-series column chart (milk per day).
function milkChart(container, days) {
  const W = Math.max(240, container.clientWidth || 320);
  const H = 190, padL = 34, padR = 8, padT = 16, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const n = days.length;
  const hasData = days.some((d) => d.milk > 0);
  if (!hasData) { container.innerHTML = '<div class="chart-empty">No milk logged yet in this range.</div>'; return; }

  const max = niceMax(Math.max(...days.map((d) => d.milk)));
  const y = (v) => padT + plotH - (v / max) * plotH;
  const bandW = plotW / n;
  const barW = Math.min(24, bandW * 0.6);
  const every = showEvery(n);
  const labelBars = n <= 10;

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Milk per day chart">`;
  for (const t of [0, max / 2, max]) {
    svg += `<line class="${t === 0 ? 'axis-line' : 'grid-line'}" x1="${padL}" y1="${y(t)}" x2="${W - padR}" y2="${y(t)}"/>`;
    svg += `<text class="tick-text" x="${padL - 6}" y="${y(t) + 3.5}" text-anchor="end">${fmtMl(Math.round(t))}</text>`;
  }
  days.forEach((d, i) => {
    const bx = padL + i * bandW + (bandW - barW) / 2;
    if (d.milk > 0) {
      const by = y(d.milk);
      svg += `<path class="bar-drink" d="${barPath(bx, by, barW, padT + plotH - by, 4)}"/>`;
      if (labelBars) svg += `<text class="bar-label" x="${bx + barW / 2}" y="${by - 5}" text-anchor="middle">${fmtMl(d.milk)}</text>`;
    } else {
      svg += `<rect class="bar-empty" x="${bx}" y="${padT + plotH - 2}" width="${barW}" height="2" rx="1"/>`;
    }
    if (i % every === 0 || d.isToday) {
      svg += `<text class="x-label${d.isToday ? ' today' : ''}" x="${bx + barW / 2}" y="${H - 8}" text-anchor="middle">${esc(xLabel(d, n))}</text>`;
    }
  });
  svg += '</svg>';
  container.innerHTML = svg;
}

// Grouped column chart (feeds vs poops per day).
function countChart(container, days) {
  const W = Math.max(240, container.clientWidth || 320);
  const H = 180, padL = 26, padR = 8, padT = 14, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const n = days.length;
  const rawMax = Math.max(1, ...days.map((d) => Math.max(d.feeds, d.poops)));
  const hasData = days.some((d) => d.feeds > 0 || d.poops > 0);
  if (!hasData) { container.innerHTML = '<div class="chart-empty">No feeds or poops yet in this range.</div>'; return; }

  const step = Math.max(1, Math.ceil(rawMax / 4));
  const max = step * Math.ceil(rawMax / step);
  const y = (v) => padT + plotH - (v / max) * plotH;
  const bandW = plotW / n;
  const gap = 2;
  const pairW = Math.min(bandW * 0.62, 46);
  const barW = Math.min(20, (pairW - gap) / 2);
  const every = showEvery(n);

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Feeds and poops per day chart">`;
  for (let t = 0; t <= max; t += step) {
    svg += `<line class="${t === 0 ? 'axis-line' : 'grid-line'}" x1="${padL}" y1="${y(t)}" x2="${W - padR}" y2="${y(t)}"/>`;
    svg += `<text class="tick-text" x="${padL - 6}" y="${y(t) + 3.5}" text-anchor="end">${t}</text>`;
  }
  days.forEach((d, i) => {
    const cx = padL + i * bandW + bandW / 2;
    const x0 = cx - (barW + gap / 2);
    const x1 = cx + gap / 2;
    if (d.feeds > 0) svg += `<path class="bar-drink" d="${barPath(x0, y(d.feeds), barW, padT + plotH - y(d.feeds), 3)}"/>`;
    if (d.poops > 0) svg += `<path class="bar-poop" d="${barPath(x1, y(d.poops), barW, padT + plotH - y(d.poops), 3)}"/>`;
    if (i % every === 0 || d.isToday) {
      svg += `<text class="x-label${d.isToday ? ' today' : ''}" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(xLabel(d, n))}</text>`;
    }
  });
  svg += '</svg>';
  container.innerHTML = svg;
}

/* --------------------------------------------------------------- history */
function aggregateByDay() {
  const map = new Map();
  for (const ev of state.events) {
    const key = dayKey(ev.occurred_at);
    let a = map.get(key);
    if (!a) { a = { milk: 0, feeds: 0, poops: 0 }; map.set(key, a); }
    if (ev.type === 'drink') { a.feeds++; a.milk += ev.amount_ml || 0; }
    else { a.poops++; }
  }
  return map;
}

function renderHistory() {
  const list = $('history');
  const empty = $('history-empty');
  list.innerHTML = '';
  if (state.events.length === 0) { empty.hidden = false; return; }
  empty.hidden = true;

  const totals = aggregateByDay();
  let currentDay = null;
  for (const ev of state.events) {
    const key = dayKey(ev.occurred_at);
    if (key !== currentDay) {
      currentDay = key;
      const a = totals.get(key) || { milk: 0, feeds: 0, poops: 0 };
      const div = document.createElement('li');
      div.className = 'day-divider';
      div.innerHTML =
        `<span class="dd-name">${esc(dayLabelFull(key))}</span>` +
        `<span class="dd-total"><span class="dd-ml">${fmtMl(a.milk)} mL</span> · ${a.feeds}🍼 · ${a.poops}💩</span>`;
      list.appendChild(div);
    }
    const li = document.createElement('li');
    li.className = 'history-item';
    li.dataset.id = ev.id;
    const isDrink = ev.type === 'drink';
    const title = isDrink ? `${fmtMl(ev.amount_ml || 0)} mL` : 'Poop';
    li.innerHTML =
      `<div class="hi-icon ${isDrink ? 'drink' : 'poop'}">${isDrink ? '🍼' : '💩'}</div>` +
      `<div class="hi-body">` +
        `<div class="hi-title">${title}</div>` +
        `<div class="hi-sub">${isDrink ? 'Feed' : 'Diaper'}</div>` +
        (ev.note ? `<div class="hi-note">${esc(ev.note)}</div>` : '') +
      `</div>` +
      `<div class="hi-when">${fmtTime(ev.occurred_at)}</div>`;
    li.addEventListener('click', () => openSheet(ev.type, ev));
    list.appendChild(li);
  }
}

/* -------------------------------------------------------------- render all */
function renderAll() {
  const days = buildDays(RANGES[state.rangeIdx]);
  renderSummary();
  milkChart($('milk-chart'), days);
  countChart($('count-chart'), days);
  $('milk-chart-sub').textContent = `Total mL, last ${RANGES[state.rangeIdx]} days`;
  renderHistory();
}

/* -------------------------------------------------------------- the sheet */
function buildPresets() {
  const wrap = $('presets');
  wrap.innerHTML = '';
  PRESETS.forEach((v) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.textContent = v;
    b.addEventListener('click', () => {
      $('field-amount').value = v;
      state.selectedPreset = v;
      syncPresetHighlight();
    });
    wrap.appendChild(b);
  });
}
function syncPresetHighlight() {
  const val = Number($('field-amount').value);
  document.querySelectorAll('.preset').forEach((b) => {
    b.classList.toggle('selected', Number(b.textContent) === val);
  });
}

function openSheet(type, ev) {
  const editing = !!ev;
  $('field-type').value = type;
  $('field-id').value = editing ? ev.id : '';
  $('sheet-title').textContent =
    (editing ? 'Edit ' : 'Add ') + (type === 'drink' ? 'feed' : 'poop');

  $('amount-field').hidden = type !== 'drink';
  $('field-amount').value = editing && ev.amount_ml != null ? ev.amount_ml : '';
  $('field-when').value = toLocalInput(editing ? ev.occurred_at : new Date());
  $('field-note').value = editing && ev.note ? ev.note : '';
  $('field-delete').hidden = !editing;
  $('field-save').textContent = editing ? 'Save changes' : 'Save';
  syncPresetHighlight();

  $('sheet-backdrop').hidden = false;
  $('sheet').hidden = false;
  document.body.style.overflow = 'hidden';
  if (type === 'drink' && !editing) setTimeout(() => $('field-amount').focus(), 250);
}

function closeSheet() {
  $('sheet').hidden = true;
  $('sheet-backdrop').hidden = true;
  document.body.style.overflow = '';
  state.selectedPreset = null;
}

async function submitSheet(e) {
  e.preventDefault();
  const id = $('field-id').value;
  const type = $('field-type').value;
  const whenStr = $('field-when').value;
  if (!whenStr) { toast('Please set a date & time'); return; }

  const payload = {
    type,
    occurred_at: new Date(whenStr).toISOString(),
    note: $('field-note').value.trim(),
  };
  if (type === 'drink') {
    const amount = Number($('field-amount').value);
    if (!Number.isFinite(amount) || amount < 0) { toast('Enter an amount in mL'); return; }
    payload.amount_ml = amount;
  }

  const saveBtn = $('field-save');
  saveBtn.disabled = true;
  try {
    if (id) await api(`/api/events/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    else await api('/api/events', { method: 'POST', body: JSON.stringify(payload) });
    closeSheet();
    await loadEvents();
    toast(id ? 'Updated' : (type === 'drink' ? '🍼 Feed saved' : '💩 Poop saved'));
  } catch (err) {
    toast(err.message);
  } finally {
    saveBtn.disabled = false;
  }
}

async function deleteEntry() {
  const id = $('field-id').value;
  if (!id) return;
  if (!confirm('Delete this entry?')) return;
  try {
    await api(`/api/events/${id}`, { method: 'DELETE' });
    closeSheet();
    await loadEvents();
    toast('Deleted');
  } catch (err) {
    toast(err.message);
  }
}

/* ----------------------------------------------------------------- wiring */
function init() {
  buildPresets();

  document.querySelectorAll('[data-add]').forEach((btn) =>
    btn.addEventListener('click', () => openSheet(btn.dataset.add, null)));

  $('entry-form').addEventListener('submit', submitSheet);
  $('sheet-cancel').addEventListener('click', closeSheet);
  $('sheet-backdrop').addEventListener('click', closeSheet);
  $('field-delete').addEventListener('click', deleteEntry);
  $('field-amount').addEventListener('input', syncPresetHighlight);
  $('field-now').addEventListener('click', () => { $('field-when').value = toLocalInput(new Date()); });

  $('range-toggle').addEventListener('click', () => {
    state.rangeIdx = (state.rangeIdx + 1) % RANGES.length;
    $('range-toggle').textContent = `${RANGES[state.rangeIdx]} days`;
    renderAll();
  });

  let resizeT;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      const days = buildDays(RANGES[state.rangeIdx]);
      milkChart($('milk-chart'), days);
      countChart($('count-chart'), days);
    }, 150);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('sheet').hidden) closeSheet();
  });

  // Keep "time since" fresh.
  setInterval(() => { if (state.events.length) renderSummary(); }, 60000);

  loadEvents().catch((err) => toast(err.message));
}

document.addEventListener('DOMContentLoaded', init);

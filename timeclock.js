/* ---------- Time Worked: how long Bella and Nick work on the business, for paying themselves weekly ----------
   Header → Time (Admin, Staff and Test Bank pages; phone: the Admin page's Time tile) opens the Time Worked pop-up.

   Where the time comes from (one document per person per day: timeLog/<date>_<Bella|Nick>):
     app     { "545": 1, … }  minutes of the day (9:05 AM = 545) the Admin app was in use: a click, key, scroll, tap or
                              mouse move, plus the gaps between them of TW_IDLE minutes or less (walking away = a longer
                              gap, so it stops counting). Saved every 5 minutes (only if there's something new) and when
                              you leave the app. Quick Log and Calls count too (same file).
     claude  { "600": 1, … }  Bella's Claude Code business time, sent nightly by "Time Sync/claude_time.py" on her Mac
                              through the Admin Apps Script (action claudeTime). 10-minute idle rule there.
     timers  { id: { start, end, note } }  Start/Stop timer time (physical work), split at midnight. null = deleted.
     added   { id: { mins, note, at, by } } time typed in with + Add time (Claude chat, calls, meetings). null = deleted.
   A minute counted by more than one of app / claude / timers counts once (shown as timer, then app, then Claude).
   timeClock/live { Bella: { start, note } | null, Nick: … }  a running timer (so every device shows it).
   timePay/{id} { from, through, amount, earned, mins, minsBy: { Bella, Nick }, note, at, by }  a payment to the two of them
   together (their joint account). Whatever the amount, it settles everything up to `through`; only time after the latest
   payment's `through` (or after Oct 1, 2026) is owed. earned / mins = what the app said it came to then (for the record).
   Pay rate: meta/settings.timeRate (Settings → Preferences → Pay Rate), $40/hr to start. Weeks run Sunday–Saturday. */

const TW_IDLE = 5, TW_SAVE_MS = 5 * 60000, TW_RATE = 40, TW_LONG_H = 12;
const TW_PEOPLE = ['Bella', 'Nick'];
const TW_FROM = '2026-09-27', TW_START = '2026-10-01'; // (they started counting Oct 1, 2026; its week starts Sep 27)
const STOPWATCH_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5"/><path d="M10 2.5h4M12 2.5v3.5M12 13.5V9.6M18.2 7.3l1.5-1.5"/></svg>';

const twRate = () => { const r = Number(S.settings && S.settings.timeRate); return r > 0 ? r : TW_RATE; };
const twMinOf = d => d.getHours() * 60 + d.getMinutes();
const twDocPath = (date, who) => 'timeLog/' + date + '_' + who;
function twWeekStart(iso) { const d = iso ? parseIso(iso) : new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return isoOf(d); }
function twWeekDays(start) { const d = parseIso(start); return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return isoOf(x); }); }
const twHm = m => { m = Math.round(m); const h = Math.floor(m / 60); return h ? h + 'h ' + String(m % 60).padStart(2, '0') + 'm' : (m % 60) + 'm'; };
const twClock = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
const twMoney = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '');
const twTime = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const twLive = who => ((S.twLive || {})[who || meName()]) || null;

/* ---- Counting minutes in the app ---- */
const twPending = {}; // date → Set of minutes not saved yet
let twLastMin = null, twLastSave = Date.now(), twLastMove = 0;
function twActive() {
  if (!S || !S.user || document.visibilityState !== 'visible') return;
  const now = new Date(); now.setSeconds(0, 0);
  const t = now.getTime(), date = isoOf(now), set = twPending[date] || (twPending[date] = new Set());
  if (twLastMin === t) return;
  if (twLastMin && t - twLastMin <= TW_IDLE * 60000 && isoOf(new Date(twLastMin)) === date) // (a short pause counts too)
    for (let m = twMinOf(new Date(twLastMin)) + 1; m < twMinOf(now); m++) set.add(m);
  set.add(twMinOf(now)); twLastMin = t;
}
['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => document.addEventListener(ev, twActive, { capture: true, passive: true }));
document.addEventListener('mousemove', () => { const n = Date.now(); if (n - twLastMove > 20000) { twLastMove = n; twActive(); } }, { capture: true, passive: true });
async function twSave() {
  if (!S || !S.user) return;
  twLastSave = Date.now();
  const who = meName();
  for (const [date, set] of Object.entries(twPending)) {
    if (!set.size) { delete twPending[date]; continue; }
    const mins = [...set], app = Object.fromEntries(mins.map(m => [String(m), 1]));
    try { await Store.quiet.set(twDocPath(date, who), { who, date, app }); mins.forEach(m => set.delete(m)); if (!set.size) delete twPending[date]; }
    catch (e) { console.warn('Time Worked: couldn’t save', e); }
  }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') twSave(); });
window.addEventListener('pagehide', () => twSave());
// Every 15 seconds: the running timer's clock and this week's hours on the button (no full redraw), a save every
// 5 minutes, and a new week's documents after Saturday midnight.
setInterval(() => {
  if (!S || !S.user) return;
  if (Date.now() - twLastSave >= TW_SAVE_MS && Object.keys(twPending).length) twSave();
  if (S.twMineWeek && S.twMineWeek !== twWeekStart()) twWatchMine();
  document.querySelectorAll('[data-tw-label]').forEach(el => { el.innerHTML = twBtnLabel(); });
  const run = document.getElementById('twRunClock'), l = twLive();
  if (run && l) run.textContent = twClock(Date.now() - l.start);
}, 15000);

/* ---- Firebase: the running timers, my week (for the button), and the week shown in the pop-up ---- */
let twMineUnsub = [], twWeekUnsub = [];
function twWatch() { // (called at sign-in, with the app's other watches)
  S.twLive = {}; S.twDocs = S.twDocs || {};
  const un = Store.watch('timeClock/live', d => { S.twLive = d || {}; render(); });
  twWatchMine();
  return [un, () => { twMineUnsub.forEach(u => u()); twMineUnsub = []; twUnwatchAll(); S.twMineWeek = null; }];
}
function twWatchMine() {
  twMineUnsub.forEach(u => u()); twMineUnsub = [];
  const wk = S.twMineWeek = twWeekStart(), who = meName();
  twMineUnsub = twWeekDays(wk).map(date => Store.watch(twDocPath(date, who), d => { S.twDocs[twDocPath(date, who)] = d; render(); }));
}
// While the pop-up is open: every day and every payment (for "Not paid yet", which goes back to the last payment).
function twWatchAll() {
  twUnwatchAll();
  twWeekUnsub.push(Store.watch('timeLog', list => {
    const mine = new Set(twWeekDays(S.twMineWeek || twWeekStart()).map(d => twDocPath(d, meName())));
    Object.keys(S.twDocs).forEach(k => { if (!mine.has(k)) delete S.twDocs[k]; }); // (deleted ones go)
    list.forEach(({ id, ...d }) => { S.twDocs['timeLog/' + id] = d; });
    S.twAllIn = true; render();
  }));
  twWeekUnsub.push(Store.watch('timePay', list => { S.twPays = list.filter(p => p && isIsoDate(p.through)).sort((a, b) => a.through < b.through ? -1 : 1); render(); }));
}
function twUnwatchAll() { twWeekUnsub.forEach(u => u()); twWeekUnsub = []; S.twAllIn = false; }

/* ---- Adding it up ---- */
// One person's day: minutes from each place (a minute counts once) + added time, and the day's entries.
function twDay(who, date) {
  const doc = (S.twDocs || {})[twDocPath(date, who)] || {};
  const dayStart = parseIso(date).getTime(), dayEnd = dayStart + 86400000;
  const timers = Object.entries(doc.timers || {}).filter(([, t]) => t && t.start && t.end).map(([id, t]) => ({ id, ...t }));
  const l = twLive(who);
  if (l && l.start < dayEnd && Date.now() > dayStart) timers.push({ id: 'live', start: Math.max(l.start, dayStart), end: Math.min(Date.now(), dayEnd), note: l.note, live: true });
  const tm = new Set();
  timers.forEach(t => { for (let ms = Math.max(t.start, dayStart); ms < Math.min(t.end, dayEnd); ms += 60000) tm.add(twMinOf(new Date(ms))); });
  const app = new Set(Object.keys(doc.app || {}).map(Number));
  if (who === meName() && twPending[date]) twPending[date].forEach(m => app.add(m));
  const claude = new Set(Object.keys(doc.claude || {}).map(Number));
  const appOnly = [...app].filter(m => !tm.has(m)).length, claudeOnly = [...claude].filter(m => !tm.has(m) && !app.has(m)).length;
  const adds = Object.entries(doc.added || {}).filter(([, a]) => a && a.mins).map(([id, a]) => ({ id, ...a }));
  const added = adds.reduce((n, a) => n + Number(a.mins || 0), 0);
  return { timer: tm.size, app: appOnly, claude: claudeOnly, added, total: tm.size + appOnly + claudeOnly + added, timers: timers.sort((a, b) => a.start - b.start), adds };
}
function twWeek(who, wk) {
  const days = twWeekDays(wk).map(date => ({ date, ...twDay(who, date) }));
  const sum = k => days.reduce((n, d) => n + d[k], 0);
  return { days, timer: sum('timer'), app: sum('app'), claude: sum('claude'), added: sum('added'), total: sum('total') };
}
const twCents = n => Math.round(n * 100) / 100;
// Every week from TW_FROM through `upTo` (default this week).
function twWeeksFrom(upTo) {
  const out = [], d = parseIso(TW_FROM), stop = upTo || twWeekStart();
  while (isoOf(d) <= stop) { out.push(isoOf(d)); d.setDate(d.getDate() + 7); }
  return out;
}
const twNextDay = iso => { const d = parseIso(iso); d.setDate(d.getDate() + 1); return isoOf(d); };
// The last payment's "through" date ('' = none yet), and the payment that covers a day (the first one through it or later).
const twPaidThrough = () => { const l = S.twPays || []; return l.length ? l[l.length - 1].through : ''; };
const twPayFor = date => (S.twPays || []).find(p => p.through >= date) || null;
// Both people's time from `from` through `to` (days): minutes each, and $ together.
function twRange(from, to) {
  const by = Object.fromEntries(TW_PEOPLE.map(w => [w, 0]));
  for (let d = parseIso(from < TW_START ? TW_START : from); isoOf(d) <= to; d.setDate(d.getDate() + 1))
    TW_PEOPLE.forEach(w => { by[w] += twDay(w, isoOf(d)).total; });
  const mins = TW_PEOPLE.reduce((n, w) => n + by[w], 0);
  return { from: from < TW_START ? TW_START : from, to, by, mins, earned: twCents(mins / 60 * twRate()) };
}
// What's owed now: everything after the last payment, through today.
const twOwed = () => twRange(twPaidThrough() ? twNextDay(twPaidThrough()) : TW_START, todayIso());

/* ---- The Time button (header) and tile (phone, Admin page) ---- */
function twBtnLabel() {
  const l = twLive();
  if (l) return `<i class="tw-dot"></i><span id="twRunClock">${twClock(Date.now() - l.start)}</span>${l.note ? `<span class="tw-btn-note">· ${esc(l.note)}</span>` : ''}`;
  const m = twWeek(meName(), twWeekStart()).total;
  return m ? `<b>${Math.floor(m / 60) ? Math.floor(m / 60) + 'h ' : ''}${m % 60}m</b>` : '<span>Time</span>'; // (just the hours, like ⏱ 6h 20m: the header is tight at 1280px)
}
function twButton() {
  const run = !!twLive();
  return `<button class="icon-btn tw-btn ${run ? 'tw-run' : ''}" data-act="twOpen" title="${run ? 'Your timer is running: tap to stop it' : 'Time Worked: your hours this week'}">${STOPWATCH_ICON}<span class="tw-btn-l" data-tw-label>${twBtnLabel()}</span></button>`;
}

/* ---- The pop-up ---- */
function twModal() {
  const m = S.tw, me = meName(), l = twLive(), wk = m.week, end = twWeekDays(wk)[6];
  const fmt = iso => parseIso(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  let top;
  if (l) {
    const long = Date.now() - l.start > TW_LONG_H * 3600000;
    top = `<div class="tw-running">
      <div class="tw-run-head"><i class="tw-dot"></i><b>${twClock(Date.now() - l.start)}</b><span>${l.note ? esc(l.note) : 'Timer running'}</span>
        <button class="trash-btn tw-trash" data-act="twCancel" title="Discard this timer" aria-label="Discard this timer">${ICONS.trash}</button></div>
      ${long ? `<p class="tw-warn">This timer has been running over ${TW_LONG_H} hours. If you forgot to stop it, put in when you stopped.</p>` : ''}
      <div class="tw-times"><label><span>Started · ${esc(new Date(l.start).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }))}</span>
          <input id="tw-start" data-draft="tw-start" value="${esc(S.drafts['tw-start'] ?? twTime(l.start))}" autocomplete="off"></label>
        <label><span>Stopped</span><input id="tw-stop" data-draft="tw-stop" value="${esc(S.drafts['tw-stop'] || '')}" placeholder="Now" autocomplete="off"></label></div>
      ${m.err ? `<p class="tw-warn">${esc(m.err)}</p>` : ''}
      <div class="tw-run-btns"><button class="btn primary tw-stop-btn" data-act="twStop">Stop</button></div>
    </div>`;
  } else {
    top = `<div class="tw-start"><input id="tw-note" data-draft="tw-note" value="${esc(S.drafts['tw-note'] || '')}" placeholder="What are you working on? (optional)" autocomplete="off">
      <button class="btn primary" data-act="twStart">${STOPWATCH_ICON}Start timer</button></div>`;
  }
  const add = m.adding ? `<div class="tw-add">
      <div class="seg">${TW_PEOPLE.map(p => `<button class="${(m.addFor || me) === p ? 'on' : ''}" data-act="twAddFor" data-v="${p}">${p}</button>`).join('')}</div>
      <div class="tw-add-row">${datePicker('tw-add-date', { title: 'Which day?' })}
        <select class="tm-sel" data-draft="tw-add-h" aria-label="Hours">${Array.from({ length: 13 }, (_, h) => `<option value="${h}" ${String(S.drafts['tw-add-h'] || '0') === String(h) ? 'selected' : ''}>${h} hr</option>`).join('')}</select>
        <select class="tm-sel" data-draft="tw-add-m" aria-label="Minutes">${Array.from({ length: 12 }, (_, i) => i * 5).map(n => `<option value="${n}" ${String(S.drafts['tw-add-m'] || '0') === String(n) ? 'selected' : ''}>${n} min</option>`).join('')}</select></div>
      <input id="tw-add-note" data-draft="tw-add-note" value="${esc(S.drafts['tw-add-note'] || '')}" placeholder="What was it? (e.g. Brainstormed in Claude chat)" autocomplete="off">
      <div class="tw-run-btns"><button class="btn small" data-act="twAddClose">Cancel</button><button class="btn small primary" data-act="twAddSave">Add</button></div></div>`
    : '';
  const rows = TW_PEOPLE.map(who => {
    const w = twWeek(who, wk), open = m.openWho === who, ol = who !== me && twLive(who);
    const parts = [['App', w.app], ['Claude', w.claude], ['Timer', w.timer], ['Added', w.added]].filter(([, n]) => n).map(([k, n]) => `${k} ${twHm(n)}`).join(' · ');
    const days = open ? `<div class="tw-days">${w.days.map(d => {
      const items = [...d.timers.map(t => `<li><span>${twTime(t.start)}–${t.live ? 'now' : twTime(t.end)}${t.note ? ' · ' + esc(t.note) : ''} <span class="muted small">timer</span></span>${t.live ? '' : `<button class="x" data-act="twDel" data-who="${who}" data-date="${d.date}" data-kind="timers" data-id="${esc(t.id)}" title="Delete this timer time" aria-label="Delete">×</button>`}</li>`),
        ...d.adds.map(a => `<li><span>${twHm(a.mins)}${a.note ? ' · ' + esc(a.note) : ''} <span class="muted small">added</span></span><button class="x" data-act="twDel" data-who="${who}" data-date="${d.date}" data-kind="added" data-id="${esc(a.id)}" title="Delete this added time" aria-label="Delete">×</button></li>`)];
      return `<div class="tw-day ${d.total ? '' : 'none'}"><div class="tw-day-h"><span>${esc(parseIso(d.date).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }))}</span><b>${d.total ? twHm(d.total) : '–'}</b></div>
        ${d.app || d.claude ? `<p class="muted small">${[['App', d.app], ['Claude', d.claude]].filter(([, n]) => n).map(([k, n]) => k + ' ' + twHm(n)).join(' · ')}</p>` : ''}
        ${items.length ? `<ul>${items.join('')}</ul>` : ''}</div>`;
    }).join('')}</div>` : '';
    return `<div class="tw-person ${open ? 'open' : ''}"><button class="tw-p-row" data-act="twWho" data-who="${who}">
        <span class="tw-p-name">${who}${ol ? ` <span class="tw-p-live"><i class="tw-dot"></i>timer running${ol.note ? ' · ' + esc(ol.note) : ''}</span>` : ''}</span>
        <span class="tw-p-tot"><b>${twHm(w.total)}</b> <span>${twMoney(w.total / 60 * twRate())}</span></span>
        <span class="tw-p-parts muted small">${parts || 'No time yet'}</span></button>${days}</div>`;
  }).join('');
  return `<div class="overlay" data-act="twClose"><div class="modal small-modal tw-modal" data-stop>
    <div class="modal-head"><h2>Time Worked</h2><span class="rv-head-acts"><button class="x big tw-plus" data-act="twAddOpen" title="Add time (Claude chat, calls, meetings…)" aria-label="Add time">+</button><button class="x big" data-act="twClose" aria-label="Close">×</button></span></div>
    <div class="modal-body pad-top" data-keep-scroll="tw">
      ${top}${add}
      ${twOwedLine()}
      <div class="seg wide tw-mode">${[['week', 'Week'], ['all', 'All weeks']].map(([k, l]) => `<button class="${(m.mode || 'week') === k ? 'on' : ''}" data-act="twMode" data-v="${k}">${l}</button>`).join('')}</div>
      ${m.mode === 'all' ? twAllWeeks() : `<div class="tw-week"><button class="tw-arrow" data-act="twWeekGo" data-dir="-1" aria-label="Previous week" ${wk <= TW_FROM ? 'disabled' : ''}>‹</button>
        <span class="tw-week-t"><span><b>${fmt(wk)} – ${fmt(end)}</b>${wk === twWeekStart() ? ' <span class="muted small">this week</span>' : ''}</span>${S.twAllIn ? twWeekStatus(wk) : ''}</span>
        <button class="tw-arrow" data-act="twWeekGo" data-dir="1" aria-label="Next week" ${wk >= twWeekStart() ? 'disabled' : ''}>›</button></div>
      ${rows}`}
    </div></div></div>`;
}
const twModals = () => S.tw ? twModal() : '';
const twDate = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
// "All weeks": totals since Oct 1, the payments, then every week (newest first; tap one → Week).
function twAllWeeks() {
  if (!S.twAllIn) return '<p class="muted small">Adding up…</p>';
  const weeks = twWeeksFrom().reverse(), all = twRange(TW_START, todayIso());
  const pays = [...(S.twPays || [])].reverse();
  return `<div class="tw-all-tot"><span><b>${twHm(all.mins)}</b> · ${twMoney(all.earned)}</span>${TW_PEOPLE.filter(w => all.by[w]).map(w => `<span class="muted small">${w} ${twHm(all.by[w])}</span>`).join('')}<span class="muted small">since Oct 1</span></div>
    ${pays.length ? `<h4 class="tw-h">Payments</h4><div class="tw-pays">${pays.map(p => `<div class="tw-pay"><span><b>${esc(twDay2(p.at))} · Paid ${twMoney(Number(p.amount) || 0)}</b> for ${esc(twDays(p.from, p.through))}
        <span class="muted small">app said ${twMoney(Number(p.earned) || 0)} (${twHm(p.mins || 0)})${p.note ? ' · ' + esc(p.note) : ''}</span></span>
        <button class="x" data-act="twPayDel" data-id="${esc(p.id)}" title="Remove this payment" aria-label="Remove this payment">×</button></div>`).join('')}</div>` : ''}
    <h4 class="tw-h">Weeks</h4>
    <div class="tw-all">${weeks.map(wk => {
      const ws = TW_PEOPLE.map(who => ({ who, total: twWeek(who, wk).total })).filter(x => x.total), mins = ws.reduce((n, x) => n + x.total, 0);
      return `<button class="tw-all-row ${mins ? '' : 'none'}" data-act="twGoWeek" data-wk="${wk}"><span class="tw-all-p"><span class="tw-all-wk">${esc(twSpanName(wk, wk))}${wk === twWeekStart() ? ' <span class="muted small">this week</span>' : ''}</span>${mins ? twWeekStatus(wk) : ''}</span>
        ${mins ? `<span class="tw-all-p"><span>${ws.map(x => `${x.who} <b>${twHm(x.total)}</b>`).join(' · ')}</span><span>${twMoney(twCents(mins / 60 * twRate()))}</span></span>` : '<span class="tw-all-p muted small">No time</span>'}</button>`;
    }).join('')}</div>`;
}
const twDay2 = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const twDays = (a, b) => { const f = iso => parseIso(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); return a === b ? f(a) : f(a) + ' – ' + f(b); };
// A week's paid status (both together): ✓ Covered (Dec 5 payment) / Partly covered / Not paid yet.
function twWeekStatus(wk) {
  const days = twWeekDays(wk).filter(d => d <= todayIso() && d >= TW_START), last = days[days.length - 1], thru = twPaidThrough();
  if (!last) return '';
  const name = p => p ? ' (' + twDay2(p.at) + ' payment)' : '';
  if (thru && last <= thru) return `<span class="tw-st ok">✓ Covered${name(twPayFor(last))}</span>`;
  if (thru && days[0] <= thru) return `<span class="tw-st part">Partly covered${name(twPayFor(days[0]))}</span>`;
  return '<span class="tw-st">Not paid yet</span>';
}
// "Oct 1 – Dec 5": from the start of week `from` (never before Oct 1) to the end of week `to`.
const twSpanName = (from, to) => { const f = iso => parseIso(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); return f(from < '2026-10-01' ? '2026-10-01' : from) + ' – ' + f(twWeekDays(to)[6]); };
const twWeekName = wk => { const f = iso => parseIso(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); return f(wk) + ' – ' + f(twWeekDays(wk)[6]); };
// Top of the pop-up: what's owed (both of you together, since the last payment) and Record payment.
function twOwedLine() {
  if (!S.twAllIn) return '<p class="tw-owed muted small">Adding up what’s owed…</p>';
  const o = twOwed();
  if (S.tw.paying) return twPayForm(o);
  const who = TW_PEOPLE.map(w => `${w} ${twHm(o.by[w])}`).join(' · ');
  if (!o.mins) return `<div class="tw-owed ok"><span>✓ All paid up${twPaidThrough() ? ' through ' + esc(twDays(twPaidThrough(), twPaidThrough())) : ''}</span></div>`;
  return `<div class="tw-owed"><div><span class="tw-owed-l">Not paid yet:</span> <b>${twMoney(o.earned)}</b> · ${esc(twDays(o.from, o.to))}<div class="muted small">${who}</div></div>
    <button class="btn small primary" data-act="twPayOpen">Record payment</button></div>`;
}
function twPayForm(o) {
  return `<div class="tw-owed tw-payform"><p><b>Record payment</b> <span class="muted small">the app says ${twMoney(o.earned)} for ${esc(twDays(o.from, o.to))} (${twHm(o.mins)})</span></p>
    <div class="tw-pay-row"><label>Amount paid<span class="tw-amt">$<input id="tw-pay-amt" data-draft="tw-pay-amt" value="${esc(S.drafts['tw-pay-amt'] ?? '')}" inputmode="decimal" autocomplete="off"></span></label>
      <label>Covers through${datePicker('tw-pay-thru', { title: 'Covers through' })}</label></div>
    <input id="tw-pay-note" data-draft="tw-pay-note" value="${esc(S.drafts['tw-pay-note'] || '')}" placeholder="Note (optional), e.g. Oct–Nov catch-up" autocomplete="off">
    <p class="muted small">Whatever the amount, everything through that date counts as paid.</p>
    ${S.tw.err ? `<p class="tw-warn">${esc(S.tw.err)}</p>` : ''}
    <div class="tw-run-btns"><button class="btn small" data-act="twPayClose">Cancel</button><button class="btn small primary" data-act="twPaySave">Save payment</button></div></div>`;
}

// "2:15 PM", "2:15p", "2pm", "14:15" on the day of `base` (a Date). null: couldn't read it.
function twParseTime(s, base) {
  const x = String(s || '').trim().toLowerCase().match(/^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?\s*m?\.?$/);
  if (!x) return null;
  let h = Number(x[1]); const mi = Number(x[2] || 0);
  if (mi > 59 || h > 23) return null;
  if (x[3]) { if (h > 12 || h === 0) return null; h = h % 12 + (x[3] === 'p' ? 12 : 0); }
  else if (h <= 12 && !x[2] && h < 7) h += 12; // ("3" alone: afternoon)
  const d = new Date(base); d.setHours(h, mi, 0, 0); return d.getTime();
}

/* ---- What the buttons do ---- */
async function twAct(a, el = {}) {
  const d = el.dataset || {}, me = meName();
  switch (a) {
    case 'twOpen': {
      const wk = twWeekStart(); S.tw = { week: wk, openWho: null }; S.menuOpen = false;
      const l = twLive(); if (l) { S.drafts['tw-start'] = twTime(l.start); delete S.drafts['tw-stop']; }
      twWatchAll(); render(); return true;
    }
    case 'twClose': S.tw = null; twUnwatchAll(); render(); return true;
    case 'twWeekGo': {
      const x = parseIso(S.tw.week); x.setDate(x.getDate() + 7 * Number(d.dir));
      const wk = isoOf(x); if (wk > twWeekStart() || wk < TW_FROM) return true;
      S.tw.week = wk; S.tw.thru = false; render(); return true;
    }
    case 'twGoWeek': S.tw.week = d.wk; S.tw.mode = 'week'; render(); return true;
    case 'twMode': S.tw.mode = d.v; render(); return true;
    case 'twPayOpen': {
      const o = twOwed(); S.tw.paying = true; S.tw.err = '';
      S.drafts['tw-pay-amt'] = o.earned.toFixed(2); S.drafts['tw-pay-thru'] = todayIso(); delete S.drafts['tw-pay-note'];
      render(); return true;
    }
    case 'twPayClose': S.tw.paying = false; S.tw.err = ''; render(); return true;
    case 'twPaySave': {
      const amount = twCents(Number(String(S.drafts['tw-pay-amt'] || '').replace(/[^\d.]/g, '')));
      const through = S.drafts['tw-pay-thru'] || todayIso(), last = twPaidThrough();
      const err = !(amount >= 0) || String(S.drafts['tw-pay-amt'] || '').trim() === '' ? 'Type the amount you paid.'
        : through > todayIso() ? 'Pick today or an earlier day.' : last && through <= last ? 'Pick a day after the last payment (' + twDays(last, last) + ').' : '';
      if (err) { S.tw.err = err; render(); return true; }
      const r = twRange(last ? twNextDay(last) : TW_START, through);
      await Store.add('timePay', { from: r.from, through, amount, earned: r.earned, mins: r.mins, minsBy: r.by, rate: twRate(), note: String(S.drafts['tw-pay-note'] || '').trim(), at: Date.now(), by: me });
      ['tw-pay-amt', 'tw-pay-thru', 'tw-pay-note'].forEach(k => delete S.drafts[k]);
      S.tw.paying = false; S.tw.err = ''; render(); toast('Payment saved: ' + twMoney(amount) + ' for ' + twDays(r.from, through) + '.'); return true;
    }
    case 'twPayDel': {
      const p = (S.twPays || []).find(x => x.id === d.id); if (!p) return true;
      if (!confirm(`Remove the ${twMoney(Number(p.amount) || 0)} payment for ${twDays(p.from, p.through)}? That time will show as owed again.`)) return true;
      await Store.del('timePay/' + p.id); return true;
    }
    case 'twWho': S.tw.openWho = S.tw.openWho === d.who ? null : d.who; render(); return true;
    case 'twStart': {
      const note = String(S.drafts['tw-note'] || '').trim(), start = Date.now();
      await Store.set('timeClock/live', { [me]: { start, note } });
      delete S.drafts['tw-note']; S.drafts['tw-start'] = twTime(start); delete S.drafts['tw-stop'];
      render(); toast('Timer started' + (note ? ': ' + note : '') + '.'); return true;
    }
    case 'twCancel': {
      if (!confirm('Discard this timer? Its time won’t be counted.')) return true;
      await Store.set('timeClock/live', { [me]: null }); render(); return true;
    }
    case 'twStop': {
      const l = twLive(); if (!l) return true;
      const startTxt = String(S.drafts['tw-start'] || '').trim(), stopTxt = String(S.drafts['tw-stop'] || '').trim();
      let start = startTxt ? twParseTime(startTxt, new Date(l.start)) : l.start;
      if (start == null) { S.tw.err = 'Couldn’t read the start time. Try something like 2:15 PM.'; render(); return true; }
      if (start === twParseTime(twTime(l.start), new Date(l.start))) start = l.start; // (unchanged: keep the exact second)
      let end = Date.now();
      if (stopTxt) {
        end = twParseTime(stopTxt, new Date(start));
        if (end == null) { S.tw.err = 'Couldn’t read the stop time. Try something like 4:30 PM, or leave it empty for now.'; render(); return true; }
        while (end <= start) end += 86400000; // (stopped after midnight)
        if (end > Date.now()) end = Date.now();
      }
      if (end <= start) { S.tw.err = 'The stop time is before the start time.'; render(); return true; }
      // Saved on each day it covers (split at midnight).
      const id = Store.newId();
      for (let s = start; s < end;) {
        const day = new Date(s); day.setHours(0, 0, 0, 0);
        const next = day.getTime() + 86400000, e = Math.min(end, next), date = isoOf(day);
        await Store.set(twDocPath(date, me), { who: me, date, timers: { [id + '-' + date]: { start: s, end: e, note: l.note || '' } } });
        s = e;
      }
      await Store.set('timeClock/live', { [me]: null });
      S.tw.err = ''; ['tw-start', 'tw-stop'].forEach(k => delete S.drafts[k]);
      render(); toast('Timer stopped: ' + twHm((end - start) / 60000) + (l.note ? ' · ' + l.note : '') + '.'); return true;
    }
    case 'twAddOpen': S.tw.adding = true; S.tw.addFor = me; S.drafts['tw-add-date'] = S.drafts['tw-add-date'] || todayIso(); render(); return true;
    case 'twAddClose': S.tw.adding = false; render(); return true;
    case 'twAddFor': S.tw.addFor = d.v; render(); return true;
    case 'twAddSave': {
      const mins = Number(S.drafts['tw-add-h'] || 0) * 60 + Number(S.drafts['tw-add-m'] || 0), date = S.drafts['tw-add-date'] || todayIso();
      if (!mins) { toast('Pick how long.'); return true; }
      const who = S.tw.addFor || me, note = String(S.drafts['tw-add-note'] || '').trim();
      await Store.set(twDocPath(date, who), { who, date, added: { [Store.newId()]: { mins, note, at: Date.now(), by: me } } });
      ['tw-add-h', 'tw-add-m', 'tw-add-note', 'tw-add-date'].forEach(k => delete S.drafts[k]);
      S.tw.adding = false;
      if (twWeekStart(date) !== S.tw.week) S.tw.week = twWeekStart(date);
      S.tw.openWho = who; render(); toast('Added ' + twHm(mins) + ' for ' + who + '.'); return true;
    }
    case 'twDel': {
      if (!confirm('Delete this time?')) return true;
      await Store.set(twDocPath(d.date, d.who), { [d.kind]: { [d.id]: null } }); render(); return true;
    }
  }
  return false;
}
// Settings → Preferences → Pay Rate.
function twSaveRate(v) {
  const r = Math.round(Number(String(v).replace(/[^\d.]/g, '')) * 100) / 100;
  if (!(r > 0)) { toast('Type the hourly rate, like 40.'); render(); return; }
  Store.set('meta/settings', { timeRate: r }).then(() => toast('Pay rate: ' + twMoney(r) + '/hr.'));
}

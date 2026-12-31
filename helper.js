/* Helpers (Dahlia): their own, smaller Admin app. Same address, same look; they sign in with Google (their Gmail).
   Bella turns things on for them from the Staff page (their row's key icon, or their edit window → Admin app access):
     Scenario Library (look and print), Binders (blank binder packets, no names), Timesheets (their own, the same as
     the Staff Portal: shown inside the app), and Current cohort (the active cohort, the same as Bella's: Course,
     Students, Academy Week), and Inventory (the same page as Bella's, everything: inventory.js).
   Their home page: Bulletin (Bella's To Do List for them + their own sticky notes) · the tiles + Notes from Bella (both
   of them write there) · Personal Notes (only theirs).

   Firestore (firestore.rules keeps them to this):
     helpers/{email}                  { name, staffName, email, on: { library, binders, timesheets, cohort }, cohorts: [keys],
                                        windows: { <key>: { from, to } }, created, staffSeen }   (only Bella / Nick write it;
                                        cohorts = the active ones and windows = each one's Academy Week window, kept current
                                        by Bella's app: hpCohortSync)
   Current cohort only opens inside its window: 3 days before Academy Week starts through the day after it ends
   (firestore.rules and Code.gs helperGate_ check it too).
     helpers/{email}/todos/{id}       { text, done, doneAt, created, by }   (Bella adds; both can check off)
     helpers/{email}/notes/{id}       { text, by: 'staff' | 'helper', name, at }   (Notes from Bella, back and forth)
     helpers/{email}/stickies/{id}    their sticky notes (the same as the Admin page's: admin.js, notesCol())
     helpers/{email}/data/personal    { text }   (Personal Notes)
     helpers/{email}/data/settings    their own settings: the app's meta/settings with these on top (look, layouts…);
                                      anything they change in meta/settings lands here instead (Store.setRedirect)
     helpers/{email}/data/seen        { helper: when they last saw Notes from Bella }
   The Apps Scripts let them in for only what's on (Code.gs helperGate_, the Staff script's checkHelper_). */

const amHelper = () => !!S.helperEmail;
const hOn = k => !!(S.helper && S.helper.on && S.helper.on[k]);
const hp = path => 'helpers/' + S.helperEmail + '/' + path;
const hpWin = k => ((S.helper && S.helper.windows) || {})[k] || null;
const hpWinOpen = k => { const w = hpWin(k), now = Date.now(); return !!w && now >= w.from && now <= w.to; };
const hpHasCohort = k => hOn('cohort') && ((S.helper && S.helper.cohorts) || []).includes(k) && hpWinOpen(k);
// "May 19–27" / "May 30 – Jun 5" for a window.
const hpWinText = w => { const a = new Date(w.from), b = new Date(w.to), m = d => d.toLocaleDateString('en-US', { month: 'short' });
  return m(a) === m(b) ? `${m(a)} ${a.getDate()}–${b.getDate()}` : `${m(a)} ${a.getDate()} – ${m(b)} ${b.getDate()}`; };
const HP_ITEMS = [
  ['library', 'Scenario Library', 'look at and print the scenarios'],
  ['binders', 'Binders', 'print binder packets, without names'],
  ['forms', 'Forms', 'print the forms you picked'],
  ['inventory', 'Inventory', 'see and change supplies and equipment (add, edit, delete)'],
  ['timesheets', 'Timesheets', 'their own, the same as the Staff Portal'],
  ['cohort', 'Current cohort', 'the active cohort, the same as yours'],
];
const HP_ICONS = {
  book: '<svg viewBox="0 0 24 24"><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5c-.8 0-1.5.7-1.5 1.5z"/><path d="M20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5.7 1.5 1.5z"/><path d="M4 20.5V5.5M20 20.5V5.5"/></svg>',
  printer: '<svg viewBox="0 0 24 24"><path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/></svg>',
  forms: '<svg viewBox="0 0 24 24"><path d="M7 3.5h7.5L18 7v13.5H7z"/><path d="M14 3.5V7.5h4M9.5 11h6M9.5 14h6M9.5 17h4"/><path d="M5 6v15.5h10"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M6 3.5h9.5L19 7v12.5c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-15c0-.6.4-1 1-1z"/><path d="M15 3.5V7.5h4M8.5 11h7M8.5 14h7M8.5 17h4.5"/></svg>',
};
const hpWhen = at => { if (!at) return ''; const d = new Date(at), today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
const hpFirst = name => String(name || '').trim().split(/\s+/)[0] || '';
// Their Forms tile: the PDFs kept with the app (pages: only those pages).
const HP_FORMS = [
  ['Skills', [['Skills Tracking', 'skills-tracking.pdf'], ['Scenario Evaluation', 'skills-scenario-eval.pdf'], ['Assessment skill sheet', 'skills-assessment.pdf'],
    ['Airway', 'skills-airway.pdf'], ['Bleeding', 'skills-bleeding.pdf'], ['Splinting (Long Bone / Joint)', 'skills-splinting.pdf'], ['Traction Splint', 'skills-traction.pdf'],
    ['Spinal Immobilization', 'skills-spinal.pdf'], ['Vital Signs Practice Assignment', 'vitals-academy-week.pdf']]],
  ['Students', [['Clinical Training Record', 'clinical-training-record.pdf'], ['Patient Contact Form', 'patient-contact-form.pdf'], ['Academic counseling', 'academic-counseling.pdf'],
    ['Program Dismissal Notice', 'program-dismissal.pdf'], ['Pharmacology answer key', 'pharm-key.pdf'], ['Last class signature page', 'last-class-signatures.pdf']]],
  ['Exam & staff', [['TR-20', 'tr20.pdf'], ['Psychomotor Exam Proctor Instructions', 'proctor-instructions.pdf'], ['W-9', 'w9.pdf', [0]]]],
];

/* ---------- Signing in as a helper ---------- */
// Their access document (null: this Google account isn't a helper).
async function helperSignIn(email) {
  try { return await Store.get('helpers/' + email) || null; } catch { return null; }
}
// Everything a helper's app watches (instead of Bella's). Their access can change while they're in: hpAccess follows it.
let hpAccessKey = '', hpAccessUnwatch = [], hpCohortT = 0;
function helperWatch() {
  const out = [];
  const merge = () => { S.settings = deepMerge(S.baseSettings || {}, S.mySettings || {}); applyTheme(); render(); };
  out.push(Store.watch('helpers/' + S.helperEmail, d => {
    if (!d) { toast('Your Admin app access was turned off. Ask Bella.'); Store.signOut(); return; }
    S.helper = d; hpAccess(); render();
  }));
  out.push(Store.watch('meta/settings', d => { S.baseSettings = d || {}; merge(); }));
  out.push(Store.watch(hp('data/settings'), d => { S.mySettings = d || {}; merge(); }));
  out.push(Store.watch('meta/cohorts', d => { S.cohortMeta = d || {}; render(); }));
  out.push(Store.watch(hp('todos'), list => { S.hpTodos = list; render(); }));
  out.push(Store.watch(hp('notes'), list => { S.hpNotes = list; render(); hpSeenSoon(); }));
  out.push(Store.watch(hp('stickies'), list => { S.adminNotes = list; render(); }));
  out.push(Store.watch(hp('data/personal'), d => { S.hpPersonal = d || {}; render(); }));
  out.push(Store.watch(hp('data/seen'), d => { S.hpSeen = d || {}; render(); }));
  // A window opening or closing while they're in: checked every few minutes.
  const winT = setInterval(() => { hpAccess(); render(); }, 5 * 60e3);
  out.push(() => { hpAccessUnwatch.forEach(u => u()); hpAccessUnwatch = []; hpAccessKey = ''; clearTimeout(hpCohortT); clearInterval(winT); });
  return out;
}
function hpAccess() {
  const h = S.helper || {}, on = h.on || {};
  const open = (h.cohorts || []).filter(hpHasCohort).sort();
  const key = JSON.stringify([!!on.library, !!on.cohort, !!on.inventory, open]);
  if (key === hpAccessKey) return;
  const first = !hpAccessKey; hpAccessKey = key;
  hpAccessUnwatch.forEach(u => u()); hpAccessUnwatch = [];
  const w = (path, fn) => hpAccessUnwatch.push(Store.watch(path, v => { fn(v); render(); }));
  if (on.inventory) { w('inventory', list => { S.inventory = list; }); w('inventoryMeta/categories', d => { S.invCats = d; }); } // (inventory.js)
  else S.inventory = null;
  if (on.library || open.length) w('scenarios', list => { S.scenDocs = Object.fromEntries(list.map(d => [d.id, d])); S.scenDocsAt = Date.now(); });
  if (on.cohort && open.length) {
    w('shopping', list => { S.shopping = list; });
    w('updates', list => { S.updates = list; });
    w('emailTemplates', list => { S.emailTpls = Object.fromEntries(list.map(d => [d.id, d])); S.emailTplsLoaded = true; });
    w('bookCodes', list => { S.bookCodes = list; });
    w('privatePsych', list => { S.privPsych = Object.fromEntries(list.map(d => [d.id, d])); });
  }
  // A cohort they don't have anymore: closed, back to their home page.
  if (S.cohortKey && !hpHasCohort(S.cohortKey)) hpLeaveCohort();
  if (!first) hpCohortsAgain();
}
function hpLeaveCohort() {
  unwatchCohort.forEach(u => u()); unwatchCohort = [];
  S.cohortKey = null; S.sheet = null; S.cohortDoc = null;
  if (COHORT_VIEWS.includes(S.view)) S.view = 'admin';
}
// The cohort list again (Bella's change reaches the Apps Script within a minute, so once more after that).
function hpCohortsAgain() {
  const load = async () => {
    try { S.cohorts = (await Sheets.listCohorts()).filter(c => hpHasCohort(c.key)); keepCopy('cohorts', S.cohorts); } catch { return; }
    if (!S.cohortKey) { const c = S.cohorts[0]; if (c) selectCohort(c.key, { keepView: true }); }
    render();
  };
  load(); clearTimeout(hpCohortT); hpCohortT = setTimeout(load, 65000);
}
// The views a helper can open: their home page (admin), Settings, and the cohort's pages while they have one.
function hpGuardView() {
  if (!amHelper()) return;
  const ok = S.view === 'admin' || S.view === 'settings' || (S.view === 'inventory' && hOn('inventory')) || (COHORT_VIEWS.includes(S.view) && S.cohortKey && hpHasCohort(S.cohortKey));
  if (!ok) S.view = 'admin';
}
// Notes from Bella: theirs count as seen a few seconds after they're on the home page.
let hpSeenT = 0;
function hpSeenSoon() {
  if (!amHelper() || S.view !== 'admin') return;
  const last = Math.max(0, ...(S.hpNotes || []).filter(n => n.by === 'staff').map(n => n.at || 0));
  if (last <= ((S.hpSeen || {}).helper || 0)) return;
  clearTimeout(hpSeenT); hpSeenT = setTimeout(() => { if (S.view === 'admin') Store.quiet.set(hp('data/seen'), { helper: Date.now() }); }, 4000);
}

/* ---------- Their home page ---------- */
function helperHome() {
  const tiles = [['library', 'Scenario Library', HP_ICONS.book, 'libOpen'], ['binders', 'Binders', HP_ICONS.printer, 'hpBinOpen'], ['forms', 'Forms', HP_ICONS.forms, 'hpFormsOpen'], ['inventory', 'Inventory', INV_ICON, 'invOpen']]
    .filter(([k]) => hOn(k));
  setTimeout(hpSeenSoon, 0);
  return `<div class="board admin-board helper-board">
    <div class="board-col hp-col-left">${hpBulletin()}</div>
    <div class="board-col hp-col-mid">${tiles.length ? `<div class="hp-tiles n${tiles.length}">${tiles.map(([, label, icon, act]) =>
      `<button class="hp-tile" data-act="${act}"><span class="hp-tile-ic" aria-hidden="true">${icon}</span><span class="hp-tile-name">${label}</span></button>`).join('')}</div>` : ''}
      ${hpCohortNote()}
      <section class="box hp-thread-box">${adminHead('Notes from Bella', hpPlus('hpNoteNew', 'New note', `data-email="${esc(S.helperEmail)}"`))}${hpThread(S.helperEmail, S.hpNotes || [], 'helper', (S.hpSeen || {}).helper || 0)}</section></div>
    <div class="board-col hp-col-right"><section class="box shaded hp-personal">${adminHead('Personal Notes')}${hpPersonalArea()}</section></div>
  </div>`;
}
// Current cohort turned on, but no cohort's window is open right now: when it opens.
function hpCohortNote() {
  if (!hOn('cohort') || (S.helper.cohorts || []).some(hpHasCohort)) return '';
  const now = Date.now(), next = (S.helper.cohorts || []).map(hpWin).filter(w => w && w.to >= now).sort((a, b) => a.from - b.from)[0];
  return `<p class="muted small hp-cohort-note">Current cohort: Available during Academy Week${next ? ' · ' + hpWinText(next) : ''}</p>`;
}
const hpPlus = (act, label, attrs = '') => `<button class="add-plus small-plus" data-act="${act}" ${attrs} title="${label}" aria-label="${label}">+</button>`;
// Personal Notes: lined, with highlights (select words → Highlight), like Academy Week's Notes (app.js notesArea).
function hpPersonalArea() {
  const val = S.drafts['hp-personal'] ?? ((S.hpPersonal || {}).text || '');
  return `<div class="notes-wrap"><div class="notes-back" aria-hidden="true" data-back="hp-personal">${notesBack(val, notesHl('hp'))}</div>
    <textarea id="hp-personal" class="lined" data-hpp="1">${esc(val)}</textarea></div>`;
}
function hpBulletin() {
  return `<section class="box shaded admin-notes hp-bulletin">
    ${adminHead('Bulletin', '<button class="add-plus small-plus" data-act="adminNoteAdd" title="New sticky note" aria-label="New sticky note">+</button>')}
    ${hpTodoCard(S.helperEmail, S.hpTodos || [], 'helper')}
    ${stickiesHtml()}
  </section>`;
}
// The To Do List from Bella. On their page: what's open, then what they checked off this week. In Bella's pop-up: all of it.
function hpTodoCard(email, list, side) {
  const byMade = (a, b) => (a.created || 0) - (b.created || 0), week = Date.now() - 7 * 864e5;
  const open = list.filter(t => !t.done).sort(byMade);
  const done = list.filter(t => t.done && (side === 'staff' || (t.doneAt || 0) > week)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const line = t => `<li class="td-line td-row ${t.done ? 'done' : ''}">${circle(t.done, `data-act="hpTodo" data-email="${esc(email)}" data-id="${t.id}" aria-label="Check off"`)}
    <div class="td-main">${side === 'staff' ? `<span class="td-right"><button class="x" data-act="hpTodoDel" data-email="${esc(email)}" data-id="${t.id}" aria-label="Delete">×</button></span>` : ''}<span class="txt">${esc(t.text)}</span>${[t.helper && side === 'staff' ? 'added by ' + esc(t.by || 'them') : '', t.done && t.doneAt ? 'Done ' + hpWhen(t.doneAt) : ''].filter(Boolean).map(x => `<span class="td-note">${x}</span>`).join('')}</div></li>`;
  // Bella: the add line is always there. The helper: + opens it (for something Bella told them).
  const add = side === 'staff' ? `<div class="add-row"><input id="hpTodoIn" data-draft="hpTodo" data-hptodo="${esc(email)}" placeholder="Type a to-do for ${esc(hpFirst((hpByEmail(email) || {}).name))}, then Enter" value="${esc(S.drafts.hpTodo || '')}" autocomplete="off"></div>`
    : S.hpTodoAdd ? `<div class="add-row"><input id="hpTodoIn" data-draft="hpTodo" data-hptodo="${esc(email)}" data-hpclose="todo" placeholder="Type a to-do, then Enter" value="${esc(S.drafts.hpTodo || '')}" autocomplete="off"></div>` : '';
  return `<div class="td-card hp-td"><div class="td-head"><h3>To Do List</h3>${side === 'helper' ? `<span class="head-actions">${hpPlus('hpTodoNew', 'Add a to-do')}</span>` : ''}</div>${add}
    <div class="td-scroll" data-keep-scroll="hptd-${side}"><ul class="checks td-list">${open.map(line).join('') || `<li class="empty">${side === 'staff' ? 'Nothing on their list.' : 'Nothing on your list right now.'}</li>`}${done.map(line).join('')}</ul></div></div>`; // (scrolls inside the card: a long list ran out the bottom, behind the sticky notes)
}
// Notes from Bella (their page) / Notes with them (Bella's pop-up): the same notes, newest first.
function hpThread(email, list, mine, seen) {
  const sorted = [...list].sort((a, b) => (b.at || 0) - (a.at || 0)), k = 'hpNote-' + email;
  // + opens a new line with the cursor in it. Enter sends; Shift+Enter (or pasting) keeps more than one line. The box grows
  // with what's in it (styles.css caps it); left empty, it closes again.
  const open = (S.hpNoteAdd || {})[email];
  return `${mine === 'staff' ? `<div class="hp-tab-plus">${hpPlus('hpNoteNew', 'New note', `data-email="${esc(email)}"`)}</div>` : ''}
    ${open ? `<div class="add-row hp-note-add"><textarea id="hpNoteIn-${mine}" rows="1" data-grow data-draft="${esc(k)}" data-hpnote="${esc(email)}" data-hpclose="note">${esc(S.drafts[k] || '')}</textarea></div>` : ''}
    <ul class="hp-thread">${sorted.map(n => `<li class="hp-msg ${n.by === mine ? 'mine' : 'theirs'}${n.by !== mine && (n.at || 0) > seen ? ' new' : ''}">
      <div class="hp-msg-txt">${esc(n.text)}</div>
      <div class="hp-msg-meta">${esc(n.name || '')} · ${hpWhen(n.at)}${n.by === mine ? ` <button class="x hp-msg-x" data-act="hpNoteDel" data-email="${esc(email)}" data-id="${n.id}" aria-label="Delete note">×</button>` : ''}</div></li>`).join('')
      || '<li class="empty">No notes yet.</li>'}</ul>`;
}

/* ---------- Bella's side: the Staff page ---------- */
const hpByEmail = email => (S.helpers || []).find(h => h.id === email) || null;
const hpByName = name => (S.helpers || []).find(h => String(h.staffName || '').trim().toLowerCase() === String(name || '').trim().toLowerCase()) || null;
const hpUnread = h => !!h && ((S.hpNotesBy || {})[h.id] || []).some(n => n.by === 'helper' && (n.at || 0) > (h.staffSeen || 0));
const hpAnyUnread = () => (S.helpers || []).some(hpUnread);
// Their row on the Staff list and their edit window's title: the notepad icon (a dot when they've written a note you
// haven't read). Opens the Admin app pop-up (To-dos · Notes · Access).
function hpKeyBtn(name) {
  const h = hpByName(name);
  return h ? `<button class="eye hp-key ${hpUnread(h) ? 'unread' : ''}" data-act="hpOpen" data-email="${esc(h.id)}" title="Admin app: to-dos, notes and access" aria-label="Admin app: to-dos, notes and access">${HP_ICONS.note}</button>` : '';
}
let hpSubs = {};
function hpStaffWatch() {
  return [Store.watch('helpers', list => {
    S.helpers = list; hpSubsSync(); hpCohortSync(); render();
    // (helpers need each class's Academy Week dates: loaded here too, not only by the Admin page's Key Dates)
    if (!S.kdAt && !S.kdBusy && list.some(h => h.on && h.on.cohort) && typeof loadCohortDates === 'function') loadCohortDates();
  }),
    () => { Object.values(hpSubs).forEach(f => f()); hpSubs = {}; }];
}
function hpSubsSync() {
  const want = new Set((S.helpers || []).map(h => h.id));
  Object.keys(hpSubs).forEach(k => { if (!want.has(k)) { hpSubs[k](); delete hpSubs[k]; } });
  want.forEach(email => {
    if (hpSubs[email]) return;
    const a = Store.watch('helpers/' + email + '/notes', l => { S.hpNotesBy = { ...(S.hpNotesBy || {}), [email]: l }; render(); });
    const b = Store.watch('helpers/' + email + '/todos', l => { S.hpTodosBy = { ...(S.hpTodosBy || {}), [email]: l }; render(); });
    hpSubs[email] = () => { a(); b(); };
  });
}
// Current cohort = every Active cohort (not Test ones), kept current here whenever the cohort list or their access changes.
// Each one's window (from Key Dates' Academy Week start): 3 days before it starts through the day after it ends (Day 5 + 1).
const hpActiveKeys = () => S.cohorts.filter(c => /active/i.test(c.status || '') && !isTestCohort(c.key)).map(c => c.key);
// Midnight in Eastern time (whatever time zone this computer is in), so Bella's and Nick's apps always agree.
function hpEtMidnight(y, m, d) {
  const guess = Date.UTC(y, m - 1, d, 5); // (5 AM UTC = midnight EST, 1 AM EDT)
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(guess)));
  return guess - h * 3600e3;
}
function hpWindowOf(key) {
  const c = (S.kdCohorts || []).find(x => x.key === key);
  if (!c || !isIsoDate(c.academyStart)) return null;
  const [y, m, d] = c.academyStart.split('-').map(Number);
  return { from: hpEtMidnight(y, m, d - 3), to: hpEtMidnight(y, m, d + 6) - 1 };
}
function hpCohortSync() {
  if (amHelper() || !S.cohortsLoaded || !S.kdAt || S.kdErr) return; // (waits for Key Dates' fresh Academy Week dates; not from a failed load)
  const keys = hpActiveKeys();
  const wins = Object.fromEntries(keys.map(k => [k, hpWindowOf(k)]).filter(([, w]) => w));
  (S.helpers || []).forEach(h => {
    const want = h.on && h.on.cohort ? keys : [];
    const wantWins = Object.fromEntries(want.filter(k => wins[k]).map(k => [k, wins[k]]));
    const hadWins = Object.fromEntries(want.filter(k => (h.windows || {})[k]).map(k => [k, { from: h.windows[k].from, to: h.windows[k].to }]));
    if (JSON.stringify([...(h.cohorts || [])].sort()) !== JSON.stringify([...want].sort()) || JSON.stringify(hadWins) !== JSON.stringify(wantWins))
      Store.quiet.set('helpers/' + h.id, { cohorts: want, windows: wantWins }).catch(() => {});
  });
}
function hpModal() {
  const e = S.hpEd, h = e.email ? hpByEmail(e.email) : null;
  if (!h) {
    return `<div class="overlay" data-act="hpClose"><div class="modal small-modal hp-modal" data-stop>
      <div class="modal-head"><h2>${esc(e.name)} · Admin app</h2><button class="x big" data-act="hpClose" aria-label="Close">×</button></div>
      <div class="modal-body pad-top">
        <p class="muted small">Their own sign-in at admin.elevateemsacademy.com, with only what you turn on. They sign in with Google, so use their Gmail.</p>
        <label class="field">Their Google email<input id="hp-email" type="email" data-draft="hp-email" value="${esc(S.drafts['hp-email'] || '')}" placeholder="name@gmail.com" autocomplete="off"></label>
        ${e.err ? `<div class="alert">${esc(e.err)}</div>` : ''}
      </div>
      <div class="modal-foot"><span class="muted small">Starts with Scenario Library, Binders and Timesheets on.</span><button class="btn primary" data-act="hpCreate" ${e.busy ? 'disabled' : ''}>${e.busy ? 'Saving…' : 'Give access'}</button></div>
    </div></div>`;
  }
  const tab = e.tab || 'todos', first = hpFirst(h.name), todos = (S.hpTodosBy || {})[h.id] || [], notes = (S.hpNotesBy || {})[h.id] || [];
  const openN = todos.filter(t => !t.done).length;
  const tabBtn = (t, label) => `<button class="bag-tab ${tab === t ? 'on' : ''}" data-act="hpTab" data-t="${t}">${label}</button>`;
  const cohortNames = (h.cohorts || []).map(k => cname(k)).join(', ');
  const body = tab === 'access' ? `
      <p class="muted small">${esc(first)} signs in at admin.elevateemsacademy.com with Google (${esc(h.email || h.id)}) and sees only what’s on.</p>
      <div class="hp-switches">${HP_ITEMS.map(([k, label, what]) => `<label class="check-line hp-sw"><input type="checkbox" data-act="hpSwitch" data-k="${k}" ${h.on && h.on[k] ? 'checked' : ''}>
        <span><b>${label}</b> · ${what}${k === 'cohort' && h.on && h.on.cohort ? `<span class="muted small hp-now">${cohortNames ? 'Now: ' + esc(cohortNames) : 'No active cohort right now'}</span>` : ''}</span></label>`).join('')}</div>
      <p class="small hp-remove"><button class="link" data-act="hpRemove">${e.sure ? `Tap again to remove ${esc(first)}’s access` : `Remove ${esc(first)}’s access`}</button></p>`
    : tab === 'notes' ? hpThread(h.id, notes, 'staff', h.staffSeen || 0)
    : hpTodoCard(h.id, todos, 'staff');
  return `<div class="overlay" data-act="hpClose"><div class="modal hp-modal" data-stop>
    <div class="modal-head"><h2>${esc(h.name || first)} · Admin app</h2><button class="x big" data-act="hpClose" aria-label="Close">×</button></div>
    <div class="bag-tabs">${tabBtn('todos', `To-dos${openN ? ' <span class="count">' + openN + '</span>' : ''}`)}${tabBtn('notes', `Notes with ${esc(first)}${hpUnread(h) ? ' <span class="hp-dot" aria-label="new"></span>' : ''}`)}${tabBtn('access', 'Access')}</div>
    <div class="modal-body hp-body" data-keep-scroll="hp">${body}</div>
  </div></div>`;
}

/* ---------- Forms (their Forms tile) ---------- */
function hpFormsModal() {
  return `<div class="overlay" data-act="hpFormsClose"><div class="modal small-modal hp-forms" data-stop>
    <div class="modal-head"><h2>Forms</h2><button class="x big" data-act="hpFormsClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">${HP_FORMS.map(([group, list]) => `<p class="mini-head">${esc(group)}</p>
      <div class="hp-form-list">${list.map(([name, file], i) => `<button class="hp-form" data-act="hpFormView" data-g="${esc(group)}" data-i="${i}">${HP_ICONS.forms}<span>${esc(name)}</span></button>`).join('')}</div>`).join('')}
      <p class="muted small">Tap one to see it and print. Pick how many copies in the print window.</p></div>
  </div></div>`;
}
// One form, to look at and print (the same viewer as a scenario). Only some pages: copied into a new PDF first.
async function hpFormOpen(group, i) {
  const [name, file, pages] = (HP_FORMS.find(g => g[0] === group) || [, []])[1][i] || [];
  if (!file) return;
  const v = S.hpScen = { name, url: pages ? '' : file, err: '' }; render();
  if (!pages) return;
  try {
    const PDFLib = await loadPdfLib(), src = await PDFLib.PDFDocument.load(await (await fetch(file)).arrayBuffer()), out = await PDFLib.PDFDocument.create();
    (await out.copyPages(src, pages)).forEach(pg => out.addPage(pg));
    v.url = URL.createObjectURL(new Blob([await out.save()], { type: 'application/pdf' }));
  } catch (e) { v.err = 'Couldn’t open it: ' + e.message; }
  if (S.hpScen === v) render(); else if (v.url) URL.revokeObjectURL(v.url);
}

/* ---------- Binders (no names) ----------
   Like Prep's binder packets (packet.js bpMake), without the cover pages, and ONE binder's packet: they're all the same,
   so the print window's Copies makes the rest (an iPad can't hold hundreds of pages as pictures). Each sheet with an odd
   number of pages gets a blank one after it, so it prints double-sided. */
function hpBinModal() {
  const p = S.hpBin, list = cfg().packet.filter(x => !x.cover), dis = p.busy ? 'disabled' : '';
  if (p.seq) {
    const pages = pdfSeqHtml(p.seq); // (first: it names the packet for Print)
    return `<div class="overlay" data-act="hpBinClose"><div class="modal pdf packet-view" data-stop>
      <div class="modal-head"><h2>Binder Packet <span class="muted small">1 binder · ${p.sheets} sheets of paper</span></h2>
        <span class="panel-actions">${pdfPrintBtn(p.seq.key, 'Binder Packet', true)}
        <button class="x big" data-act="hpBinClose" aria-label="Close">×</button></span></div>
      <p class="bp-note">In the print window, set <b>Copies to ${p.n}</b> and print <b>double-sided</b> (flip on long edge).</p>
      ${pdfBlockedHtml(p.seq.key)}
      <div class="modal-body pdf-body">${pages}</div>
    </div></div>`;
  }
  return `<div class="overlay" data-act="hpBinClose"><div class="modal binder bp-modal" data-stop>
    <div class="modal-head"><h2>Binder Packets</h2>${p.busy ? '' : '<button class="x big" data-act="hpBinClose" aria-label="Close">×</button>'}</div>
    <div class="modal-body">
      <div class="packet-count"><span>Binders</span>
        <button class="btn tiny" data-act="hpBinN" data-by="-1" ${p.busy || p.n <= 1 ? 'disabled' : ''} aria-label="One fewer">−</button><b>${p.n}</b>
        <button class="btn tiny" data-act="hpBinN" data-by="1" ${p.busy || p.n >= 60 ? 'disabled' : ''} aria-label="One more">+</button></div>
      <p class="mini-head">Each binder’s packet</p>
      ${packetCounter(list, p.counts, 'hpBinCount', dis)}
      <p class="muted small">No names or cover pages. This makes one binder’s packet; you’ll set Copies to ${p.n} when you print.</p>
      ${p.err ? `<div class="alert">${esc(p.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${p.busy ? '<span class="muted small">Putting it together…</span>' : '<span></span>'}
      <button class="btn primary" data-act="hpBinMake" ${dis}>${p.busy ? 'Working…' : 'Make the PDF'}</button></div>
  </div></div>`;
}
async function hpBinMake() {
  const p = S.hpBin; p.busy = true; p.err = ''; render();
  try {
    const list = cfg().packet.filter(x => !x.cover).map(x => ({ ...x, copies: p.counts[packetKey(x)] ?? x.copies })).filter(x => x.copies);
    if (!list.length) throw new Error('Every sheet is at 0. Add at least one.');
    // Each file drawn once (pdfview.js); a Google Doc in the list comes from the Apps Script first.
    const urls = await Promise.all(list.map(async item => {
      if (item.pdf) return item.pdf;
      const PDFLib = await loadPdfLib(), doc = await packetSource(PDFLib, item);
      return URL.createObjectURL(new Blob([await doc.save()], { type: 'application/pdf' }));
    }));
    p.urls = urls;
    const drawn = await Promise.all(urls.map(u => pdfRender(u)));
    const bad = drawn.find(e => e.err); if (bad) throw new Error(bad.err);
    p.seq = [];
    list.forEach((item, k) => {
      const n = drawn[k].pages.length;
      for (let c = 0; c < item.copies; c++) {
        for (let i = 0; i < n; i++) p.seq.push({ url: urls[k], i });
        if (n % 2) p.seq.push({ blank: true }); // (the next sheet starts on a fresh piece of paper)
      }
    });
    p.sheets = p.seq.length / 2;
  } catch (e) { p.err = e.message; }
  p.busy = false; render();
}

/* ---------- A scenario, to look at and print (their Scenario Library) ---------- */
// They can't open Bella's Docs, so the Apps Script sends each one as a PDF.
function hpScenModal() {
  const v = S.hpScen;
  return `<div class="overlay" data-act="hpScenClose"><div class="modal pdf packet-view" data-stop>
    <div class="modal-head"><h2>${esc(v.name)}</h2>
      <span class="panel-actions">${v.url ? pdfPrintBtn(v.url, v.name, pdfReady(v.url)) : ''}
      <button class="x big" data-act="hpScenClose" aria-label="Close">×</button></span></div>
    ${v.url ? pdfBlockedHtml(v.url) : ''}
    <div class="modal-body pdf-body">${v.url ? pdfPagesHtml(v.url) // (every page as a picture: Safari on an iPad shows and prints only page 1 of a PDF: pdfview.js)
      : v.err ? `<div class="alert">${esc(v.err)}</div>` : '<p class="loading">Opening it…</p>'}</div>
  </div></div>`;
}
async function hpScenOpen(id) {
  const s = libById()[id]; if (!s) return;
  const v = S.hpScen = { id, name: s.name, url: '', err: '' }; render();
  try {
    const b64 = await Sheets.docPdf(id);
    if (!b64) throw new Error('Scenarios open here once the app is connected (not in sample mode).');
    v.url = URL.createObjectURL(new Blob([b64Bytes(b64)], { type: 'application/pdf' }));
  } catch (e) { v.err = e.message; }
  if (S.hpScen === v) render(); else if (v.url) URL.revokeObjectURL(v.url);
}
function hpScenClose() { const v = S.hpScen; if (v && v.url) { pdfForget(v.url); if (/^blob:/.test(v.url)) URL.revokeObjectURL(v.url); } S.hpScen = null; render(); }

/* ---------- Timesheets: the Staff Portal's timesheet, inside the app ----------
   Kept outside #app (like the link panel), so the app redrawing doesn't reload it while they type. The portal asks for
   this sign-in (staffToken?) and gets it back only from here. */
function hpSync() {
  let root = document.getElementById('hp-time-root');
  if (!S.hpTime) { if (root) root.remove(); return; }
  if (root) return;
  root = document.createElement('div'); root.id = 'hp-time-root';
  root.innerHTML = `<div class="overlay" data-act="hpTimeClose"><div class="modal hp-time" data-stop>
    <div class="modal-head"><h2>Timesheets</h2><span class="panel-actions"><button class="btn small" data-act="hpTimeReload">Check for changes</button>
      <button class="x big" data-act="hpTimeClose" aria-label="Close">×</button></span></div>
    <iframe id="hpTimeFrame" src="${STAFF_PORTAL_URL}/?embed=admin" title="Timesheets"></iframe></div></div>`;
  document.body.appendChild(root);
}
addEventListener('message', async e => {
  if (e.origin !== STAFF_PORTAL_URL || !e.data || e.data.type !== 'staffToken?' || !amHelper() || !S.hpTime) return;
  const frame = document.getElementById('hpTimeFrame');
  if (!frame || e.source !== frame.contentWindow) return;
  try { e.source.postMessage({ type: 'staffToken', token: await Store.idToken() }, STAFF_PORTAL_URL); } catch { /* closed */ }
});

/* ---------- Typing ---------- */
let hpPersonalT = 0;
function hpSavePersonal() {
  clearTimeout(hpPersonalT);
  const text = S.drafts['hp-personal'];
  if (text === undefined) return;
  Store.quiet.set(hp('data/personal'), { text }).then(() => { if (S.drafts['hp-personal'] === text) delete S.drafts['hp-personal']; }).catch(err => toast('Not saved: ' + err.message));
}
function hpInput(t) {
  if (!t.dataset || !t.dataset.hpp) return false;
  S.drafts['hp-personal'] = t.value; syncBack(t); hlHide();
  clearTimeout(hpPersonalT); hpPersonalT = setTimeout(hpSavePersonal, 800);
  return true;
}
document.addEventListener('focusout', e => {
  const t = e.target, d = t.dataset || {};
  if (d.hpp && !S.rendering) hpSavePersonal();
  if (d.hpclose && !S.rendering && !t.value.trim()) setTimeout(() => { // (an add line left empty closes again)
    if (document.activeElement === t || t.value.trim()) return;
    if (d.hpclose === 'note') S.hpNoteAdd = { ...(S.hpNoteAdd || {}), [d.hpnote]: false }; else S.hpTodoAdd = false;
    render();
  }, 150);
});
const hpFocus = id => setTimeout(() => { const el = document.getElementById(id); if (el) { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } }, 0);
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === 'Enter' && !e.shiftKey && t.dataset && t.dataset.hpnote) { e.preventDefault(); act('hpNoteSend', t); return; }
  if (e.key === 'Enter' && t.dataset && t.dataset.hptodo) { e.preventDefault(); act('hpTodoAdd', t); return; }
  if (e.key === 'Escape') { // (the top pop-up first)
    const close = S.hpScen ? 'hpScenClose' : S.hpTime ? 'hpTimeClose' : S.hpBin ? 'hpBinClose' : S.hpForms ? 'hpFormsClose' : S.hpEd ? 'hpClose' : '';
    if (close) { e.preventDefault(); e.stopPropagation(); act(close); }
  }
}, true);

/* ---------- Clicks ---------- */
async function hpAct(a, el = {}) {
  const d = el.dataset || {};
  switch (a) {
    // Their page
    case 'hpBinOpen': S.hpBin = { n: 1, counts: {}, busy: false, err: '' }; render(); return true;
    case 'hpBinClose': if (S.hpBin && S.hpBin.busy) return true; if (S.hpBin && S.hpBin.seq && S.hpBin.seq.key) pdfForget(S.hpBin.seq.key); (S.hpBin && S.hpBin.urls || []).forEach(u => { pdfForget(u); if (/^blob:/.test(u)) URL.revokeObjectURL(u); }); S.hpBin = null; render(); return true;
    case 'hpBinN': if (S.hpBin.busy) return true; S.hpBin.n = Math.max(1, Math.min(60, S.hpBin.n + Number(d.by))); render(); return true;
    case 'hpBinCount': {
      const cur = cfg().packet.find(x => packetKey(x) === d.k); if (!cur || S.hpBin.busy) return true;
      S.hpBin.counts[d.k] = Math.max(0, Math.min(99, (S.hpBin.counts[d.k] ?? cur.copies) + Number(d.by))); render(); return true;
    }
    case 'hpBinMake': await hpBinMake(); return true;
    case 'hpScenView': await hpScenOpen(d.id); return true;
    case 'hpScenClose': hpScenClose(); return true;
    case 'hpTimeOpen': S.menuOpen = false; S.navOpen = false; S.hpTime = true; render(); return true;
    case 'hpFormsOpen': S.hpForms = true; render(); return true;
    case 'hpFormsClose': S.hpForms = false; render(); return true;
    case 'hpFormView': await hpFormOpen(d.g, Number(d.i)); return true;
    case 'hpTodoNew': S.hpTodoAdd = true; render(); hpFocus('hpTodoIn'); return true;
    case 'hpNoteNew': S.hpNoteAdd = { ...(S.hpNoteAdd || {}), [d.email]: true }; render(); hpFocus('hpNoteIn-' + (amHelper() ? 'helper' : 'staff')); return true;
    case 'hpPersonalLine': {
      const t = document.getElementById('hp-personal'); if (!t) return true;
      if (t.value && !/\n$/.test(t.value)) t.value += '\n';
      S.drafts['hp-personal'] = t.value; syncBack(t); hpSavePersonal(); t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.scrollTop = t.scrollHeight; return true;
    }
    case 'hpTimeClose': S.hpTime = false; render(); return true;
    case 'hpTimeReload': { const f = document.getElementById('hpTimeFrame'); if (f) f.src = f.src; return true; }
    // Both sides
    case 'hpTodo': {
      const list = amHelper() ? S.hpTodos || [] : (S.hpTodosBy || {})[d.email] || [], t = list.find(x => x.id === d.id); if (!t) return true;
      await Store.set('helpers/' + d.email + '/todos/' + d.id, t.done ? { done: false, doneAt: null } : { done: true, doneAt: Date.now() }); return true;
    }
    case 'hpNoteSend': {
      const k = 'hpNote-' + d.hpnote, text = String(S.drafts[k] || el.value || '').replace(/\s+$/, '').replace(/^\s*\n/, ''); if (!text.trim()) return true;
      delete S.drafts[k]; el.value = ''; el.style.height = ''; S.hpNoteAdd = { ...(S.hpNoteAdd || {}), [d.hpnote]: false };
      await Store.add('helpers/' + d.hpnote + '/notes', amHelper() ? { text, by: 'helper', name: hpFirst(S.helper.name), at: Date.now() } : { text, by: 'staff', name: meName(), at: Date.now() });
      if (!amHelper()) Store.quiet.set('helpers/' + d.hpnote, { staffSeen: Date.now() }).catch(() => {});
      return true;
    }
    case 'hpNoteDel': await Store.del('helpers/' + d.email + '/notes/' + d.id); return true;
    // Bella's pop-up
    case 'hpOpen': {
      const h = d.email ? hpByEmail(d.email) : hpByName(d.name);
      if (h) { S.hpEd = { email: h.id, tab: hpUnread(h) ? 'notes' : 'todos' }; if (hpUnread(h)) Store.quiet.set('helpers/' + h.id, { staffSeen: Date.now() }).catch(() => {}); }
      else {
        const p = ((S.staffAll && S.staffAll.people) || []).find(x => x.name === d.name) || {};
        S.hpEd = { name: d.name, email: '' }; S.drafts['hp-email'] = p.email || '';
      }
      render(); return true;
    }
    case 'hpClose': S.hpEd = null; delete S.drafts.hpTodo; render(); return true;
    case 'hpTab': {
      S.hpEd.tab = d.t; S.hpEd.sure = false; render();
      const h = hpByEmail(S.hpEd.email); if (d.t === 'notes' && hpUnread(h)) Store.quiet.set('helpers/' + h.id, { staffSeen: Date.now() }).catch(() => {});
      return true;
    }
    case 'hpCreate': {
      const e = S.hpEd, email = String(S.drafts['hp-email'] || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { e.err = 'Type their Google email.'; render(); return true; }
      if (STAFF_EMAILS.includes(email)) { e.err = 'That’s already a full Admin account.'; render(); return true; }
      e.busy = true; e.err = ''; render();
      try {
        await Store.set('helpers/' + email, { name: e.name, staffName: e.name, email, on: { library: true, binders: true, timesheets: true, cohort: false }, cohorts: [], created: Date.now() }, false);
        S.hpEd = { email, tab: 'access' }; delete S.drafts['hp-email'];
        toast(`${hpFirst(e.name)} can sign in now at admin.elevateemsacademy.com.`);
      } catch (err) { e.busy = false; e.err = err.message; }
      render(); return true;
    }
    case 'hpSwitch': {
      const h = hpByEmail(S.hpEd.email); if (!h) return true;
      const on = !!el.checked, patch = { on: { [d.k]: on } };
      if (d.k === 'cohort') patch.cohorts = on ? hpActiveKeys() : [];
      await Store.set('helpers/' + h.id, patch); return true;
    }
    case 'hpRemove': {
      const e = S.hpEd; if (!e.sure) { e.sure = true; render(); return true; }
      const h = hpByEmail(e.email); S.hpEd = null;
      if (h) { await Store.del('helpers/' + h.id); toast(`${hpFirst(h.name)} can’t sign in anymore. Their notes and to-dos are kept if you give access again.`); }
      render(); return true;
    }
    case 'hpTodoAdd': {
      const text = String(S.drafts.hpTodo || el.value || '').trim(); if (!text) return true;
      delete S.drafts.hpTodo; el.value = ''; S.hpTodoAdd = false;
      await Store.add('helpers/' + d.hptodo + '/todos', { text, done: false, created: Date.now(), by: meName(), helper: amHelper() }); return true;
    }
    case 'hpTodoDel': await Store.del('helpers/' + d.email + '/todos/' + d.id); return true;
  }
  return false;
}

/* Elevate EMS Admin (was Academy Week Admin): Bella's organizer for each cohort.
   Two sides, switched in the header:
   - Course: the whole cohort from setup on (cohort info from the sheet, Setup Checklist,
     Changes for future classes, Notes).
   - Academy Week: Day (planner boxes you can drag around), Week (Day 1-5 side by side; drag
     to-dos between days), Schedule, Students (skills status, patient contacts + fix notes,
     attendance/warnings).
   Admin (the logo or the Admin button): the business side, not tied to a cohort: admin.js.
   Plus Setup (templates and settings). Saving: store.js. Google Sheets: sheets.js.
   Scenarios (library, week plan, Additional Scenarios): scenario-ui.js + matcher.js.
   Emails (the Course page's Emails box, Gmail drafts, book codes): emails.js.
   Orientation rosters (to-dos, students' signatures, the roster PDF): roster.js + sigpad.js. */

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Phones show a student as "Last, Nickname" (or "Last, First" without one) instead of "Last, First (Nickname)".
// Display only: the saved name never changes. nmH = both, the right one shown by screen size; isPhone for <option> text.
const phoneName = n => { const m = String(n ?? '').match(/^([^,()]+),\s*([^()]*?)\s*(?:\(([^)]+)\))?\s*$/);
  return m ? m[1].trim() + ', ' + (m[3] || m[2]).trim() : String(n ?? ''); };
const nmH = n => { const sh = phoneName(n); return sh === String(n ?? '') ? esc(n) : `<span class="off-phone">${esc(n)}</span><span class="on-phone">${esc(sh)}</span>`; };
const isPhone = () => matchMedia('(max-width: 600px)').matches;
// Pop-up tab rows (Templates, Schedule Template, bag check, Scenario Library) swipe sideways on phones: the picked tab
// slides into view when it changes or the pop-up opens (not on every redraw, so a swipe stays put).
let tabsShown = '';
function tabsIntoView() {
  const on = [...document.querySelectorAll('.bag-tabs .bag-tab.on')], key = on.map(b => b.closest('.modal')?.className + ':' + b.textContent).join('|');
  if (key === tabsShown) return;
  tabsShown = key;
  on.forEach(b => { const row = b.parentElement; if (row.scrollWidth > row.clientWidth) row.scrollLeft = b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2; });
}
// No zooming on a phone (pinch or double-tap): the page is made to fit. (iPhones ignore the viewport's no-zoom, so the pinch itself is stopped.)
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem('aw-' + k); localStorage.setItem('aw-' + k, v); } catch { return null; } };

// Look (Settings → Preferences): each person's own, saved in meta/settings.themes by email so it follows them to
// every device; Navy header until they pick another. The last one used is kept on this device too, so index.html
// can put it on before anything draws (no flash of the wrong colors).
const THEMES = [['navy', 'Navy header'], ['warm', 'Warm work'], ['calm', 'Calm']];
const myTheme = () => {
  const t = S.settings && S.settings.themes && S.user && S.settings.themes[S.user.email];
  return THEMES.some(([k]) => k === t) ? t : 'navy';
};
function applyTheme(t = myTheme()) {
  const root = document.documentElement;
  if (root.dataset.theme === t) return;
  root.dataset.theme = t; pref('theme', t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === 'navy' ? '#0c2a43' : getComputedStyle(root).getPropertyValue('--bg').trim();
}

const VIEWS = ['admin', 'staff', 'testbank', 'inventory', 'course', 'day', 'week', 'schedule', 'students', 'settings'];
const AW_VIEWS = ['day', 'week', 'schedule', 'students']; // the Academy Week side
const S = {
  user: null, cohorts: [], cohortKey: pref('cohort'), sheet: null, sheetErr: null, loading: false,
  settings: null, shopping: [], updates: [], prevTodos: [],
  cohortDoc: null, studentsDoc: {}, contacts: [], warnings: [], days: {}, staff: {}, todos: [], packing: [],
  view: VIEWS.includes(pref('view')) ? pref('view') : 'day', day: null, open: null, bagOpen: false, bagTab: null, // bagOpen = day number while the bag pop-up is open (Prep is 0, so compare with false)
  menuOpen: false, schMenu: false, datePick: null, binderOpen: null, shareOpen: false, tplOpen: false, tplTab: 'every',
  schTplOpen: false, schTplTab: 1, schTplDraft: null, schTplDirty: false, schedule: {}, filter: 'all', search: '', drafts: {}, pcBusy: {}, pcPend: {}, pcType: null, dragging: null,
  // Scenarios: scenDocs = your saved tags, scenLive = Docs in the Drive folders (null until listed)
  scenDocs: {}, scenDocsAt: 0, scenLive: null, scenLiveAt: 0, scenErr: null,
  emailTpls: {}, bookCodes: [], emailLog: [], // emails.js
  rosterDocs: {}, rosterSigs: {}, roster: null, todosLoaded: false, // roster.js
  admin: {}, adminTodos: [], adminDates: [], adminNotes: [], // admin.js
  libOpen: false, libTab: 'scen', libSel: null, libDraft: null, libFilter: 'all', addonDraft: null, reqDraft: null, planOpen: false, place: null, match: null,
};
let unwatchCohort = [];
let unwatchGlobal = [];

/* ---------- Dates ---------- */
const isoOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const todayIso = () => isoOf(new Date());
const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const isIsoDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
// The cohort sheet's settings box (JBL code, dates, Meet link, review dates). Blank = not set yet.
const cohortInfo = () => (S.sheet && S.sheet.info) || {};
// Orientation/CPR times and the Academy Week location + instructions (kept with the app: cohorts/{key}.details).
// A blank orientation time is the usual 11:00 AM.
function courseExtra(doc = S.cohortDoc) {
  const x = { ...DEFAULTS.courseExtra, ...((doc && doc.details) || {}) };
  if (!String(x.orientTime || '').trim()) x.orientTime = DEFAULTS.courseExtra.orientTime;
  return x;
}
const EXTRA_KEYS = ['orientTime', 'cprTime', 'awLocation', 'awInfo'];
const longDate = s => parseIso(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
// "Oct 20" (for logs, where 10/20 could be misread as a count)
const monthDay = s => s ? parseIso(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
const shortDate = s => { if (!s) return ''; const d = parseIso(s); return (d.getMonth() + 1) + '/' + d.getDate(); };
function dayDate(n) {
  if (!S.sheet || !S.sheet.academyStart) return null;
  const d = parseIso(S.sheet.academyStart); d.setDate(d.getDate() + n - 1); return isoOf(d);
}
function weekDays() {
  const fromSheet = S.sheet && S.sheet.days && S.sheet.days.length ? S.sheet.days : null;
  const list = fromSheet || [1, 2, 3, 4, 5].map(n => ({ n, label: '', sub: '' }));
  return list.map(d => {
    const iso = dayDate(d.n);
    const label = d.label || (iso ? parseIso(iso).toLocaleDateString('en-US', { weekday: 'short' }) : '');
    return { ...d, label, iso };
  });
}
// Besides Day 1-5 there's Prep (before the week, day 0) and Finalize (after it, day 6).
const PREP = 0, FINAL = 6, ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const dayName = n => n === PREP ? 'Prep' : n === FINAL ? 'Finalize' : 'Day ' + n;
const curDay = () => S.day ?? 1;
const schedDay = () => Math.min(5, Math.max(1, curDay())); // the Schedule page only has Day 1-5
// Before the week → Prep; after it → Finalize; during it (or no start date) → null.
function phaseDay() {
  const days = weekDays().filter(d => d.iso);
  if (!days.length) return null;
  const t = todayIso();
  if (t < days[0].iso) return PREP;
  if (t > days[days.length - 1].iso) return FINAL;
  return null;
}
function currentWeekDay() {
  const t = todayIso();
  const hit = weekDays().find(d => d.iso === t);
  return hit ? hit.n : null;
}

/* ---------- Settings (saved ones win over defaults.js) ---------- */
const BOXES = { priorities: 'Bring Tomorrow', food: 'Food Order', todo: 'To Do', shopping: 'Shopping List', notes: 'Notes', packing: 'Packing List', docs: 'Documentation Checklist', scenarios: 'Academy Week Scenarios',
  info: 'Course Details', setup: 'Setup Checklist', emails: 'Emails', ctodo: 'Course To-Do', finalsteps: 'Final Steps' };
// Prep and Finalize have their own boxes and saved layouts; Day 1-5 share one.
// Finalize: the Documentation Checklist across the left two-thirds, Final Steps over Notes on the right (no To Do).
const BOARDS = {
  // (v4: Bring Tomorrow over Shopping, Notes over Food Order, each pair even: old saved box heights start fresh)
  day: { key: 'layout', v: 4, boxes: ['priorities', 'todo', 'shopping', 'notes', 'food'], def: [['priorities', 'shopping'], ['todo'], ['notes', 'food']] },
  // Prep (v6): Scenarios over Staffing (the Notes slot) on the left, To Do down the middle, Shopping over Packing on the
  // right; Shopping is as tall as Scenarios so the two line up (prepEven).
  prep: { key: 'prepLayout', v: 6, boxes: ['shopping', 'notes', 'todo', 'packing', 'scenarios'], def: [['scenarios', 'notes'], ['todo'], ['shopping', 'packing']] },
  final: { key: 'finalLayout', v: 3, boxes: ['docs', 'finalsteps', 'notes'], def: [['docs'], ['finalsteps', 'notes']], wideLeft: true },
  // Course page: Course Details + Notes on the left, Emails down the middle, the Setup Checklist down the right.
  // (Changes for Future Classes lives on the Admin page. Review sessions: the calendar pop-up in Course Details.)
  course: { key: 'courseLayout', v: 8, boxes: ['info', 'setup', 'emails', 'notes', 'ctodo'], def: [['info', 'notes'], ['emails'], ['setup']] },
  // Once every Setup Checklist item is checked: Course To-Do fills the right, the checklist shrinks to a bar under it.
  courseDone: { key: 'courseDoneLayout', v: 5, boxes: ['info', 'setup', 'emails', 'notes', 'ctodo'], def: [['info', 'notes'], ['emails'], ['ctodo', 'setup']] },
};
// Prep: the Shopping List gets the Academy Week Scenarios box's height, so the two line up across the page.
function prepEven() {
  const b = document.querySelector('.prep-board'); if (!b) return;
  const sc = b.querySelector('.box-scenarios'); if (!sc) return;
  b.style.setProperty('--prep-top', Math.round(sc.getBoundingClientRect().height) + 'px');
}
const boardOf = n => BOARDS[n === PREP ? 'prep' : n === FINAL ? 'final' : 'day'];
const LAYOUT_VERSION = 2; // bumped when the default changes, so an older saved layout doesn't stick
const layoutV = board => board.v || LAYOUT_VERSION; // a board can bump its own (Prep v6 = Scenarios/Staffing · To Do · Shopping/Packing)
function cfg() {
  const s = S.settings || {};
  const board = S.view === 'course' ? (setupComplete() ? BOARDS.courseDone : BOARDS.course) : boardOf(curDay()), saved = s[board.key];
  return {
    checklist: s.checklist || DEFAULTS.checklist,
    dayNotes: s.dayNotes || {},
    packing: s.packingList || DEFAULTS.packingList || [],
    setup: s.setupList || DEFAULTS.setupList,
    courseTodo: withDefaultDue('ctodo-', s.courseTodoList || DEFAULTS.courseTodoList),
    binder: s.binderList || DEFAULTS.binderList,
    packet: binderPacket(s.binderCopies),
    docs: fixDocs({ ...DEFAULTS.docChecklist, ...(s.docChecklist || {}) }),
    weekH: s.weekH || null,
    bag: s.bag || DEFAULTS.bag,
    someBags: s.someBags || {},
    skipStaff: s.skipStaff || DEFAULTS.skipStaff,
    bagCount: DEFAULTS.bagCount,
    board,
    layout: validLayout(saved, board) || board.def,
    heights: (validLayout(saved, board) && saved.h) || {},
  };
}
// Firestore can't store nested arrays, so the layout is saved as
// { v, c0: [...], c1: [...], c2: [...], h: { box: heightInPx } }.
function validLayout(l, board) {
  if (!l || l.v !== layoutV(board)) return null;
  const cols = [l.c0 || [], l.c1 || [], l.c2 || []].slice(0, board.def.length).map(c => c.filter(b => board.boxes.includes(b)));
  const seen = new Set(cols.flat());
  // A box added later still shows up, in the column it starts in.
  board.boxes.forEach(b => { if (!seen.has(b)) cols[Math.max(0, board.def.findIndex(c => c.includes(b)))].push(b); });
  return cols;
}
function bagSections() {
  return cfg().bag.map(sec => ({
    name: sec.name,
    items: sec.items.map(raw => {
      const some = /\*\*\*\s*$/.test(raw);
      const name = raw.replace(/\s*\*\*\*\s*$/, '').trim();
      return { id: slug(sec.name + ' ' + name), name, some };
    }),
  }));
}
function bagCarries(item, bagNo) {
  if (!item.some) return true;
  const list = cfg().someBags[item.id];
  return !list || list.includes(bagNo);
}
const bagsInUse = () => (S.cohortDoc && S.cohortDoc.bagsInUse) || Array.from({ length: cfg().bagCount }, (_, i) => i + 1);
const isBagItem = text => /bags? check|check bags?|verify bags?|put together\W+(verify\W+)?bags?/i.test(text); // ("Bag check", "Check bag(s)", "Verify bags", "Put together bags", "Put together/verify bags")
// The binder packet's sheets with this program's copy counts (Setup → Templates → Prep; 0 = left out). The cover is always 1.
const packetKey = x => x.cover ? 'cover' : x.pdf;
const binderPacket = (copies = {}) => DEFAULTS.binderPacket.map(x => ({ ...x, copies: x.cover ? 1 : copies[packetKey(x)] ?? x.copies }));
const packetLine = x => `${x.copies > 1 ? x.copies + '× ' : ''}${x.name}`;
// −/+ rows for a packet's copy counts (counts: { key: n }); act gets data-k and data-by.
// The count between − and +: a box you can type into (typed = true; saved on change by pkNumSet in paperwork.js), else plain.
const pkNum = (n, act, k, name, dis, typed) => typed
  ? `<input class="pk-num" type="text" inputmode="numeric" maxlength="2" value="${n}" data-pkset="${act}" data-k="${esc(k)}" aria-label="How many ${esc(name)}" autocomplete="off" ${dis}>`
  : `<b>${n}</b>`;
function packetCounter(list, counts, act, dis = '', typed = false) {
  return `<div class="pk-rows">${list.map(x => { const k = packetKey(x), n = x.cover ? 1 : counts[k] ?? x.copies;
    return `<div class="pk-row ${n ? '' : 'off'}"><span class="pk-name">${esc(x.name)}${n ? '' : ' <span class="muted small">(left out)</span>'}</span>
      ${x.cover ? '<span class="pk-fixed muted small">1 per student</span>' : `<span class="pk-ctl"><button type="button" class="btn tiny" data-act="${act}" data-k="${esc(k)}" data-by="-1" ${n <= 0 || dis ? 'disabled' : ''} aria-label="One fewer ${esc(x.name)}">−</button>
        ${pkNum(n, act, k, x.name, dis, typed)}<button type="button" class="btn tiny" data-act="${act}" data-k="${esc(k)}" data-by="1" ${n >= 99 || dis ? 'disabled' : ''} aria-label="One more ${esc(x.name)}">+</button></span>`}</div>`; }).join('')}</div>`;
}
const isBinderItem = text => /binder cover/i.test(text);
const isBinderList = text => /prepare (student )?binders/i.test(text); // gets the list icon (what goes in each binder) and the binder packet's Print
const isShirtItem = text => /ship.*shirt/i.test(text); // Course To-Do: gets the Print packet button (packet.js)
// Academy Week to-dos for the evaluation forms (eval.html): their QR button opens that form's QR code.
// (Peer: "peer" and "eval" anywhere in it. Student Feedback: "eval" with instructor / course / staff anywhere, or "student/course feedback".)
const evalKindOf = text => /\bpeer\b/i.test(text) && /eval/i.test(text) ? 'peer'
  : (/eval/i.test(text) && /\b(instructors?|course|staff)\b/i.test(text)) || /(student|course) feedback|feedback form/i.test(text) ? 'feedback' : null;
const EVAL_TITLES = { peer: 'Peer Evaluation', feedback: 'Instructor & Course Feedback' };
const QR_ICON = '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h3v3h-3zM17.5 17.5h3v3h-3zM14 20.5h.5M20.5 14v.5"/></svg>';

/* ---------- To-dos and priorities (one collection, kind = todo | priority) ---------- */
const orderOf = t => t.order ?? t.created ?? 0;
const itemsFor = (n, kind) => S.todos.filter(t => (t.kind || 'todo') === kind && (t.day ?? 1) === n).sort((a, b) => orderOf(a) - orderOf(b));

// Repeat to-dos (Setup → Day Templates) are copied into a cohort as ordinary
// to-dos the first time it's opened, so they can be checked, dragged or deleted.
// Ids are fixed (rep-{day}-{text}) so the same one is never added twice.
const repeatId = (n, text) => 'rep-' + n + '-' + slug(text);
function templateFor(tpl, n) {
  const every = n >= 1 && n <= 5 ? (tpl.everyDay || []) : []; // "every day" means Day 1-5, not Prep/Finalize
  const all = [...every, ...((tpl.days || {})[n] || [])].map(tplText); // (without a "[due …]" ending)
  return all.filter((t, i) => all.findIndex(x => slug(x) === slug(t)) === i);
}
// Template to-dos this cohort doesn't have yet (skipping ones you deleted on purpose).
function missingRepeats(tpl = cfg().checklist) {
  const have = new Set(S.todos.map(t => t.id));
  const removed = (S.cohortDoc && S.cohortDoc.removedRepeats) || {};
  const out = [];
  ALL_DAYS.forEach(n => templateFor(tpl, n).forEach((text, i) => {
    const id = repeatId(n, text);
    if (!have.has(id) && !removed[id]) out.push({ id, text, n, i });
  }));
  return out;
}
function addRepeats(list) {
  return Promise.all(list.map(({ id, text, n, i }) => {
    const checks = (S.days[n] && S.days[n].checks) || {}; // ticked back when it was the Daily Checklist
    return Store.quiet.set(P('todos/' + id), { text, done: !!checks[slug(text)], day: n, kind: 'todo', order: (i + 1) * 1000, created: Date.now(), repeat: true }, false);
  }));
}
// The packing list (Prep page) works the same way: copied once, ids pack-{text}.
function missingPacking(list = cfg().packing) {
  const have = new Set(S.packing.map(x => x.id));
  const removed = (S.cohortDoc && S.cohortDoc.removedRepeats) || {};
  return list.map((text, i) => ({ id: 'pack-' + slug(text), text, i })).filter(x => !have.has(x.id) && !removed[x.id])
    .filter((x, j, arr) => arr.findIndex(y => y.id === x.id) === j);
}
const addPacking = list => Promise.all(list.map(({ id, text, i }) =>
  Store.quiet.set(P('packing/' + id), { text, packed: false, order: (i + 1) * 1000, created: Date.now(), repeat: true }, false)));

// The Course page's Setup Checklist (Setup → Templates → Course Setup) is copied the same way.
// It's kept with the to-dos as kind 'setup' on day SETUP, so checking, dragging, editing and
// highlighting all work as on the Day page. A "# " line is a heading. "Do before next cohort"
// changes are kind 'next' on the same day.
const SETUP = -1;
const setupLine = raw => { const heading = /^#/.test(raw); const text = tplText(raw.replace(/^#+\s*/, '')); return { heading, text, id: (heading ? 'setuph-' : 'setup-') + slug(text) }; };
function missingSetup(list = cfg().setup) {
  const have = new Set(S.todos.map(x => x.id));
  const removed = (S.cohortDoc && S.cohortDoc.removedRepeats) || {};
  return list.map((raw, i) => ({ ...setupLine(raw), i })).filter(x => x.text && !have.has(x.id) && !removed[x.id])
    .filter((x, j, arr) => arr.findIndex(y => y.id === x.id) === j);
}
// A cohort that has already had orientation gets the list already checked off.
function addSetup(list, { done = false } = {}) {
  return Promise.all(list.map(({ id, text, heading, i }) =>
    Store.quiet.set(P('todos/' + id), { text, heading, done: !heading && done, day: SETUP, kind: 'setup', order: (i + 1) * 1000, created: Date.now(), repeat: true }, false)));
}
// The Course To-Do (shows once the Setup Checklist is done) starts from Setup → Templates → Course Setup too:
// kind 'ctodo' on day SETUP, ids ctodo-{text}.
function missingCtodo(list = cfg().courseTodo) {
  const have = new Set(S.todos.map(x => x.id));
  const removed = (S.cohortDoc && S.cohortDoc.removedRepeats) || {};
  return list.map((raw, i) => ({ id: 'ctodo-' + slug(tplText(raw)), text: tplText(raw), i })).filter(x => x.text && !have.has(x.id) && !removed[x.id])
    .filter((x, j, arr) => arr.findIndex(y => y.id === x.id) === j);
}
const addCtodo = list => Promise.all(list.map(({ id, text, i }) =>
  Store.quiet.set(P('todos/' + id), { text, done: false, day: SETUP, kind: 'ctodo', order: (i + 1) * 1000, created: Date.now(), repeat: true }, false)));
const pastOrientation = () => { const f = cohortInfo().firstDay; return isIsoDate(f) && f < todayIso(); };

let seeding = false;
async function seedRepeats() {
  const key = S.cohortKey, doc = S.cohortDoc || {}, path = 'cohorts/' + key;
  if (seeding || (doc.repeatsAdded && doc.packingAdded && doc.setupAdded && doc.ctodoAdded)) return;
  seeding = true;
  try {
    // claim() is false when Nick's computer got there first.
    if (!doc.repeatsAdded && await Store.claim(path, 'repeatsAdded') && key === S.cohortKey) await addRepeats(missingRepeats());
    if (!doc.packingAdded && await Store.claim(path, 'packingAdded') && key === S.cohortKey) await addPacking(missingPacking());
    if (!doc.setupAdded && await Store.claim(path, 'setupAdded') && key === S.cohortKey) await addSetup(missingSetup(), { done: pastOrientation() });
    if (!doc.ctodoAdded && await Store.claim(path, 'ctodoAdded') && key === S.cohortKey) await addCtodo(missingCtodo());
  } catch (e) { console.warn('Repeat to-dos not added yet:', e.message); }
  finally { seeding = false; }
}

// "Register course with VAOEMS" came after most cohorts' Setup Checklists were copied: it's added once to each
// (checked already when orientation has passed, so a running cohort's list doesn't open back up), and once to
// a saved Course Setup template. Its button types the course # into Course Details (AF4).
const VAOEMS_ITEM = 'Register course with VAOEMS (course #)';
let vaoemsTried = null, vaoemsTplTried = false;
async function seedVaoems() {
  const key = S.cohortKey, doc = S.cohortDoc, st = S.settings;
  if (st && st.setupList && !st.vaoemsAdded && !st.setupList.some(l => /vaoems/i.test(l)) && !vaoemsTplTried) {
    vaoemsTplTried = true;
    try {
      if (await Store.claim('meta/settings', 'vaoemsAdded')) {
        const list = [...st.setupList], at = list.findIndex(l => /odemsa/i.test(l) && !/^#/.test(l));
        list.splice(at >= 0 ? at + 1 : list.length, 0, VAOEMS_ITEM);
        await Store.quiet.set('meta/settings', { setupList: list });
      }
    } catch (e) { console.warn('VAOEMS template item not added:', e.message); }
  }
  if (!S.sheet || !doc || !S.todosLoaded || doc.vaoemsAdded || vaoemsTried === key) return;
  vaoemsTried = key;
  try {
    if (!(await Store.claim('cohorts/' + key, 'vaoemsAdded')) || key !== S.cohortKey || !doc.setupAdded) return; // a new cohort gets it from the template
    const id = setupLine(VAOEMS_ITEM).id;
    if (S.todos.some(t => t.kind === 'setup' && /vaoems/i.test(t.text || '')) || (doc.removedRepeats || {})[id]) return;
    const ref = itemsFor(SETUP, 'setup').find(t => !t.heading && /odemsa/i.test(t.text || ''));
    await Store.quiet.set(P('todos/' + id), { text: VAOEMS_ITEM, heading: false, done: pastOrientation(), day: SETUP, kind: 'setup',
      order: ref ? orderOf(ref) + 1 : 99000, created: Date.now(), repeat: true }, false);
  } catch (e) { console.warn('VAOEMS item not added:', e.message); }
}

// Oct 27, 2026: "Print binder covers", "Print skills sheets" and "Put together binders" became one Prep to-do,
// "Prepare student binders" (its Print makes every student's packet, covers included). Done once to the Prep template
// (and the binder paperwork list: 2 backboarding, 7 splinting, 2 traction splints), and once to each cohort that
// already has its to-dos (checked if all three were).
const BINDER_OLD = /^(print binder covers|print skills sheets|put together binders|prepare binders)$/i, BINDER_ITEM = 'Prepare student binders';
let binderTplTried = false, binderTried = null, spinalTried = false;
// Dec 8, 2026: "Print certificates" on the Prep to-dos (printer icon: certificates.js): added to the template once, and
// once to each cohort that already has its to-dos (after "Prepare student binders", or at the end).
const CERT_ITEM = 'Print certificates';
let certTplTried = false, certTried = null;
async function seedCertPrep() {
  const st = S.settings;
  if (st && st.checklist && !st.certPrep && !certTplTried) {
    certTplTried = true;
    try {
      if (await Store.claim('meta/settings', 'certPrep')) {
        const prep = [...((st.checklist.days || {})[PREP] || [])];
        if (!prep.some(l => /certificate/i.test(tplText(l)))) {
          const at = prep.findIndex(l => /prepare student binders/i.test(tplText(l)));
          prep.splice(at >= 0 ? at + 1 : prep.length, 0, CERT_ITEM);
          await Store.quiet.set('meta/settings', { checklist: { ...st.checklist, days: { ...(st.checklist.days || {}), [PREP]: prep } } });
        }
      }
    } catch (e) { console.warn('Certificates to-do not added to the template:', e.message); }
  }
  const key = S.cohortKey, doc = S.cohortDoc;
  if (!doc || !S.todosLoaded || !doc.repeatsAdded || doc.certPrep || certTried === key) return;
  certTried = key;
  try {
    if (!(await Store.claim('cohorts/' + key, 'certPrep')) || key !== S.cohortKey) return;
    const prep = S.todos.filter(t => (t.day ?? 1) === PREP && (t.kind || 'todo') === 'todo');
    if (prep.some(t => isCertItem(String(t.text || '')))) return;
    const binder = prep.find(t => /prepare student binders/i.test(String(t.text || '')));
    const id = repeatId(PREP, CERT_ITEM);
    await Store.quiet.set(P('todos/' + id), { text: CERT_ITEM, done: false, day: PREP, kind: 'todo',
      order: binder ? orderOf(binder) + 1 : Math.max(0, ...prep.map(orderOf)) + 1000, created: Date.now(), repeat: true }, false);
  } catch (e) { console.warn('Certificates to-do not added:', e.message); }
}
// Dec 8, 2026: "Print class paperwork" (printer icon: paperwork.js) and "Print daily schedules" (prints every day) on the
// Prep to-dos: added to the template once, and once to each cohort that already has its to-dos (after "Print certificates").
let paperTplTried = false, paperTried = null;
async function seedPaperPrep() {
  const st = S.settings, items = [PAPER_ITEM, SCHED_PRINT_ITEM];
  if (st && st.checklist && !st.paperPrep && !paperTplTried) {
    paperTplTried = true;
    try {
      if (await Store.claim('meta/settings', 'paperPrep')) {
        const prep = [...((st.checklist.days || {})[PREP] || [])], add = items.filter(x => !prep.some(l => tplText(l).toLowerCase() === x.toLowerCase()));
        if (add.length) {
          const at = prep.findIndex(l => isCertItem(tplText(l)));
          prep.splice(at >= 0 ? at + 1 : prep.length, 0, ...add);
          await Store.quiet.set('meta/settings', { checklist: { ...st.checklist, days: { ...(st.checklist.days || {}), [PREP]: prep } } });
        }
      }
    } catch (e) { console.warn('Paperwork to-dos not added to the template:', e.message); }
  }
  const key = S.cohortKey, doc = S.cohortDoc;
  if (!doc || !S.todosLoaded || !doc.repeatsAdded || doc.paperPrep || paperTried === key) return;
  paperTried = key;
  try {
    if (!(await Store.claim('cohorts/' + key, 'paperPrep')) || key !== S.cohortKey) return;
    const prep = S.todos.filter(t => (t.day ?? 1) === PREP && (t.kind || 'todo') === 'todo');
    const after = prep.find(t => isCertItem(String(t.text || ''))) || prep.find(t => /prepare student binders/i.test(String(t.text || '')));
    let order = after ? orderOf(after) + 0.1 : Math.max(0, ...prep.map(orderOf)) + 1000;
    for (const text of items) {
      if (prep.some(t => String(t.text || '').trim().toLowerCase() === text.toLowerCase())) continue;
      await Store.quiet.set(P('todos/' + repeatId(PREP, text)), { text, done: false, day: PREP, kind: 'todo', order, created: Date.now(), repeat: true }, false);
      order += after ? 0.1 : 1000;
    }
  } catch (e) { console.warn('Paperwork to-dos not added:', e.message); }
}
async function seedBinderPrep() {
  const st = S.settings;
  if (st && !st.binderPrep2 && !binderTplTried) {
    binderTplTried = true;
    try {
      if (await Store.claim('meta/settings', 'binderPrep2')) {
        const patch = {};
        if (st.checklist) {
          const prep = [...((st.checklist.days || {})[PREP] || [])], at = prep.findIndex(l => BINDER_OLD.test(tplText(l)));
          if (at >= 0) {
            const list = prep.filter(l => !BINDER_OLD.test(tplText(l)));
            if (!list.some(l => /prepare student binders/i.test(l))) list.splice(at, 0, BINDER_ITEM);
            patch.checklist = { ...st.checklist, days: { ...(st.checklist.days || {}), [PREP]: list } };
          }
        }
        if (st.binderList) patch.binderList = st.binderList.flatMap(l => /^3 backboarding$/i.test(l) ? ['2 Backboarding']
          : /^8 splinting$/i.test(l) ? ['7 Splinting', ...(st.binderList.some(x => /traction/i.test(x)) ? [] : ['2 Traction Splints'])] : [l]);
        if (Object.keys(patch).length) await Store.quiet.set('meta/settings', patch);
      }
    } catch (e) { console.warn('Binder template not updated:', e.message); }
  }
  // Dec 21: Backboarding (spinal) went to the end of the binder, after Traction Splints (once, for a list you've changed).
  if (st && !st.binderSpinalLast && !spinalTried && !amHelper()) {
    spinalTried = true;
    try {
      if (await Store.claim('meta/settings', 'binderSpinalLast') && st.binderList) {
        const spinal = st.binderList.filter(l => /backboard|spinal/i.test(l));
        if (spinal.length) await Store.quiet.set('meta/settings', { binderList: [...st.binderList.filter(l => !/backboard|spinal/i.test(l)), ...spinal] });
      }
    } catch (e) { console.warn('Binder list not reordered:', e.message); }
  }
  const key = S.cohortKey, doc = S.cohortDoc;
  if (!doc || !S.todosLoaded || !doc.repeatsAdded || doc.binderPrep2 || binderTried === key) return; // (a cohort without its to-dos yet gets the new template)
  binderTried = key;
  try {
    if (!(await Store.claim('cohorts/' + key, 'binderPrep2')) || key !== S.cohortKey) return;
    const old = S.todos.filter(t => (t.day ?? 1) === PREP && (t.kind || 'todo') === 'todo' && BINDER_OLD.test(String(t.text || '').trim()));
    if (!old.length) return;
    const id = repeatId(PREP, BINDER_ITEM);
    if (!S.todos.some(t => t.id === id)) await Store.quiet.set(P('todos/' + id), { text: BINDER_ITEM, done: old.every(t => t.done), day: PREP, kind: 'todo',
      order: Math.min(...old.map(orderOf)), created: Date.now(), repeat: true }, false);
    await Promise.all(old.map(t => Store.quiet.del(P('todos/' + t.id))));
    await Store.quiet.set('cohorts/' + key, { removedRepeats: Object.fromEntries(old.map(t => [t.id, true])) });
  } catch (e) { console.warn('Binder to-dos not combined:', e.message); }
}

// Oct 28, 2026: a saved Welcome / Academy Week instructions template (one you've edited) gets the same new fill-ins as
// the built-in ones: the CPR time, "the Richmond, VA area", and the Academy Week location + instructions. Once.
const EXTRA_SWAPS = [
  ['Held on {CPR date} in Richmond, VA.', 'Held on {CPR date}{if cpr time} from {CPR time}{end} in the Richmond, VA area.'],
  ['shared fridge with the ODEMSA staff', 'shared fridge on site'],
  ['**Old Dominion Emergency Medical Services Alliance (ODEMSA) address:** 7818 E Parham Rd Suite 911, Henrico, VA 23294', '**Address:** {academy week location}'],
  ['Walk into the building through the main entrance, check in with security, take the elevators down to the basement, and follow the signs for ODEMSA (suite 911).', '{academy week instructions}'],
];
let extrasTried = false;
async function seedEmailExtras() {
  const st = S.settings;
  if (!st || st.emailExtras1 || extrasTried || !S.emailTplsLoaded) return; // (after the saved templates have loaded)
  extrasTried = true;
  try {
    if (!(await Store.claim('meta/settings', 'emailExtras1'))) return;
    for (const id of ['welcome', 'aw-instructions']) {
      const t = S.emailTpls[id]; if (!t || typeof t.body !== 'string') continue;
      const body = EXTRA_SWAPS.reduce((b, [a, z]) => b.split(a).join(z), t.body);
      if (body !== t.body) await Store.quiet.set('emailTemplates/' + id, { body });
    }
  } catch (e) { console.warn('Email templates not updated:', e.message); }
}

/* ---------- Cohorts in order (for "the previous cohort") ---------- */
// "Spring 2027" → 2027.0, "Summer 2027" → 2027.33, "Fall 2027" → 2027.67. Test/QA/Custom ones aren't real classes.
const SEASONS = { winter: 0, spring: 0.1, summer: 0.4, fall: 0.7, autumn: 0.7 };
function cohortRank(key) {
  // Course Details' Season + Year first ("Hatzalah Spring 2027" → Spring 2027); Custom = not a regular class.
  const meta = cohortMeta(key), ms = String(meta.season || '').toLowerCase(), my = Number(meta.year);
  if (ms === 'custom') return null;
  if (SEASONS[ms] != null && my) return my + SEASONS[ms];
  const m = String(key).match(/^(winter|spring|summer|fall|autumn)\s+(\d{4})$/i);
  return m ? Number(m[2]) + SEASONS[m[1].toLowerCase()] : null;
}
// Each cohort's Season, Year and Display name (Course Details), all in one doc: meta/cohorts { "<key>": { season, year, display } }.
// The key (the name it was made with) never changes; the display name is what shows here, in the Student Hub and on the partner site.
const COHORT_SEASONS = ['Spring', 'Summer', 'Fall', 'Custom'];
const cohortMeta = key => ((S.cohortMeta || {})[key]) || {};
const cname = (key = S.cohortKey) => String(cohortMeta(key).display || '').trim() || key || '';
// What the name says: "Hatzalah Spring 2027" → Spring, 2027 (no season word = Custom).
function guessSeason(key) {
  const m = String(key).match(/\b(spring|summer|fall)\b/i), y = String(key).match(/\b(20\d\d)\b/);
  return { season: m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : 'Custom', year: y ? y[1] : '' };
}
// Season · Year for the Course Details box ("Spring 2027", "Custom · 2027").
function seasonText(key = S.cohortKey) {
  const meta = cohortMeta(key), g = guessSeason(key), season = meta.season || g.season, year = meta.year || g.year;
  return season === 'Custom' ? 'Custom' + (year ? ' · ' + year : '') : [season, year].filter(Boolean).join(' ');
}
function prevCohort(key = S.cohortKey) {
  const me = cohortRank(key);
  if (me == null) return null;
  return S.cohorts.map(c => ({ ...c, r: cohortRank(c.key) })).filter(c => c.r != null && c.r < me).sort((a, b) => b.r - a.r)[0] || null;
}
// The previous cohort's "Do before next cohort" list shows on this cohort's Setup Checklist.
let unwatchPrev = null, prevFor = null, prevReady = true; // prevReady: that cohort's list has arrived
function watchPrev() {
  const prev = prevCohort();
  const key = prev ? prev.key : null;
  if (key === prevFor) return;
  if (unwatchPrev) unwatchPrev();
  unwatchPrev = null; prevFor = key; S.prevTodos = []; prevReady = !key;
  if (key) unwatchPrev = Store.watch('cohorts/' + key + '/todos', list => { S.prevTodos = list.filter(x => x.kind === 'next'); prevReady = true; render(); });
}

// Unfinished to-dos from an earlier day move to today (only while the week is happening).
let rolling = false, rollAgain = false;
async function rollOver() {
  const t = currentWeekDay();
  if (!t) return;
  if (rolling) { rollAgain = true; return; } // to-dos changed mid-way (e.g. repeat ones just added): check again after
  // Prep to-dos stay on Prep. Bring Tomorrow (kind 'priority') not checked off rolls into today's Bring Tomorrow the same way.
  const late = S.todos.filter(x => ['todo', 'priority'].includes(x.kind || 'todo') && !x.done && (x.day ?? 1) >= 1 && (x.day ?? 1) < t);
  if (!late.length) return;
  rolling = true;
  try {
    await Promise.all(late.map(x => Store.quiet.set(P('todos/' + x.id), { day: t, rolledFrom: x.rolledFrom || x.day || 1 })));
  } finally {
    rolling = false;
    if (rollAgain) { rollAgain = false; rollOver(); }
  }
}

/* ---------- Students ---------- */
// "Not attending" (unchecked in the binder covers pop-up or a student's panel) is saved
// as cohorts/{key}.notAttending = { sid: true }, or { sid: 3 } when they dropped on Day 3.
// They stay on the roster but are left out of covers, squads and the counts.
function students() {
  if (!S.sheet) return [];
  const notAttending = (S.cohortDoc && S.cohortDoc.notAttending) || {};
  return S.sheet.students
    .filter(s => !/^blocked$/i.test(s.status))
    .map(s => {
      const sid = slug(s.name);
      const doc = S.studentsDoc[sid] || {};
      return {
        ...s, sid, out: !!notAttending[sid], droppedDay: typeof notAttending[sid] === 'number' ? notAttending[sid] : null,
        skill: doc.skill || 'on', behind: doc.behind || [], note: doc.note || '', minor: !!doc.minor,
        fixes: (doc.pwReview || {}).status === 'revisions' && !pwrFresh({ sid }) ? 1 : 0, // (paperwork: Needs revisions, not resubmitted yet)
        warns: S.warnings.filter(w => w.sid === sid).length,
      };
    })
    // A-Z by last name, then first, even when late enrollments were added to the bottom of the sheet.
    .sort((a, b) => {
      const x = coverName(a.name), y = coverName(b.name), cmp = (p, q) => p.localeCompare(q, 'en', { sensitivity: 'base' });
      return cmp(x.last, y.last) || cmp(x.first, y.first);
    });
}
const studentBySid = sid => students().find(s => s.sid === sid);
const attending = () => students().filter(s => !s.out);
const outLabel = s => s.droppedDay ? 'Dropped · Day ' + s.droppedDay : 'Not attending';
// Take a student out of the squads from day `from` on. Earlier days (and their printouts) keep them;
// a day that was only carrying squads forward gets its own copy without the name.
async function removeFromSquads(name, from) {
  for (let d = from; d <= 5; d++) {
    const own = S.schedule[d] && S.schedule[d].squads;
    if (d !== from && !own) continue; // follows an earlier day, which is already fixed
    const sq = squadsFor(d);
    if (!sq.count) continue;
    const s = JSON.parse(JSON.stringify(sq.s || {}));
    let hit = false;
    Object.values(s).forEach(team => ['A', 'B'].forEach(t => {
      if ((team[t] || []).includes(name)) { team[t] = team[t].filter(x => x !== name); hit = true; }
    }));
    if (hit) await saveSquads(d, { count: sq.count, s });
  }
}

/* ---------- Staff ---------- */
function isSkipped(name) {
  const n = name.trim().toLowerCase(), first = n.split(/\s+/)[0];
  return cfg().skipStaff.some(x => { x = x.trim().toLowerCase(); return x === n || x === first; });
}
function staffPeople() {
  if (!S.sheet || !S.sheet.staff) return [];
  return S.sheet.staff.filter(p => !isSkipped(p.name)).map(p => {
    const key = slug(p.name);
    return { ...p, key, lastDay: Math.max(...p.days), doc: S.staff[key] || {} };
  });
}
// Staff paperwork shown at the end of To Do: one "Staff roster" line and one
// "Timesheets (names)" line per day, plus "Pay ___" on each person's last day.
// On day n it also shows anything still missing from earlier days (tagged "unfinished").
function staffTasks(n, { carry = true } = {}) {
  const out = [];
  if (n === PREP || n === FINAL) return out;
  const people = staffPeople();
  // Pay data not here yet (no saved copy either: a new computer or cohort): Timesheets and Pay wait for it instead of guessing.
  const waiting = staffReady() && !staffCohortData();
  // An earlier day carries forward only once it's over (its date has passed): today's lines stay on today until tomorrow.
  const over = d => { const iso = dayDate(d); return !iso || iso < todayIso(); };
  const days = carry ? Array.from({ length: n }, (_, i) => i + 1).filter(d => d === n || over(d)) : [n];
  days.forEach(d => {
    const working = people.filter(p => p.days.includes(d));
    if (!working.length) return;
    const checks = (S.days[d] && S.days[d].checks) || {};
    const late = d < n ? d : null;
    if (!(late && checks['staff-roster'])) {
      out.push({ html: 'Staff roster signed', who: 'if BLS CEUs needed', done: !!checks['staff-roster'], late,
        attrs: `data-act="check" data-d="${d}" data-k="staff-roster"` });
    }
    // With the Staff Portal: who still hasn't put in their times that day (checks itself once everyone has).
    const co = staffCohortData(), iso = dayDate(d);
    const missing = co && iso && iso <= todayIso() ? working.filter(p => { const sp = staffPayFor(p.name); return !sp || sp.missing.includes(iso); }).map(p => p.name) : null;
    const tsDone = !!checks['timesheets'] || (missing && !missing.length);
    if (!waiting && !(late && tsDone)) {
      out.push({ html: 'Timesheets', who: missing ? (missing.length ? 'still to fill in: ' + missing.join(', ') : 'everyone’s in') : working.map(p => p.name).join(', '), done: tsDone, late,
        attrs: `data-act="check" data-d="${d}" data-k="timesheets"` });
    }
  });
  if (amHelper()) return out; // (a helper doesn't see staff pay or W-9s)
  // W-9: on their first day, until it's in (it ticks itself once their W-9 is in Payroll Docs).
  people.forEach(p => {
    const sp = staffReady() ? staffPayFor(p.name) : null, first = Math.min(...p.days);
    if (!sp || !sp.matched || !sp.w9 || sp.volunteer || sp.maxRole === 'Volunteer') return; // (volunteers aren't paid: no W-9)
    if (first === n || (carry && first < n && over(first) && !sp.w9.on)) out.push({ html: '📝 W-9 · ' + esc(p.name), sub: first === n ? 'first day' : '',
      done: !!sp.w9.on, late: first < n ? first : null, attrs: `data-act="w9Info" data-name="${esc(p.name)}"` });
  });
  people.forEach(p => {
    const sp = staffReady() ? staffPayFor(p.name) : null, paid = sp ? sp.paid : !!p.doc.paid;
    if (waiting || (sp && (sp.volunteer || sp.maxRole === 'Volunteer'))) return; // (volunteers aren't paid: no Pay line)
    if (p.lastDay === n || (carry && p.lastDay < n && over(p.lastDay) && !paid)) {
      out.push({ html: '💵 Pay ' + esc(p.name) + (sp && sp.unpaid > 0 ? ' · ' + money(sp.unpaid) : sp && sp.paid ? ' · ' + money(sp.total) : ''),
        sub: p.lastDay === n ? 'last day' : '', done: paid, late: p.lastDay < n ? p.lastDay : null,
        attrs: staffReady() ? `data-act="payOpen" data-name="${esc(p.name)}"` : `data-act="paid" data-key="${p.key}" data-name="${esc(p.name)}"` });
    }
  });
  return out;
}

/* ---------- Boot ---------- */
Store.onUser(async user => {
  S.authKnown = true; // until now, sign-in was still being checked (bootShell)
  // A helper (Dahlia, helper.js): only what Bella turned on for them. Anyone else is signed back out.
  const email = user ? String(user.email || '').toLowerCase() : '';
  const helper = user && !user.sample && !STAFF_EMAILS.includes(email) ? await helperSignIn(email) : null;
  if (user && !user.sample && !STAFF_EMAILS.includes(email) && !helper) {
    toast('That Google account doesn’t have access. Use your Elevate EMS account.');
    await Store.signOut();
    return;
  }
  S.helperEmail = helper ? email : ''; S.helper = helper;
  Store.setRedirect(helper ? p => p === 'meta/settings' ? hp('data/settings') : p : null);
  S.user = user;
  unwatchGlobal.forEach(u => u()); unwatchGlobal = [];
  unwatchCohort.forEach(u => u()); unwatchCohort = [];
  if (unwatchPrev) { unwatchPrev(); unwatchPrev = null; prevFor = null; prevReady = true; }
  watchAdminNext(null);
  S.cohortsLoaded = false;
  if (!user) { clearSheetCopies(); render(); return; }
  if (amHelper()) unwatchGlobal.push(...helperWatch()); // (a helper: their own page, and only what's turned on)
  else {
    unwatchGlobal.push(Store.watch('meta/settings', d => { S.settings = d; applyTheme(); render(); }));
    unwatchGlobal.push(Store.watch('meta/cohorts', d => { S.cohortMeta = d || {}; render(); })); // Season, Year, Display name
    unwatchGlobal.push(Store.watch('shopping', list => { S.shopping = list; render(); }));
    unwatchGlobal.push(Store.watch('updates', list => { S.updates = list; render(); }));
    unwatchGlobal.push(Store.watch('scenarios', list => { S.scenDocs = Object.fromEntries(list.map(d => [d.id, d])); S.scenDocsAt = Date.now(); render(); }));
    unwatchGlobal.push(Store.watch('emailTemplates', list => { S.emailTpls = Object.fromEntries(list.map(d => [d.id, d])); S.emailTplsLoaded = true; render(); }));
    unwatchGlobal.push(Store.watch('bookCodes', list => { S.bookCodes = list; render(); }));
    unwatchGlobal.push(Store.watch('privatePsych', list => { S.privPsych = Object.fromEntries(list.map(d => [d.id, d])); render(); })); // private psychomotor exams (Bulletin)
    unwatchGlobal.push(Store.watch('inquiryReplies', list => { S.inqTpls = Object.fromEntries(list.map(d => [d.id, d])); render(); }));
    unwatchGlobal.push(...adminWatch());
    unwatchGlobal.push(invWatch()); // Inventory (inventory.js)
    unwatchGlobal.push(...twWatch()); // Time Worked (timeclock.js): running timers + your week
    unwatchGlobal.push(...hpStaffWatch()); // helpers (Dahlia): their access, to-dos and notes (helper.js)
  }
  render();
  if (Sheets.flushOutbox) setTimeout(() => Sheets.flushOutbox(), 1500); // anything saved while offline last time
  // The last cohort used opens straight away (while the cohort list loads alongside it).
  if (amHelper() && S.cohortKey && !hpHasCohort(S.cohortKey)) S.cohortKey = null; // (a helper: only a cohort they have)
  const last = S.cohortKey;
  if (!S.cohorts.length) S.cohorts = keepCopy('cohorts') || []; // last list, until the fresh one arrives
  if (amHelper()) S.cohorts = S.cohorts.filter(c => hpHasCohort(c.key));
  if (last && !window.CALLS_ONLY && !window.QUICKLOG_ONLY && (!amHelper() || hpHasCohort(last))) selectCohort(last); // (the Inquiries and Quick Log pages don't open a cohort)
  try {
    S.cohorts = await Sheets.listCohorts();
    if (amHelper()) S.cohorts = S.cohorts.filter(c => hpHasCohort(c.key));
    keepCopy('cohorts', S.cohorts);
  } catch (e) { S.sheetErr = e.offline ? null : e.message; render(); return; } // (offline: the last list)
  S.cohortsLoaded = true;
  hpCohortSync(); // (a helper's Current cohort follows the Active ones)
  watchPrev();
  if (!amHelper() || hOn('library') || hOn('cohort')) loadScenarios(); // which scenario Docs are in the Drive folders (no need to wait)
  // Last one used; otherwise the active cohort that isn't the Test one.
  const pick = S.cohorts.find(c => c.key === S.cohortKey)
    || S.cohorts.find(c => /active/i.test(c.status) && !/^test/i.test(c.key))
    || S.cohorts.find(c => /active/i.test(c.status)) || S.cohorts[0];
  if (amHelper() && pick && pick.key !== last && !last) { selectCohort(pick.key, { keepView: true }); return; } // (a helper opens on their home page)
  if (pick && pick.key !== last && !window.CALLS_ONLY && !window.QUICKLOG_ONLY) selectCohort(pick.key); else render();
});

// The last sheet data for each cohort is kept in this browser, so a refresh can show the
// page at once; the fresh copy from the Google Sheet replaces it a moment later.
function sheetCopyKey(key) { return 'aw-sheet-' + key; }
function sheetCopy(key, data) {
  try {
    if (data === undefined) { const t = localStorage.getItem(sheetCopyKey(key)); return t ? JSON.parse(t) : null; }
    localStorage.setItem(sheetCopyKey(key), JSON.stringify(data));
  } catch { return null; }
}
// What you see stays what you see: a change made in the app goes into the saved copy too (shown first next time), and a
// fresh copy from the sheet gets anything still waiting in the outbox laid back on top (roster boxes, psychomotor results).
let copySaveT = 0;
function keepSheetCopy() { clearTimeout(copySaveT); copySaveT = setTimeout(() => { if (S.sheet && S.cohortKey) sheetCopy(S.cohortKey, S.sheet); }, 300); }
function pendingOnTop(key, data) {
  const ops = Sheets.outboxOps ? Sheets.outboxOps() : [];
  ops.filter(o => o.params && o.params.cohort === key).forEach(o => {
    const p = o.params;
    if (o.action === 'setRosterCells') { const st = (data.students || []).find(x => x.row === p.row && x.name === p.name); if (st) st.cells = { ...(st.cells || {}), ...p.cells }; }
    if (o.action === 'setPsychCells' && data.psych) { const pr = (data.psych.rows || []).find(x => x.row === p.row); if (pr) Object.assign(pr, p.cells); }
  });
}
// The Additional Psychomotor Exam Candidates table lines up under the In-Person table: its Medical / Trauma under the
// students' Medical / Trauma (Name under # + Student, Reason up to the psychomotor columns, Notes the rest). Measured
// after each draw; nothing to line up with (Roster view, phones) = its own widths.
function alignCandTable() {
  const pe = document.querySelector('.pe-table'), aw = document.querySelector('.roster.aw-table');
  if (!pe) return;
  const cols = pe.querySelectorAll('col'), subs = aw ? aw.querySelectorAll('thead tr.sub-head th.psy-col') : [];
  if (!aw || subs.length < 2 || innerWidth < 720) { cols.forEach(c => c.style.removeProperty('width')); return; }
  const L = pe.getBoundingClientRect().left, W = pe.getBoundingClientRect().width, at = el => el.getBoundingClientRect();
  const pc = aw.querySelector('thead th[data-k="pc"]'), med = at(subs[0]), tr = at(subs[1]);
  const w = [ (pc ? at(pc).left : med.left) - L, med.left - (pc ? at(pc).left : med.left), med.width, tr.width ];
  if (w.some(x => !(x > 0))) return;
  cols[0].style.width = w[0] + 'px'; cols[1].style.width = w[1] + 'px'; cols[2].style.width = w[2] + 'px'; cols[3].style.width = w[3] + 'px';
  cols[4].style.width = Math.max(80, W - w.reduce((a, b) => a + b, 0)) + 'px';
}
addEventListener('resize', alignCandTable);
function clearSheetCopies() { // (signing out also clears the other saved copies below)
  try { Object.keys(localStorage).filter(k => k.startsWith('aw-sheet-') || k.startsWith('aw-copy-')).forEach(k => localStorage.removeItem(k)); } catch {}
}
// The same for the other things that come from the Google Sheets or CertKeeper and take a few seconds:
// the cohort list, Key Dates' cohort dates and recerts, Info Requests. keepCopy(name) reads; keepCopy(name, data) saves.
function keepCopy(name, data) {
  try {
    if (data === undefined) { const t = localStorage.getItem('aw-copy-' + name); return t ? JSON.parse(t) : null; }
    localStorage.setItem('aw-copy-' + name, JSON.stringify(data));
  } catch { return null; }
}
function pickDay(key) {
  if (S.day != null) return;
  const saved = pref('day-' + key);
  S.day = currentWeekDay() ?? phaseDay() ?? (saved != null && !isNaN(saved) ? Number(saved) : 1);
}
// The side the date suggests: Course until a month before academy week (or while its start
// date isn't in the sheet yet), then Academy Week. Students and Setup stay put.
const AW_LEAD_DAYS = 30; // (about a month before Academy Week)
function sideByDate() {
  const start = S.sheet && S.sheet.academyStart;
  if (!isIsoDate(start)) return 'course';
  const from = parseIso(start); from.setDate(from.getDate() - AW_LEAD_DAYS);
  return todayIso() >= isoOf(from) ? 'aw' : 'course';
}
let sidePickedFor = null;
// Opening a cohort: its Students page (Course and Academy Week are a tap away in the header).
function pickSide(key) {
  if (sidePickedFor === key) return;
  sidePickedFor = key;
  if (['course', 'day', 'week', 'schedule', 'students'].includes(S.view)) S.view = 'students'; // a cohort opens on Students
}

async function selectCohort(key, { keepView = false } = {}) {
  S.cohortKey = key; pref('cohort', key); S.stuMode = 'roster';
  unwatchCohort.forEach(u => u()); unwatchCohort = [];
  Object.assign(S, { sheet: null, cohortDoc: null, studentsDoc: {}, contacts: [], warnings: [], days: {}, staff: {}, todos: [], packing: [], schedule: {}, open: null, day: null,
    evals: [], emailLog: [], emailDraft: null, emailPick: null, emailStu: null, rosterDocs: {}, rosterSigs: {}, roster: null, todosLoaded: false,
    studentsLoaded: false, rostersLoaded: false, psychCands: {}, grades: {}, qzScores: {}, examFlags: [], moduleEvals: [], gb: null });
  sidePickedFor = keepView ? key : null; // keepView: stay on the page you're on (a cohort you just made opens on Course)
  watchPrev();
  const base = 'cohorts/' + key;
  const w = (path, fn) => unwatchCohort.push(Store.watch(path, v => { fn(v); render(); }));
  w(base, d => { S.cohortDoc = d; if (S.sheet) shareHousekeeping(); });
  w(base + '/students', list => { S.studentsDoc = Object.fromEntries(list.map(d => [d.id, d])); S.studentsLoaded = true; });
  w(base + '/contacts', list => { S.contacts = list; });
  w(base + '/reviewAttend', list => { S.revAttend = Object.fromEntries((list || []).map(d => [d.id, d])); }); // (review session date → { sid: 'absent' })
  w(base + '/warnings', list => { S.warnings = list; });
  w(base + '/evals', list => { S.evals = list; }); // Peer Evaluation / Student Feedback answers (eval.html, anonymous)
  w(base + '/days', list => { S.days = Object.fromEntries(list.map(d => [d.id, d])); });
  w(base + '/staff', list => { S.staff = Object.fromEntries(list.map(d => [d.id, d])); });
  w(base + '/todos', list => { S.todos = list; S.todosLoaded = true; if (S.sheet) rollOver(); });
  w(base + '/packing', list => { S.packing = list; });
  w(base + '/schedule', list => { S.schedule = Object.fromEntries(list.map(d => [d.id, d])); });
  w(base + '/emailLog', list => { S.emailLog = list; });
  w(base + '/psychCands', list => { S.psychCands = Object.fromEntries(list.map(d => [d.id, d])); fixCandNames(); }); // Additional Psychomotor Exam Candidates
  w(base + '/grades', list => { S.grades = Object.fromEntries(list.map(d => [d.id, d])); }); // (the quiz server's grade worker: Gradebook)
  w(base + '/qzScores', list => { S.qzScores = Object.fromEntries(list.map(d => [d.id, d])); });
  w(base + '/examFlags', list => { S.examFlags = list; }); // (flagged module exams: Gradebook)
  w(base + '/discThreads', list => { S.discThreads = list; }); // (the discussion board: Students → Discussion)
  w(base + '/discFlags', list => { S.discFlags = list; });
  w(base + '/moduleEvals', list => { S.moduleEvals = list; }); // (module evaluations from the portal, anonymous: Gradebook)
  w(base + '/rosters', list => { S.rosterDocs = Object.fromEntries(list.map(d => [d.id, d])); S.rostersLoaded = true; });
  await loadSheet();
}

async function loadSheet() {
  S.loading = true; S.sheetErr = null;
  const key = S.cohortKey;
  const copy = !S.sheet && sheetCopy(key);
  if (copy) { S.sheet = copy; pickDay(key); pickSide(key); }
  render();
  try {
    const data = await Sheets.loadCohort(key);
    if (key !== S.cohortKey) return;
    pendingOnTop(key, data); // (changes still waiting to sync stay on screen)
    S.sheet = data; setTimeout(fixCandNames, 0); setTimeout(() => typeof dcRefSync === 'function' && dcRefSync(key), 0); // (referral codes: admin.js) // (a renamed psychomotor candidate's info follows)
    sheetCopy(key, data);
    pickDay(key);
    pickSide(key);
    rollOver();
    seedRepeats();
    emailInit();
    shareHousekeeping();
    loadStaffCohort(key); // pay amounts + who's put in their times (staffpay.js)
    revDeepLink(); // (the Morning Email's Open in Admin for a review session)
  } catch (e) {
    S.sheetErr = e.offline ? null : e.message; // (offline: the copy from last time stays up)
  }
  S.loading = false; render();
}

const P = path => 'cohorts/' + S.cohortKey + '/' + path;

/* ---------- Offline ----------
   The app itself loads without internet (sw.js keeps a copy of its files), and the app's own data (to-dos, notes…)
   works offline as always. Changes that go to the Google Sheets wait in the outbox (sheets.js) and go out when it's
   back online; this bar says so. */
function offlineBar() {
  const box = Sheets.outbox ? Sheets.outbox() : { count: 0 }, off = navigator.onLine === false;
  if (!off && !box.count) return '';
  const n = box.count, waiting = n ? `${n} change${n === 1 ? '' : 's'} waiting to sync` : '';
  if (off) return `<div class="offline-bar">⚡︎ Offline. Changes are saved on this device${n ? ` · ${waiting}` : ''}. Google Sheet info is from last time.</div>`;
  if (box.err) return `<div class="offline-bar err">A change couldn’t sync: ${esc(box.err)} <button class="btn tiny" data-act="outboxRetry">Try again</button> <button class="link" data-act="outboxDrop">Discard it</button></div>`;
  return `<div class="offline-bar">${box.flushing ? 'Syncing' : 'Waiting to sync'}: ${waiting.replace(' waiting to sync', '')}…</div>`;
}
addEventListener('online', () => { render(); if (Sheets.flushOutbox) Sheets.flushOutbox(); });
addEventListener('offline', () => render());
setInterval(() => { if (Sheets.flushOutbox && navigator.onLine !== false) Sheets.flushOutbox(); }, 60000); // (in case "online" never fired)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline copy not set up:', e.message)));
}

/* ---------- Render ---------- */
let raf = 0;
// A column header's hover label opens toward whichever side has room inside its table box (none gets cut off).
document.addEventListener('mouseover', e => {
  const el = e.target.closest && e.target.closest('table.roster thead [data-tip]');
  if (!el) return;
  const b = (el.closest('.table-box') || document.body).getBoundingClientRect(), r = el.getBoundingClientRect(), mid = r.left + r.width / 2;
  const half = 135, dx = Math.min(0, b.right - 6 - (mid + half)) || Math.max(0, b.left + 6 - (mid - half)); // (label up to 260px wide)
  el.style.setProperty('--tip-dx', Math.round(dx) + 'px');
});
// What you last clicked or changed on the page stays put on screen through a redraw, even when something above it grows or
// shrinks (like the "Now testing" bar appearing): found again afterwards by its tag, id and data- attributes.
let pageAnchor = null;
const anchorOf = t => { let el = t && t.closest ? t.closest('#app [id], #app [data-act], #app [data-change], #app [data-row], #app [data-k], #app [data-sid]') : null;
  return el && !el.closest('.overlay') ? el : null; };
const anchorKey = el => el.tagName + '|' + [...el.attributes].filter(a => a.name === 'id' || a.name.startsWith('data-')).map(a => a.name + '=' + a.value).sort().join('&');
['pointerdown', 'focusin', 'change'].forEach(ev => document.addEventListener(ev, e => { const el = anchorOf(e.target); if (el) pageAnchor = { key: anchorKey(el), tag: el.tagName, id: el.id }; }, true));
function anchorFind(a) { if (a.id) return document.getElementById(a.id); return [...document.querySelectorAll('#app ' + a.tag)].find(el => anchorKey(el) === a.key && !el.closest('.overlay')) || null; }
const MODAL_BODIES = '.overlay .modal-body:not([data-keep-scroll])';
// Boxes and whole columns that scroll inside a one-screen-tall page (Course, Staff & Pay, Admin): kept through a redraw.
const SCROLL_BOXES = '.box[data-box-id], section.box, .board > .board-col';
const boxKey = el => el.dataset.boxId || (el.classList.contains('board-col') ? 'col' + [...el.parentNode.children].indexOf(el) : el.className);
const modalKey = el => { const m = el.closest('.modal'); return (m ? m.className : '') + '|' + (m ? [...m.querySelectorAll('.modal-body')].indexOf(el) : 0); };
function render() {
  if (raf) return;
  raf = setTimeout(() => { // (not requestAnimationFrame: that pauses in background tabs)
    raf = 0;
    if (S.dragging) return; // redrawing mid-drag would drop what you're holding (dragend redraws)
    if (S.view !== 'week') S.weekOpen = null; // (phones: the Week's days start folded each time it opens)
    if (S.view !== 'settings') S.setSec = null; // (phones: Settings opens on its list of sections)
    const a = document.activeElement;
    const id = a && a.id;
    const sel = id && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null;
    const scrolls = [...document.querySelectorAll('[data-keep-scroll]')].map(el => [el.dataset.keepScroll, el.scrollTop, el.scrollLeft]); // (up-down and sideways)
    // Text boxes (Notes, sticky notes) and the boxes around them keep how far they were scrolled.
    const tScrolls = [...document.querySelectorAll('textarea[id]')].filter(el => el.scrollTop).map(el => [el.id, el.scrollTop]);
    // Any open pop-up keeps how far it was scrolled too (the ones without their own data-keep-scroll).
    const anc = pageAnchor && anchorFind(pageAnchor), ancTop = anc ? anc.getBoundingClientRect().top : null;
    const mScrolls = [...document.querySelectorAll(MODAL_BODIES)].filter(el => el.scrollTop).map(el => [modalKey(el), el.scrollTop]);
    const bScrolls = [...document.querySelectorAll(SCROLL_BOXES)].filter(el => el.scrollTop).map(el => [boxKey(el), el.scrollTop]);
    // A sticky note you're typing in is kept as it is (not redrawn), so the cursor and formatting stay put.
    const liveNote = a && a.matches && a.matches('.sticky-ed[data-anote]') ? a : null;
    // Its cursor as plain node + offset (a Range object would be moved out of the note when the page around it is replaced).
    const liveRange = liveNote && getSelection().rangeCount ? (r => ({ sc: r.startContainer, so: r.startOffset, ec: r.endContainer, eo: r.endOffset }))(getSelection().getRangeAt(0)) : null;
    S.rendering = true; // (so the edit box being redrawn doesn't count as clicking away)
    $('#app').innerHTML = S.user ? (window.CALLS_ONLY ? callsShell() : window.QUICKLOG_ONLY ? qlShell() : shell()) : S.authKnown ? signInView() : bootShell();
    S.rendering = false;
    if (typeof syncAdminPanel === 'function') syncAdminPanel(); // (the link panel: outside #app, admin.js)
    hpSync(); // (a helper's Timesheets: outside #app too, helper.js)
    // Growing text boxes (Schedule stations, etc.) at their full height BEFORE scrolls and the scroll anchor are put back:
    // measured short, the page looked shorter and the anchor scrolled you up.
    document.querySelectorAll('textarea[data-grow]').forEach(grow);
    fitBoard(); // (sized before scrolls are put back: a one-screen-tall page's boxes only scroll once it has its height)
    // Header icons: the app's own hover label (data-tip, styles.css) instead of the browser's slow tooltip,
    // which a redraw would cancel.
    document.querySelectorAll('header.top [title]').forEach(el => { el.dataset.tip = el.title; el.removeAttribute('title'); });
    // Roster / In-Person column headers too: the window's own tooltip cuts long descriptions short (these wrap).
    document.querySelectorAll('table.roster thead [title]').forEach(el => { el.dataset.tip = el.title; el.removeAttribute('title'); });
    scrolls.forEach(([k, top, left]) => { const el = document.querySelector(`[data-keep-scroll="${k}"]`); if (el) { el.scrollTop = top; el.scrollLeft = left; } });
    tabsIntoView();
    if (id && !liveNote) { // (a sticky note goes straight back below: focusing its fresh copy first would save that older copy)
      const el = document.getElementById(id);
      if (el) { el.focus({ preventScroll: true }); if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch {} }
    }
    if (liveNote) {
      const fresh = document.getElementById(liveNote.id);
      if (fresh) {
        fresh.replaceWith(liveNote); liveNote.focus({ preventScroll: true });
        if (liveRange && liveNote.contains(liveRange.sc) && liveNote.contains(liveRange.ec)) {
          try { const r = document.createRange(); r.setStart(liveRange.sc, liveRange.so); r.setEnd(liveRange.ec, liveRange.eo); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } catch {}
        }
      }
    }
    // (after the cursor is put back: focusing a text box scrolls it to the top)
    tScrolls.forEach(([id, top]) => { const el = document.getElementById(id); if (el) el.scrollTop = top; });
    if (ancTop != null) { const now = anchorFind(pageAnchor); if (now) { const dy = now.getBoundingClientRect().top - ancTop; if (Math.abs(dy) > 1) window.scrollBy(0, dy); } }
    mScrolls.forEach(([k, top]) => { const el = [...document.querySelectorAll(MODAL_BODIES)].find(b => modalKey(b) === k); if (el) el.scrollTop = top; });
    bScrolls.forEach(([k, top]) => { const el = [...document.querySelectorAll(SCROLL_BOXES)].find(b => boxKey(b) === k); if (el) el.scrollTop = top; });
    if (S.editFocus) { // just clicked an item's words: cursor at the end
      S.editFocus = false;
      const el = document.querySelector('[data-edit]');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }
    fitBoard(); alignCandTable();
    syncDue(); // template to-dos' due dates follow Course Details
    syncRosters(); syncOrientTodos(); seedVaoems(); seedBinderPrep(); seedCertPrep(); seedPaperPrep(); seedEmailExtras(); seedStaffingTodo(); fixFemurAddon(); // orientation roster to-dos (roster.js); the VAOEMS item on older cohorts' Setup Checklists
    document.querySelectorAll('textarea[data-notes], textarea[data-hpp]').forEach(t => { const b = document.querySelector(`[data-back="${t.id}"]`); if (b) b.scrollTop = t.scrollTop; });
    document.querySelectorAll('textarea[data-grow]').forEach(grow);
    if (S.shareOpen) showShareQr();
    if (S.evalQr) showEvalQr();
    if (S.view === 'staff') showStaffQr();
  }, 0);
}

const ICONS = {
  burger: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  day: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/><circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none"/></svg>',
  week: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M9 10v10M15 10v10"/></svg>',
  staff: '<svg viewBox="0 0 24 24"><circle cx="12" cy="7.6" r="3.4"/><path d="M5.2 20c.8-3.9 3.5-6.2 6.8-6.2s6 2.3 6.8 6.2"/><path d="M10.4 16.6l1.6 1.6 1.6-1.6"/></svg>',
  students: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.9-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.5"/><path d="M15.8 14.2c2.2.2 4 1.7 4.6 4.8"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  schedule: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 9h6M9 13h6M9 17h4"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1.1"/><circle cx="4.8" cy="12" r="1.1"/><circle cx="4.8" cy="17.5" r="1.1"/></svg>',
  pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14.5 7.5l3 3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.8c0-.4.4-.8.8-.8h4.4c.4 0 .8.4.8.8V7M6.5 7l.9 12.2c.1.9.8 1.8 1.8 1.8h5.6c1 0 1.7-.9 1.8-1.8L17.5 7M10 11v6M14 11v6"/></svg>',
  testbank: TB_ICON,
  grip: '<svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="1.3"/><circle cx="15" cy="7" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="17" r="1.3"/><circle cx="15" cy="17" r="1.3"/></svg>',
};

function signInView() {
  return `<div class="signin"><div class="signin-card">
    <img class="signin-logo" src="logo.png" alt="Elevate EMS">
    <h1>Elevate EMS Admin</h1>
    <p>Cohort setup, academy week, students and paperwork, all in one calm place.</p>
    <button class="btn primary wide" data-act="signin">Sign in with Google</button>
    <p class="muted small">Use your elevateemsacademy.com account.</p>
  </div></div>`;
}

// While sign-in is being checked on a refresh: just the header, so the page fills in under it.
function bootShell() {
  const icon = v => `<span class="icon-btn">${ICONS[v]}</span>`;
  return `
  ${Store.configured ? '' : '<div class="sample-bar">Sample mode: pretend students and staff, saved in this browser only.</div>'}
  <header class="top">
    <div class="head-left"><span class="brand"><img src="logo.png" alt=""><b>Admin</b></span></div>
    <div class="page-title"></div>
    <nav class="icons">${icon('students')}<div class="menu-wrap">${icon('settings')}</div></nav>
  </header>
  <main class="wrap"></main>`;
}

// Course / Academy Week switch. Students and Setup belong to neither, so nothing is lit there.
// A cohort's three sections, in the middle of the header: Course Details · Students · Academy Week (Students in orange
// words when you're not on it, so it's easy to find).
const COHORT_VIEWS = ['students', 'course', 'day', 'week', 'schedule'];
function sectionSwitch() {
  const side = S.view === 'students' ? 'students' : S.view === 'course' ? 'course' : 'aw';
  return `<div class="side-switch section-switch" role="group" aria-label="Course Details, Students or Academy Week">
    <button class="${side === 'course' ? 'on' : ''}" data-act="side" data-s="course">Course Details</button>
    <button class="${side === 'students' ? 'on' : 'stu-pop'}" data-act="side" data-s="students">Students</button>
    <button class="${side === 'aw' ? 'on' : ''}" data-act="side" data-s="aw">Academy Week</button></div>`;
}
// Next to Admin: ‹ cohort ›. The arrows step through cohorts. The name: on a cohort page just the name; elsewhere (Admin,
// Staff, Test Bank) it opens that cohort on Students → Roster. (The full list, + New cohort and former cohorts: the gear menu / ☰.)
function cohortNav() {
  if (!S.cohortKey || (amHelper() && !hpHasCohort(S.cohortKey))) return '';
  const { prev, next } = cohortSteps(), here = COHORT_VIEWS.includes(S.view);
  const step = (k, dir) => k ? `<button class="cohort-step" data-act="cohortStep" data-k="${esc(k)}" title="${esc(cname(k))}" aria-label="${dir}: ${esc(cname(k))}">${dir === 'Previous' ? '‹' : '›'}</button>`
    : `<span class="cohort-step off" aria-hidden="true">${dir === 'Previous' ? '‹' : '›'}</span>`;
  return `<div class="cohort-nav ${here ? 'here' : ''}">${step(prev, 'Previous')}
    ${here ? `<span class="cohort-name static">${esc(cname())}</span>`
      : `<button class="cohort-name" data-act="cohortOpenHere">${esc(cname())}</button>`}${actLight()}${step(next, 'Next')}</div>`;
}

function shell() {
  hpGuardView(); // (a helper: only the pages they have)
  const icon = (v, label) => `<button class="icon-btn ${S.view === v ? 'on' : ''}" data-act="view" data-v="${v}" title="${label}" aria-label="${label}">${ICONS[v]}</button>`;
  const named = (v, word, tip, dot = false) => `<button class="icon-btn named ${S.view === v ? 'on' : ''}${dot ? ' hp-unread' : ''}" data-act="view" data-v="${v}" title="${tip}">${ICONS[v]}<span>${word}</span></button>`; // icon + its word (dot: a helper wrote you a note)
  const aw = ['day', 'week', 'schedule'].includes(S.view);
  return `
  ${Store.configured ? '' : '<div class="sample-bar">Sample mode: pretend students and staff, saved in this browser only.</div>'}
  <header class="top">
    <div class="head-left">
      <button class="brand ${S.view === 'admin' ? 'on' : ''}" data-act="view" data-v="admin" aria-label="Admin"><img src="logo.png" alt=""><b>Admin</b></button>
      <span class="head-div" aria-hidden="true"></span>
      ${cohortNav()}
    </div>
    <div class="page-title">${pageTitle()}</div>
    <nav class="icons">
      ${amHelper() ? (aw ? icon('schedule', 'Schedule') + icon('day', 'Day') + icon('week', 'The Week') : '') // (a helper: no Links, Time, Test Bank or Staff; Timesheets by the gear)
        + invHeaderBtn() // (Inventory turned on: inventory.js)
        + (hOn('timesheets') ? `<button class="icon-btn named hp-time-btn ${S.hpTime ? 'on' : ''}" data-act="hpTimeOpen" title="Timesheets: your own, the same as the Staff Portal">${HP_ICONS.clock}<span>Timesheets</span></button>` : '')
        : (S.view === 'admin' || S.view === 'inventory' ? adminHeaderLinks() : S.view === 'staff' ? staffTabs() : (aw ? icon('schedule', 'Schedule') + icon('day', 'Day') + icon('week', 'The Week') : ''))
        // Admin, Staff and Test Bank pages: Time (timeclock.js), Test Bank and Staff. (A cohort's pages: Students is in the
        // middle switch; Time shows there only while your timer runs.)
        + (['admin', 'staff', 'testbank', 'inventory'].includes(S.view) ? twButton() + named('testbank', 'Test Bank', 'Test Bank: quiz and exam questions, with the right answers') + named('staff', 'Staff', 'Staff: pay, timesheets, the staff list', hpAnyUnread())
          : twLive() ? twButton() : '')}
      <button class="icon-btn nav-burger" data-act="navOpen" aria-label="Menu">${ICONS.burger}</button>
      <div class="menu-wrap">
        <button class="icon-btn ${S.menuOpen || S.view === 'settings' ? 'on' : ''}" data-act="menu" title="Settings" aria-label="Settings">${ICONS.settings}</button>
        ${S.menuOpen ? menu() : ''}
      </div>
    </nav>
  </header>
  ${aw ? awPhoneSwitch() : ''}
  <main class="wrap">
    ${offlineBar()}
    ${payBanner()}
    ${S.sheetErr ? `<div class="alert">Couldn’t read the Google Sheet: ${esc(S.sheetErr)} <button class="btn small" data-act="refresh">Try again</button></div>` : ''}
    ${COHORT_VIEWS.includes(S.view) ? removedNote() : ''}${{ admin: amHelper() ? helperHome : adminView, staff: staffView, testbank: testBankView, inventory: invView, course: courseView, day: dayView, week: weekView, schedule: scheduleView, students: studentsView, settings: settingsView }[S.view]()}
  </main>
  ${S.open ? drawer() : ''}
  ${S.navOpen ? navPanel() : ''}
  ${S.phLinks ? phLinksModal() : ''}
  ${S.shareOpen ? shareModal() : ''}
  ${S.evalQr ? evalQrModal() : ''}
  ${S.fbOpen ? fbModal() : ''}
  ${S.fbAdmin ? fbAdminModal() : ''}
  ${S.bagOpen !== false ? bagModal() : ''}
  ${S.tplOpen ? templatesModal() : ''}
  ${S.bagEd ? bagEdModal() : ''}
  ${S.skillsSheet ? skillsSheetModal() : ''}
  ${S.evalsOpen ? evalsModal() : ''}
  ${S.bulk ? bulkModal() : ''}
  ${S.schTplOpen ? schTplModal() : ''}
  ${S.binderOpen ? binderModal() : ''}
  ${S.planOpen ? planModal() : ''}
  ${S.planDelAsk != null ? planDelModal() : ''}
  ${S.planClearAsk ? planClearModal() : ''}
  ${S.match ? matchModal() : ''}
  ${S.same ? sameModal() : ''}
  ${S.libOpen ? libModal() : ''}
  ${S.place ? placeModal() : ''}
  ${S.binderList ? binderListModal() : ''}
  ${S.infoEdit ? infoEditModal() : ''}
  ${S.revPop ? revModal() : ''}
  ${S.qzDlEd ? qzDlModal() : ''}
  ${S.gb && !S.gb.solo ? gbModal() : ''}
  ${S.gb && S.gb.cell ? gbDetailModal() : ''}
  ${S.gb && S.gb.evals ? gbEvalsModal() : ''}
  ${S.gb && S.gb.brk ? gbBrkModal() : ''}
  ${S.gb && S.gb.credit ? gbCreditModal() : ''}
  ${S.gb && S.gb.rep ? gbRepModal() : ''}
  ${S.discA ? discModalA() : ''}
  ${S.logs ? logsModal() : ''}
  ${S.tbRegrade ? tbRegradeModal() : ''}
  ${S.newCohort ? newCohortModal() : ''}
  ${emailModals()}
  ${S.ship ? shipModal() : ''}
  ${S.dueEd ? dueModal() : ''}
  ${adminModals()}
  ${staffModals()}
  ${twModals()}
  ${S.packet ? packetModal() : ''}
  ${S.gsPop ? gsModal() : ''}
  ${S.cert ? certModal() : ''}
  ${S.paper ? paperModal() : ''}
  ${S.trf ? trfModal() : ''}
  ${S.bp ? bpModal() : ''}
  ${S.roster ? rosterModal() : ''}
  ${S.resetAsk ? resetModal() : ''}
  ${S.dropAsk ? dropModal() : ''}
  ${S.removeAsk ? removeModal() : ''}
  ${S.mciAsk ? mciModal() : ''}
  ${S.ceu ? ceuModal() : ''}
  ${S.renameAsk ? renameModal() : ''}
  ${S.guardianAsk ? guardianModal() : ''}
  ${S.pwr ? pwrModal() : ''}
  ${S.pcPaper ? pcPaperModal() : ''}
  ${S.cellEd && !S.emailStu && !S.guardianAsk ? cellEdModal() : ''}
  ${S.psychEd && (S.sheet || /^p:/.test(String(S.psychEd.row))) ? psychEdModal() : ''}
  ${S.candTodo != null ? candTodoModal() : ''}
  ${S.stationAsk && S.sheet ? stationAskModal() : ''}
  ${S.stationsEd ? stationsModal() : ''}
  ${S.watchAsk && S.sheet ? watchAskModal() : ''}
  ${S.statusAsk ? statusAskModal() : ''}
  ${S.hpEd ? hpModal() : ''}
  ${S.hpBin ? hpBinModal() : ''}
  ${S.hpForms ? hpFormsModal() : ''}
  ${S.hpScen ? hpScenModal() : ''}
  ${S.invEd ? invModal() : ''}
  ${S.invCatsOpen ? invCatsModal() : ''}`;
}

function pageTitle() {
  if (S.view === 'admin') return amHelper() ? `<h1>Welcome, ${esc(hpFirst(S.helper && S.helper.name) || 'back')}</h1>` : '<h1>Elevate EMS Admin</h1>'; // (one line: keeps the header short)
  if (S.view === 'staff') return staffTitle();
  if (S.view === 'testbank') return testBankTitle();
  if (S.view === 'inventory') return invTitle();
  if (S.view === 'settings') return `<h1>Settings</h1><p>${amHelper() ? 'Just for you' : 'Shared by you and Nick'}</p>`;
  if (COHORT_VIEWS.includes(S.view)) return sectionSwitch(); // (the day strip shows which Academy Week day you're on)
  return '';
}

// The cohort's name with ‹ › either side: steps through the cohorts the menu lists, oldest to newest
// (Test / Custom ones, which have no season, after those). Just the name: its dates and count are in Course Details.
function cohortSteps() {
  const list = S.cohorts.filter(c => !isOldCohort(c) || c.key === S.cohortKey)
    .sort((a, b) => (cohortRank(a.key) ?? 1e9) - (cohortRank(b.key) ?? 1e9));
  const i = list.findIndex(c => c.key === S.cohortKey);
  return { prev: i > 0 ? list[i - 1].key : null, next: i >= 0 && i < list.length - 1 ? list[i + 1].key : null };
}

// The cohort menu lists Active and Upcoming cohorts; Former and Test/QA ones only after
// "Show former & test cohorts" at the bottom of its list (they're hidden, not removed: the app still uses them).
const isTestCohort = key => /^(test|qa)\b/i.test(key);
const isOldCohort = c => /former/i.test(c.status || '') || isTestCohort(c.key);
// Phones: Day · Week · Schedule as a small switch under the section tabs (on desktop they're header icons).
function awPhoneSwitch() {
  const tool = S.view === 'week' ? hideToggle('todo') : S.view === 'schedule' ? schedMore(schedDay(), 'in-row') : '';
  return `<div class="aw-phone-row on-phone-flex"><span></span><div class="aw-phone-switch" role="group" aria-label="Academy Week view">${[['day', 'Day'], ['week', 'Week'], ['schedule', 'Schedule']]
    .map(([v, l]) => `<button class="${S.view === v ? 'on' : ''}" data-act="view" data-v="${v}">${l}</button>`).join('')}</div><span class="aw-phone-tool">${tool}</span></div>`;
}
// Phones: ☰ opens this panel instead of the header icons and the gear menu (desktop never shows ☰).
// Phones: the ☰ menu. + New cohort, the Staff page's links, Settings / Refresh / Sign out. (Cohorts: the ‹ › arrows;
// Admin: the logo; Test Bank, Staff and the quick links: the buttons on the Admin page.)
function navPanel() {
  const row = (act, label, icon, attrs = '', on = false) => `<button class="nav-row ${on ? 'on' : ''}" data-act="${act}" ${attrs}><span class="nav-ic">${icon || ''}</span><span>${label}</span></button>`;
  const staff = S.view === 'staff' && typeof QR_ICON !== 'undefined'
    ? row('staffQrOpen', 'Staff Portal link and QR code', QR_ICON) + row('payLink', 'Staff Directory', PEOPLE_ICON, 'data-k="dir"') + row('payLink', 'Payroll Documents', LINK_ICONS.folder, 'data-k="docs"') : '';
  return `<div class="overlay side nav-overlay" data-act="navClose"><aside class="nav-panel" data-stop role="dialog" aria-label="Menu">
    <div class="nav-head"><b>Menu</b><button class="x big" data-act="navClose" aria-label="Close">×</button></div>
    <div class="nav-body">
      ${amHelper() ? '' : `<p class="nav-label">Cohort</p>
      ${row('newCohortOpen', 'New cohort', '<span class="nav-plus">+</span>')}`}
      ${staff ? `<p class="nav-label">Staff links</p>${staff}` : ''}
      ${amHelper() && hOn('timesheets') ? row('hpTimeOpen', 'Timesheets', HP_ICONS.clock) : ''}
      <p class="nav-label">More</p>
      ${row('view', 'Settings', ICONS.settings, 'data-v="settings"', S.view === 'settings')}${row('refresh', S.loading ? 'Loading…' : 'Refresh from the Google Sheet', '')}${amHelper() ? '' : row('portalRefresh', S.portalRefreshing ? 'Refreshing…' : 'Refresh Student Portal now', '')}${row('signout', `Sign out <span class="muted small">${esc(S.user.email)}</span>`, '')}
    </div></aside></div>`;
}
// Phones: the Admin page's Links button → Quick Log and the quick links (the icons along the top of the Admin page on a Mac).
function phLinksModal() {
  const row = (act, label, icon, attrs = '') => `<button class="nav-row" data-act="${act}" ${attrs}><span class="nav-ic">${icon || ''}</span><span>${label}</span></button>`;
  return `<div class="overlay" data-act="phLinksClose"><div class="modal confirm ph-links" data-stop>
    <div class="modal-head"><h2>Links</h2><button class="x big" data-act="phLinksClose" aria-label="Close">×</button></div>
    <div class="modal-body">${row('qlOpen', 'Quick Log', typeof RECEIPT_ICON !== 'undefined' ? RECEIPT_ICON : '')}${adminLinks().map(l => row('adminOpen', esc(l.name), linkIcon(l), `data-id="${esc(l.id)}"`)).join('')}</div>
  </div></div>`;
}
function menu() {
  const opt = c => `<option value="${esc(c.key)}" ${c.key === S.cohortKey ? 'selected' : ''}>${esc(cname(c.key))}${c.status && !/active/i.test(c.status) ? ' (' + esc(c.status) + ')' : ''}</option>`;
  const main = S.cohorts.filter(c => !isOldCohort(c));
  const old = S.cohorts.filter(isOldCohort);
  const shownOld = S.showOld ? old : old.filter(c => c.key === S.cohortKey); // the one you're on always shows
  const opts = main.map(opt).join('') + (shownOld.length ? `<optgroup label="Former & test">${shownOld.map(opt).join('')}</optgroup>` : '');
  // A helper: only their cohort(s), and nothing to add.
  const field = amHelper() ? (S.cohorts.length ? `<div class="menu-field"><div class="menu-field-head">Cohort</div>
      <select id="cohortSel" data-change="cohort" aria-label="Cohort">${S.cohorts.map(opt).join('')}</select></div>` : '')
    : `<div class="menu-field"><div class="menu-field-head">Cohort<button class="menu-add" data-act="newCohortOpen" title="New cohort" aria-label="New cohort">+</button></div>
      <select id="cohortSel" data-change="cohort" aria-label="Cohort"${old.length ? ` data-dd-foot="${S.showOld ? 'Hide' : 'Show'} former &amp; test cohorts" data-dd-foot-act="toggleOld"` : ''}>${opts || '<option>Loading…</option>'}</select></div>`;
  return `<div class="menu" data-stop>
    ${field}
    ${amHelper() && !S.cohortKey ? '' : `<button class="menu-item" data-act="refresh">${S.loading ? 'Loading…' : 'Refresh from the Google Sheet'}</button>`}
    ${amHelper() ? '' : `<button class="menu-item" data-act="portalRefresh" title="Students see date and status changes on their next refresh, instead of in up to 15 minutes">${S.portalRefreshing ? 'Refreshing…' : 'Refresh Student Portal now'}</button>`}
    <button class="menu-item" data-act="view" data-v="settings">Settings</button>
    <button class="menu-item" data-act="signout">Sign out <span class="muted small">${esc(S.user.email)}</span></button>
  </div>`;
}

const loadingView = () => `<p class="loading">${S.loading ? 'Opening the cohort sheet…' : ''}</p>`;

/* ---------- Highlighting (select words in a list item → Highlight) ---------- */
// Saved as the highlighted words themselves (item.hl = ['call Nick']), so a highlight stays put
// even if the item's text is edited, as long as those words are still in it.
// Where: to-dos/priorities (todo), packing (pack), shopping (shop), Documentation Checklist (doc, per cohort in docHl).
function hlRanges(text, phrases) {
  const out = [];
  (phrases || []).forEach(p => {
    if (!p) return;
    let i = text.indexOf(p);
    while (i >= 0 && out.some(([a, b]) => i < b && i + p.length > a && !(a === i && b === i + p.length))) i = text.indexOf(p, i + 1);
    if (i >= 0) out.push([i, i + p.length]);
  });
  out.sort((x, y) => x[0] - y[0]);
  const merged = [];
  out.forEach(r => { const last = merged[merged.length - 1]; if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]); });
  return merged;
}
// Clicking an item's words edits them (To Do / priorities, Packing, Shopping); the circle checks it off.
const EDITABLE = ['todo', 'pack', 'shop', 'upd', 'anext', 'prev']; // anext: Admin page's "before next cohort"; prev: those on the cohort they're for
const itemPath = (kind, id) => kind === 'todo' ? P('todos/' + id) : kind === 'pack' ? P('packing/' + id) : kind === 'upd' ? 'updates/' + id
  : kind === 'anext' ? 'cohorts/' + nextFor + '/todos/' + id : kind === 'prev' ? 'cohorts/' + prevFor + '/todos/' + id : 'shopping/' + id;
function hlTxt(kind, id, text, phrases) {
  if (S.editItem === kind + ':' + id) {
    const k = 'edit-' + kind + '-' + id;
    return `<input class="txt-edit" id="${k}" data-draft="${k}" data-edit="${kind}:${id}" value="${esc(S.drafts[k] ?? text)}" aria-label="Edit item">`;
  }
  let html = '', at = 0;
  hlRanges(text, phrases).forEach(([a, b]) => {
    html += esc(text.slice(at, a)) + `<mark class="hl" data-r="${a}-${b}">${esc(text.slice(a, b))}</mark>`; at = b;
  });
  return `<span class="txt" data-hl="${kind}:${id}">${html + esc(text.slice(at))}</span>`;
}
function hlItem(kind, id) {
  if (kind === 'doc') return { text: (docItems().find(x => x.id === id) || {}).text || '', hl: (((S.cohortDoc || {}).docHl) || {})[id] || [] };
  const list = kind === 'todo' ? S.todos : kind === 'pack' ? S.packing : kind === 'upd' ? S.updates
    : kind === 'anext' ? (S.adminNext || []) : kind === 'prev' ? S.prevTodos : S.shopping;
  const x = list.find(i => i.id === id) || {};
  return { text: x.text || '', hl: x.hl || [] };
}
function saveHl(kind, id, hl) {
  if (kind === 'doc') return Store.set('cohorts/' + S.cohortKey, { docHl: { [id]: hl } });
  return Store.set(itemPath(kind, id), { hl });
}

let hlPop = null, hlPending = null;
function hlShow(rect, label, pending) {
  if (!hlPop) {
    hlPop = document.createElement('button'); hlPop.className = 'hl-pop'; hlPop.type = 'button';
    hlPop.addEventListener('mousedown', e => e.preventDefault()); // keep the selection while clicking it
    hlPop.addEventListener('click', async e => {
      e.stopPropagation();
      const p = hlPending; hlHide(); window.getSelection().removeAllRanges();
      try {
        if (p.stickyAdd) { stickyHighlight(p.stickyAdd); return; } // sticky notes (admin.js)
        if (p.stickyRemove) { stickyUnhighlight(p.stickyRemove); return; }
        if (p.addNote) {
          const hl = notesHl(p.addNote.n);
          if (!hl.includes(p.addNote.phrase)) await saveNotesHl(p.addNote.n, [...hl, p.addNote.phrase]);
        }
        if (p.removeNote) {
          const [a, b] = p.removeNote.range;
          await saveNotesHl(p.removeNote.n, notesHl(p.removeNote.n).filter(ph => !hlRanges(p.removeNote.text, [ph]).some(([x, y]) => x < b && y > a)));
        }
        if (p.add) for (const x of p.add) { const it = hlItem(x.kind, x.id); if (!it.hl.includes(x.phrase)) await saveHl(x.kind, x.id, [...it.hl, x.phrase]); }
        if (p.remove) {
          const it = hlItem(p.remove.kind, p.remove.id), [a, b] = p.remove.range;
          // Take off every saved phrase that's part of the highlight you clicked.
          const keep = it.hl.filter(ph => !hlRanges(it.text, [ph]).some(([x, y]) => x < b && y > a));
          await saveHl(p.remove.kind, p.remove.id, keep);
        }
      } catch (err) { toast(err.message); }
    });
    document.body.appendChild(hlPop);
  }
  hlPending = pending; hlPop.textContent = label;
  hlPop.style.left = (rect.left + rect.width / 2) + 'px'; hlPop.style.top = Math.max(8, rect.top - 8) + 'px';
  hlPop.classList.add('show');
  // On a list item's highlight: an Edit button beside it (so a fully highlighted item can still be edited).
  if (pending.editKey) {
    if (!hlEdit) {
      hlEdit = document.createElement('button'); hlEdit.className = 'hl-pop hl-edit'; hlEdit.type = 'button'; hlEdit.textContent = 'Edit';
      hlEdit.addEventListener('mousedown', e => e.preventDefault());
      hlEdit.addEventListener('click', e => { e.stopPropagation(); const k = hlEdit.dataset.k; hlHide(); window.getSelection().removeAllRanges(); S.editItem = k; S.editFocus = true; render(); });
      document.body.appendChild(hlEdit);
    }
    hlEdit.dataset.k = pending.editKey;
    const w = hlPop.offsetWidth;
    hlEdit.style.left = (rect.left + rect.width / 2 + w / 2 + 6) + 'px'; hlEdit.style.top = hlPop.style.top;
    hlEdit.classList.add('show');
  }
}
let hlEdit = null;
function hlHide() { if (hlPop) hlPop.classList.remove('show'); if (hlEdit) hlEdit.classList.remove('show'); hlPending = null; }

// The selected words in each list item the selection touches.
function hlSelection() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
  const range = sel.getRangeAt(0);
  const upTo = (el, node, off) => { const r = document.createRange(); r.selectNodeContents(el); r.setEnd(node, off); return r.toString().length; };
  return [...document.querySelectorAll('.txt[data-hl]')].filter(el => range.intersectsNode(el)).map(el => {
    const text = el.textContent;
    let a = el.contains(range.startContainer) ? upTo(el, range.startContainer, range.startOffset) : 0;
    let b = el.contains(range.endContainer) ? upTo(el, range.endContainer, range.endOffset) : text.length;
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    const [kind, ...rest] = el.dataset.hl.split(':');
    return { kind, id: rest.join(':'), phrase: text.slice(a, b) };
  }).filter(x => x.phrase);
}

let bagDragOff = null, hlDragOff = null, hlDown = null, hlNoClick = false;
document.addEventListener('mousedown', e => {
  if (hlPop && (e.target === hlPop || e.target === hlEdit)) return;
  hlHide();
  hlDown = { x: e.clientX, y: e.clientY }; hlNoClick = false;
  // A to-do can be dragged to move it; on its words, a drag selects them instead.
  const txt = e.target.closest && e.target.closest('.txt[data-hl], .txt-edit');
  const li = txt && txt.closest('[draggable="true"]');
  if (li) { li.draggable = false; hlDragOff = li; }
  // Bag editor: in a name box, a drag selects text; on an item row, it moves the item, not its pocket.
  const inBag = e.target.closest && e.target.closest('.bag-ed .pocket');
  if (inBag) {
    const field = e.target.closest('input, textarea'), li = e.target.closest('li[data-bi]');
    const off = [field || li ? inBag : null, field && li].filter(Boolean);
    off.forEach(x => { x.draggable = false; });
    if (off.length) bagDragOff = off;
  }
}, true);
document.addEventListener('mouseup', e => {
  if (hlDragOff) { hlDragOff.draggable = true; hlDragOff = null; }
  if (bagDragOff) { bagDragOff.forEach(x => { x.draggable = true; }); bagDragOff = null; }
  // The mouse moved while held down = selecting words, not clicking the item.
  hlNoClick = !!hlDown && Math.hypot(e.clientX - hlDown.x, e.clientY - hlDown.y) > 3 && !!(e.target.closest && e.target.closest('.checks'));
  hlDown = null;
  const notes = e.target.closest && e.target.closest('textarea[data-notes], textarea[data-hpp]'); // (a helper's Personal Notes too)
  const sticky = e.target.closest && e.target.closest('.sticky-ed[data-anote]');
  setTimeout(() => {
    if (notes) return notesPop(notes, e);
    if (sticky) return stickyPop(sticky, e);
    const pieces = hlSelection();
    if (!pieces.length) return;
    hlShow(window.getSelection().getRangeAt(0).getBoundingClientRect(), 'Highlight', { add: pieces });
  }, 0);
});
// In Notes: words selected → Highlight; a click inside a highlight → Remove highlight.
function notesPop(t, e) {
  const n = t.dataset.hpp ? 'hp' : noteDay(t.dataset.notes), a = t.selectionStart, b = t.selectionEnd, text = t.value;
  const at = { left: e.clientX, top: e.clientY - 6, width: 0 };
  if (b > a) {
    let x = a, y = b;
    while (x < y && /\s/.test(text[x])) x++;
    while (y > x && /\s/.test(text[y - 1])) y--;
    if (y > x) hlShow(at, 'Highlight', { addNote: { n, phrase: text.slice(x, y) } });
    return;
  }
  const hit = hlRanges(text, notesHl(n)).find(([x, y]) => a > x && a < y);
  if (hit) hlShow(at, 'Remove highlight', { removeNote: { n, range: hit, text } });
}
// Selecting words (or clicking a highlight) shouldn't tick the item off.
document.addEventListener('click', e => {
  if (hlNoClick) { hlNoClick = false; if (e.target.closest && e.target.closest('label')) { e.preventDefault(); e.stopPropagation(); return; } }
  const mark = e.target.closest && e.target.closest('mark.hl');
  if (mark) {
    e.preventDefault(); e.stopPropagation();
    const [kind, ...rest] = mark.closest('.txt').dataset.hl.split(':');
    hlShow(mark.getBoundingClientRect(), 'Remove highlight', { remove: { kind, id: rest.join(':'), range: mark.dataset.r.split('-').map(Number) },
      editKey: EDITABLE.includes(kind) ? mark.closest('.txt').dataset.hl : null });
    return;
  }
  const txt = e.target.closest && e.target.closest('.txt[data-hl]');
  if (txt && EDITABLE.includes(txt.dataset.hl.split(':')[0])) {
    e.preventDefault(); e.stopPropagation();
    S.editItem = txt.dataset.hl; S.editFocus = true; render();
    return;
  }
  // On those items only the circle checks it off (not the rest of the row).
  if (e.target.closest && e.target.closest('.ro-label') && !e.target.matches('input')) { e.preventDefault(); return; }
  if (e.target.closest && e.target.closest('.rev-btn, .howto-btn')) { e.preventDefault(); return; } // (💬 / the steps icon: opens its pop-up, doesn't tick or edit the item)
  // A to-do's buttons / due date / × (inside its label, floated right): they work as themselves; the gaps between them do nothing.
  if (e.target.closest && e.target.closest('.td-right, .td-icons')) { if (!e.target.closest('button, a')) e.preventDefault(); return; }
  const lab = e.target.closest && e.target.closest('label');
  const own = lab && lab.querySelector('.txt[data-hl], .txt-edit');
  if (own && !e.target.matches('input') && EDITABLE.includes((own.dataset.hl || own.dataset.edit).split(':')[0])) { e.preventDefault(); e.stopPropagation(); }
}, true);
async function saveEdit(el) {
  const [kind, ...rest] = el.dataset.edit.split(':'), id = rest.join(':');
  const item = hlItem(kind, id), text = el.value.trim(), old = item.text;
  delete S.drafts[el.id]; S.editItem = null;
  if (text && text !== old) {
    await Store.set(itemPath(kind, id), item.hl.length ? { text, hl: carryHl(old, text, item.hl) } : { text });
  }
  render();
}
// Highlights are kept as the highlighted words, so an edit to those words used to drop the highlight. After an edit,
// each one follows the text: outside the change it stays as it was; overlapping the change it stretches or shrinks to
// cover the new wording; if its words were deleted outright, it goes.
function carryHl(old, text, phrases) {
  // Letter by letter: which old letters survive the edit, and where they land (longest common subsequence).
  const n = old.length, m = text.length, map = new Array(n).fill(-1);
  if (n * m <= 250000) {
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = old[i] === text[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) { if (old[i] === text[j]) { map[i++] = j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  } else { // (very long text: just the unchanged start and end)
    let p = 0; while (p < n && p < m && old[p] === text[p]) p++;
    let s = 0; while (s < n - p && s < m - p && old[n - 1 - s] === text[m - 1 - s]) s++;
    for (let i = 0; i < p; i++) map[i] = i; for (let k = 1; k <= s; k++) map[n - k] = m - k;
  }
  const out = [];
  hlRanges(old, phrases).forEach(([a, b]) => {
    const kept = []; for (let i = a; i < b; i++) if (map[i] >= 0) kept.push(map[i]);
    if (!kept.length) return; // (its words were deleted)
    const ph = text.slice(kept[0], kept[kept.length - 1] + 1).trim();
    if (ph && !out.includes(ph)) out.push(ph);
  });
  return out;
}
addEventListener('scroll', hlHide, true);
addEventListener('scroll', e => { const t = e.target; if (t && t.dataset && (t.dataset.notes || t.dataset.hpp)) { const b = document.querySelector(`[data-back="${t.id}"]`); if (b) b.scrollTop = t.scrollTop; } }, true);

/* ---------- Shared pieces ---------- */
function payBtns(t) {
  const s = students().find(x => x.name === t.payFor);
  if (!s) return '';
  const paused = /^(paused|limited)$/i.test(s.status);
  return `<span class="ship-btns"><button class="btn tiny" data-act="payEmail" data-sid="${s.sid}" title="A Payment overdue email in your Gmail Drafts">Email</button>`
    + `<button class="btn tiny" data-act="portalStatus" data-sid="${s.sid}" data-id="${t.id}" ${S.portalBusy === s.sid ? 'disabled' : ''}>${paused ? 'Full access' : 'Limit access'}</button></span>`;
}
function circle(checked, attrs, extra = '') {
  return `<input type="checkbox" class="circle" ${attrs} ${checked ? 'checked' : ''} ${extra}>`;
}

function itemList(n, kind, { compact = false, more = false } = {}) {
  const items = itemsFor(n, kind);
  const empty = kind === 'priority' || more ? '' : '<li class="empty">Nothing yet.</li>'; // (Bring Tomorrow: blank when empty, like Shopping)
  return `<ul class="checks drop-list ${items.length ? '' : 'is-empty'}" data-drop="items" data-day="${n}" data-kind="${kind}">
    ${items.map(t => {
      // "Bag check" also counts as done once every bag in use is checked.
      const bag = kind === 'todo' && isBagItem(t.text);
      const done = t.done || (bag && bagsAllDone(t.day ?? 1));
      let open = '';
      if (kind === 'todo' && isBinderItem(t.text)) open = `<button class="btn tiny" data-act="binderOpen" data-id="${t.id}">Print · ${attending().length}</button>`;
      if (kind === 'todo' && evalKindOf(t.text)) open = `<span class="ship-btns"><button class="eye" data-act="evalQr" data-k="${evalKindOf(t.text)}" title="${EVAL_TITLES[evalKindOf(t.text)]} QR code" aria-label="${EVAL_TITLES[evalKindOf(t.text)]} QR code">${QR_ICON}</button></span>`;
      if (kind === 'todo' && (t.day ?? 1) === PREP && isCertItem(t.text)) open = `<span class="ship-btns"><button class="eye" data-act="certOpen" title="Print certificates (${attending().length} student${attending().length === 1 ? '' : 's'})" aria-label="Print certificates">${PRINTER}</button></span>`;
      if (kind === 'todo' && (t.day ?? 1) === PREP && isPaperItem(t.text)) open = `<span class="ship-btns"><button class="eye" data-act="paperOpen" title="Print class paperwork" aria-label="Print class paperwork">${PRINTER}</button></span>`;
      if (kind === 'todo' && (t.day ?? 1) === PREP && isSchedPrintItem(t.text)) open = `<span class="ship-btns"><button class="eye" data-act="schedPrintAll" title="Print every day's schedule" aria-label="Print daily schedules">${PRINTER}</button></span>`;
      if (kind === 'todo' && isBinderList(t.text)) open = `<span class="ship-btns">`
        + `<button class="eye" data-act="bpOpen" data-id="${t.id}" title="Print binder packets (${attending().length} student${attending().length === 1 ? '' : 's'})" aria-label="Print binder packets">${PRINTER}</button></span>`;
      // Ship student shirts: Print Packet and Shipping File as icons (names on hover), so it all fits on one row.
      if (kind === 'ctodo' && isShirtItem(t.text)) open = `<span class="ship-btns"><button class="eye" data-act="packetOpen" title="Print Packet" aria-label="Print Packet">${PRINTER}</button>`
        + `<button class="eye" data-act="shipOpen" title="Shipping File" aria-label="Shipping File">${FILE_DOWN}</button>`
        + `<a class="eye pirate-link" href="${PIRATE_SHIP_URL}" target="_blank" rel="noopener" data-chrome title="Pirate Ship ↗" aria-label="Pirate Ship (opens in Chrome)">${PIRATE}${ARROW_OUT}</a></span>`;
      if (kind === 'ctodo' && t.roster) open = rosterBtn(t);
      if (kind === 'ctodo' && isStaffingItem(t.text)) open = staffingLink();
      // A to-do the admin script added from a Clinical Request: Open ↗ goes to their row in Clinical Tracking.
      // A Drop / Withdraw's JBL to-do: Open ↗ goes to JB Learning in Chrome (it won't open in the app).
      if (t.link && /^https:\/\//.test(t.link)) open = /\.google\.com\//.test(t.link)
        ? `<a class="btn tiny" href="${esc(t.link)}" target="_blank" rel="noopener" data-name="${esc(t.linkName || 'Clinical Tracking')}" title="Their request in the Clinical Tracking sheet">Open ↗</a>`
        : `<a class="btn tiny" href="${esc(t.link)}" target="_blank" rel="noopener" data-chrome title="${esc(t.linkName || 'Open')} (opens in Chrome)">${esc(t.linkName || 'Open')} ↗</a>`;
      // An overdue payment (the admin script adds these): Email them, Pause / Unpause their portal. Gone once it's paid.
      if (kind === 'ctodo' && t.payFor && !done) open = payBtns(t);
      if (bag) {
        const inUse = bagsInUse(), ok = inUse.filter(b => bagDone(t.day ?? 1, b)).length;
        open = `<button class="btn tiny" data-act="openBag" data-d="${t.day ?? 1}">${compact ? ok + '/' + inUse.length : 'Open · ' + ok + '/' + inUse.length + ' bags'}</button>`;
      }
      // Every row the same way: its buttons, due date and × float at the top right, and the words flow around them
      // (beside them on the first line, the full width under them).
      // Icon-only buttons (printer, QR code, the shirt-shipping icons) belong to the words: right after them. Labeled buttons stay right.
      const icons = open.startsWith('<span class="ship-btns">') ? `<span class="td-icons">${open}</span>` : '';
      if (icons) open = '';
      const right = `<span class="td-right">${open}${kind === 'todo' || kind === 'ctodo' ? (compact && !dueOf(kind, t) ? '' : dueBits(kind, t, done)) : ''}${compact ? '' : `<button class="x" data-act="delTodo" data-id="${t.id}" aria-label="Delete">×</button>`}</span>`;
      return `<li class="${done ? 'done' : ''} td-row" draggable="true" data-drag="item" data-id="${t.id}">
      <label>${circle(done, `data-act="todo" data-id="${t.id}"`)}<span>${right}${t.roster ? rosterLabel(t) : hlTxt('todo', t.id, t.text, t.hl) + howtoBtn(t.text)}${icons}${t.rolledFrom ? ` <em class="tag-soft">unfinished · Day ${t.rolledFrom}</em>` : ''}</span></label>
    </li>`;
    }).join('') || empty}
  </ul>`;
}

// A list's + (top right, or by a small heading): opens a box at the top; type, Enter to add (and keep going).
// Esc, or clicking away with it empty, closes it. k: which list (S.changesAdd); inId: the box's id.
const plusBtn = (k, inId, label) => `<button class="add-plus small-plus" data-act="chAdd" data-k="${esc(k)}" data-in="${esc(inId)}" title="${label}" aria-label="${label}">+</button>`;
function addRow(n, kind, placeholder) {
  const k = 'add-' + kind + '-' + n, key = kind + '-' + n;
  if (S.changesAdd !== key) return '';
  return `<div class="add-row"><input id="${k}" data-draft="${k}" data-add="${kind}" data-day="${n}" data-chadd="${key}" placeholder="${placeholder}" value="${esc(S.drafts[k] || '')}"></div>`;
}
const addPlus = (n, kind, label) => plusBtn(kind + '-' + n, 'add-' + kind + '-' + n, label);

// The day's to-dos, then staff paperwork (from the Staffing tab) as plain lines at the end.
function todoList(n, { compact = false, carry = true } = {}) {
  const staff = staffTasks(n, { carry });
  return itemList(n, 'todo', { compact, more: staff.length > 0 }) + (staff.length ? `<ul class="checks staff">${staff.map(t => `<li class="${t.done ? 'done' : ''}">
    <label>${circle(t.done, t.attrs)}<span><span class="txt">${t.html}</span>${t.who ? ` <span class="who">(${esc(t.who)})</span>` : ''}${t.sub ? ` <span class="sub">${t.sub}</span>` : ''}${t.late ? ` <em class="tag-soft">unfinished · Day ${t.late}</em>` : ''}</span></label></li>`).join('')}</ul>` : '');
}

// "Hide checked" / "Show checked" (remembered on this computer).
// Each list's eye remembers its own choice on this computer; until you click it, the
// list follows Setup → "Checked items" (shown unless you change it there).
const HIDE_KEYS = ['todo', 'bring', 'shop', 'pack', 'docs', 'setup', 'next', 'upd', 'ctodo'];
const hidden = k => { const v = pref('hide-' + k); return v != null ? v === '1' : !!(S.settings && S.settings.hideCheckedDefault); };
const BOOK = '<svg viewBox="0 0 24 24"><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5c-.8 0-1.5.7-1.5 1.5zM20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5.7 1.5 1.5z"/><path d="M4 20.5V5.5M20 20.5V5.5"/></svg>';
const RESET = '<svg viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v3.8h3.8"/></svg>';
const SHEET = '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 12.5l2 2 4-4.5"/></svg>';
const EYE = '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>';
// Pirate Ship's skull and crossbones (in our thin-line style), and a small ↗ for "opens a website".
const PIRATE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.2" r="4.6"/><path d="M5.5 13.8l13 6.4M18.5 13.8l-13 6.4"/><circle cx="4.6" cy="13.4" r="1.1"/><circle cx="19.4" cy="13.4" r="1.1"/><circle cx="4.6" cy="20.6" r="1.1"/><circle cx="19.4" cy="20.6" r="1.1"/></svg>';
const ARROW_OUT = '<svg class="arrow-out" viewBox="0 0 24 24"><path d="M8 16L16 8M9.5 8H16v6.5"/></svg>';
const FILE_DOWN = '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/><path d="M12 10.5v6M9.5 14l2.5 2.5 2.5-2.5"/></svg>';
const PRINTER = '<svg viewBox="0 0 24 24"><path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/></svg>';
// Phones: a box title that folds the box (k = its saved choice; def = folded until picked). Desktop: just the title.
const phFolded = (k, def = true) => { const v = pref(k); return v ? v !== 'open' : def; };
const phFoldBtn = (k, title, def = true) => { const f = phFolded(k, def);
  return `<button class="ph-fold" data-act="phFold" data-k="${k}"${def ? '' : ' data-def="open"'} aria-expanded="${!f}"><span class="inq-caret on-phone">${f ? '▸' : '▾'}</span>${title}</button>`; };
const hideToggle = k => { const h = hidden(k), label = h ? 'Show checked' : 'Hide checked';
  return `<button class="eye ${h ? 'off' : ''}" data-act="hideDone" data-k="${k}" title="${label}" aria-label="${label}">${h ? EYE_OFF : EYE}</button>`; };

function notesArea(n, placeholder) {
  const id = 'notes-' + n;
  // Until the day's notes are typed in, they start from Setup → Day Templates.
  const saved = S.days[n] && S.days[n].notes;
  const val = S.drafts[id] ?? (saved !== undefined ? saved : (cfg().dayNotes[n] || ''));
  // Highlights: a layer behind the (see-through) typing box draws them under the words.
  return `<div class="notes-wrap"><div class="notes-back" aria-hidden="true" data-back="${id}">${notesBack(val, notesHl(n))}</div>
    <textarea id="${id}" class="lined" data-draft="${id}" data-notes="${n}" rows="6" placeholder="${placeholder}">${esc(val)}</textarea></div>`;
}
// Notes highlights are saved like list items' (the highlighted words), on days/{n}.hl.
// (n = 'hp': a helper's Personal Notes, saved on helpers/{email}/data/personal.hl: helper.js)
const notesHl = n => n === 'hp' ? ((S.hpPersonal || {}).hl || []) : (S.days[n] && S.days[n].hl) || [];
const saveNotesHl = (n, hl) => n === 'hp' ? Store.set(hp('data/personal'), { hl }) : Store.set(P('days/' + n), { hl });
function notesBack(text, phrases) {
  let html = '', at = 0;
  hlRanges(text, phrases).forEach(([a, b]) => { html += esc(text.slice(at, a)) + `<mark class="nhl">${esc(text.slice(a, b))}</mark>`; at = b; });
  return html + esc(text.slice(at)) + '\n '; // the extra line keeps it as tall as the typing box
}
function syncBack(t) {
  const back = document.querySelector(`[data-back="${t.id}"]`);
  if (!back) return;
  back.innerHTML = notesBack(t.value, notesHl(t.dataset.hpp ? 'hp' : noteDay(t.dataset.notes)));
  back.scrollTop = t.scrollTop;
}

/* ---------- Course page ---------- */
function courseView() {
  if (!S.sheet) return loadingView();
  // Setup Checklist not done yet but an orientation roster is waiting: Course To-Do sits on top of the
  // checklist's column, as tall as its items, and the checklist scrolls in what's left (all on one screen).
  const waiting = !setupComplete() && hasRosterTodos();
  let layout = cfg().layout;
  if (waiting) {
    layout = layout.map(col => col.filter(b => b !== 'ctodo'));
    const col = layout.find(c => c.includes('setup')) || layout[layout.length - 1];
    col.splice(Math.max(0, col.indexOf('setup')), 0, 'ctodo');
  }
  return `<div class="board course-board ${setupComplete() ? 'setup-done' : ''} ${waiting ? 'roster-waiting' : ''}">
    ${layout.map((col, i) => `<div class="board-col" data-drop="boxes" data-col="${i}">${col.map(b => box(b, 'course')).join('')}</div>`).join('')}
  </div>`;
}
const nextCohort = (key = S.cohortKey) => {
  const me = cohortRank(key);
  if (me == null) return null;
  return S.cohorts.map(c => ({ ...c, r: cohortRank(c.key) })).filter(c => c.r != null && c.r > me).sort((a, b) => a.r - b.r)[0] || null;
};
// Course Details: the status pill on the left of the header; clicking it opens a menu to change it.
const STATUS_HELP = { Upcoming: 'Not started. Students can sign in to Getting Started until their orientation.', Active: 'Students can sign in to the Student Portal (Getting Started until their orientation starts).',
  Former: 'Only the Resources tab in the Student Portal; its folder moves to Former/Test Cohorts.' };
function statusMenu() {
  const st = S.sheet.status || '';
  if (amHelper()) return `<span class="status-wrap"><span class="status-pill ${slug(st)}">${esc(st || 'Unknown')}</span></span>`; // (only Bella / Nick change it)
  return `<span class="status-wrap"><button class="status-pill ${slug(st)}" data-act="statusMenu" title="Change the status" aria-haspopup="true" aria-expanded="${!!S.statusMenu}">${esc(st || 'Unknown')}</button>
    ${S.statusMenu ? `<div class="status-menu" role="menu">${Object.keys(STATUS_HELP).map(x => x === st
      ? `<div class="status-opt on"><b>${x} ✓</b><span>${STATUS_HELP[x]}</span></div>`
      : `<button class="status-opt" role="menuitem" data-act="setStatus" data-k="${esc(S.cohortKey)}" data-s="${x}"><b>${x}</b><span>${STATUS_HELP[x]}</span></button>`).join('')}
      ${isTestCohort(S.cohortKey) ? `<button class="status-opt reset-opt" role="menuitem" data-act="resetAsk"><b>Reset test cohort</b><span>Back to brand new: clears its app data, its sheet’s rows and Course Details, and trashes its folder’s files.</span></button>` : ''}</div>` : ''}</span>`;
}
// Make Upcoming / Active / Former: a pop-up that says everything it changes before it does it.
function statusAskModal() {
  const { key, status, busy } = S.statusAsk, was = ((S.cohorts || []).find(c => c.key === key) || {}).status || '';
  const items = status === 'Former' ? [
    'Its students only see the <b>Resources</b> tab in the Student Portal.',
    'Its folder moves into <b>Former/Test Cohorts</b> in Drive.',
    '<b class="warn-text">Roster signatures and roster lists come out of the app’s database. This can’t be undone.</b> The finished roster PDFs in Drive stay.',
    'The automatic checks stop for it: Clinical Requests, overdue payments, Tally sign-ups and the 7 PM feedback PDFs.',
    'The Morning Email stops listing its emails and to-dos.',
    'Its Academy Week comes off the Staff Portal and the Staff page’s pay estimates. Anyone still unpaid shows under <b>Also owed</b>.',
  ] : status === 'Active' ? [
    'Students on its roster can <b>sign in to the Student Portal</b>: Getting Started until their orientation starts, then the full portal.',
    'Its emails, Morning Email, automatic checks and staff schedule keep running, as they did while Upcoming.',
    ...(/former/i.test(was) ? ['Its folder moves back out of Former/Test Cohorts, and the automatic checks start again.'] : []),
  ] : [
    'Students on its roster can sign in to <b>Getting Started</b> until their orientation starts.',
    'Its emails, Morning Email, automatic checks and staff schedule run as usual.',
    ...(/former/i.test(was) ? ['Its folder moves back out of Former/Test Cohorts.'] : []),
  ];
  return `<div class="overlay" data-act="statusAskClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Make ${esc(key)} ${esc(status)}?</h2><button class="x big" data-act="statusAskClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top"><ul class="status-ask">${items.map(x => `<li>${x}</li>`).join('')}</ul></div>
    <div class="modal-foot"><button class="btn" data-act="statusAskClose" ${busy ? 'disabled' : ''}>Cancel</button>
      <button class="btn primary ${status === 'Former' ? 'danger' : ''}" data-act="setStatusGo" ${busy ? 'disabled' : ''}>${busy ? 'Saving…' : 'Make ' + esc(status)}</button></div>
  </div></div>`;
}
function dropClose() { S.dropAsk = null; S.datePick = null; ['drop-kind', 'drop-date', 'drop-note', 'drop-rec'].forEach(k => delete S.drafts[k]); render(); }
// Reset test cohort (Test/QA cohorts only; the Admin Apps Script checks again, and checks the folder and sheet names).
function resetModal() {
  const key = S.cohortKey, typed = String(S.drafts.resetName || '').trim();
  if (S.resetBusy) return `<div class="overlay"><div class="modal confirm"><div class="modal-head"><h2>Resetting ${esc(key)}…</h2></div>
    <div class="modal-body"><p class="muted">Clearing the app, the sheet and the folder. This can take a minute; the app reloads when it’s done.</p></div></div></div>`;
  return `<div class="overlay" data-act="resetCancel"><div class="modal confirm" data-stop>
    <div class="modal-head"><h2>Reset Test Cohort</h2><button class="x big" data-act="resetCancel" aria-label="Close">×</button></div>
    <div class="modal-body"><p>Reset <b>${esc(key)}</b> back to brand new?</p>
      <ul class="reset-list">
        <li><b>App:</b> all of its to-dos, checklist ticks, notes, emails sent, rosters and signatures, Academy Week days, packing and schedule. Status goes back to Upcoming.</li>
        <li><b>Its sheet:</b> every student row and the Course Details are emptied.</li>
        <li><b>Its Drive folder:</b> docs and PDFs (syllabus, schedule, Admin folder) go to the Drive trash. Other sheets keep their headers, with their rows emptied.</li>
      </ul>
      <p class="muted small">Nothing outside ${esc(key)} is touched. Type <b>${esc(key)}</b> to reset it.</p>
      <input id="resetName" class="reset-name" autocomplete="off" placeholder="${esc(key)}" value="${esc(S.drafts.resetName || '')}"></div>
    <div class="modal-foot"><button class="btn" data-act="resetCancel">Cancel</button><button class="btn primary danger" data-act="resetGo" ${typed === key ? '' : 'disabled'}>Reset</button></div>
  </div></div>`;
}
// Short label ("Make Former") so it fits beside its checklist item; which cohort is in the hover text.
const statusBtn = (key, status) => `<button class="btn tiny" data-act="setStatus" data-k="${esc(key)}" data-s="${status}" title="Make ${esc(key)} ${status}">Make ${status}</button>`;

// Course Details box: what's in the sheet's settings box, TBD where it's blank.
function infoBox() {
  const i = cohortInfo(), st = S.sheet.status || '', x = courseExtra();
  const tbd = '<span class="tbd">TBD</span>';
  const date = v => isIsoDate(v) ? esc(longDate(v)) : v ? esc(v) : tbd;
  const days = weekDays().filter(d => d.iso);
  const aw = days.length ? esc(longDate(days[0].iso)) + ' – ' + esc(parseIso(days[days.length - 1].iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })) : date(i.academyStart);
  const awShort = days.length ? esc(revDay(days[0].iso)) + ' – ' + esc(revDay(days[days.length - 1].iso)) : isIsoDate(i.academyStart) ? esc(revDay(i.academyStart)) : aw;
  // Phones: shorter wording so each row fits on one line ("Sat 8/15 · 11 AM", "Sat 12/12 – Wed 12/16", just the Meet code).
  const ph = (full, short) => `<span class="off-phone">${full}</span><span class="on-phone">${short}</span>`;
  const shortT = t => String(t || '').replace(/:00(?=\s*[AP]M)/i, '');
  const meetCode = String(i.meet || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').split('/').pop();
  const meet = i.meet ? `<a href="${esc(/^https?:/i.test(i.meet) ? i.meet : 'https://' + i.meet)}" target="_blank" rel="noopener">${ph(esc(i.meet.replace(/^https?:\/\//i, '')), esc(meetCode))}</a>` : tbd;
  const rev = (i.reviews || []).map(v => isIsoDate(v) ? shortDate(v) : v);
  const upcoming = (i.reviews || []).filter(v => isIsoDate(v) && v >= todayIso());
  // Enrolled includes paused students. Dropped = the dropped list under the roster (B37 down) + Blocked still on it
  // + Not attending / Dropped · Day N in the app (not counted as enrolled).
  const list = attending(), paused = list.filter(x => /^(paused|limited)$/i.test(x.status)).length;
  const dropped = students().filter(x => x.out).length + S.sheet.students.filter(x => /^blocked$/i.test(x.status)).length + (S.sheet.dropped || []).length;
  const row = (label, val) => `<div class="info-row"><span>${label}</span><b>${val}</b></div>`;
  return `<div class="info-rows">
    ${row('Season', esc(seasonText()))}
    ${row('Students', `<button class="cell-link info-go" data-act="view" data-v="students" title="Open the Students page">${list.length} enrolled${paused ? ` · ${paused} limited` : ''}${dropped ? ` · ${dropped} dropped` : ''}</button>`)}
    ${row(ph('VAOEMS Course No.', 'VAOEMS No.'), i.courseNos ? courseNoPinText(i.courseNos, S.cohortKey) : tbd)}
    ${row('Orientation', isIsoDate(i.firstDay) ? ph(date(i.firstDay) + ' · ' + esc(x.orientTime), esc(revDay(i.firstDay)) + (x.orientTime ? ' · ' + esc(shortT(x.orientTime)) : '')) : date(i.firstDay))}
    ${row('Review sessions', rev.length ? (() => { // one tap (icon or words) opens the pop-up; it lists every date
      const nd = `${rev.length} date${rev.length === 1 ? '' : 's'}`, w = revWaiting();
      return `<button class="rv-row" data-act="revPop" title="Sign-ups, questions and every date" aria-label="Review sessions: sign-ups and questions">${CAL_ICON}<span class="rv-row-t">${upcoming.length ? ph(`${nd} · next ${shortDate(upcoming[0])}`, `next ${shortDate(upcoming[0])}`) : nd + ' · all past'}${w ? ` · <span class="rv-qn">${w} question${w === 1 ? '' : 's'}</span>` : ''}</span></button>`;
    })() : tbd)}
    ${row('Full CPR course', ph((isIsoDate(i.cpr) && isIsoDate(i.firstDay) && i.cpr.slice(0, 4) === i.firstDay.slice(0, 4) // (same year as orientation: no year, so it fits on one line)
      ? esc(parseIso(i.cpr).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })) : date(i.cpr)) + (isIsoDate(i.cpr) && x.cprTime ? ' · ' + esc(x.cprTime) : ''),
      isIsoDate(i.cpr) ? esc(revDay(i.cpr)) + (x.cprTime ? ' · ' + esc(shortT(x.cprTime)) : '') : date(i.cpr)))}
    ${row('Deadlines', qzDlRow())}
    ${row('Academy Week', ph(aw, awShort))}
    <div class="info-row"><span>Location</span><b class="one-line" title="${esc(x.awLocation)}">${x.awLocation ? esc(x.awLocation) : tbd}</b></div>
    ${row('Google Meet', meet)}
    ${row('JBL course code', i.jbl ? esc(i.jbl) : tbd)}
    ${row(pvInfoLabel(), pvInfoValue())}
  </div>
  <div class="info-links">
    ${S.sheet.folderUrl ? `<a class="btn small" href="${esc(S.sheet.folderUrl)}" target="_blank" rel="noopener" data-name="${esc(cname())} Folder"><span class="off-phone">Cohort folder</span><span class="on-phone">Folder</span> ↗</a>` : ''}
    ${S.sheet.sheetUrl ? `<a class="btn small" href="${esc(S.sheet.sheetUrl)}" target="_blank" rel="noopener" data-name="${esc(cname())} Sheet"><span class="off-phone">Cohort sheet</span><span class="on-phone">Sheet</span> ↗</a>` : ''}
    ${exportBtn('small')}
  </div>`;
}

// Review Sessions box: who signed up for each review session date (the Student Hub's "Review Session Sign-Ups" tab,
// one row per student) and the questions they sent, with her Reviewed tick (column J). S.rev = { key, rows, loading, err }.
// Each cohort's last sign-ups are kept (here and on the device), so switching cohorts shows them right away while a
// fresh read from the sheet happens in the background. A failed read keeps what's showing.
const revSaved = key => { try { return JSON.parse(localStorage.getItem('rev-' + key) || 'null'); } catch (e) { return null; } };
const revKeep = (key, rows) => { try { localStorage.setItem('rev-' + key, JSON.stringify(rows)); } catch (e) { /* (private window: just not kept) */ } };
function revLoad(force) {
  const key = S.cohortKey;
  if (!key || (!force && S.rev && S.rev.key === key)) return;
  S.revAll = S.revAll || {};
  const r = S.rev = S.revAll[key] = S.revAll[key] || { key, rows: revSaved(key), open: {} };
  if (r.loading) return;
  r.loading = true;
  Sheets.reviewSignups(key).then(o => { r.rows = o.rows || []; r.loading = false; r.err = ''; revKeep(key, r.rows); if (S.rev === r) render(); })
    .catch(err => { r.loading = false; if (!r.rows) r.err = err.message || String(err); if (S.rev === r) render(); });
}
// Every question, one per item: { x (the student's sign-up row), q { date, question, shot, at, reviewed, row } }.
// 2027 portal: students pick a session for each question and can send several (x.questions, each its own sheet row);
// before that it was one question per student on their sign-up row (no date: it goes with their next session).
function revQuestions(r) {
  const out = [];
  ((r && r.rows) || []).forEach(x => {
    const list = Array.isArray(x.questions) ? x.questions
      : (x.question || x.shot) ? [{ date: '', question: x.question, shot: x.shot, at: x.questionAt, reviewed: x.reviewed, row: x.row }] : [];
    list.forEach(q => out.push({ x, q }));
  });
  return out;
}
// Questions not ticked Reviewed yet (for the Course Details row), from the kept sign-ups; reads them in the background.
function revWaiting() {
  if (!(cohortInfo().reviews || []).length) return 0;
  revLoad(false);
  return revQuestions(S.rev).filter(({ q }) => !q.reviewed).length;
}
// Patient Assessment Demonstration (was Review Session Assessment; cohorts with roster column N, RC.review): after a session, each student signed up for it is either
// Completed (ticks AE: counts for clinical clearance) or Didn't attend (cohorts/<key>/reviewAttend/<date> { sid: 'absent' }).
// Someone already Completed (any date) isn't asked again. The Morning Email lists past dates with anyone still unchecked.
const revStudent = x => { const e = String(x.email || '').trim().toLowerCase(); return students().find(s => (e && String(s.email || '').toLowerCase() === e) || s.name === x.name); };
const revAbsent = (d, sid) => ((S.revAttend || {})[d] || {})[sid] === 'absent';
// Patient Assessment Demonstration (Dec 22): students pick the session for theirs (x.demo, yyyy-MM-dd: the sign-ups' column L).
// Only those are asked about for that date; someone who never picked one (signed up before this) is asked about at
// every session they signed up for, like before.
const revDemoAt = (x, d) => !x.demo || x.demo === d;
function revToCheck(d) {
  if (!reviewReq() || !S.rev || !S.rev.rows) return [];
  return S.rev.rows.filter(x => x.dates.includes(d) && revDemoAt(x, d)).map(revStudent).filter(s => s && !cellsOf(s)[RC.review] && !revAbsent(d, s.sid));
}
const revRowOf = s => ((S.rev && S.rev.rows) || []).find(r => { const m = revStudent(r); return m && m.sid === s.sid; });
function revDemoOf(s) { if (!reviewReq()) return ''; revLoad(false); const x = revRowOf(s); return (x && x.demo) || ''; }
// What the students under a date came for.
const revWhy = (x, d) => !reviewReq() || !x.demo ? '' : x.demo === d ? ' <span class="rv-why demo">Demonstration</span>' : ' <span class="rv-why">Review</span>';
// (no pick yet: no tag; they're asked about like before)
function revMark(x, d) {
  const s = reviewReq() && revStudent(x);
  if (!s || !revDemoAt(x, d)) return '';
  if (cellsOf(s)[RC.review]) return ' <span class="rv-mark done">✓ Completed</span>';
  if (revAbsent(d, s.sid)) return ` <span class="rv-mark absent">Didn’t attend</span> <button class="link rv-undo" data-act="revAttend" data-sid="${s.sid}" data-d="${d}" data-v="">Undo</button>`;
  return ` <span class="rv-acts"><button class="btn tiny primary" data-act="revAttend" data-sid="${s.sid}" data-d="${d}" data-v="done">Completed</button><button class="btn tiny" data-act="revAttend" data-sid="${s.sid}" data-d="${d}" data-v="absent">Didn’t attend</button></span>`;
}
// Confirm attended (ticks roster AE + their date in the sign-ups' column L), Didn't attend (that date, and their pick is
// cleared so their card goes back to Not Scheduled), '' = undo a Didn't attend, 'undo' = take back a confirm (back to Pending).
async function demoMark(sid, v, date) {
  const s = studentBySid(sid); if (!s) return;
  const x = revRowOf(s), save = dt => Sheets.setReviewDemo(S.cohortKey, s.email, s.name, dt).then(() => { if (x) x.demo = dt; if (S.rev && S.rev.rows) revKeep(S.cohortKey, S.rev.rows); render(); })
    .catch(err => toast('Couldn’t save the date on the sign-ups tab: ' + (err.message || err)));
  if (v === 'done') {
    if (!date) { toast('Pick the date they did it.'); return; }
    await setCells(sid, { [RC.review]: true });
    if (date) { if (x) x.demo = date; save(date); }
    toast('Confirmed: attended.');
  } else if (v === 'absent') {
    if (date) await Store.set(P('reviewAttend/' + date), { [sid]: 'absent' });
    if (x && x.demo === date) save('');
    toast('Marked Didn’t attend. Their card is back to Not Scheduled.');
  } else if (v === 'undo') {
    await setCells(sid, { [RC.review]: false });
    toast('Took back the confirm.');
  } else if (date) await Store.set(P('reviewAttend/' + date), { [sid]: null });
  render();
}
// The table cell's pop-up: what they picked, and Confirm attended / Didn't attend (or, attended: the date, with Undo).
function demoEdBody(s) {
  revLoad();
  const x = revRowOf(s), dm = (x && x.demo) || '', done = !!cellsOf(s)[RC.review], today = todayIso();
  const all = (cohortInfo().reviews || []).filter(isIsoDate).sort(), past = all.filter(d => d <= today);
  if (S.rev && S.rev.loading && !S.rev.rows) return '<p class="muted">Loading their sign-ups…</p>';
  if (done) return `<p class="demo-state done">✓ Attended${dm ? ` <b>${esc(revDay(dm))}</b>` : ''}</p>
    <div class="ce-save"><button class="btn" data-act="demoMark" data-sid="${s.sid}" data-v="undo">Undo</button></div>`;
  const key = 'demo-d-' + s.sid;
  if (S.drafts[key] === undefined) S.drafts[key] = dm || past[past.length - 1] || '';
  const pick = dm ? `<p class="demo-state">Signed up for <b>${esc(revDay(dm))}</b>${dm > today ? ' <em class="tag-soft">coming up</em>' : ''}</p>`
    : `<p class="demo-state muted">Not scheduled yet${x && x.dates.length ? ` · signed up for ${x.dates.map(d => esc(monthDay(d))).join(', ')}` : ''}.</p>`;
  const sel = all.length ? `<label class="ce-row"><span>Date they did it</span><select data-draft="${key}">${all.map(d => `<option value="${d}" ${S.drafts[key] === d ? 'selected' : ''}>${esc(revDay(d))}</option>`).join('')}</select></label>` : '';
  return pick + (dm ? '' : sel) + `<div class="ce-save demo-acts">
    ${dm ? `<button class="btn" data-act="demoMark" data-sid="${s.sid}" data-v="absent" data-d="${dm}">Didn’t attend</button>` : ''}
    <button class="btn primary" data-act="demoMark" data-sid="${s.sid}" data-v="done" ${dm ? `data-d="${dm}"` : ''}>Confirm attended</button></div>`;
}
// The Morning Email's Open in Admin: ?rv=<cohort>|<date> opens that session in the Review Sessions pop-up.
let RV_LINK = new URLSearchParams(location.search).get('rv') || '';
if (RV_LINK) history.replaceState(null, '', location.pathname);
function revDeepLink() {
  if (!RV_LINK || !S.sheet || !S.user) return;
  const [key, d] = RV_LINK.split('|');
  if (key && key !== S.cohortKey) { if (!S.rvSwitching) { S.rvSwitching = true; selectCohort(key); } return; }
  RV_LINK = ''; S.rvSwitching = false;
  revLoad(false); S.rev.open[d] = true; if (d < todayIso()) S.rev.open.past = true;
  S.revPop = true; render();
}
/* ---------- Quiz & exam deadlines (Course Details row + pop-up; one student's extensions on their Coursework tab) ----------
   cohorts/{key}.qzDeadlines = { mode: 'standard' | 'custom', due: { '01'…'38', pharm, 'exam-1'…'exam-5': 'YYYY-MM-DDTHH:MM' | null }, at, by }
   Standard (also when nothing is saved): every chapter quiz, the Pharmacology Quiz, the 5 module exams and the Clinical
   Readiness Quiz lock 24 hours before Academy Week starts (8:00 AM the day before). Custom (Hatzalah-style: their schedule
   is the real schedule): each one's own date and time; blank = standard. Clinical Readiness ('ride') sits after Module 2.
   One student's extension: students/{sid}.qzExt = { key: { due, was, note, at, by } }.
   The Student Portal reads all of this (the quiz Cloud Function, "Elevate EMS Admin/Cloud Functions"). No On/Off:
   quizzes show for every class whose First Day is in 2027 or later (and Test / QA classes). Switching to Custom also changes the cohort's
   schedule doc heading to "Course Schedule" (the portal's Resources card follows the mode); Standard changes it back. */
const QZ_KEYS = (() => { const out = []; Object.entries(TB_MODULES).forEach(([m, [a, b]]) => {
  for (let n = a; n <= Math.min(b, 38); n++) { out.push(String(n).padStart(2, '0')); if (n === 12) out.push('pharm'); } out.push('exam-' + m); if (m === '2') out.push('ride'); }); return out; })();
const qzLabel = k => k === 'pharm' ? 'Pharmacology Quiz' : k === 'ride' ? 'Clinical Readiness Quiz' : k === 'syl' ? 'Syllabus Quiz' : /^exam-/.test(k) ? 'Module ' + k.slice(5) + ' Exam' : 'Ch ' + Number(k) + ' Quiz';
const qzNow = () => { const n = new Date(); return isoOf(n) + 'T' + String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
function qzStandard() { const a = cohortInfo().academyStart; if (!isIsoDate(a)) return ''; const d = parseIso(a); d.setDate(d.getDate() - 1); return isoOf(d) + 'T08:00'; }
const qzDl = () => (S.cohortDoc && S.cohortDoc.qzDeadlines) || { mode: 'standard', due: {} };
// One quiz / exam's deadline: the student's extension, else the custom date, else standard.
function qzDueOf(k, sid) {
  const ext = sid && ((S.studentsDoc[sid] || {}).qzExt || {})[k];
  if (ext && ext.due) return ext.due;
  const d = qzDl(); return (d.mode === 'custom' && d.due && d.due[k]) || qzStandard();
}
const qzWhen = v => { if (!v) return 'TBD'; const [day, t] = v.split('T'), [h, m] = (t || '23:59').split(':').map(Number);
  return parseIso(day).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' }) + ' · ' + ((h % 12) || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM'); };
const qzLong = v => { const [day, t] = v.split('T'), [h, m] = (t || '23:59').split(':').map(Number);
  return parseIso(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' at ' + ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
function qzDlRow() {
  const d = qzDl(), std = qzStandard();
  let t;
  if (d.mode === 'custom') { const next = QZ_KEYS.map(k => qzDueOf(k)).filter(v => v && v >= qzNow()).sort()[0]; t = next ? 'Custom · next due ' + qzWhen(next) : 'Custom · all past'; }
  else t = std ? 'Standard · ' + qzWhen(std) : 'Standard · needs Academy Week start';
  return `<button class="rv-row" data-act="qzdOpen" title="When quizzes and exams lock" aria-label="Quiz and exam deadlines">${CAL_ICON}<span class="rv-row-t">${esc(t)}</span></button>`;
}
function qzDlModal() {
  const m = S.qzDlEd, std = qzStandard(), custom = m.mode === 'custom';
  const rows = Object.entries(TB_MODULES).map(([mod, [a, b]]) => {
    const keys = QZ_KEYS.filter(k => k === 'exam-' + mod || (k === 'pharm' || k === 'ride' ? mod === '2' : /^\d+$/.test(k) && Number(k) >= a && Number(k) <= b));
    return `<h4 class="qzd-h">Module ${mod} <span class="muted small">Ch ${a}–${Math.min(b, 38)}</span></h4>` + keys.map(k => { const [dd, tt] = (m.due[k] || '').split('T');
      if (dd) S.drafts['qzd-d-' + k] = dd; else delete S.drafts['qzd-d-' + k]; // (the app's date picker reads drafts; m.due stays the truth)
      return `<div class="qzd-row ${/^exam/.test(k) ? 'exam' : ''}"><span class="qzd-l">${esc(qzLabel(k))}${/^\d+$/.test(k) ? ` <span class="muted small">${esc(TB_TITLES[Number(k)] || '')}</span>` : ''}</span>
        ${datePicker('qzd-d-' + k, { optional: true, empty: 'Standard', title: qzLabel(k) })}<select class="tm-sel" data-qzd="${k}" data-f="t" aria-label="${esc(qzLabel(k))} time">${timeOptions(tt || (m.tm || {})[k])}</select>
        <button class="x" data-act="qzdClear" data-k="${k}" title="Clear (standard deadline)" aria-label="Clear">×</button></div>`; }).join('');
  }).join('');
  return `<div class="overlay" data-act="qzdClose"><div class="modal small-modal qzd-modal" data-stop>
    <div class="modal-head"><h2>Quiz &amp; Exam Deadlines</h2><button class="x big" data-act="qzdClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top" data-keep-scroll="qzd">
      <div class="seg wide">${[['standard', 'Standard'], ['custom', 'Custom']].map(([k, l]) => `<button class="${m.mode === k ? 'on' : ''}" data-act="qzdMode" data-v="${k}">${l}</button>`).join('')}</div>
      ${custom ? `<p>Each quiz and exam gets its own deadline, and the schedule says “Course Schedule” instead of “Suggested Schedule” in the Student Portal.</p>
        <p class="muted small">No date = the standard deadline (${esc(std ? qzWhen(std) : 'Academy Week start not set')}).</p>
        <div class="qzd-tools"><button class="btn small" data-act="qzdFill" ${m.filling ? 'disabled' : ''}>${m.filling ? 'Reading the schedule…' : 'Fill from Schedule'}</button><button class="btn small" data-act="qzdClearAll">Clear all</button></div>
        ${m.note ? `<p class="qzd-note">${esc(m.note)}</p>` : ''}${rows}`
      : `<p>All coursework (quizzes and exams) locks <b>${std ? esc(qzLong(std)) : 'TBD'}</b>, 24 hours before Academy Week starts.${std ? '' : ' (Set the Academy Week start in Course Details.)'} Pick Custom when this class follows a strict schedule.</p>`}
      <p class="muted small">To give one student more time, use Extend on their Coursework tab.</p>
    </div>
    <div class="modal-foot"><button class="btn" data-act="qzdClose">Cancel</button><button class="btn primary" data-act="qzdSave" ${m.busy ? 'disabled' : ''}>${m.busy ? 'Saving…' : 'Save'}</button></div></div></div>`;
}
// The pop-up's time dropdowns: kept in S.qzDlEd until Save (a time picked before the date waits in m.tm).
function qzdInput(t) {
  const m = S.qzDlEd, k = t.dataset.qzd, [dd] = (m.due[k] || '').split('T');
  if (dd) m.due[k] = dd + 'T' + t.value; else (m.tm = m.tm || {})[k] = t.value;
}
// The pop-up's dates come from the app's date picker (keys qzd-d-<quiz or exam>).
function qzdDate(k, iso) {
  const m = S.qzDlEd; if (!m) return;
  if (!iso) { delete m.due[k]; return; }
  const [, tt] = (m.due[k] || '').split('T');
  m.due[k] = iso + 'T' + (tt || (m.tm || {})[k] || '23:59');
}
// Time dropdown choices: 11:59 PM first, then every half hour (a saved time that isn't on the list is kept).
function timeOptions(sel) {
  sel = sel || '23:59';
  const list = ['23:59', ...Array.from({ length: 48 }, (_, i) => String(Math.floor(i / 2)).padStart(2, '0') + ':' + (i % 2 ? '30' : '00'))];
  if (!list.includes(sel)) list.splice(1, 0, sel);
  const lab = v => { const [h, m] = v.split(':').map(Number); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
  return list.map(v => `<option value="${v}" ${v === sel ? 'selected' : ''}>${lab(v)}</option>`).join('');
}
// Fill from the cohort's schedule: each week's chapters (and "Module N Exam") are due 11:59 PM on the Saturday that ends
// that week (Sun–Sat week holding week n's date = orientation + n weeks), never later than the standard deadline.
async function qzdFill() {
  const m = S.qzDlEd, key = S.cohortKey, orient = cohortInfo().firstDay, std = qzStandard();
  if (!isIsoDate(orient)) { m.note = 'Set the orientation date in Course Details first.'; render(); return; }
  m.filling = true; m.note = ''; render();
  try {
    const { weeks = [] } = await Sheets.scheduleWeeks(key), got = {};
    weeks.forEach(({ week, lectures }) => {
      const w = Number(week); if (!(w >= 0)) return;
      const d = parseIso(orient); d.setDate(d.getDate() + w * 7); d.setDate(d.getDate() + 6 - d.getDay());
      let due = isoOf(d) + 'T23:59'; if (std && due > std) due = std;
      const text = String(lectures || '');
      for (const x of text.matchAll(/\bCh\.?\s*(\d{1,2})\b/gi)) { const n = Number(x[1]); if (n >= 1 && n <= 38 && !got[String(n).padStart(2, '0')]) got[String(n).padStart(2, '0')] = due; }
      for (const x of text.matchAll(/Module\s*(\d)\s*Exam/gi)) if (!got['exam-' + x[1]]) got['exam-' + x[1]] = due;
    });
    if (got['12'] && !got.pharm) got.pharm = got['12'];
    if (got['exam-2'] && !got.ride) got.ride = got['exam-2']; // (Clinical Readiness isn't on the schedule: with the Module 2 Exam)
    Object.assign(m.due, got);
    const missing = QZ_KEYS.filter(k => !got[k]);
    m.note = `Filled ${QZ_KEYS.length - missing.length} of ${QZ_KEYS.length} from the schedule (due 11:59 PM Saturday, the end of that week; Clinical Readiness with the Module 2 Exam). ${missing.length ? 'Not on the schedule: ' + missing.map(qzLabel).join(', ') + ' (standard unless you add a date). ' : ''}Check them, then Save.`;
  } catch (err) { m.note = 'Couldn’t read the schedule: ' + (err.message || err); }
  m.filling = false; render();
}
async function qzdSave() {
  const m = S.qzDlEd, key = S.cohortKey, was = qzDl().mode === 'custom', custom = m.mode === 'custom';
  m.busy = true; render();
  const due = {}; QZ_KEYS.forEach(k => { due[k] = custom && m.due[k] ? m.due[k] : null; });
  try { await Store.set('cohorts/' + key, { qzDeadlines: { mode: m.mode, due, at: Date.now(), by: meName() } }); }
  catch (err) { m.busy = false; render(); toast('Couldn’t save: ' + (err.message || err)); return; }
  S.qzDlEd = null; render();
  if (was === custom) { toast('Deadlines saved.'); return; }
  Sheets.setScheduleTitle(key, custom).then(r => toast(`Deadlines saved. The schedule now says “${custom ? 'Course Schedule' : 'Suggested Course Schedule'}”.`
      + (r && r.syllabus ? ` The syllabus mentions “suggested schedule” ${r.syllabus === 1 ? 'once' : r.syllabus + ' times'}: change it there if you want.` : '')))
    .catch(err => toast('Deadlines saved, but the schedule’s heading didn’t change: ' + (err.message || err)));
}
// Student page → Coursework: their extensions, and Extend (one quiz or exam, a new date, an optional note).
function qzExtCard(s) {
  const ext = (S.studentsDoc[s.sid] || {}).qzExt || {}, list = QZ_KEYS.filter(k => ext[k] && ext[k].due), d = qzDl(), sid = s.sid;
  const dk = f => 'qzx-' + f + '-' + sid, pick = S.drafts[dk('k')] || '';
  const form = S.qzxEd === sid ? `<div class="qzx-form">
      <select data-draft="${dk('k')}" aria-label="Quiz or exam"><option value="">Pick a quiz or exam…</option>${QZ_KEYS.map(k => `<option value="${k}" ${pick === k ? 'selected' : ''}>${esc(qzLabel(k))} · due ${esc(qzWhen(qzDueOf(k)))}</option>`).join('')}</select>
      <span class="qzx-when">${datePicker(dk('d'), { optional: true, empty: 'Pick a date', title: 'New deadline' })}<select class="tm-sel" data-draft="${dk('t')}" aria-label="New time">${timeOptions(S.drafts[dk('t')])}</select></span>
      <input data-draft="${dk('n')}" value="${esc(S.drafts[dk('n')] || '')}" placeholder="Note (optional): why" autocomplete="off">
      <span class="qzx-btns"><button class="btn small" data-act="qzxCancel" data-sid="${sid}">Cancel</button><button class="btn small primary" data-act="qzxSave" data-sid="${sid}">Extend</button></span></div>`
    : `<button class="btn small" data-act="qzxOpen" data-sid="${sid}">Extend a quiz or exam</button>`;
  return `<section class="sp-card sp-wide qzx"><h3>Quiz &amp; exam deadlines <span class="muted small">${d.mode === 'custom' ? 'custom schedule' : 'standard · ' + esc(qzWhen(qzStandard()))}</span></h3>
    ${list.length ? `<ul class="qzx-list">${list.map(k => { const x = ext[k];
      return `<li><span><b>${esc(qzLabel(k))}</b> extended to <b>${esc(qzWhen(x.due))}</b> <span class="muted small">(was ${esc(qzWhen(x.was))} · ${esc(x.by || '')} ${x.at ? esc(monthDay(isoOf(new Date(x.at)))) : ''})</span>${x.note ? `<span class="qzx-note">${esc(x.note)}</span>` : ''}</span>
        <button class="x" data-act="qzxDel" data-sid="${sid}" data-k="${k}" title="Remove this extension" aria-label="Remove this extension">×</button></li>`; }).join('')}</ul>` : ''}
    ${S.qzxEd === sid ? form : `<div class="qzx-row">${list.length ? '<span></span>' : '<span class="muted small">No extensions.</span>'}${form}</div>`}</section>`;
}
// Gradebook cell (Dec 21): this quiz / exam's deadline for this student, and extending it right there (the same
// students/{sid}.qzExt as Coursework's Quiz & exam deadlines card, so a change in either shows in both).
function gbDeadlineBox(sid, k) {
  const x = ((S.studentsDoc[sid] || {}).qzExt || {})[k], dk = f => 'qzx-' + f + '-' + sid;
  const now = x && x.due ? `Extended to <b>${esc(qzWhen(x.due))}</b> <span class="muted small">(was ${esc(qzWhen(x.was))}${x.by ? ' · ' + esc(x.by) : ''}${x.note ? ' · “' + esc(x.note) + '”' : ''})</span>
      <button class="link" data-act="qzxDel" data-sid="${sid}" data-k="${k}">Remove extension</button>` : `Due <b>${esc(qzWhen(qzDueOf(k)))}</b>`;
  return `<h3 class="gbd-h">Deadline extension</h3><p class="gbd-now">${now}</p>
    <div class="qzx-form gbd-dl"><span class="qzx-when">${datePicker(dk('d'), { optional: true, empty: 'Pick a date', title: 'New deadline' })}<select class="tm-sel" data-draft="${dk('t')}" aria-label="New time">${timeOptions(S.drafts[dk('t')])}</select></span>
      <span class="gbd-dlrow"><input data-draft="${dk('n')}" value="${esc(S.drafts[dk('n')] || '')}" placeholder="Note (optional): why" autocomplete="off">
        <button class="btn small primary" data-act="gbxSave" data-sid="${sid}" data-k="${k}">Extend</button></span></div>`;
}
async function qzxSave(sid) {
  const dk = f => 'qzx-' + f + '-' + sid, k = S.drafts[dk('k')], day = S.drafts[dk('d')];
  if (!k || !isIsoDate(day)) { toast('Pick the quiz or exam and the new date.'); return; }
  const due = day + 'T' + (S.drafts[dk('t')] || '23:59'), was = qzDueOf(k);
  await Store.set(P('students/' + sid), { qzExt: { [k]: { due, was, note: String(S.drafts[dk('n')] || '').trim(), at: Date.now(), by: meName() } } });
  ['k', 'd', 't', 'n'].forEach(f => delete S.drafts[dk(f)]);
  S.qzxEd = null; render(); toast(qzLabel(k) + ' extended to ' + qzWhen(due) + '.');
}
/* ---------- Skills videos (student page → Coursework): what they've watched in the Student Portal ----------
   The portal plays the 19 skills videos itself and the quiz server saves cohorts/{key}/skillVideos/{sid}
   { v: { videoId: { secs, pct, first, last, done } } } (only seconds actually played count; Watched = 90%). Classes
   that get portal quizzes only (First Day in 2027 or later, and Test classes). Keep this list the same as
   SKILL_VIDEOS in the portal's skills.js and the Cloud Function. */
const SKILL_VIDEOS = [
  ['W_GdnvB934M', 'Stretcher', 8], ['PMEEp97zrP4', 'Reeves Sleeve', 8], ['MMZPEmha0uE', 'How to Obtain Vital Signs as an EMT', 10],
  ['kPFUUgDqwRA', 'Medical Assessment', 10], ['RxCKXLKsDBY', 'Suctioning', 11], ['rz1T_OR53qc', 'Opening the Airway', 11], ['OLFiSF4edAU', 'OPA & NPA', 11],
  ['wA2iKXuOPnc', 'O2 Cylinder', 11], ['iO8r2E9hvRk', 'NC & NRB', 11], ['etNGDON3Cw8', 'BVM', 11], ['IeVSHa4Mdms', 'Head-to-Toe Assessment', 24],
  ['YYuIKc9iyH0', 'Tourniquet', 25], ['FCsajhwDVoo', 'Makeshift Tourniquet', 25], ['Ea-c5Bzt1wI', 'Cervical Spine Immobilization', 27],
  ['ZpEXOuHQ3kg', 'Spinal Immobilization - Backboard', 28], ['AbJSE6W26eQ', 'Sling & Swath', 31], ['OqewLlgGySk', 'Splinting the Upper Extremity', 31],
  ['FOvqFnYsnuo', 'Splinting the Lower Extremity', 31], ['gme4wyrtQis', 'Traction Splint', 31]];
// Her lecture videos (Dec 22; also tracked in the portal, the same record): [id, title, ch]. Keep the same as
// LECTURE_SECS in the portal's skills.js and LECTURE_VIDEOS in the Cloud Function.
const LECTURE_VIDEOS = [
  ['m-ZTSe6wupI', 'Lecture', 1], ['Z5YHfO0NSWs', 'Lecture', 2], ['HddCiz9V7kY', 'Lecture', 3], ['l2veViD9BiU', 'Lecture', 4], ['F5CjiuspW5g', 'Lecture', 5],
  ['QD_7ptEbTXM', 'Lecture', 6], ['wFdRIRDbc1g', 'Lecture', 7], ['orfVgoLqSU8', 'Lecture', 8], ['mcamMEbmU7k', 'Lecture', 9], ['7B3aZeG1WVk', 'Lecture', 10],
  ['4iHanvDKNWI', 'Pearls', 10], ['-Vq1ohifAxE', 'Lecture', 11], ['fAszbge9YZM', 'Pearls', 11], ['ejC0WIJ06dQ', 'Lecture', 12], ['RPyGnTJg7yY', 'Lecture', 13],
  ['1rm6N9ixxhQ', 'Pearls', 13], ['snzXiwCor6g', 'Lecture', 14], ['dW1flGp7xzw', 'Lecture', 15], ['l3bN-S-ZXhU', 'Lecture', 16], ['ZPzffk2WT9s', 'Lecture', 17],
  ['Wkq1ZkXHyaY', 'Lecture', 18], ['3ybcSPV6s2Q', 'Lecture', 19], ['g7F84Eb-ln8', 'Lecture', 20], ['sVJpaWpUE5c', 'Lecture', 21], ['yAzFPC36jOg', 'Lecture', 22],
  ['SyMZrocegpI', 'Lecture', 23], ['xe3WyVyelRM', 'Lecture', 24], ['FnXntNRGYsQ', 'Lecture', 25], ['CQysGEkV4Ak', 'Lecture', 26], ['tBC75XEEQlE', 'Lecture', 27],
  ['XuUD-xKlTJ8', 'Lecture', 28], ['9kXTYvqLqjs', 'Lecture', 29], ['Echgi-z5ojI', 'Lecture', 30], ['-a1CZ6weLKs', 'Lecture', 31], ['jlHIFM1m36k', 'Lecture', 32],
  ['xuYFkBq357c', 'Lecture', 33], ['oYr4XUWX0L0', 'Part 1', 34], ['M6aCoemSHsQ', 'Part 2', 34], ['AhwHctaaZN4', 'Part 3', 34], ['faB3GQuQzB8', 'Part 1', 35],
  ['am2GThd92d4', 'Part 2', 35], ['BzpKpWSBLhI', 'Lecture', 36], ['Y_s6CDa5Tkc', 'Lecture', 37], ['u5Vk2-z5mnE', 'MCIM Lecture', 38]];
const svPortalClass = () => isTestCohort(S.cohortKey) || (isIsoDate(cohortInfo().firstDay) && cohortInfo().firstDay >= '2027-01-01');
// Listened to live (the server's copy, not this computer's saved one), so it updates while the page is open.
function svLoad(sid) {
  const k = S.cohortKey + '|' + sid, box = S.svDocs || (S.svDocs = {}), subs = S.svSubs || (S.svSubs = {});
  if (!subs[k]) subs[k] = Store.watch(P('skillVideos/' + sid), d => { box[k] = d || {}; render(); });
  return box[k];
}
// For saving a record: their video doc read once if the page hasn't loaded it yet (svLoad fills the same box live).
async function svFetch(sid) {
  if (!svPortalClass()) return;
  const k = S.cohortKey + '|' + sid, box = S.svDocs || (S.svDocs = {});
  if (box[k] === undefined) { try { box[k] = (await Store.get(P('skillVideos/' + sid))) || {}; } catch { box[k] = { failed: true }; } }
}
// Logs → Lectures / Skills videos: one row per video, in course order.
function svTable(list, v) {
  const day = ms => ms ? esc(new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : '–';
  return `<table class="lg-t"><colgroup><col><col style="width:130px"><col style="width:110px"><col style="width:110px"><col style="width:110px"></colgroup>
    <thead><tr><th>Video</th><th>Status</th><th>First watched</th><th>Last watched</th><th>Played</th></tr></thead><tbody>${list.map(([id, title, ch]) => { const x = v[id];
      return `<tr class="${x ? '' : 'lg-dim'}"><td><span class="lg-vid"><span class="lg-vn" title="${esc(title)}">${esc(title)}</span><span class="muted small">(Ch ${ch})</span></span></td><td>${!x ? '<span class="muted">Not started</span>' : x.done ? '<span class="lg-yes">✓ Watched</span>' : `<b>${x.pct || 0}%</b>`}</td>
      <td class="lg-when">${day(x && x.first)}</td><td class="lg-when">${day(x && x.last)}</td><td>${x ? Math.round((x.secs || 0) / 60) + ' min' : '–'}</td></tr>`; }).join('')}</tbody></table>
    <p class="muted small">Only time the video actually played counts (skipping ahead doesn’t); 90% = watched.</p>`;
}
function svCard(s) {
  if (!svPortalClass()) return '';
  const d = svLoad(s.sid), v = (d && d.v) || {};
  const when = ms => ms ? monthDay(isoOf(new Date(ms))) : '';
  const done = SKILL_VIDEOS.filter(([id]) => v[id] && v[id].done).length;
  const rows = SKILL_VIDEOS.map(([id, title, ch]) => {
    const x = v[id];
    const st = !x ? '<span class="muted small">Not started</span>'
      : x.done ? `<span class="sv-ok">✓ Watched</span> <span class="muted small">${when(x.done)}</span>`
      : `<b>${x.pct || 0}%</b> <span class="muted small">last ${when(x.last)}</span>`;
    return `<li class="${x && x.done ? 'done' : ''}"><span>${esc(title)} <span class="muted small">Ch ${ch}</span></span><span class="sv-st">${st}${x ? ` <span class="muted small">· ${Math.round((x.secs || 0) / 60)} min played</span>` : ''}</span></li>`;
  }).join('');
  return `<section class="sp-card sp-wide svc"><h3>Skills videos <span class="muted small">${d === undefined ? 'loading…' : d.failed ? 'couldn’t load' : `${done} of ${SKILL_VIDEOS.length} watched`}</span>
</h3>
    <p class="muted small">Watched in the Student Portal. Only time the video actually played counts (skipping ahead doesn’t); 90% = watched.</p>
    <ul class="svc-list">${rows}</ul></section>`;
}
/* ---------- NREMT Practice (student page → Coursework): their practice in the Student Portal ----------
   The quiz server saves cohorts/{key}/practice/{sid} { attempts: [{ at, mode: study | sim, total, right, pct, secs, passed }],
   days: { date: questions }, capDays: { date: true }, fast: [{ at, n, avg }] }. Flags: hit the 300-a-day limit; hit it 3+
   days in a row; 25+ answers in a session at under 5 seconds each (looks like copying, not studying). Listened to live. */
const PR_DAY_CAP = 300;
function prLoad(sid) {
  const k = S.cohortKey + '|' + sid, box = S.prDocs || (S.prDocs = {}), subs = S.prSubs || (S.prSubs = {});
  if (!subs[k]) subs[k] = Store.watch(P('practice/' + sid), d => { box[k] = d || {}; render(); });
  return box[k];
}
function prCard(s) {
  if (!svPortalClass()) return '';
  const d = prLoad(s.sid);
  if (d === undefined) return `<section class="sp-card sp-wide prc"><h3>NREMT Practice <span class="muted small">loading…</span></h3></section>`;
  const at = d.attempts || [], sims = at.filter(a => a.mode === 'sim');
  const last = at.length ? Math.max(...at.map(a => a.at || 0)) : 0, day = ms => monthDay(isoOf(new Date(ms)));
  const study = at.filter(a => a.mode !== 'sim'), sq = study.reduce((t, a) => t + (a.total || 0), 0); // (Study Mode; Simulations below)
  const savg = sq ? Math.round(study.reduce((t, a) => t + (a.right || 0), 0) / sq * 100) : null;
  // Flags
  const capDays = Object.keys(d.capDays || {}).sort(), flags = [];
  if (capDays.length) flags.push(`Hit the ${PR_DAY_CAP}-a-day limit: ${capDays.map(x => monthDay(x)).join(', ')}`);
  let run = 1, best = capDays.length ? 1 : 0, end = '';
  capDays.forEach((x, i) => { if (i && (parseIso(x) - parseIso(capDays[i - 1])) / 864e5 === 1) { run++; if (run >= best) { best = run; end = x; } } else run = 1; });
  if (best >= 3) flags.push(`Hit the limit ${best} days in a row (through ${monthDay(end)})`);
  (d.fast || []).forEach(f => flags.push(`Fast answering: ${f.n} questions at ${f.avg} s each (${day(f.at)})`));
  return `<section class="sp-card sp-wide prc"><h3>NREMT Practice <span class="muted small">${at.length ? `${at.length} session${at.length === 1 ? '' : 's'} · last used ${day(last)}` : 'not used yet'}</span></h3>
    ${at.length ? `<dl class="sp-kv prc-kv">
      <dt>Study Mode</dt><dd>${study.length ? `${sq.toLocaleString()} question${sq === 1 ? '' : 's'}${savg != null ? ` · ${savg}% right` : ''} <span class="muted small">· ${study.length} session${study.length === 1 ? '' : 's'}</span>` : '<span class="muted">Not used yet</span>'}</dd>
      <dt>Simulations</dt><dd>${sims.length ? `${sims.length} taken · ${sims.filter(a => a.passed).length} passed <span class="muted small">· last ${sims[sims.length - 1].pct}%</span>` : '<span class="muted">None taken yet</span>'}</dd></dl>` : ''}
    ${flags.length ? `<ul class="prc-flags">${flags.map(f => `<li>⚑ ${esc(f)}</li>`).join('')}</ul>` : ''}</section>`;
}
/* ---------- Gradebook (Phase 3 Step 3: the student page's top bar, right side; classes with portal quizzes) ----------
   Every student's portal grades in one grid: course grade, final, pre-final, quiz and exam averages, the 5 module exams,
   Pharmacology, Clinical Readiness and Chapters 1–38. The quiz server works the grades out (cohorts/{key}/grades/{sid},
   one place for the math) from cohorts/{key}/qzScores/{sid} { quizzes: { key: { best, tries } }, exams, ovr: { key: {
   score, note, at, by } } }; the final exam is typed in here as always (students/{sid}.grade). Click a grade: that
   student's attempts at it, and change it by hand (an override, with a note; logged in cohorts/{key}/gradeLog).
   Sync now copies everything to the roster spreadsheet (column U + a Grades tab); the Admin script also does it nightly.
   Module exams (Phase 3 Step 4): key "exam-1"…"exam-5", scores in qzScores.exams["1"…] { best, tries, retake, open }.
   ⚑ on a cell = a flagged attempt (cohorts/{key}/examFlags/{attemptId}, written by the quiz server, which also emails
   Bella and Nick); red until someone Confirms or Clears it in the exam's pop-up. Confirm also adds an "Exam flag
   confirmed" note to their record (warnings). The pop-up also has Allow one retake (exams.retake = 'unlocked'; the quiz
   server makes it 'used' when it starts) and Release device (an open attempt stuck on another device: device = null,
   the next device to open it takes it over, same clock). Module evaluations (the portal asks before each module's
   first exam; anonymous, no names): the Module evaluations button. */
const GB_ICON = '<svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 9h16M9 9v11.5M4 14.5h16"/></svg>';
const gbBtn = () => svPortalClass() ? `<button class="btn small gb-btn" data-act="gbOpen" title="Gradebook: every student's quiz and exam grades">${GB_ICON}<span>Gradebook</span></button>` : '';
const GB_PASS = { pharm: 80, ride: 90, syl: 100 };
const gbPass = k => ((tb().sets || {})[k] || {}).pass || GB_PASS[k] || PASS_MARK;
const gbExam = k => /^exam-\d$/.test(k);
function gbEff(sid, k) {
  const sc = (S.qzScores || {})[sid] || {}, o = (sc.ovr || {})[k], q = (gbExam(k) ? (sc.exams || {})[k.slice(5)] : (sc.quizzes || {})[k]) || {};
  return { v: o && o.score != null ? o.score : q.best ?? null, ovr: o && o.score != null ? o : null, best: q.best ?? null, tries: q.tries || 0, retake: q.retake || '', open: q.open || null };
}
const gbClosed = (k, sid) => { const due = qzDueOf(k, sid); return !!due && due < qzNow(); };
const gbFlags = (sid, k) => (S.examFlags || []).filter(f => f.sid === sid && f.key === k).sort((a, b) => (a.at || 0) - (b.at || 0));
function gbCell(s, k) {
  const e = gbEff(s.sid, k), pass = /^\d+$/.test(k) || gbExam(k) ? PASS_MARK : gbPass(k);
  const missed = e.v == null && !e.open && e.retake !== 'unlocked' && gbClosed(k, s.sid);
  const fl = gbExam(k) ? gbFlags(s.sid, k).filter(f => f.status !== 'cleared') : [], flNew = fl.some(f => f.status === 'new');
  const flag = fl.length ? `<span class="gb-flag ${flNew ? 'new' : ''}" title="${flNew ? 'Flagged: not reviewed yet' : 'Flag confirmed'}">⚑</span>` : '';
  if (e.open && e.v == null) return `<td><button class="gb-c" data-act="gbCell" data-sid="${s.sid}" data-k="${k}" title="${esc(qzLabel(k))} · in progress">…</button></td>`;
  const txt = e.v != null ? gradeNum(e.v) : missed ? '0' : '–', cls = e.v != null ? (e.v < pass ? 'low' : 'ok') : missed ? 'miss' : '';
  return `<td><button class="gb-c ${cls}" data-act="gbCell" data-sid="${s.sid}" data-k="${k}" title="${esc(qzLabel(k))}${e.tries ? ' · ' + e.tries + (e.tries === 1 ? ' attempt' : ' attempts') : ''}${e.ovr ? ' · ✎ changed by hand' : missed ? ' · closed, never taken' : ''}">${txt}${e.ovr ? '<sup>✎</sup>' : ''}${flag}</button></td>`;
}
/* ---------- Discussion board (Phase 4; the portal's Resources → Discussion Board) ----------
   Students page, Roster side, next to Gradebook. The class's board from Firestore (cohorts/{key}/discThreads, their
   replies, discPhotos, discFlags; the quiz server writes what students post). Tagged / reported first, with the real
   name on every post (anonymous ones say so). Reply as Instructor, Hide (reversible) or Delete, and Handled (clears the
   tag / report from the count and the Morning Email). */
const DISC_ICON = '<svg viewBox="0 0 24 24"><path d="M4 5h11a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 15 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 4 5z"/><path d="M19.5 9h.5A1.5 1.5 0 0 1 21.5 10.5v6a1.5 1.5 0 0 1-1.5 1.5h-.5V21l-4-3H11"/></svg>';
const DISC_TOPIC = t => ({ general: 'General', aw: 'Academy Week' })[t] || (/^m\d$/.test(t || '') ? 'Module ' + t.slice(1) : t || '');
const discOpenFlags = () => (S.discFlags || []).filter(f => !f.handled);
// (Dec 22: just the icon; the red count = posts waiting on an instructor)
const discBtn = () => svPortalClass() ? `<button class="btn small gb-btn disc-btn-a disc-ic-btn" data-act="discOpenA" title="Discussion board" aria-label="Discussion board${discOpenFlags().length ? ': ' + discOpenFlags().length + ' waiting' : ''}">${DISC_ICON}${discOpenFlags().length ? `<b class="disc-badge">${discOpenFlags().length}</b>` : ''}</button>` : '';
// Review Sessions (Dec 22): its own button beside Gradebook (was a tab in Logs); the same pop-up as Course Details' row.
// (Dec 31) Always there, even before dates are added (the pop-up then says how to add them) — same buttons on every cohort.
const REV_ICON = '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>';
const revBtn = () => `<button class="btn small gb-btn disc-btn-a" data-act="revPop" title="Review sessions: sign-ups, demonstrations and questions">${REV_ICON}<span>Review Sessions</span></button>`;
/* ---------- Logs (Phase 4 Step 2): the Student Hub's Assignment Log, Login Log and Review Session Sign-Ups ----------
   Read from the class's roster spreadsheet (Admin script studentLogs_; the tabs stay the record and the backup). Kept per
   class for this visit (S.logsData[key]); ↻ reads them again. Review Sign-Ups = the Review Sessions view (reviewBox). */
const LOGS_ICON = '<svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>';
const logsBtn = () => `<button class="btn small gb-btn disc-btn-a logs-btn" data-act="logsOpen" title="Logs: assignments, activity and sign-ins">${LOGS_ICON}<span>Logs</span></button>`;
function logsLoad(force) {
  const key = S.cohortKey, box = S.logsData || (S.logsData = {});
  if (!key || (!force && box[key] && (box[key].assign || box[key].loading))) return box[key];
  const L = box[key] = Object.assign(box[key] || {}, { loading: true, err: '' });
  Sheets.studentLogs(key).then(o => { Object.assign(L, { assign: o.assign || [], logins: o.logins || [], activity: o.activity || [], loading: false, at: Date.now() }); render(); })
    .catch(err => { L.loading = false; L.err = err.message || String(err); render(); });
  return L;
}
// One student's WHOLE course (Dec 22): the class's newest rows leave out older ones once a class is busy, so a student's
// page reads just their rows from every row (studentLogs with their email, else name). Kept per class + student for
// this visit (S.logsWho); ↻ in Logs reads them again. Until it's in, the class rows stand in.
const logsMine = s => { const e = String(s.email || '').trim().toLowerCase(), n = String(s.name || '').trim().toLowerCase();
  return x => (e && String(x.email).toLowerCase() === e) || String(x.name).toLowerCase() === n; };
// Who's in the Student Portal now (Dec 31): one light by the cohort name (names on hover) and "Active since" on a
// student's Logs page. From the portal's 5-minute check-ins (Code.gs portalActive_), so it can trail by a few minutes.
// Read when needed, at most every ~2 minutes, and again every 2 minutes while the app is on screen.
function actNow() {
  const k = S.cohortKey;
  if (!k) return null;
  S.actAll = S.actAll || {};
  const A = S.actAll[k] = S.actAll[k] || { list: null, at: 0, loading: false };
  if (!A.loading && Date.now() - A.at > 110000) {
    A.loading = true;
    Sheets.portalActive(k).then(o => {
      const before = JSON.stringify(A.list);
      Object.assign(A, { list: o.active || [], at: Date.now(), loading: false });
      if (S.cohortKey === k && JSON.stringify(A.list) !== before) render();
    }).catch(() => Object.assign(A, { at: Date.now(), loading: false })); // (quietly tries again next time)
  }
  return A.list;
}
setInterval(() => { if (document.visibilityState === 'visible' && S.cohortKey) actNow(); }, 120000);
const actOf = s => (actNow() || []).find(logsMine(s)) || null;
const actTime = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
function actLight() {
  const list = actNow();
  if (!S.cohortKey) return '';
  if (!list) return `<span class="live-dot" title="Checking who’s in the Student Portal…" aria-label="Checking who’s in the Student Portal" role="img"></span>`; // (always there; gray until the first read)
  const tip = list.length ? `${list.length} in the Student Portal now: ${list.map(x => x.name || x.email).join(' · ')}` : 'No one in the Student Portal right now';
  return `<span class="live-dot ${list.length ? 'on' : ''}" title="${esc(tip)}" aria-label="${esc(tip)}" role="img"></span>`;
}
function logsWhoLoad(s, force) {
  const key = S.cohortKey, box = S.logsWho || (S.logsWho = {}), k = key + '|' + s.sid;
  if (!key || (!force && box[k] && (box[k].assign || box[k].loading))) return box[k];
  const W = box[k] = Object.assign(box[k] || {}, { loading: true, err: '' }), mine = logsMine(s);
  Sheets.studentLogs(key, String(s.email || '').trim() || s.name).then(o => {
    Object.assign(W, { assign: (o.assign || []).filter(mine), logins: (o.logins || []).filter(mine), activity: (o.activity || []).filter(mine), loading: false });
    render();
  }).catch(err => { W.loading = false; W.err = err.message || String(err); render(); });
  return W;
}
// One student's rows: their whole course once it's in (ready), the class's newest rows until then.
function logsOf(s) {
  const W = logsWhoLoad(s, false) || {}, D = logsLoad(false) || {}, mine = logsMine(s);
  if (W.assign) return { ready: true, all: true, assign: W.assign, logins: W.logins, act: W.activity, err: '' };
  return { ready: false, all: false, assign: (D.assign || []).filter(mine), logins: (D.logins || []).filter(mine), act: (D.activity || []).filter(mine), err: W.err || D.err || '' };
}
// Last time they did anything in the portal: a sign-in, an Activity Log row, or a video played (Dec 22).
function lastActiveOf(s) {
  const L = logsOf(s), d = svPortalClass() ? svLoad(s.sid) : null;
  const t = [...L.logins.map(x => x.at), ...L.act.map(x => x.at), ...Object.values((d && d.v) || {}).map(x => x.last)].filter(Boolean);
  return { ready: L.ready, at: t.length ? Math.max(...t) : null };
}
// For saving a record: wait (up to ~30 s) for this student's whole-course logs to come in.
async function logsReady(s) { const W = s ? logsWhoLoad(s, false) : logsLoad(false); for (let i = 0; i < 150 && W && W.loading; i++) await new Promise(res => setTimeout(res, 200)); return W; }
const logsWhen = ms => ms ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' }) : '–';
const logsMins = m => m == null || isNaN(m) ? '<span class="muted" title="No sign-out recorded (most people just close the tab)">–</span>' : m >= 60 ? Math.floor(m / 60) + ' h ' + Math.round(m % 60) + ' min' : Math.round(m) + ' min';
// A search in Logs (Dec 22): every matching row from the whole course, read a moment after typing stops (S.logsFind).
let logsFindT = 0;
function logsFindSoon() {
  clearTimeout(logsFindT);
  const q = ((S.logs && S.logs.q) || '').trim().toLowerCase(), key = S.cohortKey;
  if (q.length < 2) return;
  logsFindT = setTimeout(() => {
    const F = S.logsFind = { key, q, loading: true };
    Sheets.studentLogs(key, q).then(o => { Object.assign(F, { assign: o.assign || [], logins: o.logins || [], activity: o.activity || [], loading: false }); if (S.logsFind === F) render(); })
      .catch(err => { F.loading = false; F.err = err.message || String(err); if (S.logsFind === F) render(); });
  }, 600);
}
// The rows that match the search (name or email) and the dates (from / to, whole days).
function logsFilter(list) {
  const L = S.logs, q = (L.q || '').trim().toLowerCase();
  const from = isIsoDate(L.from) ? parseIso(L.from).getTime() : null, to = isIsoDate(L.to) ? parseIso(L.to).getTime() + 864e5 : null;
  return list.filter(x => (!q || (x.name + ' ' + x.email).toLowerCase().includes(q)) && (from == null || (x.at || 0) >= from) && (to == null || (x.at || 0) < to));
}
// The Activity Log's types (Student Hub portal: siteAct), in the Type filter's order.
const LOGS_TYPES = [['Lecture', 'Lectures'], ['PowerPoint', 'PowerPoints'], ['Study guide', 'Study guides'], ['Extra', 'Extras'], ['Study Resources', 'Study Resources'],
  ['NREMT Practice', 'NREMT Practice'], ['Discussion', 'Discussion'], ['Quiz', 'Quizzes & exams'], ['Page', 'Page visits']];
const logsTypeOk = (x, t) => !t || x.type === t || (t === 'Quiz' && x.type === 'Exam');
const logsTypeSel = (cur, which) => `<select class="lg-type" data-lgt="${which}" aria-label="Type"><option value="">All types</option>${LOGS_TYPES.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const logsLoginRows = (list, who = true) => `<table class="lg-t"><colgroup><col style="width:170px">${who ? '<col>' : ''}<col style="width:110px"><col${who ? ' style="width:22%"' : ''}><col style="width:110px"></colgroup>
  <thead><tr><th>When</th>${who ? '<th>Student</th>' : ''}<th>Type</th><th>Device</th><th>Stayed</th></tr></thead><tbody>${list.map(x => `<tr><td class="lg-when">${esc(logsWhen(x.at))}</td>${who ? `<td>${esc(x.name)}</td>` : ''}
  <td>${x.reopen ? '<span class="muted">Reopened</span>' : x.gs ? '<span class="tag-soft">Getting Started</span>' : 'Signed in'}</td><td>${esc(x.device || '–')}</td><td>${logsMins(x.mins)}</td></tr>`).join('')}</tbody></table>`;
const logsActRows = (list, who) => `<table class="lg-t"><colgroup><col style="width:150px">${who ? '<col style="width:20%">' : ''}<col style="width:130px"><col><col style="width:20%"></colgroup>
  <thead><tr><th>When</th>${who ? '<th>Student</th>' : ''}<th>Type</th><th>What</th><th>Device</th></tr></thead><tbody>${list.map(x => `<tr><td class="lg-when">${esc(logsWhen(x.at))}</td>${who ? `<td>${esc(x.name)}</td>` : ''}
  <td>${esc((LOGS_TYPES.find(([v]) => v === x.type) || [0, x.type])[1].replace(/s$/, '').replace('Quizzes & exam', x.type))}</td><td>${esc(x.detail)}</td><td class="muted">${esc(x.device || '')}</td></tr>`).join('')}</tbody></table>`;
const logsMore = n => n > 500 ? `<p class="muted small">Showing the newest 500 of ${n}. Search a name, pick a type or dates to narrow it.</p>` : '';
// What the list is drawn from: everything for the search, or the class's newest rows.
const logsScope = (F, q) => F ? `<p class="muted small lg-scope">Showing everything for “${esc(q)}”, the whole course.</p>`
  : q.length >= 2 ? '<p class="muted small lg-scope">Searching the whole course…</p>' : '<p class="muted small lg-scope">Showing the newest rows for the class (up to 5,000 activity, 3,000 assignments and logins). Search a student to see all of theirs.</p>';
function logsModal() {
  const L = S.logs, q = (L.q || '').trim().toLowerCase(), Fd = S.logsFind;
  const F = Fd && Fd.key === S.cohortKey && Fd.q === q && Fd.assign ? Fd : null; // (the search's whole-course rows, once they're in)
  const D = F || (S.logsData || {})[S.cohortKey] || {};
  const tab = (id, label, n) => `<button class="${L.tab === id ? 'on' : ''}" data-act="logsTab" data-tab="${id}">${label}${n != null ? ` <span class="muted small">${n}</span>` : ''}</button>`;
  S.drafts.logsFrom = L.from || ''; S.drafts.logsTo = L.to || ''; // (Dec 29: the app's own date picker, not the browser's)
  const filters = `<div class="lg-filters">
      <input id="logsQ" data-draft="logsQ" type="search" placeholder="Search a student" value="${esc(L.q || '')}" autocomplete="off">
      ${L.tab === 'activity' ? logsTypeSel(L.type || '', 'logsType') : ''}
      <span class="lg-dp">From ${datePicker('logsFrom', { optional: true, empty: 'Any date', title: 'From' })}</span>
      <span class="lg-dp">To ${datePicker('logsTo', { optional: true, empty: 'Any date', title: 'To' })}</span>
      ${L.q || L.from || L.to || L.type ? '<button class="link" data-act="logsClear">Clear</button>' : ''}</div>`;
  let body;
  if (!D.assign) body = D.err ? `<p class="muted">Couldn’t read the logs: ${esc(D.err)} <button class="link" data-act="logsReload">Try again</button></p>` : '<p class="muted">Reading the logs…</p>';
  else if (L.tab === 'assign') {
    const rows = logsFilter(D.assign);
    body = rows.length ? `<table class="lg-t"><colgroup><col style="width:150px"><col style="width:22%"><col><col style="width:22%"><col style="width:88px"></colgroup><thead><tr><th>When</th><th>Student</th><th>Assignment</th><th>Status</th><th></th></tr></thead><tbody>${rows.slice(0, 500).map(x => `<tr>
        <td class="lg-when">${esc(logsWhen(x.at))}</td><td>${esc(x.name)}</td><td>${esc(x.what)}${x.note ? `<span class="muted small lg-note">${esc(x.note)}</span>` : ''}</td><td>${esc(x.status)}</td>
        <td>${/^https?:/.test(x.link) ? `<a class="link" href="${esc(x.link)}" target="_blank" rel="noopener">Open file</a>` : ''}</td></tr>`).join('')}</tbody></table>${logsMore(rows.length)}` : '<p class="muted">Nothing matches.</p>';
  } else if (L.tab === 'activity') {
    const rows = logsFilter(D.activity || []).filter(x => logsTypeOk(x, L.type));
    body = rows.length ? logsActRows(rows.slice(0, 500), true) + logsMore(rows.length) : `<p class="muted">${(D.activity || []).length ? 'Nothing matches.' : 'No activity yet. It’s recorded from now on: lectures, PowerPoints, study guides, extras, Study Resources and more.'}</p>`;
  } else {
    const rows = logsFilter(D.logins);
    body = rows.length ? logsLoginRows(rows.slice(0, 500)) + logsMore(rows.length) : '<p class="muted">Nothing matches.</p>';
  }
  return `<div class="overlay gb-top" data-act="logsClose"><div class="modal lg-modal" data-stop>
    <div class="modal-head"><h2>Logs <span class="muted small">${esc(cname(S.cohortKey))}</span></h2><span class="rv-head-acts"><button class="eye" data-act="logsReload" title="Read the logs again" aria-label="Read the logs again">↻</button><button class="x big" data-act="logsClose" aria-label="Close">×</button></span></div>
    <div class="modal-body pad-top lg-body"><div class="seg lg-tabs">${tab('assign', 'Assignments', D.assign ? D.assign.length : null)}${tab('activity', 'Activity', D.activity ? D.activity.length : null)}${tab('login', 'Logins', D.logins ? D.logins.length : null)}</div>
      ${filters}<div class="lg-list" data-keep-scroll="logs">${D.loading && D.assign ? '<p class="muted small">Checking for new rows…</p>' : ''}${body}${D.assign ? logsScope(F, q) : ''}</div></div></div></div>`;
}
function logsAct(a, d) {
  switch (a) {
    case 'logsOpen': S.logs = { tab: d.tab && d.tab !== 'review' ? d.tab : 'assign', q: d.q || '', from: '', to: '', type: '' }; logsLoad(false); logsFindSoon(); render(); return true;
    case 'logsClose': S.logs = null; render(); return true;
    case 'logsTab': S.logs.tab = d.tab; render(); return true;
    case 'logsReload': logsLoad(true); S.logsWho = {}; S.logsFind = null; logsFindSoon(); render(); return true;
    case 'logsClear': Object.assign(S.logs, { q: '', from: '', to: '', type: '' }); S.logsFind = null; render(); return true;
    case 'logsSec': S.lgSecOnce = null; pref('lgSec', d.k); render(); return true;
  }
  return false;
}
// Student page → Logs tab: three sections (one at a time, remembered): Uploads & attestations · Activity · Sign-ins.
// Per chapter: when the student first played its lecture / opened its PowerPoint / its study guide ({ '7': { Lecture: ms,
// PowerPoint: ms, 'Study guide': ms, name } }). Logs → Activity and Coursework's Resources overview both use it.
function logsFirstByCh(act) {
  const first = {};
  act.slice().reverse().forEach(x => { const m = String(x.detail).match(/^Ch (\d+)(?: · ([^·]+))?/); if (!m || !['Lecture', 'PowerPoint', 'Study guide'].includes(x.type)) return;
    const c = first[m[1]] || (first[m[1]] = { name: (m[2] || '').trim() }); if (!c[x.type]) c[x.type] = x.at; if (!c.name && m[2]) c.name = m[2].trim(); });
  return first;
}
// Coursework tab (Dec 21): a quick reference beside Assignments: each chapter's Lecture / PPT / Study Guide, ✓ = opened
// (hover: the date). It fills the room left in the right column and scrolls inside itself (.sp-res); the Logs tab has the rest.
function resOverviewCard(s) {
  const L = logsOf(s), head = '<h3>Resources overview</h3>';
  if (!L.ready) return `<section class="sp-card sp-res">${head}<p class="muted small">${L.err ? 'Couldn’t read the logs: ' + esc(L.err) : 'Reading the logs…'}</p></section>`;
  const first = logsFirstByCh(L.act);
  const chs = Array.from({ length: 39 }, (_, i) => String(i + 1)), cols = [['Lecture', 'Lecture'], ['PowerPoint', 'PPT'], ['Study guide', 'Study Guide']];
  const mark = ms => ms ? `<span class="lg-yes" title="${esc(logsWhen(ms))}">✓</span>` : '';
  return `<section class="sp-card sp-res">${head}
    <div class="sp-res-scroll"><table class="sp-res-t"><thead><tr><th>Ch</th>${cols.map(([, L]) => `<th>${L}</th>`).join('')}</tr></thead><tbody>${chs.map(c => { const x = first[c] || {};
      return `<tr><td title="${esc(TB_TITLES[Number(c)] || x.name || '')}">${c}</td>${cols.map(([k]) => `<td>${mark(x[k])}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></section>`;
}
function logsStudent(s) {
  const L = logsOf(s);
  if (!L.ready) return `<section class="sp-card sp-wide"><p class="muted">${L.err ? 'Couldn’t read the logs: ' + esc(L.err) : 'Reading their logs…'}</p></section>`;
  const a = L.assign, act = L.act, l = L.logins;
  if (S.lgSecOnce && S.lgSecOnce.sid !== s.sid) S.lgSecOnce = null;
  const sec = S.lgSecOnce ? S.lgSecOnce.k : ['up', 'act', 'lc', 'sv', 'in'].includes(pref('lgSec')) ? pref('lgSec') : 'up';
  const svOn = svPortalClass(), svD = svOn ? svLoad(s.sid) : null, svV = (svD && svD.v) || {}, svDone = SKILL_VIDEOS.filter(([id]) => svV[id] && svV[id].done).length;
  const lcDone = LECTURE_VIDEOS.filter(([id]) => svV[id] && svV[id].done).length;
  const btn = (k, label, cnt) => `<button class="${sec === k ? 'on' : ''}" data-act="logsSec" data-k="${k}">${label} <span class="muted small">${cnt}</span></button>`;
  let body;
  if (sec === 'up') body = a.length ? `<table class="lg-t"><colgroup><col style="width:150px"><col><col style="width:28%"><col style="width:88px"></colgroup><tbody>${a.map(x => `<tr><td class="lg-when">${esc(logsWhen(x.at))}</td>
      <td>${esc(x.what)}${x.note ? `<span class="muted small lg-note">${esc(x.note)}</span>` : ''}</td><td>${esc(x.status)}</td>
      <td>${/^https?:/.test(x.link) ? `<a class="link" href="${esc(x.link)}" target="_blank" rel="noopener">Open file</a>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">None yet.</p>';
  else if (sec === 'in') body = l.length ? logsLoginRows(l, false) : '<p class="muted small">None yet.</p>';
  else if (sec === 'sv' || sec === 'lc') {
    // Lectures / Skills videos (the same record as Coursework's skills card), in course order.
    body = !svOn ? `<p class="muted small">${sec === 'lc' ? 'Lecture' : 'Skills video'} tracking started with Spring 2027.</p>` : svD === undefined ? '<p class="muted small">Loading…</p>'
      : svTable(sec === 'lc' ? LECTURE_VIDEOS : SKILL_VIDEOS, svV);
  }
  else {
    // Per chapter: lecture played / PowerPoint / study guide (the first time), then their timeline (Type filter).
    const first = logsFirstByCh(act);
    const chs = Array.from({ length: 39 }, (_, i) => String(i + 1)), mark = ms => ms ? `<span class="lg-yes" title="${esc(logsWhen(ms))}">✓ ${esc(new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</span>` : '<span class="muted">–</span>';
    const t = S.logsSpType || '', list = act.filter(x => logsTypeOk(x, t));
    body = `<details class="lg-sum" open><summary>Resources by chapter</summary><table class="lg-t lg-ch"><colgroup><col><col style="width:110px"><col style="width:110px"><col style="width:110px"></colgroup>
        <thead><tr><th>Chapter</th><th>Lecture</th><th>PowerPoint</th><th>Study guide</th></tr></thead><tbody>${chs.map(c => { const x = first[c] || {};
          return `<tr><td>Ch ${c}${x.name ? ` <span class="muted small">${esc(x.name)}</span>` : ''}</td><td>${mark(x.Lecture)}</td><td>${mark(x.PowerPoint)}</td><td>${mark(x['Study guide'])}</td></tr>`; }).join('')}</tbody></table></details>
      <div class="lg-filters lg-sp-f">${logsTypeSel(t, 'logsSpType')}</div>
      ${list.length ? logsActRows(list, false) : `<p class="muted small">${act.length ? 'Nothing of that type.' : 'No activity yet (it’s recorded from Dec 20, 2026 on).'}</p>`}`;
  }
  const on = actOf(s);
  return `<section class="sp-card sp-wide lgs">${on ? `<p class="lg-live"><span class="live-dot on" aria-hidden="true"></span>Active since ${esc(actTime(on.since))}</p>` : ''}<div class="seg lg-tabs lg-sec">${btn('up', 'Uploads &amp; attestations', a.length)}${btn('act', 'Activity', act.length)}${btn('lc', 'Lectures', svOn ? lcDone + '/' + LECTURE_VIDEOS.length : '–')}${btn('sv', 'Skills videos', svOn ? svDone + '/' + SKILL_VIDEOS.length : '–')}${btn('in', 'Sign-ins', l.length)}</div>${body}
    <p class="muted small lg-foot">Every class’s logs, with search and dates: the Logs button on the roster.</p></section>`;
}
function discWatchReplies(id) {
  S.discA.reps = S.discA.reps || {};
  if (S.discA.unsub) S.discA.unsub();
  S.discA.unsub = Store.watch(P('discThreads/' + id + '/replies'), list => { S.discA.reps[id] = list.sort((a, b) => (a.at || 0) - (b.at || 0)); render(); });
}
function discPhotoA(id) {
  const box = S.discA.photos || (S.discA.photos = {});
  if (box[id] === undefined) { box[id] = null; Store.get(P('discPhotos/' + id)).then(d => { box[id] = (d && d.data) || ''; render(); }); }
  return box[id] ? `<img class="dsa-img" src="${box[id]}" alt="">` : box[id] === '' ? '<span class="muted small">(photo missing)</span>' : '<span class="muted small">Loading photo…</span>';
}
function discModalA() {
  const d = S.discA, threads = (S.discThreads || []).slice(), flags = S.discFlags || [];
  const openIds = new Set(discOpenFlags().map(f => f.thread));
  const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  threads.sort((a, b) => (openIds.has(b.id) - openIds.has(a.id)) || (b.lastAt || 0) - (a.lastAt || 0));
  const list = threads.filter(t => d.filter !== 'open' || openIds.has(t.id));
  const who = x => `<b>${esc(x.name || x.email || 'Student')}</b>${x.instructor ? ' <span class="dsa-ins">Instructor</span>' : x.anon ? ' <span class="muted small">(posted anonymously)</span>' : ''}`;
  // The first post in the list opens on its own (and again when the filter hides the open one): never an empty side.
  if (!list.some(x => x.id === d.open) && list[0]) { d.open = list[0].id; discWatchReplies(d.open); }
  const t = threads.find(x => x.id === d.open);
  const left = `<div class="dsa-list">${list.length ? list.map(x => `<button class="dsa-item ${x.id === d.open ? 'on' : ''} ${x.hidden || x.deleted ? 'off' : ''}" data-act="discPick" data-id="${x.id}">
      <span class="dsa-it">${openIds.has(x.id) ? '<span class="dsa-flag">⚑</span>' : ''}${esc(x.title || '')}</span>
      <span class="muted small">${esc(x.name || '')}${x.anon ? ' (anonymous)' : ''} · ${esc(DISC_TOPIC(x.topic))}${x.chapter ? ' · Ch ' + x.chapter : ''} · ${x.replies || 0} repl${x.replies === 1 ? 'y' : 'ies'} · ${ago(x.lastAt || x.at)}${x.deleted ? ' · deleted' : x.hidden ? ' · hidden' : ''}</span></button>`).join('')
    : `<p class="muted small">${d.filter === 'open' ? 'Nothing needs you right now.' : 'No posts yet.'}</p>`}</div>`;
  let right = '';
  if (t) {
    const tf = flags.filter(f => f.thread === t.id).sort((a, b) => (b.at || 0) - (a.at || 0)), reps = (d.reps || {})[t.id];
    const state = x => x.deleted ? '<span class="dsa-state">Deleted</span>' : x.hidden ? '<span class="dsa-state">Hidden from students</span>' : '';
    const acts = (x, rid) => `<span class="dsa-acts"><button class="link small" data-act="discHide" data-id="${t.id}" data-r="${rid || ''}">${x.hidden ? 'Show to students' : 'Hide'}</button>${x.deleted ? '' : `<button class="link small" data-act="discDel" data-id="${t.id}" data-r="${rid || ''}">Delete</button>`}</span>`;
    right = `${tf.length ? `<div class="dsa-flags">${tf.map(f => `<div class="dsa-f ${f.handled ? 'done' : ''}"><span>${f.kind === 'report' ? '⚑ Reported' : 'Tagged an instructor'} by <b>${esc(f.name || f.email || '')}</b>${f.reply ? ' (a reply)' : ''} · ${ago(f.at)}${f.handled ? ` · handled by ${esc(f.handledBy || '')}` : ''}</span></div>`).join('')}
        ${tf.some(f => !f.handled) ? `<button class="btn small primary" data-act="discHandled" data-id="${t.id}">Handled</button>` : ''}</div>` : ''}
      <article class="dsa-post"><h3>${esc(t.title || '')}</h3><div class="muted small">${who(t)} · ${esc(DISC_TOPIC(t.topic))}${t.chapter ? ' · Chapter ' + t.chapter : ''} · ${ago(t.at)} ${state(t)}</div>
        <div class="dsa-text">${esc(t.body || '').replace(/\n/g, '<br>')}</div>${t.photo ? discPhotoA(t.photo) : ''}${acts(t)}</article>
      <h4 class="dsa-h">Replies</h4>
      ${reps === undefined ? '<p class="muted small">Loading…</p>' : !reps.length ? '<p class="muted small">No replies yet.</p>' : reps.map(r => `<div class="dsa-rep ${r.instructor ? 'ins' : ''} ${r.hidden || r.deleted ? 'off' : ''}">
        <div class="muted small">${who(r)} · ${ago(r.at)} ${state(r)}</div><div class="dsa-text">${esc(r.body || '').replace(/\n/g, '<br>')}</div>${r.photo ? discPhotoA(r.photo) : ''}${acts(r, r.id)}</div>`).join('')}
      <div class="dsa-reply"><textarea id="dsa-r" data-draft="dsa-r" rows="3" placeholder="Reply as Instructor (students see your name with an Instructor label)">${esc(S.drafts['dsa-r'] ?? '')}</textarea>
        <button class="btn small primary" data-act="discReplyA" data-id="${t.id}">Reply as Instructor</button></div>`;
  }
  return `<div class="overlay gb-top" data-act="discCloseA"><div class="modal dsa" data-stop>
    <div class="modal-head"><h2>Discussion <span class="muted small">${esc(cname(S.cohortKey))}</span></h2>
      <span class="seg dsa-seg"><button class="${d.filter === 'open' ? 'on' : ''}" data-act="discFilter" data-v="open">Needs attention (${openIds.size})</button><button class="${d.filter !== 'open' ? 'on' : ''}" data-act="discFilter" data-v="all">All posts (${threads.length})</button></span>
      <button class="x big" data-act="discCloseA" aria-label="Close">×</button></div>
    <div class="modal-body pad-top"><div class="dsa-wrap">${left}<div class="dsa-main" data-keep-scroll="dsa">${right}</div></div></div></div></div>`;
}
async function discAct(a, d) {
  switch (a) {
    case 'discOpenA': S.discA = { filter: discOpenFlags().length ? 'open' : 'all', open: null }; render(); return true;
    case 'discCloseA': if (S.discA && S.discA.unsub) S.discA.unsub(); S.discA = null; render(); return true;
    case 'discFilter': S.discA.filter = d.v; render(); return true;
    case 'discPick': S.discA.open = d.id; discWatchReplies(d.id); render(); return true;
    case 'discHide': {
      const path = d.r ? 'discThreads/' + d.id + '/replies/' + d.r : 'discThreads/' + d.id;
      const cur = d.r ? ((S.discA.reps || {})[d.id] || []).find(x => x.id === d.r) : (S.discThreads || []).find(x => x.id === d.id);
      await Store.set(P(path), { hidden: !(cur && cur.hidden) }); return true;
    }
    case 'discDel': {
      if (!confirm(d.r ? 'Delete this reply? Students will see “This reply was removed.”' : 'Delete this post? Students won’t see it or its replies anymore.')) return true;
      await Store.set(P(d.r ? 'discThreads/' + d.id + '/replies/' + d.r : 'discThreads/' + d.id), { deleted: true, deletedAt: Date.now(), deletedBy: meName() }); return true;
    }
    case 'discHandled': {
      const now = Date.now();
      for (const f of discOpenFlags().filter(f => f.thread === d.id)) await Store.set(P('discFlags/' + f.id), { handled: true, handledBy: meName(), handledAt: now });
      await Store.set(P('discThreads/' + d.id), { open: false });
      toast('Marked handled.'); return true;
    }
    case 'discReplyA': {
      const body = String(S.drafts['dsa-r'] || '').trim();
      if (!body) { toast('Write a reply first.'); return true; }
      const t = (S.discThreads || []).find(x => x.id === d.id) || {}, now = Date.now();
      await Store.add(P('discThreads/' + d.id + '/replies'), { body, sid: 'staff', name: meName(), email: (S.user && S.user.email) || '', anon: false, photo: null, at: now, instructor: true, hidden: false, deleted: false });
      await Store.set(P('discThreads/' + d.id), { replies: (t.replies || 0) + 1, lastAt: now, instrAt: now }); // (instrAt: clears a student's "Instructor tagged")
      delete S.drafts['dsa-r']; toast('Replied.'); render(); return true;
    }
  }
  return false;
}

// A quiz / exam column header: click for that one's question breakdown (the whole class).
const gbTh = (k, label) => `<th><button class="gb-th" data-act="gbBrk" data-k="${k}" title="${esc(qzLabel(k))}: question breakdown (which questions the class missed)">${label}</button></th>`;
function gbModal() {
  const list = students().filter(s => !s.out), chs = Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0'));
  const sync = (S.cohortDoc || {}).gradesSync, when = ms => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const num = v => v == null ? '–' : gradeNum(v);
  const rows = list.map(s => {
    const gr = gradeOf(s), g = (S.grades || {})[s.sid] || {}, course = gr.counted != null ? gr.total : null;
    const done = course != null, pass = done && course >= PASS_MARK && gr.counted >= PASS_MARK;
    return `<tr id="gb-row-${s.sid}" class="${S.gb.focus === s.sid ? 'gb-focus' : ''}"><th class="gb-name"><button class="link" data-act="gbRep" data-sid="${s.sid}" title="Grade report (print or save as PDF)">${esc(s.name)}</button></th>
      <td class="gb-sum ${done ? (pass ? 'pass' : 'fail') : ''}"><b>${num(course)}</b></td><td class="gb-sum"><button class="gb-fin" data-act="cellEd" data-sid="${s.sid}" data-k="final" title="Type the final exam (and retake)">${num(gr.counted)}</button></td>
      <td class="gb-sum gb-last" title="Quizzes ${num(g.quizAvg)} · Exams ${num(g.examAvg)}">${num(gr.coursework)}${g.missed ? `<em class="gb-miss" title="${g.missed} closed without being taken (0)">${g.missed} missed</em>` : ''}</td>
      ${[1, 2, 3, 4, 5].map(m => gbCell(s, 'exam-' + m)).join('')}
      ${gbCell(s, 'syl')}${gbCell(s, 'pharm')}${gbCell(s, 'ride')}${chs.map(k => gbCell(s, k)).join('')}</tr>`;
  }).join('');
  return `<div class="overlay" data-act="gbClose"><div class="modal gb-modal" data-stop>
    <div class="modal-head"><h2>Gradebook <span class="muted small">${esc(cname(S.cohortKey))}</span></h2>
      <span class="gb-head-r"><button class="btn small" data-act="gbEvals" title="What students said about each module (anonymous)">Module evaluations <span class="muted">(${(S.moduleEvals || []).length})</span></button>
      <span class="muted small">${sync ? `Sheet updated ${esc(when(sync.at))}${sync.by && sync.by !== 'nightly' ? ' by ' + esc(sync.by) : ' (nightly)'}` : 'Sheet not updated yet'}</span>
      <button class="btn small" data-act="gbSync" ${S.gb.syncing ? 'disabled' : ''}>${S.gb.syncing ? 'Updating…' : 'Sync now'}</button></span>
      <button class="x big" data-act="gbClose" aria-label="Close">×</button></div>
    <div class="modal-body">
      <div class="gb-wrap" data-keep-scroll="gb"><table class="gb"><thead><tr><th class="gb-name">Student</th><th>Course</th><th>Final</th><th class="gb-last">Pre-final</th>
        ${[1, 2, 3, 4, 5].map(m => gbTh('exam-' + m, `M${m}<br>Exam`)).join('')}${gbTh('syl', 'Syl-<br>labus')}${gbTh('pharm', 'Pharm')}${gbTh('ride', 'Clin.<br>Ready')}${chs.map(k => gbTh(k, `Ch<br>${Number(k)}`)).join('')}</tr></thead>
        <tbody>${rows || '<tr><td colspan="50" class="muted">No students yet.</td></tr>'}</tbody></table></div>
    </div></div></div>`;
}
/* ---------- Grade report (Dec 2026: a name in the Gradebook) ----------
   One student's grades on one page, for their records or an employer who's paying for the class: the academy's logo,
   the course and its dates, where they stand, the module exams, Pharmacology / Clinical Readiness and Chapters 1–38.
   Print / Save as PDF prints just the report (#print-root). Leaves out devices, flags and the notes on changed grades. */
function gbRepHtml(s) {
  const i = cohortInfo(), gr = gradeOf(s), g = (S.grades || {})[s.sid] || {}, num = v => v == null ? '–' : gradeNum(v) + '%';
  const done = gr.counted != null, course = done ? gr.total : null;
  const sc = k => { const e = gbEff(s.sid, k), missed = e.v == null && !e.open && e.retake !== 'unlocked' && gbClosed(k, s.sid);
    return { v: e.v == null ? (missed ? '0% <span class="grr-mut">(not taken)</span>' : e.open ? '<span class="grr-mut">in progress</span>' : '<span class="grr-mut">–</span>') : num(e.v) + (e.ovr ? '*' : ''),
      tries: e.tries || '', adj: !!e.ovr }; };
  const keys = ['exam-1', 'exam-2', 'exam-3', 'exam-4', 'exam-5', 'pharm', 'ride', ...Array.from({ length: 38 }, (_, n) => String(n + 1).padStart(2, '0'))];
  const all = Object.fromEntries(keys.map(k => [k, sc(k)])), adj = keys.some(k => all[k].adj);
  const row = (label, k) => `<tr><td>${label}</td><td class="grr-n">${all[k].v}</td><td class="grr-n grr-mut">${all[k].tries}</td></tr>`;
  const th = '<tr><th></th><th class="grr-n">Score</th><th class="grr-n">Attempts</th></tr>';
  const chs = keys.slice(7), half = Math.ceil(chs.length / 2);
  const chTable = list => `<table class="grr-t">${th}${list.map(k => row('Chapter ' + Number(k), k)).join('')}</table>`;
  const box = (label, v, sub) => `<div class="grr-box"><span>${label}</span><b>${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const info = [['Student', esc(shortName(s.name))], ['Course', 'Emergency Medical Technician (EMT) · ' + esc(cname())],
    i.courseNos ? ['VAOEMS course', esc(courseNoText(i.courseNos))] : null, isIsoDate(i.firstDay) ? ['Orientation', esc(longDate(i.firstDay))] : null,
    isIsoDate(i.academyStart) ? ['Academy Week', esc(longDate(i.academyStart))] : null, ['Status', done ? 'Course complete' : 'Enrolled · in progress']].filter(Boolean);
  return `<div class="grr">
    <header class="grr-head"><img src="logo-full.png" alt="Elevate EMS Academy"><div><h1>Student Grade Report</h1><p>Elevate EMS Academy</p></div></header>
    <table class="grr-info">${info.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</table>
    <div class="grr-sum">${box('Course grade', num(course), done ? '' : 'after the final exam')}${box('Final exam', num(gr.counted), gr.retake != null ? 'retake (first ' + num(gr.final) + ')' : '')}
      ${box('Pre-final grade', num(gr.coursework), 'quizzes and module exams')}${box('Quiz average', num(g.quizAvg))}${box('Module exam average', num(g.examAvg))}</div>
    <p class="grr-note">Course grade: chapter quizzes 20%, module exams 50%, final exam 30%. Passing requires ${PASS_MARK}% or higher on both the course grade and the final exam.</p>
    <div class="grr-cols"><div><h2>Module exams</h2><table class="grr-t">${th}${[1, 2, 3, 4, 5].map(m => row('Module ' + m + ' Exam', 'exam-' + m)).join('')}</table></div>
      <div><h2>Other quizzes</h2><table class="grr-t">${th}${row('Pharmacology', 'pharm')}${row('Clinical Readiness', 'ride')}</table></div></div>
    <h2>Chapter quizzes</h2>
    <div class="grr-cols">${chTable(chs.slice(0, half))}${chTable(chs.slice(half))}</div>
    <footer class="grr-foot">${adj ? '* Adjusted by an instructor. ' : ''}Generated ${today} · Elevate EMS Academy</footer>
  </div>`;
}
function gbRepModal() {
  const s = studentBySid(S.gb.rep); if (!s) return '';
  return `<div class="overlay" data-act="gbRepClose"><div class="modal grr-modal" data-stop>
    <div class="modal-head"><h2>Grade report <span class="muted small">${esc(s.name)}</span></h2>
      <span class="grr-acts"><button class="btn small" data-act="gbStudent" data-sid="${s.sid}">Open student</button><button class="btn small primary" data-act="gbRepPrint">Print / Save as PDF</button></span>
      <button class="x big" data-act="gbRepClose" aria-label="Close">×</button></div>
    <div class="modal-body">${gbRepHtml(s)}</div></div></div>`;
}
async function gbRepPrint() {
  const s = studentBySid(S.gb && S.gb.rep); if (!s) return;
  const root = document.getElementById('print-root');
  root.innerHTML = `<div class="grr-page">${gbRepHtml(s)}</div>`;
  const img = root.querySelector('img');
  if (img && !img.complete) await new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 3000); }); // (the logo, loaded before printing)
  const was = document.title; document.title = shortName(s.name) + ' - Grade Report'; // (the PDF's file name)
  window.print();
  document.title = was;
}
// One student's one quiz / exam (click their grade): a JBL-style review. Left: their attempts as tabs (opens on the
// best), the attempt's times and points, and every question in the order they saw it (their answer, the right one ✓,
// Correct / Incorrect, the page reference, Edit question). Right (stays in view): the question grid, then the notes box:
// the grade that counts, change it by hand, Changes; module exams also Devices, Flags, Retake and Release device.
function gbDetailModal() {
  const c = S.gb.cell, s = studentBySid(c.sid); if (!s) return '';
  tbLoad();
  const e = gbEff(c.sid, c.k), dk = f => 'gbo-' + f;
  const when = ms => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const att = c.attempts, done = (att || []).filter(a => a.submittedAt);
  // The attempt shown: the one picked, else their best (latest of a tie), else the newest.
  let a = (att || []).find(x => x.id === c.pick);
  if (!a && done.length) a = done.reduce((b, x) => (x.pct > b.pct || (x.pct === b.pct && x.startedAt > b.startedAt) ? x : b), done[0]);
  if (!a && att && att.length) a = att[att.length - 1];
  const tabs = (att || []).map((x, i) => `<button class="${a && x.id === a.id ? 'on' : ''}" data-act="gbPick" data-id="${x.id}" title="${esc(when(x.startedAt))}">${i + 1}<span>${x.submittedAt ? gradeNum(x.pct) + '%' : x.kind === 'exam' && x.endsAt > Date.now() ? 'in progress' : 'not turned in'}</span></button>`).join('');
  const notes = `<div class="gbr-box">
      <p class="gbd-now">Grade that counts: <b>${e.v == null ? (e.open ? 'in progress' : e.retake !== 'unlocked' && gbClosed(c.k, c.sid) ? '0 (closed, never taken)' : 'not taken yet') : gradeNum(e.v) + '%'}</b>
        ${e.ovr ? `<span class="gbd-ovr">changed by hand${e.best != null ? ` (their best was ${gradeNum(e.best)}%)` : ''} · ${esc(e.ovr.by || '')} ${e.ovr.at ? esc(when(e.ovr.at)) : ''}${e.ovr.note ? ` · “${esc(e.ovr.note)}”` : ''}</span>` : ''}</p>
      ${a && a.kind === 'exam' ? `<h3 class="gbd-h">Devices <span class="muted small">(attempt ${att.indexOf(a) + 1})</span></h3>${gbDevices(a)}
        ${!a.submittedAt && a.endsAt > Date.now() && a.device ? `<button class="link" data-act="gbRelease" data-id="${a.id}" title="Use when the exam is stuck on a device (a dead laptop): the next device they open it on takes it over, same timer, saved answers">Release device</button>` : ''}` : ''}
      ${gbExam(c.k) ? gbExamExtras(c, s, e, att) : ''}${c.k === 'syl' ? gbSylBox(c.sid) : ''}
      <h3 class="gbd-h">Change it by hand</h3>
      <div class="gbd-form gbd-hand"><input id="${dk('v')}" data-draft="${dk('v')}" inputmode="decimal" placeholder="Grade (0–100)" value="${esc(S.drafts[dk('v')] ?? '')}">
        <input id="${dk('n')}" data-draft="${dk('n')}" placeholder="Why (required)" value="${esc(S.drafts[dk('n')] ?? '')}">
        <button class="btn small primary" data-act="gbOvrSave">Save</button>${e.ovr ? '<button class="link" data-act="gbOvrDel">Remove (go back to their best)</button>' : ''}</div>
      ${QZ_KEYS.includes(c.k) ? gbDeadlineBox(c.sid, c.k) : ''}
      ${c.log && c.log.length ? `<h3 class="gbd-h">Changes</h3><ul class="gbd-log">${c.log.map(l => `<li>${esc(when(l.at))} · ${esc(l.by || '')}: ${l.kind === 'reopened' ? 'reopened it (1 more attempt)' : l.kind === 'credit' ? `gave credit on a question ${l.before == null ? '–' : gradeNum(l.before)} → ${l.after == null ? '–' : gradeNum(l.after)}` : /^retake/.test(l.kind) ? (l.kind === 'retake unlocked' ? 'allowed one retake' : l.kind === 'retake another try' ? 'allowed another try' : 'took the retake back') : `${l.kind === 'regrade' ? 'regraded after an answer fix' : l.kind === 'override removed' ? 'removed the change' : 'changed by hand'} ${l.before == null ? '–' : gradeNum(l.before)} → ${l.after == null ? '–' : gradeNum(l.after)}`}${l.note ? ` · “${esc(l.note)}”` : ''}</li>`).join('')}</ul>` : ''}
    </div>`;
  const ok = a && a.submittedAt ? Object.fromEntries((a.results || []).map(r => [r.id, r])) : {};
  // The question grid: smaller squares; folds away (remembered) so the notes box is right at the top.
  const gridOff = pref('gbrGrid') === 'off', nRight = a && a.submittedAt ? (a.results || []).filter(r => r.ok).length : 0;
  const grid = a && a.submittedAt ? `<div class="gbr-gridbox"><button class="gbr-gridhead" data-act="gbGridFold" aria-expanded="${!gridOff}">Questions <span class="muted small">${nRight} of ${(a.qids || []).length} right</span><span class="gbr-fold">${gridOff ? 'Show' : 'Hide'}<svg viewBox="0 0 24 24" aria-hidden="true" style="${gridOff ? '' : 'transform:rotate(180deg)'}"><path d="M6 9l6 6 6-6"/></svg></span></button>
    ${gridOff ? '' : `<div class="gbr-grid">${(a.qids || []).map((id, i) => `<button class="${ok[id] && ok[id].ok ? 'ok' : 'no'} ${ok[id] && ok[id].credit ? 'cr' : ''}" data-act="gbJump" data-n="${i + 1}" title="Question ${i + 1}: ${ok[id] && ok[id].credit ? 'credit given' : ok[id] && ok[id].ok ? 'correct' : 'incorrect'}">${i + 1}</button>`).join('')}</div>`}</div>` : '';
  const mins = x => { x = Math.round(x || 0); return x >= 60 ? Math.floor(x / 60) + ' min ' + (x % 60) + ' s' : x + ' s'; };
  const head = a ? `<table class="gbr-info"><tr><th>Started</th><td>${esc(when(a.startedAt))}</td></tr>
      ${a.submittedAt ? `<tr><th>Completed</th><td>${esc(when(a.submittedAt))}${a.timeUp ? ' <span class="muted small">· time ran out</span>' : ''}${a.late ? ' <span class="muted small">· last autosave scored</span>' : ''}</td></tr>
      <tr><th>Duration</th><td>${mins(a.seconds)}</td></tr><tr><th>Points</th><td>${a.score} / ${a.total}</td></tr><tr><th>Grade</th><td><b>${gradeNum(a.pct)}%</b>${a.retake ? ' <span class="muted small">· retake</span>' : ''}${a.regradedAt ? ' <span class="muted small">· regraded</span>' : ''}</td></tr>`
      : `<tr><th>Status</th><td>${a.kind === 'exam' && a.endsAt > Date.now() ? 'In progress · ends ' + esc(new Date(a.endsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) : 'Not turned in'}</td></tr>`}</table>` : '';
  const body = att === undefined ? '<p class="muted">Loading…</p>' : !att.length ? '<p class="muted">No attempts yet.</p>'
    : !a.submittedAt ? '<p class="muted small">The questions show here once it’s turned in.</p>'
    : !tb().chIn ? '<p class="muted">Loading the questions…</p>'
    : (a.qids || []).map((id, i) => gbReviewQ(id, i + 1, (a.answers || {})[id], ok[id], (a.times || {})[id], (a.decoys || {})[id], a.id)).join('');
  return `<div class="overlay gb-top" data-act="gbCellClose"><div class="modal gbd gbr" data-stop>
    <div class="modal-head"><h2>${esc(qzLabel(c.k))} <span class="muted small">${nmH(s.name)}</span></h2><button class="x big" data-act="gbCellClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top" data-keep-scroll="gbr"><div class="gbr-wrap">
      <div class="gbr-main" data-keep-scroll="gbrmain">${att && att.length ? `<div class="gbr-tabs"><span class="muted small">Attempts</span>${tabs}</div>` : ''}${head}${body}</div>
      <aside class="gbr-side" data-keep-scroll="gbrside">${grid}${notes}</aside>
    </div></div></div></div>`;
}
// One question as the student answered it. v = their answer; r = { ok, trap }; decoy = the hidden trap choice (exams).
function gbReviewQ(id, n, v, r, secs, decoy, aid) {
  const q = tbQ(id), cid = id.split('-')[0];
  const cr = r && r.credit, when = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const status = cr ? '<span class="ok">Credit given</span>' : `<span class="${r && r.ok ? 'ok' : 'no'}">${r && r.ok ? 'Correct' : 'Incorrect'}</span>`;
  const credBtn = r && !r.ok && aid ? `<button class="btn tiny gbc-btn" data-act="gbCredit" data-q="${id}" data-aid="${aid}">Give credit</button>` : '';
  const credLine = cr ? `<p class="gbr-cred">Credit given by ${esc(cr.by || '')} · ${esc(when(cr.at))}${cr.note ? ` · “${esc(cr.note)}”` : ''}</p>` : '';
  if (!q) return `<div class="gbr-q" id="gbr-q-${n}"><div class="gbr-qn"><b>Question ${n}</b><span class="${r && r.ok ? 'ok' : 'no'}">${r && r.ok ? 'Correct' : 'Incorrect'}</span></div><div class="gbr-qb muted">This question was deleted from the Test Bank.</div></div>`;
  const right = new Set(q.correct || []), mine = Array.isArray(v) ? v : v == null ? [] : [v];
  const trap = !!(r && r.trap) || (decoy && mine.includes(decoy.i));
  let choices;
  if (q.type === 'drag' || q.type === 'dropdown') {
    const gap = (q.gaps || []), fill = j => j == null ? '—' : esc(tbPlain(q.choices[j] || ''));
    const stem = tbImgs(q.stem).replace(/\{\{(\d+)\}\}/g, (m, b) => { b = Number(b); const good = mine[b] === gap[b]; return `<span class="gbr-blank ${mine[b] == null ? '' : good ? 'ok' : 'no'}">${fill(mine[b])}</span>`; });
    return `<div class="gbr-q" id="gbr-q-${n}"><div class="gbr-qn"><b>Question ${n}</b>${status}${secs != null ? `<span class="muted small">${secs} s</span>` : ''}<button class="link small" data-act="gbEditQ" data-q="${id}">Edit question</button>${credBtn}</div>
      <div class="gbr-qb"><div class="gbr-stem">${stem}</div>${r && r.ok && !cr ? '' : `<p class="gbr-right">Right answer: ${gap.map((j, b) => (gap.length > 1 ? (b + 1) + ': ' : '') + fill(j)).join(' · ')}</p>`}${credLine}</div>
      ${q.ref ? `<div class="gbr-ref">${esc(q.ref)}</div>` : ''}</div>`;
  }
  choices = (q.choices || []).map((ch, j) => { const isR = right.has(j), pick = mine.includes(j);
    return `<li class="${isR ? 'is-right' : pick ? 'is-wrong' : ''}"><span class="gbr-dot ${pick ? 'on' : ''}"></span><span class="gbr-l">${String.fromCharCode(65 + j)}.</span><span>${tbImgs(ch)}</span>${isR ? '<span class="gbr-ck">✓</span>' : pick ? '<span class="gbr-x">✗</span>' : ''}</li>`; }).join('');
  return `<div class="gbr-q" id="gbr-q-${n}"><div class="gbr-qn"><b>Question ${n}</b>${cr ? status : `<span class="${r && r.ok ? 'ok' : 'no'}">${r && r.ok ? 'Correct' : !mine.length ? 'Not answered' : 'Incorrect'}</span>`}${secs != null ? `<span class="muted small">${secs} s</span>` : ''}<button class="link small" data-act="gbEditQ" data-q="${id}">Edit question</button>${credBtn}</div>
    <div class="gbr-qb"><div class="gbr-stem">${tbImgs(q.stem)}</div>${q.type === 'multi' ? '<p class="muted small">Select all that apply.</p>' : ''}<ul class="gbr-ch">${choices}</ul>
      ${trap ? '<p class="gbr-trap">⚑ Picked the hidden trap answer (invisible on screen)</p>' : ''}${credLine}</div>
    ${q.ref || right.size ? `<div class="gbr-ref">${q.ref ? esc(q.ref) + '<br>' : ''}The correct answer is: ${esc([...right].map(j => tbPlain(q.choices[j] || '')).join(' / '))}</div>` : ''}</div>`;
}
// Edit question: the Test Bank, that chapter, searched to that question.
function gbEditQ(id) {
  const q = tbQ(id), t = tb(), cid = id.split('-')[0];
  S.gb = null; S.prevView = S.view; S.view = 'testbank'; pref('view', 'testbank');
  t.ch = cid; pref('tbCh', cid); t.tab = 'all'; t.flt = 'all'; t.edit = t.ask = t.pick = null;
  t.q = q ? tbPlain(q.stem).slice(0, 50) : '';
  render(); window.scrollTo(0, 0);
}

/* ---------- Give credit on a missed question (v723) ----------
   From a student's review (a missed question's Give credit) or the class breakdown (Give everyone credit):
   one = this attempt only; class = every turned-in attempt in this class that missed it; bank = fix the Test Bank's right
   answer for every class now and later (accept this answer too, or replace it), which then offers the usual regrade
   (tbRegradeScan). Credit sets results[i] = { ok: true, credit: { by, at, note } }, re-adds score / pct, the student's best
   (qzScores quizzes[k] or exams[N]) and a gradeLog line. Retakes are graded normally; a later regrade keeps credits. */
function gbCreditModal() {
  const cr = S.gb.credit, q = tbQ(cr.qid), s = cr.sid ? studentBySid(cr.sid) : null;
  const mcLike = q && (q.type === 'mc' || q.type === 'tf'), right = new Set((q && q.correct) || []);
  const wrong = mcLike ? (q.choices || []).map((c, j) => j).filter(j => !right.has(j)) : [];
  const pick = S.drafts['gbc-choice'] != null && S.drafts['gbc-choice'] !== '' ? Number(S.drafts['gbc-choice']) : cr.choice != null ? cr.choice : wrong[0];
  const opt = (v, label, sub) => `<label class="gbc-opt ${cr.scope === v ? 'on' : ''}"><input type="radio" name="gbc" data-act="gbCrScope" data-v="${v}" ${cr.scope === v ? 'checked' : ''}><span><b>${label}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</span></label>`;
  const choiceSel = mcLike ? `<select id="gbc-choice" data-draft="gbc-choice" class="gbc-sel">${wrong.map(j => `<option value="${j}" ${j === pick ? 'selected' : ''}>${String.fromCharCode(65 + j)}. ${esc(tbPlain(q.choices[j]).slice(0, 70))}${cr.counts ? ` (${cr.counts[j] || 0} picked)` : ''}</option>`).join('')}</select>` : '';
  return `<div class="overlay gbc-top" data-act="gbCrClose"><div class="modal small-modal gbc" data-stop>
    <div class="modal-head"><h2>Give credit</h2><button class="x big" data-act="gbCrClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <p class="gbc-q">${q ? esc(tbPlain(q.stem).slice(0, 220)) : ''}</p>
      ${s ? opt('one', 'Just ' + esc(s.name), 'This question counts as right on this attempt.') : ''}
      ${opt('class', 'Everyone in ' + esc(cname(S.cohortKey)) + ' who missed it', 'Every turned-in attempt in this class with this question.')}
      ${opt('bank', 'Fix it in the Test Bank', 'Every class, now and later. You’ll see who changes before anything is regraded.')}
      ${cr.scope === 'bank' ? (mcLike ? `<div class="gbc-bank">
          <div class="gbc-row">Answer: ${s && cr.mine != null && !right.has(cr.mine) ? `<b>${String.fromCharCode(65 + cr.mine)}. ${esc(tbPlain(q.choices[cr.mine]).slice(0, 70))}</b>` : choiceSel}</div>
          <label class="gbc-opt ${cr.how !== 'replace' ? 'on' : ''}"><input type="radio" name="gbch" data-act="gbCrHow" data-v="also" ${cr.how !== 'replace' ? 'checked' : ''}><span><b>Accept it as right too</b><span class="muted small">Both answers count. Nobody loses points.</span></span></label>
          <label class="gbc-opt ${cr.how === 'replace' ? 'on' : ''}"><input type="radio" name="gbch" data-act="gbCrHow" data-v="replace" ${cr.how === 'replace' ? 'checked' : ''}><span><b>Replace the right answer with it</b><span class="muted small">Students who picked the old answer lose that point.</span></span></label></div>`
        : `<p class="muted small gbc-bank">For a select-all or drag &amp; drop question, edit its answer in the Test Bank. <button class="link" data-act="gbEditQ" data-q="${cr.qid}">Open it in the Test Bank</button></p>`) : ''}
      ${cr.scope !== 'bank' ? `<label class="field">Reason (required)<input id="gbc-note" data-draft="gbc-note" placeholder="e.g. the question was unclear" value="${esc(S.drafts['gbc-note'] ?? '')}"></label>` : ''}
    </div>
    <div class="modal-foot"><button class="btn" data-act="gbCrClose">Cancel</button>${cr.scope === 'bank' && !mcLike ? '' : `<button class="btn primary" data-act="gbCrApply" ${cr.busy ? 'disabled' : ''}>${cr.busy ? 'Saving…' : cr.scope === 'bank' ? 'Fix the answer' : 'Give credit'}</button>`}</div></div></div>`;
}
async function gbCreditApply() {
  const cr = S.gb.credit, q = tbQ(cr.qid), k = cr.k;
  if (cr.scope === 'bank') {
    const drop = S.drafts['gbc-choice'] != null && S.drafts['gbc-choice'] !== '' ? Number(S.drafts['gbc-choice']) : null;
    const right = (q.correct || []).slice(), ans = cr.mine != null && !right.includes(cr.mine) ? cr.mine : drop != null ? drop : cr.choice != null ? cr.choice : (q.choices || []).map((c, j) => j).find(j => !right.includes(j));
    delete S.drafts['gbc-choice'];
    const after = cr.how === 'replace' ? [ans] : [...new Set([...right, ans])].sort((a, b) => a - b);
    S.gb.credit = null; render();
    await tbSaveQ(cr.qid.split('-')[0], cr.qid, { correct: after }, 'answer', right, after); // (then "Regrade past attempts?")
    toast(cr.how === 'replace' ? 'Right answer replaced in the Test Bank.' : 'Both answers count now.');
    return;
  }
  const note = String(S.drafts['gbc-note'] || '').trim();
  if (!note) { toast('Add a short reason first.'); return; }
  cr.busy = true; render();
  try {
    const by = meName(), at = Date.now(), all = (await Store.find(P('qzAttempts'), [['key', '==', k]])).filter(a => a.submittedAt);
    const target = cr.scope === 'one' ? all.filter(a => a.id === cr.aid) : all.filter(a => (a.qids || []).includes(cr.qid));
    const bySid = {}; all.forEach(a => (bySid[a.sid] = bySid[a.sid] || []).push(a));
    const changed = new Set(); let n = 0;
    for (const a of target) {
      const r = (a.results || []).find(x => x.id === cr.qid); if (!r || r.ok) continue;
      const results = a.results.map(x => x.id === cr.qid ? { ...x, ok: true, credit: { by, at, note } } : x);
      const score = results.filter(x => x.ok).length, pct = Math.round(score / results.length * 100);
      await Store.quiet.set(P('qzAttempts/' + a.id), { results, score, pct });
      Object.assign(a, { results, score, pct }); changed.add(a.sid); n++;
    }
    const m = /^exam-\d$/.test(k) ? k.slice(5) : null;
    for (const sid of changed) {
      const sc = (S.qzScores || {})[sid] || {}, oldBest = m ? ((sc.exams || {})[m] || {}).best : ((sc.quizzes || {})[k] || {}).best;
      const newBest = Math.max(oldBest ?? 0, ...bySid[sid].map(a => a.pct || 0)); // (credit only ever raises a grade)
      if (newBest !== oldBest) await Store.set(P('qzScores/' + sid), m ? { exams: { [m]: { best: newBest } } } : { quizzes: { [k]: { best: newBest } } });
      await Store.add(P('gradeLog'), { at, by, sid, name: bySid[sid][0].name || '', key: k, kind: 'credit', before: oldBest ?? null, after: newBest, note });
    }
    delete S.drafts['gbc-note'];
    S.gb.credit = null;
    toast(n ? `Credit given on ${n} attempt${n === 1 ? '' : 's'}.` : 'Nobody in this class missed it.');
    if (S.gb.cell) gbCellOpen(S.gb.cell.sid, S.gb.cell.k); else if (S.gb.brk) gbBrkOpen(S.gb.brk.k); else render();
  } catch (err) { if (S.gb.credit) S.gb.credit.busy = false; toast('Couldn’t give credit: ' + (err.message || err)); render(); }
}

/* ---------- Question breakdown (click a quiz / exam column header): the whole class, hardest question first ----------
   From the class's turned-in attempts (cohorts/{key}/qzAttempts): first attempt per student by default, or all of them.
   Click a question: it in full, the right answer ✓, how many picked each choice, the page reference, Edit question. */
async function gbBrkOpen(k) {
  S.gb.brk = { k, all: false, open: null, attempts: undefined }; render();
  try {
    const list = (await Store.find(P('qzAttempts'), [['key', '==', k]])).filter(a => a.submittedAt);
    if (S.gb && S.gb.brk && S.gb.brk.k === k) S.gb.brk.attempts = list;
  } catch (err) { if (S.gb && S.gb.brk) S.gb.brk.attempts = []; toast('Couldn’t load the attempts: ' + (err.message || err)); }
  render();
}
function gbBrkModal() {
  const b = S.gb.brk; tbLoad();
  let body;
  if (b.attempts === undefined || !tb().chIn) body = '<p class="muted">Loading…</p>';
  else {
    let use = b.attempts;
    if (!b.all) { const first = {}; use.forEach(a => { if (!first[a.sid] || a.startedAt < first[a.sid].startedAt) first[a.sid] = a; }); use = Object.values(first); }
    const st = {};
    use.forEach(a => { const ok = Object.fromEntries((a.results || []).map(r => [r.id, r]));
      (a.qids || []).forEach(id => { const x = st[id] || (st[id] = { id, n: 0, right: 0, picks: {}, trap: 0 }); x.n++; if (ok[id] && ok[id].ok) x.right++;
        const v = (a.answers || {})[id], d = (a.decoys || {})[id];
        (Array.isArray(v) ? v : v == null ? ['none'] : [v]).forEach(j => { if (d && j === d.i) { x.trap++; return; } x.picks[j] = (x.picks[j] || 0) + 1; }); }); });
    b.stats = st;
    const rows = Object.values(st).sort((x, y) => x.right / x.n - y.right / y.n || y.n - x.n);
    const people = new Set(use.map(a => a.sid)).size;
    body = !rows.length ? '<p class="muted">No one has taken it yet.</p>' : `<p class="muted small">${b.all ? `All ${use.length} attempts` : `First attempts`} · ${people} student${people === 1 ? '' : 's'} · hardest first</p>
      <ol class="gbb-list">${rows.map(x => { const q = tbQ(x.id), pct = Math.round(x.right / x.n * 100), open = b.open === x.id;
        const dist = q && (q.type === 'mc' || q.type === 'tf' || q.type === 'multi') ? `<ul class="gbr-ch">${(q.choices || []).map((ch, j) => `<li class="${(q.correct || []).includes(j) ? 'is-right' : ''}"><span class="gbr-l">${String.fromCharCode(65 + j)}.</span><span>${tbImgs(ch)}</span><span class="gbb-n">${x.picks[j] || 0} picked</span>${(q.correct || []).includes(j) ? '<span class="gbr-ck">✓</span>' : ''}</li>`).join('')}</ul>
          ${x.picks.none ? `<p class="muted small">${x.picks.none} left it blank</p>` : ''}${x.trap ? `<p class="gbr-trap">⚑ ${x.trap} picked the hidden trap answer</p>` : ''}` : '';
        return `<li class="${open ? 'open' : ''}"><button class="gbb-row" data-act="gbBrkQ" data-q="${x.id}"><span class="gbb-stem">${q ? esc(tbPlain(q.stem).slice(0, 140)) : '<span class="muted">(deleted question)</span>'}</span>
          <span class="gbb-pct ${pct < 50 ? 'lo' : pct < 75 ? 'mid' : 'hi'}">${pct}% right</span><span class="muted small">${x.n - x.right} of ${x.n} missed</span></button>
          ${open && q ? `<div class="gbb-open"><div class="gbr-stem">${tbImgs(q.stem)}</div>${dist}${q.ref ? `<div class="gbr-ref">${esc(q.ref)}</div>` : ''}<span class="gbb-btns">${x.right < x.n ? `<button class="btn small" data-act="gbCreditAll" data-q="${x.id}">Give everyone credit</button>` : ''}<button class="btn small" data-act="gbEditQ" data-q="${x.id}">Open in the Test Bank</button></span></div>` : ''}</li>`; }).join('')}</ol>`;
  }
  return `<div class="overlay gb-top" data-act="gbBrkClose"><div class="modal gbb" data-stop>
    <div class="modal-head"><h2>${esc(qzLabel(b.k))} <span class="muted small">question breakdown · ${esc(cname(S.cohortKey))}</span></h2>
      <span class="seg gbb-seg"><button class="${b.all ? '' : 'on'}" data-act="gbBrkAll" data-v="0">First attempts</button><button class="${b.all ? 'on' : ''}" data-act="gbBrkAll" data-v="1">All attempts</button></span>
      <button class="x big" data-act="gbBrkClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top" data-keep-scroll="gbb">${body}</div></div></div>`;
}
// A module exam attempt's device history (started, reopened, moved, released, portal opened elsewhere), so a student
// asking for a release can be told when they already switched. Device names come from the browser ("Mac · Chrome");
// an iPad in Safari's desktop mode reads as Mac · Safari.
function gbUa(ua) {
  ua = String(ua || ''); if (!ua) return '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /CrOS/.test(ua) ? 'Chromebook' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : 'Other';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'browser';
  return os + ' · ' + br;
}
function gbDevices(a) {
  const on = x => x.ua ? ' on ' + gbUa(x.ua) : '', list = [{ at: a.startedAt, t: 'started' + on(a) }];
  (a.resumes || []).forEach(r => list.push({ at: r.at, t: r.t === 'move' ? `<b>moved to ${r.ua ? gbUa(r.ua) : 'another device'}</b> (their one move)` : r.t === 'takeover' ? 'continued' + (on(r) || ' on another device') + ' (after a release)' : 'reopened' + on(r) }));
  (a.others || []).forEach(o => list.push({ at: o.at, t: 'Student Portal opened' + (on(o) || ' on another device') }));
  [...(a.releasedBefore || []), ...(a.released ? [a.released] : [])].forEach(r => list.push({ at: r.at, t: 'released by ' + esc(r.by || 'staff') }));
  if (a.submittedAt) list.push({ at: a.submittedAt, t: 'turned in' });
  const tm = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const moved = (a.selfMoves || 0) >= 1;
  return `<div class="gbd-dev"><span class="muted small">Devices${!a.submittedAt ? (moved ? ' · <b>their one move is used</b>' : ' · their one move is unused') : ''}</span>
    <ul>${list.filter(x => x.at).sort((x, y) => x.at - y.at).map(x => `<li><span>${tm(x.at)}</span> ${x.t}</li>`).join('')}</ul>${gbNets(a, tm)}</div>`;
}
// The networks the exam came from (the quiz server: nets [{ ip, first, last }], Dec 2026). A change is only a note here.
function gbNets(a, tm) {
  const nets = a.nets || [];
  if (!nets.length) return '';
  return `<span class="muted small">Network${nets.length > 1 ? `s · <b>${nets.length} networks</b> during the exam` : ' · the same one the whole exam'}</span>
    <ul>${nets.map(n => `<li><span>${tm(n.first)}</span> ${esc(n.ip)}${n.last && n.last - n.first > 6e4 ? ` <span class="muted">(to ${tm(n.last)})</span>` : ''}</li>`).join('')}</ul>`;
}
// Module exams: flags to review (Confirm / Clear, with what happened during the exam) and the one retake.
const GB_EVENT = { left: 'left the exam screen', back: 'came back', fsExit: 'left full screen', fsBack: 'back in full screen', noFs: 'full screen not available',
  copy: 'tried to copy', paste: 'tried to paste', menu: 'right-clicked', shot: 'screenshot keys', small: 'window small / split', untrusted: 'fake click or key press',
  other: 'Student Portal opened on another device', resume: 'reopened the exam on the same device', takeover: 'continued on another device (released by staff)',
  move: 'moved the exam to another device (their one move)' };
/* Syllabus Quiz (Dec 21): attempts used / allowed (2 + each Reopen), locked after them; Reopen = one more attempt
   (qzScores.quizzes.syl.extra +1, logged in gradeLog). The quiz server enforces it. */
function gbSylInfo(sid) {
  const mine = (((S.qzScores || {})[sid] || {}).quizzes || {}).syl || {}, set = (tb().sets || {}).syl || {};
  const allowed = (set.tries || 2) + (Number(mine.extra) || 0), used = Number(mine.tries) || 0; // (submitted attempts only, like the quiz server)
  const e = gbEff(sid, 'syl'), passed = e.v != null && e.v >= (set.pass || 100);
  return { allowed, used, passed, locked: !passed && used >= allowed, best: e.v, tries: Number(mine.tries) || 0 };
}
function gbSylBox(sid) {
  const x = gbSylInfo(sid);
  return `<h3 class="gbd-h">Attempts</h3><p class="gbd-now">${x.used} of ${x.allowed} used${x.passed ? ' · <b>passed</b>' : x.locked ? ' · <b>locked</b>' : ''}</p>
    ${x.locked ? `<button class="btn small primary" data-act="gbSylReopen" data-sid="${sid}">Reopen (1 more attempt)</button>` : ''}`;
}
// "Syllabus Quiz (100% · 1 attempt)": the roster's First Class Assignments and a student's Assignments list; click = its review.
const sylRow = s => `<button class="ce-row ce-tick ce-syl" data-act="gbSylOpen" data-sid="${s.sid}" title="Each attempt and the questions missed">${circle(gbSylInfo(s.sid).passed, 'disabled')}<span>Syllabus Quiz <span class="muted small">(${esc(sylLine(s.sid))})</span></span></button>`;
// "Syllabus Quiz (100% · 1 attempt)": the roster's First Class Assignments and a student's Assignments list.
function sylLine(sid) {
  const x = gbSylInfo(sid);
  if (!x.used && x.best == null) return 'Not taken';
  return (x.best != null ? gradeNum(x.best) + '%' : 'in progress') + ' · ' + (x.passed ? x.tries + (x.tries === 1 ? ' attempt' : ' attempts') : x.locked ? 'locked' : x.used + ' of ' + x.allowed + ' attempts');
}
async function gbSylReopen(sid) {
  const mine = (((S.qzScores || {})[sid] || {}).quizzes || {}).syl || {}, s = studentBySid(sid);
  await Store.set(P('qzScores/' + sid), { quizzes: { syl: { extra: (Number(mine.extra) || 0) + 1 } } });
  await Store.add(P('gradeLog'), { at: Date.now(), by: meName(), sid, name: s ? s.name : '', key: 'syl', kind: 'reopened', note: 'Syllabus Quiz reopened: 1 more attempt' });
  toast('Syllabus Quiz reopened: ' + (s ? shortName(s.name) : 'they') + ' get 1 more attempt.');
  if (S.gb && S.gb.cell) gbCellOpen(S.gb.cell.sid, S.gb.cell.k); else render();
}
function gbExamExtras(c, s, e, att) {
  const flags = gbFlags(c.sid, c.k), byId = Object.fromEntries((att || []).map(a => [a.id, a]));
  const day = ms => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const clock = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  const fl = flags.map(f => {
    const a = byId[f.id] || {}, dk = 'gbf-' + f.id; // (the page's events + what the server noted: other devices, reopen / takeover)
    const ev = [...(a.events || []), ...(a.others || []).map(o => ({ t: 'other', at: o.at })), ...(a.resumes || [])].filter(x => GB_EVENT[x.t]).sort((x, y) => (x.at || 0) - (y.at || 0));
    const st = f.status === 'confirmed' ? `<span class="gbf-st conf">Confirmed</span>` : f.status === 'cleared' ? `<span class="gbf-st clr">Cleared</span>` : `<span class="gbf-st new">Not reviewed</span>`;
    return `<div class="gbf ${f.status || 'new'}"><div class="gbf-top"><b>${esc(day(f.at))} · ${gradeNum(f.pct)}%${f.retake ? ' (retake)' : ''}</b>${st}</div>
      <ul class="gbf-list">${(f.flags || []).map(x => `<li>⚑ ${esc(x.text)}</li>`).join('')}</ul>
      ${ev.length ? `<details class="gbf-ev"><summary>What happened during the exam (${ev.length})</summary><ol>${ev.map(x => `<li><span>${esc(clock(x.at))}</span> ${esc(GB_EVENT[x.t])}${x.s != null ? ` · ${x.s >= 60 ? Math.floor(x.s / 60) + ' min ' + (x.s % 60) + ' s' : x.s + ' s'}` : ''}${x.d ? ` · ${esc(x.d)}` : ''}</li>`).join('')}</ol></details>` : ''}
      ${a.input ? `<p class="muted small gbf-in">Input: ${a.input.moves || 0} mouse moves · ${a.input.touches || 0} touches · ${a.input.keys || 0} key presses · ${a.input.clicks || 0} clicks${a.input.untrusted ? ` · <b>${a.input.untrusted} fake</b>` : ''}</p>` : ''}
      ${f.reviewedBy ? `<p class="muted small">${f.status === 'confirmed' ? 'Confirmed' : 'Cleared'} by ${esc(f.reviewedBy)} ${f.reviewedAt ? esc(day(f.reviewedAt)) : ''}${f.reviewNote ? ` · “${esc(f.reviewNote)}”` : ''}</p>` : ''}
      <div class="gbd-form gbf-form"><input id="${dk}" data-draft="${dk}" placeholder="Note (optional)" value="${esc(S.drafts[dk] ?? '')}">
        ${f.status !== 'confirmed' ? `<button class="btn small gbf-conf" data-act="gbFlag" data-id="${f.id}" data-st="confirmed" title="Keep it: it goes on their record">Confirm</button>` : ''}
        ${f.status !== 'cleared' ? `<button class="btn small" data-act="gbFlag" data-id="${f.id}" data-st="cleared" title="Nothing wrong: kept here as history only">Clear</button>` : ''}</div></div>`;
  }).join('');
  const rt = !e.tries ? '' : e.retake === 'unlocked' ? `<p class="gbd-rt">Retake unlocked: waiting for them to take it. <button class="link" data-act="gbRetake" data-on="0">Take it back</button></p>`
    : e.retake === 'used' ? `<p class="gbd-rt muted">Retake used (the higher score counts).</p>
      <div class="gbd-form gbd-more"><input id="gbr-note" data-draft="gbr-note" placeholder="Why another try? (required)" value="${esc(S.drafts['gbr-note'] ?? '')}">
        <button class="btn small" data-act="gbRetakeMore" title="One more attempt (internet went out, a device died…). Their highest score counts.">Allow another try</button></div>`
    : `<p class="gbd-rt"><button class="btn small" data-act="gbRetake" data-on="1">Allow one retake</button> <span class="muted small">They can take it once more; the higher score counts.</span></p>`;
  return `${flags.length ? `<h3 class="gbd-h">Flags <span class="muted small">(the student isn’t told)</span></h3>${fl}` : ''}${rt ? `<h3 class="gbd-h">Retake</h3>${rt}` : ''}`;
}
async function gbFlagSet(id, status) {
  const f = (S.examFlags || []).find(x => x.id === id); if (!f) return;
  const note = String(S.drafts['gbf-' + id] || '').trim(), upd = { status, reviewedBy: meName(), reviewedAt: Date.now(), reviewNote: note };
  if (status === 'confirmed' && !f.warnId) {
    upd.warnId = await Store.add(P('warnings'), { sid: f.sid, date: isoOf(new Date(f.at)), type: 'Exam flag confirmed',
      note: `Module ${f.module} Exam (${gradeNum(f.pct)}%): ${(f.flags || []).map(x => x.text).join('; ')}${note ? ' · ' + note : ''}`, created: Date.now() });
  }
  if (status === 'cleared' && f.warnId) { await Store.del(P('warnings/' + f.warnId)); upd.warnId = null; }
  await Store.set(P('examFlags/' + id), upd);
  delete S.drafts['gbf-' + id];
  toast(status === 'confirmed' ? 'Confirmed: it’s on their record.' : 'Cleared: kept here as history.');
}
// more: after the retake is used, one more try (a reason is required; any number of times, each one logged).
async function gbRetake(on, more) {
  const c = S.gb.cell, note = more ? String(S.drafts['gbr-note'] || '').trim() : '';
  if (more && !note) { toast('Add a short reason first.'); return; }
  if (await retakeSet(c.sid, c.k, on, more, note) === false) return;
  delete S.drafts['gbr-note'];
  gbCellOpen(c.sid, c.k);
}
// A module exam's retake (the Gradebook cell and Coursework's Extra attempts card): unlocked / taken back / another try.
async function retakeSet(sid, k, on, more, note = '') {
  const s = studentBySid(sid), m = k.slice(5), tries = gbEff(sid, k).tries; // (taking back after a used retake goes back to 'used', not a fresh retake)
  // One course exam retake (Dec 22): a heads-up, never a block, when they've already had their retake on another exam (a
  // module exam, or the final once its retake is typed in). "Another try" (a crash, a dead laptop) doesn't count.
  if (on && !more) {
    const other = [1, 2, 3, 4, 5].map(n => 'exam-' + n).find(x => x !== k && ['unlocked', 'used'].includes(gbEff(sid, x).retake));
    const fin = ((S.grades || {})[sid] || {}).retake != null;
    const where = other ? 'the Module ' + other.slice(5) + ' Exam' : fin ? 'the final exam' : '';
    if (where && !confirm(`${s ? firstName(s.name) : 'They'} already used their one course exam retake on ${where}. Allow this one anyway?`)) return false;
  }
  await Store.set(P('qzScores/' + sid), { exams: { [m]: { retake: on ? 'unlocked' : tries >= 2 ? 'used' : null } } });
  await Store.add(P('gradeLog'), { at: Date.now(), by: meName(), sid, name: s ? s.name : '', key: k, kind: more ? 'retake another try' : on ? 'retake unlocked' : 'retake taken back', before: null, after: null, note });
  toast(more ? 'Another try unlocked: it shows on their Course Content now.' : on ? 'Retake unlocked: it shows on their Course Content now.' : 'Retake taken back.');
}
// Coursework (Dec 22): Extra attempts, beside Quiz & exam deadlines: pick the Syllabus Quiz or a module exam, and the button
// beside it gives what fits (Reopen / Allow one retake / Allow another try, which opens that exam's Gradebook pop-up since it
// needs a reason); below, the extra attempts already given. Same data and gradeLog as the Gradebook cells.
function xaCard(s) {
  if (!svPortalClass()) return '';
  const sid = s.sid, y = gbSylInfo(sid), dk = 'xa-k-' + sid, pick = S.drafts[dk] || '';
  const exams = [1, 2, 3, 4, 5].map(m => ({ k: 'exam-' + m, label: 'Module ' + m + ' Exam', e: gbEff(sid, 'exam-' + m) }));
  const exSt = e => !e.tries ? 'not taken' : (e.v != null ? gradeNum(e.v) + '%' : 'taken') + (e.retake === 'unlocked' ? ' · retake unlocked' : e.retake === 'used' ? ' · retake used' : '');
  const opts = [['syl', 'Syllabus Quiz · ' + (y.passed ? 'passed' : y.locked ? 'locked' : y.used + ' of ' + y.allowed + ' used')], ...exams.map(x => [x.k, x.label + ' · ' + exSt(x.e)])];
  let act = '';
  if (pick === 'syl') act = y.locked ? `<button class="btn small primary" data-act="gbSylReopen" data-sid="${sid}">Give 1 more attempt</button>` : `<span class="muted small">${y.passed ? 'Passed' : 'Not locked'}</span>`;
  else if (pick) {
    const e = gbEff(sid, pick);
    act = !e.tries ? '<span class="muted small">Not taken yet</span>' : e.retake === 'unlocked' ? '<span class="muted small">Retake unlocked</span>'
      : e.retake === 'used' ? `<button class="btn small primary" data-act="xaMore" data-sid="${sid}" data-k="${pick}" title="Opens this exam in the Gradebook: add a short reason there">Allow another try</button>`
      : `<button class="btn small primary" data-act="xaRetake" data-sid="${sid}" data-k="${pick}" data-on="1" title="They can take it once more; the higher score counts">Allow one retake</button>`;
  }
  const given = [...exams.filter(x => x.e.retake === 'unlocked' || x.e.retake === 'used').map(x => `<li><span><b>${x.label}</b> <span class="muted small">· retake ${x.e.retake}</span></span>${x.e.retake === 'unlocked'
      ? `<button class="link" data-act="xaRetake" data-sid="${sid}" data-k="${x.k}" data-on="0">Take it back</button>` : ''}</li>`),
    ...(y.allowed > 2 ? [`<li><span><b>Syllabus Quiz</b> <span class="muted small">· ${y.allowed - 2} extra attempt${y.allowed - 2 === 1 ? '' : 's'}</span></span></li>`] : [])].reverse();
  return `<section class="sp-card xa"><h3>Extra attempts</h3>
    <div class="xa-row"><select data-change="xaPick" data-sid="${sid}" aria-label="Quiz or exam"><option value="">Pick a quiz or exam…</option>${opts.map(([k, l]) => `<option value="${k}" ${pick === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${act}</div>
    ${given.length ? `<ul class="qzx-list xa-list">${given.join('')}</ul>` : '<p class="muted small xa-none">No extra attempts yet.</p>'}</section>`;
}
async function gbRelease(id) {
  if (!confirm('Release this exam from the device it’s on? That device gets signed out, and the next device they open it on takes it over (same timer, their saved answers). (Students can move an exam to another device once on their own; after that it needs this.)')) return;
  const a = ((S.gb.cell || {}).attempts || []).find(x => x.id === id) || {};
  await Store.set(P('qzAttempts/' + id), { device: null, released: { from: a.device || '', at: Date.now(), by: meName() } }); // (the quiz server signs that device out)
  toast('Released: they can open it on another device now.');
  gbCellOpen(S.gb.cell.sid, S.gb.cell.k);
}
// Module evaluations (anonymous: no names, the day only), by module.
function gbEvalsModal() {
  const all = S.moduleEvals || [], m = S.gb.evals || '1', list = all.filter(x => String(x.module) === m).sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')));
  const tab = n => { const k = String(n), cnt = all.filter(x => String(x.module) === k).length; return `<button class="${m === k ? 'on' : ''}" data-act="gbEvals" data-m="${k}">Module ${k} <span class="muted">(${cnt})</span></button>`; };
  return `<div class="overlay gb-top" data-act="gbEvalsClose"><div class="modal gbe" data-stop>
    <div class="modal-head"><h2>Module evaluations <span class="muted small">${esc(cname(S.cohortKey))} · anonymous</span></h2><button class="x big" data-act="gbEvalsClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top"><div class="seg gbe-tabs">${[1, 2, 3, 4, 5].map(tab).join('')}</div>
      ${list.length ? list.map(x => `<div class="gbe-card"><p class="muted small">${x.day ? esc(monthDay(x.day)) : ''}</p>
        <p><b>Strongest presentation:</b> ${esc(x.strong || '')}</p><p><b>Weakest, and what could be better:</b> ${esc(x.weak || '')}</p>
        ${x.other ? `<p><b>Other comments:</b> ${esc(x.other)}</p>` : ''}</div>`).join('') : '<p class="muted">None yet. Students fill it out before their first try at this module’s exam.</p>'}
    </div></div></div>`;
}
async function gbCellOpen(sid, k) {
  S.gb.cell = { sid, k, attempts: undefined, log: [] }; render();
  try {
    const [att, log] = await Promise.all([Store.find(P('qzAttempts'), [['sid', '==', sid], ['key', '==', k]]), Store.find(P('gradeLog'), [['sid', '==', sid], ['key', '==', k]])]);
    if (!S.gb || !S.gb.cell || S.gb.cell.sid !== sid || S.gb.cell.k !== k) return;
    S.gb.cell.attempts = att.sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));
    S.gb.cell.log = log.sort((a, b) => (b.at || 0) - (a.at || 0));
  } catch (err) { S.gb.cell.attempts = []; toast('Couldn’t load the attempts: ' + (err.message || err)); }
  render();
}
async function gbOvrSave(remove) {
  const c = S.gb.cell, s = studentBySid(c.sid), e = gbEff(c.sid, c.k);
  const v = numOrNull(S.drafts['gbo-v']), note = String(S.drafts['gbo-n'] || '').trim();
  if (!remove && (v == null || v < 0 || v > 100)) { toast('Type a grade from 0 to 100.'); return; }
  if (!remove && !note) { toast('Add a short note on why.'); return; }
  await Store.set(P('qzScores/' + c.sid), { ovr: { [c.k]: remove ? null : { score: v, note, at: Date.now(), by: meName() } } });
  await Store.add(P('gradeLog'), { at: Date.now(), by: meName(), sid: c.sid, name: s ? s.name : '', key: c.k, kind: remove ? 'override removed' : 'override',
    before: e.v, after: remove ? e.best : v, note: remove ? '' : note });
  delete S.drafts['gbo-v']; delete S.drafts['gbo-n'];
  toast(remove ? 'Back to their best attempt.' : qzLabel(c.k) + ' set to ' + gradeNum(v) + '%.');
  gbCellOpen(c.sid, c.k);
}
// The grade worker needs the class's Academy Week date (closed quizzes count 0): kept on cohorts/{key}.portal.
function gbPortalInfo() {
  const i = cohortInfo(), want = { aw: isIsoDate(i.academyStart) ? i.academyStart : '', first: isIsoDate(i.firstDay) ? i.firstDay : '' };
  const has = (S.cohortDoc || {}).portal || {};
  if (want.aw && (has.aw !== want.aw || has.first !== want.first)) Store.quiet.set('cohorts/' + S.cohortKey, { portal: want }).catch(() => {});
}
async function gbAct(a, d) {
  switch (a) {
    case 'gbOpen': S.gb = {}; gbPortalInfo(); render(); return true;
    case 'gbClose': S.gb = null; render(); return true;
    case 'gbFocus': { // (a student pop-up's grade: the Gradebook, at their row)
      S.gb = { focus: d.sid }; gbPortalInfo(); render();
      setTimeout(() => { const r = document.getElementById('gb-row-' + d.sid); if (r) r.scrollIntoView({ block: 'center' }); }, 30); return true; }
    case 'gbRep': S.gb.rep = d.sid; render(); return true;
    case 'gbRepClose': S.gb.rep = null; render(); return true;
    case 'gbRepPrint': gbRepPrint(); return true;
    case 'gbCell': gbCellOpen(d.sid, d.k); return true;
    case 'gbPick': S.gb.cell.pick = d.id; render(); return true;
    case 'gbGridFold': pref('gbrGrid', pref('gbrGrid') === 'off' ? 'on' : 'off'); render(); return true;
    case 'gbJump': { const el = document.getElementById('gbr-q-' + d.n); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return true; }
    case 'gbEditQ': gbEditQ(d.q); return true;
    case 'gbBrk': gbBrkOpen(d.k); return true;
    case 'gbBrkClose': S.gb.brk = null; render(); return true;
    case 'gbBrkAll': S.gb.brk.all = d.v === '1'; S.gb.brk.open = null; render(); return true;
    case 'gbCredit': { const a = (S.gb.cell.attempts || []).find(x => x.id === d.aid) || {}, v = (a.answers || {})[d.q];
      S.gb.credit = { k: S.gb.cell.k, qid: d.q, aid: d.aid, sid: S.gb.cell.sid, scope: 'one', how: 'also', mine: Number.isInteger(v) ? v : null }; render(); return true; }
    case 'gbCreditAll': { const x = (S.gb.brk.stats || {})[d.q] || {}, q = tbQ(d.q) || {}, right = q.correct || [];
      const wrong = Object.entries(x.picks || {}).filter(([j]) => j !== 'none' && !right.includes(Number(j))).sort((p, r) => r[1] - p[1]);
      S.gb.credit = { k: S.gb.brk.k, qid: d.q, scope: 'class', how: 'also', counts: x.picks || {}, choice: wrong.length ? Number(wrong[0][0]) : null }; render(); return true; }
    case 'gbCrClose': S.gb.credit = null; delete S.drafts['gbc-choice']; render(); return true;
    case 'gbCrScope': S.gb.credit.scope = d.v; render(); return true;
    case 'gbCrHow': S.gb.credit.how = d.v; render(); return true;
    case 'gbCrApply': await gbCreditApply(); return true;
    case 'gbBrkQ': S.gb.brk.open = S.gb.brk.open === d.q ? null : d.q; render(); return true;
    case 'gbCellClose': if (S.gb.solo) S.gb = null; else S.gb.cell = null; render(); return true;
    case 'gbSylOpen': S.cellEd = null; S.gb = { solo: true }; tbLoad(); gbCellOpen(d.sid, 'syl'); return true; // (the roster / a student's pop-up: just the Syllabus Quiz review)
    case 'gbOvrSave': await gbOvrSave(false); return true;
    case 'gbOvrDel': await gbOvrSave(true); return true;
    case 'gbFlag': await gbFlagSet(d.id, d.st); return true;
    case 'gbRetake': await gbRetake(d.on === '1'); return true;
    case 'gbRetakeMore': await gbRetake(true, true); return true;
    case 'gbRelease': await gbRelease(d.id); return true;
    case 'gbSylReopen': await gbSylReopen(d.sid); return true;
    case 'gbEvals': S.gb.evals = d.m || '1'; render(); return true;
    case 'gbEvalsClose': S.gb.evals = null; render(); return true;
    case 'gbStudent': S.gb = null; S.open = d.sid; S.openPart = null; S.spTab = 'course'; render(); return true;
    case 'gbSync': {
      S.gb.syncing = true; render();
      try { const r = await Sheets.syncGrades(S.cohortKey); toast(r.students ? `Sheet updated: ${r.students} student${r.students === 1 ? '' : 's'} on the Grades tab.` : 'Nothing to copy yet: no portal grades.'); }
      catch (err) { toast('Couldn’t update the sheet: ' + (err.message || err)); }
      if (S.gb) S.gb.syncing = false; render(); return true;
    }
  }
  return false;
}
function revModal() {
  return `<div class="overlay" data-act="revPopClose"><div class="modal small-modal rv-modal" data-stop>
    <div class="modal-head"><h2>Review Sessions</h2><span class="rv-head-acts"><button class="eye" data-act="revReload" title="Check for new sign-ups" aria-label="Check for new sign-ups">↻</button><button class="x big" data-act="revPopClose" aria-label="Close">×</button></span></div>
    <div class="modal-body pad-top" data-keep-scroll="revPop">${reviewBox()}</div></div></div>`;
}
const revDay = iso => parseIso(iso).toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + shortDate(iso);
function reviewBox() {
  const dates = [...new Set((cohortInfo().reviews || []).filter(isIsoDate))].sort();
  if (!dates.length) return '<p class="muted small rv-empty">No review session dates yet. Add them with the pencil in Course Details.</p>';
  revLoad(false);
  const r = S.rev;
  if (!r.rows) return r.err ? `<p class="muted small rv-empty">Couldn’t read the sign-ups: ${esc(r.err)} <button class="link" data-act="revReload">Try again</button></p>`
    : '<p class="muted small rv-empty">Reading the sign-ups…</p>';
  const today = todayIso(), who = d => r.rows.filter(x => x.dates.includes(d));
  // A date before orientation is almost always a year that's off (typed "1/16" without a year → Sheets uses this year).
  const first = cohortInfo().firstDay, early = isIsoDate(first) ? dates.filter(d => d < first).length : 0;
  const warn = early ? `<p class="rv-warn">${early} date${early === 1 ? ' is' : 's are'} before orientation. Check the year in the sheet.</p>` : '';
  const up = dates.filter(d => d >= today), past = dates.filter(d => d < today).reverse();
  // Each question goes with the session the student picked for it. (Older ones without a date: their next session;
  // not signed up for one = the next session.) "not signed up" = they aren't signed up for the session it's under.
  const home = up[0] || past[0];
  const qs = revQuestions(r).map(({ x, q }) => {
    const d = q.date && dates.includes(q.date) ? q.date : (x.dates.filter(v => up.includes(v)).sort()[0] || home); /* (a date since taken off the list doesn't count) */
    return { x, q, d, loose: !x.dates.includes(d) };
  });
  const qFor = d => qs.filter(y => y.d === d).sort((a, b) => String(b.q.at).localeCompare(String(a.q.at)));
  const qLi = ({ x, q, loose }) => `<li class="${q.reviewed ? 'done' : ''}"><label>${circle(q.reviewed, `data-act="revRev" data-row="${q.row}"`)}<span>
      <b>${esc(x.name || x.email)}</b>${q.at ? ` <span class="muted small">${esc(shortDate(String(q.at).slice(0, 10)))}</span>` : ''}${loose ? ' <em class="tag-soft">not signed up</em>' : ''}
      ${q.question ? `<span class="rv-q">${esc(q.question)}</span>` : ''}${q.shot ? ` <a class="rv-shot" href="${esc(q.shot)}" target="_blank" rel="noopener">Screenshot ↗</a>` : ''}</span></label></li>`;
  const dateLi = d => {
    const list = who(d), q = qFor(d), todo = q.filter(y => !y.q.reviewed), done = q.filter(y => y.q.reviewed), open = r.open[d], any = list.length || q.length;
    return `<li class="rv-date ${open ? 'open' : ''}"><button class="rv-line" data-act="revOpen" data-d="${d}" aria-expanded="${!!open}" ${any ? '' : 'disabled'}>
      <span class="rv-day">${esc(revDay(d))}${d === today ? ' <em class="tag-soft">today</em>' : ''}</span>
      <span class="rv-n"><b>${list.length}</b> signed up${d < today && revToCheck(d).length ? ` · <span class="rv-qn">${revToCheck(d).length} to check off</span>` : ''}${todo.length ? ` · <span class="rv-qn">${todo.length} question${todo.length === 1 ? '' : 's'}</span>` : ''}</span>${any ? '<span class="rv-caret">▸</span>' : ''}</button>
      ${open ? `${list.length ? `<ul class="rv-names">${list.map(x => `<li>${esc(x.name || x.email)}${revWhy(x, d)}${d < today ? revMark(x, d) : ''}</li>`).join('')}</ul>` : ''}
        ${todo.length ? `<ul class="checks rv-qlist">${todo.map(qLi).join('')}</ul>` : ''}
        ${done.length ? `<div class="rv-past"><button class="rv-fold" data-act="revFold" data-k="rev-${d}" aria-expanded="${!!r.open['rev-' + d]}">${r.open['rev-' + d] ? '▾' : '▸'} Reviewed (${done.length})</button>${r.open['rev-' + d] ? `<ul class="checks rv-qlist">${done.map(qLi).join('')}</ul>` : ''}</div>` : ''}` : ''}</li>`;
  };
  const fold = (k, label, list) => list.length ? `<div class="rv-past"><button class="rv-fold" data-act="revFold" data-k="${k}" aria-expanded="${!!r.open[k]}">${r.open[k] ? '▾' : '▸'} ${label} (${list.length})</button>${r.open[k] ? `<ul class="rv-dates">${list.map(dateLi).join('')}</ul>` : ''}</div>` : '';
  const lastOnTop = !up.length && past[0] && qFor(past[0]).length; // (none left: the last one stays on top with its questions)
  const later = up.slice(4), folds = fold('later', 'Later', later) + fold('past', 'Past', lastOnTop ? past.slice(1) : past);
  return `${warn}<ul class="rv-dates">${up.slice(0, 4).map(dateLi).join('') || (lastOnTop ? dateLi(past[0]) : '<li class="muted small rv-none">No more review sessions this course.</li>')}</ul>
    ${folds ? `<hr class="rv-sep">${folds}` : ''}`;
}

// Setup items the app can check from the sheets: in the config sheet, settings box filled in,
// the previous cohort flipped to Former, this one flipped to Active, how many have enrolled.
function setupAuto(text) {
  const out = { done: null, note: '', btn: '' };
  const i = cohortInfo(), st = S.sheet.status || '';
  if (/config sheet/i.test(text) && /^\s*add\b/i.test(text) && !/student/i.test(text)) out.done = true;
  else if (/cohort sheet/i.test(text) && /(meet|jbl|dates)/i.test(text)) {
    const missing = [!isIsoDate(i.firstDay) && 'first day', !isIsoDate(i.academyStart) && 'Academy Week start', !i.meet && 'Meet link', !i.jbl && 'JBL code'].filter(Boolean);
    out.done = !missing.length;
    if (missing.length) out.note = ` <em class="tag-soft">missing: ${missing.join(', ')}</em>`;
  } else if (/former/i.test(text)) {
    const prev = prevCohort();
    if (prev) {
      out.done = /former/i.test(prev.status);
      if (!out.done) out.btn = statusBtn(prev.key, 'Former');
    }
  } else if (/active/i.test(text) && /(upcoming|flip|this)/i.test(text)) {
    out.done = /active/i.test(st);
    if (!out.done && st) out.btn = statusBtn(S.cohortKey, 'Active');
  } else if (/copy/i.test(text) && /course/i.test(text) && /(jbl|jb ?learning)/i.test(text)) { // the JBL course code goes in Course Details (and from there the emails)
    if (i.jbl) { out.done = true; out.note = ` <em class="tag-soft">${esc(i.jbl)}</em>`; }
    else out.btn = '<button class="btn tiny" data-act="jblCodeOpen">Enter Course Code</button>';
  } else if (/vaoems/i.test(text) && /register/i.test(text)) { // the course # goes in AF4 (Course Details)
    if (i.courseNo) { out.done = true; out.note = ` <em class="tag-soft">${esc(courseNoText(i.courseNos))}</em>`; }
    else out.btn = '<button class="btn tiny" data-act="courseNoOpen">Enter Course No.</button>';
  } else if (/as they enroll|student information/i.test(text)) {
    const n = attending().length;
    out.note = ` <em class="tag-soft">${n} enrolled</em>`;
  }
  return out;
}
// Every Setup Checklist item checked off. The previous cohort's changes don't hold it open:
// any still unchecked move to the Course To-Do.
function setupComplete() {
  // Until the cohort list, the previous cohort's changes and the checklist itself have loaded, it's what it
  // was last time on this device (remembered per cohort), so a refresh doesn't show the list and then fold it.
  const key = 'setupDone-' + S.cohortKey;
  const all = S.sheet ? itemsFor(SETUP, 'setup').filter(t => !t.heading) : [];
  if (!S.sheet || !S.cohortsLoaded || !prevReady || !all.length) return pref(key) === '1';
  const done = all.every(t => t.done || setupAuto(t.text).done === true);
  if (pref(key) !== (done ? '1' : '0')) pref(key, done ? '1' : '0');
  return done;
}
function setupList() {
  const items = itemsFor(SETUP, 'setup');
  return `<ul class="checks drop-list setup-list ${items.length ? '' : 'is-empty'}" data-drop="items" data-day="${SETUP}" data-kind="setup">
    ${items.map(t => {
      if (t.heading) return `<li class="sec-head" draggable="true" data-drag="item" data-id="${t.id}">${hlTxt('todo', t.id, t.text, t.hl)}<button class="x" data-act="delTodo" data-id="${t.id}" aria-label="Delete">×</button></li>`;
      const auto = setupAuto(t.text), done = auto.done === true || t.done;
      const box = auto.done === true ? circle(true, 'disabled title="Checked automatically from the Google Sheet"') : circle(done, `data-act="todo" data-id="${t.id}"`);
      // A button and a due chip both (e.g. Make Active · due Jan 8): they go on their own line under the words (Dec 22).
      const fd = !done && activeFlipDue(t), chip = fd ? activeFlipChip(fd, done) : dueBits('setup', t, done), two = !!auto.btn && /due-chip/.test(chip);
      const acts = `${auto.btn}${S.sheet.folderUrl ? setupDocBtn(t.text) : ''}${chip}`;
      return `<li class="${done ? 'done' : ''} ${two ? 'ck-two two-row' : ''}" draggable="true" data-drag="item" data-id="${t.id}">
        <label>${box}<span>${hlTxt('todo', t.id, t.text, t.hl)}${reviewBtn(t)}${howtoBtn(t.text)}${auto.note}</span></label>${two ? `<span class="ck-acts">${acts}</span>` : acts}
        <button class="x" data-act="delTodo" data-id="${t.id}" aria-label="Delete">×</button></li>`;
    }).join('') || '<li class="empty">Nothing yet.</li>'}
  </ul>`;
}
// The previous cohort's "Do before next cohort" list (checking one off here checks it off there too).
function prevChanges() {
  if (!prevFor || !S.prevTodos.length) return '';
  const list = [...S.prevTodos].sort((a, b) => orderOf(a) - orderOf(b));
  return `<p class="mini-head">From ${esc(prevFor)}’s changes</p>
    <ul class="checks">${list.map(x => `<li class="${x.done ? 'done' : ''}"><label>${circle(x.done, `data-act="prevTodo" data-id="${x.id}"`)}<span>${hlTxt('prev', x.id, x.text, x.hl)}${reviewBtn(x)}</span></label>${dueBits('prev', x, x.done)}
      <button class="x" data-act="prevDel" data-id="${x.id}" aria-label="Delete">×</button></li>`).join('')}</ul>`;
}

/* ---------- Day page ---------- */
function dayView() {
  if (!S.sheet) return loadingView();
  const n = curDay();
  const today = currentWeekDay();
  const days = weekDays();
  const list = attending();
  const behind = list.filter(s => s.skill === 'behind').length;
  const fixes = list.reduce((a, s) => a + s.fixes, 0);

  return `
  <div class="sched-top">
    <span></span>
    ${dayStrip()}
    <span></span>
  </div>
  ${!S.sheet.academyStart ? '<p class="muted small center">Tip: fill in “Academy Week Start” on the cohort’s Student Roster tab (cell AG8) and the app will open on the right day by itself.</p>' : ''}
  ${behind || fixes ? `<div class="pills">
    ${behind ? `<button class="pill" data-act="goStudents" data-f="behind">${behind} behind on skills</button>` : ''}
    ${fixes ? `<button class="pill" data-act="goStudents" data-f="fixes">${fixes} student${fixes === 1 ? '' : 's'}: paperwork needs revisions</button>` : ''}
  </div>` : ''}
  <div class="board ${cfg().board.wide ? 'wide' : ''} ${cfg().board.wideLeft ? 'wide-left final-board' : ''} ${n === PREP ? 'prep-board' : ''}">
    ${cfg().layout.map((col, i) => `<div class="board-col" data-drop="boxes" data-col="${i}">${col.map(b => box(b, n)).join('')}</div>`).join('')}
  </div>`;
}

const BAG = '<svg viewBox="0 0 24 24"><rect x="4" y="7.5" width="16" height="12.5" rx="2.5"/><path d="M9 7.5V6a3 3 0 0 1 6 0v1.5M4 12.5h16"/></svg>';
const DONE_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.2 12.3l2.6 2.6 5-5.2"/></svg>';
// The Day page strip has Prep and Finalize at either end; the Schedule page's doesn't.
// The Schedule's ⋯ menu (Print, instructor link, Scenario Library…). Phones show it in the Day · Week · Schedule row instead.
function schedMore(n, cls = '') {
  const token = S.cohortDoc && S.cohortDoc.shareToken;
  return `<div class="sched-more ${cls}">
      <button class="icon-btn ${S.schMenu ? 'on' : ''}" data-act="schMenu" title="Print, instructor link, template" aria-label="More">⋯</button>
      ${S.schMenu ? `<div class="menu" data-stop>
        <button class="menu-item" data-act="printDay">Print Day ${n}</button>
        ${n > 1 && n < 5 ? `<button class="menu-item" data-act="printFrom">Print Day ${n}–5</button>` : ''}
        <button class="menu-item" data-act="printAll">Print all 5 days</button>
        <button class="menu-item" data-act="shareOpen">${token ? 'Instructor link & QR' : 'Make instructor link'}</button>
        <button class="menu-item" data-act="libOpen">Scenario Library</button>
      </div>` : ''}
    </div>`;
}
// A day's label without a date at its end ("Sat 12/12" → "Sat"): the date shows on its own line.
const dayLbl = x => String(x.label || '').replace(/\s*\d{1,2}\/\d{1,2}(\/\d{2,4})?\s*$/, '');
function dayStrip({ phases = true } = {}) {
  const n = phases ? curDay() : schedDay(), today = currentWeekDay();
  const days = weekDays();
  const phase = (p, top) => `<button class="phase ${p === FINAL ? 'final' : ''} ${n === p ? 'on' : ''} ${phaseDay() === p ? 'today' : ''}" data-act="day" data-n="${p}">
      <small>${top}</small><b>${dayName(p)}</b><small class="phase-ico">${p === PREP ? BAG : DONE_ICON}</small></button>`; // small icon where the day tiles have a date
  return `<div class="daystrip">
    ${phases ? phase(PREP, 'Before') : ''}
    ${days.map(x => `<button class="${x.n === n ? 'on' : ''} ${x.n === today ? 'today' : ''}" data-act="day" data-n="${x.n}">
      <small>${esc(dayLbl(x) || 'Day')}</small><b>${x.n}</b><small>${x.iso ? shortDate(x.iso) : ''}</small></button>`).join('')}
    ${phases ? phase(FINAL, 'After') : ''}
  </div>`;
}

function box(b, n) {
  if (b === 'food' && amHelper()) return ''; // (the food order lives in the Staff script: Bella's side)
  const shaded = (b === 'priorities' || b === 'shopping' || b === 'notes' || b === 'food' || b === 'packing' || b === 'scenarios' || b === 'info')
    && !(b === 'notes' && n === 'course'); // the Course page's right column (Notes, Setup, Course To-Do) is cream, like Emails
  const hideKey = b === 'shopping' ? 'shop' : b === 'packing' ? 'pack' : (b === 'docs' || b === 'finalsteps') ? 'docs' : b === 'todo' ? 'todo' : b === 'priorities' ? 'bring'
    : b === 'setup' ? 'setup' : b === 'ctodo' ? 'ctodo' : null;
  const head = (title, extra = '') => `<div class="box-head" draggable="true" data-drag="box" data-box="${b}" title="Drag to move this box">
    <span class="grip">${ICONS.grip}</span><h2>${title}</h2>${extra ? `<span class="head-actions">${extra}</span>` : ''}</div>`;
  let body = '';
  if (b === 'priorities') {
    // Bring Tomorrow (was Priorities; same items, kind 'priority'): what to bring the next day, rows like To Do (tick once packed), no limit.
    body = head('Bring Tomorrow', (itemsFor(n, 'priority').some(t => t.done) ? hideToggle('bring') : '') + addPlus(n, 'priority', 'Add something to bring')) + addRow(n, 'priority', 'Type something to bring, then Enter') + itemList(n, 'priority');
  } else if (b === 'todo') {
    body = head(phFoldBtn('todoFold', 'To Do', false), hideToggle('todo') + addPlus(n, 'todo', 'Add a to-do')) + addRow(n, 'todo', 'Type a to-do, then Enter') + todoList(n);
  } else if (b === 'shopping') {
    const open = S.shopping.filter(x => !x.bought).sort((a, c) => a.created - c.created);
    const bought = S.shopping.filter(x => x.bought).sort((a, c) => c.created - a.created);
    body = head('Shopping List', (bought.length ? hideToggle('shop') : '') + plusBtn('shop', 'shopIn', 'Add something to buy'))
      + (S.changesAdd === 'shop' ? `<div class="add-row"><input id="shopIn" data-draft="shop" data-add="shop" data-chadd="shop" placeholder="Type something to buy, then Enter" value="${esc(S.drafts.shop || '')}"></div>` : '')
      + `<ul class="checks">${[...open, ...bought].map(x => `<li class="${x.bought ? 'done' : ''}">
          <label>${circle(x.bought, `data-act="bought" data-id="${x.id}"`)}<span>${hlTxt('shop', x.id, x.text, x.hl)}${x.auto ? ' <em class="tag-soft">bag check</em>' : ''}</span></label>
          <button class="x" data-act="delShop" data-id="${x.id}" aria-label="Delete">×</button></li>`).join('') || '<li class="empty">Nothing to buy.</li>'}</ul>`;
  } else if (b === 'food') { // (staffpay.js: the day's food order, kept in the Staff script)
    const folded = foodFolded(n); // (folded: just the header, at the bottom; Notes takes the room)
    body = head('Food Order', foodHeadBtns(n)) + (folded ? '' : foodBox(n));
    if (folded) return `<section class="box box-food fo-folded" data-box-id="food">${body}</section>`;
  } else if (b === 'notes' && n === PREP && !amHelper()) { // Prep: Staffing instead of Notes (who's working each day; a helper keeps Notes)
    body = head('Staffing', '<button class="btn tiny" data-act="stfSchedOpen">View full schedule</button>') + prepStaffingBody();
  } else if (b === 'notes') {
    body = head('Notes') + notesArea(n, n === PREP || n === FINAL || n === 'course' ? 'Notes' : 'Notes for today');
  } else if (b === 'info') {
    body = head('Course Details', `<button class="eye" data-act="infoEditOpen" title="Edit course details" aria-label="Edit course details">${ICONS.pencil}</button>`)
      .replace('<h2>', statusMenu() + '<h2>') + infoBox();
  } else if (b === 'emails') {
    body = head('Emails', `<button class="eye" data-act="emStuOpen" title="Late enrollees, extensions and who’s paid" aria-label="Student emails">${ICONS.students}</button>
      <button class="add-plus small-plus" data-act="emPickOpen" title="Draft an email" aria-label="Draft an email">+</button>`) + emailsBox();
  } else if (b === 'setup') {
    const all = itemsFor(SETUP, 'setup').filter(t => !t.heading);
    const done = all.filter(t => t.done || setupAuto(t.text).done === true).length;
    if (!setupComplete()) S.setupShow = null; // so finishing it again shrinks it again
    else if (S.setupShow !== S.cohortKey) { // all done: just a bar under Notes
      body = head(`Setup Checklist <span class="count">✓ All ${all.length} done</span>`, '<button class="link" data-act="setupShow">Show list</button>');
      return `<section class="box box-setup setup-bar" data-box-id="setup">${body}</section>`;
    }
    body = head(`Setup Checklist <span class="count">${done}/${all.length}</span>`, (all.some(t => t.done) || done ? hideToggle('setup') : '')
      + (setupComplete() ? '<button class="link" data-act="setupShow">Hide list</button>' : '') + addPlus(SETUP, 'setup', 'Add an item'))
      + addRow(SETUP, 'setup', 'Type an item, then Enter') + setupList() + (setupComplete() ? '' : prevChanges());
  } else if (b === 'ctodo') {
    if (!setupComplete() && !hasRosterTodos()) return ''; // shows once the Setup Checklist is done (or an orientation roster is waiting)
    const k = 'add-ctodo-' + SETUP;
    body = head('Course To-Do', (itemsFor(SETUP, 'ctodo').some(t => t.done) ? hideToggle('ctodo') : '')
      + '<button class="add-plus small-plus" data-act="chAdd" data-k="ctodo" title="Add a to-do" aria-label="Add a to-do">+</button>')
      + (S.changesAdd === 'ctodo' ? `<div class="add-row"><input id="${k}" data-draft="${k}" data-add="ctodo" data-day="${SETUP}" data-chadd="ctodo" placeholder="Type a to-do, then Enter" value="${esc(S.drafts[k] || '')}"></div>` : '')
      + itemList(SETUP, 'ctodo') + prevChanges();
  } else if (b === 'docs') {
    const all = docItems(), done = all.filter(x => x.on).length;
    const list = sec => `<ul class="checks">${docItems(sec).map(x => `<li class="${x.on ? 'done' : ''}">
      <label>${circle(x.on, `data-act="doc" data-id="${x.id}"`)}<span>${hlTxt('doc', x.id, x.text, x.hl)}</span></label></li>`).join('')}</ul>`;
    body = head(`Documentation Checklist <span class="count">${done}/${all.length}</span>`,
      (done ? hideToggle('docs') : '') + `<button class="eye" data-act="printDocs" title="Print the checklist" aria-label="Print the checklist">${PRINTER}</button>`)
      + `<p class="docs-sub">2 copies of each: External hard drive and Admin Google Drive<br><em>Note: physical copies received at Academy Week stay in Course Binder</em></p>
      <div class="docs-grid">
        <div><p class="mini-head">Records for the Class</p>${list('class')}</div>
        <div><p class="mini-head">Records for <em>each</em> Student</p>${list('student')}
          <p class="docs-skills">The following skills sheets: <span>(physical copies only)</span></p>${list('skills')}</div>
      </div>`;
  } else if (b === 'finalsteps') {
    const all = docItems('final'), done = all.filter(x => x.on).length;
    body = head(`Final Steps <span class="count">${done}/${all.length}</span>`, done ? hideToggle('docs') : '')
      + `<ul class="checks">${all.map(x => `<li class="${x.on ? 'done' : ''}">
        <label>${circle(x.on, `data-act="doc" data-id="${x.id}"`)}<span>${hlTxt('doc', x.id, x.text, x.hl)}</span></label>${finalLineBtn(x)}</li>`).join('') || '<li class="empty">Nothing yet.</li>'}</ul>`;
  } else if (b === 'scenarios') {
    body = head('Academy Week Scenarios', `<button class="eye" data-act="libOpen" title="Scenario Library" aria-label="Scenario Library">${BOOK}</button>`) + scenBox();
  } else if (b === 'packing') {
    // Unpacked first; packed ones drop to the bottom (or hide).
    const byOrder = (a, c) => orderOf(a) - orderOf(c);
    const list = [...S.packing.filter(x => !x.packed).sort(byOrder), ...S.packing.filter(x => x.packed).sort(byOrder)];
    body = head(phFoldBtn('packFold', 'Packing List', false), (list.some(x => x.packed) ? hideToggle('pack') : '') + plusBtn('pack', 'packIn', 'Add something to pack'))
      + (S.changesAdd === 'pack' ? `<div class="add-row"><input id="packIn" data-draft="pack" data-add="pack" data-chadd="pack" placeholder="Type an item, then Enter" value="${esc(S.drafts.pack || '')}"></div>` : '')
      + `<ul class="checks">${list.map(x => `<li class="${x.packed ? 'done' : ''}">
          <label>${circle(x.packed, `data-act="packed" data-id="${x.id}"`)}<span>${hlTxt('pack', x.id, x.text, x.hl)}</span></label>
          <button class="x" data-act="delPack" data-id="${x.id}" aria-label="Delete">×</button></li>`).join('') || '<li class="empty">Nothing on the list yet.</li>'}</ul>`;
  }
  const h = cfg().heights[b], fold = b === 'todo' ? 'todoFold' : b === 'packing' ? 'packFold' : null;
  return `<section class="box box-${b} ${shaded ? 'shaded' : ''} ${hideKey && hidden(hideKey) ? 'hide-done' : ''} ${fold && phFolded(fold, false) ? 'ph-folded' : ''}" data-box-id="${b}" ${h ? `style="flex:0 0 auto;height:${h}px"` : ''}>
    ${body}<div class="resize" data-resize="${b}" title="Drag to make taller or shorter · double-click to reset"></div></section>`;
}

/* ---------- Week page ---------- */
function weekView() {
  if (!S.sheet) return loadingView();
  const today = currentWeekDay();
  return `
  <p class="week-hint muted small"><span class="off-phone">Drag to-dos from one day to another · </span>${hideToggle('todo')}</p>
  <div class="week ${hidden('todo') ? 'hide-done' : ''}">
    ${weekDays().map(d => { const open = (S.weekOpen || {})[d.n], left = itemsFor(d.n, 'todo').filter(t => !t.done).length;
      return `<section class="week-col ${d.n === today ? 'today' : ''} ${open ? '' : 'ph-folded'}" ${cfg().weekH ? `style="height:${cfg().weekH}px"` : ''}>
      <div class="week-ph-head on-phone-flex"><button class="week-fold" data-act="weekFold" data-n="${d.n}" aria-expanded="${!!open}"><span class="inq-caret">${open ? '▾' : '▸'}</span><b>Day ${d.n}</b><small>${esc(dayLbl(d))}${d.iso ? ' ' + shortDate(d.iso) : ''}</small>${left ? `<span class="muted small week-left">${left} to-do${left === 1 ? '' : 's'}</span>` : ''}</button>
        <button class="link-btn week-open" data-act="day" data-n="${d.n}" data-open="1">Open ›</button></div>
      <button class="week-head off-phone" data-act="day" data-n="${d.n}" data-open="1" title="Open Day ${d.n}">
        <small>${esc(dayLbl(d))}${d.iso ? ' ' + shortDate(d.iso) : ''}</small><b>Day ${d.n}</b>${d.sub ? `<small>${esc(d.sub)}</small>` : ''}
      </button>
      <div class="week-part"><p class="mini-head with-plus">To Do ${addPlus(d.n, 'todo', 'Add a to-do for Day ' + d.n)}</p>${addRow(d.n, 'todo', 'Type a to-do, then Enter')}${todoList(d.n, { compact: true, carry: false })}</div>
      <div class="week-part shaded"><p class="mini-head">Notes</p>${notesArea(d.n, 'Notes')}</div>
      <div class="resize" data-resize="week" title="Drag to make all five days taller or shorter · double-click to reset"></div>
    </section>`; }).join('')}
  </div>`;
}

/* ---------- Schedule (Phase 2) ---------- */
// A day's schedule: what's saved for this cohort, else the saved template, else defaults.js.
function schedTemplate(n) {
  const t = S.settings && S.settings.scheduleTemplate && S.settings.scheduleTemplate[n];
  return t || DEFAULTS.schedule[n] || { blocks: [], stations: [], stationNote: '', notes: '' };
}
function schedFor(n) {
  const saved = S.schedule[n] || {};
  const t = schedTemplate(n);
  const pick = k => saved[k] !== undefined ? saved[k] : t[k];
  return { blocks: pick('blocks') || [], stations: pick('stations') || [], stationNote: pick('stationNote') || '', notes: pick('notes') || '' };
}
// Squads carry forward: a day without its own squads uses the closest earlier day's.
function squadsFor(n) {
  for (let d = n; d >= 1; d--) {
    const sq = S.schedule[d] && S.schedule[d].squads;
    if (sq) return { ...sq, from: d };
  }
  return { count: 0, s: {}, from: null };
}
function dayHeading(n) {
  const d = weekDays().find(x => x.n === n) || {};
  const name = d.iso ? parseIso(d.iso).toLocaleDateString('en-US', { weekday: 'long' }) : '';
  return { heading: `Day ${n}${name ? ' - ' + name : ''}`, date: d.iso ? shortDate(d.iso) : '' };
}
// Day 5 is the psychomotor exam: no squads or Station Content, and it prints on one page (schedule.js).
const EXAM_DAY = 5;
function printDay(n) {
  const d = schedFor(n);
  return { n, ...dayHeading(n), ...d, squads: n === EXAM_DAY ? { count: 0, s: {} } : squadsFor(n), // blank rows don't print; no squads on the exam day
    blocks: d.blocks.filter(b => (b.time || '').trim() || (b.activity || '').trim()),
    stations: d.stations.filter(st => (st.topic || '').trim() || (st.content || '').trim()) };
}

// A station's instructor (one name): anyone in an Instructor or EC slot on Scheduling that day, or "Type a name…".
// It only puts their name on the schedule (printout, instructor link); Scheduling and pay don't change.
function stationInsPick(id, i, cur, names) {
  cur = cur || '';
  if (S.schInsType === id) return `<input id="${id}" class="st-ins st-ins-type" data-draft="${id}" data-sch="stations" data-i="${i}" data-f="instructor" value="${esc(S.drafts[id] ?? cur)}" placeholder="Instructor’s name">`;
  const list = cur && !names.some(x => sameStaff(x, cur)) ? [...names, cur] : names;
  return `<select class="st-ins ${cur ? '' : 'empty'}" data-sch="stations" data-i="${i}" data-f="instructor" aria-label="Station instructor" title="Instructor at this station">
    <option value="">${cur ? '— none' : 'Instructor'}</option>${list.map(x => `<option value="${esc(x)}" ${sameStaff(x, cur) ? 'selected' : ''}>${esc(x)}</option>`).join('')}
    <option value="__type">Type a name…</option></select>`;
}

async function saveSched(n, patch) {
  await Store.set(P('schedule/' + n), { ...schedFor(n), ...patch });
  publishSoon();
}

function scheduleView() {
  if (!S.sheet) return loadingView();
  const n = schedDay();
  const d = schedFor(n);
  const k = (...parts) => ['sch', n, ...parts].join('-');
  const dv = (key, v) => esc(S.drafts[key] ?? v);
  const sq = squadsFor(n);
  const token = S.cohortDoc && S.cohortDoc.shareToken;

  const blockRows = d.blocks.map((b, i) => `<div class="sched-row">
      <input id="${k('bt', i)}" data-draft="${k('bt', i)}" data-sch="blocks" data-i="${i}" data-f="time" value="${dv(k('bt', i), b.time)}" placeholder="Time">
      <input id="${k('ba', i)}" data-draft="${k('ba', i)}" data-sch="blocks" data-i="${i}" data-f="activity" value="${dv(k('ba', i), b.activity)}" placeholder="Activity">
      <span class="row-tools"><button class="x" data-act="schMove" data-list="blocks" data-i="${i}" data-dir="-1" title="Move up">↑</button><button class="x" data-act="schMove" data-list="blocks" data-i="${i}" data-dir="1" title="Move down">↓</button><button class="x" data-act="schDel" data-list="blocks" data-i="${i}" title="Remove">×</button></span>
    </div>`).join('');

  const insNames = dayInstructors(dayDate(n));
  const stationRows = d.stations.map((st, i) => `<div class="sched-station">
      <div class="sched-station-top">
        <input id="${k('st', i)}" data-draft="${k('st', i)}" data-sch="stations" data-i="${i}" data-f="topic" value="${dv(k('st', i), st.topic)}" placeholder="Station topic">
        ${stationInsPick(k('in', i), i, st.instructor, insNames)}
        <span class="row-tools"><button class="x" data-act="schMove" data-list="stations" data-i="${i}" data-dir="-1" title="Move up">↑</button><button class="x" data-act="schMove" data-list="stations" data-i="${i}" data-dir="1" title="Move down">↓</button><button class="x" data-act="schDel" data-list="stations" data-i="${i}" title="Remove">×</button></span>
      </div>
      <textarea id="${k('sc', i)}" data-draft="${k('sc', i)}" data-sch="stations" data-i="${i}" data-f="content" data-grow rows="2" placeholder="Content & instructor notes">${dv(k('sc', i), st.content)}</textarea>
      ${stationScen(n, i, st)}
    </div>`).join('');

  // Squads: pick students from the roster into Team A / Team B.
  const names = attending().map(s => s.name);
  const placed = new Set();
  for (let s = 1; s <= sq.count; s++) ['A', 'B'].forEach(t => ((sq.s[s] || {})[t] || []).forEach(x => placed.add(x)));
  const free = names.filter(x => !placed.has(x));
  const teamsOn = sq.teams !== false; // (Teams Off: one list per squad, kept as its Team A)
  const team = (s, t) => `<div class="team">${teamsOn ? `<p>Team ${t}</p>` : ''}
      ${((sq.s[s] || {})[t] || []).map(x => `<span class="name-chip">${nmH(x)}<button class="x" data-act="squadDel" data-s="${s}" data-t="${t}" data-name="${esc(x)}" aria-label="Remove">×</button></span>`).join('')}
      ${free.length ? `<select data-change="squadAdd" data-s="${s}" data-t="${t}"><option value="">+ add student</option>${free.map(x => `<option value="${esc(x)}">${esc(isPhone() ? phoneName(x) : x)}</option>`).join('')}</select>` : ''}
    </div>`;

  return `
  <div class="sched-top">
    <span></span>
    ${dayStrip({ phases: false })}
    ${schedMore(n)}
  </div>
  <div class="sched-grid">
    <div class="sched-col">
    <section class="box ${phFolded('schBlocksFold') ? 'ph-folded' : ''}"><div class="box-head static"><h2>${phFoldBtn('schBlocksFold', 'Class Schedule')}</h2><button class="add-plus" data-act="schAdd" data-list="blocks" title="Add a time" aria-label="Add a time">+</button></div>
      <div class="sched-rows">${blockRows || '<p class="empty">No times yet.</p>'}</div>
    </section>
    ${n === EXAM_DAY ? '' : `<section class="box ${phFolded('schSquadsFold') ? 'ph-folded' : ''}"><div class="box-head static"><h2>${phFoldBtn('schSquadsFold', 'Squads')}</h2>
        <span class="squad-ctl"><label class="squad-count">Squads <select data-change="squadCount">${[0, 2, 3, 4, 5, 6].map(c => `<option value="${c}" ${sq.count === c ? 'selected' : ''}>${c || 'none'}</option>`).join('')}</select></label>
        ${sq.count ? `<span class="squad-count">Teams <span class="seg">${[[true, 'On'], [false, 'Off']].map(([v, l]) => `<button class="${teamsOn === v ? 'on' : ''}" data-act="squadTeams" data-v="${v ? 1 : 0}">${l}</button>`).join('')}</span></span>` : ''}</span></div>
      ${sq.from && sq.from !== n ? `<p class="muted small">Same squads as Day ${sq.from}. Changing them here changes Day ${n} and the days after it.</p>` : sq.count ? '<p class="muted small">These carry forward to the following days until you change them.</p>' : ''}
      ${sq.count ? `<div class="squads ${sq.count % 2 ? '' : 'even'}" style="--cols:${sq.count === 2 ? 2 : sq.count / 2}">${Array.from({ length: sq.count }, (_, i) => i + 1).map(s => `<div class="squad"><h3>Squad ${s}</h3>${team(s, 'A')}${teamsOn ? team(s, 'B') : ''}</div>`).join('')}</div>
        <p class="muted small">${free.length ? free.length + ' student' + (free.length === 1 ? '' : 's') + ' not in a squad yet.' : 'Everyone is in a squad.'}</p>` : '<p class="empty">Pick how many squads to set them up.</p>'}
    </section>`}
    <section class="box"><div class="box-head static"><h2>Instructor Notes/Reminders</h2></div>
      <textarea id="${k('notes')}" class="sched-notes" data-draft="${k('notes')}" data-sch="notes" data-grow rows="8">${dv(k('notes'), indentDashes(d.notes))}</textarea>
    </section>
    </div>
    <div class="sched-col">
    ${n === EXAM_DAY ? '' : `<section class="box ${phFolded('schStationsFold') ? 'ph-folded' : ''}"><div class="box-head static"><h2>${phFoldBtn('schStationsFold', 'Station Content')}</h2><button class="add-plus" data-act="schAdd" data-list="stations" title="Add a station" aria-label="Add a station">+</button></div>
      ${stationRows || '<p class="empty">No stations this day.</p>'}
      <label class="field sched-foot">Note under the stations
        <input id="${k('sn')}" data-draft="${k('sn')}" data-sch="stationNote" value="${dv(k('sn'), d.stationNote)}" placeholder="e.g. Stations with two topics: split into 30 minute segments."></label>
    </section>`}
    ${n === EXAM_DAY ? '' : signoffBox(n)}
    </div>
  </div>`;
}

async function saveSquads(n, sq) {
  const teams = sq.teams !== undefined ? sq.teams : squadsFor(n).teams !== false; // (Teams On/Off carries with the squads)
  await Store.set(P('schedule/' + n), { squads: { count: sq.count, s: sq.s, teams } });
  publishSoon();
}

/* ---------- Instructor link (read-only copy at view.html?t=...) ---------- */
const shareUrl = token => new URL('view.html?t=' + token, location.href).href;
let publishTimer;
function publishSoon() { clearTimeout(publishTimer); publishTimer = setTimeout(publish, 1200); }
// The link stops working 7 days after Day 5 (Firebase refuses to open it after that).
// A link made later than that still gets 7 days from when it was made.
function shareExpires() {
  const days = weekDays().filter(d => d.iso);
  if (!days.length) return null;
  const end = parseIso(days[days.length - 1].iso); end.setDate(end.getDate() + 7); end.setHours(23, 59, 59, 0);
  const made = S.cohortDoc && S.cohortDoc.shareMade;
  if (made) { const m = new Date(made); m.setDate(m.getDate() + 7); m.setHours(23, 59, 59, 0); if (m > end) return m; }
  return end;
}
async function publish() {
  const token = S.cohortDoc && S.cohortDoc.shareToken;
  if (!token || !S.sheet) return;
  const days = {};
  // Stations carry links to their scenario Docs (shown on the instructor link, not on paper).
  const lib = libById();
  weekDays().forEach(d => {
    const day = printDay(d.n);
    day.stations = day.stations.map(st => ({ topic: st.topic, instructor: st.instructor || '', content: st.content,
      links: (st.scen || []).filter(id => lib[id]).map(id => ({ name: lib[id].name, url: lib[id].url })) }));
    days[d.n] = { ...day, iso: d.iso || '' };
  });
  await Store.set('shared/' + token, { cohort: S.cohortKey, updated: Date.now(), expires: shareExpires(), days }, false);
}
// On opening a cohort: an expired link's shared copy (with student names) is deleted;
// otherwise it's refreshed so it carries its expiry date.
let housekeptFor = null;
async function shareHousekeeping() {
  const key = S.cohortKey;
  if (housekeptFor === key || !S.cohortDoc || !S.cohortDoc.shareToken || !Store.configured) return;
  housekeptFor = key;
  const exp = shareExpires();
  try {
    if (exp && exp < new Date()) {
      await Store.quiet.del('shared/' + S.cohortDoc.shareToken);
      await Store.quiet.set('cohorts/' + key, { shareToken: null });
    } else publishSoon();
  } catch (e) { console.warn('Instructor link check:', e.message); }
}
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');

let qrLoading;
function loadQr() {
  if (window.QRCode) return Promise.resolve();
  return qrLoading || (qrLoading = new Promise((ok, fail) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    sc.integrity = 'sha512-CNgIRecGo7nphbeZ04Sc13ka07paqdeTu0WR1IM4kNcpmBAUSHSQX0FslNhTDadL4O5SAGapGt4FodqL8My0mA=='; sc.crossOrigin = 'anonymous'; // (tamper check)
    sc.onload = ok; sc.onerror = () => { qrLoading = null; fail(new Error('Couldn’t load the QR code maker.')); };
    document.head.appendChild(sc);
  }));
}
function drawQr(el, text, size) {
  el.innerHTML = '';
  new QRCode(el, { text, width: size, height: size, colorDark: '#3d322c', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
}

function shareModal() {
  const token = S.cohortDoc && S.cohortDoc.shareToken;
  return `<div class="overlay" data-act="shareClose"><div class="modal share" data-stop>
    <div class="modal-head"><h2>Instructor Link</h2><button class="x big" data-act="shareClose" aria-label="Close">×</button></div>
    <div class="pad">
      ${token ? `<div class="share-body">
        <div id="shareQr" class="share-qr"></div>
        <div>
          <p>Instructors scan this (or open the link) to see the live schedule. They can view and print it, but can’t change anything. It updates a moment after you edit.</p>
          <input class="share-url" readonly value="${esc(shareUrl(token))}" onclick="this.select()">
          <div class="share-btns">
            <button class="btn primary" data-act="shareCopy">Copy link</button>
            <a class="btn" href="${esc(shareUrl(token))}" target="_blank" rel="noopener" data-name="Instructor Schedule">Open it</a>
          </div>
          <p class="muted small">Anyone with this link can see the schedule, including squad names. The QR code is also printed on each Day page.${shareExpires() ? ` <b>It works until ${shareExpires().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</b>, then shuts off by itself.` : ''}</p>
          <div class="share-btns">
            <button class="link" data-act="shareNew">Make a new link (the old one stops working)</button>
            <button class="link" data-act="shareOff">Turn the link off</button>
          </div>
        </div></div>`
      : `<p>Make a private, read-only link for instructors. You’ll get a QR code to share, and it’s printed on each Day page too.</p>
        <p class="muted small">Anyone with the link can see the schedule, including squad names. You can turn it off any time.</p>
        <button class="btn primary" data-act="shareMake">Make the link</button>`}
    </div>
  </div></div>`;
}

/* ---------- Printing ---------- */
async function printDays(list) {
  const token = S.cohortDoc && S.cohortDoc.shareToken;
  const root = document.getElementById('print-root');
  root.innerHTML = list.map(n => Sched.pages(printDay(n), { qr: !!token })).join('');
  if (token) {
    try { await loadQr(); root.querySelectorAll('.p-qr').forEach(el => drawQr(el, shareUrl(token), 84)); }
    catch { root.querySelectorAll('.p-qr').forEach(el => el.remove()); }
    await new Promise(r => setTimeout(r, 150)); // let the QR images finish drawing
  }
  window.print();
}

/* ---------- Date picker (our own, so it matches the app instead of Chrome's) ---------- */
// The picked date is kept in S.drafts[key] as YYYY-MM-DD (today until you pick one).
const CAL_ICON = '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M8 3.5v4M16 3.5v4M4 10.5h16"/></svg>';
// optional: starts empty (shows `empty`, or "Not set") and gets a Clear link, for dates that may not be known yet.
// Review session dates (key ending in rev-new) use a bigger calendar in the middle of the
// screen where you tap as many days as you like, then Done.
const multiForm = key => { const m = key.match(/^(ie-|nc-)rev-new$/); return m ? courseForm(m[1]) : null; };
// title: the calendar opens in the middle of the screen with that heading (used in pop-ups,
// where a calendar under the field would be cut off at the bottom).
// The calendar's month line; clicking "May 2026" switches to the 12 months with ‹ year › to jump far.
function dpHead(first) {
  const yearMode = S.datePick && S.datePick.years;
  return `<div class="dp-head"><button type="button" class="x" data-act="${yearMode ? 'dpYear' : 'dpMonth'}" data-dir="-1" aria-label="${yearMode ? 'Previous year' : 'Previous month'}">‹</button>
    <button type="button" class="dp-jump" data-act="dpYears" title="${yearMode ? 'Back to the days' : 'Pick a month and year'}">${yearMode ? first.getFullYear() : first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</button>
    <button type="button" class="x" data-act="${yearMode ? 'dpYear' : 'dpMonth'}" data-dir="1" aria-label="${yearMode ? 'Next year' : 'Next month'}">›</button></div>`;
}
function dpMonths(first) {
  const y = first.getFullYear(), now = new Date();
  return `<div class="dp-months">${Array.from({ length: 12 }, (_, m) => `<button type="button" class="${m === first.getMonth() ? 'on' : ''} ${y === now.getFullYear() && m === now.getMonth() ? 'today' : ''}" data-act="dpMonthPick" data-m="${m}">${new Date(y, m, 1).toLocaleDateString('en-US', { month: 'short' })}</button>`).join('')}</div>`;
}
function datePicker(key, { optional = false, empty = 'Not set', title = '' } = {}) {
  const multi = multiForm(key);
  const value = S.drafts[key] || (optional ? '' : todayIso());
  const d = value ? parseIso(value) : null;
  const label = d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }) : empty;
  const open = S.datePick && S.datePick.key === key;
  let cal = '';
  if (open) {
    const [y, m] = S.datePick.month.split('-').map(Number);
    const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
    const cells = Array.from({ length: first.getDay() }, () => '<span></span>');
    for (let i = 1; i <= days; i++) {
      const iso = isoOf(new Date(y, m - 1, i));
      const on = multi ? multi.reviews.includes(iso) : iso === value;
      cells.push(`<button type="button" class="${on ? 'on' : ''} ${iso === todayIso() ? 'today' : ''}" data-act="${multi ? 'dpToggle' : 'dpPick'}" data-k="${key}" data-iso="${iso}">${i}</button>`);
    }
    while (cells.length < 42) cells.push('<span class="dp-fill"></span>'); // always 6 weeks tall, so the month and arrows never move
    if (multi) {
      const n = multi.reviews.length;
      cal = `<div class="dp-pop dp-multi">
        <p class="dp-title">Review sessions <span>tap every date, then Done</span></p>
        ${dpHead(first)}
        ${S.datePick.years ? dpMonths(first) : `<div class="dp-grid">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<i>${x}</i>`).join('')}${cells.join('')}</div>`}
        <div class="dp-multi-foot"><span class="muted small">${n} date${n === 1 ? '' : 's'} picked</span><button type="button" class="btn primary small" data-act="dpDone">Done</button></div>
      </div>`;
      return `<span class="dp"><button type="button" class="date-btn empty dp-add ${open ? 'on' : ''}" data-act="dpOpen" data-k="${key}" title="Add or remove dates" aria-label="Add or remove dates">${CAL_ICON}<b>+</b></button>${cal}</span>`;
    }
    cal = `<div class="dp-pop ${title ? 'dp-center' : ''}">${title ? `<p class="dp-title">${esc(title)}</p>` : ''}
      ${dpHead(first)}
      ${S.datePick.years ? dpMonths(first) : `<div class="dp-grid">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<i>${x}</i>`).join('')}${cells.join('')}</div>`}
      <div class="dp-foot"><button type="button" class="link" data-act="dpPick" data-k="${key}" data-iso="${todayIso()}">Today</button>
        ${optional && value ? `<button type="button" class="link" data-act="dpClear" data-k="${key}">Clear</button>` : ''}</div>
    </div>`;
  }
  if (multi) {
    const n = multi.reviews.length;
    return `<span class="dp"><button type="button" class="date-btn empty dp-add" data-act="dpOpen" data-k="${key}" title="Add or remove dates" aria-label="Add or remove dates">${CAL_ICON}<b>+</b></button></span>`;
  }
  return `<span class="dp"><button type="button" class="date-btn ${open ? 'on' : ''} ${value ? '' : 'empty'}" data-act="dpOpen" data-k="${key}">${CAL_ICON}<span>${label}</span></button>${cal}</span>`;
}

/* ---------- Documentation Checklist (Finalize page) ---------- */
// Items come from Setup → Day Templates → Finalize; checks are per cohort in cohorts/{key}.docChecks.
const DOC_SECTIONS = ['class', 'student', 'skills', 'final'];
function docItems(sec) {
  const checks = (S.cohortDoc && S.cohortDoc.docChecks) || {};
  const hl = (S.cohortDoc && S.cohortDoc.docHl) || {};
  return (sec ? [sec] : DOC_SECTIONS).flatMap(k => (cfg().docs[k] || []).map(text => {
    const id = k + '-' + slug(text);
    return { id, text, on: !!checks[id] || (isFlipLine(text) && cohortFormer()), hl: hl[id] };
  }));
}
// One page like the PDF, with whatever is already checked printed as checked.
function docPageHtml() {
  const box = x => `<li><span class="d-box">${x.on ? '✓' : ''}</span><span>${esc(x.text)}</span></li>`;
  const list = sec => `<ul>${docItems(sec).map(box).join('')}</ul>`;
  return `<section class="d-page">
    <h1>${esc(cname())} Documentation Checklist</h1>
    <p class="d-sub">2 copies of each - External hard drive and Admin Google Drive<br><em>Note: physical copies received at Academy Week stay in Course Binder</em></p>
    <table class="d-table"><tr>
      <td><h2>Records for the Class</h2>${list('class')}</td>
      <td><h2>Records for <em>each</em> Student</h2>${list('student')}
        <p class="d-skills">The following skills sheets:<br>(physical copies only)</p>${list('skills')}</td>
    </tr></table>
    <h2 class="d-final">Final Steps</h2>${list('final')}
  </section>`;
}
function printDocs() {
  document.getElementById('print-root').innerHTML = docPageHtml();
  window.print();
}

/* ---------- Export cohort files (Course Details → Export, and the Final Steps line) ----------
   Sheets.exportCohort makes "<cohort> Cohort Files (exported <date>).zip" in the Admin folder: Course Records.xlsx
   (the tabs below) + an Excel copy of every Google Sheet in the cohort folder. It downloads here, and ticks the
   Final Steps line "Export cohort files from app/sheets". In it: warnings/conduct and the notes; not in it: sticky
   notes and monitoring reasons (those go only in a dropped student's own record). */
const EXPORT_LINE = 'Export cohort files from app/sheets', OLD_EXPORT_LINE = 'Exported excel sheet with student tracking and pass results';
const isExportLine = t => /^export cohort files/i.test(String(t || '').trim());
// A checklist saved in Settings before this line existed: the old Records-for-the-Class line becomes this Final Steps one.
// It also gets "Flip cohort to Former" (after Transfer all records) and "Remove from app" (last) if they aren't there.
function fixDocs(d) {
  const fin = [...(d.final || [])], old = (d.class || []).includes(OLD_EXPORT_LINE);
  if (old && !fin.some(isExportLine)) { const i = fin.findIndex(x => /^transfer all records/i.test(x)); fin.splice(i < 0 ? fin.length : i, 0, EXPORT_LINE); }
  if (!fin.some(isFlipLine)) { const i = fin.findIndex(x => /^transfer all records/i.test(x)); fin.splice(i < 0 ? fin.length : i + 1, 0, FLIP_LINE); }
  if (!fin.some(isRemoveLine)) fin.push(REMOVE_LINE);
  return { ...d, class: old ? d.class.filter(x => x !== OLD_EXPORT_LINE) : d.class, final: fin };
}
const FLIP_LINE = 'Flip cohort to Former', REMOVE_LINE = 'Remove from app';
const isFlipLine = t => /^flip cohort to former/i.test(String(t || '').trim());
const isRemoveLine = t => /^remove from app/i.test(String(t || '').trim());
const cohortFormer = () => /former/i.test((S.sheet && S.sheet.status) || ((S.cohorts.find(c => c.key === S.cohortKey) || {}).status) || '');
const EXPORT_ICON = '<svg viewBox="0 0 24 24"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
const exportBtn = size => `<button class="btn ${size} export-btn" data-act="cohortExport" ${S.exportBusy ? 'disabled' : ''} title="Download the cohort’s records and an Excel copy of each of its Google Sheets (one zip, also saved in the Admin folder)">${EXPORT_ICON}${S.exportBusy ? 'Exporting…' : 'Export'}</button>`;

function exportTabs() {
  const info = cohortInfo(), x = courseExtra(), all = students(), yn = v => v === true || /^(true|yes)$/i.test(String(v)) ? 'Yes' : v === false ? '' : String(v ?? '');
  const num = n => n == null ? '' : gradeNum(n), md = d => isIsoDate(d) ? longDate(d) : (d || '');
  const warnsOf = sid => S.warnings.filter(w => w.sid === sid).sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    .map(w => [w.date ? shortDate(w.date) : '', w.type, w.note].filter(Boolean).join(' · ')).join('\n');
  const nremt = c => { const t = [RC.n1, RC.n2, RC.n3].map(L => c[L] || ''), i = t.findIndex(v => /pass/i.test(v)); return i >= 0 ? 'Passed (' + ['1st', '2nd', '3rd'][i] + ')' : t.some(v => /fail/i.test(v)) ? 'Failed' : ''; };
  const psy = (s, st) => { const r = psychRowOf(s); if (!r) return ''; const v = psychNow(r, st), n = retestsOf(r, st); return v ? v + (n ? ' (retest' + (n > 1 ? ' ' + n : '') + ')' : '') : ''; };
  const dropped = ((S.sheet && S.sheet.dropped) || []).map(l => { const [name, ...rest] = l.split(' - '); return { name: name.trim(), sid: slug(name.trim()), why: rest.join(' - ').trim() }; });
  const gradeBy = sid => gradeOf({ sid, cells: {} });

  // Summary
  const done = all.filter(s => !s.out), passPsy = all.filter(s => /^pass$/i.test(cellsOf(s)[RC.psych] || '')).length;
  const nre = k => all.filter(s => nremt(cellsOf(s)) === k).length, passGrade = all.filter(s => { const g = gradeOf(s).shown; return g != null && g >= PASS_MARK; }).length;
  const summary = [['Cohort', S.cohortKey], ['Status', S.sheet.status || ''], ['VAOEMS Course No.', info.courseNos ? courseNoText(info.courseNos) : ''],
    ['Orientation', md(info.firstDay)], ['Full CPR course', md(info.cpr)], ['Academy Week', md(info.academyStart)], ['Academy Week location', x.awLocation || ''],
    ['JBL course code', info.jbl || ''], [],
    ['Students', 'Count'], ['Enrolled', all.length], ['Attending Academy Week', done.length], ['Not attending', all.length - done.length], ['Dropped / withdrawn', dropped.length],
    ['Course grade ' + PASS_MARK + '+', passGrade], ['Psychomotor exam passed', passPsy],
    ['NREMT passed on the 1st attempt', nre('Passed (1st)')], ['NREMT passed on the 2nd attempt', nre('Passed (2nd)')], ['NREMT passed on the 3rd attempt', nre('Passed (3rd)')],
    ['NREMT failed (not passed yet)', nre('Failed')], ['NREMT not tested yet', all.filter(s => !nremt(cellsOf(s))).length], [],
    ['Exported', new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })]];

  // Students
  const stuHead = ['#', 'Student', 'Portal status', 'Academy Week', 'CPR', 'Background Check', 'Clinical Clearance', 'Patient Contacts', 'Assignments',
    'Academy Week Attestation', 'Coursework', 'Final exam', 'Final retake', 'Course Grade', 'Skills signed off', 'Psychomotor Medical', 'Psychomotor Trauma',
    'Psychomotor Exam', 'Last Class Paperwork', 'VAOEMS disposition', 'NREMT disposition', 'NREMT 1st', 'NREMT 2nd', 'NREMT 3rd', 'NREMT', 'Notes (sheet)', 'Notes (app)', 'Warnings / conduct'];
  const stuRows = all.map((s, i) => { const c = cellsOf(s), g = gradeOf(s);
    return [i + 1, s.name, s.status || 'Active', s.out ? outLabel(s) : 'Attending', c[RC.cpr] ? 'Card uploaded' : c[RC.cprSign] ? 'Class ' + c[RC.cprSign] : '', yn(c[RC.fp]), isCleared(s) ? 'Cleared' : 'Not cleared (' + clearDone(s) + ' of ' + clearItems().length + ')',
      s.contacts || 0, assignList().filter(([L]) => assignDone(s, L)).length + ' of ' + assignList().length, yn(c[RC.comp]),
      num(g.coursework), num(g.final), num(g.retake), num(g.shown), yn(c[RC.skills]), psy(s, 'med'), psy(s, 'trauma'), c[RC.psych] || '', yn(c[RC.lcp]), c[RC.vaoems] || '', c[RC.nremtDispo] || '',
      c[RC.n1] || '', c[RC.n2] || '', c[RC.n3] || '', nremt(c), c[RC.notes] || '', s.note || '', warnsOf(s.sid)]; });
  const dropHead = ['', 'Dropped / withdrawn', 'When', '', '', '', '', '', '', '', 'Coursework', 'Final exam', 'Final retake', 'Course Grade'];
  const dropRows = dropped.map((d, i) => { const g = gradeBy(d.sid); const r = [i + 1, d.name, d.why, '', '', '', '', '', '', '', num(g.coursework), num(g.final), num(g.retake), num(g.shown)];
    r[27] = warnsOf(d.sid); r[26] = (S.studentsDoc[d.sid] || {}).note || ''; return r; });
  const stu = [stuHead, ...stuRows, ...(dropRows.length ? [[], dropHead, ...dropRows] : [])];

  // Enrollment & Payments
  const enHead = ['#', 'Student', 'Email', 'Phone', 'Under 18', 'Parent/Guardian', 'Guardian email', 'Guardian phone', 'Textbook', 'Book code', 'Book code issued',
    'Deposit', 'Next installment', 'Next due', 'Next paid', 'Final installment', 'Final due', 'Final paid', 'Discount', 'Orientation', 'Late enrollee',
    'First Class Paperwork', 'Orientation Roster', 'Clinical Agreement'];
  const en = [enHead, ...all.map((s, i) => { const p = emPerson(s), c = cellsOf(s), doc = S.studentsDoc[s.sid] || {}, gd = doc.guardian || {};
    return [i + 1, s.name, p.email, s.phone || '', s.minor ? 'Yes' : '', [gd.name, gd.relation].filter(Boolean).join(' · '), gd.email || '', gd.phone || '',
      c[RC.book] ? 'Bought through us' : '', p.bookCode, p.bookCode ? bookIssued(s, p) : '', usd(DEPOSIT), usd(p.payAmt), p.next ? shortDate(p.next) : '', yn(p.paidNext),
      usd(p.payAmt), p.final ? shortDate(p.final) : '', yn(p.paidFinal), p.disc ? usd(p.disc) + ' off each' + (p.discNote ? ' · ' + p.discNote : '') : '',
      p.orient ? shortDate(p.orient) + (p.late ? ' ' + (p.time || '') : '') : '', p.late ? (p.makeup ? 'Make-up orientation' : 'Yes') : '', yn(c[RC.fcp]), yn(c[RC.orient]), yn(c[RC.agree])]; })];

  // Academy Week: each student, then the Additional Psychomotor Exam Candidates
  const awHead = ['#', 'Student', 'Academy Week', 'Skills', 'Behind on', 'Skills signed off', 'Medical (1st try)', 'Medical retest', 'Medical retests used',
    'Trauma (1st try)', 'Trauma retest', 'Trauma retests used', 'Psychomotor Exam', 'Psychomotor notes', 'Last Class Paperwork'];
  const awRows = all.map((s, i) => { const r = psychRowOf(s) || {}, c = cellsOf(s);
    return [i + 1, s.name, s.out ? outLabel(s) : 'Attending', s.skill === 'behind' ? 'Behind' : 'On track', (s.behind || []).join(', '), yn(c[RC.skills]),
      r.med || '', r.medRe || '', r.row ? String(retestsOf(r, 'med')) : '', r.trauma || '', r.traumaRe || '', r.row ? String(retestsOf(r, 'trauma')) : '', c[RC.psych] || '', r.notes || '', yn(c[RC.lcp])]; });
  const extras = psychRows().filter(r => !all.some(s => psychRowOf(s) === r));
  const candHead = ['', 'Additional Psychomotor Exam Candidate', 'Email', 'Phone', 'VAOEMS / NREMT #', 'NREMT ID #', 'Reason', 'Test date', 'Test time', 'Medical attempts', 'Trauma attempts', 'Notes'];
  const tries = (c, st) => Object.entries((c.attempts || {})[st] || {}).sort(([a], [b]) => a - b)
    .map(([n, a]) => '#' + n + ' ' + (a.result || '') + (a.evaluator ? ' (' + a.evaluator + ')' : '') + (a.date ? ' ' + shortDate(a.date) : '')).join('\n');
  const candRows = extras.map((r, i) => { const c = candOf(r);
    return [i + 1, r.name, c.email || '', c.phone || '', c.vaoems || '', c.nremtId || '', c.reason || '', c.testDate ? shortDate(c.testDate) : '', c.testTime || '',
      tries(c, 'med') || [r.med, r.medRe].filter(Boolean).join(' → '), tries(c, 'trauma') || [r.trauma, r.traumaRe].filter(Boolean).join(' → '), r.notes || '']; });
  const aw = [awHead, ...awRows, ...(candRows.length ? [[], candHead, ...candRows] : [])];

  const heads = (rows, extra) => [1, ...(extra ? [rows.indexOf(extra) + 1] : [])].filter(n => n > 0);
  const w = (...a) => a;
  return [
    { name: 'Summary', rows: summary, heads: [summary.findIndex(r => r[0] === 'Students') + 1].filter(n => n > 0), widths: w(240, 260) },
    { name: 'Students', rows: stu, heads: heads(stu, dropRows.length ? dropHead : null), widths: w(36, 200, 90, 130, 110, 90, 100, 80, 90, 100, 85, 80, 80, 85, 80, 120, 120, 100, 90, 110, 110, 80, 80, 80, 100, 220, 220, 300) },
    { name: 'Enrollment & Payments', rows: en, heads: [1], widths: w(36, 200, 220, 110, 70, 180, 200, 110, 120, 110, 110, 80, 100, 80, 70, 100, 80, 70, 200, 110, 110, 100, 100, 100) },
    { name: 'Academy Week', rows: aw, heads: heads(aw, candRows.length ? candHead : null), widths: w(36, 220, 120, 80, 200, 90, 110, 110, 90, 110, 110, 90, 100, 260, 100) },
    ...(svPortalClass() ? [gbExportTab(w), videoExportTab(w)] : []),
  ];
}
// Gradebook (classes with portal quizzes, Dec 2026): every student's grades as the Gradebook shows them (for audits).
// A changed-by-hand grade has * after it; a quiz that closed without being taken is 0.
function gbExportTab(w) {
  const chs = Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, '0')), keys = ['exam-1', 'exam-2', 'exam-3', 'exam-4', 'exam-5', 'pharm', 'ride', ...chs];
  const n = v => v == null ? '' : gradeNum(v);
  const cell = (s, k) => { const e = gbEff(s.sid, k); return e.v == null ? (!e.open && e.retake !== 'unlocked' && gbClosed(k, s.sid) ? '0' : '') : gradeNum(e.v) + (e.ovr ? '*' : ''); };
  const head = ['#', 'Student', 'Course grade', 'Final exam', 'Final retake', 'Pre-final', 'Quiz avg', 'Module exam avg',
    ...[1, 2, 3, 4, 5].map(m => 'Module ' + m + ' Exam'), 'Pharmacology', 'Clinical Readiness', ...chs.map(k => 'Ch ' + Number(k))];
  const rows = students().map((s, i) => { const gr = gradeOf(s), g = (S.grades || {})[s.sid] || {};
    return [i + 1, s.name, n(gr.counted != null ? gr.total : null), n(gr.final), n(gr.retake), n(gr.coursework), n(g.quizAvg), n(g.examAvg), ...keys.map(k => cell(s, k))]; });
  return { name: 'Gradebook', rows: [head, ...rows, [], ['', '* changed by hand in the Gradebook · 0 = closed without being taken']], heads: [1],
    widths: w(36, 200, 90, 80, 80, 80, 70, 100, ...keys.map(() => 70)) };
}
// Videos (classes with portal quizzes, Dec 22): each student's lectures and skills videos, as their Logs tab shows them:
// a count per kind, then one column per video ("✓" watched, else the % played, blank = not started).
function videoExportTab(w) {
  const vids = [...LECTURE_VIDEOS.map(([id, t, ch]) => [id, 'Ch ' + ch + ' ' + t]), ...SKILL_VIDEOS.map(([id, t]) => [id, t + ' (skills)'])];
  const head = ['#', 'Student', 'Lectures watched', 'Skills videos watched', 'Last video played', ...vids.map(([, t]) => t)];
  const rows = students().map((s, i) => { const d = (S.svDocs || {})[S.cohortKey + '|' + s.sid], v = (d && d.v) || {};
    const n = list => list.filter(([id]) => v[id] && v[id].done).length + ' of ' + list.length, last = Math.max(0, ...Object.values(v).map(x => x.last || 0));
    return [i + 1, s.name, n(LECTURE_VIDEOS), n(SKILL_VIDEOS), last ? shortDate(isoOf(new Date(last))) : '', ...vids.map(([id]) => !v[id] ? '' : v[id].done ? '✓' : (v[id].pct || 0) + '%')]; });
  return { name: 'Videos', rows: [head, ...rows, [], ['', '✓ = watched (90% played) · % = how much played · blank = not started · only time the video actually played counts']], heads: [1],
    widths: w(36, 200, 110, 120, 110, ...vids.map(() => 90)) };
}
async function cohortExport() {
  if (S.exportBusy || !S.sheet) return;
  S.exportBusy = true; render();
  try {
    // The roster's Grades tab up to date first (it goes in the zip with the sheet); the export goes on if this can't.
    if (svPortalClass()) { try { await Sheets.syncGrades(S.cohortKey); } catch (e) { console.warn('Grades sync before export:', e.message); } }
    if (svPortalClass()) await Promise.all(students().map(s => svFetch(s.sid))); // (everyone's videos for the Videos tab)
    const out = await Sheets.exportCohort(S.cohortKey, exportTabs());
    if (out.zip) {
      const bin = atob(out.zip), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' })), a = document.createElement('a');
      a.href = url; a.download = out.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } else if (out.url && Store.configured) window.open(out.url, '_blank', 'noopener');
    await Store.set('cohorts/' + S.cohortKey, { docChecks: { ['final-' + slug(EXPORT_LINE)]: true }, exportedAt: Date.now() }); // (Remove from app needs this)
    toast((out.zip ? 'Downloaded ' : 'Saved ') + out.name + ' (Course Records + ' + out.sheets + ' sheet' + (out.sheets === 1 ? '' : 's') + '; a copy is in the Admin folder).'
      + (out.skipped && out.skipped.length ? ' Left out: ' + out.skipped.join(', ') + '.' : ''));
  } catch (e) { toast('Couldn’t export: ' + e.message + (/unknown request/i.test(e.message) ? ' (the Admin Apps Script needs its new version deployed)' : '')); }
  S.exportBusy = false; render();
}

// The buttons on Final Steps lines: Export, Make Former (until it is), Remove from app.
function finalLineBtn(x) {
  if (isExportLine(x.text)) return exportBtn('tiny');
  if (isFlipLine(x.text)) return cohortFormer() || !S.cohortKey ? '' : statusBtn(S.cohortKey, 'Former');
  if (isRemoveLine(x.text)) return S.cohortKey && !isTestCohort(S.cohortKey) && !(S.cohortDoc || {}).removedAt ? `<button class="btn tiny remove-btn" data-act="removeAsk">Remove from app</button>` : '';
  if (isCeuLine(x.text)) { const r = ((S.cohortDoc || {}).ceu || {}).ready;
    return S.cohortKey ? `${r ? `<span class="mci-made">List made ${esc(monthDay(isoOf(new Date(r.at))))}</span>` : ''}<button class="btn tiny" data-act="ceuOpen" title="Who gets CEU hours for what they taught, and the list for CEScanner">Open</button>` : ''; }
  if (isMciLine(x.text)) { const dr = ((S.cohortDoc || {}).mci || {}).draft;
    return S.cohortKey ? `${dr ? `<span class="mci-made">Draft made ${esc(monthDay(dr.at))}</span>` : ''}<button class="btn tiny mci-btn" data-act="mciOpen" title="Email the MCI rosters to VDH (a Gmail draft with the file attached)">${MAIL}Email</button>` : ''; }
  return '';
}

/* ---------- MCI rosters email (Finalize → Final Steps → Submit MCI rosters) ----------
   One file (the registrations + course roster, scanned together) goes in the cohort's Admin folder (Sheets.adminFile,
   kind "mci": replaces the last one); Make Gmail draft = a draft in your Gmail with it attached (Sheets.psychDraft, the
   same Code.gs piece as the NREMT email; your Gmail signature gets added as usual). cohorts/{key}.mci = { file, draft }.
   To / subject / message are saved for every cohort in meta/settings.mciEmail when a draft is made; {cohort} fills in. */
const isMciLine = t => /^submit mci rosters/i.test(String(t || '').trim());
const MCI_EMAIL = { to: 'eopstraining@vdh.virginia.gov', subject: '{cohort} – MCIM I Student Registrations & Course Roster',
  body: 'Hello,\n\nI have attached the Mass Casualty Incident Management I student registrations and course roster for our {cohort} EMT program. The education coordinator (EC) is Nicholas Brown.\n\nPlease let me know if you have any questions. Thank you so much for your assistance.' };
const mciSaved = () => ({ ...MCI_EMAIL, ...((S.settings || {}).mciEmail || {}) });
const mciVal = f => S.drafts['mci-' + f] ?? mciSaved()[f];
const mciFill = t => String(t || '').replace(/\{cohort\}/g, cname());
function mciModal() {
  const m = (S.cohortDoc || {}).mci || {}, f = m.file, busy = S.mciBusy;
  return `<div class="overlay" data-act="mciClose"><div class="modal confirm mci-modal" data-stop>
    <div class="modal-head"><h2>MCI Rosters Email</h2><button class="x big" data-act="mciClose" aria-label="Close">×</button></div>
    <div class="modal-body">
      <label class="field"><span>To</span><input id="mci-to" data-draft="mci-to" data-mci value="${esc(mciVal('to'))}" autocomplete="off"></label>
      <label class="field"><span>Subject <em class="muted">({cohort} = ${esc(cname())})</em></span><input id="mci-subject" data-draft="mci-subject" data-mci value="${esc(mciVal('subject'))}" autocomplete="off"></label>
      <label class="field"><span>Message <em class="muted">(your Gmail signature gets added)</em></span><textarea id="mci-body" data-draft="mci-body" data-mci rows="8">${esc(mciVal('body'))}</textarea></label>
      <div class="mci-file"><span class="mci-lbl">Attachment</span>
        ${f ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.name)} ↗</a>` : '<span class="muted">No file yet</span>'}
        <label class="btn tiny">${busy === 'file' ? 'Uploading…' : f ? 'Replace' : '+ Attach file'}<input type="file" id="mci-file" accept="application/pdf,image/*" hidden ${busy ? 'disabled' : ''}></label></div>
      ${m.draft ? `<p class="mci-done">Draft made ${esc(monthDay(m.draft.at))} · <a href="${esc(m.draft.url)}" target="_blank" rel="noopener">Open draft ↗</a></p>` : ''}
    </div>
    <div class="modal-foot"><button class="btn" data-act="mciClose">Close</button>
      <button class="btn primary" data-act="mciDraft" ${!f || busy ? 'disabled' : ''} title="${f ? '' : 'Attach the file first'}">${busy === 'draft' ? 'Making the draft…' : m.draft ? 'Make another draft' : 'Make Gmail draft'}</button></div>
  </div></div>`;
}
async function mciUpload(input) {
  const f = input.files[0]; input.value = '';
  if (!f || !S.cohortKey) return;
  if (f.size > 10 * 1024 * 1024) { toast('That file is over 10 MB.'); return; }
  const key = S.cohortKey; S.mciBusy = 'file'; render();
  try {
    const data = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = () => bad(fr.error); fr.readAsDataURL(f); });
    const out = await Sheets.adminFile(key, 'mci', { name: f.name, type: f.type, data });
    await Store.set('cohorts/' + key, { mci: { file: out.file } });
    toast('Saved in the ' + key + ' Admin folder.');
  } catch (e) { toast('Couldn’t upload: ' + e.message + (/unknown request/i.test(e.message) ? ' (the Admin Apps Script needs its new version deployed)' : '')); }
  S.mciBusy = null; render();
}
async function mciDraft() {
  const key = S.cohortKey, f = (((S.cohortDoc || {}).mci) || {}).file; if (!key || !f) return;
  const w = { to: mciVal('to').trim(), subject: mciVal('subject'), body: mciVal('body') };
  if (!w.to) { toast('Who’s it to?'); return; }
  S.mciBusy = 'draft'; render();
  try {
    const out = await Sheets.psychDraft(key, '', { to: w.to, subject: mciFill(w.subject), body: mciFill(w.body), fileIds: [f.id] });
    await Store.set('cohorts/' + key, { mci: { draft: { at: todayIso(), url: out.url } } });
    await Store.set('meta/settings', { mciEmail: w });
    toast('Draft made in your Gmail (Drafts) with the file attached.');
  } catch (e) { toast(e.message); }
  S.mciBusy = null; render();
}

/* ---------- Remove from app (Finalize → Final Steps, last line) ----------
   Only once the cohort's files were exported (cohorts/{key}.exportedAt, set by an Export) and it's Former. The most recent
   finished cohort gets a nudge to keep it until the next one finishes, but can still go. The Admin Apps Script saves
   "<cohort> app backup <date> (before removal).json" (Admin folder, or App Backups if that's gone; never trashed), clears
   cohorts/{key} and everything under it, and leaves a note (removedAt + where the backup is, and the "already added"
   marks so opening it never fills it with starter to-dos again). Sheets, Drive and the config row aren't touched. */
function newestFinished() { // no newer (real) cohort is Former yet
  const me = cohortRank(S.cohortKey);
  return me == null || !S.cohorts.some(c => c.key !== S.cohortKey && !isTestCohort(c.key) && /former/i.test(c.status || '') && (cohortRank(c.key) ?? -1) > me);
}
function removeModal() {
  const key = S.cohortKey, doc = S.cohortDoc || {}, typed = String(S.drafts['remove-name'] || '').trim();
  const shell = (title, body, foot) => `<div class="overlay" data-act="removeClose"><div class="modal confirm" data-stop>
    <div class="modal-head"><h2>${title}</h2><button class="x big" data-act="removeClose" aria-label="Close">×</button></div>
    <div class="modal-body">${body}</div><div class="modal-foot">${foot}</div></div></div>`;
  const ok = '<button class="btn primary" data-act="removeClose">OK</button>';
  if (S.removeBusy) return `<div class="overlay"><div class="modal confirm"><div class="modal-head"><h2>Removing ${esc(key)}…</h2></div>
    <div class="modal-body"><p class="muted">Saving the final backup, then clearing the app’s data. This can take a minute.</p></div></div></div>`;
  if (!doc.exportedAt) return shell('Export first', `<p>Export ${esc(key)}’s files first (the <b>Export cohort files</b> line), so there’s a copy of everything outside the app.</p>`, ok);
  if (!cohortFormer()) return shell('Make it Former first', `<p>Flip ${esc(key)} to Former first (the <b>Flip cohort to Former</b> line). Only a finished cohort can be removed.</p>`, ok);
  return shell(`Remove ${esc(key)} from the app?`, `
    ${newestFinished() ? `<p class="remove-nudge">${esc(key)} is your most recent finished cohort. It’s handy to keep it in the app until the next cohort finishes (for comparing, copying templates and looking things up). You can still remove it now if you’re done with it.</p>` : ''}
    <p>This clears everything the app keeps for ${esc(key)}: to-dos, notes, checklists, emails sent, rosters and signatures, students’ grades, warnings and monitoring notes, psychomotor results, Academy Week days and staffing.</p>
    <p><b>Saved first:</b> a final backup, “${esc(key)} app backup ${todayIso()} (before removal).json”, in its Admin folder (or Master Keys → Admin Templates → App Backups if that folder’s already gone from Drive). It’s never trashed.</p>
    <p><b>Not touched:</b> its Google Sheets and Drive folder, its row in the config sheet, and your exported zip (last exported ${esc(new Date(doc.exportedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}).</p>
    <p class="muted small">There’s no undo.</p>
    <label class="field"><span>Type <b>${esc(key)}</b> to confirm</span><input id="remove-name" data-draft="remove-name" value="${esc(S.drafts['remove-name'] || '')}" autocomplete="off"></label>`,
    `<button class="btn" data-act="removeClose">Cancel</button><button class="btn primary danger" data-act="removeGo" ${typed === key ? '' : 'disabled'}>Remove ${esc(key)}</button>`);
}
// A removed cohort's pages: a note at the top saying so.
function removedNote() {
  const r = S.cohortKey && (S.cohortDoc || {}).removedAt;
  if (!r) return '';
  const b = (S.cohortDoc || {}).removedBackup || {};
  return `<p class="removed-note">Removed from the app on ${esc(new Date(r).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}. Its final backup is ${b.url ? `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.name || 'in Drive')} ↗</a>` : ''}${b.where ? ' (in ' + esc(b.where) + ')' : ''}.</p>`;
}

/* ---------- A student's record (student page → Save record; Drop pop-up → Save their record now; Dropped & withdrawn
   list → Save record) ----------
   One PDF, "<Name> - Student Record (<date>).pdf" in the Admin folder (Sheets.saveStudentRecord turns this page into it).
   Everything the app has about them, incl. monitoring notes (only here, never in the cohort export); no sticky notes.
   After a drop their roster row is gone, so a record made then has only what the app keeps (grades, notes, warnings…). */
function studentRecordHtml(s, { drop = null, after = '' } = {}) {
  const e = v => esc(v == null ? '' : String(v)), c = cellsOf(s), doc = S.studentsDoc[s.sid] || {}, gd = doc.guardian || {}, p = emPerson(s), g = gradeOf(s);
  const info = cohortInfo(), yn = v => v === true || /^(true|yes)$/i.test(String(v)) ? 'Yes' : v === false || v == null || v === '' ? '–' : e(v);
  const fullDate = d => isIsoDate(d) ? parseIso(d).toLocaleDateString('en-US') : String(d || '');
  const md = d => isIsoDate(d) ? e(longDate(d)) : e(d || '–'), has = !after;
  const kv = rows => `<table class="kv">${rows.filter(Boolean).map(([k, v]) => `<tr><th>${e(k)}</th><td>${v === '' || v == null ? '–' : v}</td></tr>`).join('')}</table>`;
  const sec = (t, body) => `<h2>${t}</h2>${body}`;
  const r = psychRowOf(s), psy = st => { if (!r) return '–'; const v = psychNow(r, st), n = retestsOf(r, st); return v ? e(v) + (n ? ' (retest' + (n > 1 ? ' ' + n : '') + ')' : '') + (r[st] && r[st + 'Re'] ? ' · first try ' + e(r[st]) : '') : '–'; };
  const warns = S.warnings.filter(w => w.sid === s.sid).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const pcs = S.contacts.filter(x => x.sid === s.sid).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const w = doc.watch;
  // Lectures + skills videos (Spring 2027 on): counts, then each one they started (90% = watched; only played time counts).
  const vidRec = () => {
    const d = (S.svDocs || {})[S.cohortKey + '|' + s.sid], v = (d && d.v) || {};
    if (!d || d.failed) return '<p>Couldn’t load their video record.</p>';
    const n = list => list.filter(([id]) => v[id] && v[id].done).length;
    const rows = [...LECTURE_VIDEOS.map(([id, t, ch]) => [id, `Ch ${ch} ${t}`]), ...SKILL_VIDEOS.map(([id, t, ch]) => [id, `${t} (skills, Ch ${ch})`])].filter(([id]) => v[id]);
    return kv([['Lectures', `${n(LECTURE_VIDEOS)} of ${LECTURE_VIDEOS.length} watched`], ['Skills videos', `${n(SKILL_VIDEOS)} of ${SKILL_VIDEOS.length} watched`]])
      + (rows.length ? `<table class="list"><tr><th>Video</th><th>Status</th><th>Played</th><th>Last watched</th></tr>${rows.map(([id, t]) => { const x = v[id];
        return `<tr><td>${e(t)}</td><td>${x.done ? 'Watched' : e((x.pct || 0) + '%')}</td><td>${Math.round((x.secs || 0) / 60)} min</td><td>${x.last ? e(new Date(x.last).toLocaleDateString('en-US')) : '–'}</td></tr>`; }).join('')}</table>`
        : '<p>No videos started.</p>') + '<p class="sub">Only time a video actually played counts; 90% = watched.</p>';
  };
  // Sign-ins and the portal's Activity Log (since Dec 20 2026): a summary, then every row, newest first (Dec 22).
  const actRec = () => {
    const L = logsOf(s), la = lastActiveOf(s), when = ms => ms ? e(new Date(ms).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })) : '–';
    if (!L.ready) return '<p>Couldn’t load the portal logs.</p>';
    const ins = L.logins.filter(x => !x.reopen).sort((a, b) => b.at - a.at), act = L.act.slice().sort((a, b) => b.at - a.at);
    const devs = [...new Set(L.logins.map(x => x.device).filter(Boolean))].join(', ');
    return kv([['Last active', when(la.at)], ['Sign-ins', String(ins.length)], ['Last sign-in', when(ins[0] && ins[0].at)], ['Devices', e(devs || '–')]])
      + (ins.length ? `<p><b>Sign-ins</b></p><table class="list"><tr><th>When</th><th>Device</th><th>Stayed</th></tr>${ins.map(x => `<tr><td>${when(x.at)}</td><td>${e(x.device || '–')}</td><td>${x.mins == null || isNaN(x.mins) ? '–' : e(Math.round(x.mins) + ' min')}</td></tr>`).join('')}</table>` : '')
      + (act.length ? `<p><b>Activity</b></p><table class="list"><tr><th>When</th><th>Type</th><th>What</th></tr>${act.map(x => `<tr><td>${when(x.at)}</td><td>${e(x.type || '')}</td><td>${e(x.detail || '')}</td></tr>`).join('')}</table>` : '<p>No portal activity recorded.</p>');
  };
  const css = `body{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#1d2939;margin:0}h1{font-size:18pt;margin:0 0 2pt}
    .sub{color:#667085;margin:0 0 10pt}h2{font-size:12pt;color:#7d6558;border-bottom:1px solid #ddcfc5;margin:14pt 0 5pt;padding-bottom:2pt}
    table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:2.5pt 6pt 2.5pt 0}.kv th{width:34%;font-weight:normal;color:#667085}
    .list th{font-weight:bold;border-bottom:1px solid #ddcfc5}.list td{border-bottom:1px solid #f0e8e2}.note{background:#faf6f3;padding:5pt 7pt;margin:0 0 5pt;white-space:pre-wrap}
    .flag{background:#fdf0e6;border-left:3pt solid #e0702a;padding:5pt 7pt}`;
  const body = `<h1>${e(s.name)}</h1>
    <p class="sub">${e(S.cohortKey)} · Student Record · made ${e(new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }))}${drop ? ` · <b>${e(drop.kind)} ${e(fullDate(drop.date))}</b>` : ''}${after ? ` · ${e(after)}` : ''}</p>
    ${after ? `<p class="flag">Made after they came off the roster, so their roster items (paperwork, CPR, assignments, Academy Week, NREMT) aren’t here. A record saved before the drop has them.</p>` : ''}
    ${sec('Contact', kv([['Email', e(p.email || '–')], ['Phone', e(s.phone || '–')], ['Portal status', e(s.status || (after ? 'Blocked' : 'Active'))],
      s.minor || doc.minor ? ['Under 18', 'Yes'] : null, gd.name ? ['Parent/Guardian', e([gd.name, gd.relation, gd.email, gd.phone].filter(Boolean).join(' · '))] : null]))}
    ${sec('Enrollment &amp; payments', kv([['Orientation', p.orient ? md(p.orient) + (p.late ? ' · ' + e(p.time || '') + (p.makeup ? ' (make-up)' : ' (late enrollee)') : '') : '–'],
      ['VAOEMS Course No.', e(info.courseNos ? courseNoText(info.courseNos) : '–')],
      has ? ['Textbook', c[RC.book] ? 'Bought through us' + (p.bookCode ? ' · code ' + e(p.bookCode) + (bookIssued(s, p) ? ' (issued ' + e(bookIssued(s, p)) + ')' : '') : ' · no code yet') : 'Not through us'] : p.bookCode ? ['Book code', e(p.bookCode)] : null,
      ['Deposit', e(usd(DEPOSIT))],
      has ? ['Next installment', e(usd(p.payAmt)) + (p.next ? ' · due ' + e(fullDate(p.next)) : '') + ' · ' + (p.paidNext ? 'paid' : 'not paid')] : null,
      has ? ['Final installment', e(usd(p.payAmt)) + (p.final ? ' · due ' + e(fullDate(p.final)) : '') + ' · ' + (p.paidFinal ? 'paid' : 'not paid')] : null,
      p.disc ? ['Discount', e(usd(p.disc) + ' off each installment' + (p.discNote ? ' · ' + p.discNote : ''))] : null]))}
    ${has ? sec('Paperwork &amp; assignments', `<table class="list"><tr><th>Item</th><th>Done</th></tr>${assignList().map(([L, label]) => `<tr><td>${e(label)}</td><td>${L === 'pw' ? e((assignDone(s, L) ? 'Submitted · ' : '') + (s.contacts || 0) + ' of ' + CONTACTS_DONE + ' patient contacts') : L === 'qz:ride' ? (assignDone(s, L) ? 'Passed' : 'Not yet') : L === 'qz:sheet' ? e(sheetText(s)) : L === RC.sched ? e(c[L] || '–') : yn(c[L])}</td></tr>`).join('')}
      <tr><td>CPR</td><td>${c[RC.cpr] ? 'Card uploaded' : c[RC.cprSign] ? 'Class ' + e(c[RC.cprSign]) : '–'}</td></tr><tr><td>Clinical Clearance</td><td>${isCleared(s) ? 'Cleared' : 'Not cleared (' + clearDone(s) + ' of ' + clearItems().length + ')'}</td></tr></table>`) : ''}
    ${sec('Grades', kv([['Coursework', e(gradeNum(g.coursework))], ['Final exam', e(gradeNum(g.final))], g.retake != null ? ['Final retake', e(gradeNum(g.retake))] : null,
      ['Course grade', '<b>' + e(gradeNum(g.shown)) + '</b>' + (g.override != null ? ' (typed from JBL)' : '')]]))}
    ${has ? sec('Academy Week &amp; exams', kv([['Academy Week', s.out ? e(outLabel(s)) : 'Attending'], ['Skills', (s.skill === 'behind' ? 'Behind' : 'On track') + ((s.behind || []).length ? ' · ' + e(s.behind.join(', ')) : '') + ' · all signed off: ' + yn(c[RC.skills])],
      ['Psychomotor Medical', psy('med')], ['Psychomotor Trauma', psy('trauma')], ['Psychomotor Exam', yn(c[RC.psych])], r && r.notes ? ['Psychomotor notes', e(r.notes)] : null,
      ['Last Class Paperwork', yn(c[RC.lcp])], ['VAOEMS disposition', yn(c[RC.vaoems])], ['NREMT disposition', yn(c[RC.nremtDispo])],
      ['NREMT attempts', [RC.n1, RC.n2, RC.n3].map((L, i) => c[L] ? ['1st', '2nd', '3rd'][i] + ': ' + e(c[L]) : '').filter(Boolean).join(' · ') || '–']])) : ''}
    ${svPortalClass() ? sec('Videos watched in the Student Portal', vidRec()) : ''}
    ${sec('Student Portal activity', actRec())}
    ${pcs.length ? sec('Patient contact notes', `<table class="list"><tr><th>Date</th><th>Contact</th><th>Fixes</th><th>Fixed</th></tr>${pcs.map(x => `<tr><td>${e(fullDate(x.date))}</td><td>${x.num === 'all' ? 'All contacts' : '#' + e(x.num)}</td><td>${e(x.fix || 'No fixes needed')}</td><td>${x.fix ? (x.fixed ? 'Yes' : 'No') : ''}</td></tr>`).join('')}</table>`) : ''}
    ${sec('Warnings &amp; conduct', warns.length ? `<table class="list"><tr><th>Date</th><th>Type</th><th>Note</th></tr>${warns.map(x => `<tr><td>${e(fullDate(x.date))}</td><td>${e(x.type)}</td><td>${e(x.note || '')}</td></tr>`).join('')}</table>` : '<p>Nothing recorded.</p>')}
    ${w && (w.on || w.why) ? sec('Monitoring', `<p class="note">${w.on ? 'Being monitored' : 'Was monitored'}${w.why ? ': ' + e(w.why) : ''}</p>`) : ''}
    ${c[RC.notes] || s.note || doc.note ? sec('Notes', (c[RC.notes] ? `<p class="note"><b>Sheet:</b> ${e(c[RC.notes])}</p>` : '') + ((s.note || doc.note) ? `<p class="note"><b>App:</b> ${e(s.note || doc.note)}</p>` : '')) : ''}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(s.name)} - Student Record</title><style>${css}</style></head><body>${body}</body></html>`;
}
// Student page / dropped list: save it now. sid: on the roster; name: off it (the dropped list).
async function saveRecord(sid, name) {
  if (S.recordBusy) return;
  let s = sid ? studentBySid(sid) : null, after = '';
  if (!s && name) { const id = slug(name), doc = S.studentsDoc[id] || {}; s = { sid: id, name, cells: {}, contacts: 0, status: 'Blocked', minor: !!doc.minor, note: doc.note || '', behind: [] }; after = 'off the roster'; }
  if (!s) return;
  S.recordBusy = s.sid; render();
  try {
    await svFetch(s.sid); await logsReady(s);
    const out = await Sheets.saveStudentRecord(S.cohortKey, s.name, studentRecordHtml(s, { after }));
    toast('Saved ' + out.name + ' in the Admin folder.');
  } catch (e) { toast('Couldn’t save their record: ' + e.message + (/unknown request/i.test(e.message) ? ' (the Admin Apps Script needs its new version deployed)' : '')); }
  S.recordBusy = null; render();
}

/* ---------- Binder covers (from a "binder cover" to-do) ---------- */
// One page per attending student: first name, last name bigger under it, laptop logo.
function coverName(name) {
  const nick = (name.match(/\(([^)]+)\)/) || [])[1];
  const clean = name.replace(/\s*\([^)]*\)/g, '').trim();
  let first, last;
  if (clean.includes(',')) { [last, first] = clean.split(',').map(x => x.trim()); }
  else { const w = clean.split(/\s+/); last = w.pop(); first = w.join(' '); }
  return { first: nick || first, last };
}
// Shrink a long name so it stays on one line (about 7.5 inches across).
const fitPt = (text, base) => Math.min(base, Math.floor(540 / (Math.max(1, text.length) * 0.6)));
function coverHtml(s) {
  const { first, last } = coverName(s.name);
  return `<section class="b-page">
    <p class="b-first" style="font-size:${fitPt(first, 36)}pt">${esc(first)}</p>
    <p class="b-last" style="font-size:${fitPt(last, 66)}pt">${esc(last)}</p>
    <img class="b-logo" src="logo-full.png" alt="Elevate EMS">
  </section>`;
}
function binderModal() {
  const list = students(), count = list.filter(s => !s.out).length;
  return `<div class="overlay" data-act="binderClose"><div class="modal binder" data-stop>
    <div class="modal-head"><h2>Binder Covers</h2><button class="x big" data-act="binderClose" aria-label="Close">×</button></div>
    <div class="modal-body">
      <p class="muted small">Uncheck anyone who isn’t coming to academy week. They stay on the roster (the sheet isn’t changed), but they’re left off the covers, squads and counts.</p>
      <div class="binder-list">${list.map(s => `<label class="${s.out ? 'off' : ''}">${circle(!s.out, `data-act="attend" data-sid="${s.sid}"`)}<span>${nmH(s.name)}</span></label>`).join('')}</div>
    </div>
    <div class="modal-foot"><span class="muted small">${count} cover${count === 1 ? '' : 's'}, one page each</span>
      <button class="btn primary" data-act="binderPrint" ${count ? '' : 'disabled'}>Print ${count} cover${count === 1 ? '' : 's'}</button></div>
  </div></div>`;
}
// What goes in each binder: a plain list, opened from the icon on a "Prepare binders" to-do.
function binderListModal() {
  return `<div class="overlay" data-act="binderListClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Binder Paperwork</h2><button class="x big" data-act="binderListClose" aria-label="Close">×</button></div>
    <div class="modal-body"><ul class="plain-list">${cfg().packet.filter(x => x.copies).map(x => `<li>${esc(packetLine(x))}</li>`).join('')}</ul></div>
    <div class="modal-foot"><span class="muted small">Change the counts in Settings → Templates → Prep.</span></div>
  </div></div>`;
}

// + New cohort (cohort menu): the Admin script adds it to the config sheet and makes its folder and sheets (provisionCohort_).
function newCohortModal() {
  const nc = S.newCohort;
  return `<div class="overlay" data-act="newCohortClose"><div class="modal small-modal cf-modal" data-stop>
    <div class="modal-head"><h2 class="cf-title">New Cohort<button class="i-btn${nc.info ? ' on' : ''}" data-act="newCohortInfo" aria-label="About new cohorts" aria-expanded="${nc.info ? 'true' : 'false'}">i</button></h2>${nc.busy ? '' : '<button class="x big" data-act="newCohortClose" aria-label="Close">×</button>'}</div>
    <div class="modal-body pad-top" data-keep-scroll="newCohort">
      <label class="field">Type it the way you would in the config sheet
        <input id="newCohortIn" data-draft="newCohort" data-add="newcohort" placeholder="e.g. Spring 2026" value="${esc(S.drafts.newCohort || '')}" ${nc.busy ? 'disabled' : ''} autocomplete="off"></label>
      ${nc.info ? `<div class="cf-info-pop">
        <p>This adds it to the config sheet and makes its folder, Clinical Agreements, Clinical Tracking and Student Roster sheets. It starts as <b>Upcoming</b>: students on its roster can sign in to Getting Started, and the full Student Portal opens at the start of their orientation.</p>
        <p>Course details are optional. They go into the new cohort’s sheet, and you can fill them in later on the Course page.</p></div>` : ''}
      <p class="muted small cf-note">Season and Year set the pricing, the late-enrollment wording and the order. The display name is what students and partners see (you can change it later).</p>
      ${nameFields('nc-', nc)}
      <p class="mini-head cf-divider">Course details</p>
      ${courseFields('nc-', nc)}
      ${nc.err ? `<div class="alert">${esc(nc.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${nc.busy ? '<span class="muted small">Making the folder and sheets… this can take up to a minute.</span>' : ''}
      <button class="btn primary" data-act="newCohortCreate" ${nc.busy ? 'disabled' : ''}>${nc.busy ? 'Creating…' : 'Create cohort'}</button></div>
  </div></div>`;
}

// Season, Year and Display name (top of New Cohort and Edit Course Details). Saved in meta/cohorts, not the sheet.
function nameFields(prefix, form) {
  const dis = form.busy ? 'disabled' : '', v = k => esc(S.drafts[prefix + k] || '');
  return `<div class="course-fields">
    <div class="cf-row"><span>Season</span><div class="cf-date-time"><select id="${prefix}season" data-draft="${prefix}season" ${dis}>${prefix === 'nc-' ? '<option value="">From the name</option>' : ''}${COHORT_SEASONS.map(x => `<option ${S.drafts[prefix + 'season'] === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <input id="${prefix}year" class="cf-time" data-draft="${prefix}year" value="${v('year')}" placeholder="Year" inputmode="numeric" maxlength="4" aria-label="Year" autocomplete="off" ${dis}></div></div>
    <div class="cf-row"><span>Display name</span><input id="${prefix}display" data-draft="${prefix}display" value="${v('display')}" placeholder="Optional: only for a custom cohort name" autocomplete="off" ${dis}></div>
  </div>`;
}
// (season '' = "From the name": New Cohort guesses it when you create it)
const nameValues = prefix => ({ season: COHORT_SEASONS.includes(S.drafts[prefix + 'season']) ? S.drafts[prefix + 'season'] : '',
  year: String(S.drafts[prefix + 'year'] || '').replace(/\D/g, '').slice(0, 4), display: String(S.drafts[prefix + 'display'] || '').replace(/\s+/g, ' ').trim() });

// Course details: the cohort sheet's settings box (AG5:AG34), typed here instead of in the sheet.
// prefix = 'ie-' (Course Details pencil) or 'nc-' (New Cohort); form.reviews = review dates (yyyy-MM-dd).
// courseNos: the VAOEMS course # (AF4), and " / " the late one (AG4) when the state assigns a second.
// Kept as plain numbers in the sheet; shown with a # in front of each: "#242999 / #8375636".
const plainCourseNos = v => String(v || '').split('/').map(x => x.replace(/#/g, '').trim()).filter(Boolean).join(' / ');
const courseNoText = v => plainCourseNos(v).split(' / ').filter(Boolean).map(x => '#' + x).join(' / ');
// VAOEMS PINs (Dec 22): one per course #, for Bella and Nick only. Kept in vaoemsPins/{cohort} (the database's
// staff-only default: no helper, student or partner rule reaches it), never in the sheet, exports, emails or the portal.
const pinsOf = key => ((S.pins || {})[key]) || null;
async function pinsLoad(key) {
  if (!key || amHelper()) return {};
  S.pins = S.pins || {};
  if (S.pins[key]) return S.pins[key];
  try { S.pins[key] = (await Store.get('vaoemsPins/' + key)) || {}; } catch { S.pins[key] = {}; }
  return S.pins[key];
}
const pinValues = prefix => ({ pin1: String(S.drafts[prefix + 'pin1'] || '').trim(), pin2: String(S.drafts[prefix + 'pin2'] || '').trim() });
// Course Details: "#01056 · PIN 4821 / #01057 · PIN 1190" (one line).
function courseNoPinText(v, key) {
  const p = pinsOf(key);
  if (p === null && !amHelper()) pinsLoad(key).then(() => render());
  return plainCourseNos(v).split(' / ').filter(Boolean).map((x, i) => { const pin = p && p['pin' + (i + 1)]; return '#' + esc(x) + (pin ? ' · PIN ' + esc(pin) : ''); }).join(' / ');
}
const COURSE_FIELDS = [['firstDay', 'Orientation', 'date'], ['cpr', 'Full CPR course', 'date'], ['academyStart', 'Academy Week start', 'date'],
  ['jbl', 'JBL course code', 'text'], ['meet', 'Google Meet link', 'text'], ['courseNos', 'VAOEMS Course No.', 'text']];
function courseFields(prefix, form) {
  const dis = form.busy ? 'disabled' : '';
  // (the same order as the Course Details box: course #, orientation, review sessions, CPR, Academy Week, then links)
  const timeFor = { firstDay: ['orientTime', '11:00 AM'], cpr: ['cprTime', 'e.g. 10:00 AM – 2:00 PM'] };
  const tIn = k => { const [tk, ph] = timeFor[k]; return `<input id="${prefix + tk}" class="cf-time" data-draft="${prefix + tk}" value="${esc(S.drafts[prefix + tk] || '')}" placeholder="${ph}" aria-label="${k === 'cpr' ? 'CPR class time' : 'Orientation time'}" autocomplete="off" ${dis}>`; };
  const field = ([k, label, type]) => `<div class="cf-row"><span>${label}</span>${type === 'date' && timeFor[k]
      ? `<div class="cf-date-time">${datePicker(prefix + k, { optional: true, title: label })}${tIn(k)}</div>`
      : type === 'date'
      ? `<div class="cf-date-time">${datePicker(prefix + k, { optional: true, title: label })}</div>`
      : `<input id="${prefix + k}" data-draft="${prefix + k}" value="${esc(S.drafts[prefix + k] || '')}" placeholder="${k === 'meet' ? 'meet.google.com/…' : k === 'courseNos' ? 'e.g. 242999 (late one: 242999 / 8375636)' : ''}" autocomplete="off" ${dis}>`}</div>`;
  const one = k => field(COURSE_FIELDS.find(([x]) => x === k));
  const inp = (k, ph) => `<input id="${prefix + k}" data-draft="${prefix + k}" value="${esc(S.drafts[prefix + k] || '')}" placeholder="${ph}" autocomplete="off" ${dis}>`;
  return `<div class="course-fields">
    <div class="cf-row"><span>VAOEMS Course No.</span><div class="cf-pair">${inp('courseNo1', 'Course No.')}${inp('pin1', 'PIN')}</div></div>
    <div class="cf-row cf-row2"><span>2nd VAOEMS Course</span><div class="cf-pair">${inp('courseNo2', 'If applicable')}${inp('pin2', 'PIN')}</div></div>
    ${one('firstDay')}
    <div class="cf-row cf-top"><span>Review sessions</span><div class="rev-dates">
      ${datePicker(prefix + 'rev-new', { optional: true, empty: '+ add a date' })}
      ${form.reviews.map(iso => `<span class="name-chip">${shortDate(iso)}<button class="x" data-act="revDel" data-f="${prefix}" data-iso="${iso}" aria-label="Remove">×</button></span>`).join('')}</div></div>
    ${['cpr', 'academyStart'].map(one).join('')}
    <div class="cf-row"><span>Academy Week location</span><input id="${prefix}awLocation" data-draft="${prefix}awLocation" value="${esc(S.drafts[prefix + 'awLocation'] || '')}" placeholder="Name and address" autocomplete="off" ${dis}></div>
    <div class="cf-row cf-top"><span>Academy Week instructions</span><textarea id="${prefix}awInfo" class="cf-info" data-draft="${prefix}awInfo" rows="2" placeholder="How to get in on the first morning" ${dis}>${esc(S.drafts[prefix + 'awInfo'] || '')}</textarea></div>
    ${['meet', 'jbl'].map(one).join('')}
  </div>`;
}
const courseForm = prefix => prefix === 'ie-' ? S.infoEdit : S.newCohort;
// What's been typed, as the sheet wants it (blank = clear / TBD).
function courseValues(prefix) {
  const out = {};
  COURSE_FIELDS.forEach(([k]) => { out[k] = String(S.drafts[prefix + k] || '').trim(); });
  // (Dec 22: two boxes, the course # and a second one if the state assigns it; the sheet keeps "first / second", plain numbers)
  out.courseNos = plainCourseNos(['courseNo1', 'courseNo2'].map(k => String(S.drafts[prefix + k] || '').trim()).filter(Boolean).join(' / '));
  out.reviews = [...courseForm(prefix).reviews];
  return out;
}
const clearCourseDrafts = prefix => { COURSE_FIELDS.forEach(([k]) => delete S.drafts[prefix + k]); ['courseNo1', 'courseNo2', 'pin1', 'pin2'].forEach(k => delete S.drafts[prefix + k]); EXTRA_KEYS.forEach(k => delete S.drafts[prefix + k]);
  ['season', 'year', 'display'].forEach(k => delete S.drafts[prefix + k]); };
const fillExtraDrafts = (prefix, doc) => { const x = courseExtra(doc); EXTRA_KEYS.forEach(k => { S.drafts[prefix + k] = x[k] || ''; }); };
// What's typed in the four app-kept boxes (a cleared orientation time goes back to 11:00 AM).
const extraValues = prefix => Object.fromEntries(EXTRA_KEYS.map(k => [k, String(S.drafts[prefix + k] ?? '').trim()]));

function infoEditModal() {
  const f = S.infoEdit;
  return `<div class="overlay" data-act="infoEditClose"><div class="modal small-modal cf-modal" data-stop>
    <div class="modal-head"><h2>Edit Course Details</h2>${f.busy ? '' : '<button class="x big" data-act="infoEditClose" aria-label="Close">×</button>'}</div>
    <div class="modal-body pad-top" data-keep-scroll="infoEdit">
      ${nameFields('ie-', f)}
      <p class="mini-head cf-divider">Course details</p>
      ${courseFields('ie-', f)}
      ${f.err ? `<div class="alert">${esc(f.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${f.busy ? '<span class="muted small">Saving to the sheet…</span>' : ''}
      <button class="btn primary" data-act="infoEditSave" ${f.busy ? 'disabled' : ''}>${f.busy ? 'Saving…' : 'Save to the sheet'}</button></div>
  </div></div>`;
}
// The sheet answered with its settings box: show it here and keep the Day pages' dates in step.
function applyInfo(info) {
  if (!info || !S.sheet) return;
  S.sheet = { ...S.sheet, info, academyStart: isIsoDate(info.academyStart) ? info.academyStart : '' };
  sheetCopy(S.cohortKey, S.sheet);
}

async function printBinders() {
  const root = document.getElementById('print-root');
  root.innerHTML = attending().map(coverHtml).join('');
  const img = root.querySelector('img');
  if (img && !img.complete) await new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 3000); }); // the logo has to be loaded before printing
  window.print();
}

/* ---------- Bag check ---------- */
const bagState = (n, b) => ((S.days[n] && S.days[n].bags) || {})[b] || {};
function bagDone(n, b) {
  const st = bagState(n, b);
  return bagSections().every(sec => sec.items.every(it => !bagCarries(it, b) || st[it.id]));
}
function bagsAllDone(n) { const u = bagsInUse(); return u.length > 0 && u.every(b => bagDone(n, b)); }

function bagModal() {
  const n = S.bagOpen;
  const inUse = bagsInUse();
  const tab = inUse.includes(S.bagTab) ? S.bagTab : inUse[0];
  const st = tab ? bagState(n, tab) : {};
  const all = Array.from({ length: cfg().bagCount }, (_, i) => i + 1);
  return `<div class="overlay" data-act="closeBag"><div class="modal" data-stop>
    <div class="modal-head">
      <h2>Bag Check · ${dayName(n)}</h2>
      <button class="x big" data-act="closeBag" aria-label="Close">×</button>
    </div>
    <div class="bags-in-use"><span>Bags in use for ${esc(cname())}:</span>
      ${all.map(b => `<button class="chip ${inUse.includes(b) ? 'on' : ''}" data-act="toggleBagUse" data-b="${b}">Bag ${b}</button>`).join('')}</div>
    ${inUse.length ? `<div class="bag-tabs">${inUse.map(b => `<button class="bag-tab ${b === tab ? 'on' : ''}" data-act="bagTab" data-b="${b}">Bag ${b}${bagDone(n, b) ? ' ✓' : ''}</button>`).join('')}</div>
    <div class="modal-body" data-keep-scroll="bag">
      ${bagSections().map(sec => {
        const items = sec.items.filter(it => bagCarries(it, tab));
        if (!items.length) return '';
        return `<h3>${esc(sec.name)}</h3><div class="bag-items">${items.map(it => {
          const v = st[it.id];
          return `<div class="bag-item ${v || ''}"><span>${esc(it.name)}</span><div class="seg">
            ${['ok', 'low', 'missing'].map(s => `<button class="${v === s ? 'on ' + s : ''}" data-act="bagItem" data-b="${tab}" data-id="${it.id}" data-s="${s}">${s === 'ok' ? '✓ OK' : s === 'low' ? 'Low' : 'Missing'}</button>`).join('')}
          </div></div>`;
        }).join('')}</div>`;
      }).join('')}
    </div>
    <div class="modal-foot"><button class="btn" data-act="restOk" data-b="${tab}">Mark the rest of Bag ${tab} OK</button><span class="muted small">Low and Missing go on the shopping list.</span><button class="btn primary" data-act="closeBag">Done</button></div>`
    : '<p class="muted pad">Pick which bags you’re using above.</p>'}
  </div></div>`;
}

async function setBagItem(n, b, it, s) {
  const cur = bagState(n, b)[it.id];
  const next = cur === s ? null : s;
  await Store.set(P('days/' + n), { bags: { [b]: { [it.id]: next } } });
  const auto = 'bag' + b + '-' + it.id;
  const existing = S.shopping.find(x => x.auto === auto && !x.bought);
  if (next === 'low' || next === 'missing') {
    const text = `${it.name} (Bag ${b}, ${next})`;
    if (existing) { if (existing.text !== text) await Store.set('shopping/' + existing.id, { text }); }
    else await Store.add('shopping', { text, bought: false, auto, created: Date.now() });
  } else if (existing) {
    await Store.del('shopping/' + existing.id);
  }
}

/* ---------- Students ---------- */
/* ---------- Peer Evaluations (eval.html) ----------
   Each answer rates everyone in one squad (including the person filling it out; which one that is isn't known).
   Per student: how many ratings, the average of each (0-5), and how many 0s ("Serious concern": flagged red). */
const PEER_KEYS = [['pro', 'Professionalism'], ['team', 'Teamwork'], ['skills', 'Skills'], ['safety', 'Safety']];
function peerStats() {
  const out = {};
  (S.evals || []).filter(e => e.kind === 'peer').forEach(e => (e.people || []).forEach(p => {
    const o = out[p.id] = out[p.id] || { n: 0, sum: {}, zeros: {}, days: [], rows: [] };
    o.n++;
    o.rows.push(Object.fromEntries(PEER_KEYS.map(([k]) => [k, Number(p[k]) || 0])));
    if (!o.days.includes(e.day)) o.days.push(e.day);
    PEER_KEYS.forEach(([k]) => { const v = Number(p[k]) || 0; o.sum[k] = (o.sum[k] || 0) + v; if (v === 0) o.zeros[k] = (o.zeros[k] || 0) + 1; });
  }));
  Object.values(out).forEach(o => {
    o.avg = Object.fromEntries(PEER_KEYS.map(([k]) => [k, o.sum[k] / o.n]));
    o.overall = PEER_KEYS.reduce((t, [k]) => t + o.avg[k], 0) / PEER_KEYS.length;
    o.zeroCount = Object.values(o.zeros).reduce((a, b) => a + b, 0);
  });
  return out;
}
// Student Feedback's course questions (the same wording as eval.html).
const FB_PROGRAM = ['The course was well organized and the expectations were clear.', 'Materials and class time prepared me for testing and for the field.', 'I would recommend this program to a future student.'];
const FB_AW = ['Stations were well run and I got enough hands-on repetitions.', 'Scenarios were realistic and equipment was ready to use.', 'I left academy week more confident and competent than I arrived.'];
// The cohort's course feedback: each question's average, both sections' averages, and the written answers.
// Nick's and Bella's ratings in a set of Student Feedback answers: { Nick: { n, avg: { knowledge… }, comments: [{ text, day }] }, Bella: … }
function ownersFeedback(list) {
  const out = {};
  FB_OWNERS.forEach(o => {
    const r = { n: 0, sum: {}, cnt: {}, comments: [] }, score = v => { const n = Number(v); return n >= 1 && n <= 5 ? n : null; };
    list.forEach(e => (e.instructors || []).filter(x => o.names.includes(fbBare(x.id))).forEach(x => {
      if (String(x.feedback || '').trim()) r.comments.push({ text: x.feedback, day: e.day, key: e.key, id: e.id });
      if (!FB_KEYS.some(([k]) => score(x[k]) != null)) return; // (ratings are optional: only the ones given count)
      r.n++; FB_KEYS.forEach(([k]) => { const v = score(x[k]); if (v != null) { r.sum[k] = (r.sum[k] || 0) + v; r.cnt[k] = (r.cnt[k] || 0) + 1; } });
    }));
    if (r.n) r.avg = Object.fromEntries(FB_KEYS.map(([k]) => [k, r.cnt[k] ? r.sum[k] / r.cnt[k] : null]));
    out[o.who] = r;
  });
  return out;
}
function courseFeedback(evals = S.evals) {
  const list = (evals || []).filter(e => e.kind === 'feedback');
  const avgOf = (key, i) => { const v = list.map(e => Number((e[key] || [])[i])).filter(x => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const section = key => { const q = [0, 1, 2].map(i => avgOf(key, i)).filter(x => x != null); return q.length ? q.reduce((a, b) => a + b, 0) / q.length : null; };
  const said = k => list.filter(e => String(e[k] || '').trim()).sort((a, b) => String(a.at).localeCompare(String(b.at))).map(e => ({ text: e[k], day: e.day, id: e.id, f: k }));
  return { n: list.length, program: section('program'), aw: section('aw'), q: { program: [0, 1, 2].map(i => avgOf('program', i)), aw: [0, 1, 2].map(i => avgOf('aw', i)) },
    worked: said('worked'), criticism: said('criticism'), owners: ownersFeedback(list) };
}
const peerCell = st => st ? `<span class="peer-avg">${st.overall.toFixed(1)}</span>${st.zeroCount ? ` <span class="peer-flag" title="Rated 0 (Serious concern) ${st.zeroCount === 1 ? 'once' : st.zeroCount + ' times'}">⚑ 0</span>` : ''}` : '<span class="muted">–</span>';

// Save PDFs (under the feedback on the Students page): both feedback PDFs into Admin - <cohort>, made by the Admin script
// (which also saves them on its own at 7 PM the day answers come in). When they were last saved, and links to open them.
function fbPdfRow() {
  const f = (S.cohortDoc && S.cohortDoc.feedbackPdfs) || null;
  const when = f && f.at ? new Date(f.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const link = (x, l) => x && x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${l}</a>` : '';
  const links = f ? [link(f.peer, 'Peer Evaluations'), link(f.feedback, 'Instructor &amp; Course Feedback')].filter(Boolean).join(' · ') : '';
  return `<div class="fb-pdf-row"><span class="muted small">${f ? `Saved ${when}${f.by === 'auto' ? ' (on its own)' : ''}${links ? ' · ' + links : ''}` : 'PDFs save to the Admin folder on their own at 7 PM the day answers come in.'}</span>
    <button class="btn tiny" data-act="fbPdfSave" ${S.fbPdfBusy ? 'disabled' : ''}>${S.fbPdfBusy ? 'Saving…' : f ? 'Save PDFs again' : 'Save PDFs'}</button></div>`;
}
/* ---------- Psychomotor exam (the cohort sheet's "Psychotor Exam" tab, S.sheet.psych) ----------
   Medical, Retest, Trauma, Retest (Testing / Pass / Fail) and Notes per row; read and written there (Sheets.setPsych).
   One person tests at a time per station. How many Medical and Trauma stations are running (1-3 each, separate rooms):
   cohort doc psychCounts = { med, trauma } (older cohorts: psychTrauma = trauma). Which station each tester is at,
   app only: psychMedStations / psychStations (trauma) = { row: 1 | 2 | 3 }.
   Both stations passed (or their retests) sets the roster's Psychomotor Exam (V) to Pass; it can still be changed by hand.
   Attempts (syllabus: 3 per station = the first try + 2 retests): the sheet has one Retest box per station, so the app
   counts retests itself, app only: cohort doc psychRetests = { row: { med, trauma } } (1 | 2). A retest starts when the
   Retest box goes to Testing after a Fail; a 4th attempt is refused. */
const psychRows = () => (S.sheet && S.sheet.psych && S.sheet.psych.rows) || [];
const psychRowOf = s => psychRows().find(r => r.name.trim().toLowerCase() === s.name.trim().toLowerCase()) || psychRows().find(r => slug(r.name) === s.sid);
const psychNow = (r, k) => (r[k + 'Re'] || r[k] || ''); // the retest once it's filled in, otherwise the first try
const psychMark = v => /^pass$/i.test(v) ? '<span class="psy pass">Pass</span>' : /^fail$/i.test(v) ? '<span class="psy fail">Fail</span>' : /^testing$/i.test(v) ? '<span class="psy testing">Testing</span>' : '<span class="r-no">–</span>';
const PSY_MAX = 3, PSY_LABEL = { med: 'Medical', trauma: 'Trauma' };
const stationCount = st => { const cd = S.cohortDoc || {}, n = Number((cd.psychCounts || {})[st] || (st === 'trauma' ? cd.psychTrauma : 0) || 1); return Math.min(PSY_MAX, Math.max(1, n)); };
const stationKey = st => st === 'med' ? 'psychMedStations' : 'psychStations';
// The station picked for them (0: none yet, e.g. not picked ahead of time), and the one they're at (1 if none picked).
const stationSet = (r, st = 'trauma') => { const n = Number(((S.cohortDoc || {})[stationKey(st)] || {})[r.row]); return n >= 1 && n <= stationCount(st) ? n : 0; };
const stationOf = (r, st = 'trauma') => stationSet(r, st) || 1;
const isTesting = (r, k) => /^testing$/i.test(r[k] || '') || /^testing$/i.test(r[k + 'Re'] || '');
const PSY_RETESTS = 2; // 3 attempts in all
const retestsOf = (r, st) => Math.min(PSY_RETESTS, Math.max(Number((r.priv ? (candOf(r).retests || {}) : (((S.cohortDoc || {}).psychRetests || {})[r.row] || {}))[st]) || 0, r[st + 'Re'] ? 1 : 0));
// Private psychomotor exams (privatePsych/{id}, no cohort): a row-like object whose results live in that document.
const privRow = id => { const c = (S.privPsych || {})[id]; return c ? { priv: true, id, row: 'p:' + id, name: c.name || id, med: c.med || '', medRe: c.medRe || '', trauma: c.trauma || '', traumaRe: c.traumaRe || '', notes: c.notes || '' } : null; };
// A pop-up's row from data-row: a number (the cohort's Psychomotor Exam tab) or "p:<id>" (a private exam).
const candRow = v => /^p:/.test(String(v)) ? privRow(String(v).slice(2)) : psychRows().find(x => x.row === Number(v));
// One station's result for the Academy Week view: Testing / Retesting / Retesting (final), Pass / Fail with which retest under it.
function psyLabel(r, st, { inline = false, plain = false } = {}) { // (plain: just Pass / Fail, no retest note: the table columns)
  const v = psychNow(r, st), n = retestsOf(r, st);
  if (!v) return '<span class="r-no">–</span>';
  const sub = t => t && !plain ? (inline ? ` <span class="psy-sub">(${t})</span>` : `<span class="psy-sub">${t}</span>`) : '';
  if (/^testing$/i.test(v)) return `<span class="psy testing">${!n ? 'Testing' : n === 1 ? 'Retesting' : 'Retesting (final)'}</span>`;
  if (/^pass$/i.test(v)) return psychMark(v) + sub(n === 1 ? 'retest' : n === 2 ? 'retest 2' : '');
  if (/^fail$/i.test(v)) return psychMark(v) + sub(n === PSY_RETESTS ? 'no attempts left' : n === 1 ? 'retest' : '');
  return psychMark(v);
}
const shortName = n => { const [last, first = ''] = String(n).split(','); return (first.trim().split(/\s+/)[0] || '') + (first ? ' ' : '') + last.trim(); };
async function setPsych(row, cells, station) {
  if (/^p:/.test(String(row))) return setPrivPsych(candRow(row), cells);
  const r = psychRows().find(x => x.row === row); if (!r) return;
  const retest = {}; // a retest starting: { med | trauma: its number }
  for (const [k, v] of Object.entries(cells)) {
    if (!/^testing$/i.test(v)) continue;
    const st = k.startsWith('med') ? 'med' : 'trauma';
    if (k.endsWith('Re') && /^fail$/i.test(psychNow(r, st))) {
      const n = (r[st + 'Re'] ? retestsOf(r, st) : 0) + 1;
      if (n > PSY_RETESTS) { toast(`${shortName(r.name)} has used all 3 ${PSY_LABEL[st]} attempts (syllabus limit).`); render(); return; }
      retest[st] = n;
    }
    const others = psychRows().filter(x => x.row !== row && isTesting(x, st));
    const taken = others.map(x => stationOf(x, st)), free = [1, 2, 3].slice(0, stationCount(st)).filter(n => !taken.includes(n));
    if (!free.length) { toast(`${PSY_LABEL[st]} ${free.length || stationCount(st) === 1 ? 'is' : 'stations are all'} in use: ${others.map(x => shortName(x.name)).join(', ')}. Set one to Pass or Fail first.`); render(); return; }
    const pre = station == null && !isTesting(r, st) ? stationSet(r, st) : 0; // (picked ahead of time in the pop-up)
    if (pre) {
      if (!free.includes(pre)) { S.stationAsk = { row, cells, st, free }; render(); return; } // (their last station is busy: which free one?)
      station = pre;
    }
    if (station == null && free.length > 1) { S.stationAsk = { row, cells, st, free }; render(); return; } // which station?
    await Store.set('cohorts/' + S.cohortKey, { [stationKey(st)]: { [row]: station ?? free[0] } });
  }
  for (const [st, n] of Object.entries(retest)) await Store.set('cohorts/' + S.cohortKey, { psychRetests: { [row]: { [st]: n } } });
  Object.entries(cells).forEach(([k, v]) => { if (/^(med|trauma)(Re)?$/.test(k)) recordAttempt(r, k, v); }); // (candidates: each attempt kept)
  const before = { ...r };
  Object.assign(r, cells); keepSheetCopy(); render();
  try { await Sheets.setPsych(S.cohortKey, row, r.name, cells); }
  catch (e) { Object.assign(r, before); toast(e.message); render(); return; }
  // Both stations passed: the roster's Psychomotor Exam to Pass (a class student only).
  const s = students().find(x => psychRowOf(x) === r);
  if (s && /^pass$/i.test(psychNow(r, 'med')) && /^pass$/i.test(psychNow(r, 'trauma')) && !/^pass$/i.test(cellsOf(s)[RC.psych] || '')) {
    await setCells(s.sid, { [RC.psych]: 'Pass' }); toast(`${firstName(s.name)} passed both stations: Psychomotor Exam set to Pass.`);
  }
}
// "Now testing" (Academy Week view): who's at each station, and 1 or 2 trauma stations.
// The psychomotor exam's day: the Academy Week day whose schedule has a "Psychomotor Exam" block (day 5 if none does).
function psychDayIso() {
  const n = (weekDays().find(d => schedFor(d.n).blocks.some(b => /^\s*psychomotor exam\s*$/i.test(b.activity || ''))) || {}).n || 5;
  return (weekDays().find(d => d.n === n) || {}).iso || dayDate(n);
}
function psychStrip() {
  if (!S.sheet || !S.sheet.psych) return '';
  // Only on exam day (or while anyone is still marked Testing).
  if (todayIso() !== psychDayIso() && !psychRows().some(r => isTesting(r, 'med') || isTesting(r, 'trauma'))) return '';
  const rows = psychRows(), tag = (r, st) => { const n = /^testing$/i.test(r[st + 'Re'] || '') ? retestsOf(r, st) : 0; return n ? ` <span class="ps-re">(${n === PSY_RETESTS ? 'final retest' : 'retest'})</span>` : ''; };
  const who = (list, st) => list.length ? list.map(r => `<button class="link" data-act="psychOpen" data-row="${r.row}">${esc(shortName(r.name))}</button>${tag(r, st)}`).join(', ') : '<span class="r-no">open</span>';
  const slot = (label, list, st) => `<span class="ps-slot ${list.length ? 'busy' : ''}"><b>${label}</b> ${who(list, st)}</span>`;
  const slots = st => { const n = stationCount(st), list = rows.filter(r => isTesting(r, st));
    return n === 1 ? slot(PSY_LABEL[st], list, st) : [1, 2, 3].slice(0, n).map(i => slot(PSY_LABEL[st] + ' ' + i, list.filter(r => stationOf(r, st) === i), st)).join(''); };
  return `<div class="psych-strip"><span class="ps-title">Now testing</span>${slots('med')}${slots('trauma')}</div>`; // (stations: click Psychomotor Exam over the In-Person table)
}
// The Stations pop-up: how many Medical and Trauma stations (separate rooms) are running, 1-3 each.
function stationsModal() {
  const d = S.stationsEd; if (!d) return '';
  const row = st => `<div class="ce-row"><span>${PSY_LABEL[st]}</span><span class="stepper">
    <button data-act="stationsStep" data-st="${st}" data-by="-1" ${d[st] <= 1 ? 'disabled' : ''} aria-label="One less">−</button><b>${d[st]}</b>
    <button data-act="stationsStep" data-st="${st}" data-by="1" ${d[st] >= PSY_MAX ? 'disabled' : ''} aria-label="One more">+</button></span></div>`;
  return `<div class="overlay" data-act="stationsClose"><div class="modal confirm stations-modal" data-stop>
    <div class="modal-head"><h2>Stations</h2><button class="x big" data-act="stationsClose" aria-label="Close">×</button></div>
    <div class="modal-body">${row('med')}${row('trauma')}<p class="muted small">Each station is its own room. With more than one open, it asks which station a student is going to.</p></div>
    <div class="modal-foot"><button class="btn primary" data-act="stationsSave">Save</button></div></div></div>`;
}
// Everyone on the Psychomotor Exam tab who isn't in the class (people who only come to test), kept to the side.
function psychExtras() {
  if (!S.sheet || !S.sheet.psych) return '';
  const all = students(), extras = psychRows().filter(r => !all.some(s => psychRowOf(s) === r));
  // Notes: click to type right there (Enter or Save keeps it, Esc cancels). + by the title adds someone.
  const note = r => { const k = 'psy-notes-' + r.row;
    return S.peNoteEd === r.row ? `<span class="pe-note-ed"><input id="${k}" class="pe-note-in" data-draft="${k}" data-row="${r.row}" value="${esc(S.drafts[k] ?? r.notes ?? '')}" placeholder="Add a note" autocomplete="off"><button class="btn tiny" data-act="peNoteSave" data-row="${r.row}">Save</button></span>`
      : `<button class="pe-note ${r.notes ? '' : 'empty'}" data-act="peNoteEd" data-row="${r.row}" title="Click to edit the note">${r.notes ? esc(r.notes) : 'Add a note'}</button>`; };
  // Collapsed except on psychomotor exam day (click the title to open or close it); the + works either way.
  const open = S.peOpen ?? (todayIso() === psychDayIso());
  return `<section class="box psych-extras ${open ? 'open' : ''}"><div class="pe-head"><button class="pe-toggle" data-act="peToggle" aria-expanded="${open}"><h3>Additional Psychomotor Exam Candidates</h3><span class="muted small">${extras.length}</span></button><button class="pe-plus" data-act="peAddToggle" title="Add a candidate" aria-label="Add a candidate">+</button></div>
    ${S.peAddOpen ? `<div class="pe-add"><input id="pe-add" data-draft="pe-add" placeholder="Last, First" value="${esc(S.drafts['pe-add'] || '')}" autocomplete="off"><button class="btn small primary" data-act="psychAdd">Add</button><button class="link" data-act="peAddToggle">Cancel</button></div>` : ''}
    ${!open ? '' : extras.length ? `<table class="pe-table"><colgroup><col style="width:20%"><col style="width:20%"><col style="width:9%"><col style="width:9%"><col></colgroup><thead><tr><th>Name</th><th>Reason</th><th class="psy-col c">Medical</th><th class="psy-col c">Trauma</th><th>Notes</th></tr></thead><tbody>${extras.map(r => `<tr>
      <td><button class="name-link" data-act="psychOpen" data-row="${r.row}">${esc(r.name)}</button></td>
      <td>${(c => `<button class="pe-reason ${c.reason ? '' : 'none'}" data-act="candTodoOpen" data-row="${r.row}" title="${c.reason ? esc(c.reason) + ': what to do' : 'What to do'}">${c.reason ? esc(reasonShort(c.reason)) : '–'}</button>`)(candOf(r))}</td>${['med', 'trauma'].map(st => `<td class="psy-col c"><button class="r-cell pe-res" data-act="psychOpen" data-row="${r.row}" data-part="results" title="${PSY_LABEL[st]}: pick their station and result">${psychNow(r, st) ? psyLabel(r, st, { plain: true }) : '<span class="r-no">–</span>'}</button></td>`).join('')}
      <td>${note(r)}</td></tr>`).join('')}</tbody></table>` : `<p class="muted small pe-none">None yet.</p>`}</section>`;
}
// The pop-up: Medical, Retest, Trauma, Retest, Notes (S.psychEd = { row } or { sid }).
/* ---------- Additional Psychomotor Exam Candidates: their info (cohorts/{key}/psychCands/{slug(name)}) ----------
   { email, phone, reason, vaoems, nremtId, testDate, testTime, sendAs ('Nick'|'Bella'), scen: { med, trauma, files: [{ id, url, name }] },
     (letter: { id, url, name } on older ones: eligibility letters aren't used since Dec 2026)
     attempts: { med: { 1: { result, date, evaluator }, 2: …, 3: … }, trauma: … }, folderUrl, export: { at, pdfUrl, folderUrl } }
   Files go to "Admin - <cohort>/Psychomotor Exam - <Name>" (Sheets.psychFile). Attempt 1 = the first try; 2 and 3 = the
   retests (their result is the Retest box, which a later retest writes over, so each result is kept here as it's set). */
// Why they're testing (the Tally form's dropdown). NREMT Re-Entry sends results to NREMT; the rest go through the OEMS
// Portal (a Psychomotor Competency Verification course). No reason yet: an NREMT # means NREMT.
const PSY_REASONS = ['VA-EMT Re-entry', 'Challenge', 'Legal Recognition and Reciprocity', 'NREMT Re-Entry'];
const reasonShort = v => /nremt/i.test(v) ? 'NREMT Re-Entry' : /va.?emt|re-?entry/i.test(v) ? 'VA Re-entry' : /legal/i.test(v) ? 'Legal Rec.' : /challenge/i.test(v) ? 'Challenge' : v;
const candRoute = c => c.reason ? (/nremt/i.test(c.reason) ? 'nremt' : 'vaoems') : /nremt/i.test(c.vaoems || '') ? 'nremt' : 'vaoems';
// Who's sending the results (their EMS EC number goes on the PDF and the NREMT email).
// (Full legal names: they go with the EC # on the TR forms, the results PDF and the NREMT email.)
const EC_PEOPLE = { Bella: { name: 'Gabriella Brown', ec: '201600639', short: 'Gabriella' }, Nick: { name: 'Nicholas Brown', ec: '201600733', short: 'Nick' } };
const candSender = c => EC_PEOPLE[c.sendAs] || null; // (picked per candidate in their pop-up; nothing until then)
// A name typed "First Last" → "Last, First" (like the roster and the Tally sign-ups); one with a comma stays as typed.
const toLastFirst = n => { n = String(n || '').replace(/\s+/g, ' ').trim(); const w = n.split(' '); return n.includes(',') || w.length < 2 ? n : w[w.length - 1] + ', ' + w.slice(0, -1).join(' '); };
// A candidate renamed "First Last" → "Last, First" on the tab (fixCandidateNames in the Admin script): their app info
// follows (cohorts/<key>/psychCands/first-last → last-first). Runs whenever a cohort's candidates load; nothing to do = nothing.
let candNameFixing = false;
async function fixCandNames() {
  if (candNameFixing || !S.psychCands || !S.sheet || !S.sheet.psych) return;
  const moves = S.sheet.psych.rows.filter(r => r.name && r.name.includes(',') && !S.psychCands[slug(r.name)])
    .map(r => { const [last, first = ''] = r.name.split(','); return { r, from: slug(first.trim() + ' ' + last.trim()) }; })
    .filter(m => S.psychCands[m.from]);
  if (!moves.length) return;
  candNameFixing = true;
  try {
    for (const m of moves) {
      const { id, ...doc } = S.psychCands[m.from];
      await Store.set('cohorts/' + S.cohortKey + '/psychCands/' + slug(m.r.name), { ...doc, name: m.r.name });
      await Store.del('cohorts/' + S.cohortKey + '/psychCands/' + m.from);
    }
  } finally { candNameFixing = false; }
}
const candPath = r => r.priv ? 'privatePsych/' + r.id : 'cohorts/' + S.cohortKey + '/psychCands/' + slug(r.name);
const candOf = r => (r.priv ? (S.privPsych || {})[r.id] : (S.psychCands || {})[slug(r.name)]) || {};
// Evaluator suggestions: the instructors (and ECs) on Scheduling for the psychomotor exam day (the class's last
// Academy Week day), plus Bella and Nick if they aren't on it. A private exam: just Bella and Nick. Any name can be typed.
const evaluatorNames = r => {
  const day = r && !r.priv ? dayInstructors(psychDayIso()) : [];
  return [...day, ...['Bella Brown', 'Nick Brown'].filter(n => !day.some(x => sameStaff(x, n)))];
};
// A private tester's results (no sheet, no stations): saved on their document, with the same 3-attempt rule.
async function setPrivPsych(r, cells) {
  if (!r) return;
  const patch = { ...cells }, retests = { ...(candOf(r).retests || {}) };
  for (const [k, v] of Object.entries(cells)) {
    if (!/^testing$/i.test(v) || !k.endsWith('Re')) continue;
    const st = k.startsWith('med') ? 'med' : 'trauma';
    if (/^fail$/i.test(psychNow(r, st))) { // (a retest starts after a Fail)
      const n = (r[k] ? retestsOf(r, st) : 0) + 1;
      if (n > PSY_RETESTS) { toast(`${shortName(r.name)} has used all 3 ${PSY_LABEL[st]} attempts (syllabus limit).`); render(); return; }
      retests[st] = n; patch.retests = retests;
    }
  }
  Object.entries(cells).forEach(([k, v]) => { if (/^(med|trauma)(Re)?$/.test(k)) recordAttempt(r, k, v); });
  await Store.set(candPath(r), patch);
}
// When a candidate's result is set: keep it (and today's date) with its attempt number.
function recordAttempt(r, k, v) {
  if (students().some(x => psychRowOf(x) === r) || !/^(pass|fail)$/i.test(v)) return;
  const st = k.startsWith('med') ? 'med' : 'trauma', n = k.endsWith('Re') ? retestsOf(r, st) + 1 : 1;
  Store.set(candPath(r), { attempts: { [st]: { [n]: { result: v, date: todayIso() } } } });
}
// The "What to do" card: the state's steps for this tester (VAOEMS: through the OEMS Portal; NREMT: email NREMT),
// who's sending (their EC number goes on the PDF), and for NREMT the email to copy into the sender's own email.
// Test time choices: every half hour 6:00 AM–9:00 PM, plus whatever time they already have (Tally's own wording).
function candTimeOpts(cur) {
  const lab = m => ((Math.floor(m / 60) % 12) || 12) + ':' + String(m % 60).padStart(2, '0') + (m < 720 ? ' AM' : ' PM');
  const list = Array.from({ length: 31 }, (_, i) => lab(360 + i * 30)), norm = v => String(v || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (cur && !list.some(x => norm(x) === norm(cur))) list.unshift(cur);
  return `<option value="">–</option>` + list.map(x => `<option value="${esc(x)}" ${cur && norm(x) === norm(cur) ? 'selected' : ''}>${esc(x)}</option>`).join('');
}
function candTodo(r, c) {
  const nre = candRoute(c) === 'nremt', who = candSender(c), date = c.testDate ? monthDay(c.testDate) + ', ' + c.testDate.slice(0, 4) : '';
  const copy = (v, what) => `<button class="copy-btn" data-act="copyText" data-text="${esc(v)}" data-what="${what}" title="Copy ${what.toLowerCase()}" aria-label="Copy">${COPY_ICON}</button>`;
  const pick = `<label class="cand-f cand-send ${who ? '' : 'need'}"><span>EC on the forms <span class="muted">(their name and EC # go on the TR forms, the results PDF and the NREMT email)</span></span><select data-change="candField" data-k="sendAs" data-row="${r.row}">
      <option value="" ${who ? '' : 'selected'}>Pick the EC…</option>${Object.entries(EC_PEOPLE).map(([k, p]) => `<option value="${k}" ${who === p ? 'selected' : ''}>${p.short} · EC ${p.ec}</option>`).join('')}</select></label>`;
  const ecFirst = who ? '' : '<p class="muted small cand-need">Pick the EC first.</p>';
  const forms = 'Before test day: <b>Print TR-20 &amp; TR-21</b> (below, filled in with what we know). The examiner scores a TR-20 for each station; the candidate writes their address and signs TR-21; you sign the EC lines.';
  const upload = 'After: <b>upload the completed TR-20s and TR-21</b> (scans or photos) below.';
  const steps = nre ? [forms,
      'Test day: record each station’s result and evaluator under <b>Attempts</b>.', upload,
      'Optional: <b>Export for NREMT</b> (a one-page summary of the results, with their NREMT / EMS ID # and the EC # below; attached to the draft if you make it).',
      `Email exams@nremt.org with both TR-20s and the TR-21 (and the summary, if you made one): <b>Make Gmail draft</b> (your Gmail, everything attached), or copy the parts below to send from ${who === EC_PEOPLE.Nick ? 'Nick’s' : 'your'} NREMT account email.`]
    : [`Before the exam: <b>OEMS Portal → Course Request</b>: announce an <b>EMT Psychomotor Competency Verification</b> session${date ? ' for ' + esc(date) : ''} (your medical director verifies it). One session covers every VAOEMS tester that day.`,
      'Enroll them like an EMT course: issue the <b>PIN</b> and send it to them (only eligible candidates can enroll).', forms,
      'Test day: record each station’s result and evaluator under <b>Attempts</b>.', upload,
      'Then: <b>Export for VAOEMS</b>, and upload the results PDF <b>with the TR-20s and TR-21</b> to that course in the OEMS Portal; <b>submit results</b>.',
      'OEMS releases them to test NREMT.'];
  const trs = c.trForms || [];
  const formsBox = `<div class="cand-trf"><button class="btn tiny" data-act="trfOpen" data-row="${r.row}" ${who ? '' : 'disabled title="Pick the EC first"'}>${PRINTER_SMALL} Print TR-20 &amp; TR-21</button>
      <label class="btn tiny cand-up">${S.candBusy === 'trform' + r.row ? 'Uploading…' : '+ Add completed TR forms'}<input type="file" class="cand-file" data-kind="trform" data-row="${r.row}" accept="application/pdf,image/*" multiple hidden></label>
      ${trs.length ? `<ul class="cand-files">${trs.map((f, i) => `<li><span class="em-yes">✓</span> <a href="${esc(f.url)}" target="_blank" rel="noopener" data-chrome>${esc(f.name)} ↗</a> <button class="x" data-act="candTrX" data-row="${r.row}" data-i="${i}" aria-label="Remove from the list">×</button></li>`).join('')}</ul>` : '<p class="muted small">No completed TR forms uploaded yet.</p>'}</div>`;
  let mail = '';
  if (nre && !who) mail = '<div class="cand-mail"><p class="muted small">Pick the EC above to see the NREMT email.</p></div>';
  else if (nre) {
    const id = c.nremtId || String(c.vaoems || '').replace(/^\s*nremt\s*#?\s*/i, '');
    const res = ['med', 'trauma'].map(st => { const v = r[st + 'Re'] || r[st]; return PSY_LABEL[st] + ': ' + (v || '–'); }).join(', ');
    const subject = 'Psychomotor Exam Results – ' + shortName(r.name);
    const body = `Hello,\n\nAttached are the BLS psychomotor exam results for ${shortName(r.name)}, with the TR-20 Scenario Evaluations (Medical and Trauma) and the TR-21 BLS Psychomotor Competency Verification Form.\n\nCandidate: ${shortName(r.name)}\nNREMT / EMS ID #: ${id || '[their number]'}\n`
      + `Test date: ${date || '[date]'}\nResults: ${res}\nEducation Coordinator: ${who.name}, EMS EC # ${who.ec}\n\nThank you,\n${who.name}\nElevate EMS, LLC`;
    const ready = trs.length > 0; // (the results summary is optional: attached when it's been exported)
    mail = `<div class="cand-mail"><p class="cand-draft"><button class="btn small primary" data-act="candDraft" data-row="${r.row}" data-subject="${esc(subject)}" data-body="${esc(body)}" ${!ready || S.candBusy === 'draft' + r.row ? 'disabled' : ''}>${S.candBusy === 'draft' + r.row ? 'Making the draft…' : 'Make Gmail draft'}</button>
        <span class="muted small">${ready ? trs.length + ' TR form file' + (trs.length === 1 ? '' : 's') + (c.export ? ' + results summary' : '') + ' attached, in your Gmail Drafts' : 'Upload the completed TR forms first'}${c.draft ? ` · <a href="${esc(c.draft.url)}" target="_blank" rel="noopener" data-chrome>Draft made ${esc(monthDay(c.draft.at))} ↗</a>` : ''}</span></p>
      <p class="muted small">Or copy and paste:</p>
      <p><span class="muted small">To</span> exams@nremt.org ${copy('exams@nremt.org', 'Address')}</p>
      <p><span class="muted small">Subject</span> ${esc(subject)} ${copy(subject, 'Subject')}</p>
      <p><span class="muted small">Email</span> ${copy(body, 'Email')}</p><pre class="cand-mail-body">${esc(body)}</pre>
      <p class="muted small">${c.export ? `Attach the completed TR forms and the <a href="${esc(c.export.pdfUrl)}" target="_blank" rel="noopener" data-chrome>results summary ↗</a>.` : 'Attach the completed TR forms.'}</p></div>`;
  }
  return `<div class="cand-card cand-todo"><h3>What to do <span class="muted small">${nre ? 'NREMT' : 'VAOEMS (OEMS Portal)'}${c.reason ? '' : ' · pick their reason to be sure'}</span></h3>
      <ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol>${pick}${ecFirst}${formsBox}${mail}</div>`;
}
function candSections(r) {
  const c = candOf(r), sc = c.scen || {}, field = (k, label, ph = '', type = 'text') => `<label class="cand-f"><span>${label}${(k === 'email' || k === 'phone') && c[k] ? ' ' + copy(c[k], label) : ''}</span>
 <input id="cand-${k}-${r.row}" type="${type}" data-change="candField" data-k="${k}" data-row="${r.row}" value="${esc(c[k] || '')}" placeholder="${esc(ph)}" autocomplete="off"></label>`;
  const copy = (v, what) => v ? `<button class="copy-btn" data-act="copyText" data-text="${esc(v)}" data-what="${what}" title="Copy ${what.toLowerCase()}" aria-label="Copy">${COPY_ICON}</button>` : '';
  const up = (kind, label) => `<label class="btn tiny cand-up">${S.candBusy === kind + r.row ? 'Uploading…' : label}<input type="file" class="cand-file" data-kind="${kind}" data-row="${r.row}" accept="application/pdf,image/*,.doc,.docx" hidden></label>`;
  const names = evaluatorNames(r);
  const tries = st => { const n = Math.max(1, retestsOf(r, st) + 1, ...Object.keys((c.attempts || {})[st] || {}).map(Number));
    return Array.from({ length: Math.min(3, n) }, (_, i) => { const a = (((c.attempts || {})[st] || {})[i + 1]) || {};
      const shown = a.result || (i === 0 ? r[st] : i === retestsOf(r, st) ? r[st + 'Re'] : '') || '';
      return `<tr><td>${PSY_LABEL[st]}</td><td>${i + 1}</td><td>${shown ? psychMark(shown) : '<span class="r-no">–</span>'}</td>
        <td><input id="cand-eval-${st}-${i + 1}-${r.row}" list="cand-evals" class="cand-eval" data-change="candEval" data-row="${r.row}" data-st="${st}" data-n="${i + 1}" value="${esc(a.evaluator || '')}" placeholder="Evaluator"></td>
        <td class="muted small">${a.date ? esc(monthDay(a.date)) : ''}</td></tr>`; }).join(''); };
  // Where they test: this cohort's Academy Week exam, or a private exam; Move fixes a typo'd date (or a change of plans).
  if (!S.kdCohorts && !S.kdBusy) setTimeout(() => loadCohortDates(), 0);
  const examDay = k => { const x = (S.kdCohorts || []).find(y => y.key === k); return x && isIsoDate(x.academyStart) ? addDays(x.academyStart, 4) : ''; };
  const days = (S.kdCohorts || []).filter(x => !isTestCohort(x.key) && isIsoDate(x.academyStart)).map(x => ({ key: x.key, day: examDay(x.key) })).filter(x => x.day >= todayIso() || x.key === S.cohortKey);
  const typed = c.typedDate, closest = typed && r.priv ? days.slice().sort((a, b) => Math.abs(parseIso(a.day) - parseIso(typed)) - Math.abs(parseIso(b.day) - parseIso(typed)))[0] : null;
  const where = `<div class="cand-card cand-where"><h3>Exam <button class="copy-btn" data-act="candMoveOpen" data-row="${r.row}" title="Move them to another exam" aria-label="Move them to another exam">${ICONS.pencil}</button></h3>
      <p>${r.priv ? '<b>Private exam</b>' : `<b>${esc(cname())} Academy Week</b>${examDay(S.cohortKey) ? ' · ' + esc(monthDay(examDay(S.cohortKey))) : ''}`}${typed ? ` <span class="muted small">· they typed ${esc(monthDay(typed))}${c.examType ? ' (' + esc(c.examType) + ')' : ''}</span>` : ''}</p>
      ${r.priv && c.export ? `<button class="link small" data-act="candArchive" data-row="${r.row}">Done: take them off the Bulletin</button>` : ''}</div>`;
  // The pencil by Exam: a small pop-up to move them (another Academy Week's exam, or a private one).
  const moveBox = S.candMoveOpen === r.row ? `<div class="overlay" data-act="candMoveClose"><div class="modal confirm cand-move-modal" data-stop>
      <div class="modal-head"><h2>Move ${esc(shortName(r.name))}</h2><button class="x big" data-act="candMoveClose" aria-label="Close">×</button></div>
      <div class="modal-body">
      ${closest && /academy/i.test(c.examType || '') ? `<p class="cand-hint">Closest Academy Week exam: <b>${esc(closest.key)} · ${esc(monthDay(closest.day))}</b> <button class="btn tiny" data-act="candMove" data-row="${r.row}" data-to="${esc(closest.key)}">Move there</button></p>` : ''}
      <label class="cand-f cand-move"><span>Move to</span><select data-change="candMoveSel" data-row="${r.row}"><option value="">Pick…</option>
        ${days.filter(x => r.priv || x.key !== S.cohortKey).map(x => `<option value="${esc(x.key)}">${esc(x.key)} Academy Week · ${esc(monthDay(x.day))}</option>`).join('')}
        ${r.priv ? '' : '<option value="__private">A private exam</option>'}</select></label>
      </div></div></div>` : '';
  return where + moveBox + `<div class="cand-card"><h3>Candidate</h3>
      <div class="cand-grid">${field('email', 'Email', 'name@example.com', 'email')}${field('phone', 'Phone', '(555) 555-5555', 'tel')}
        ${field('vaoems', 'VAOEMS # or NREMT #', 'VAOEMS # or “NREMT 1234567”')}${field('nremtId', 'NREMT ID #', 'EMS ID # from their NREMT portal')}
        <div class="cand-f"><span>Test date</span>${(S.drafts['cand-td-' + r.row] = c.testDate || '', datePicker('cand-td-' + r.row, { optional: true, empty: 'Pick a date', title: 'Test date' }))}</div>
        <label class="cand-f"><span>Test time</span><select id="cand-testTime-${r.row}" data-change="candField" data-k="testTime" data-row="${r.row}">${candTimeOpts(c.testTime)}</select></label>
        <label class="cand-f cand-full"><span>Reason</span><select id="cand-reason-${r.row}" data-change="candField" data-k="reason" data-row="${r.row}">
          <option value="">Why they’re testing…</option>${[...PSY_REASONS, ...(c.reason && !PSY_REASONS.some(x => x.toLowerCase() === String(c.reason).toLowerCase()) ? [c.reason] : [])]
            .map(x => `<option value="${esc(x)}" ${x.toLowerCase() === String(c.reason || '').toLowerCase() ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>
</div>
    ${candTodo(r, c)}
    `
    + `<datalist id="cand-evals">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>`
    + `<!--results-->`
    + `<div class="cand-card"><h3>Attempts <span class="muted small">for VAOEMS</span></h3><table class="cand-tries"><thead><tr><th>Station</th><th>Attempt</th><th>Result</th><th>Evaluator</th><th>Date</th></tr></thead><tbody>${tries('med')}${tries('trauma')}</tbody></table></div>
    <div class="cand-export"><button class="btn primary small" data-act="candExport" data-row="${r.row}" ${S.candBusy === 'export' + r.row || !candSender(c) ? 'disabled' : ''} ${candSender(c) ? '' : 'title="Pick the EC in What to do first"'}>${S.candBusy === 'export' + r.row ? 'Making the PDF…' : candRoute(c) === 'nremt' ? 'Export for NREMT' : 'Export for VAOEMS'}</button>
      ${c.export ? `<span class="muted small">Made ${esc(monthDay(c.export.at))} · <a href="${esc(c.export.pdfUrl)}" target="_blank" rel="noopener" data-chrome>Results PDF ↗</a> · <a href="${esc(c.export.folderUrl)}" target="_blank" rel="noopener" data-chrome>Their folder ↗</a></span>` : '<span class="muted small">Saves the results PDF in their Drive folder, next to their letter and scenarios.</span>'}</div>`;
}
// Move a tester: to another cohort's exam (key) or a private exam ("__private"). Their Drive folder and sheet row move
// (Admin script psychMove_); their info and results move with them in the app.
async function candMove(r, to) {
  if (!r || !to) return;
  const toKey = to === '__private' ? '' : to, from = r.priv ? '' : S.cohortKey;
  if (!confirm(`Move ${shortName(r.name)} to ${toKey ? toKey + '’s Academy Week exam' : 'a private exam'}?`)) { render(); return; }
  const c = candOf(r), res = { med: r.med || '', medRe: r.medRe || '', trauma: r.trauma || '', traumaRe: r.traumaRe || '', notes: r.notes || '' };
  const retests = r.priv ? (c.retests || {}) : (((S.cohortDoc || {}).psychRetests || {})[r.row] || {});
  S.candBusy = 'move'; render();
  try {
    const out = await Sheets.psychMove(from, toKey, r.name);
    const keep = Object.fromEntries(Object.entries(c).filter(([k]) => !['id', 'med', 'medRe', 'trauma', 'traumaRe', 'notes', 'retests', 'archived'].includes(k)));
    if (toKey) {
      await Store.set('cohorts/' + toKey + '/psychCands/' + slug(r.name), { ...keep, name: r.name, folderUrl: out.folderUrl });
      if (out.row && Object.values(res).some(Boolean)) {
        await Sheets.setPsych(toKey, out.row, r.name, res);
        if (Object.keys(retests).length) await Store.set('cohorts/' + toKey, { psychRetests: { [out.row]: retests } });
      }
    } else await Store.set('privatePsych/' + slug(r.name), { ...keep, ...res, retests, name: r.name, folderUrl: out.folderUrl, archived: false });
    await Store.del(candPath(r));
    S.psychEd = null; toast(`${shortName(r.name)} moved to ${toKey ? toKey + '’s exam' : 'a private exam (Admin → Bulletin)'}.`);
    if (!r.priv || toKey === S.cohortKey) await loadSheet();
  } catch (e) { toast(e.message); }
  S.candBusy = null; render();
}
// A file picked in a candidate's pop-up: their eligibility letter, or a VAOEMS scenario (into their Drive folder).
async function candUpload(input) {
  const r = candRow(input.dataset.row), kind = input.dataset.kind, f = input.files[0];
  if (kind === 'trform') { const list = [...input.files]; input.value = ''; return trUpload(r, list); }
  input.value = '';
  if (!r || !f) return;
  if (f.size > 10 * 1024 * 1024) { toast('That file is over 10 MB.'); return; }
  S.candBusy = kind + r.row; render();
  try {
    const data = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = () => bad(fr.error); fr.readAsDataURL(f); });
    const out = await Sheets.psychFile(r.priv ? '' : S.cohortKey, r.name, kind, { name: f.name, type: f.type, data });
    const c = candOf(r);
    await Store.set(candPath(r), kind === 'letter' ? { letter: out.file, folderUrl: out.folderUrl } : { scen: { files: [...((c.scen || {}).files || []), out.file] }, folderUrl: out.folderUrl });
    toast(kind === 'letter' ? 'Eligibility letter saved.' : 'Scenario file saved.');
  } catch (e) { toast(e.message); }
  S.candBusy = null; render();
}
// Completed TR-20s / TR-21 (scans or photos, one or several): into their Drive folder, listed as trForms.
async function trUpload(r, files) {
  if (!r || !files.length) return;
  if (files.some(f => f.size > 10 * 1024 * 1024)) { toast('A file is over 10 MB.'); return; }
  S.candBusy = 'trform' + r.row; render();
  try {
    const added = [];
    for (const f of files) {
      const data = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = () => bad(fr.error); fr.readAsDataURL(f); });
      const out = await Sheets.psychFile(r.priv ? '' : S.cohortKey, r.name, 'trform', { name: f.name, type: f.type, data });
      added.push(out.file); await Store.set(candPath(r), { trForms: [...(candOf(r).trForms || []), ...added], folderUrl: out.folderUrl });
    }
    toast(added.length === 1 ? 'TR form saved in their folder.' : added.length + ' TR form files saved in their folder.');
  } catch (e) { toast(e.message); }
  S.candBusy = null; render();
}
// The Reason in the candidates table: a small pop-up with just their "What to do" card.
function candTodoModal() {
  const r = candRow(S.candTodo); if (!r) return '';
  return `<div class="overlay" data-act="candTodoClose"><div class="modal cand-todo-modal" data-stop>
    <div class="modal-head"><h2>${esc(shortName(r.name))} <span class="muted small">${esc(candOf(r).reason || 'no reason picked yet')}</span></h2><button class="x big" data-act="candTodoClose" aria-label="Close">×</button></div>
    <div class="modal-body">${candTodo(r, candOf(r))}</div></div></div>`;
}
// A candidate's results (their Medical / Trauma cell): one row per station, Result · Evaluator · Retest · Retest
// evaluator. The retest columns stay greyed until that station's result is Fail (or a retest has started). The
// evaluators go into their Attempts (first try = attempt 1; the retest = the current retest's attempt).
function candResults(r, CHOICES) {
  const c = candOf(r), names = evaluatorNames(r);
  const evOf = (st, n) => ((((c.attempts || {})[st] || {})[n]) || {}).evaluator || '';
  const res = (k, n, cur, off) => `<select data-change="psychSel" data-row="${r.row}" data-k="${k}" ${n ? `data-n="${n}"` : ''} ${off ? 'disabled' : ''} aria-label="Result">${['', ...CHOICES].map(o =>
    `<option value="${esc(o)}" ${o === cur ? 'selected' : ''}>${o ? esc(o) : '–'}</option>`).join('')}</select>`;
  const evSel = (st, n, off) => { const cur = evOf(st, n), list = cur && !names.some(x => sameStaff(x, cur)) ? [...names, cur] : names;
    return `<select data-change="candEval" data-row="${r.row}" data-st="${st}" data-n="${n}" ${off ? 'disabled' : ''} aria-label="Evaluator"><option value="">${off ? '' : 'Evaluator'}</option>${list.map(x => `<option value="${esc(x)}" ${cur && sameStaff(x, cur) ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`; };
  const row = (st, i, label) => {
    const count = stationCount(st), set = stationSet(r, st), has = !!(r[st] || r[st + 'Re']);
    const mine = count === 1 || (set ? set === i : has && i === 1);
    const there = count > 1 ? psychRows().find(x => x.row !== r.row && isTesting(x, st) && stationOf(x, st) === i) : null;
    if (there) return `<tr class="cr-busy"><td>${label}</td><td colspan="4" class="muted small">in use: ${esc(shortName(there.name))}</td></tr>`;
    const main = mine ? r[st] || '' : '', re = mine ? r[st + 'Re'] || '' : '';
    const reOn = mine && (/^fail$/i.test(main) || !!re), reN = Math.max(2, retestsOf(r, st) + 1);
    return `<tr><td>${label}</td><td>${res(st, count > 1 ? i : 0, main, false)}</td><td>${evSel(st, 1, !mine || !main)}</td>
      <td class="${reOn ? '' : 'cr-off'}">${res(st + 'Re', count > 1 ? i : 0, re, !reOn)}${reOn && retestsOf(r, st) ? `<span class="psy-try muted small">Attempt ${retestsOf(r, st) + 1} of 3</span>` : ''}</td>
      <td class="${reOn ? '' : 'cr-off'}">${evSel(st, reN, !reOn || !re)}</td></tr>`;
  };
  const rows = st => { const n = stationCount(st); return n === 1 ? row(st, 1, PSY_LABEL[st]) : [1, 2, 3].slice(0, n).map(i => row(st, i, PSY_LABEL[st] + ' ' + i)).join(''); };
  return `<table class="cand-results"><thead><tr><th>Station</th><th>Result</th><th>Evaluator</th><th class="cr-re">Retest</th><th class="cr-re">Retest evaluator</th></tr></thead>
    <tbody>${rows('med')}${rows('trauma')}</tbody></table>`;
}
// In-Person headers: Last Class Paperwork → tick it for everyone checked; Final Disposition → one VAOEMS and one NREMT
// value (the roster's own dropdown choices) for everyone checked. S.bulk = { kind 'lcp'|'dispo', on: { sid: true }, X, Y, busy }.
// Each student's change goes through setCells (the sync queue), the same as changing it in their row.
function bulkModal() {
  const b = S.bulk, list = attending(), lcp = b.kind === 'lcp', ch = (S.sheet && S.sheet.choices) || {};
  const done = s => lcp ? !!cellsOf(s)[RC.lcp] : !!(cellsOf(s)[RC.vaoems] || cellsOf(s)[RC.nremtDispo]);
  const sel = (L, label) => `<label class="ce-row"><span>${label}</span><select data-change="bulkSel" data-l="${L}"><option value="">–</option>${(ch[L] || []).map(o => `<option value="${esc(o)}" ${b[L] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
  const n = list.filter(s => b.on[s.sid]).length;
  return `<div class="overlay" data-act="bulkClose"><div class="modal confirm bulk-modal" data-stop>
    <div class="modal-head"><h2>${lcp ? 'Last Class Paperwork' : 'Final Disposition'}</h2><button class="x big" data-act="bulkClose" aria-label="Close">×</button></div>
    <div class="modal-body">
      ${lcp ? '<p class="muted small">Everyone checked gets Last Class Paperwork marked received. Uncheck anyone you don’t have it from.</p>'
        : `${sel(RC.vaoems, 'VAOEMS')}${sel(RC.nremtDispo, 'NREMT')}<p class="muted small">Everyone checked gets these. Students who already have a disposition start unchecked.</p>`}
      <div class="bulk-list">${list.map(s => `<label class="bulk-row ${done(s) ? 'done' : ''}">${circle(!!b.on[s.sid], `data-act="bulkTick" data-sid="${s.sid}"`)}<span>${nmH(s.name)}</span>
        <span class="muted small">${lcp ? (cellsOf(s)[RC.lcp] ? '✓ received' : '') : [cellsOf(s)[RC.vaoems], cellsOf(s)[RC.nremtDispo]].filter(Boolean).map(esc).join(' · ')}</span></label>`).join('')}</div>
    </div>
    <div class="modal-foot"><button class="link" data-act="bulkAll">${n === list.length ? 'Uncheck all' : 'Check all'}</button>
      <button class="btn primary" data-act="bulkApply" ${b.busy || !n || (!lcp && !b.X && !b.Y) ? 'disabled' : ''}>${b.busy ? 'Saving…' : lcp ? `Mark received (${n})` : `Apply to ${n}`}</button></div>
  </div></div>`;
}
function psychEdModal() {
  const ed = S.psychEd; if (!ed) return '';
  const s = ed.sid ? studentBySid(ed.sid) : null, r = s ? psychRowOf(s) : candRow(ed.row);
  const name = s ? s.name : r ? r.name : '';
  // One row per station (Medical, Trauma 1, Trauma 2… from the Stations count): picking a result in a row puts them at
  // that station. Their results show in their station's row; a station someone else is testing at says who and is locked.
  const CHOICES = (S.sheet && S.sheet.psych && S.sheet.psych.choices) || ['Testing', 'Pass', 'Fail'];
  const try_ = st => retestsOf(r, st) ? `<span class="psy-try muted small">Attempt ${retestsOf(r, st) + 1} of 3${retestsOf(r, st) > 1 ? ` <button class="link" data-act="psyRetestDown" data-row="${r.row}" data-st="${st}" title="Counted one too many? Take one off">−</button>` : ''}</span>` : '';
  const pick = (k, label, n, mine, lock) => `<label class="ce-row"><span>${label}</span><select data-change="psychSel" data-row="${r.row}" data-k="${k}" ${n ? `data-n="${n}"` : ''} ${lock ? 'disabled' : ''}>${['', ...CHOICES].map(o =>
    `<option value="${esc(o)}" ${o === (mine ? r[k] || '' : '') ? 'selected' : ''}>${o ? esc(o) : '–'}</option>`).join('')}</select>${mine && k.endsWith('Re') ? try_(k.startsWith('med') ? 'med' : 'trauma') : ''}</label>`;
  const stationRows = st => {
    const n = r.priv ? 1 : stationCount(st), set = stationSet(r, st), has = !!(r[st] || r[st + 'Re']);
    if (n === 1) return pick(st, PSY_LABEL[st], 0, true, false) + pick(st + 'Re', 'Retest', 0, true, false);
    return [1, 2, 3].slice(0, n).map(i => {
      const mine = set ? set === i : has && i === 1, there = psychRows().find(x => x.row !== r.row && isTesting(x, st) && stationOf(x, st) === i);
      const lock = !!there; // (someone else is testing there now, even if it was their station last time)
      return pick(st, PSY_LABEL[st] + ' ' + i, i, mine, lock) + pick(st + 'Re', 'Retest', i, mine, lock)
        + (lock ? `<p class="psy-inuse muted small">in use: ${esc(shortName(there.name))}</p>` : '');
    }).join('');
  };
  const dk = 'psy-notes-' + (r ? r.row : 0);
  const body = !(r && r.priv) && !(S.sheet && S.sheet.psych) ? '<p class="muted">This cohort’s sheet has no Psychomotor Exam tab.</p>'
    : !r ? `<p class="muted">${esc(name)} isn’t on the Psychomotor Exam tab.</p><div class="ce-save"><button class="btn small primary" data-act="psychAddMe" data-sid="${s.sid}">Add them to it</button></div>`
    // A candidate: their Medical / Trauma cell opens just the stations (like a student's); their name opens their info,
    // with no Results section (a private exam keeps it: it has no table cells to click).
    : (cand => { const grid = `<div class="psy-grid">${stationRows('med')}${stationRows('trauma')}</div>`;
        if (cand && ed.part === 'results') return candResults(r, CHOICES);
        if (!cand) return grid;
        const [top, rest] = candSections(r).split('<!--results-->');
        return top + (r.priv ? `<div class="cand-card"><h3>Results</h3>${grid}</div>` : '') + rest; })(!s) + `
      <label class="sp-note-label">Notes <span class="muted small">just for you</span></label><textarea id="${dk}" data-draft="${dk}" rows="3" class="ce-note">${esc(S.drafts[dk] ?? r.notes ?? '')}</textarea>
      <div class="ce-save"><button class="btn small" data-act="psychNoteSave" data-row="${r.row}">Save note</button></div>
      ${s ? `<div class="psy-result">${ceLine(s, [RC.psych, 'Psychomotor Exam (roster)', 'select'])}<p class="muted small">Sets itself to Pass once both stations pass. Change it here if needed.</p></div>` : ''}`;
  return `<div class="overlay" data-act="psychClose"><div class="modal confirm cell-ed ${!s && r && ed.part !== 'results' ? 'cand-modal' : ''}" data-stop>
    <div class="modal-head"><h2>Psychomotor exam <span class="muted small">${nmH(name)}</span></h2><button class="x big" data-act="psychClose" aria-label="Close">×</button></div>
    <div class="modal-body">${body}</div></div></div>`;
}
function watchAskModal() {
  const s = studentBySid(S.watchAsk); if (!s) return '';
  const w = watchOf(s), k = 'wy-' + s.sid;
  return `<div class="overlay" data-act="watchClose"><div class="modal confirm watch-modal" data-stop>
    <div class="modal-head"><h2>What is ${esc(firstName(s.name))} being monitored for?</h2><button class="x big" data-act="watchClose" aria-label="Close">×</button></div>
    <div class="modal-body"><textarea id="${k}" data-draft="${k}" rows="4" class="ce-note" placeholder="Waiting on their CPR card, behind on contacts…">${esc(S.drafts[k] ?? (w && w.why) ?? '')}</textarea></div>
    <div class="modal-foot">${w ? `<button class="btn" data-act="watchStop" data-sid="${s.sid}">Stop monitoring</button>` : ''}<button class="btn primary" data-act="watchSave" data-sid="${s.sid}">Save</button></div>
  </div></div>`;
}
function stationAskModal() {
  const a = S.stationAsk; if (!a) return '';
  const r = psychRows().find(x => x.row === a.row);
  return `<div class="overlay" data-act="stationCancel"><div class="modal confirm" data-stop>
    <div class="modal-head"><h2>Which ${PSY_LABEL[a.st].toLowerCase()} station?</h2><button class="x big" data-act="stationCancel" aria-label="Close">×</button></div>
    <div class="modal-body"><p>${esc(r ? shortName(r.name) : '')} is testing at:</p></div>
    <div class="modal-foot">${a.free.map(n => `<button class="btn primary" data-act="stationPick" data-n="${n}">${PSY_LABEL[a.st]} ${n}</button>`).join('')}</div></div></div>`;
}

function awStudentsView() {
  const everyone = students();
  const all = everyone.filter(s => !s.out); // counts and "behind" leave out students not attending
  const counts = {
    all: all.length,
    behind: all.filter(s => s.skill === 'behind').length,
    fixes: all.filter(s => s.fixes).length,
  };
  // (pre: the enrollment columns this view used to show before Academy Week; they're the Enrollment view now.)
  const pre = false, filter = S.filter;
  // Peer evaluation results (once any are in): a column, a pop-up section, and the suggestions card.
  const peers = peerStats(), peerEvals = (S.evals || []).filter(e => e.kind === 'peer'), hasPeer = peerEvals.length > 0;
  const awCols = pre ? [['textbook', 'Textbook'], ['next', 'Next'], ['final', 'Final'], ['orient', 'Orientation'], ['due', 'Due']]
    : [['pc', 'Patient contacts'], ['skills', 'Skills'], ['psy', 'Psychomotor'], ['awW', 'Last Class Paperwork'], ['dispo', 'Final Disposition'], ...(hasPeer ? [['peers', 'Peer evals']] : []), ['conduct', 'Conduct']];
  const apk = phoneCol(pre ? 'awPre' : 'aw', awCols), o = k => k === apk ? ' pc-on' : '';
  // A filter whose count dropped to 0 shows everyone again.
  const on = (filter === 'behind' && counts.behind) || (filter === 'fixes' && counts.fixes) ? filter : 'all';
  // Not attending Academy Week: no row here (they stay on the Roster until they're dropped or withdrawn).
  const shown = all.filter(s =>
    on === 'all' || (on === 'behind' && s.skill === 'behind') || (on === 'fixes' && s.fixes));

  // Who's behind on what, grouped by skill (for planning the next day).
  const bySkill = {};
  all.filter(s => s.skill === 'behind').forEach(s => s.behind.forEach(k => (bySkill[k] = bySkill[k] || []).push(s)));
  const order = DEFAULTS.skills.flatMap(g => g.items);
  const skillRows = Object.keys(bySkill).sort((a, b) => order.indexOf(a) - order.indexOf(b));

  const yes = v => v ? '<span class="em-yes">✓</span>' : '<span class="r-no">–</span>';
  const skillLabel = { on: 'On track', behind: 'Behind', done: 'Done' };

  // (Its filters, Evaluations and the Skills Tracking sheet button are up beside the view switcher: awTopRight().)
  return `${psychStrip()}
  ${!pre && skillRows.length ? `<section class="box shaded behind-card"><div class="box-head static"><h2>Behind by Skill</h2><span class="head-actions"><span class="muted small">for picking tomorrow’s scenarios</span> <button class="btn tiny" data-act="matchOpen">+ Additional Scenarios</button></span></div>
    <div class="behind-list">${skillRows.map(k => `<div><b>${esc(k)}</b> <span class="n">${bySkill[k].length}</span><span class="who">${bySkill[k].map(s => `<button class="link" data-act="openStudent" data-sid="${s.sid}">${esc(firstName(s.name))}</button>`).join(', ')}</span></div>`).join('')}</div>
  </section>` : ''}
  <section class="box table-box" data-keep-scroll="awTable">
    <table class="roster aw-table phone-cols ${pre ? 'enroll-table' : ''} ${hasPeer ? 'has-peer' : ''}">
      <thead>${(rs => `<tr><th ${rs}>#</th><th ${rs}>Student</th>${pre ? `<th class="c${o('textbook')}" data-k="textbook">Textbook</th><th class="c${o('next')}" data-k="next">Next</th><th class="c${o('final')}" data-k="final">Final</th><th class="c${o('orient')}" data-k="orient">Orientation</th><th class="c${o('due')}" data-k="due">Due: Next / Final</th>`
        : `<th class="c${o('pc')}" data-k="pc" ${rs}>Patient contacts</th><th class="c${o('skills')}" data-k="skills" ${rs}>Skills</th><th class="c psy-head psy-col${o('psy')}" data-k="psy" colspan="2"><button class="psy-head-btn" data-act="stationsOpen" title="Set stations: how many Medical and Trauma stations are running">Psychomotor Exam</button></th><th class="c${o('awW')}" data-k="awW" ${rs} title="${ROSTER_TIPS.awW}"><button class="psy-head-btn" data-act="bulkOpen" data-k="lcp" title="Mark Last Class Paperwork received for everyone">Last Class Paperwork</button></th><th class="c${o('dispo')}" data-k="dispo" ${rs} title="${ROSTER_TIPS.dispo}"><button class="psy-head-btn" data-act="bulkOpen" data-k="dispo" title="Set the final disposition for everyone">Final Disposition</button></th>`}${hasPeer ? `<th class="c${o('peers')}" data-k="peers" ${rs}>Peer evals</th>` : ''}<th class="c${o('conduct')}" data-k="conduct" ${rs}>Conduct</th></tr>
      ${pre ? '' : `<tr class="sub-head"><th class="c psy-col${o('psy')}" data-k="psy">Medical</th><th class="c psy-col${o('psy')}" data-k="psy">Trauma</th></tr>`}`)(pre ? '' : 'rowspan="2"')}</thead>
      <tbody>${shown.map(s => `<tr class="${s.out ? 'out' : ''}" data-act="openStudent" data-sid="${s.sid}">
        <td class="muted">${s.out ? '' : all.indexOf(s) + 1}</td>
        <td>${nameCell(s)}${minorTag(s)}${/^(paused|limited)$/i.test(s.status) ? ' <span class="tag">Limited</span>' : ''}${s.out ? ` <span class="tag">${outLabel(s)}</span>` : ''}${s.out ? '' : enrollTags(s, { enroll: pre })}</td>
        ${pre ? (p => `<td class="c${o('textbook')}" data-k="textbook">${yes(p.textbook)}</td><td class="c${o('next')}" data-k="next">${yes(p.paidNext)}</td><td class="c${o('final')}" data-k="final">${yes(p.paidFinal)}</td>
        <td class="c${o('orient')}" data-k="orient"><button class="cell-link" data-act="emLateOpen" data-sid="${p.sid}" title="Late enrollee: their own orientation">${p.orient ? monthDay(p.orient) + (p.late ? ' · ' + esc(p.time || 'time?') : '') : 'TBD'}</button></td>
        <td class="c${o('due')}" data-k="due"><button class="cell-link" data-act="emExtOpen" data-sid="${p.sid}" title="Extension: different payment deadlines">${p.next ? monthDay(p.next) : 'TBD'} / ${p.final ? monthDay(p.final) : 'TBD'}</button></td>`)(emPerson(s))
        : `<td class="c${o('pc')}" data-k="pc"><span class="pc-cell"><span></span>${(w => `<b class="pc-num ${w ? w.cls : ''}" data-act="openStudent" data-sid="${s.sid}" data-part="contacts" title="${esc(w ? w.title : 'Patient contacts')}">${s.contacts || 0}</b>`)(pwState(s))}${pwTag(s) || '<span></span>'}</span></td>
        <td class="c${o('skills')}" data-k="skills" data-part="skills"><span class="status ${s.skill}">${skillLabel[s.skill]}</span>${s.skill === 'behind' && s.behind.length ? `<span class="muted small"> ${esc(s.behind.join(', '))}</span>` : ''}</td>
        <td class="c psy-col${o('psy')}" data-k="psy">${rosterCell(s, 'psyMed')}</td><td class="c psy-col${o('psy')}" data-k="psy">${rosterCell(s, 'psyTrauma')}</td><td class="c${o('awW')}" data-k="awW">${rosterCell(s, 'awW')}</td><td class="c${o('dispo')}" data-k="dispo">${rosterCell(s, 'dispo')}</td>`}
        ${hasPeer ? `<td class="c${o('peers')}" data-k="peers" data-part="peers">${peerCell(peers[s.name])}</td>` : ''}
        <td class="c${o('conduct')}" data-k="conduct" data-part="attendance">${s.warns ? `<span class="badge">${s.warns}</span>` : '<span class="muted">–</span>'}</td>
      </tr>`).join('') || `<tr><td colspan="${(pre ? 8 : 9) + (hasPeer ? 1 : 0)}" class="empty">No students match.</td></tr>`}</tbody>
    </table>
  </section>
  ${psychExtras()}`;
}

// Phones: the Students tables show # · Student · one column, picked with these chips (remembered per view on this device).
function phoneCol(view, cols) { const k = pref('phoneCol-' + view); return cols.some(([c]) => c === k) ? k : cols[0][0]; }
function phoneColChips(view, cols, pick) {
  return `<div class="phone-col-chips on-phone-flex" role="tablist" aria-label="Column to show">${cols.map(([k, l]) =>
    `<button class="${k === pick ? 'on' : ''}" role="tab" aria-selected="${k === pick}" data-act="phoneCol" data-view="${view}" data-k="${k}">${String(l).replace(/<br>/g, ' ')}</button>`).join('')}</div>`;
}
// Under a name on the Students page (each one opens its pop-up): needs orientation date, late enrollee (the whole
// course), make-up orientation (until it's happened), $ overdue (a deadline passed, box not ticked in the sheet),
// $ extension (until the extended payments are ticked). From a month before Academy Week (enroll: false) only $ overdue.
function enrollTags(s, { enroll = true } = {}) {
  if (!S.studentsLoaded) return ''; // (until their saved dates are in, everyone would look overdue / undated)
  const p = emPerson(s), t = todayIso(), out = [];
  const tag = (label, act, cls = '') => out.push(`<button class="enroll-tag ${cls}" data-act="${act}" data-sid="${s.sid}">${label}</button>`);
  if (enroll && needsOrientDate(p)) tag('needs orientation date', 'emLateOpen', 'warn');
  if (enroll && p.late && !p.makeup) tag('late enrollee', 'emLateOpen');
  else if (enroll && p.late && p.makeup && p.orient >= t && !missedOrient(p)) tag('make-up orientation', 'emLateOpen');
  const overdue = (!p.paidNext && p.next && p.next < t) || (!p.paidFinal && p.final && p.final < t);
  if (overdue) tag('$ overdue', 'emExtOpen', 'warn');
  else if (enroll && ((p.ext.next && !p.paidNext) || (p.ext.final && !p.paidFinal))) tag('$ extension', 'emExtOpen');
  return out.length ? `<div class="enroll-tags">${out.join('<span class="dot">·</span>')}</div>` : '';
}

function firstName(name) {
  const nick = name.match(/\(([^)]+)\)/);
  if (nick) return nick[1];
  return name.includes(',') ? name.split(',')[1].trim().split(/\s+/)[0] : name.split(/\s+/)[0];
}

// On the Students page the number itself opens just their Patient Contacts.
// Their contact paperwork review, at a glance (approved = done done): { cls, tag, title }, or null (nothing submitted or reviewed).
function pwState(s) {
  const doc = S.studentsDoc[s.sid] || {}, rv = doc.pwReview || {}, pw = doc.paperwork || {};
  if (pwrFresh(s)) return { cls: 'pw-new', tag: 'to review', title: 'Resubmitted, not reviewed yet' };
  if (rv.status === 'approved') return { cls: 'pw-ok', tag: '', title: 'Paperwork approved' + (rv.by ? ' by ' + rv.by : '') };
  if (rv.status === 'revisions') return { cls: 'pw-fix', tag: 'fix', title: 'Needs revisions' + (rv.note ? ': ' + rv.note : '') };
  if (rv.status === 'rejected') return { cls: 'pw-rej', tag: 'rejected', title: 'Rejected' + (rv.note ? ': ' + rv.note : '') };
  if (pw.submitted) return { cls: 'pw-new', tag: 'to review', title: 'Paperwork submitted, not reviewed yet' };
  return null;
}
const pwTag = s => { const w = pwState(s); return w && w.tag ? `<span class="pw-tag ${w.cls}" data-part="contacts" title="${esc(w.title)}">${w.tag}</span>` : ''; };
function pcStepper(s, { row = false } = {}) {
  const w = pwState(s), ok = w && w.cls === 'pw-ok';
  // (taps count right away; one save a moment after the last one. In the pop-up, click the number to type it.)
  const saving = S.pcBusy[s.sid] || (S.pcPend[s.sid] && S.pcPend[s.sid].by);
  if (!row && S.pcType === s.sid) return `<span class="stepper pc-typing" data-stop><input id="pc-type-${s.sid}" class="pc-type" data-pctype="${s.sid}" inputmode="numeric" maxlength="2" value="${s.contacts}" aria-label="Patient contacts"></span>`;
  return `<span class="stepper ${saving ? 'saving' : ''}" data-stop>
    <button data-act="pc" data-sid="${s.sid}" data-by="-1" aria-label="One less">−</button>
    <b class="${row ? 'pc-num' : 'pc-tap'} ${w ? w.cls : ''}" ${row ? `data-act="openStudent" data-sid="${s.sid}" data-part="contacts"` : `data-act="pcType" data-sid="${s.sid}"`} title="${esc(w ? w.title : row ? 'Patient contacts' : 'Click to type the number')}">${ok && !row ? '✓ ' : ''}${s.contacts}</b>
    <button data-act="pc" data-sid="${s.sid}" data-by="1" aria-label="One more">+</button></span>`;
}

/* ---------- Students page: Roster / Enrollment / Academy Week ----------
   A cohort opens here. Roster: one row per student, a column per stage of the course, each from the cohort sheet's
   roster (s.cells, by column letter). Clicking a cell opens a small pop-up to change it; changes go straight to the
   sheet (Sheets.setCells), so the sheet stays the full backup. Enrollment: the Student Emails table. Academy Week:
   patient contacts, skills, conduct, peer evals. Clicking a name opens their student page (drawer()). */
const STU_MODES = [['roster', 'Roster'], ['aw', 'In-Person']]; // (In-Person: everything done at Academy Week)
// Which tab: Roster when a cohort opens and from Course; Academy Week from an Academy Week page (the Students button).
const stuMode = () => STU_MODES.some(([k]) => k === S.stuMode) ? S.stuMode : 'roster';
// The Student Hub's assignments (the ones that count), by the roster column each one ticks. P is a number: done at 10.
const PORTAL_ASSIGNMENTS = [[RC.fcp, 'First Class Paperwork'], [RC.orient, 'Orientation Roster'], [RC.cpr, 'CPR Card'], [RC.fp, 'Fingerprinting'],
  [RC.agree, 'Clinical Agreement'], [RC.vitals, 'Vital Signs Practice'], [RC.clear, 'Clinical Readiness'], [RC.contacts, 'Clinical Paperwork & Patient Contacts'],
  [RC.comp, 'Academy Week Attestation'], [RC.prep, 'Test Prep Practice Quiz']];
// The student page's Assignments card: the same minus patient contacts (they're under Clinicals), Academy Week
// Attestation last (it's the last thing they do: attesting they've done everything else).
const courseAssignments = () => { const a = PORTAL_ASSIGNMENTS.filter(([L]) => L !== RC.contacts && L !== RC.comp), i = a.findIndex(([L]) => L === RC.clear);
  if (reviewReq()) a.splice(i, 0, [RC.review, 'Patient Assessment Demonstration']);
  return [...a, [RC.comp, 'Academy Week Attestation']]; };
/* Clinicals (student page, Coursework tab), kept on their students/{sid} doc:
   rideAlongs { how: 'Requested'|'Self Scheduled', agency, date (yyyy-MM-dd), by } — the Student Hub fills it in (Schedule
     Ride Alongs card or a Clinical Request); you can change it (a student who self-scheduled may still need your help).
   paperwork { submitted: true, at } — the Student Hub, when they submit their contact sheets (5+) + Clinical Training Record.
   pwReview { status: 'approved'|'revisions'|'rejected', note, at, by } — set here; the student sees it (with the note)
     on their Patient Contacts card. */
// Clinical clearance (before clinical shifts): every one of these done = Cleared. Same rule on the Roster, the student
// page, exports, and the partner site (Partner script). CPR and the background check aren't part of it (not needed
// to start clinicals; they keep their own columns).
// Cohorts whose roster has the Review Session column headed (N, RC.review; Spring 2027 on) also need it: attend a review
// session and demonstrate a patient assessment (you mark it: Review Sessions pop-up or their Clearance pop-up).
const reviewReq = () => !!(S.sheet && S.sheet.reviewAssess);
// Clinical Clearance (Dec 21): what must be done before clinical shifts, like the portal's pre-clinical check and the
// Clinical Agreement's list. Classes with portal quizzes: Modules 1–2 (every Ch 1–15 quiz, Pharmacology and both module
// exams taken) and the Clinical Readiness Quiz (passed); then Vital Signs Practice, the Review Session (rosters with that
// column) and the Readiness attestation. The Clinical Agreement is a Day 1 item (Getting Started), not part of it.
const MOD12_KEYS = QZ_KEYS.filter(k => (/^\d+$/.test(k) && Number(k) <= 15) || k === 'pharm' || k === 'exam-1' || k === 'exam-2');
const mod12Done = s => MOD12_KEYS.filter(k => gbEff(s.sid, k).v != null).length;
const clearItems = () => [...(svPortalClass() ? [['mods12', 'Modules 1–2', 'status'], ['qz:ride', 'Clinical Readiness Quiz', 'status']] : []),
  [RC.vitals, 'Vital Signs Practice'], ...(reviewReq() ? [[RC.review, 'Patient Assessment Demonstration']] : []), [RC.clear, 'Clinical Readiness attestation']];
const clearDone = s => clearItems().filter(([L]) => assignDone(s, L)).length;
const isCleared = s => clearDone(s) === clearItems().length;
const PW_REVIEWS = [['approved', 'Approved'], ['revisions', 'Needs revisions'], ['rejected', 'Rejected']];
const meName = () => amHelper() ? hpFirst(S.helper && S.helper.name) || 'Helper' : /^nbrown@/i.test((S.user && S.user.email) || '') ? 'Nick' : 'Bella';
const shortWhen = v => { if (!v) return ''; const d = typeof v === 'number' ? new Date(v) : isIsoDate(v) ? parseIso(v) : new Date(v); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
// Where they're doing their clinical shifts: Elevate EMS (a Clinical Request; the site once you know it) or their own agency.
function siteText(s, noDate) {
  const r = (S.studentsDoc[s.sid] || {}).rideAlongs || { how: cellsOf(s)[RC.sched] || '' }; // (column P when the app has nothing)
  if (!r.how) return '<span class="muted">Not scheduled yet</span>';
  const where = r.how === 'Requested' ? 'Elevate EMS' + (r.agency ? ' · ' + esc(r.agency) : '') : (r.agency ? esc(r.agency) : 'Self-scheduled');
  return where + (r.date && !noDate ? ` <span class="muted small">· ${esc(shortWhen(r.date))}</span>` : '');
}
// (Dec 29) Their clinical site, read-only: it comes from their portal (a Clinical Request: LifeCare / Out-of-State / ESS,
// or self-scheduled with their agency), so nothing typed here can override it.
function raView(s) {
  const r = (S.studentsDoc[s.sid] || {}).rideAlongs || {}, q = raReq(s);
  return `<div class="ra-ed"><p class="mini-head">Clinical site</p><p class="ra-view">${siteText(s, true)}</p>
    ${r.date ? `<p class="muted small">${r.by ? 'Last changed by ' + esc(r.by) : 'From their portal'} · ${esc(shortWhen(r.date))}</p>` : ''}
    ${q ? `<p class="ra-view"><b>Shifts requested (submitted ${esc(q.when)}):</b> ${q.count}</p>${q.list}` : ''}</div>`;
}
// (Dec 29) What they asked for in their portal: how many shifts and their dates (LifeCare / Out-of-State: what they typed;
// ESS: their shift lines as written in the portal; the email they actually sent can differ).
function raReq(s) {
  const r = (S.studentsDoc[s.sid] || {}).rideAlongs || {}, n = Number(r.shifts) || 0, avail = String(r.avail || '').trim();
  if (r.how !== 'Requested' || (!n && !avail)) return null;
  const lines = avail.split('\n').map(x => x.trim()).filter(Boolean), ess = /^ESS/.test(r.agency || '');
  return { when: shortWhen(r.date) || '–', count: n ? n + ' shift' + (n === 1 ? '' : 's') : 'number not given',
    list: lines.length > 1 || ess ? `<ul class="ra-req">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>${ess ? '<p class="muted small">As written in the portal; their email to ESS may differ.</p>' : ''}`
      : lines.length ? `<p class="ra-req-d">Dates: ${esc(lines[0])}</p>` : '' };
}
const raReqDd = s => { const q = raReq(s); return q ? `<dt>Shifts requested</dt><dd>${q.count} <span class="muted small">(submitted ${esc(q.when)})</span>${q.list}</dd>` : ''; };
// Their submitted contact sheets + Clinical Training Record, and your review (Review contacts: pwrModal).
function pwBlock(s) {
  const doc = S.studentsDoc[s.sid] || {}, pw = doc.paperwork || {}, rv = doc.pwReview || {};
  const word = { approved: 'Approved', revisions: 'Needs revisions', rejected: 'Rejected' }[rv.status] || '';
  const fresh = pwrFresh(s);
  return `<dt>Paperwork</dt><dd>${pw.submitted ? `<span class="em-yes">✓</span> Submitted${pw.at ? ` <span class="muted small">· ${esc(shortWhen(pw.at))}</span>` : ''}` : '<span class="muted">Not submitted</span>'}</dd>
    <dt>Review</dt><dd>${word && !fresh ? `<span class="pw-st ${rv.status}">${word}</span> <span class="muted small">${esc(rv.by || '')}${rv.at ? ' · ' + esc(shortWhen(rv.at)) : ''}</span>`
      : pw.submitted ? `<span class="muted">${fresh ? 'Resubmitted · not reviewed yet' : 'Not reviewed yet'}</span>` : '<span class="muted">Nothing to review until they submit.</span>'}
</dd>`;
}
// Coursework → Clinical overview: Paperwork ("Submitted Dec 20") and Review ("Needs revisions · Bella · Dec 21"), read-only.
function pwLine(s) {
  const pw = (S.studentsDoc[s.sid] || {}).paperwork || {};
  return pw.submitted ? 'Submitted' + (pw.at ? ' ' + esc(shortWhen(pw.at)) : '') : '<span class="muted">Not submitted</span>';
}
function pwRevLine(s) {
  const doc = S.studentsDoc[s.sid] || {}, pw = doc.paperwork || {}, rv = doc.pwReview || {};
  if (pwrFresh(s)) return '<span class="muted">Resubmitted · not reviewed yet</span>';
  if (!rv.status) return `<span class="muted">${pw.submitted ? 'Not reviewed yet' : '–'}</span>`;
  return `<span class="pw-st ${rv.status}">${PW_WORD[rv.status]}</span> <span class="muted small">· ${esc(rv.by || '')}${rv.at ? ' · ' + esc(shortWhen(rv.at)) : ''}</span>`;
}
// Patient Contacts tab: how many (from their submissions; Change for a correction), clinical site, the paperwork and
// Review contacts, and your review's notes (read-only; the review before it faded).
function pcTab(s) {
  const doc = S.studentsDoc[s.sid] || {}, rv = doc.pwReview || {}, n = s.contacts || 0;
  const count = S.pcType === s.sid ? pcStepper(s)
    : `<b>${n}</b> of ${CONTACTS_DONE} <button class="link pct-chg" data-act="pcType" data-sid="${s.sid}">Change</button>`;
  const notes = (x, old) => {
    if (!x || !x.status) return '';
    const items = Object.entries(x.items || {}).sort(([a], [b]) => a === 'tr' ? -1 : b === 'tr' ? 1 : Number(a) - Number(b));
    return `<div class="pct-rv ${old ? 'old' : ''}"><p class="pct-rv-h"><span class="pw-st ${old ? '' : x.status}">${PW_WORD[x.status]}</span> <span class="muted small">· ${[x.by, x.at ? shortWhen(x.at) : '', old ? 'earlier review' : ''].filter(Boolean).map(esc).join(' · ')}</span></p>
      ${x.note ? `<p><b>${x.status === 'revisions' ? 'All contacts' : x.status === 'approved' ? 'Note' : 'Why'}:</b> ${esc(x.note)}</p>` : ''}
      ${items.map(([k, v]) => `<p><b>${esc(pwrLabel(k))}${(x.good || {})[k] ? ' <span class="pw-st approved">(looks good)</span>' : ''}${v ? ':' : ''}</b> ${esc(v)}</p>`).join('')}</div>`;
  };
  return `${pcBtns(s)}<div class="sp-cards">
    <section class="sp-card sp-clin"><h3>Clinical overview</h3><dl class="sp-kv"><!-- (Dec 29: the same lines as Coursework's Clinical overview; Clinical site and Contacts editable here) -->
      <dt>Clearance</dt><dd><button class="clr-pill ${isCleared(s) ? 'on' : ''}" data-act="cellEd" data-sid="${s.sid}" data-k="ride" title="What's done and what's missing">${isCleared(s) ? '✓ Cleared' : `Not cleared · ${clearDone(s)} of ${clearItems().length}`}</button></dd>
      <dt>Clinical site</dt><dd>${siteText(s)}</dd>
      ${raReqDd(s)}
      <dt>Contacts</dt><dd>${count}</dd>
      ${pwBlock(s)}</dl></section>
    <section class="sp-card pct-notes"><h3>Review notes</h3>${notes(rv) || '<p class="muted small">No review yet.</p>'}${notes(rv.prev, true)}</section>
  </div>`;
}
/* ---------- Patient Contacts tab buttons (Dec 21): Review contacts, Add paper contacts, Combine into one PDF (their folder: the icon by their name) ----------
   Paper contacts (Academy Week's simulated ones, turned in on paper): the scan / photos → one PDF in their folder by the
   Student Hub's names ("… - Patient Contacts #6-10.pdf"), so Review contacts lists it; their count goes up to match.
   Combine: the Training Record, then every contact in order (digital and paper) → one PDF, downloaded and saved in their
   folder as "… - All Patient Contacts.pdf" (replaced each time). pdf-lib, loaded the first time it's needed. */
const PC_ICONS = {
  rev: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/></svg>',
  paper: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 12v6M9 15h6"/></svg>',
  pdf: '<svg viewBox="0 0 24 24"><path d="M8 4h8M6 8h12M5 12h14v8H5z"/></svg>',
};
function pcBtns(s) {
  const busy = S.pcCombine === s.sid;
  return `<div class="pct-btns">
    <button class="sbtn primary" data-act="pwrOpen" data-sid="${s.sid}">${PC_ICONS.rev}Review contacts</button>
    <button class="sbtn" data-act="pcPaperOpen" data-sid="${s.sid}">${PC_ICONS.paper}Add paper contacts</button>
    <button class="sbtn" data-act="pcCombine" data-sid="${s.sid}" ${busy ? 'disabled' : ''}>${PC_ICONS.pdf}${busy ? 'Combining…' : 'Combine into one PDF'}</button>
  </div>`;
}
function pcPaperModal() {
  const p = S.pcPaper, s = studentBySid(p.sid); if (!s) return '';
  const n = f => `<input type="number" min="1" max="30" inputmode="numeric" class="pcp-n" data-pcp="${f}" value="${p[f]}">`;
  return `<div class="overlay" data-act="pcPaperClose"><div class="modal confirm pcp" data-stop>
    <div class="modal-head"><h2>Add paper contacts <span class="muted small">${esc(s.name)}</span></h2><button class="x big" data-act="pcPaperClose" aria-label="Close">×</button></div>
    <div class="modal-body">
      <label class="ce-row"><span>Scan or photos</span><input type="file" id="pcp-file" accept="application/pdf,image/*" multiple></label>
      <p class="muted small">${p.files.length ? p.files.length + ' file' + (p.files.length === 1 ? '' : 's') + ': ' + p.files.map(f => esc(f.name)).join(', ') : 'A PDF, or one photo per page (they’re put together in this order).'}</p>
      <div class="ce-row"><span>Contacts</span><span class="pcp-range">#${n('from')} to #${n('to')}</span></div>
      <p class="muted small">They have ${s.contacts || 0} now; this makes it ${Math.max(s.contacts || 0, p.to)}.</p>
    </div>
    <div class="modal-foot"><button class="btn" data-act="pcPaperClose">Cancel</button><button class="btn primary" data-act="pcPaperSave" ${p.busy || !p.files.length ? 'disabled' : ''}>${p.busy ? 'Saving…' : 'Save to their folder'}</button></div>
  </div></div>`;
}
// pdf-lib, the first time (cdnjs doesn't have it; jsDelivr does).
let pdfLibP = null;
function pdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  return pdfLibP = pdfLibP || new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
    sc.integrity = 'sha512-z8IYLHO8bTgFqj+yrPyIJnzBDf7DDhWwiEsk4sY+Oe6J2M+WQequeGS7qioI5vT6rXgVRb4K1UVQC5ER7MKzKQ=='; sc.crossOrigin = 'anonymous'; // (tamper check)
    sc.onload = () => res(window.PDFLib); sc.onerror = () => { pdfLibP = null; rej(new Error('Couldn’t load the PDF tool. Check the connection and try again.')); }; document.head.appendChild(sc); });
}
// Any picture the browser can show → JPEG bytes (iPhone HEIC photos too, where the browser can open them).
function imgToJpeg(blob) {
  return new Promise((res, rej) => { const u = URL.createObjectURL(blob), im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); URL.revokeObjectURL(u);
      c.toBlob(b => b ? b.arrayBuffer().then(x => res({ bytes: new Uint8Array(x), w: im.naturalWidth, h: im.naturalHeight })) : rej(new Error('Couldn’t read a picture.')), 'image/jpeg', 0.88); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Couldn’t read a picture (' + (blob.name || blob.type) + ').')); }; im.src = u; });
}
// Blobs (PDFs and pictures) → one PDF's bytes. Pictures get a letter-size page each, scaled to fit.
async function pdfJoin(blobs) {
  const { PDFDocument } = await pdfLib(), out = await PDFDocument.create();
  for (const b of blobs) {
    if (/pdf/i.test(b.type)) { const src = await PDFDocument.load(await b.arrayBuffer(), { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach(pg => out.addPage(pg)); }
    else if (/svg/i.test(b.type)) continue; // (sample mode's pretend pages)
    else {
      const j = await imgToJpeg(b), img = await out.embedJpg(j.bytes), W = 612, H = 792, k = Math.min((W - 36) / j.w, (H - 36) / j.h);
      const pg = out.addPage([W, H]); pg.drawImage(img, { x: (W - j.w * k) / 2, y: (H - j.h * k) / 2, width: j.w * k, height: j.h * k });
    }
  }
  if (!out.getPageCount()) throw new Error('Nothing to put in the PDF.');
  return out.save();
}
async function pcPaperSave() {
  const p = S.pcPaper, s = p && studentBySid(p.sid); if (!s || p.busy) return;
  const from = Number(p.from), to = Number(p.to);
  if (!(from >= 1 && to >= from && to <= 30)) { toast('Check the contact numbers.'); return; }
  p.busy = true; render();
  try {
    const bytes = await pdfJoin(p.files);
    await Sheets.saveContactFile(S.cohortKey, s, { kind: 'paper', from, to, data: bytesB64(bytes) });
    const by = Math.max(s.contacts || 0, to) - (s.contacts || 0);
    S.pcPaper = null; render();
    if (by > 0) await changePc(s.sid, by, { now: true });
    toast('Saved ' + (to > from ? 'contacts #' + from + '–' + to : 'contact #' + from) + ' to their folder.');
  } catch (e) { p.busy = false; render(); toast('Couldn’t save: ' + e.message); }
}
async function pcCombine(sid) {
  const s = studentBySid(sid); if (!s || S.pcCombine) return;
  S.pcCombine = sid; render();
  try {
    const list = ((await Sheets.contactFiles(S.cohortKey, s)).files || []);
    if (!list.length) throw new Error('No contact files in their folder yet.');
    const blobs = await Promise.all(list.map(f => PWR_FILES[f.id] && PWR_FILES[f.id].blob ? PWR_FILES[f.id].blob : pcFileBlob(sid, f))); // (all at once; ones already loaded aren't downloaded again)
    const bytes = await pdfJoin(blobs), name = s.name + ' - All Patient Contacts.pdf';
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    let saved = true;
    try { await Sheets.saveContactFile(S.cohortKey, s, { kind: 'all', data: bytesB64(bytes) }); } catch (e) { saved = false; }
    toast('Downloaded ' + name + (saved ? ' and saved a copy in their folder.' : '. (The copy in their folder didn’t save: the Admin script may need its new version.)'));
  } catch (e) { toast('Couldn’t combine: ' + e.message); }
  S.pcCombine = null; render();
}
/* ---------- Review contacts (Dec 2026) ----------
   Their files on the left (Training Record, Contact #1…, a combined file as one: "#5–7"; Admin script contactFiles /
   contactFile, read straight from their Student Records folder), a tall notepad on the right: "For all contacts" plus a
   note under each item, then Approved / Needs revisions / Rejected and Send to student. Saved as students/{sid}.pwReview
   { status, note, items { tr | "3": note }, at, by, from ("Instructor Brown": their My Contacts page), prev } and as the
   note on their roster Patient Contacts cell. A new submission since the last review starts a clean notepad, with that
   review faded under each item for reference (kept as prev once the next review is sent). */
const PW_FROM = 'Instructor Brown'; // (Bella and Nick both)
const PW_WORD = { approved: 'Approved', revisions: 'Needs revisions', rejected: 'Rejected' };
// They've submitted again since the last review.
const pwrFresh = s => { const doc = S.studentsDoc[s.sid] || {}, pw = doc.paperwork || {}, rv = doc.pwReview || {};
  return !!(rv.status && pw.submitted && pw.at && new Date(pw.at).getTime() > (Number(rv.at) || 0)); };
const pwrLabel = (k, to, short) => k === 'tr' ? (short ? 'Training Record' : 'Clinical Training Record')
  : to && to > Number(k) ? (short ? '#' + k + '–' + to : 'Patient Contacts #' + k + '–' + to) : (short ? '#' + k : 'Patient Contact #' + k);
// What the notepad starts from (this round's review, unless they've resubmitted) and what shows faded (the review before).
function pwrBase(s) {
  const rv = (S.studentsDoc[s.sid] || {}).pwReview || {};
  return pwrFresh(s) ? { base: {}, ref: rv } : { base: rv, ref: rv.prev || null };
}
// An item marked Looks good (pwReview.good { k: true }): an example to keep, not something to fix (Dec 21).
const pwrGood = (s, k) => { const v = S.drafts['pwr-g-' + k]; return v !== undefined ? v === '1' : !!((pwrBase(s).base.good || {})[k]); };
const pwrDraft = (s, k) => { const { base } = pwrBase(s); const v = S.drafts['pwr-' + k];
  return v !== undefined ? v : k === 'st' ? base.status || '' : k === 'all' ? base.note || '' : ((base.items || {})[k.slice(2)] || ''); };
// Every item: their files, plus any item a review has a note on that isn't a file any more.
function pwrItems(s) {
  // (Before their files arrive: the Training Record and #1… their count, so the notepad's there right away; f undefined = not known yet.)
  const r = S.pwr, { base, ref } = pwrBase(s), wait = !r.files;
  const out = wait ? Array.from({ length: Math.max(1, Math.min(30, s.contacts || 0)) }, (_, i) => ({ k: String(i + 1), to: null, f: undefined })) : r.files.map(f => ({ k: f.k, to: f.to, f }));
  [base, ref].forEach(x => Object.keys((x && x.items) || {}).forEach(k => { if (!out.some(i => i.k === k)) out.push({ k, to: null, f: wait ? undefined : null }); }));
  if (!out.some(i => i.k === 'tr')) out.unshift({ k: 'tr', to: null, f: wait ? undefined : null });
  return out.sort((a, b) => a.k === 'tr' ? -1 : b.k === 'tr' ? 1 : Number(a.k) - Number(b.k));
}
function pwrModal() {
  const r = S.pwr, s = studentBySid(r.sid); if (!s) return '';
  const doc = S.studentsDoc[s.sid] || {}, pw = doc.paperwork || {}, { ref } = pwrBase(s), st = pwrDraft(s, 'st'), items = pwrItems(s);
  const refNote = (x, k) => { const v = x && (k === 'all' ? x.note : (x.items || {})[k]); return v ? `<p class="pwr-ref"><span>${esc(PW_WORD[x.status] || 'Last review')} · ${esc(shortWhen(x.at))}${k !== 'all' && (x.good || {})[k] ? ' · looks good' : ''}</span>${esc(v)}</p>` : ''; };
  const area = (k, ph) => `<textarea id="pwr-${k}" data-draft="pwr-${k}" data-pwr-k="${k === 'all' ? '' : k.slice(2)}" data-grow rows="2" placeholder="${ph}">${esc(pwrDraft(s, k))}</textarea>`;
  const allLabel = st === 'approved' ? 'Note to the student <span class="muted small">(optional: they see it from ' + PW_FROM + ')</span>'
    : st === 'rejected' ? 'Why <span class="muted small">(they see this)</span>' : 'For all contacts';
  const pad = `<div class="pwr-blk pwr-all"><h4>${allLabel}</h4>${area('all', st === 'approved' ? 'Great work on your contacts!' : 'General feedback applied to multiple/all contacts')}${refNote(ref, 'all')}</div>
    ${st === 'approved' || st === 'rejected' ? '' : items.map(i => `<div class="pwr-blk ${r.cur === i.k ? 'on' : ''}" data-pwr-blk="${i.k}">
      <div class="pwr-hrow"><button class="pwr-h" data-act="pwrGo" data-k="${i.k}">${esc(pwrLabel(i.k, i.to))}${i.f === null ? ' <span class="muted small">(no file)</span>' : ''}</button><div class="pwr-good"><button class="${pwrGood(s, i.k) ? '' : 'on fix'}" data-act="pwrGood" data-k="${i.k}" data-v="0">Needs a fix</button><button class="${pwrGood(s, i.k) ? 'on good' : ''}" data-act="pwrGood" data-k="${i.k}" data-v="1">Looks good</button></div></div>
      ${area('i-' + i.k, pwrGood(s, i.k) ? 'What’s good about this one' : 'What to fix on this one')}${refNote(ref, i.k)}</div>`).join('')}`;
  const tabs = items.filter(i => i.f).map(i => `<button class="${r.cur === i.k ? 'on' : ''}" data-act="pwrGo" data-k="${i.k}">${esc(pwrLabel(i.k, i.to, true))}</button>`).join('');
  return `<div class="overlay" data-act="pwrClose"><div class="modal pwr" data-stop>
    <div class="modal-head"><h2>Review contacts <span class="muted small">${esc(s.name)}${pw.at ? ' · submitted ' + esc(shortWhen(pw.at)) : ''}</span></h2>
      <button class="sbtn pwr-comb" data-act="pcCombine" data-sid="${s.sid}" ${S.pcCombine ? 'disabled' : ''}>${PC_ICONS.pdf}${S.pcCombine ? 'Combining…' : 'Combine into one PDF'}</button>
      <button class="x big" data-act="pwrClose" aria-label="Close">×</button></div>
    <div class="modal-body pwr-body">
      <div class="pwr-left">
        ${r.files ? `<div class="pwr-bar"><div class="pwr-tabs">${tabs || '<span class="muted small">No contact files in their folder yet.</span>'}</div>
          <span class="pwr-ctl"><button class="btn tiny" data-act="pwrStep" data-v="-1" aria-label="Previous">‹</button><button class="btn tiny" data-act="pwrStep" data-v="1" aria-label="Next">›</button>
          <span class="pwr-zoom"><button class="btn tiny" data-act="pwrZoom" data-v="-1" aria-label="Zoom out">−</button><button class="btn tiny" data-act="pwrZoom" data-v="0">Fit</button><button class="btn tiny" data-act="pwrZoom" data-v="1" aria-label="Zoom in">+</button></span></span></div>` : ''}
        <div class="pwr-view" id="pwrView">${pwrViewer()}</div>
      </div>
      <div class="pwr-right">
        <div class="pwr-pad" data-keep-scroll="pwrpad">${pad}</div>
        <div class="pwr-foot">
          <div class="seg wide pwr-seg">${Object.entries(PW_WORD).filter(([v]) => v !== 'rejected' || st === 'rejected').map(([v, l]) => // (Rejected: not offered since Dec 21; an old one still shows)
           `<button class="${st === v ? 'on ' + v : ''}" data-act="pwrSt" data-v="${v}">${l}</button>`).join('')}</div>
          <div class="pwr-send"><button class="btn primary" data-act="pwrSend" ${r.busy || !st ? 'disabled' : ''}>${r.busy ? 'Sending…' : 'Send to student'}</button>
            ${(doc.pwReview || {}).status ? `<button class="link" data-act="pwrClear" ${r.busy ? 'disabled' : ''}>Clear review</button>` : ''}</div>
        </div>
      </div>
    </div></div></div>`;
}
// The file on the left (only this part is redrawn when you move between items or zoom).
function pwrViewer() {
  const r = S.pwr; if (!r) return '';
  if (r.err) return `<p class="pwr-msg">Couldn’t load their files: ${esc(r.err)}</p>`;
  if (!r.files) return '<p class="pwr-msg muted">Loading their files…</p>';
  const f = (r.files.find(x => x.k === r.cur) || {});
  if (!f.id) return `<p class="pwr-msg muted">${r.files.length ? 'There’s no file for this one in their folder.' : 'No contact files in their folder yet.'}</p>`;
  const u = (r.urls || {})[f.id];
  if (u === false) return '<p class="pwr-msg">Couldn’t open this file. Try Their folder.</p>';
  if (!u) return '<p class="pwr-msg muted">Loading…</p>';
  return /pdf/i.test(f.mime) ? `<iframe class="pwr-pdf" src="${u}#view=FitH" title="${esc(f.name)}"></iframe>`
    : `<img class="pwr-img" src="${u}" alt="${esc(f.name)}" style="width:${Math.round((r.zoom || 1) * 100)}%">`;
}
// Their files, kept until the app's refreshed (file id → { url, blob }; false = couldn't be read): reopening Review
// contacts, or Combine into one PDF, doesn't download them again. A changed file has a new id (the Hub saves a new copy).
const PWR_FILES = {};
async function pwrFetch(f) {
  const r = S.pwr; if (!r || !f || PWR_FILES[f.id] !== undefined) return;
  PWR_FILES[f.id] = null; // (on its way)
  try { const b = await pcFileBlob(r.sid, f); PWR_FILES[f.id] = { url: URL.createObjectURL(b), blob: b }; }
  catch (e) { PWR_FILES[f.id] = false; }
  const now = S.pwr; // (the window that's open now: it may have been closed and reopened while this downloaded)
  if (now && now.sid === r.sid) { now.urls = { ...(now.urls || {}), [f.id]: PWR_FILES[f.id] ? PWR_FILES[f.id].url : false }; if (f.k === now.cur) pwrPaint(); }
}
async function pcFileBlob(sid, f) {
  const o = await Sheets.contactFile(S.cohortKey, studentBySid(sid), f.id), bin = atob(o.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: o.mime || f.mime });
}
// Moving between items: just the viewer and the highlighted note (typing isn't interrupted).
function pwrPaint(scroll) {
  const r = S.pwr, v = document.getElementById('pwrView'); if (!r || !v) { render(); return; }
  v.innerHTML = pwrViewer();
  document.querySelectorAll('.pwr-tabs button').forEach(b => b.classList.toggle('on', b.dataset.k === r.cur));
  document.querySelectorAll('[data-pwr-blk]').forEach(b => b.classList.toggle('on', b.dataset.pwrBlk === r.cur));
  if (scroll) { const b = document.querySelector(`[data-pwr-blk="${r.cur}"]`); if (b) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
async function pwrOpen(sid) {
  const s = studentBySid(sid); if (!s) return;
  Object.keys(S.drafts).filter(k => /^pwr-/.test(k)).forEach(k => delete S.drafts[k]);
  const r = S.pwr = { sid, files: null, cur: 'tr', zoom: 1, urls: {} };
  render();
  try {
    const o = await Sheets.contactFiles(S.cohortKey, s);
    if (S.pwr !== r) return;
    r.files = o.files || []; r.folderUrl = o.folderUrl || '';
    if (r.files.length && !r.files.some(f => f.k === 'tr')) r.cur = r.files[0].k;
    // All of them at once (each usually ready by the time you click to it); ones already here show right away.
    r.files.forEach(f => { const c = PWR_FILES[f.id]; if (c) r.urls[f.id] = c.url; else if (c === false) r.urls[f.id] = false; else pwrFetch(f); });
  } catch (e) { if (S.pwr === r) r.err = e.message; }
  if (S.pwr === r) render();
}
function pwrClose() {
  const r = S.pwr; if (!r || r.busy) return;
  Object.keys(S.drafts).filter(k => /^pwr-/.test(k)).forEach(k => delete S.drafts[k]);
  S.pwr = null; render();
}
// The note on their roster Patient Contacts cell: "Reviewed 12/21 · Needs revisions (Bella)", then All / TR / #3 lines.
function pwrSheetNote(rv, s) {
  if (!rv) return '';
  const d = new Date(rv.at), items = pwrItems(s);
  return ['Reviewed ' + (d.getMonth() + 1) + '/' + d.getDate() + ' · ' + PW_WORD[rv.status] + ' (' + rv.by + ')',
    rv.note ? (rv.status === 'revisions' ? 'All: ' : rv.status === 'approved' ? 'Note: ' : 'Why: ') + rv.note : '',
    ...Object.entries(rv.items || {}).sort(([a], [b]) => a === 'tr' ? -1 : b === 'tr' ? 1 : Number(a) - Number(b)).map(([k, v]) => { const i = items.find(x => x.k === k) || {}; return (k === 'tr' ? 'TR' : pwrLabel(k, i.to, true)) + ((rv.good || {})[k] ? ' (looks good)' : '') + (v ? ': ' + v : ''); })].filter(Boolean).join('\n');
}
async function pwrSave(clear) {
  const r = S.pwr, s = r && studentBySid(r.sid); if (!s || r.busy) return;
  const old = (S.studentsDoc[s.sid] || {}).pwReview || null;
  let rv = null;
  if (!clear) {
    const status = pwrDraft(s, 'st'), note = String(pwrDraft(s, 'all')).trim(), items = {}, good = {};
    if (status === 'revisions') pwrItems(s).forEach(i => { const v = String(pwrDraft(s, 'i-' + i.k)).trim(), g = pwrGood(s, i.k) && !!(v || S.drafts['pwr-g-' + i.k] === '1' || (pwrBase(s).base.good || {})[i.k]);
      if (g) { items[i.k] = v; good[i.k] = true; } else if (v) items[i.k] = v; }); // (Looks good counts with or without a note)
    if (!status) { toast('Pick Approved, Needs revisions or Rejected.'); return; }
    if (status === 'revisions' && !note && !Object.keys(items).some(k => !good[k])) { toast('Add general feedback or a Needs a fix note on one of them.'); return; }
    if (status === 'rejected' && !note) { toast('Add a note so they know why.'); return; }
    const prev = old && old.status ? (pwrFresh(s) ? { status: old.status, note: old.note || '', items: old.items || {}, good: old.good || {}, at: old.at } : old.prev || null) : null;
    rv = { status, note, items, good, at: Date.now(), by: meName(), from: PW_FROM, prev };
  }
  r.busy = true; render();
  try {
    await Store.set(P('students/' + s.sid), { pwReview: null }); // (cleared first: a merge kept notes you'd removed, Dec 21)
    if (rv) await Store.set(P('students/' + s.sid), { pwReview: rv });
    let sheetOk = true;
    try { await Sheets.setContactsNote(S.cohortKey, s, pwrSheetNote(rv, s)); } catch (e) { sheetOk = false; }
    r.busy = false; pwrClose();
    toast((rv ? 'Sent to ' + shortName(s.name) + '.' : 'Review cleared.') + (sheetOk ? '' : ' (The roster cell note didn’t update: the Admin script may need its new version.)'));
  } catch (e) { r.busy = false; render(); toast('Couldn’t save: ' + e.message); }
}
async function pwrAct(a, d) {
  const r = S.pwr;
  switch (a) {
    case 'pwrOpen': pwrOpen(d.sid); return true;
    case 'pwrClose': pwrClose(); return true;
    case 'pwrGo': if (r) { r.cur = d.k; pwrPaint(true); } return true;
    case 'pwrStep': if (r && r.files && r.files.length) { const i = r.files.findIndex(f => f.k === r.cur), n = Math.min(r.files.length - 1, Math.max(0, (i < 0 ? 0 : i) + Number(d.v)));
      r.cur = r.files[n].k; pwrPaint(true); } return true;
    case 'pwrZoom': if (r) { r.zoom = d.v === '0' ? 1 : Math.min(3, Math.max(0.5, (r.zoom || 1) + Number(d.v) * 0.25)); pwrPaint(); } return true;
    case 'pwrSt': S.drafts['pwr-st'] = d.v; render(); return true;
    case 'pwrGood': S.drafts['pwr-g-' + d.k] = d.v; render(); return true;
    case 'pwrSend': await pwrSave(false); return true;
    case 'pwrClear': if (confirm('Clear this review? They’ll no longer see your notes.')) await pwrSave(true); return true;
  }
  return false;
}
// Clicking into an item's note shows its file.
document.addEventListener('focusin', e => {
  const k = e.target && e.target.dataset && e.target.dataset.pwrK;
  if (k && S.pwr && S.pwr.cur !== k && (S.pwr.files || []).some(f => f.k === k)) { S.pwr.cur = k; pwrPaint(); }
});
const CONTACTS_DONE = 10, CONTACTS_MIN = 5; // 10 = the assignment's done; at least 5 to attend Academy Week
// The patient contact counts only turn colors (red under 5, yellow 5+) from 2 weeks before Academy Week; green = paperwork approved (any time).
const CONTACTS_COLOR_DAYS = 14;
function contactsCrunch() {
  const start = S.sheet && S.sheet.academyStart;
  return isIsoDate(start) && todayIso() >= addDays(start, -CONTACTS_COLOR_DAYS);
}
const cellsOf = s => s.cells || {};
// Patient Assessment Skill Sheet (Dec 21): when the student first downloaded it in the portal (qzScores.sheet.at).
const sheetAt = s => ((((S.qzScores || {})[s.sid] || {}).sheet) || {}).at || null;
const sheetText = s => sheetAt(s) ? 'Downloaded ' + new Date(sheetAt(s)).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit' }) : 'Not yet';
const assignDone = (s, L) => L === RC.contacts ? (s.contacts || 0) >= CONTACTS_MIN // contacts: 5+ = the pre-Academy Week assignment's done
  : L === 'qz:syl' ? gbSylInfo(s.sid).passed // (the Syllabus Quiz: passed)
  : L === 'qz:ride' ? (e => e.v != null && e.v >= gbPass('ride'))(gbEff(s.sid, 'ride')) // (the Clinical Readiness Quiz, passed)
  : L === 'qz:sheet' ? !!sheetAt(s) // (the Patient Assessment Skill Sheet: downloaded in the portal)
  : L === 'mods12' ? mod12Done(s) === MOD12_KEYS.length // (Clinical Clearance: Modules 1–2 all taken)
  : L === 'pw' ? !!(((S.studentsDoc[s.sid] || {}).paperwork || {}).submitted) // (Clinical Paperwork & Patient Contacts: submitted)
  : !!cellsOf(s)[L];
// Dec 2026: the same assignments as the student's portal Assignments page, in its order and groups, so the counts match
// ("1 of 13"). [roster column or key, label, kind, group]. The Readiness Quiz only for classes with portal quizzes; the
// Review Session Assessment only when the roster has its column. 'status' rows aren't ticked here (they follow the quiz
// score, their clinical site and their paperwork submission).
function assignList() {
  const G = 'Getting Started', C = 'Clinicals', A = 'Academy Week';
  const a = [...(svPortalClass() ? [['qz:syl', 'Syllabus Quiz', 'status', G]] : []), [RC.fcp, 'First Class Paperwork', null, G], [RC.agree, 'Clinical Agreement', null, G], [RC.orient, 'Orientation Roster', null, G],
    [RC.fp, 'Background Check', null, G], [RC.cpr, 'CPR Card', null, G], [RC.sched, 'Schedule Clinicals', 'status', C]];
  if (svPortalClass()) a.push(['qz:ride', 'Clinical Readiness Quiz', 'status', C]);
  if (reviewReq()) a.push([RC.review, 'Patient Assessment Demonstration', null, C]);
  a.push([RC.clear, 'Clinical Readiness Attestation', null, C], [RC.vitals, 'Vital Signs Practice', null, C], ['pw', 'Clinical Paperwork & Patient Contacts', 'status', C],
    ...(svPortalClass() ? [['qz:sheet', 'Patient Assessment Skill Sheet', 'status', A]] : []), [RC.prep, 'Test Prep Practice Quiz', null, A], [RC.comp, 'Academy Week Attestation', null, A]);
  return a;
}
const numOrNull = v => { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return isFinite(n) ? n : null; };
// The roster's old field names follow their columns, so the rest of the app (emails, to-dos) sees a change at once.
const CELL_FIELDS = { [RC.book]: 'textbook', [RC.next]: 'paidNext', [RC.final]: 'paidFinal', [RC.fcp]: 'fcp', [RC.orient]: 'orientRoster', [RC.agree]: 'rideAgreement' };
async function setCells(sid, cells) {
  const raw = S.sheet && S.sheet.students.find(x => slug(x.name) === sid);
  if (!raw) return;
  // A dropdown column: the roster's own spelling of the choice (its PASS / FAIL, not "Pass").
  cells = Object.fromEntries(Object.entries(cells).map(([L, v]) => { const list = ((S.sheet.choices || {})[L]) || [];
    const hit = typeof v === 'string' && v && list.find(x => String(x).toLowerCase() === v.toLowerCase()); return [L, hit || v]; }));
  const before = { cells: { ...(raw.cells || {}) }, ...Object.fromEntries(Object.values(CELL_FIELDS).map(f => [f, raw[f]])) };
  raw.cells = { ...(raw.cells || {}), ...cells };
  Object.entries(cells).forEach(([L, v]) => { if (CELL_FIELDS[L]) raw[CELL_FIELDS[L]] = v === true; });
  keepSheetCopy(); render();
  try { await Sheets.setCells(S.cohortKey, raw, cells); }
  catch (e) { Object.assign(raw, before); toast(e.message); render(); }
}

/* Course grade: coursework (typed in from JBL) 70% + the final exam 30%, the better of the final and its retake.
   students/{sid}.grade = { coursework, final, retake, override } (override: the total typed in from JBL instead).
   The sheet keeps S = the final score that counts and T = the course grade so far (coursework until there's a final). */
const FINAL_WEIGHT = 0.3, PASS_MARK = 80;
function gradeOf(s) {
  const g = (S.studentsDoc[s.sid] || {}).grade || {}, c = cellsOf(s);
  const final = g.final ?? (g.retake == null ? numOrNull(c[RC.finalExam]) : null), retake = g.retake ?? null;
  // Classes with portal quizzes: the pre-final grade comes from the quiz server (quizzes 20 : module exams 50).
  const auto = svPortalClass() ? (S.grades || {})[s.sid] || {} : null;
  const coursework = auto ? auto.prefinal ?? null : g.coursework ?? (final == null && retake == null ? numOrNull(c[RC.grade]) : null);
  const best = [final, retake].filter(x => x != null).reduce((a, b) => Math.max(a, b), -1);
  const counted = best >= 0 ? best : null;
  const calc = coursework != null && counted != null ? Math.round((coursework * (1 - FINAL_WEIGHT) + counted * FINAL_WEIGHT) * 10) / 10 : null;
  const total = g.override ?? calc;
  return { coursework, final, retake, counted, calc, override: g.override ?? null, total, shown: counted != null ? total ?? numOrNull(c[RC.grade]) : coursework ?? numOrNull(c[RC.grade]) };
}
const gradeNum = n => n == null ? '–' : String(Math.round(n * 10) / 10);
async function saveGrade(sid, g) {
  const s = studentBySid(sid); if (!s) return;
  const clean = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v === '' || v == null ? null : numOrNull(v)]));
  await Store.set(P('students/' + sid), { grade: clean });
  S.studentsDoc[sid] = { ...(S.studentsDoc[sid] || {}), grade: clean };
  const now = gradeOf(s);
  await setCells(sid, { [RC.finalExam]: now.counted ?? '', [RC.grade]: now.shown ?? '' });
}

// Past its deadline and not done (the Student Hub's deadlines): First Class Paperwork the first day of class (a late
// enrollee: their own orientation), Background Check a month before Academy Week, Academy Week Attestation 8 AM the day before
// it, CPR card its last day. Vital Signs, Readiness and Test Prep have no set date.
// (The Morning Email's "Overdue paperwork & assignments" uses the same rules: keep the two in sync.)
function overdueCells(s) {
  if (!S.studentsLoaded) return {}; // (a late enrollee's own orientation date isn't in yet)
  const c = cellsOf(s), p = emPerson(s), t = todayIso(), aw = (S.sheet && S.sheet.academyStart) || cohortInfo().academyStart, out = {};
  const first = p.late && !p.makeup ? p.orient : cohortInfo().firstDay;
  if (isIsoDate(first) && t > first && ![RC.fcp, RC.orient, RC.agree].every(L => c[L])) out.paper = true;
  if (isIsoDate(aw)) {
    const month = parseIso(aw); month.setMonth(month.getMonth() - 1);
    if (t > isoOf(month) && !c[RC.fp]) out.fp = true;
    const eve = addDays(aw, -1);
    if ((t > eve || (t === eve && new Date().getHours() >= 8)) && !c[RC.comp]) out.comp = true;
    if (t > addDays(aw, 4) && !c[RC.cpr]) out.cpr = true;
  }
  return out;
}
// One roster cell: what it says, and the pop-up it opens.
function rosterCell(s, k) {
  const c = cellsOf(s), yes = '<span class="em-yes">✓</span>', no = '<span class="r-no">–</span>';
  const ed = /^aw[UVW]$/.test(k) ? 'aw' : k; // (the three Academy Week cells share one pop-up)
  const late = overdueCells(s)[k];
  const btn = (inner, cls = '', tip = '') => `<button class="r-cell ${cls} ${late ? 'overdue' : ''}" data-act="cellEd" data-sid="${s.sid}" data-k="${ed}" title="${esc((late ? 'Overdue · ' : '') + (tip || ''))}">${inner}</button>`;
  if (k === 'paper') { const syl = svPortalClass(), all = syl ? 4 : 3, n = [RC.fcp, RC.orient, RC.agree].filter(L => c[L]).length + (syl && gbSylInfo(s.sid).passed ? 1 : 0); // (Dec 21: + the Syllabus Quiz)
    return btn(n === all ? yes : n + ' of ' + all, n === all ? '' : 'soft', (syl ? 'Syllabus Quiz, ' : '') + 'First Class Paperwork, Orientation Roster, Clinical Agreement'); }
  if (k === 'cpr') return btn(c[RC.cpr] ? yes + ' Card' : c[RC.cprSign] ? 'Class ' + esc(c[RC.cprSign].replace(/\/(20)?\d\d$/, '')) : no, '', c[RC.cprSign] && !c[RC.cpr] ? 'CPR class ' + c[RC.cprSign] : '');
  if (k === 'fp') return btn(c[RC.fp] ? yes : no);
  if (k === 'ride') {
    const n = clearDone(s);
    return btn(n === clearItems().length ? '<span class="em-yes">✓</span> Cleared' : `<span class="r-no">${n} of ${clearItems().length}</span>`, n === clearItems().length ? '' : 'soft', 'Clinical clearance: ' + clearItems().map(([L, l]) => (assignDone(s, L) ? '✓ ' : '– ') + l).join(', '));
  }
  if (k === 'pc') { // patient contacts: opens their contacts on the student page
    const w = pwState(s), ok = w && w.cls === 'pw-ok';
    const n = s.contacts || 0, cls = ok ? 'pc-done' : !contactsCrunch() ? '' : n >= CONTACTS_MIN ? 'pc-mid' : 'pc-low'; // (green only once approved; 10/10 not approved yet = yellow)
    // None yet: a dash (a rose box in the 2 weeks before Academy Week, like an overdue cell).
    return `<button class="r-cell ${!n && cls ? 'overdue' : ''}" data-act="openStudent" data-sid="${s.sid}" data-part="contacts" title="${esc(w ? w.title : 'Patient contacts' + (!n && cls ? ': none yet' : ''))}">${n ? `<span class="pc-chip ${cls}">${ok ? '✓ ' : ''}${n} / ${CONTACTS_DONE}</span>` : no}</button>`;
  }
  if (k === 'assign') { const al = assignList(), n = al.filter(([L]) => assignDone(s, L)).length; return btn(n === al.length ? yes : !n ? no : n + ' of ' + al.length, n === al.length || !n ? '' : 'soft'); }
  if (k === 'comp') return btn(c[RC.comp] ? yes : no);
  if (k === 'review') { // ✓ attended, the session they picked (gray), or a dash
    const dm = revDemoOf(s);
    return btn(c[RC.review] ? yes : dm ? `<span class="r-demo">${esc(monthDay(dm))}</span>` : no, '',
      c[RC.review] ? 'Patient Assessment Demonstration: attended' + (dm ? ' ' + monthDay(dm) : '') : dm ? 'Patient Assessment Demonstration: signed up for ' + monthDay(dm) : 'Patient Assessment Demonstration: not scheduled yet');
  }
  if (k === 'final') { // the final exam, or just the retake once there is one (both in the hover label and the pop-up)
    const g = gradeOf(s);
    // How the final went (the better of final and retake): under 75 rose (like missing items), 75–79 yellow (like contacts 5–9),
    // 80+ nothing (done); a failed retake = rose too.
    const fcls = g.retake != null && g.retake < PASS_MARK && (g.final == null || g.final < PASS_MARK) ? 'gr-fail' : g.counted == null || g.counted >= PASS_MARK ? '' : g.counted < 75 ? 'gr-fail' : 'gr-yellow';
    const tip = [g.final != null ? 'Final exam ' + gradeNum(g.final) : '', g.retake != null ? 'Retake ' + gradeNum(g.retake) : ''].filter(Boolean).join(' · ');
    const inner = g.final == null && g.retake == null ? no : gradeNum(g.retake ?? g.final);
    return btn(inner, fcls, tip || 'Final exam');
  }
  if (k === 'grade') {
    const g = gradeOf(s);
    return btn(g.shown == null ? no : `<b class="${g.shown < PASS_MARK ? 'low' : ''}">${gradeNum(g.shown)}</b>`);
  }
  if (k === 'awU') return btn(c[RC.skills] ? yes : no, '', 'All skills');
  if (k === 'awV') { // both stations at a glance (from the Psychomotor Exam tab); ✓ Pass once the roster says so
    const r = psychRowOf(s), open = inner => `<button class="r-cell" data-act="psychOpen" data-sid="${s.sid}" title="Psychomotor exam: Medical and Trauma">${inner}</button>`;
    if (/^pass$/i.test(c[RC.psych] || '')) return open(yes + ' Pass');
    if (r && (psychNow(r, 'med') || psychNow(r, 'trauma'))) return open(`<span class="psy-pair">Med ${psyLabel(r, 'med', { inline: true })} · Trauma ${psyLabel(r, 'trauma', { inline: true })}</span>`);
    return open(c[RC.psych] ? esc(c[RC.psych]) : no);
  }
  if (k === 'psyMed' || k === 'psyTrauma') { // the Academy Week view: one station per column
    const r = psychRowOf(s), st = k === 'psyMed' ? 'med' : 'trauma', v = r ? psychNow(r, st) : '';
    const inner = v ? psyLabel(r, st, { plain: true }) : /^pass$/i.test(c[RC.psych] || '') ? psychMark('Pass') : no;
    return `<button class="r-cell" data-act="psychOpen" data-sid="${s.sid}" title="Psychomotor exam: ${st === 'med' ? 'Medical' : 'Trauma'}">${inner}</button>`;
  }
  if (k === 'awW') return btn(c[RC.lcp] ? yes : no, '', 'Last class signatures');
  if (k === 'dispo') return btn(c[RC.vaoems] || c[RC.nremtDispo] ? `<span class="aw-marks"><span title="VAOEMS">${esc(c[RC.vaoems] || '–')}</span><span title="NREMT">${esc(c[RC.nremtDispo] || '–')}</span></span>` : no);
  if (k === 'nremt') {
    const tries = [RC.n1, RC.n2, RC.n3].map(L => c[L]), pass = tries.findIndex(v => /pass/i.test(v || ''));
    const last = tries.map((v, i) => [v, i]).filter(([v]) => v).pop();
    const nth = i => ['1st', '2nd', '3rd'][i];
    return btn(pass >= 0 ? '<span class="em-yes">✓</span> Passed' : !last ? no : /fail/i.test(last[0]) ? `<span class="low">Failed ${nth(last[1])}</span>` : `${nth(last[1])}: ${esc(last[0])}`,
      '', pass >= 0 ? 'Passed on the ' + nth(pass) + ' attempt' : '');
  }
  return '';
}
// Roster columns, left to right. Notes and Portal status are on each student's page instead (a Paused / Limited
// student's name is highlighted here; so is one you're keeping an eye on).
// All the same width (after # 3 and Student 17), so the columns are evenly spaced.
const ROSTER_COLS = [['cpr', 'CPR'], ['fp', 'Background<br>Check'],
  ['review', 'Assessment<br>Demo'], ['ride', 'Clinical<br>Clearance'], ['pc', 'Patient<br>Contacts'], ['assign', 'Assignments'], ['final', 'Final<br>Exam'], ['grade', 'Course<br>Grade'],
  ['nremt', 'NREMT<br>Exam']]; // (Last Class Paperwork, Final Disposition, Skills and Psychomotor: the In-Person view)
// The grade column says Current Grade until the first final exam is in, then Course Grade.
const finalsIn = () => students().some(s => { const g = gradeOf(s); return g.final != null || g.retake != null; });
// (Review Session: only classes that require the review session assessment, Dec 21. The Academy Week Attestation is an assignment now.)
const rosterCols = () => { const fin = finalsIn(); return ROSTER_COLS.filter(([k]) => k !== 'review' || reviewReq()).map(([k, l]) => [k, k === 'grade' && !fin ? 'Current<br>Grade' : l]); };
// Enrollment (folds open right after Student; the rest slides off to the right): px widths while it's open.
const ENROLL_COLS = [['email', 'Email', 250], ['book', 'Textbook', 84], ['pay', 'Payments', 170], ['gs', 'Getting<br>Started', 96], ['orient', 'Orientation', 96], ['paper', 'First Class<br>Assignments', 104]];
// Enrollment columns, per cohort: open until the standard final payment date (orientation + 29 days, emails.js usualDue),
// closed after; open while there's no orientation date. A tap on Enrollment sets that cohort's own choice (pref enrollOpen-{cohort}).
const enrollOpen = () => { const v = pref('enrollOpen-' + S.cohortKey); if (v === '1' || v === '0') return v === '1';
  const fin = usualDue().final; return !isIsoDate(fin) || todayIso() <= fin; };
const setEnrollOpen = on => pref('enrollOpen-' + S.cohortKey, on ? '1' : '0');
// Anything in Enrollment overdue: First Class Paperwork past its date, or a payment past due and not ticked.
const enrollOverdue = s => !!(overdueCells(s).paper || overdueOf(emPerson(s)));
const CLIPBOARD_ICON = '<svg viewBox="0 0 24 24"><rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3.5h6v1"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4.5"/></svg>';
function enrollToggle() {
  const open = enrollOpen(), late = students().filter(s => !s.out).some(enrollOverdue);
  const tip = `${open ? 'Hide' : 'Show'} textbook, payments, Getting Started, orientation and first class paperwork${late ? ' · something in it is overdue' : ''}`;
  return `<button class="chip enroll-chip off-phone ${open ? 'on' : ''}" data-act="enrollToggle" title="${tip}">Enrollment ${open ? '▾' : '▸'}${late ? '<span class="late-dot" aria-label="overdue"></span>' : ''}</button>`
    + `<button class="eye enroll-ic on-phone-flex ${open ? 'on' : ''}" data-act="enrollToggle" title="${tip}" aria-label="Enrollment" aria-pressed="${open}">${CLIPBOARD_ICON}${late ? '<span class="late-dot" aria-label="overdue"></span>' : ''}</button>`;
}
function enrollCell(s, k) {
  const p = emPerson(s), no = '<span class="r-no">–</span>';
  if (k === 'email') return validEmail(p.email) ? copyLine(p.email, 'Email') : '<span class="tbd">no email</span>';
  if (k === 'book') return p.textbook || p.bookCode ? bookMark(s, p) : no;
  if (k === 'pay') return payChips(p, { amt: false }) + (p.disc ? `<span class="pay-disc" title="${esc((p.discNote || 'Discount') + ' · tap Next or Final to change it')}">−${usd(p.disc)} each${p.discNote ? ' · ' + esc(p.discNote) : ''}</span>` : ''); // (Jan 2027: their discount under the chips; it's set in the Payments pop-up)
  // (Dec 29) The date only; a late enrollee's own orientation in orange, its time on hover and in the pop-up (tap).
  if (k === 'orient') return `<button class="cell-link${p.late ? ' orient-late' : ''}" data-act="emLateOpen" data-sid="${p.sid}" title="${p.late ? 'Late enrollee · ' + esc(p.time || 'time not set') : 'Orientation · tap to set a late enrollee’s own date'}">${p.orient ? monthDay(p.orient) : 'TBD'}</button>`;
  if (k === 'gs') { const gs = (S.studentsDoc[s.sid] || {}).gs; // (the Student Portal's Getting Started page: visited before orientation)
    return gs && gs.first ? `<button class="r-cell" data-act="gsOpen" data-sid="${s.sid}" title="Visited Getting Started · ${esc(gsWhen(gs.first))}"><span class="em-yes">✓</span></button>` : no; }
  if (k === 'paper') return rosterCell(s, 'paper');
  return '';
}
/* Getting Started (Dec 28 2026): the Student Portal's page before a student's orientation. The portal's script saves their
   visits and checklist on their record: students/{sid}.gs { first, last, n, answers: { pub, vaoems 'yes'|'no', vaoemsOk,
   faq, camera, cal, at } }. Tuition and textbook (bought through us) come from the roster, as on the portal. */
const gsWhen = ms => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(',', ' ·').replace(/,(?=[^,]*$)/, ' ·');
function gsModal() {
  const s = students().find(x => x.sid === S.gsPop); if (!s) return '';
  const gs = (S.studentsDoc[s.sid] || {}).gs || {}, a = gs.answers || {}, p = emPerson(s);
  const line = (done, label, note) => `<li class="gs-row ${done ? 'done' : ''}"><span class="gs-mark">${done ? '✓' : '–'}</span><span><b>${label}</b>${note ? `<span class="muted small"> · ${note}</span>` : ''}</span></li>`;
  const paid = p.paidNext || p.paidFinal, book = p.textbook ? 'through Elevate EMS' : a.pub ? 'from the publisher' : '';
  const va = a.vaoems === 'yes' ? (a.vaoemsOk ? 'has an account · confirmed their login' : 'has an account · not confirmed yet') : a.vaoems === 'no' ? 'never had an account' : '';
  return `<div class="overlay" data-act="gsClose"><div class="modal gs-pop" data-stop>
    <div class="modal-head"><h2>Getting Started <span class="muted small">${esc(s.name)}</span></h2><button class="x big" data-act="gsClose" aria-label="Close">×</button></div>
    <div class="modal-body">
      <p class="gs-visits"><span>First visit</span><b>${gs.first ? esc(gsWhen(gs.first)) : '–'}</b></p>
      ${gs.last && gs.last !== gs.first ? `<p class="gs-visits"><span>Last visit</span><b>${esc(gsWhen(gs.last))}</b>${gs.n > 1 ? `<span class="muted small">${gs.n} visits</span>` : ''}</p>` : ''}
      <h3 class="gs-h">Their checklist</h3>
      <ul class="gs-list">
        ${line(paid, 'Tuition', p.paidNext && p.paidFinal ? 'paid in full' : paid ? 'next installment paid' : 'not paid yet')}
        ${line(!!book, 'Textbook', p.textbook ? 'bought through Elevate EMS' : a.pub ? 'bought elsewhere' : 'not yet')}
        ${line(a.vaoems === 'no' || (a.vaoems === 'yes' && a.vaoemsOk), 'VAOEMS', va || 'not answered yet')}
        ${line(!!a.home, 'Home screen (optional)', a.home ? 'added the portal to their home screen' : 'not checked')}
      </ul>
    </div>
    <div class="modal-foot"><button class="btn primary" data-act="gsLogs" data-sid="${s.sid}">Open their sign-ins</button></div>
  </div></div>`;
}
// What each heading is for (shown when you point at it).
const ROSTER_TIPS = {
  gs: 'Signed in to the Student Portal’s Getting Started page before their orientation. Click a ✓ for the dates and what they checked off.',
  paper: 'Syllabus Quiz (2027+ classes), First Class Paperwork, Orientation Roster and Clinical Agreement',
  review: 'Patient Assessment Demonstration: the review session each student picked to demonstrate a patient assessment. Gray date = signed up, ✓ = attended (confirmed). Click a cell to confirm.',
  cpr: 'CPR card uploaded, or their CPR class sign-up', fp: 'Background check: FieldPrint fingerprinting scheduled', pc: 'Patient contacts: 10 to finish, 5 to attend Academy Week',
  // (Built from the same lists as the cells, so they match the class: Spring 2027 on has more of both. Dec 22)
  get ride() { const t = clearItems().map(x => x[1].replace('Patient Assessment Demonstration', 'patient assessment demonstration'));
    return 'Cleared = ' + (t.length > 1 ? t.slice(0, -1).join(', ') + ' and the ' + t[t.length - 1] : t[0]) + ' all done'; },
  get assign() { return `The ${assignList().length} assignments on their Student Portal Assignments page`; },
  comp: 'Their Academy Week Readiness & Compliance Attestation: confirms they’ve completed everything needed to attend Academy Week', final: 'Final exam, and the retake if they took one (the higher score counts)', grade: 'Coursework from JBL, then the course grade with the final exam',
  awU: 'All skills signed off', awV: 'Psychomotor exam result', awW: 'Last class signatures', dispo: 'VAOEMS and NREMT dispositions', nremt: 'NREMT exam attempts', aw: 'Academy Week',
};
// The Enrollment view's textbook: a book = bought it through us (D); with a check once their access code is issued.
const BOOK_ICON = '<svg viewBox="0 0 24 24"><path d="M6.5 3.5H18a1 1 0 0 1 1 1v13H6.5A1.5 1.5 0 0 0 5 19V5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M5 19a1.5 1.5 0 0 0 1.5 1.5H19v-3"/><path d="M8.5 3.5v14"/></svg>';
const BOOK_OK_ICON = '<svg viewBox="0 0 24 24"><path d="M6.5 3.5H18a1 1 0 0 1 1 1v13H6.5A1.5 1.5 0 0 0 5 19V5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M5 19a1.5 1.5 0 0 0 1.5 1.5H19v-3"/><path d="M8.5 3.5v14"/><path d="M11 10.3l1.8 1.8 3.4-3.6"/></svg>';
// When their book code was given out ('' if it's not in the codes list).
function bookIssued(s, p, short = false) {
  const code = p.bookCode && (S.bookCodes || []).find(x => x.sid === s.sid && String(x.code) === String(p.bookCode));
  return code && code.at ? new Date(code.at).toLocaleDateString('en-US', short ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}
function bookMark(s, p) {
  if (!cellsOf(s)[RC.book] && !p.bookCode) return '';
  const when = bookIssued(s, p);
  const tip = p.bookCode ? `Textbook code ${p.bookCode} issued${when ? ' ' + when : ''}` : 'Bought the textbook · code not issued yet';
  return `<button class="name-mark book-mark ${p.bookCode ? '' : 'soft'}" data-act="cellEd" data-sid="${s.sid}" data-k="book" title="${esc(tip)}">${p.bookCode ? BOOK_OK_ICON : BOOK_ICON}</button>`;
}
// Monitoring (the Monitor student button by their name on their student page): students/{sid}.watch = { on, why }. Their
// name gets an orange highlight in each Students view (the note when you point at it); Monitoring on the Roster shows just them.
const watchOf = s => { const w = (S.studentsDoc[s.sid] || {}).watch; return w && w.on ? w : null; };

// The name in a Students view: opens their page; Paused / Limited or watched shows on it. (One line: a long one ends in "…".)
function nameCell(s) {
  const w = watchOf(s), lim = /^(paused|limited)$/i.test(s.status);
  const tip = [s.name, lim ? 'Portal: ' + s.status : '', w ? 'Monitoring: ' + (w.why || 'no note') : ''].filter(Boolean).join(' · ');
  return `<span class="name-link ${lim ? 'limited' : ''} ${w ? 'watch' : ''}" role="button" tabindex="0" data-act="openStudent" data-sid="${s.sid}" title="${esc(tip)}">${nmH(s.name)}</span>`;
}
// A little dot after a name on the Roster (the words are in its hover text and on their student page).
function nameMarks(s) {
  if (!S.studentsLoaded) return ''; // (not until their saved details are in: otherwise everyone flashes "needs an orientation date")
  const p = emPerson(s), i = cohortInfo(), out = [];
  // A small dot: yellow = late enrollee, gray = make-up orientation (gone 2 days after its date), rose = needs their own orientation date.
  const mark = (tip, act, cls = '') => out.push(`<span class="name-dot ${cls}" role="button" data-act="${act}" data-sid="${s.sid}" title="${esc(tip)}" aria-label="${esc(tip)}"></span>`);
  if (needsOrientDate(p)) mark('Needs their own orientation date', 'emLateOpen', 'warn');
  else if (p.late && !p.makeup) mark(`Late enrollee · orientation ${monthDay(p.orient)}${i.lateCourseNo ? ' · VAOEMS course #' + i.lateCourseNo : ''}`, 'emLateOpen');
  else if (p.late && p.makeup && !(isIsoDate(p.orient) && todayIso() >= addDays(p.orient, 2))) mark(`Make-up orientation ${monthDay(p.orient)}`, 'emLateOpen', 'soft');
  return out.join('');
}
function rosterStudentsView() {
  const everyone = students(), q = S.search.trim().toLowerCase();
  const all = everyone.filter(s => !s.out), shown = [...all, ...everyone.filter(s => s.out)].filter(s => (!q || s.name.toLowerCase().includes(q)));
  // (Dec 29) Email shows with Enrollment folded too. Folded: Email takes whatever room is left and the other columns are
  // 100px each; open: px widths, wider than the box (scroll sideways; # and Student stay put).
  const open = enrollOpen(), ec = open ? ENROLL_COLS : ENROLL_COLS.filter(([k]) => k === 'email'), ROSTER_COLS = rosterCols();
  const cols = open ? `<col style="width:44px"><col style="width:240px">${ec.map(([, , w]) => `<col style="width:${w}px">`).join('')}${ROSTER_COLS.map(() => '<col style="width:100px">').join('')}`
    : `<col style="width:44px"><col style="width:240px"><col class="c-email">${ROSTER_COLS.map(() => '<col style="width:100px">').join('')}`;
  const pk = phoneCol('roster', [...ec, ...ROSTER_COLS]), on = k => k === pk ? ' pc-on' : '';
  return `<section class="box table-box roster-box" data-keep-scroll="rosterTable">
    <table class="roster roster-main phone-cols ${open ? 'enroll-open' : ''}">
      <colgroup>${cols}</colgroup>
      <thead><tr><th>#</th><th>Student</th>${ec.map(([k, l]) => `<th class="${k === 'email' ? '' : 'c'} col-${k}${open && k !== 'email' ? ' enroll-col' : ''}${on(k)}" data-k="${k}"${ROSTER_TIPS[k] ? ` title="${esc(ROSTER_TIPS[k])}"` : ''}>${l}</th>`).join('')}${ROSTER_COLS.map(([k, l]) => `<th class="c col-${k}${on(k)}" data-k="${k}" title="${esc(ROSTER_TIPS[k] || '')}">${l}</th>`).join('')}</tr></thead>
      <tbody>${shown.map(s => `<tr class="${s.out ? 'out' : ''}">
        <td class="muted">${s.out ? '' : all.indexOf(s) + 1}</td>
        <td class="r-name">${nameCell(s)}${minorTag(s)}${s.out ? ` <span class="tag">${outLabel(s)}</span>` : nameMarks(s)}${!s.out && enrollOverdue(s) ? '<span class="ph-dot on-phone" title="Something in Enrollment is overdue"></span>' : ''}</td>
        ${ec.map(([k]) => `<td class="${k === 'email' ? '' : 'c'} col-${k}${open && k !== 'email' ? ' enroll-col' : ''}${on(k)}" data-k="${k}">${enrollCell(s, k)}</td>`).join('')}
        ${ROSTER_COLS.map(([k]) => `<td class="c col-${k}${on(k)}" data-k="${k}">${rosterCell(s, k)}</td>`).join('')}
      </tr>`).join('') || `<tr><td colspan="${ROSTER_COLS.length + ec.length + 2}" class="empty">No students match.</td></tr>`}</tbody>
    </table>
  </section>
  ${droppedList()}`;
}
// Dropped / withdrawn students: the list under the roster in the cohort sheet (B37 down, "Last, First - Withdrawn 10/31/2026").
function droppedList() {
  const list = (S.sheet && S.sheet.dropped) || [];
  if (!list.length) return '';
  return `<details class="box dropped-box" ${S.droppedOpen ? 'open' : ''}><summary data-act="droppedToggle"><span>Dropped &amp; withdrawn</span><span class="muted small">${list.length}</span></summary>
    <ul class="dropped-list">${list.map((l, i) => { const [name, ...rest] = l.split(' - '), info = ((S.sheet.droppedInfo || [])[i] || {}); // (their email + phone, kept on the dropped line)
      const contact = [info.email ? copyLine(info.email, 'Email') : '', info.phone ? copyLine(info.phone, 'Phone') : ''].filter(Boolean).join('');
      return `<li><b>${esc(name)}</b>${rest.length ? ` <span class="muted">${esc(rest.join(' - '))}</span>` : ''}
      <button class="link rec-link" data-act="recordSave" data-name="${esc(name.trim())}" ${S.recordBusy ? 'disabled' : ''} title="Save a PDF of what the app still has for them (their roster row is gone)">${S.recordBusy === slug(name.trim()) ? 'Saving…' : 'Save record'}</button>${contact ? `<span class="dropped-contact">${contact}</span>` : ''}</li>`; }).join('')}</ul>
  </details>`;
}
// The Academy Week view's tools, on the switcher's line: a filter only when it has someone in it (click again
// to show everyone), and the Skills Tracking sheet.
// Peer evaluations + course feedback: the "Evaluations ▾" button by the Skills Tracking sheet icon (once any are in)
// opens them in a pop-up (S.evalsOpen), so the roster isn't pushed down.
function evalsInfo() {
  const everyone = students(), peers = peerStats(), peerEvals = (S.evals || []).filter(e => e.kind === 'peer');
  const suggestions = peerEvals.filter(e => String(e.suggestions || '').trim()).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const flagged = everyone.filter(s => peers[s.name] && peers[s.name].zeroCount).length;
  const cf = courseFeedback(); // the Student Feedback form's course questions and comments
  return { hasPeer: peerEvals.length > 0, peerEvals, suggestions, flagged, cf };
}
function evalsBtn(cls = '') {
  const { hasPeer, peerEvals, flagged, cf } = evalsInfo();
  if (!hasPeer && !cf.n) return '';
  return `<button class="evals-btn ${cls} ${S.evalsOpen ? 'on' : ''}" data-act="evalsOpen" title="Peer evaluations and course feedback">Evaluations <span class="muted">(${peerEvals.length + cf.n})</span>${flagged ? ' <span class="peer-flag">⚑</span>' : ''} <span class="caret">▾</span></button>`;
}
function evalsModal() {
  const { hasPeer, peerEvals, suggestions, flagged, cf } = evalsInfo();
  return `<div class="overlay" data-act="evalsClose"><div class="modal evals-modal" data-stop>
    <div class="modal-head"><h2>Evaluations</h2><button class="x big" data-act="evalsClose" aria-label="Close">×</button></div>
    <div class="modal-body peer-card">
    ${hasPeer ? `
    <details class="peer-sugg" ${S.peerSuggOpen ? 'open' : ''}><summary data-act="peerSuggToggle"><span class="peer-sugg-title">Suggestions for the groups/structure (${suggestions.length})</span>
      <span class="muted small">${peerEvals.length} submitted${flagged ? ` · <span class="peer-flag">⚑ ${flagged} student${flagged === 1 ? '' : 's'} rated 0</span>` : ''}</span></summary>
      ${suggestions.length ? `<ul>${suggestions.map(e => `<li>${esc(e.suggestions)} ${e.squad ? `<span class="muted small">· Squad ${e.squad}</span>` : ''}</li>`).join('')}</ul>` : ''}</details>` : ''}
    ${cf.n ? `<details class="peer-sugg cf" ${S.cfOpen ? 'open' : ''}><summary data-act="cfToggle"><span class="peer-sugg-title">Course feedback (${cf.n})</span>
      <span class="muted small">${cf.program != null ? 'Program ' + cf.program.toFixed(1) : ''}${cf.program != null && cf.aw != null ? ' · ' : ''}${cf.aw != null ? 'Academy Week ' + cf.aw.toFixed(1) : ''}</span></summary>
      <div class="cf-body">
        ${[['The Program', FB_PROGRAM, cf.q.program], ['Academy Week', FB_AW, cf.q.aw]].map(([h, qs, av]) => `<div class="cf-sec"><p class="cf-h">${h}</p>
          <ul class="cf-qs">${qs.map((q, i) => `<li><span>${esc(q)}</span><b>${av[i] != null ? av[i].toFixed(1) : '–'}</b></li>`).join('')}</ul></div>`).join('')}
        ${[['What worked well', cf.worked], ['Constructive criticism', cf.criticism]].map(([h, items]) => `<div class="cf-sec"><p class="cf-h">${h} <span class="muted small">${items.length}</span></p>
          ${items.length ? `<ul class="cf-said">${items.map(x => `<li>${starBtn('cf:' + S.cohortKey + ':' + x.id + ':' + x.f, x.text, (x.f === 'worked' ? 'What worked well' : 'Constructive criticism') + ' · ' + S.cohortKey)}${esc(x.text)}</li>`).join('')}</ul>` : '<p class="muted small">None written yet.</p>'}</div>`).join('')}
        ${['Nick', 'Bella'].map(who => { const o = cf.owners[who]; return `<div class="cf-sec"><p class="cf-h">${who} <span class="muted small">${o.n} rating${o.n === 1 ? '' : 's'}</span></p>
          ${o.n ? `<ul class="cf-qs">${FB_KEYS.map(([k, l]) => `<li><span>${l}</span><b>${o.avg[k] != null ? o.avg[k].toFixed(1) : '–'}</b></li>`).join('')}</ul>` : '<p class="muted small">No ratings yet.</p>'}
          ${o.comments.length ? `<ul class="cf-said">${o.comments.map(x => `<li>${starBtn('own:' + S.cohortKey + ':' + x.id + ':' + who, x.text, who + ' feedback · ' + S.cohortKey)}${esc(x.text)}</li>`).join('')}</ul>` : ''}</div>`; }).join('')}
      </div></details>` : ''}
    ${fbPdfRow()}
    </div></div></div>`;
}
function awTopRight() {
  const all = students().filter(s => !s.out), counts = { behind: all.filter(s => s.skill === 'behind').length, fixes: all.filter(s => s.fixes).length };
  const chip = (k, l) => counts[k] ? `<button class="chip ${S.filter === k ? 'on' : ''}" data-act="filter" data-f="${S.filter === k ? 'all' : k}">${l} <b>${counts[k]}</b></button>` : '';
  return `<span class="aw-chips">${chip('behind', 'Behind on skills') + chip('fixes', 'Needs revisions') + evalsBtn('on-phone')}</span>`;
}
function studentsView() {
  if (!S.sheet) return loadingView();
  const mode = stuMode();
  const skillsIc = `<button class="eye skills-ic" data-act="skillsSheet" title="Skills Tracking sheet" aria-label="Skills Tracking sheet">${SHEET}</button>`;
  return `<div class="stu-top"><span class="stu-top-left">${mode === 'roster' ? enrollToggle() : evalsBtn('off-phone') + skillsIc}</span><div class="stu-tabs" role="tablist" aria-label="Students view">${STU_MODES.map(([k, l]) =>
      `<button class="${mode === k ? 'on' : ''}" role="tab" aria-selected="${mode === k}" data-act="stuMode" data-v="${k}">${l}</button>`).join('')}</div>
    <span class="stu-top-right">${mode === 'aw' ? awTopRight() + gbBtn() : logsBtn() + revBtn() + gbBtn() + discBtn()}</span></div>
  ${mode === 'roster' ? rosterStudentsView() : awStudentsView()}`;
}

// A roster tick's name (CELL_EDITS' label for that column letter), for the "Uncheck …?" question.
function cellTickLabel(L) {
  for (const k of Object.keys(CELL_EDITS)) {
    let list = []; try { list = CELL_EDITS[k][1] || []; } catch (e) { continue; }
    const hit = list.find(x => x[0] === L);
    if (hit) return hit[1];
  }
  return 'this';
}
// The pop-up for one roster cell (S.cellEd = { sid, k }). Ticks and dropdowns save as you change them.
const CELL_EDITS = {
  pay: ['Payments', [[RC.next, 'Next installment paid'], [RC.final, 'Final installment paid']]],
  book: ['Textbook', [[RC.book, 'Bought the textbook through us']]],
  paper: ['First Class Assignments', [[RC.fcp, 'First Class Paperwork'], [RC.orient, 'Orientation Roster'], [RC.agree, 'Clinical Agreement']]],
  cpr: ['CPR', [[RC.cpr, 'CPR card uploaded']]],
  fp: ['Fingerprinting', [[RC.fp, 'FieldPrint scheduled']]],
  ride: ['Clinical Clearance', [[RC.cpr, 'CPR card uploaded'], [RC.fp, 'Background check (FieldPrint)'], [RC.agree, 'Clinical Agreement'], [RC.vitals, 'Vital Signs Practice'], [RC.clear, 'Clinical Readiness (attestation)']]],
  get assign() { return ['Assignments', assignList()]; }, // (the portal's list)
  comp: ['Academy Week Attestation', [[RC.comp, 'Academy Week Attestation']]],
  review: ['Patient Assessment Demonstration', []], // (its own pop-up: demoEdBody)
  aw: ['Academy Week', [[RC.skills, 'All skills'], [RC.psych, 'Psychomotor exam', 'select'], [RC.lcp, 'Last Class Paperwork']]],
  dispo: ['Disposition', [[RC.vaoems, 'VAOEMS', 'select'], [RC.nremtDispo, 'NREMT', 'select']]],
  nremt: ['NREMT exam', [[RC.n1, '1st attempt', 'select'], [RC.n2, '2nd attempt', 'select'], [RC.n3, '3rd attempt', 'select']]],
  final: ['Final exam', []],
  grade: ['Course grade', []],
};
// Text with a small copy button after it (an email or phone, to paste somewhere else).
const COPY_ICON = '<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>';
const copyLine = (text, what = '') => `<span class="copy-line"><span>${esc(text)}</span><button class="copy-btn" data-act="copyText" data-text="${esc(text)}" data-what="${esc(what)}" title="Copy${what ? ' ' + what.toLowerCase() : ''}" aria-label="Copy${what ? ' ' + what.toLowerCase() : ''}">${COPY_ICON}</button></span>`;
// One roster box as a line you can change: a tick, a dropdown (the sheet's own choices), or the patient contact count.
function ceLine(s, [L, label, kind], { bare = false, short = false } = {}) {
  const c = cellsOf(s);
  if (L === 'qz:syl') return sylRow(s).replace('class="ce-row ce-tick ce-syl"', 'class="ce-row ce-tick ce-syl"'); // (one line; click: its review)
  if (kind === 'status') { // (followed, not ticked: the quiz score, their clinical site, their paperwork submission)
    const done = assignDone(s, L), e = L === 'qz:ride' ? gbEff(s.sid, 'ride') : null;
    const txt = L === 'qz:ride' ? (e.v != null ? esc(gradeNum(e.v)) + '%' : 'Not taken') : L === RC.sched ? siteText(s) : L === 'qz:sheet' ? (short && sheetAt(s) ? `<span title="Downloaded ${esc(new Date(sheetAt(s)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}">(${new Date(sheetAt(s)).getMonth() + 1}/${new Date(sheetAt(s)).getDate()})</span>` : esc(sheetText(s)))
      : L === 'mods12' ? mod12Done(s) + ' of ' + MOD12_KEYS.length + ' taken'
      : done ? '' : esc((s.contacts || 0) + ' of ' + CONTACTS_DONE + ' contacts'); // (paperwork: the check says it's in)
    return `<div class="ce-row ce-tick">${circle(done, 'disabled')}<span>${esc(label)}</span><span class="muted small ce-aside">${txt}</span></div>`;
  }
  if (L === RC.contacts) return `<div class="ce-row"><span>${esc(label)}</span>${pcStepper(s)}${bare ? '' : `<span class="muted small">${s.contacts || 0} of ${CONTACTS_DONE} · at least ${CONTACTS_MIN} to attend Academy Week</span>`}</div>`;
  if (kind === 'select') {
    const opts = [...new Set(['', ...(((S.sheet && S.sheet.choices) || {})[L] || []), c[L] || ''])];
    return `<label class="ce-row"><span>${esc(label)}</span><select data-change="cellSel" data-sid="${s.sid}" data-l="${L}">${opts.map(o =>
      `<option value="${esc(o)}" ${o === (c[L] || '') ? 'selected' : ''}>${o ? esc(o) : '–'}</option>`).join('')}</select></label>`;
  }
  return `<label class="ce-row ce-tick">${circle(!!c[L], `data-act="cellTick" data-sid="${s.sid}" data-l="${L}"`)}<span>${esc(label)}</span></label>`;
}
// The top of a student's page (their pop-up, opened from any name): everything but Academy Week, which follows.
// One tab at a time (S.spTab); opening a student from an Academy Week cell goes straight to that part.
const SP_SECTIONS = [['overview', 'Overview'], ['course', 'Coursework'], ['contacts', 'Patient Contacts'], ['aw', 'Academy Week'], ['logs', 'Logs']];
const spTab = () => SP_SECTIONS.some(([k]) => k === S.spTab) ? S.spTab : 'overview';
function studentPageTop(s) {
  const p = emPerson(s), c = cellsOf(s), doc = S.studentsDoc[s.sid] || {}, g = doc.guardian || {}, gr = gradeOf(s);
  const edit = (k, label = 'Edit') => `<button class="btn tiny" data-act="cellEd" data-sid="${s.sid}" data-k="${k}">${label}</button>`;
  const dk = 'sp-AC-' + s.sid, tab = spTab(), info = cohortInfo(), lateNo = p.late && !p.makeup && info.lateCourseNo;
  const tabs = `<nav class="sp-tabs" role="tablist">${SP_SECTIONS.map(([id, l]) => `<button class="${tab === id ? 'on' : ''}" role="tab" data-act="spTab" data-id="${id}">${l}</button>`).join('')}</nav>`;
  if (tab === 'logs') return tabs + logsStudent(s); // (their uploads and sign-ins: Logs)
  if (tab === 'contacts') return tabs + pcTab(s); // (Patient Contacts: count, paperwork, your review notes)
  if (tab === 'overview') return tabs + `<div class="sp-cards">
      <section class="sp-card"><h3>Contact</h3>
        <dl class="sp-kv">
          <dt>Email</dt><dd>${validEmail(p.email) ? copyLine(p.email, 'Email') : '<span class="tbd">no email in the sheet</span>'}</dd>
          <dt>Phone</dt><dd>${S.phoneEd === s.sid
            ? `<span class="phone-ed"><input id="ph-${s.sid}" data-draft="ph-${s.sid}" value="${esc(S.drafts['ph-' + s.sid] ?? s.phone ?? '')}" placeholder="804-555-0123" autocomplete="off"><button class="btn tiny primary" data-act="phoneSave" data-sid="${s.sid}">Save</button><button class="link" data-act="phoneCancel" data-sid="${s.sid}">Cancel</button></span>`
            : s.phone ? `${copyLine(s.phone, 'Phone')}<button class="copy-btn" data-act="phoneEdit" data-sid="${s.sid}" title="Change their phone" aria-label="Change their phone">${ICONS.pencil}</button>`
            : `<button class="link" data-act="phoneEdit" data-sid="${s.sid}">Add phone</button>`}</dd>
          <dt>Portal</dt><dd>${/^(paused|limited)$/i.test(s.status) ? `<span class="limited-pill">${esc(s.status)}</span>` : esc(s.status || 'Active')}</dd>
          <dt>Last active</dt><dd>${(la => !la.ready ? '<span class="muted">…</span>' : la.at ? `<span title="Their last sign-in, portal click or video played">${esc(logsWhen(la.at))}</span>` : '<span class="muted">Not yet</span>')(lastActiveOf(s))}</dd>
          ${s.minor ? `<dt>Guardian</dt><dd><button class="link" data-act="guardianOpen" data-sid="${s.sid}">${g.name ? esc(g.name) + (g.relation ? ' · ' + esc(g.relation) : '') : 'Add their info'}</button></dd>` : ''}
        </dl></section>
      <section class="sp-card"><h3 class="sp-h-row">Enrollment &amp; payments${pvBtn(s)}</h3>
        <dl class="sp-kv">
          <dt>Textbook</dt><dd><button class="cell-link" data-act="cellEd" data-sid="${s.sid}" data-k="book">${p.bookCode ? esc(p.bookCode) : c[RC.book] ? 'Bought · no code yet' : 'Not through us'}</button>${p.bookCode ? `<button class="copy-btn" data-act="copyText" data-text="${esc(p.bookCode)}" data-what="Book code" title="Copy book code" aria-label="Copy book code">${COPY_ICON}</button>${bookIssued(s, p) ? ` <span class="muted small nowrap">issued ${bookIssued(s, p, true)}</span>` : ''}` : ''}</dd>
          <dt>Payments</dt><dd>${payChips(p)}${(p.ext.next || p.ext.final) && !(p.paidNext && p.paidFinal) ? ' <span class="tag-soft">$ extension</span>' : ''}</dd>
          <dt>Orientation</dt><dd><button class="cell-link" data-act="emLateOpen" data-sid="${s.sid}">${p.orient ? monthDay(p.orient) + (p.late ? ' · ' + esc(p.time || 'time?') : '') : 'TBD'}</button>${p.late ? ` <span class="tag-soft">${p.makeup ? 'make-up' : 'late enrollee'}</span>` : ''}</dd>
          <dt>VAOEMS #</dt><dd>${(lateNo || info.courseNo) ? esc(lateNo || info.courseNo) : '<span class="muted">–</span>'}${lateNo ? ' <span class="muted small">(late enrollment course)</span>' : ''}</dd>
        </dl></section>
    </div>
    <section class="sp-card sp-wide"><h3>Notes</h3>
      <textarea id="${dk}" data-draft="${dk}" rows="5" placeholder="Anything about ${esc(firstName(s.name))}">${esc(S.drafts[dk] ?? c[RC.notes] ?? '')}</textarea>
      <div class="ce-save"><button class="btn small" data-act="spNoteSave" data-sid="${s.sid}">Save note</button></div>
    </section>${pmStudentSection(s)}`;
  if (tab === 'course') {
    // Grades: pre-final (coursework; from January the portal's quizzes/exams) → final exam (paper, typed) → final course grade.
    const finalCourse = gr.counted != null ? (gr.total ?? numOrNull(c[RC.grade])) : gr.override;
    const gNum = (n, cls = '') => `<b class="${n != null && n < PASS_MARK ? 'low' : ''} ${cls}">${gradeNum(n)}</b>`;
    const toGb = svPortalClass() ? `data-act="gbFocus" data-sid="${s.sid}"` : `data-act="cellEd" data-sid="${s.sid}" data-k="grade"`; // (JBL classes: no Gradebook)
    return tabs + `<section class="sp-card sp-wide sp-grades"><h3>Grades ${edit('grade')}</h3>
        <div class="gr-bar">
          <button class="gr-item gr-go" ${toGb} title="${svPortalClass() ? 'Open the Gradebook' : 'Change the course grade'}"><span>Pre-final grade</span>${gNum(gr.coursework)}</button>
          <button class="gr-item gr-go" data-act="cellEd" data-sid="${s.sid}" data-k="final" title="Type the final exam (and retake)"><span>Final exam</span>${gNum(gr.counted)}${gr.retake != null ? `<em class="muted small">first ${gradeNum(gr.final)}, retake ${gradeNum(gr.retake)}</em>` : ''}</button>
          <button class="gr-item gr-go gr-final ${finalCourse == null ? '' : finalCourse < PASS_MARK ? 'fail' : 'pass'}" ${toGb} title="${svPortalClass() ? 'Open the Gradebook' : 'Change the course grade'}"><span>Final course grade</span>${gNum(finalCourse)}${gr.override != null ? '<em class="muted small">typed</em>' : ''}</button>
        </div></section>
      <div class="sp-cards">
      <section class="sp-card"><h3>Assignments <span class="muted small">${assignList().filter(([L]) => assignDone(s, L)).length} of ${assignList().length}</span></h3>
        ${(() => { let grp = ''; return assignList().map(r => (r[3] !== grp ? (grp = r[3], `<p class="mini-head ce-group">${esc(grp)}</p>`) : '')
          + (r[0] === RC.cpr && c[RC.cprSign] ? ceLine(s, r).replace('</label>', ` <button class="cell-link ce-aside" data-act="cellEd" data-sid="${s.sid}" data-k="cpr" title="CPR class sign-up">Class ${esc(c[RC.cprSign])}</button></label>`)
          : ceLine(s, r, { short: true }))).join(''); })()}
      </section>
      <div class="sp-col">
      <section class="sp-card sp-clin"><h3>Clinical overview</h3>
        <dl class="sp-kv">
          <dt>Clearance</dt><dd><button class="clr-pill ${isCleared(s) ? 'on' : ''}" data-act="cellEd" data-sid="${s.sid}" data-k="ride" title="What's done and what's missing">${isCleared(s) ? '✓ Cleared' : `Not cleared · ${clearDone(s)} of ${clearItems().length}`}</button></dd>
          <dt>Clinical site</dt><dd>${siteText(s)}</dd>
          ${raReqDd(s)}
          <dt>Contacts</dt><dd>${s.contacts || 0} of ${CONTACTS_DONE}</dd>
          <dt>Paperwork</dt><dd>${pwLine(s)}</dd>
          <dt>Review</dt><dd>${pwRevLine(s)}</dd>
        </dl></section>
      ${prCard(s)}
      ${resOverviewCard(s)}</div>
    </div>${svCard(s)}<div class="sp-cards sp-bottom">${xaCard(s)}${qzExtCard(s)}</div>`; // (bottom, under Skills videos: Extra attempts | deadlines, Dec 22)
  }
  return tabs; // (Academy Week: its sections follow, in drawer())
}
// Academy Week tab: psychomotor and final sigs, the dispositions, and the NREMT attempts, one row each.
function spAwRows(s) {
  const row = (title, cells, cls = '') => `<div class="sp-row ${cls}"><span class="sp-row-title">${title}</span>${cells.map(r => ceLine(s, r)).join('')}</div>`;
  return `<section><h3>Exams &amp; disposition</h3>
    <div class="sp-row"><span class="sp-row-title">Psychomotor</span>${rosterCell(s, 'awV')}${ceLine(s, [RC.psych, 'Result', 'select'])}</div>
    ${row('Disposition', [[RC.lcp, 'Last Class Paperwork'], [RC.vaoems, 'VAOEMS', 'select'], [RC.nremtDispo, 'NREMT', 'select']], 'sp-dispo')}
    ${row('NREMT exam', [[RC.n1, '1st', 'select'], [RC.n2, '2nd', 'select'], [RC.n3, '3rd', 'select']], 'sp-nremt')}
  </section>`;
}
// CPR pop-up (Dec 21): their CPR class sign-up as the two tiles students pick from, the mid-course CPR day (Course Details →
// Full CPR course) or Academy Week. Writes what the portal writes (J: "9/12/26" or "Academy"); no 2-week cutoff here
// (an override: a late sign-up, or a student who emailed). Tapping the picked one clears it.
const cprShort = iso => { const d = parseIso(iso); return (d.getMonth() + 1) + '/' + d.getDate() + '/' + String(d.getFullYear()).slice(2); };
function cprPicked(s) {
  const v = String(cellsOf(s)[RC.cprSign] || '').trim(), i = cohortInfo();
  if (!v) return '';
  if (/^academy/i.test(v)) return 'aw';
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  return m && isIsoDate(i.cpr) && cprShort(i.cpr) === m[1] + '/' + m[2] + '/' + m[3].slice(-2) ? 'mid' : 'other';
}
function cprTiles(s) {
  const i = cohortInfo(), pick = cprPicked(s), v = String(cellsOf(s)[RC.cprSign] || '').trim();
  const dayTxt = iso => isIsoDate(iso) ? esc(parseIso(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })) : '';
  const tile = (k, t, sub, off) => `<button class="cpr-tile ${pick === k ? 'on' : ''}" data-act="cprPick" data-sid="${s.sid}" data-v="${k}" ${off ? 'disabled' : ''}>
    <b>${t}</b><span>${sub}</span>${pick === k ? '<em>Signed up ✓</em>' : ''}</button>`;
  return `<p class="mini-head ce-group">CPR class sign-up</p><div class="cpr-tiles">
    ${tile('mid', 'Mid-course CPR day', isIsoDate(i.cpr) ? dayTxt(i.cpr) : 'Date not set', !isIsoDate(i.cpr))}
    ${tile('aw', 'Academy Week', isIsoDate(i.academyStart) ? dayTxt(i.academyStart) : 'Date not set', false)}</div>
    ${pick === 'other' ? `<p class="muted small ce-sub">On the roster now: ${esc(v)}</p>` : ''}`;
}
function cellEdModal() {
  const ed = S.cellEd, s = ed && studentBySid(ed.sid);
  if (!s || !CELL_EDITS[ed.k]) return '';
  const [title, rows] = CELL_EDITS[ed.k], c = cellsOf(s), dk = x => 'ce-' + x + '-' + s.sid;
  let body = rows.map(r => ceLine(s, r)).join('');
  if (ed.k === 'ride') body = clearItems().map(([L, l, kind]) => ceLine(s, [L, { [RC.cpr]: 'CPR card uploaded', [RC.fp]: 'Background check (FieldPrint)', [RC.clear]: 'Clinical Readiness (attestation)', [RC.review]: 'Patient Assessment Demonstration' }[L] || l, kind])).join('');
  if (ed.k === 'ride') body = `<p class="clr-sum ${isCleared(s) ? 'on' : ''}">${isCleared(s) ? '✓ Cleared for clinicals' : `${clearDone(s)} of ${clearItems().length} done · not cleared yet`}</p>` + body + raView(s);
  if (ed.k === 'paper' && svPortalClass()) body = sylRow(s) + body; // (Dec 21: the Syllabus Quiz first)
  if (ed.k === 'pay') body += `<button class="link ce-more" data-act="emExtOpen" data-sid="${s.sid}">Due dates and discount…</button>`;
  if (ed.k === 'book') { // their code (to copy) and when it was given out, above the tick
    const p = emPerson(s), when = bookIssued(s, p);
    body = `<dl class="sp-kv"><dt>Code</dt><dd>${p.bookCode ? copyLine(p.bookCode, 'Book code') : '<span class="muted">No code issued yet</span>'}</dd>
      ${p.bookCode ? `<dt>Issued</dt><dd>${when || '<span class="muted">–</span>'}</dd>` : ''}</dl>` + body;
  }
  if (ed.k === 'cpr') body += cprTiles(s);
  if (ed.k === 'review') body = demoEdBody(s);
  if (ed.k === 'final') { // just the final and the retake (the cursor starts in Final exam, or Retake once there's a final)
    const g = gradeOf(s), v = (f, cur) => esc(S.drafts[dk(f)] ?? (cur == null ? '' : gradeNum(cur)));
    const inp = (f, label, cur, note) => `<label class="ce-row"><span>${label}</span><input id="${dk(f)}" data-draft="${dk(f)}" data-grade="${s.sid}" data-grade-enter="${s.sid}" data-sid="${s.sid}" inputmode="decimal" value="${v(f, cur)}" placeholder="–"><span class="muted small">${note}</span></label>`;
    body = inp('fin', 'Final exam', g.final, '30% of the course grade') + inp('re', 'Retake', g.retake, 'the higher score counts')
      + `<p class="muted small">The final exam needs ${PASS_MARK} or higher to pass.</p>
      <div class="ce-save"><button class="btn primary" data-act="gradeSave" data-sid="${s.sid}">Save</button></div>`;
  }
  if (ed.k === 'grade') {
    const g = gradeOf(s), v = (f, cur) => esc(S.drafts[dk(f)] ?? (cur == null ? '' : gradeNum(cur)));
    const inp = (f, label, cur, note = '') => `<label class="ce-row"><span>${label}</span><input id="${dk(f)}" data-draft="${dk(f)}" data-grade="${s.sid}" inputmode="decimal" value="${v(f, cur)}" placeholder="–">${note ? `<span class="muted small">${note}</span>` : ''}</label>`;
    const typed = f => S.drafts[dk(f)] !== undefined ? numOrNull(S.drafts[dk(f)]) : null;
    const live = { ...g, coursework: S.drafts[dk('cw')] !== undefined ? typed('cw') : g.coursework, final: S.drafts[dk('fin')] !== undefined ? typed('fin') : g.final,
      retake: S.drafts[dk('re')] !== undefined ? typed('re') : g.retake };
    const best = [live.final, live.retake].filter(x => x != null), counted = best.length ? Math.max(...best) : null;
    const calc = live.coursework != null && counted != null ? Math.round((live.coursework * (1 - FINAL_WEIGHT) + counted * FINAL_WEIGHT) * 10) / 10 : null;
    body = (svPortalClass() ? `<div class="ce-row"><span>Pre-final grade</span><b>${gradeNum(g.coursework)}</b><span class="muted small">70% · from the portal's quizzes and exams (Gradebook)</span></div>`
        : inp('cw', 'Pre-final grade (from JBL)', g.coursework, '70%'))
      + inp('fin', 'Final exam', g.final, '30%') + inp('re', 'Retake', g.retake, 'the higher score counts')
      + `<div class="ce-total"><span>Final course grade</span><b class="${calc != null && calc < PASS_MARK ? 'low' : ''}" id="ceCalc">${calc == null ? '–' : gradeNum(calc)}</b><span class="muted small">calculated</span></div>`
      + inp('ov', 'Or type the total', g.override, 'from JBL, if it differs')
      + `<p class="muted small">Both the final exam and the course grade need ${PASS_MARK} or higher to pass.</p>
      <div class="ce-save"><button class="btn primary" data-act="gradeSave" data-sid="${s.sid}">Save</button></div>`;
  }
  return `<div class="overlay" data-act="cellEdClose"><div class="modal confirm cell-ed" data-stop>
    <div class="modal-head"><h2>${esc(title)} <span class="muted small">${nmH(s.name)}</span></h2><button class="x big" data-act="cellEdClose" aria-label="Close">×</button></div>
    <div class="modal-body">${body}</div></div></div>`;
}
function cellEdClose() { S.cellEd = null; Object.keys(S.drafts).filter(k => /^ce-/.test(k)).forEach(k => delete S.drafts[k]); render(); }

// Patient contact taps add up right away (S.pcPend[sid].by) and go to the sheet together, about a second after the last
// one (one save for 5 → 10). A tap while a save is going waits for it, then goes in the next save.
async function changePc(sid, by, { now = false } = {}) {
  const s = S.sheet.students.find(x => slug(x.name) === sid);
  if (!s || !by || (by < 0 && s.contacts <= 0)) return;
  by = Math.max(-s.contacts, by);
  const p = S.pcPend[sid] = S.pcPend[sid] || { by: 0, timer: 0 };
  p.by += by; s.contacts += by; keepSheetCopy(); render();
  clearTimeout(p.timer);
  p.timer = setTimeout(() => flushPc(sid), now ? 0 : 900);
}
async function flushPc(sid) {
  const s = S.sheet.students.find(x => slug(x.name) === sid), p = S.pcPend[sid];
  if (!s || !p || !p.by || S.pcBusy[sid]) return; // (a save already going: it sends these after)
  const by = p.by; p.by = 0; S.pcBusy[sid] = true; render();
  try {
    const count = await Sheets.changeContacts(S.cohortKey, s, by);
    s.contacts = count + p.by; // (the sheet's number, plus any taps since)
  } catch (e) {
    s.contacts -= by; toast(e.message);
  }
  delete S.pcBusy[sid];
  if (p.by) flushPc(sid); else { delete S.pcPend[sid]; render(); }
}
// The pop-up's typed number: saves the difference in one go (Enter or clicking away; Esc = never mind).
function pcTypeDone(el, save) {
  const sid = el.dataset.pctype, s = S.sheet && S.sheet.students.find(x => slug(x.name) === sid);
  S.pcType = null;
  const v = parseInt(el.value, 10);
  if (save && s && isFinite(v) && v >= 0 && v !== s.contacts) changePc(sid, v - s.contacts, { now: true }); else render();
}

// The student page's bottom buttons: a page being saved, pause / play, a door with an arrow leaving.
const SP_ICONS = {
  record: '<svg viewBox="0 0 24 24"><path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/><path d="M12 11v6M9.5 14.5 12 17l2.5-2.5"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z"/></svg>',
  leave: '<svg viewBox="0 0 24 24"><path d="M13 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H13"/><path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5"/></svg>',
};
// Monitor student on phones: a flag (filled while monitoring).
const FLAG_ICON = '<svg viewBox="0 0 24 24"><path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2.5 4 2.5 4h-11"/></svg>';
// Their "Name Submissions (email)" folder: the Admin script finds it the first time their pop-up opens (in the
// background), then students/{sid}.subUrl remembers it. Folder icon + ↗ next to Monitor; dimmed while looking / when none.
const subLook = {}, subErr = {}; // sid → 'busy' | 'none'; why a lookup failed
function subFolderBtn(s) {
  const url = (S.studentsDoc[s.sid] || {}).subUrl;
  if (url) return `<a class="sub-folder" href="${esc(url)}" target="_blank" rel="noopener" data-name="${esc(s.name)} Submissions" title="Submissions" aria-label="Submissions folder">${LINK_ICONS.folder}${ARROW_OUT}</a>`;
  if (!subLook[s.sid] && S.studentsLoaded) { subLook[s.sid] = 'busy'; setTimeout(() => findSubFolder(s), 0); }
  return `<button class="sub-folder off" ${subLook[s.sid] === 'none' ? `data-act="subFolderNone" data-sid="${s.sid}"` : 'disabled'} title="${subLook[s.sid] === 'none' ? 'No submissions folder yet' : 'Finding their submissions folder…'}" aria-label="Submissions folder">${LINK_ICONS.folder}${ARROW_OUT}</button>`;
}
async function findSubFolder(s) {
  try {
    const out = await Sheets.submissionFolder(S.cohortKey, s, emPerson(s).email);
    if (out && out.url) { await Store.set(P('students/' + s.sid), { subUrl: out.url }); S.studentsDoc[s.sid] = { ...(S.studentsDoc[s.sid] || {}), subUrl: out.url }; delete subLook[s.sid]; }
    else subLook[s.sid] = 'none';
  } catch (e) { subLook[s.sid] = 'none'; subErr[s.sid] = e.message; }
  render();
}
function drawer() {
  const s = studentBySid(S.open);
  if (!s) return '';
  // Conduct: on Overview (or opened on its own); the rest: the Academy Week tab (or one part opened from its view).
  const part = S.openPart, awOn = !!part || spTab() === 'aw';
  const show = p => p === 'attendance' ? (part ? part === p : spTab() === 'overview') : awOn && (!part || part === p || (p === 'contacts' && part === 'fix'));
  // From "To fix": notes still waiting on a fix go first.
  const contacts = S.contacts.filter(c => c.sid === s.sid)
    .sort((a, b) => (part === 'fix' ? (!!(a.fixed || !a.fix) - !!(b.fixed || !b.fix)) : 0) || b.created - a.created);
  const warns = S.warnings.filter(w => w.sid === s.sid).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
  const dk = k => k + '-' + s.sid;
  const note = S.drafts[dk('note')] ?? s.note;
  const allC = !!S.drafts[dk('call')]; // "All contacts" picked: a note for every contact, no number
  return `<div class="overlay side" data-act="closeStudent"><aside class="drawer ${part ? '' : 'wide'}" data-stop>
    <div class="drawer-head"><h2><button class="name-edit" data-act="renameAsk" data-sid="${s.sid}" title="Change name, email or cohort">${esc(s.name)}<span class="name-pencil" aria-hidden="true">${ICONS.pencil}</span></button>${minorTag(s)}${subFolderBtn(s)}</h2><button class="x big" data-act="closeStudent" aria-label="Close">×</button></div>
    <div class="drawer-body" data-keep-scroll="drawer">
      ${part ? '' : studentPageTop(s)}

      ${part || !awOn ? '' : `<label class="attend-line">${circle(!s.out, `data-act="attend" data-sid="${s.sid}"`)} Attending academy week
        ${s.out ? `<span class="muted small">(${outLabel(s)}: left off binder covers, squads and counts)</span>` : ''}</label>`}

      ${show('skills') ? `<section>
        <h3>Skills</h3>
        <div class="seg wide">${[['on', 'On track'], ['behind', 'Behind'], ['done', 'Done']].map(([k, l]) =>
          `<button class="${s.skill === k ? 'on ' + k : ''}" data-act="skill" data-sid="${s.sid}" data-v="${k}">${l}</button>`).join('')}</div>
        ${s.skill === 'behind' ? `<p class="muted small">Tap what they’re behind on:</p>
          ${DEFAULTS.skills.map(g => `<div class="skill-group"><span>${esc(g.group)}</span><div>${g.items.map(k =>
            `<button class="chip small ${s.behind.includes(k) ? 'on warn' : ''}" data-act="behind" data-sid="${s.sid}" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div></div>`).join('')}` : ''}
        <textarea id="${dk('note')}" data-draft="${dk('note')}" data-change="note" data-sid="${s.sid}" rows="2" placeholder="Skills note (optional)">${esc(note)}</textarea>
      </section>` : ''}

      ${!part && awOn ? spAwRows(s) : ''}

      ${show('peers') && peerStats()[s.name] ? (st => `<section>
        <h3>Peer Evaluations</h3>
        <p class="muted small">${st.n} rating${st.n === 1 ? '' : 's'} from their squad, including their own.</p>
        <div class="peer-grid">${PEER_KEYS.map(([k, l]) => `<div><span>${l}</span><b>${st.avg[k].toFixed(1)}</b>${st.zeros[k] ? `<span class="peer-flag">⚑ ${st.zeros[k]} × 0</span>` : ''}</div>`).join('')}</div>
        ${st.zeroCount ? '<p class="peer-flag-note">⚑ Someone rated them 0 (Serious concern).</p>' : ''}
        <p class="peer-rows-head">Each rating</p>
        <ul class="peer-rows">${st.rows.map(r => `<li>${PEER_KEYS.map(([k, l]) => `<span class="${r[k] === 0 ? 'peer-flag' : ''}">${l} <b>${r[k]}</b></span>`).join('<span class="dot">·</span>')}</li>`).join('')}</ul>
      </section>`)(peerStats()[s.name]) : ''}

      ${show('attendance') ? `<section>
        <h3>Conduct</h3>
        <div class="log-form">
          <div class="row2">
            <div class="lbl">Date${datePicker(dk('wdate'))}</div>
            <label>Type<select id="${dk('wtype')}" data-draft="${dk('wtype')}">${DEFAULTS.warningTypes.map(t => `<option ${S.drafts[dk('wtype')] === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          </div>
          <textarea id="${dk('wnote')}" data-draft="${dk('wnote')}" rows="2" placeholder="What happened?">${esc(S.drafts[dk('wnote')] || '')}</textarea>
          <button class="btn primary" data-act="addWarning" data-sid="${s.sid}">Add</button>
        </div>
        <ul class="log">${warns.map(w => S.warnEd === w.id ? `<li class="log-edit"><div class="log-form">
          <div class="row2">
            <div class="lbl">Date${datePicker('we-date-' + w.id)}</div>
            <label>Type<select id="we-type-${w.id}" data-draft="we-type-${w.id}">${[...new Set([...DEFAULTS.warningTypes, S.drafts['we-type-' + w.id]])].map(t => `<option ${S.drafts['we-type-' + w.id] === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
          </div>
          <textarea id="we-note-${w.id}" data-draft="we-note-${w.id}" rows="3" placeholder="What happened?">${esc(S.drafts['we-note-' + w.id] || '')}</textarea>
          <div class="log-edit-btns"><button class="btn primary" data-act="saveWarning" data-id="${w.id}">Save</button><button class="btn" data-act="cancelWarning">Cancel</button></div>
        </div></li>` : `<li>
          <div><span class="tag ${/warning/i.test(w.type) ? 'red' : ''}">${esc(w.type)}</span> <span class="muted small">${monthDay(w.date)}</span>
            ${w.note ? `<p>${esc(w.note)}</p>` : ''}</div>
          <button class="x log-pen" data-act="editWarning" data-id="${w.id}" title="Edit" aria-label="Edit">✎</button>
          <button class="x" data-act="delWarning" data-id="${w.id}" aria-label="Delete">×</button></li>`).join('') || '<li class="empty">Nothing recorded.</li>'}</ul>
      </section>` : ''}
      ${part ? '<button class="link show-all" data-act="openAll">Show everything</button>' : `<section class="drop-sec">
        <button class="btn small watch-foot ${watchOf(s) ? 'on' : ''}" data-act="watchAsk" data-sid="${s.sid}" title="${esc(watchOf(s) ? 'Monitoring: ' + (watchOf(s).why || 'no note') : 'Monitor this student')}">${FLAG_ICON}${watchOf(s) ? 'Monitoring' : 'Monitor<span class="off-phone"> student</span>'}</button>
        <button class="btn small" data-act="portalStatus" data-sid="${s.sid}" ${S.portalBusy === s.sid ? 'disabled' : ''}>${/^(paused|limited)$/i.test(s.status) ? SP_ICONS.play + 'Full<span class="off-phone"> access</span>' : SP_ICONS.pause + 'Limit<span class="off-phone"> access</span>'}</button>
        <button class="btn small" data-act="recordSave" data-sid="${s.sid}" ${S.recordBusy ? 'disabled' : ''} title="Save a PDF of everything about ${esc(firstName(s.name))} (incl. monitoring notes) in the Admin folder">${SP_ICONS.record}${S.recordBusy === s.sid ? 'Saving…' : 'Save<span class="off-phone"> record</span>'}</button>
        <button class="btn small drop-btn" data-act="dropAsk" data-sid="${s.sid}">${SP_ICONS.leave}Drop<span class="off-phone"> / Withdraw</span></button>
      </section>`}
    </div>
  </aside></div>`;
}

// Change name or email (from a student's pop-up): the Admin Apps Script changes the roster and moves everything
// that goes by their name or email (changeStudent_), so nothing is lost the way it is when only the sheet changes.
// Cohort: move them to another Active/Upcoming cohort (moveStudent_), after an "Are you sure?" listing what moves.
const moveCohorts = () => S.cohorts.filter(c => c.key === S.cohortKey || (/active|upcoming/i.test(c.status || '') && (!isTestCohort(c.key) || isTestCohort(S.cohortKey))));
function renameModal() {
  const s = studentBySid(S.renameAsk);
  if (!s) return '';
  const toKey = S.drafts['rn-cohort'] || S.cohortKey, moving = toKey !== S.cohortKey;
  if (S.renameBusy) return `<div class="overlay"><div class="modal confirm"><div class="modal-head"><h2>${moving ? `Moving ${esc(s.name)} to ${esc(toKey)}…` : `Updating ${esc(s.name)}…`}</h2></div>
    <div class="modal-body"><p class="muted">${moving ? 'Moving their roster row and their history here.' : 'Changing the roster, the Student Portal’s records and their history here.'} This takes a few seconds.</p></div></div></div>`;
  const name = S.drafts['rn-name'] ?? s.name, email = S.drafts['rn-email'] ?? (s.email || '');
  if (S.renameConfirm) return `<div class="overlay" data-act="renameBack"><div class="modal confirm rename-modal" data-stop>
    <div class="modal-head"><h2>Move to ${esc(toKey)}?</h2><button class="x big" data-act="renameBack" aria-label="Back">×</button></div>
    <div class="modal-body">
      <p>Are you sure you want to move <b>${esc(String(name).trim() || s.name)}</b> from ${esc(cname())} to <b>${esc(toKey)}</b>?</p>
      <p class="muted small move-head">Moves with them</p>
      <ul class="move-list">
        <li>Their roster row: name, email, Textbook and payment ticks, everything else on it, and cell notes. It goes in ${esc(toKey)}’s first empty row.</li>
        <li>Their history here: emails already sent (so the Welcome isn’t sent again), their book code, and notes.</li>
      </ul>
      <p class="muted small move-head">Changes</p>
      <ul class="move-list">
        <li>They come off the ${esc(cname())} roster. It isn’t a drop: nothing goes on the Dropped Students Record.</li>
        <li>Custom orientation and payment dates are cleared. ${esc(toKey)}’s own dates apply (set new ones on their student page if they still need them).</li>
        <li>${esc(cname())}’s overdue-payment and orientation to-dos for them are deleted.</li>
      </ul>
      <p class="muted small move-head">Stays with ${esc(cname())}</p>
      <ul class="move-list"><li>Anything already in the Student Portal (Assignment Log, review sign-ups, submissions folder). A student only moves mid-course with a start-over enrollment, as a new row.</li></ul>
    </div>
    <div class="modal-foot"><button class="btn" data-act="renameBack">Go back</button><button class="btn primary" data-act="renameMove">Yes, move them</button></div>
  </div></div>`;
  const doc = S.studentsDoc[s.sid] || {}, minor = S.drafts['rn-minor'] ?? !!doc.minor, g = doc.guardian || {};
  const opts = moveCohorts().map(c => `<option value="${esc(c.key)}" ${c.key === toKey ? 'selected' : ''}>${esc(c.key)}${c.key === S.cohortKey ? ' (now)' : ''}</option>`).join('');
  return `<div class="overlay" data-act="renameCancel"><div class="modal confirm rename-modal" data-stop>
    <div class="modal-head"><h2>Change name, email or cohort</h2><button class="x big" data-act="renameCancel" aria-label="Close">×</button></div>
    <div class="modal-body">
      <label class="field">Name <span class="muted small">Last, First (Nickname), like the roster</span><input id="rn-name" data-draft="rn-name" value="${esc(name)}" autocomplete="off"></label>
      <label class="field">Email<input id="rn-email" data-draft="rn-email" value="${esc(email)}" autocomplete="off" inputmode="email"></label>
      <label class="field">Cohort <span class="muted small">to move them to another class</span><select id="rn-cohort" data-change="rnCohort">${opts}</select></label>
      <label class="rn-minor">${circle(minor, 'data-act="rnMinor"')} Under 18 <span class="muted small">(shows <span class="minor-tag static">&lt;18</span> by their name; their parent/guardian is copied on their emails)</span></label>
      ${minor ? `<p class="muted small move-head">Parent/Guardian</p>${guardianFields('rn-g', g)}` : ''}
      <p class="muted small">Updates the roster and keeps all of their records together, so nothing is lost or duplicated.</p>
    </div>
    <div class="modal-foot"><button class="btn" data-act="renameCancel">Cancel</button><button class="btn primary" data-act="renameGo">${moving ? 'Next' : 'Save'}</button></div>
  </div></div>`;
}
function renameClose() { S.renameAsk = null; S.renameConfirm = false; Object.keys(S.drafts).filter(k => /^rn-/.test(k)).forEach(k => delete S.drafts[k]); render(); }

/* ---------- Under 18: the <18 tag and their parent/guardian ----------
   students/{sid}.minor (true) and .guardian { name, relation, email, phone }: from the Tally enrollment form (Tally Sync),
   or ticked + typed in Change name, email or cohort. The guardian's email is CC'd on that student's own email drafts and
   BCC'd on the cohort's group ones (emails.js emBuild). */
const minorTag = s => s.minor ? ` <button class="minor-tag" data-act="guardianOpen" data-sid="${s.sid}" title="Under 18: parent/guardian contact">&lt;18</button>` : '';
const G_FIELDS = [['name', 'Name'], ['relation', 'Relation', 'Parent, grandparent, aunt/uncle…'], ['email', 'Email'], ['phone', 'Phone']];
function guardianFields(pre, g) {
  return `<div class="g-fields">${G_FIELDS.map(([k, l, ph]) => `<label class="field">${l}<input id="${pre}-${k}" data-draft="${pre}-${k}" value="${esc(S.drafts[pre + '-' + k] ?? g[k] ?? '')}" autocomplete="off"${ph ? ` placeholder="${ph}"` : ''}${k === 'email' ? ' inputmode="email"' : k === 'phone' ? ' inputmode="tel"' : ''}></label>`).join('')}</div>`;
}
const guardianFrom = (pre, g) => Object.fromEntries(G_FIELDS.map(([k]) => [k, String(S.drafts[pre + '-' + k] ?? g[k] ?? '').trim()]));
const telHref = p => 'tel:' + String(p).replace(/[^\d+]/g, '');
function guardianModal() {
  const s = studentBySid(S.guardianAsk);
  if (!s) return '';
  const g = (S.studentsDoc[s.sid] || {}).guardian || {}, editing = S.guardianEdit || !Object.values(g).some(Boolean);
  const body = editing ? guardianFields('gd', g)
    : `<dl class="g-info">
        <dt>Name</dt><dd>${esc(g.name || '–')}${g.relation ? ` <span class="muted">· ${esc(g.relation)}</span>` : ''}</dd>
        <dt>Email</dt><dd>${g.email ? `<a href="mailto:${esc(g.email)}" data-chrome>${esc(g.email)}</a>` : '–'}</dd>
        <dt>Phone</dt><dd>${g.phone ? `<a href="${esc(telHref(g.phone))}" data-chrome>${esc(g.phone)}</a>` : '–'}</dd>
      </dl><p class="muted small">Copied on ${esc(firstName(s.name))}’s emails (CC on their own, BCC on the cohort’s group ones).</p>`;
  return `<div class="overlay" data-act="guardianClose"><div class="modal confirm guardian-modal" data-stop>
    <div class="modal-head"><h2>Parent/Guardian <span class="muted small">${nmH(s.name)}</span></h2>
      <span class="panel-actions">${editing ? '' : `<button class="eye" data-act="guardianEdit" title="Edit" aria-label="Edit">${ICONS.pencil}</button>`}<button class="x big" data-act="guardianClose" aria-label="Close">×</button></span></div>
    <div class="modal-body">${body}</div>
    ${editing ? `<div class="modal-foot"><button class="btn" data-act="guardianClose">Cancel</button><button class="btn primary" data-act="guardianSave">Save</button></div>` : ''}
  </div></div>`;
}
function guardianClose() { S.guardianAsk = null; S.guardianEdit = false; Object.keys(S.drafts).filter(k => /^gd-/.test(k)).forEach(k => delete S.drafts[k]); render(); }

// Drop / Withdraw (from a student's pop-up). Nothing happens until "Yes": the Admin Apps Script does it all (dropStudent_).
function dropModal() {
  const s = studentBySid(S.dropAsk);
  if (!s) return '';
  const kind = S.drafts['drop-kind'] || '', date = S.drafts['drop-date'] || todayIso();
  if (S.dropBusy) return `<div class="overlay"><div class="modal confirm"><div class="modal-head"><h2>${kind === 'Dropped' ? 'Dropping' : 'Withdrawing'} ${esc(s.name)}…</h2></div>
    <div class="modal-body"><p class="muted">${S.dropBusy === 'record' ? 'Saving their record first…' : 'Updating the roster, the Dropped Students Record and the Course To-Do. This takes a few seconds.'}</p></div></div></div>`;
  const when = parseIso(date).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
  return `<div class="overlay" data-act="dropCancel"><div class="modal confirm" data-stop>
    <div class="modal-head"><h2>Drop / Withdraw</h2><button class="x big" data-act="dropCancel" aria-label="Close">×</button></div>
    <div class="modal-body">
      <p><b>${esc(s.name)}</b></p>
      <div class="seg wide">${['Dropped', 'Withdrawn'].map(k => `<button class="${kind === k ? 'on' : ''}" data-act="dropKind" data-k="${k}">${k}</button>`).join('')}</div>
      <div class="lbl drop-date">Date${datePicker('drop-date')}</div>
      <textarea id="drop-note" data-draft="drop-note" rows="2" placeholder="Note for the Dropped Students Record (optional)">${esc(S.drafts['drop-note'] || '')}</textarea>
      <label class="drop-rec">${circle(S.drafts['drop-rec'] !== false, 'data-act="dropRec"')} Save their record now <span class="muted small">(a PDF in the Admin folder, made before anything changes)</span></label>
      ${kind ? `<p>This will:</p>
      <ul class="reset-list">
        <li>Take them off the roster (everyone under them moves up a row) and put <b>${esc(s.name)} - ${kind} ${esc(when)}</b> under “Dropped/withdrawn students”, marked <b>Blocked</b>.</li>
        <li>Lock them out of the Student Portal and take them off every email, list and count here.</li>
        <li>Add them to the ${esc(cname())} Dropped Students Record (Cert # left blank for you).</li>
        <li>Add to the Course To-Do: download their JBL report and then remove JBL access, then update their VAOEMS disposition (${kind}).</li>
      </ul>
      <p class="muted small">There’s no undo.</p>` : '<p class="muted small">Pick Dropped or Withdrawn.</p>'}
    </div>
    <div class="modal-foot"><button class="btn" data-act="dropCancel">Cancel</button><button class="btn primary danger" data-act="dropGo" ${kind ? '' : 'disabled'}>${kind ? `Yes, ${kind === 'Dropped' ? 'drop' : 'withdraw'} ${esc(firstName(s.name))}` : 'Yes'}</button></div>
  </div></div>`;
}

/* ---------- Settings ---------- */
function settingsView() {
  const c = cfg();
  const dv = (k, v) => esc(S.drafts[k] ?? v);
  // A tile: title, one short line, and its button (or its own control).
  const tile = (title, line, foot, cls = '') => `<section class="set-tile ${cls}"><h3>${title}</h3><p>${line}</p><div class="set-foot">${foot}</div></section>`;
  const open = (act, label = 'Open') => `<button class="btn primary small" data-act="${act}">${label}</button>`;
  // Phones: a list of the sections first (each opens on its own, ‹ Settings goes back); Mac: every section on one page.
  const secs = [['emails', 'Emails', 'Email Templates, Book Codes, Quick Links'], ['course', 'Course &amp; Academy Week', 'Templates, Schedule Template, Scenario Library, Bag Contents'],
    ['prefs', 'Preferences', 'Look, Checked Items, Page Layout, FAQ']];
  const group = (name, tiles) => { const k = secs.find(x => x[1] === name)[0];
    return `<div class="set-sec ${S.setSec === k ? 'open' : ''}"><button class="set-back" data-act="setSec" data-k="">‹ Settings</button>
      <h2 class="set-group">${name}</h2><div class="set-grid">${tiles.join('')}</div></div>`; };
  const look = tile('Look', amHelper() ? 'How the app looks for you.' : 'How the app looks for you. Nick picks his own.',
    `<div class="seg">${THEMES.map(([k, l]) => `<button class="${myTheme() === k ? 'on' : ''}" data-act="theme" data-v="${k}">${l}</button>`).join('')}</div>`);
  const checked = tile('Checked Items', 'Whether lists start out showing what’s checked off.',
    `<div class="seg">${[[false, 'Show'], [true, 'Hide']].map(([v, l]) =>
      `<button class="${!!(S.settings && S.settings.hideCheckedDefault) === v ? 'on' : ''}" data-act="hideDefault" data-v="${v ? 1 : 0}">${l}</button>`).join('')}</div>`);
  const layout = tile('Page Layout', 'Put every box you’ve dragged back where it started.', `<button class="btn small" data-act="resetLayout">Reset layout</button>`);
  // A helper (Dahlia): just their own preferences (saved for them only: helper.js).
  if (amHelper()) return `<div class="settings sec-open"><div class="set-sec open"><h2 class="set-group">Preferences</h2><div class="set-grid">${look}${checked}${S.cohortKey ? layout : ''}</div></div></div>`;
  return `<div class="settings ${S.setSec ? 'sec-open' : ''}">
    <div class="set-list">${[['emtOpen', 'Emails', 'What each email says, when it’s due and who it goes to'], ['bookCodesOpen', 'Book Codes', `${freeCodes().length} unused`],
      ['linksEdOpen', 'Quick Links', 'The Links button on the Admin page'], ['setSec', 'Course &amp; Academy Week', secs[1][2], 'course'], ['setSec', 'Preferences', 'Look, Checked Items, Page Layout', 'prefs'],
      ['faqOpen', 'FAQ', 'How things work']].map(([act, name, what, k]) => `<button class="set-row" data-act="${act}"${k ? ` data-k="${k}"` : ''}><span><b>${name}</b><span class="muted small">${what}</span></span>${k ? '<span class="set-chev">›</span>' : ''}</button>`).join('')}</div>
    ${group('Emails', [
      tile('Email Templates', 'What each email says, when it’s due and who it goes to.', open('emtOpen', 'Edit')),
      tile('Book Codes', `Textbook access codes, each given out once. <b>${freeCodes().length}</b> unused.`, open('bookCodesOpen')),
      tile('Quick Links', 'The icon buttons along the top of the Admin page.', open('linksEdOpen', 'Edit')),
    ])}
    ${group('Course &amp; Academy Week', [
      tile('Templates', 'Setup Checklist, repeating to-dos, packing list and daily notes.', open('tplOpen', 'Edit')),
      tile('Schedule Template', 'The Day 1–5 schedule, stations and notes each cohort starts with.', open('schTplOpen', 'Edit')),
      tile('Scenario Library', 'Your scenario Docs, the skills each covers, and sign-offs needed.', open('libOpen')),
      tile('Bag Contents', 'What goes in each jump bag pocket, for the daily bag check.', open('bagEdOpen', 'Edit')),
    ])}
    ${group('Preferences', [
      look,
      checked,
      tile('Pay Rate', 'For Time Worked (the Time button): what you and Nick pay yourselves per hour.',
        `<span class="tw-rate">$<input data-change="twRate" value="${twRate()}" inputmode="decimal" aria-label="Pay rate per hour">/hr</span>`),
      layout,
      tile('FAQ - How it works', 'Answers to how things work, like Pay as, paper W-9s and when PDFs save.', open('faqOpen'), 'off-phone'), // (phones: its own row in the list)
    ])}
  </div>`;
}

/* ---------- Schedule template (Setup → Schedule Template) ---------- */
// Scenario lines added from the week plan or Additional Scenarios belong to that cohort,
// so they're left out of the template (and squads never go in it).
function stripScenarios(day) {
  const lib = libById();
  return {
    blocks: (day.blocks || []).map(b => ({ time: b.time || '', activity: b.activity || '' })),
    stations: (day.stations || []).map(st => {
      const names = (st.scen || []).map(id => lib[id] && lib[id].name).filter(Boolean);
      const content = String(st.content || '').split('\n').filter(l => !names.some(nm => l.startsWith(nm + ':'))).join('\n').replace(/\s+$/, '');
      return { topic: st.topic || '', content };
    }),
    stationNote: day.stationNote || '', notes: day.notes || '',
  };
}
function schTplModal() {
  const n = S.schTplTab, d = S.schTplDraft[n];
  const id = (...p) => ['stpl', n, ...p].join('-');
  const tools = (list, i) => `<span class="row-tools"><button class="x" data-act="stplMove" data-list="${list}" data-i="${i}" data-dir="-1" title="Move up">↑</button><button class="x" data-act="stplMove" data-list="${list}" data-i="${i}" data-dir="1" title="Move down">↓</button><button class="x" data-act="stplDel" data-list="${list}" data-i="${i}" title="Remove">×</button></span>`;
  return `<div class="overlay" data-act="schTplClose"><div class="modal schtpl" data-stop>
    <div class="modal-head"><h2>Schedule Template</h2><button class="x big" data-act="schTplClose" aria-label="Close">×</button></div>
    <div class="bag-tabs">${[1, 2, 3, 4, 5].map(x => `<button class="bag-tab ${x === n ? 'on' : ''}" data-act="schTplTab" data-n="${x}">Day ${x}</button>`).join('')}</div>
    <div class="modal-body" data-keep-scroll="schtpl"><div class="sched-grid tpl-body">
      <div class="sched-col">
        <section class="box"><div class="box-head static"><h2>Class Schedule</h2><button class="add-plus" data-act="stplAdd" data-list="blocks" title="Add a time" aria-label="Add a time">+</button></div>
          <div class="sched-rows">${d.blocks.map((b, i) => `<div class="sched-row">
            <input id="${id('bt', i)}" data-stpl="blocks" data-i="${i}" data-f="time" value="${esc(b.time)}" placeholder="Time">
            <input id="${id('ba', i)}" data-stpl="blocks" data-i="${i}" data-f="activity" value="${esc(b.activity)}" placeholder="Activity">
            ${tools('blocks', i)}</div>`).join('') || '<p class="empty">No times yet.</p>'}</div>
        </section>
        <section class="box"><div class="box-head static"><h2>Instructor Notes/Reminders</h2></div>
          <textarea id="${id('notes')}" class="sched-notes" data-stpl="notes" data-grow rows="8">${esc(d.notes)}</textarea>
        </section>
      </div>
      <div class="sched-col">
        <section class="box"><div class="box-head static"><h2>Station Content</h2><button class="add-plus" data-act="stplAdd" data-list="stations" title="Add a station" aria-label="Add a station">+</button></div>
          ${d.stations.map((st, i) => `<div class="sched-station">
            <div class="sched-station-top"><input id="${id('st', i)}" data-stpl="stations" data-i="${i}" data-f="topic" value="${esc(st.topic)}" placeholder="Station topic">${tools('stations', i)}</div>
            <textarea id="${id('sc', i)}" data-stpl="stations" data-i="${i}" data-f="content" data-grow rows="2" placeholder="Content & instructor notes">${esc(st.content)}</textarea>
          </div>`).join('') || '<p class="empty">No stations this day.</p>'}
          <label class="field sched-foot">Note under the stations
            <input id="${id('sn')}" data-stpl="stationNote" value="${esc(d.stationNote)}" placeholder="e.g. Stations with two topics: split into 30 minute segments."></label>
        </section>
      </div>
    </div></div>
    <div class="modal-foot"><span class="muted small">Used for every cohort. Days a cohort has already changed keep their changes.</span>
      ${S.sheet ? `<button class="btn" data-act="saveTemplate">Use ${esc(cname())}’s week instead</button>` : ''}
      <button class="btn primary" data-act="schTplSave">Save</button></div>
  </div></div>`;
}

/* ---------- Day Templates pop-up ---------- */
const TPL_KEYS = ['tpl-setup', 'tpl-ctodo', 'tpl-binder', 'tpl-every', 'tpl-pack', 'tpl-doc-class', 'tpl-doc-student', 'tpl-doc-skills', 'tpl-doc-final', ...ALL_DAYS.flatMap(n => ['tpl-todo-' + n, 'tpl-notes-' + n])];
function templatesModal() {
  const c = cfg(), tab = S.tplTab;
  const dv = (k, v) => esc(S.drafts[k] ?? v);
  const tabBtn = (t, label) => `<button class="bag-tab ${tab === t ? 'on' : ''}" data-act="tplTab" data-t="${t}">${label}</button>`;
  const body = tab === 'setup'
    ? `<p class="muted small">The Setup Checklist on each new cohort’s Course page. One per line; start a line with <b>#</b> to make it a heading. End a line with <b>[due 2 weeks after orientation]</b> to give it a due date (days or weeks, before or after orientation, CPR or academy week). A few items check themselves off from the Google Sheet (in the config sheet, dates/Meet link/JBL code filled in, Former/Active).</p>
       <label class="field">Course setup<textarea id="tpl-setup" data-draft="tpl-setup" rows="16">${dv('tpl-setup', c.setup.join('\n'))}</textarea></label>
       <p class="muted small">The Course To-Do shows on the Course page once the Setup Checklist is done. One per line; a <b>[due …]</b> ending works here too. Anything with “ship” and “shirt” in it gets the Print packet and Shipping file buttons.</p>
       <label class="field">Course To-Do<textarea id="tpl-ctodo" data-draft="tpl-ctodo" rows="5">${dv('tpl-ctodo', c.courseTodo.join('\n'))}</textarea></label>`
    : tab === 'every'
    ? `<p class="muted small">These go on Day 1–5’s To Do (not Prep or Finalize). One per line; a <b>[due 3 days before academy week]</b>-style ending gives one a due date. Anything with “bag check”, “check bags”, “verify bags” or “put together bags” in it opens the bag pop-up.</p>
       <label class="field">Every day<textarea id="tpl-every" data-draft="tpl-every" rows="8">${dv('tpl-every', (c.checklist.everyDay || []).join('\n'))}</textarea></label>`
    : `${tab === '6' ? '' : `<label class="field">${dayName(Number(tab))} to-dos <span class="small">(one per line${tab === '0' ? '' : ', added after the every-day ones'})</span>
         <textarea id="tpl-todo-${tab}" data-draft="tpl-todo-${tab}" rows="7">${dv('tpl-todo-' + tab, ((c.checklist.days || {})[tab] || []).join('\n'))}</textarea></label>`}
       ${tab === '0' ? `<label class="field">Packing list <span class="small">(one per line)</span>
         <textarea id="tpl-pack" data-draft="tpl-pack" rows="8">${dv('tpl-pack', c.packing.join('\n'))}</textarea></label>
       <div class="field">Binder packet <span class="small">(copies of each sheet per student, for “Prepare student binders”; 0 leaves it out)</span>
         ${packetCounter(c.packet, S.tplBinder || {}, 'tplBinderCount')}</div>` : ''}
       ${tab === '6' ? `<p class="tpl-group">Documentation Checklist <span class="muted small">(one per line)</span></p>
         <div class="day-fields">${[['class', 'Records for the Class'], ['student', 'Records for each Student'], ['skills', 'Skills sheets (physical copies only)'], ['final', 'Final Steps']].map(([k2, label]) =>
           `<label class="field">${label}<textarea id="tpl-doc-${k2}" data-draft="tpl-doc-${k2}" rows="7">${dv('tpl-doc-' + k2, (c.docs[k2] || []).join('\n'))}</textarea></label>`).join('')}</div>` : ''}
       <label class="field">${dayName(Number(tab))} notes <span class="small">(what the Notes box starts with)</span>
         <textarea id="tpl-notes-${tab}" data-draft="tpl-notes-${tab}" rows="8">${dv('tpl-notes-' + tab, c.dayNotes[tab] || '')}</textarea></label>`;
  return `<div class="overlay" data-act="tplClose"><div class="modal tpl" data-stop>
    <div class="modal-head"><h2>Templates</h2><button class="x big" data-act="tplClose" aria-label="Close">×</button></div>
    <div class="bag-tabs">${tabBtn('setup', 'Course Setup')}${tabBtn('every', 'Every day')}${ALL_DAYS.map(n => tabBtn(String(n), dayName(n))).join('')}</div>
    <div class="modal-body"><div class="tpl-body">${body}</div></div>
    <div class="modal-foot"><span class="muted small">Used for every new cohort. Changing a day’s notes here doesn’t touch notes you’ve already typed.</span>
      <button class="btn primary" data-act="tplSave">Save</button></div>
  </div></div>`;
}

/* ---------- Bag Contents editor (Setup) ----------
   Still saved as settings.bag = [{ name, items: ['BP cuff', 'i-Gel ***'] }] so the
   bag check works as before. Item ids come from pocket + name, so when one is
   renamed or moved its "which bags" choice is copied to the new id. */
const bagAll = () => Array.from({ length: cfg().bagCount }, (_, i) => i + 1);
const bagRaw = raw => ({ name: raw.replace(/\s*\*\*\*\s*$/, '').trim(), some: /\*\*\*\s*$/.test(raw) });
const bagId = (pocket, raw) => slug(pocket + ' ' + bagRaw(raw).name);
const bagCopy = () => cfg().bag.map(sec => ({ name: sec.name, items: [...sec.items] }));
async function saveBagList(bag) {
  // Old id -> new id by position isn't possible after a move, so match by "pocket|raw" pairs passed in.
  const some = cfg().someBags, moved = {};
  (bag.__from || []).forEach(([oldId, newId]) => { if (oldId !== newId && some[oldId]) moved[newId] = some[oldId]; });
  Object.keys(S.drafts).forEach(k => { if (/^bag[NI]-/.test(k)) delete S.drafts[k]; });
  const clean = bag.map(sec => ({ name: sec.name, items: sec.items.filter(Boolean) }));
  await Store.set('meta/settings', { bag: clean, ...(Object.keys(moved).length ? { someBags: moved } : {}) });
}
// The printed Skills Tracking sheet students carry (skills-tracking.pdf), for reference.
function skillsSheetModal() {
  return `<div class="overlay" data-act="skillsSheetClose"><div class="modal pdf" data-stop>
    <div class="modal-head"><h2>Skills Tracking</h2><button class="x big" data-act="skillsSheetClose" aria-label="Close">×</button></div>
    ${isPhone() ? `<div class="pdf-pages">${[1, 2].map(i => `<img src="skills-tracking-${i}.png" alt="Skills Tracking, page ${i}">`).join('')}</div>` // (phones: pictures of the 2 pages; an iPhone shows a PDF in a frame zoomed in. Remake them if the PDF changes.)
      : '<iframe src="skills-tracking.pdf#view=FitH&navpanes=0" title="Skills Tracking sheet"></iframe>'}
  </div></div>`;
}
function bagEdModal() {
  const bag = cfg().bag, all = bagAll();
  const open = S.bagOpenP || {}; // (phones: pockets start folded each time; ▸ opens one)
  const card = (sec, p) => `<section class="pocket ${open[sec.name] ? '' : 'ph-folded'}" data-p="${p}" draggable="true">
      <div class="pocket-head"><span class="pgrip" title="Drag to move this pocket">${ICONS.grip}</span>
        <button class="pocket-fold on-phone-flex" data-act="bagPocketFold" data-n="${esc(sec.name)}" aria-expanded="${!!open[sec.name]}" aria-label="Show or hide this pocket’s items">${open[sec.name] ? '▾' : '▸'}</button>
        <textarea class="pocket-name" id="bagN-${p}" data-draft="bagN-${p}" data-bagname="${p}" data-grow rows="1" aria-label="Pocket name">${esc(S.drafts['bagN-' + p] ?? sec.name)}</textarea>
        <span class="pocket-count on-phone">${sec.items.length} item${sec.items.length === 1 ? '' : 's'}</span>
        <button class="x" data-act="bagPocketDel" data-p="${p}" title="Delete this pocket" aria-label="Delete pocket">×</button></div>
      <ul class="pocket-items" data-drop="bagitems">${sec.items.map((raw, j) => {
        const it = bagRaw(raw), id = bagId(sec.name, raw);
        return `<li data-bi="${p}-${j}" draggable="true"><div class="bi-row"><span class="bgrip">${ICONS.grip}</span>
          <textarea class="bi-name" id="bagI-${p}-${j}" data-draft="bagI-${p}-${j}" data-bagitem="${p}-${j}" data-grow rows="1" aria-label="Item">${esc(S.drafts['bagI-' + p + '-' + j] ?? it.name)}</textarea>
          <button class="some-tog ${it.some ? 'on' : ''}" data-act="bagSome" data-bi="${p}-${j}" title="Only some bags carry this">${it.some ? 'Some bags' : 'All bags'}</button>
          <button class="x" data-act="bagItemDel" data-bi="${p}-${j}" title="Remove" aria-label="Remove">×</button></div>
          ${it.some ? `<div class="bi-bags">${all.map(b => `<label>${circle(bagCarries({ id, some: true }, b), `data-act="someBag" data-id="${id}" data-b="${b}"`)}<span>${b}</span></label>`).join('')}</div>` : ''}</li>`;
      }).join('')}</ul>
      <div class="add-row"><input id="bagAdd-${p}" data-draft="bagAdd-${p}" data-add="bagitem" data-p="${p}" placeholder="+ add item" value="${esc(S.drafts['bagAdd-' + p] || '')}"></div>
    </section>`;
  return `<div class="overlay" data-act="bagEdClose"><div class="modal bag-ed" data-stop>
    <div class="modal-head"><h2>Bag Contents</h2><button class="x big" data-act="bagEdClose" aria-label="Close">×</button></div>
    <div class="modal-body" data-keep-scroll="bagEd"><p class="muted small">Changes save as you go. Drag items between pockets, or drag a pocket by its dots. “Some bags” lets you tap which of bags 1–${all.length} carry it.</p>
      <div class="pocket-grid" data-drop="pockets">${bag.map(card).join('')}
        <section class="pocket add-pocket"><input id="bagPocketIn" data-draft="bagPocketIn" data-add="bagpocket" placeholder="+ Add a pocket" value="${esc(S.drafts.bagPocketIn || '')}"></section></div></div>
  </div></div>`;
}
async function bagAddItem(p) {
  const k = 'bagAdd-' + p, text = String(S.drafts[k] || '').trim();
  if (!text) return;
  delete S.drafts[k];
  const bag = bagCopy(); bag[p].items.push(text.replace(/\s*\*\*\*\s*$/, ''));
  await saveBagList(bag);
  setTimeout(() => { const el = document.getElementById(k); if (el) el.focus(); }, 0);
}
async function bagAddPocket() {
  const name = String(S.drafts.bagPocketIn || '').trim();
  if (!name) return;
  delete S.drafts.bagPocketIn;
  await saveBagList([...bagCopy(), { name, items: [] }]);
}
async function bagRename(t) {
  delete S.drafts[t.id];
  const bag = bagCopy(), from = [];
  if (t.dataset.bagname != null) {
    const p = Number(t.dataset.bagname), name = t.value.trim(), old = bag[p].name;
    if (!name) { t.value = old; return; }
    if (name === old) return;
    bag[p].items.forEach(raw => from.push([bagId(old, raw), bagId(name, raw)]));
    bag[p].name = name;
  } else {
    const [p, j] = t.dataset.bagitem.split('-').map(Number), raw = bag[p].items[j], it = bagRaw(raw), name = t.value.trim();
    if (name === it.name) return;
    if (!name) bag[p].items.splice(j, 1);
    else { bag[p].items[j] = name + (it.some ? ' ***' : ''); from.push([bagId(bag[p].name, raw), bagId(bag[p].name, name)]); }
  }
  bag.__from = from;
  await saveBagList(bag);
}
// Drag-and-drop finished: read the new order off the page.
async function bagDragDone() {
  const old = cfg().bag, from = [];
  const bag = [...document.querySelectorAll('.pocket-grid > .pocket[data-p]')].map(card => {
    const sec = old[Number(card.dataset.p)];
    return { name: sec.name, items: [...card.querySelectorAll('li[data-bi]')].map(li => {
      const [p, j] = li.dataset.bi.split('-').map(Number), raw = old[p].items[j];
      from.push([bagId(old[p].name, raw), bagId(sec.name, raw)]);
      return raw;
    }) };
  });
  bag.__from = from;
  await saveBagList(bag);
}

const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);

// In the Instructor Notes box, "- " lines show pushed in a few spaces. The spaces are
// only for looks: they come off again when it saves.
const indentDashes = text => String(text || '').split('\n').map(l => l.replace(/^\s*(?=[-–•])/, '    ')).join('\n');
const unindentDashes = text => String(text || '').split('\n').map(l => l.replace(/^\s+(?=[-–•])/, '')).join('\n');

function schChange(t) {
  const n = schedDay(), d = schedFor(n), f = t.dataset.sch;
  const val = f === 'notes' ? unindentDashes(t.value) : t.dataset.f === 'instructor' ? t.value.trim() : t.value;
  const done = () => { delete S.drafts[t.dataset.draft]; };
  if (f === 'notes' || f === 'stationNote') return saveSched(n, { [f]: val }).then(done);
  const list = d[f].map(x => ({ ...x }));
  const i = Number(t.dataset.i);
  if (!list[i]) return;
  list[i][t.dataset.f] = val;
  return saveSched(n, { [f]: list }).then(done);
}

/* ---------- Notes (saved a moment after you stop typing) ---------- */
// Day pages' notes are days/0-6; the Course page's are days/course.
const noteDay = v => isNaN(v) ? v : Number(v);
const noteTimers = {};
function saveNoteSoon(n, id) {
  clearTimeout(noteTimers[id]);
  noteTimers[id] = setTimeout(async () => {
    const text = S.drafts[id];
    if (text === undefined) return;
    await Store.set(P('days/' + n), { notes: text });
    if (document.activeElement && document.activeElement.id === id) return; // keep the draft while typing
    if (S.drafts[id] === text) delete S.drafts[id];
  }, 700);
}

/* ---------- Dash lists in Notes and sticky notes ----------
   Enter after a "- " line starts the next one with "- " (Enter on an empty "- " ends the list);
   Tab / Shift+Tab on a "- " line moves it in or out two spaces. The text stays plain. */
document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.tagName !== 'TEXTAREA' || !(t.dataset.notes || t.dataset.anote) || e.isComposing) return;
  if (!(e.key === 'Enter' && !e.shiftKey) && e.key !== 'Tab') return;
  const v = t.value, at = t.selectionStart;
  if (at !== t.selectionEnd && e.key === 'Enter') return;
  const start = v.lastIndexOf('\n', at - 1) + 1, endNl = v.indexOf('\n', at), end = endNl < 0 ? v.length : endNl;
  const line = v.slice(start, end), m = line.match(/^(\s*)- /);
  if (!m) return;
  e.preventDefault();
  let next, caret;
  if (e.key === 'Tab') {
    const pad = e.shiftKey ? Math.min(2, m[1].length) : 2;
    if (e.shiftKey && !pad) return;
    next = e.shiftKey ? v.slice(0, start) + line.slice(pad) + v.slice(end) : v.slice(0, start) + '  ' + line + v.slice(end);
    caret = Math.max(start, at + (e.shiftKey ? -pad : pad));
  } else if (!line.slice(m[0].length).trim() && at >= start + m[0].length) {
    next = v.slice(0, start) + v.slice(end); caret = start; // an empty "- " line: end the list
  } else {
    const add = '\n' + m[1] + '- ';
    next = v.slice(0, at) + add + v.slice(at); caret = at + add.length;
  }
  t.value = next; t.setSelectionRange(caret, caret);
  t.dispatchEvent(new Event('input', { bubbles: true })); // saves it, like typing does
});

/* ---------- Drag and drop ---------- */
document.addEventListener('dragstart', e => {
  const bagEl = e.target.closest && e.target.closest('.bag-ed li[data-bi], .bag-ed .pocket[data-p]');
  if (bagEl) {
    S.dragging = { type: bagEl.matches('li') ? 'bagitem' : 'pocket' };
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', 'bag'); } catch {}
    setTimeout(() => bagEl.classList.add('moving'), 0);
    return;
  }
  const el = e.target.closest && e.target.closest('[data-drag]');
  if (!el) return;
  S.dragging = el.dataset.drag === 'box' ? { type: 'box', id: el.dataset.box } : { type: 'item', id: el.dataset.id };
  e.dataTransfer.effectAllowed = 'move';
  try { e.dataTransfer.setData('text/plain', S.dragging.id); } catch {}
  const moving = el.dataset.drag === 'box' ? el.closest('.box') : el;
  setTimeout(() => moving.classList.add('moving'), 0);
});

document.addEventListener('dragover', e => {
  if (!S.dragging) return;
  if (S.dragging.type === 'pocket') {
    const grid = e.target.closest('.pocket-grid'); if (!grid) return;
    e.preventDefault();
    const moving = grid.querySelector('.moving'), over = e.target.closest('.pocket[data-p]');
    if (!moving || !over || over === moving) return;
    const r = over.getBoundingClientRect();
    grid.insertBefore(moving, e.clientX < r.left + r.width / 2 ? over : over.nextSibling);
    return;
  }
  if (S.dragging.type === 'bagitem') {
    const zone = e.target.closest('[data-drop="bagitems"]');
    document.querySelectorAll('.drop-here').forEach(x => x !== zone && x.classList.remove('drop-here'));
    if (!zone) return;
    e.preventDefault(); zone.classList.add('drop-here');
    const moving = document.querySelector('.bag-ed .moving'); if (!moving) return;
    const after = [...zone.children].find(c => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    if (after) { if (after !== moving) zone.insertBefore(moving, after); } else if (zone.lastElementChild !== moving) zone.appendChild(moving);
    return;
  }
  const zone = e.target.closest(S.dragging.type === 'box' ? '[data-drop="boxes"]' : '[data-drop="items"]');
  document.querySelectorAll('.drop-here').forEach(x => x !== zone && x.classList.remove('drop-here'));
  if (!zone) return;
  e.preventDefault();
  zone.classList.add('drop-here');
  const kids = [...zone.children].filter(c => S.dragging.type === 'box' ? c.matches('.box') : c.matches('[data-id]'));
  const after = kids.find(c => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
  const moving = document.querySelector('.moving');
  if (moving) {
    if (after) { if (after !== moving) zone.insertBefore(moving, after); }
    else if (zone.lastElementChild !== moving) {
      const empty = zone.querySelector('.empty'); if (empty) empty.remove();
      zone.appendChild(moving);
    }
  }
});

document.addEventListener('drop', e => { if (S.dragging) e.preventDefault(); });

document.addEventListener('dragend', async () => {
  const drag = S.dragging;
  const moving = document.querySelector('.moving');
  document.querySelectorAll('.drop-here').forEach(x => x.classList.remove('drop-here'));
  if (!drag || !moving) { S.dragging = null; render(); return; }
  moving.classList.remove('moving');
  if (drag.type === 'bagitem' || drag.type === 'pocket') {
    S.dragging = null;
    try { await bagDragDone(); } catch (err) { toast(err.message); } finally { render(); }
    return;
  }
  try {
    if (drag.type === 'box') {
      S.dragging = null;
      await saveLayout();
    } else {
      const list = moving.parentElement;
      // The Admin page's To Do: everything in it gets its place in the order you left it.
      if (list.dataset.kind === 'admintodo') {
        S.dragging = null;
        const ids = [...list.querySelectorAll(':scope > [data-id]')].map(li => li.dataset.id);
        await Promise.all(ids.map((id, i) => { const t = S.adminTodos.find(x => x.id === id), order = (i + 1) * 1000;
          return t && t.order !== order ? Store.set('adminTodos/' + id, { order }) : null; }));
        return;
      }
      const day = Number(list.dataset.day), kind = list.dataset.kind;
      const t = S.todos.find(x => x.id === drag.id);
      S.dragging = null;
      if (!t) return;
      const ids = [...list.querySelectorAll(':scope > [data-id]')].map(li => li.dataset.id);
      const i = ids.indexOf(t.id);
      const others = itemsFor(day, kind).filter(x => x.id !== t.id);
      const byId = Object.fromEntries(others.map(x => [x.id, x]));
      const prev = i > 0 ? byId[ids[i - 1]] : null, next = byId[ids[i + 1]];
      const order = prev && next ? (orderOf(prev) + orderOf(next)) / 2 : prev ? orderOf(prev) + 1000 : next ? orderOf(next) - 1000 : Date.now();
      const upd = { day, kind, order };
      if (day !== (t.day ?? 1)) upd.rolledFrom = null; // moved on purpose, so it's not "unfinished" anymore
      await Store.set(P('todos/' + t.id), upd);
    }
  } catch (err) { toast(err.message); }
  finally { S.dragging = null; render(); }
});

function saveLayout(heights = cfg().heights) {
  const board = cfg().board; // Prep's layout is saved apart from the other days'
  // Every box is listed (null = no set height) because a merge-save never removes old keys.
  const layout = { v: layoutV(board), h: Object.fromEntries(board.boxes.map(b => [b, heights[b] || null])) };
  document.querySelectorAll('[data-drop="boxes"]').forEach(col => {
    layout['c' + col.dataset.col] = [...col.querySelectorAll(':scope > .box')].map(b => b.dataset.boxId);
  });
  return Store.set('meta/settings', { [board.key]: layout });
}

/* ---------- Box heights (drag the bottom edge; double-click it to reset) ---------- */
document.addEventListener('pointerdown', e => {
  const handle = e.target.closest('[data-resize]');
  if (!handle) return;
  e.preventDefault();
  const week = handle.dataset.resize === 'week';
  const boxEl = handle.closest(week ? '.week-col' : '.box');
  const startY = e.clientY, startH = boxEl.offsetHeight;
  S.dragging = { type: 'resize' };
  document.body.classList.add('resizing');
  // On the Week page all five days stay the same height.
  const els = week ? [...document.querySelectorAll('.week-col')] : [boxEl];
  const move = ev => els.forEach(el => { el.style.flex = week ? '' : '0 0 auto'; el.style.height = Math.max(week ? 200 : 90, startH + ev.clientY - startY) + 'px'; });
  const up = async () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.body.classList.remove('resizing');
    S.dragging = null;
    if (boxEl.style.height && boxEl.offsetHeight !== startH) {
      if (week) await Store.set('meta/settings', { weekH: boxEl.offsetHeight });
      else await saveLayout({ ...cfg().heights, [handle.dataset.resize]: boxEl.offsetHeight });
    }
    render();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
});
document.addEventListener('dblclick', async e => {
  const handle = e.target.closest('[data-resize]');
  if (!handle) return;
  if (handle.dataset.resize === 'week') { await Store.set('meta/settings', { weekH: null }); return; }
  const heights = { ...cfg().heights }; delete heights[handle.dataset.resize];
  await saveLayout(heights);
});

// The Day page boxes fill the window height on a laptop-size screen.
// Text boxes that grow to fit what's in them.
function grow(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }

function fitBoard() {
  if (typeof layoutStickies === 'function') layoutStickies(); // (Bulletin: Pinterest-style)
  prepEven();
  const board = document.querySelector('.board');
  if (!board) return;
  const fill = innerWidth >= 1100 ? Math.max(520, innerHeight - board.getBoundingClientRect().top - window.scrollY - 24) + 'px' : '';
  board.style.minHeight = fill;
  // The Course page stays one screen tall: each column stops at the bottom of the window and its boxes scroll inside.
  const fit = !!fill && innerWidth > 1100 && (board.classList.contains('course-board') || board.classList.contains('staff-board')); // (Staff page too)
  board.classList.toggle('fit', fit); board.style.height = fit ? fill : '';
  // Admin page: the left and middle columns stay one screen tall; only the Bulletin grows (an opened To Do list).
  if (board.classList.contains('admin-board')) { board.classList.toggle('admin-fit', !!fill); if (fill) board.style.setProperty('--admin-h', fill); else board.style.removeProperty('--admin-h'); }
  // (Prep: Shopping matches Scenarios' height: prepEven above; Staffing and Packing fill the rest.)
}
addEventListener('resize', fitBoard);

/* ---------- Events ---------- */
document.addEventListener('change', e => { if (e.target.id === 'ql-file') adminInput(e.target); }); // (some phones only send change for a photo)
// Add paper contacts: the files picked, and the contact numbers.
document.addEventListener('change', e => {
  const t = e.target, p = S.pcPaper; if (!p) return;
  if (t.id === 'pcp-file') { p.files = [...(t.files || [])]; render(); }
  else if (t.dataset && t.dataset.pcp) { p[t.dataset.pcp] = Math.max(1, Math.min(30, parseInt(t.value, 10) || 1)); if (p.to < p.from) p.to = p.from; render(); }
});
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset.draft;
  if (t.dataset.mci != null) { S.drafts[k] = t.value; return; } // MCI rosters email: typing waits for Make Gmail draft
  if (t.id === 'remove-name') { // Remove from app: the same, without a re-render (so typing isn't interrupted)
    S.drafts['remove-name'] = t.value;
    const b = document.querySelector('[data-act="removeGo"]'); if (b) b.disabled = t.value.trim() !== S.cohortKey;
    return;
  }
  if (t.id === 'resetName') { // Reset test cohort: the button unlocks once the name is typed exactly
    S.drafts.resetName = t.value;
    const b = document.querySelector('[data-act="resetGo"]'); if (b) b.disabled = t.value.trim() !== S.cohortKey;
    return;
  }
  // Schedule template pop-up: typing changes the draft until Save.
  if (t.dataset.stpl && S.schTplDraft) {
    const d = S.schTplDraft[S.schTplTab], f = t.dataset.stpl;
    if (f === 'notes' || f === 'stationNote') d[f] = t.value; else d[f][Number(t.dataset.i)][t.dataset.f] = t.value;
    S.schTplDirty = true;
    if (t.hasAttribute('data-grow')) grow(t);
    return;
  }
  // Scenario Library: add-on names and requirement numbers wait for Save.
  if (t.dataset.addon != null && S.addonDraft) { S.addonDraft[Number(t.dataset.addon)].text = t.value; return; }
  if (t.dataset.req != null && S.reqDraft) { S.reqDraft[t.dataset.req] = Math.max(0, Number(t.value) || 0); return; }
  if (t.dataset.grade) { // Course grade pop-up: the calculated grade follows what's typed
    S.drafts[k] = t.value;
    const sid = t.dataset.grade, s = studentBySid(sid), g = s ? gradeOf(s) : {}, dv = (f, cur) => S.drafts['ce-' + f + '-' + sid] !== undefined ? numOrNull(S.drafts['ce-' + f + '-' + sid]) : cur;
    const best = [dv('fin', g.final), dv('re', g.retake)].filter(x => x != null), cw = dv('cw', g.coursework);
    const calc = cw != null && best.length ? Math.round((cw * (1 - FINAL_WEIGHT) + Math.max(...best) * FINAL_WEIGHT) * 10) / 10 : null;
    const el = document.getElementById('ceCalc'); if (el) { el.textContent = calc == null ? '–' : gradeNum(calc); el.classList.toggle('low', calc != null && calc < PASS_MARK); }
    return;
  }
  if (emailInput(t)) return; // the email draft pop-up and the template editor
  if (staffInput(t)) return; // the Pay window (staffpay.js)
  if (invInput(t)) return; // Inventory: search, counts (inventory.js)
  if (adminInput(t)) return; // Admin page sticky notes
  if (hpInput(t)) return; // a helper's Personal Notes (helper.js)
  if (t.dataset.qzd && S.qzDlEd) { qzdInput(t); return; } // Quiz & exam deadlines pop-up
  if (t.dataset.lgt) { if (t.dataset.lgt === 'logsType' && S.logs) S.logs.type = t.value; else S.logsSpType = t.value; render(); return; } // (Logs: the Type filter)
  if (!k) return;
  if (k === 'search') { S.search = t.value; render(); return; }
  if (k === 'libSearch') { S.drafts.libSearch = t.value; render(); return; }
  if (S.logs && (k === 'logsQ' || k === 'logsFrom' || k === 'logsTo')) { S.logs[{ logsQ: 'q', logsFrom: 'from', logsTo: 'to' }[k]] = t.value; if (k === 'logsQ') logsFindSoon(); render(); return; }
  if (t.dataset.sch === 'notes') { // indent a "- " line as soon as it's typed, keeping the cursor in place
    const fixed = indentDashes(t.value);
    if (fixed !== t.value) {
      const pos = indentDashes(t.value.slice(0, t.selectionStart)).length;
      t.value = fixed; t.setSelectionRange(pos, pos);
    }
  }
  S.drafts[k] = t.value;
  if (t.hasAttribute('data-grow')) grow(t);
  if (t.dataset.notes) { syncBack(t); hlHide(); saveNoteSoon(noteDay(t.dataset.notes), t.id); }
});

document.addEventListener('focusout', e => {
  const t = e.target;
  if (t.dataset && t.dataset.pctype && !S.rendering && !t.dataset.done) { pcTypeDone(t, true); return; } // (the typed contacts number: clicking away saves it)
  // Changes box: an add line you leave empty closes again.
  if (t.dataset && t.dataset.chadd && !S.rendering && !t.value.trim()) {
    setTimeout(() => { if (S.changesAdd === t.dataset.chadd && !String(S.drafts[t.dataset.draft] || '').trim()) { S.changesAdd = null; render(); } }, 150);
    return;
  }
  if (t.dataset && t.dataset.edit && !S.rendering && S.editItem === t.dataset.edit) { saveEdit(t).catch(err => toast(err.message)); return; }
  if (t.dataset && t.dataset.notes && S.drafts[t.id] !== undefined) {
    const id = t.id, n = noteDay(t.dataset.notes), text = S.drafts[id];
    clearTimeout(noteTimers[id]);
    Store.set(P('days/' + n), { notes: text }).then(() => { if (S.drafts[id] === text) delete S.drafts[id]; });
  }
});

document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.change === 'cohort') { S.menuOpen = false; S.navOpen = false; selectCohort(t.value); return; }
  if (t.dataset.change === 'twRate') { twSaveRate(t.value); return; } // Settings → Preferences → Pay Rate (timeclock.js)
  if (t.dataset.change === 'xaPick') { S.drafts['xa-k-' + t.dataset.sid] = t.value; render(); return; } // Coursework → Extra attempts
  if (t.dataset.change === 'cellSel') { setCells(t.dataset.sid, { [t.dataset.l]: t.value }); return; } // a roster dropdown (Students page)
  if (['candField', 'candScen', 'candEval'].includes(t.dataset.change)) { // an Additional Psychomotor Exam Candidate's info
    const r = candRow(t.dataset.row); if (!r) return;
    const v = String(t.value || '').trim(), d = t.dataset;
    Store.set(candPath(r), d.change === 'candField' ? { [d.k]: v } : d.change === 'candScen' ? { scen: { [d.k]: v } } : { attempts: { [d.st]: { [d.n]: { evaluator: v } } } });
    return;
  }
  if (t.classList && t.classList.contains('cand-file') && t.files && t.files[0]) { candUpload(t); return; }
  if (t.id === 'mci-file' && t.files && t.files[0]) { mciUpload(t); return; }
  if (t.dataset.change === 'bulkSel' && S.bulk) { S.bulk[t.dataset.l] = t.value; render(); return; } // (Final Disposition pop-up)
  if (t.dataset.change === 'candMoveSel' && t.value) { S.candMoveOpen = null; candMove(candRow(t.dataset.row), t.value); return; }
  if (t.dataset.change === 'psyStation') { Store.set('cohorts/' + S.cohortKey, { [stationKey(t.dataset.st)]: { [t.dataset.row]: Number(t.value) } }).then(render); return; }
  if (t.dataset.change === 'psychSel' && t.dataset.n) { // a station's row in the pop-up: that's their station
    const row = Number(t.dataset.row), st = t.dataset.k.startsWith('med') ? 'med' : 'trauma', n = Number(t.dataset.n);
    const r = psychRows().find(x => x.row === row);
    if (r && stationSet(r, st) !== n) await Store.set('cohorts/' + S.cohortKey, { [stationKey(st)]: { [row]: n } });
    setPsych(row, { [t.dataset.k]: t.value }, n); return;
  }
  if (t.dataset.change === 'psychSel') { setPsych(/^p:/.test(t.dataset.row) ? t.dataset.row : Number(t.dataset.row), { [t.dataset.k]: t.value }); return; } // the Psychomotor Exam tab
  if (/^(plan|libEvery|addonNeed|addonMinus)/.test(t.dataset.change || '')) { try { await scenChange(t); } catch (err) { toast(err.message); } return; }
  if (t.dataset.sch && t.dataset.f === 'instructor') { // a station's instructor: a pick, or "Type a name…" (a box in its place)
    const id = 'sch-' + schedDay() + '-in-' + t.dataset.i;
    if (t.value === '__type') { S.schInsType = id; render(); setTimeout(() => { const el = document.getElementById(id); if (el) el.focus(); }, 60); return; } // (after the redraw)
    S.schInsType = null; await schChange(t); render(); return;
  }
  if (t.dataset.sch) { schChange(t); return; }
  if (t.dataset.bagname != null || t.dataset.bagitem != null) { try { await bagRename(t); } catch (err) { toast(err.message); } return; }
  if (t.dataset.add === 'bagitem') { bagAddItem(Number(t.dataset.p)).catch(err => toast(err.message)); return; }
  if (t.dataset.add === 'bagpocket') { bagAddPocket().catch(err => toast(err.message)); return; }
  if (t.dataset.change === 'rnCohort') { S.drafts['rn-cohort'] = t.value; render(); return; }
  if (t.dataset.change === 'squadCount') { act('squadCount', t); return; }
  if (t.dataset.change === 'squadAdd') { act('squadAdd', t); return; }
  // A priority line saves when you click or tab away, not only on Enter.
  if (t.dataset.add === 'priority' && t.closest('.slots')) { act('addItem', t); return; } // (old Priorities slots; Bring Tomorrow uses the + row)
  if (t.dataset.change === 'note') {
    await Store.set(P('students/' + t.dataset.sid), { note: t.value.trim() });
    delete S.drafts[t.dataset.draft]; render();
  }
});

document.addEventListener('keydown', e => {
  // Additional Psychomotor Exam Candidates: Enter adds / saves the note, Esc closes.
  if (e.target.id === 'pe-add' && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); if (e.key === 'Enter') act('psychAdd'); else act('peAddToggle'); return; }
  if (e.target.classList && e.target.classList.contains('pe-note-in') && (e.key === 'Enter' || e.key === 'Escape')) {
    e.preventDefault(); if (e.key === 'Enter') act('peNoteSave', e.target); else { delete S.drafts[e.target.id]; S.peNoteEd = null; render(); } return;
  }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.gradeEnter) { e.preventDefault(); act('gradeSave', e.target); return; } // Final exam pop-up: Enter saves
  if (e.target.dataset && e.target.dataset.edit) {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); return; }
    if (e.key === 'Escape') { delete S.drafts[e.target.id]; S.editItem = null; render(); return; }
  }
  if (e.target.dataset && e.target.dataset.pctype && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.target.dataset.done = '1'; pcTypeDone(e.target, e.key === 'Enter'); return; }
  if (e.key === 'Escape' && S.warnEd && !S.datePick) { act('cancelWarning'); return; } // (editing a conduct note: Esc = Cancel)
  if (e.key === 'Escape' && e.target.dataset && e.target.dataset.chadd) { delete S.drafts[e.target.dataset.draft]; S.changesAdd = null; render(); return; }
  if (e.key === 'Escape') {
    if (S.pm) { if (!S.pm.busy) { S.pm = null; render(); } return; } // (partner messages: over the Partner window / student pop-up)
    if (S.pvEd) { if (!S.pvEd.busy) { S.pvEd = null; render(); } return; } // (Share progress: over the student pop-up)
    if (S.pcPaper) { if (!S.pcPaper.busy) { S.pcPaper = null; render(); } return; } // (Add paper contacts)
    if (S.pwr) { pwrClose(); return; } // (Review contacts: over the student pop-up)
    if (S.gb && S.gb.rep && !S.cellEd) { S.gb.rep = null; render(); return; } // (Grade report: over the Gradebook)
    if (S.resetAsk) { if (!S.resetBusy) { S.resetAsk = false; delete S.drafts.resetName; render(); } return; }
    if (S.removeAsk) { if (!S.removeBusy) { S.removeAsk = false; delete S.drafts['remove-name']; render(); } return; }
    if (S.dropAsk && !S.datePick) { if (!S.dropBusy) dropClose(); return; }
    if (S.guardianAsk) { guardianClose(); return; }
    if (S.watchAsk) { S.watchAsk = null; render(); return; }
    if (S.evalsOpen) { S.evalsOpen = false; render(); return; }
    if (S.bulk) { act('bulkClose'); return; }
    if (S.stationAsk) { S.stationAsk = null; render(); return; }
    if (S.cert && !S.cert.busy) { certClose(); return; }
    if (S.trf) { act('trfClose'); return; }
    if (S.paper && !S.paper.busy) { paperClose(); return; }
    if (S.candMoveOpen != null) { S.candMoveOpen = null; render(); return; }
    if (S.candTodo != null) { S.candTodo = null; render(); return; }
    if (S.stationsEd) { S.stationsEd = null; render(); return; }
    if (S.psychEd) { S.psychEd = null; render(); return; }
    if (S.cellEd && !S.emailStu) { cellEdClose(); return; }
    if (S.renameAsk) { if (!S.renameBusy) { if (S.renameConfirm) { S.renameConfirm = false; render(); } else renameClose(); } return; }
    if (S.statusAsk) { if (!S.statusAsk.busy) { S.statusAsk = null; render(); } return; }
    if (S.navOpen) S.navOpen = false;
    else if (S.phLinks) S.phLinks = false;
    else if (S.adminPanel) S.adminPanel = null; // (the link panel sits on top of whatever opened it)
    else if (S.datePick) S.datePick = null;
    else if (S.dueEd) { S.dueEd = null; delete S.drafts['due-date']; }
    else if (emailEscape()) { /* closed an email pop-up */ }
    else if (S.ceu) { if (!S.ceu.busy) S.ceu = null; } // (the CEU Scans window)
    else if (staffEscape()) { /* closed the Pay window or the staff person window */ }
    else if (adminEscape()) { /* closed an Admin page pop-up */ }
    else if (invEscape()) { /* closed the Inventory item window */ }
    else if (S.gsPop) S.gsPop = null;
    else if (S.packet) { if (S.packet.busy) return; packetClose(); }
    else if (S.roster) { if (S.roster.busy) return; if (S.roster.redo || S.roster.redoInst || S.roster.saveAsk) { S.roster.redo = null; S.roster.redoInst = null; S.roster.saveAsk = false; } else { if (S.roster.url) URL.revokeObjectURL(S.roster.url); S.roster = null; } }
    else if (S.ship) S.ship = null;
    else if (S.newCohort) { if (S.newCohort.busy) return; S.newCohort = null; } else if (S.infoEdit) { if (S.infoEdit.busy) return; S.infoEdit = null; clearCourseDrafts('ie-'); } else if (S.revPop) S.revPop = false; else if (S.qzDlEd) { if (S.qzDlEd.busy) return; S.qzDlEd = null; } else if (S.binderList) S.binderList = false; else if (S.bp) { if (S.bp.busy) return; bpClose(); return; }
    else if (S.skillsSheet) S.skillsSheet = false; else if (S.planClearAsk) S.planClearAsk = false; else if (S.planDelAsk != null) S.planDelAsk = null; else if (S.place) S.place = null; else if (S.same) S.same = null; else if (S.match) S.match = null; else if (S.planOpen) S.planOpen = false;
    else if (S.libOpen) { act('libClose'); return; } else if (S.schTplOpen) { act('schTplClose'); return; } else if (S.bagEd) S.bagEd = false; else if (S.bagOpen !== false) S.bagOpen = false; else if (S.binderOpen) S.binderOpen = null; else if (S.tplOpen) S.tplOpen = false; else if (S.shareOpen) S.shareOpen = false; else if (S.evalQr) S.evalQr = null; else if (S.fbOpen) S.fbOpen = null; else if (S.fbAdmin) S.fbAdmin = null; else if (S.open) S.open = null; else if (S.menuOpen) S.menuOpen = false; else if (S.hlOpen) S.hlOpen = false; else if (S.cohortMenu) S.cohortMenu = false; else if (S.schMenu) S.schMenu = false; else return;
    render(); return;
  }
  if (e.key === 'Enter' && e.target.matches && e.target.matches('.bag-ed input:not([data-add]), .bag-ed textarea')) { e.preventDefault(); e.target.blur(); return; } // renaming a pocket/item
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || !e.target.dataset.add) return;
  e.preventDefault();
  const t = e.target;
  if (t.dataset.add === 'bagitem') { bagAddItem(Number(t.dataset.p)).catch(err => toast(err.message)); return; }
  if (t.dataset.add === 'bagpocket') { bagAddPocket().catch(err => toast(err.message)); return; }
  if (adminEnter(t)) return;
  if (t.dataset.add === 'shop') act('addShop');
  else if (t.dataset.add === 'pack') act('addPack');
  else if (t.dataset.add === 'upd') act('addUpd');
  else if (t.dataset.add === 'newcohort') act('newCohortCreate');
  else act('addItem', t);
});

let downOn = null; // (where the last mouse press started: see the backdrop check below)
document.addEventListener('pointerdown', e => { downOn = e.target; }, true);
document.addEventListener('click', e => {
  if (S.menuOpen && !e.target.closest('.menu-wrap')) { S.menuOpen = false; render(); }
  if (S.hlOpen && !e.target.closest('.hl-wrap')) { S.hlOpen = false; render(); }
  if (S.schMenu && !e.target.closest('.sched-more')) { S.schMenu = false; render(); }
  if (S.cohortMenu && !e.target.closest('.cohort-nav')) { S.cohortMenu = false; render(); }
  if (S.statusMenu && !e.target.closest('.status-wrap')) { S.statusMenu = false; render(); }
  if (S.datePick && !e.target.closest('.dp')) { S.datePick = null; render(); }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.closest('.sched-more .menu')) { S.schMenu = false; render(); } // picking something closes the ⋯ menu
  // Only the backdrop itself closes a pop-up, and the +/− box doesn't open the student. A drag that started inside the
  // pop-up (selecting text) and was let go on the backdrop doesn't count as a click on it.
  if (el.classList.contains('overlay') && (e.target !== el || downOn !== el)) return;
  if (el.tagName === 'TR') { const stop = e.target.closest('[data-stop]'); if (stop && el.contains(stop)) return; } // (a pop-up around the table doesn't count)
  if (el.classList.contains('st-click') && e.target.closest('a')) return; // (a Staff list row opens their edit window, but its phone link just calls)
  act(el.dataset.act, el, e);
});

async function act(a, el = {}, e) {
  const d = el.dataset || {};
  if (S.navOpen && el.closest && el.closest('.nav-panel') && a !== 'navClose') S.navOpen = false; // (picking anything in the ☰ menu closes it)
  if (S.phLinks && el.closest && el.closest('.ph-links')) S.phLinks = false; // (and in the Links pop-up)
  if (S.hlOpen && a !== 'hlToggle') S.hlOpen = false; // (and in the Mac Links menu: admin.js adminHeaderLinks)
  const n = schedDay(); // (only the Schedule actions below use n)
  try {
    if (/^gb[A-Z]/.test(a) && await gbAct(a, d)) return; // (the Gradebook: gbAct)
    if (/^pwr[A-Z]/.test(a) && await pwrAct(a, d)) return; // (Review contacts: pwrAct)
    if (/^disc[A-Z]/.test(a) && await discAct(a, d)) return; // (the discussion board: discAct)
    if (/^logs[A-Z]/.test(a) && logsAct(a, d)) return; // (Logs: logsAct)
    switch (a) {
      case 'signin': await Store.signIn(); break;
      case 'signout': S.menuOpen = false; await Store.signOut(); break;
      case 'menu': S.menuOpen = !S.menuOpen; S.showOld = false; render(); break;
      case 'navOpen': S.navOpen = true; render(); break;
      case 'phLinksOpen': S.phLinks = true; render(); break;
      case 'hlToggle': S.hlOpen = !S.hlOpen; S.menuOpen = false; render(); break;
      case 'phLinksClose': S.phLinks = false; render(); break;
      case 'infoFold': pref('infoFold', pref('infoFold') === 'open' ? 'folded' : 'open'); render(); break;
      case 'setSec': S.setSec = d.k || null; render(); window.scrollTo(0, 0); break;
      case 'phFold': pref(d.k, phFolded(d.k, d.def !== 'open') ? 'open' : 'folded'); render(); break;
      case 'weekFold': S.weekOpen = { ...(S.weekOpen || {}), [d.n]: !(S.weekOpen || {})[d.n] }; render(); break;
      case 'phoneCol': pref('phoneCol-' + d.view, d.k); render(); break;
      case 'navClose': S.navOpen = false; render(); break;
      case 'toggleOld': S.showOld = !S.showOld; render(); break;
      case 'schMenu': S.schMenu = !S.schMenu; render(); break;
      case 'refresh': S.menuOpen = false; await loadSheet(); break;
      case 'portalRefresh': { // (Dec 29) The Student Portal forgets its remembered class dates / statuses now (not in up to 15 minutes)
        if (S.portalRefreshing) break;
        S.portalRefreshing = true; render();
        try { await Sheets.refreshPortal(); toast('Done. Students will see the change on their next refresh.'); }
        catch (e) { toast(e.message || 'Couldn’t refresh the Student Portal. Try again in a moment.'); }
        S.portalRefreshing = false; S.menuOpen = false; render(); break;
      }
      case 'view': {
        // The lit Students / Staff button again: back to the page you came from (Course or Academy Week; Admin).
        let v = d.v;
        if (v === S.view && (v === 'students' || v === 'staff' || v === 'testbank' || v === 'inventory')) v = S.prevView && S.prevView !== v ? S.prevView : v === 'students' ? 'course' : 'admin';
        if (v === 'students' && v !== S.view) S.stuMode = ['day', 'week', 'schedule'].includes(S.view) ? 'aw' : 'roster';
        if (v !== S.view) S.prevView = S.view;
        S.view = v; pref('view', v); S.open = null; S.menuOpen = false;
        if (['day', 'week', 'schedule'].includes(v)) pref('awView', v);
        render(); window.scrollTo(0, 0); break;
      }
      case 'cohortOpenHere': S.view = 'students'; S.stuMode = 'roster'; pref('view', 'students'); render(); window.scrollTo(0, 0); break;
      case 'cohortStep': selectCohort(d.k); window.scrollTo(0, 0); break; // (on a cohort page: opens on Students → Roster)
      case 'stuMode': S.stuMode = d.v; render(); break;
      case 'enrollToggle': setEnrollOpen(!enrollOpen()); render(); break;
      case 'gsOpen': S.gsPop = d.sid; render(); break;
      case 'gsClose': S.gsPop = null; render(); break;
      case 'gsLogs': S.gsPop = null; S.open = d.sid; S.openPart = null; S.spTab = 'logs'; S.lgSecOnce = { sid: d.sid, k: 'in' }; render(); break; // (Sign-ins this once; the remembered section stays as it was)
      case 'droppedToggle': if (e) e.preventDefault(); S.droppedOpen = !S.droppedOpen; render(); break;
      case 'cellEd': S.cellEd = { sid: d.sid, k: d.k }; render();
        if (d.k === 'final') { // the cursor in Final exam, or in Retake once there's a final
          const s = studentBySid(d.sid), g = s ? gradeOf(s) : {};
          setTimeout(() => { const el = document.getElementById('ce-' + (g.final == null ? 'fin' : 're') + '-' + d.sid); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0);
        }
        break;
      case 'cellEdClose': cellEdClose(); break;
      case 'bulkOpen': { const lcp = d.k === 'lcp';
        S.bulk = { kind: d.k, [RC.vaoems]: '', [RC.nremtDispo]: '', busy: false, on: Object.fromEntries(attending().filter(s => lcp ? !cellsOf(s)[RC.lcp] : !(cellsOf(s)[RC.vaoems] || cellsOf(s)[RC.nremtDispo])).map(s => [s.sid, true])) }; render(); break; }
      case 'bulkClose': if (S.bulk && !S.bulk.busy) { S.bulk = null; render(); } break;
      case 'bulkTick': if (S.bulk) { S.bulk.on[d.sid] = !S.bulk.on[d.sid]; render(); } break;
      case 'bulkAll': if (S.bulk) { const all = attending(), every = all.every(s => S.bulk.on[s.sid]); S.bulk.on = every ? {} : Object.fromEntries(all.map(s => [s.sid, true])); render(); } break;
      case 'bulkApply': {
        const b = S.bulk; if (!b || b.busy) break;
        const cells = b.kind === 'lcp' ? { [RC.lcp]: true } : Object.fromEntries([[RC.vaoems, b[RC.vaoems]], [RC.nremtDispo, b[RC.nremtDispo]]].filter(([, v]) => v));
        const who = attending().filter(s => b.on[s.sid]); b.busy = true; render();
        for (const s of who) await setCells(s.sid, cells);
        S.bulk = null; toast(b.kind === 'lcp' ? `Last Class Paperwork marked for ${who.length}.` : `Final disposition set for ${who.length}.`); render(); break;
      }
      case 'psychOpen': S.psychEd = d.sid ? { sid: d.sid } : { row: /^p:/.test(d.row) ? d.row : Number(d.row), part: d.part || '' }; render(); break; // (part 'results': a candidate's Medical / Trauma cell)
      case 'psychClose': S.psychEd = null; Object.keys(S.drafts).filter(k => /^psy-notes-/.test(k)).forEach(k => delete S.drafts[k]); render(); break;
      case 'peToggle': S.peOpen = !(S.peOpen ?? (todayIso() === psychDayIso())); render(); break;
      case 'peAddToggle': S.peAddOpen = !S.peAddOpen; if (!S.peAddOpen) delete S.drafts['pe-add']; render(); if (S.peAddOpen) setTimeout(() => { const i = document.getElementById('pe-add'); if (i) i.focus(); }); break;
      case 'peNoteEd': S.peNoteEd = Number(d.row); render(); setTimeout(() => { const i = document.getElementById('psy-notes-' + d.row); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); break;
      case 'peNoteSave': { const k = 'psy-notes-' + d.row; S.peNoteEd = null; if (S.drafts[k] !== undefined) await setPsych(Number(d.row), { notes: String(S.drafts[k]).trim() }); delete S.drafts[k]; render(); break; }
      case 'candMove': S.candMoveOpen = null; await candMove(candRow(d.row), d.to); break;
      case 'candArchive': { const r = candRow(d.row); if (r) { await Store.set(candPath(r), { archived: true }); S.psychEd = null; toast(shortName(r.name) + ' is off the Bulletin (their folder stays in Drive).'); render(); } break; }
      case 'candFileX': { const r = candRow(d.row); if (!r) break; const files = ((candOf(r).scen || {}).files || []).filter((_, i) => i !== Number(d.i));
        await Store.set(candPath(r), { scen: { files } }); toast('Taken off the list (the file stays in their Drive folder).'); break; }
      case 'candTrX': { const r = candRow(d.row); if (!r) break; const list = (candOf(r).trForms || []).filter((_, i) => i !== Number(d.i));
        await Store.set(candPath(r), { trForms: list }); toast('Taken off the list (the file stays in their Drive folder).'); break; }
      case 'candDraft': { // NREMT: a Gmail draft (in your Gmail) to exams@nremt.org with the completed TR forms (+ the results summary, if exported) attached
        const r = candRow(d.row); if (!r) break; const c = candOf(r), idOf = u => (String(u || '').match(/\/d\/([\w-]+)/) || [])[1] || '';
        const ids = [idOf(c.export && c.export.pdfUrl), ...(c.trForms || []).map(f => f.id)].filter(Boolean);
        S.candBusy = 'draft' + r.row; render();
        try {
          const out = await Sheets.psychDraft(r.priv ? '' : S.cohortKey, r.name, { to: 'exams@nremt.org', subject: d.subject, body: d.body, fileIds: ids });
          await Store.set(candPath(r), { draft: { at: todayIso(), url: out.url } });
          toast('Draft made in your Gmail (Drafts), with ' + ids.length + ' attachment' + (ids.length === 1 ? '' : 's') + '.');
        } catch (e) { toast(e.message); }
        S.candBusy = null; render(); break;
      }
      case 'candExport': {
        const r = candRow(d.row); if (!r) break;
        if (!candSender(candOf(r))) { toast('Pick the EC first (What to do → EC on the forms).'); break; }
        const c = candOf(r), sc = c.scen || {}, att = [];
        ['med', 'trauma'].forEach(st => { const n = Math.max(1, retestsOf(r, st) + 1); for (let i = 1; i <= Math.min(3, n); i++) {
          const a = ((c.attempts || {})[st] || {})[i] || {}, res = a.result || (i === 1 ? r[st] : i === retestsOf(r, st) + 1 ? r[st + 'Re'] : '');
          if (/^(pass|fail)$/i.test(res || '')) att.push({ station: PSY_LABEL[st], attempt: i, result: res, evaluator: a.evaluator || '', date: a.date ? monthDay(a.date) + ', ' + a.date.slice(0, 4) : '' }); } });
        S.candBusy = 'export' + r.row; render();
        try {
          const out = await Sheets.psychExport(r.priv ? '' : S.cohortKey, r.name, { name: r.name, email: c.email || '', phone: c.phone || '', vaoems: c.vaoems || '', nremtId: c.nremtId || '', reason: c.reason || '',
            testDate: c.testDate ? monthDay(c.testDate) + ', ' + c.testDate.slice(0, 4) : '', testTime: c.testTime || '', route: candRoute(c), ec: candSender(c), cohort: r.priv ? '' : S.cohortKey, scenarios: null, attempts: att });
          await Store.set(candPath(r), { export: { at: todayIso(), pdfUrl: out.pdfUrl, folderUrl: out.folderUrl }, folderUrl: out.folderUrl });
          toast('Results PDF saved in their Drive folder.');
        } catch (e) { toast(e.message); }
        S.candBusy = null; render(); break;
      }
      case 'psyRetestDown': { const r = candRow(d.row); if (r) await Store.set(r.priv ? candPath(r) : 'cohorts/' + S.cohortKey, r.priv ? { retests: { [d.st]: Math.max(1, retestsOf(r, d.st) - 1) } } : { psychRetests: { [r.row]: { [d.st]: Math.max(1, retestsOf(r, d.st) - 1) } } }); render(); break; }
      case 'psychNoteSave': { const k = 'psy-notes-' + d.row; if (S.drafts[k] !== undefined) await setPsych(/^p:/.test(d.row) ? d.row : Number(d.row), { notes: String(S.drafts[k]).trim() }); delete S.drafts[k]; render(); toast('Note saved to the Psychomotor Exam tab.'); break; }
      case 'stationsOpen': S.stationsEd = { med: stationCount('med'), trauma: stationCount('trauma') }; render(); break;
      case 'stationsClose': S.stationsEd = null; render(); break;
      case 'candMoveOpen': S.candMoveOpen = isNaN(d.row) ? d.row : Number(d.row); render(); break;
      case 'candMoveClose': S.candMoveOpen = null; render(); break;
      case 'candTodoOpen': S.candTodo = isNaN(d.row) ? d.row : Number(d.row); render(); break;
      case 'candTodoClose': S.candTodo = null; render(); break;
      case 'stationsStep': { const e = S.stationsEd; if (e) { e[d.st] = Math.min(PSY_MAX, Math.max(1, e[d.st] + Number(d.by))); render(); } break; }
      case 'stationsSave': {
        const e = S.stationsEd; if (!e) break;
        // Not below a station someone is still testing at.
        for (const st of ['med', 'trauma']) {
          const busy = psychRows().filter(r => isTesting(r, st) && (e[st] === 1 ? psychRows().filter(x => isTesting(x, st)).length > 1 : stationOf(r, st) > e[st]));
          if (busy.length && e[st] < stationCount(st)) { toast(`${busy.map(r => shortName(r.name)).join(', ')} ${busy.length === 1 ? 'is' : 'are'} still testing at a ${PSY_LABEL[st].toLowerCase()} station you’re closing. Set them to Pass or Fail first.`); return; }
        }
        S.stationsEd = null;
        await Store.set('cohorts/' + S.cohortKey, { psychCounts: { med: e.med, trauma: e.trauma } });
        toast(`Stations: ${e.med} Medical · ${e.trauma} Trauma.`); render(); break;
      }
      case 'stationPick': { const a = S.stationAsk; S.stationAsk = null; if (a) await setPsych(a.row, a.cells, Number(d.n)); break; }
      case 'stationCancel': S.stationAsk = null; render(); break;
      case 'psychAdd': case 'psychAddMe': {
        const name = a === 'psychAddMe' ? (studentBySid(d.sid) || {}).name : toLastFirst(String(S.drafts['pe-add'] || '').trim());
        if (!name) { toast('Type their name first.'); break; }
        try {
          const out = await Sheets.addPsychTester(S.cohortKey, name);
          S.sheet.psych.rows.push({ row: out.row, name: out.name, med: '', medRe: '', trauma: '', traumaRe: '', notes: '' });
          delete S.drafts['pe-add']; S.peAddOpen = false; toast(name + ' added to the Psychomotor Exam tab.'); render();
        } catch (e) { toast(e.message); }
        break;
      }
      case 'copyText': try { await navigator.clipboard.writeText(d.text); toast((d.what || 'Text') + ' copied.'); } catch { toast('Couldn’t copy it. Select it and copy instead.'); } break;
      case 'watchAsk': S.watchAsk = d.sid; render(); { const el = document.getElementById('wy-' + d.sid); if (el) el.focus(); } break;
      case 'watchClose': delete S.drafts['wy-' + S.watchAsk]; S.watchAsk = null; render(); break;
      case 'watchSave': { const st = studentBySid(d.sid), why = String(S.drafts['wy-' + d.sid] ?? ((st && watchOf(st)) || {}).why ?? '').trim();
        await Store.set(P('students/' + d.sid), { watch: { on: true, why } }); delete S.drafts['wy-' + d.sid]; S.watchAsk = null; render(); toast('Monitoring ' + (st ? firstName(st.name) : 'them') + '.'); break; }
      case 'watchStop': await Store.set(P('students/' + d.sid), { watch: { on: false, why: '' } }); delete S.drafts['wy-' + d.sid]; S.watchAsk = null; render(); toast('Stopped monitoring.'); break;
      case 'phoneEdit': S.phoneEd = d.sid; render(); { const el = document.getElementById('ph-' + d.sid); if (el) el.focus(); } break;
      case 'phoneCancel': S.phoneEd = null; delete S.drafts['ph-' + d.sid]; render(); break;
      case 'phoneSave': { // into the note on their name in the cohort sheet (where the Tally form puts it)
        const raw = S.sheet && S.sheet.students.find(x => slug(x.name) === d.sid), phone = String(S.drafts['ph-' + d.sid] ?? '').trim();
        if (!raw) break;
        try { await Sheets.setPhone(S.cohortKey, raw, phone); raw.phone = phone; S.phoneEd = null; delete S.drafts['ph-' + d.sid]; render(); toast(phone ? 'Phone saved.' : 'Phone removed.'); }
        catch (e) { toast(e.message); }
        break;
      }
      case 'spTab': S.spTab = d.id; render(); { const b = document.querySelector('.drawer-body'); if (b) b.scrollTop = 0; } break;
      case 'spNoteSave': { const key = 'sp-AC-' + d.sid; await setCells(d.sid, { [RC.notes]: String(S.drafts[key] ?? '').trim() }); delete S.drafts[key]; render(); toast('Note saved.'); break; }
      case 'cellTick': { const s = studentBySid(d.sid); if (!s) break;
        const on = !!cellsOf(s)[d.l];
        // (Dec 28) Unticking asks first: it shows as not done in their Student Portal too. Ticking stays one tap.
        if (on && !confirm(`Uncheck ${cellTickLabel(d.l)} for ${shortName(s.name)}? It will show as not done in their Student Portal.`)) break;
        await setCells(d.sid, { [d.l]: !on }); break; }
      case 'pcPaperOpen': { const st = studentBySid(d.sid), n = Math.min(10, (st && st.contacts || 0) + 1); S.pcPaper = { sid: d.sid, files: [], from: n, to: Math.max(n, 10) }; render(); break; }
      case 'pcPaperClose': if (S.pcPaper && !S.pcPaper.busy) { S.pcPaper = null; render(); } break;
      case 'pcPaperSave': await pcPaperSave(); break;
      case 'pcCombine': await pcCombine(d.sid); break;
      case 'cprPick': { // CPR pop-up tiles (cprTiles): the same value the portal writes; the picked one again clears it
        const st = studentBySid(d.sid), i = cohortInfo(); if (!st) break;
        const v = cprPicked(st) === d.v ? '' : d.v === 'aw' ? 'Academy' : isIsoDate(i.cpr) ? cprShort(i.cpr) : '';
        await setCells(d.sid, { [RC.cprSign]: v }); toast(v ? 'Signed up for ' + (d.v === 'aw' ? 'Academy Week' : 'the mid-course CPR day') + '.' : 'CPR sign-up cleared.'); break;
      }
      case 'cellText': { // CPR sign-up (J)
        const key = 'ce-' + d.l + '-' + d.sid, s = studentBySid(d.sid);
        if (s && S.drafts[key] !== undefined) await setCells(d.sid, { [d.l]: String(S.drafts[key]).trim() });
        delete S.drafts[key]; render(); toast('Saved.'); break;
      }
      case 'gradeSave': {
        const s = studentBySid(d.sid); if (!s) break;
        const g = gradeOf(s), dv = (f, cur) => S.drafts['ce-' + f + '-' + d.sid] !== undefined ? S.drafts['ce-' + f + '-' + d.sid] : cur;
        const bad = ['cw', 'fin', 're', 'ov'].find(f => { const v = S.drafts['ce-' + f + '-' + d.sid]; return v !== undefined && String(v).trim() && numOrNull(v) == null; });
        if (bad) { toast('Grades need to be numbers.'); break; }
        try {
          const retake = numOrNull(dv('re', g.retake)), fin = numOrNull(dv('fin', g.final));
          const wasFinal = S.cellEd && S.cellEd.k === 'final';
          await saveGrade(d.sid, { coursework: dv('cw', g.coursework), final: dv('fin', g.final), retake: dv('re', g.retake), override: dv('ov', g.override) }); cellEdClose(); toast(wasFinal ? 'Final exam saved.' : 'Course grade saved.');
          // A failed retake (newly entered): straight into Drop / Withdraw, Dropped picked with the note, for you to confirm.
          if (retake != null && retake < PASS_MARK && retake !== g.retake && (fin == null || fin < PASS_MARK)) {
            S.dropAsk = d.sid; ['drop-date', 'drop-rec'].forEach(k => delete S.drafts[k]);
            S.drafts['drop-kind'] = 'Dropped';
            S.drafts['drop-note'] = 'Failed the final exam retake (retake ' + gradeNum(retake) + (fin != null ? ', final ' + gradeNum(fin) : '') + ').';
            render();
          }
        }
        catch (e) { toast(e.message); }
        break;
      }
      case 'side': { // Students / Course / Academy Week (Academy Week opens on the page you used last; Students opens on
        // Roster from Course, on its Academy Week tab from an Academy Week page)
        if (d.s === 'students' && S.view !== 'students') S.stuMode = ['day', 'week', 'schedule'].includes(S.view) ? 'aw' : 'roster';
        const v = d.s === 'students' ? 'students' : d.s === 'course' ? 'course' : (['day', 'week', 'schedule'].includes(S.view) ? S.view : ['day', 'week', 'schedule'].includes(pref('awView')) ? pref('awView') : 'day');
        S.view = v; pref('view', v); S.open = null; S.menuOpen = false; S.cohortMenu = false; render(); window.scrollTo(0, 0); break;
      }
      // ‹ cohort › by Admin: on the Admin / Staff / Settings pages the name opens that cohort (Students → Roster);
      // on its own pages it opens the list of cohorts.
      case 'cohortMenu':
        if (!COHORT_VIEWS.includes(S.view)) { S.stuMode = 'roster'; S.view = 'students'; pref('view', 'students'); render(); window.scrollTo(0, 0); break; }
        S.cohortMenu = !S.cohortMenu; render(); break;
      case 'cohortGo': S.cohortMenu = false; if (d.k !== S.cohortKey) selectCohort(d.k); else render(); break;
      case 'cohortOld': S.showOld = !S.showOld; render(); break;
      case 'day':
        S.day = Number(d.n); pref('day-' + S.cohortKey, d.n);
        if (d.open) { S.view = 'day'; pref('view', 'day'); pref('awView', 'day'); window.scrollTo(0, 0); }
        render(); break;
      case 'statusMenu': S.statusMenu = !S.statusMenu; render(); break;
      case 'removeAsk': S.removeAsk = true; S.drafts['remove-name'] = ''; render(); break;
      case 'mciOpen': S.mciAsk = true; ['to', 'subject', 'body'].forEach(f => delete S.drafts['mci-' + f]); render(); break;
      case 'mciClose': if (S.mciBusy) return; S.mciAsk = false; render(); break;
      case 'mciDraft': await mciDraft(); break;
      case 'removeClose': if (S.removeBusy) return; S.removeAsk = false; delete S.drafts['remove-name']; render(); break;
      case 'removeGo': {
        const key = S.cohortKey, typed = String(S.drafts['remove-name'] || '').trim();
        if (typed !== key || S.removeBusy || !(S.cohortDoc || {}).exportedAt || !cohortFormer()) return;
        S.removeBusy = true; render();
        unwatchCohort.forEach(u => u()); unwatchCohort = []; // (so nothing writes to it while it's being cleared)
        try {
          const res = await Sheets.removeCohortData(key, typed);
          try { Object.keys(localStorage).filter(k => k.startsWith('aw-') && k.endsWith('-' + key)).forEach(k => localStorage.removeItem(k)); } catch {}
          toast(`${key} removed from the app (${res.removed || 0} item${res.removed === 1 ? '' : 's'}). Final backup: ${res.backup ? res.backup.name : 'saved'}. Reloading…`);
          setTimeout(() => location.reload(), 1600);
        } catch (err) {
          S.removeBusy = false; S.removeAsk = false; delete S.drafts['remove-name'];
          toast(err.message + (/unknown request/i.test(err.message) ? ' (the Admin Apps Script needs its new version deployed)' : ''));
          selectCohort(key, { keepView: true });
        }
        break;
      }
      case 'resetAsk': if (!isTestCohort(S.cohortKey)) return; S.statusMenu = false; S.resetAsk = true; S.drafts.resetName = ''; render(); break;
      case 'resetCancel': if (S.resetBusy) return; S.resetAsk = false; delete S.drafts.resetName; render(); break;
      case 'dropAsk': S.dropAsk = d.sid; ['drop-kind', 'drop-date', 'drop-note', 'drop-rec'].forEach(k => delete S.drafts[k]); render(); break;
      case 'dropRec': S.drafts['drop-rec'] = S.drafts['drop-rec'] === false; render(); break;
      case 'recordSave': saveRecord(d.sid, d.name); break;
      case 'dropKind': S.drafts['drop-kind'] = d.k; render(); break;
      case 'payEmail': {
        if (!tplById('pay-overdue')) { toast('The Payment overdue email template is turned off or missing.'); return; }
        S.emailDraft = { tplId: 'pay-overdue', sids: [d.sid], date: '', custom: false, idx: 0, edits: {} };
        emLateDrafts(); render(); emSignLinks(); break;
      }
      // Pause / Unpause their Student Hub access (AD in the sheet). From an overdue payment to-do (d.id), paying unpauses them too.
      case 'portalStatus': {
        const s = studentBySid(d.sid), key = S.cohortKey;
        if (!s || S.portalBusy) return;
        const pause = !/^(paused|limited)$/i.test(s.status);
        if (!confirm(pause ? `Limit ${s.name}'s Student Portal access?\n\nThey'll only see the Assignments page until you give them full access again${d.id ? ' or their payment is ticked in the sheet' : ''}.`
          : `Give ${s.name} full Student Portal access again?`)) return;
        S.portalBusy = s.sid; render();
        try {
          const res = await Sheets.setPortalStatus(key, s, pause ? 'Limited' : 'Active', d.id || '');
          const row = S.sheet && S.sheet.students.find(x => x.name === s.name);
          if (row && key === S.cohortKey) { row.status = res.status; sheetCopy(key, S.sheet); }
          toast(pause ? `${s.name} is limited: Assignments page only.` : `${s.name} has full access again.`);
        } catch (err) {
          toast(err.message + (/unknown request/i.test(err.message) ? ' (the Admin Apps Script needs its new version deployed)' : ''));
        }
        S.portalBusy = null; render(); break;
      }
      case 'renameAsk': S.renameAsk = d.sid; S.renameConfirm = false; delete S.drafts['rn-name']; delete S.drafts['rn-email']; delete S.drafts['rn-cohort']; render(); break;
      case 'renameCancel': if (!S.renameBusy) renameClose(); break;
      case 'renameBack': if (!S.renameBusy) { S.renameConfirm = false; render(); } break;
      case 'rnMinor': { const s = studentBySid(S.renameAsk); S.drafts['rn-minor'] = !(S.drafts['rn-minor'] ?? !!(s && (S.studentsDoc[s.sid] || {}).minor)); render(); break; }
      case 'guardianOpen': S.guardianAsk = d.sid; S.guardianEdit = false; render(); break;
      case 'guardianClose': guardianClose(); break;
      case 'guardianEdit': S.guardianEdit = true; render(); break;
      case 'guardianSave': {
        const sid = S.guardianAsk, g = guardianFrom('gd', (S.studentsDoc[sid] || {}).guardian || {});
        if (g.email && !validEmail(g.email)) { toast('That email doesn’t look right.'); return; }
        await Store.set(P('students/' + sid), { minor: true, guardian: g });
        guardianClose(); toast('Saved.'); break;
      }
      case 'renameGo': case 'renameMove': {
        const s = studentBySid(S.renameAsk), key = S.cohortKey;
        if (!s || S.renameBusy) return;
        const name = String(S.drafts['rn-name'] ?? s.name).replace(/\s+/g, ' ').trim(), email = String(S.drafts['rn-email'] ?? s.email ?? '').trim().toLowerCase();
        const toKey = S.drafts['rn-cohort'] || key, moving = toKey !== key, changed = name !== s.name || email !== String(s.email || '').trim().toLowerCase();
        if (!name) { toast('Type their name.'); return; }
        // Under 18 + parent/guardian: saved here first (a name change or move then carries it along).
        const doc = S.studentsDoc[s.sid] || {}, minor = S.drafts['rn-minor'] ?? !!doc.minor, g = guardianFrom('rn-g', doc.guardian || {});
        const minorChanged = minor !== !!doc.minor || (minor && JSON.stringify(g) !== JSON.stringify(guardianFrom('', doc.guardian || {})));
        if (minor && g.email && !validEmail(g.email)) { toast('The parent/guardian email doesn’t look right.'); return; }
        if (!moving && !changed) { if (minorChanged) { await Store.set(P('students/' + s.sid), minor ? { minor: true, guardian: g } : { minor: false }); toast('Saved.'); } renameClose(); return; }
        if (moving && a === 'renameGo') { if (minorChanged) await Store.set(P('students/' + s.sid), minor ? { minor: true, guardian: g } : { minor: false }); S.renameConfirm = true; render(); return; }
        if (minorChanged && a !== 'renameMove') await Store.set(P('students/' + s.sid), minor ? { minor: true, guardian: g } : { minor: false });
        S.renameBusy = true; render();
        const notes = [];
        try {
          let now = s.name;
          if (changed) { const res = await Sheets.changeStudent(key, s, { name, email }); now = res.name || name; notes.push(...(res.warnings || [])); }
          if (moving) { const res = await Sheets.moveStudent(key, now, toKey); notes.push(...(res.warnings || [])); }
          S.renameBusy = false; renameClose(); S.open = null; S.openPart = null;
          toast((moving ? `Moved ${now} to ${toKey}.` : `Updated to ${now}.`) + (notes.length ? ' ' + notes.join(' ') : ''));
          if (key === S.cohortKey) loadSheet();
        } catch (err) {
          S.renameBusy = false; S.renameConfirm = false; render();
          toast(err.message + (/unknown request/i.test(err.message) ? ' (the Admin Apps Script needs its new version deployed)' : ''));
          if (changed && key === S.cohortKey) loadSheet(); // (the name change may have gone through before the move failed)
        }
        break;
      }
      case 'dropCancel': if (!S.dropBusy) dropClose(); break;
      case 'dropGo': {
        const s = studentBySid(S.dropAsk), kind = S.drafts['drop-kind'], key = S.cohortKey;
        if (!s || !kind || S.dropBusy) return;
        S.dropBusy = true; render();
        try {
          let rec = null;
          if (S.drafts['drop-rec'] !== false) { // (their record first, while the roster still has their row)
            S.dropBusy = 'record'; render();
            try { await svFetch(s.sid); await logsReady(s); rec = await Sheets.saveStudentRecord(key, s.name, studentRecordHtml(s, { drop: { kind, date: S.drafts['drop-date'] || todayIso() } })); }
            catch (e) { throw new Error('Their record couldn’t be saved, so nothing was changed: ' + e.message + ' (Untick “Save their record now” to drop without it.)'); }
            S.dropBusy = true; render();
          }
          const res = await Sheets.dropStudent(key, s, { kind, date: S.drafts['drop-date'] || todayIso(), note: (S.drafts['drop-note'] || '').trim() });
          if (rec) res.warnings = [...(res.warnings || []), 'Their record is in the Admin folder (' + rec.name + ').'];
          S.dropBusy = false; dropClose(); S.open = null; S.openPart = null;
          toast(`${s.name}: ${kind.toLowerCase()}.` + (res.warnings && res.warnings.length ? ' ' + res.warnings.join(' ') : ' Their JBL and VAOEMS to-dos are on the Course To-Do.'));
          if (key === S.cohortKey) loadSheet();
        } catch (err) {
          S.dropBusy = false; render();
          toast(err.message + (/unknown request/i.test(err.message) ? ' (the Admin Apps Script needs its new version deployed)' : ''));
        }
        break;
      }
      case 'resetGo': {
        const key = S.cohortKey, typed = String(S.drafts.resetName || '').trim();
        if (!isTestCohort(key) || typed !== key || S.resetBusy) return;
        S.resetBusy = true; render();
        unwatchCohort.forEach(u => u()); unwatchCohort = []; // (so nothing re-seeds while it's being cleared)
        try {
          const res = await Sheets.resetTestCohort(key, typed);
          // This device's own memory of the cohort (which day, setup done, the sheet's last copy) goes too.
          try { Object.keys(localStorage).filter(k => k.startsWith('aw-') && k.endsWith('-' + key)).forEach(k => localStorage.removeItem(k)); } catch {}
          toast(`${key} reset (${res.trashed || 0} file${res.trashed === 1 ? '' : 's'} to the Drive trash). Reloading…`);
          setTimeout(() => location.reload(), 1200);
        } catch (err) {
          S.resetBusy = false; S.resetAsk = false; delete S.drafts.resetName;
          toast(err.message + (/unknown request/i.test(err.message) ? ' (the Admin Apps Script needs its new version deployed)' : ''));
          selectCohort(key, { keepView: true });
        }
        break;
      }
      case 'setStatus': S.statusMenu = false; S.statusAsk = { key: d.k, status: d.s }; render(); break; // (the pop-up says what it means first)
      case 'statusAskClose': if (!(S.statusAsk && S.statusAsk.busy)) { S.statusAsk = null; render(); } break;
      case 'setStatusGo': {
        const { key, status } = S.statusAsk || {}; if (!key) break;
        S.statusAsk.busy = true; render();
        let res; try { res = await Sheets.setStatus(key, status); } catch (err) { S.statusAsk.busy = false; toast('Couldn’t change it: ' + err.message); render(); break; }
        S.statusAsk = null;
        S.kdAt = 0; // Key Dates picks up the change
        S.cohorts = S.cohorts.map(c => c.key === key ? { ...c, status } : c);
        if (key === S.cohortKey && S.sheet) { S.sheet = { ...S.sheet, status }; sheetCopy(key, S.sheet); }
        toast(`${key} is now ${status}.${res && res.folderNote ? ' ' + res.folderNote : ''}`); render(); break;
      }
      case 'prevTodo': {
        const x = S.prevTodos.find(i => i.id === d.id);
        if (x && prevFor) await Store.set('cohorts/' + prevFor + '/todos/' + d.id, { done: !x.done });
        break;
      }
      case 'prevDel': if (prevFor) await Store.del('cohorts/' + prevFor + '/todos/' + d.id); break; // (off the Admin page's Changes too)
      case 'addUpd': {
        const text = (S.drafts.upd || '').trim(); if (!text) return;
        S.drafts.upd = ''; render();
        await Store.add('updates', { text, done: false, created: Date.now(), from: S.cohortKey || '' }); break;
      }
      case 'updDone': { const x = S.updates.find(i => i.id === d.id); await Store.set('updates/' + d.id, { done: !x.done }); break; }
      case 'delUpd': await Store.del('updates/' + d.id); break;
      case 'chAdd': {
        S.changesAdd = S.changesAdd === d.k ? null : d.k; render();
        const id = d.in || (d.k === 'upd' ? 'updIn' : 'add-' + d.k + '-' + SETUP);
        if (S.changesAdd) setTimeout(() => { const el = document.getElementById(id); if (el) el.focus(); }, 0);
        break;
      }
      case 'binderList': S.binderList = true; render(); break;
      case 'binderListClose': S.binderList = false; render(); break;
      case 'newCohortOpen':
        S.menuOpen = false; S.newCohort = { busy: false, err: '', reviews: [] }; clearCourseDrafts('nc-'); fillExtraDrafts('nc-', null); render();
        setTimeout(() => { const el = document.getElementById('newCohortIn'); if (el) el.focus(); }, 0); break;
      case 'newCohortClose': if (S.newCohort && S.newCohort.busy) return; S.newCohort = null; render(); break;
      case 'newCohortInfo': if (S.newCohort) { S.newCohort.info = !S.newCohort.info; render(); } break;
      case 'newCohortCreate': {
        const key = String(S.drafts.newCohort || '').replace(/\s+/g, ' ').trim();
        if (!key || !S.newCohort || S.newCohort.busy) { if (!key) toast('Type the cohort’s name first.'); return; }
        const names = nameValues('nc-'), g = guessSeason(key);
        if (!names.season) names.season = g.season;
        if (!names.year) names.year = g.year;
        if (names.year && !/^20\d\d$/.test(names.year)) { S.newCohort.err = 'The year should look like 2027.'; render(); return; }
        if (S.cohorts.some(c => c.key.toLowerCase() === key.toLowerCase())) { S.newCohort.err = key + ' is already in the config sheet.'; render(); return; }
        // Only the course details you filled in are sent (the rest stay blank = TBD).
        const vals = courseValues('nc-'), info = {}, extras = extraValues('nc-');
        COURSE_FIELDS.forEach(([k]) => { if (vals[k]) info[k] = vals[k]; });
        if (vals.reviews.length) info.reviews = vals.reviews;
        S.newCohort.busy = true; S.newCohort.err = ''; render();
        let res;
        try {
          res = await Sheets.createCohort(key, info);
        } catch (err) {
          S.newCohort.busy = false;
          // (the Student Hub script doesn't have the New Cohort piece yet: parked till December)
          S.newCohort.err = /Unknown submission type/i.test(err.message) ? 'The Student Portal isn’t set up for this button yet. Add the cohort in the config sheet for now.' : err.message;
          render(); return;
        }
        // The details didn't come back saved with the new cohort: try once more on their own.
        let infoErr = '';
        if (Object.keys(info).length && !(res && res.info)) {
          try { await Sheets.saveSettings(key, info); } catch (err) { infoErr = (res && res.settingsError) || err.message; }
          S.kdAt = 0;
        }
        try { await Store.set('cohorts/' + key, { details: extras }); } catch (err) { infoErr = infoErr || err.message; }
        try { await Store.set('meta/cohorts', { [key]: names }); } catch (err) { infoErr = infoErr || err.message; }
        { const pins = pinValues('nc-'); if (pins.pin1 || pins.pin2) try { await Store.set('vaoemsPins/' + key, pins); } catch (err) { infoErr = infoErr || err.message; } }
        if (names.display && names.display !== key) Sheets.renameFolder(key, names.display).catch(() => {}); // (the folder is made with the name)
        delete S.drafts.newCohort; clearCourseDrafts('nc-'); S.newCohort = null;
        try { S.cohorts = await Sheets.listCohorts(); } catch {}
        S.view = 'course'; pref('view', 'course');
        if (!infoErr) toast(`${key} is set up. Its folder and sheets are in your Drive.`);
        await selectCohort(key, { keepView: true });
        if (infoErr) alert(`${key} is set up, but its course details didn’t save to the sheet:\n\n${infoErr}\n\nAdd them with the pencil on Course Details.`);
        else if (S.cohortKey === key && S.sheet) makeCohortDocs({ quiet: true }); // its syllabus (dates filled in), schedule and Admin folder
        break;
      }
      case 'makeDocs': await makeCohortDocs(); break;
      case 'outboxRetry': await Sheets.flushOutbox(); break;
      case 'outboxDrop': if (confirm('Discard the change that couldn’t sync? It won’t be sent to the Google Sheet.')) { Sheets.dropFirstOutbox(); Sheets.flushOutbox(); } break;
      case 'goStudents': S.view = 'students'; S.filter = d.f; S.stuMode = 'aw'; pref('view', 'students'); render(); break;
      case 'filter': S.filter = d.f; render(); break;
      case 'hideDone': pref('hide-' + d.k, hidden(d.k) ? '0' : '1'); render(); break;
      case 'revPop': S.revPop = true; revLoad(true); render(); break; // (opens with the kept list; a fresh read follows)
      case 'revPopClose': S.revPop = false; render(); break;
      case 'qzdOpen': { const d = qzDl(); S.qzDlEd = { mode: d.mode === 'custom' ? 'custom' : 'standard', due: Object.fromEntries(Object.entries(d.due || {}).filter(([, v]) => v)) }; render(); break; }
      case 'qzdClose': if (!S.qzDlEd || !S.qzDlEd.busy) { S.qzDlEd = null; render(); } break;
      case 'qzdMode': S.qzDlEd.mode = d.v; S.qzDlEd.note = ''; render(); break;
      case 'qzdClear': delete S.qzDlEd.due[d.k]; render(); break;
      case 'qzdClearAll': S.qzDlEd.due = {}; S.qzDlEd.note = ''; render(); break;
      case 'qzdFill': qzdFill(); break;
      case 'qzdSave': qzdSave(); break;
      case 'qzxOpen': S.qzxEd = d.sid; render(); break;
      case 'qzxCancel': S.qzxEd = null; render(); break;
      case 'qzxSave': await qzxSave(d.sid); break;
      case 'gbxSave': S.drafts['qzx-k-' + d.sid] = d.k; await qzxSave(d.sid); break; // (the Gradebook cell's Deadline: that quiz / exam)
      case 'xaRetake': await retakeSet(d.sid, d.k, d.on === '1', false); render(); break; // (Coursework → Extra attempts)
      case 'xaMore': S.cellEd = null; S.gb = { solo: true }; tbLoad(); gbCellOpen(d.sid, d.k); break; // (another try needs a reason: the Gradebook pop-up)
      case 'qzxDel': await Store.set(P('students/' + d.sid), { qzExt: { [d.k]: null } }); render(); toast('Extension removed.'); break;
      case 'revReload': revLoad(true); render(); break;
      case 'revAttend': await demoMark(d.sid, d.v, d.d); break; // a past review session: Completed / Didn't attend / Undo
      case 'demoMark': await demoMark(d.sid, d.v, d.v === 'done' && !d.d ? S.drafts['demo-d-' + d.sid] || '' : d.d); break; // (the table cell's pop-up)
      case 'revOpen': if (S.rev) { S.rev.open[d.d] = !S.rev.open[d.d]; render(); } break;
      case 'revFold': if (S.rev) { S.rev.open[d.k] = !S.rev.open[d.k]; render(); } break; // Past / Reviewed
      case 'revRev': {
        // (the question's own sheet row; an older one-per-student question lives on the student's row)
        const hit = revQuestions(S.rev).find(({ q }) => String(q.row) === String(d.row)); if (!hit) break;
        const { x, q } = hit, legacy = !Array.isArray(x.questions);
        const set = v => { q.reviewed = v; if (legacy) x.reviewed = v; };
        const on = !q.reviewed; set(on); render();
        try { await Sheets.setReviewReviewed(S.cohortKey, q.row, x.email, on); revKeep(S.cohortKey, S.rev.rows); }
        catch (err) { set(!on); render(); toast('Couldn’t save the tick: ' + (err.message || err)); }
        break;
      }
      case 'setupShow': S.setupShow = S.setupShow === S.cohortKey ? null : S.cohortKey; render(); break; // a finished checklist, opened for a look
      case 'theme':
        S.settings = { ...(S.settings || {}), themes: { ...((S.settings && S.settings.themes) || {}), [S.user.email]: d.v } };
        applyTheme(); render();
        await Store.set('meta/settings', { themes: { [S.user.email]: d.v } }); break;
      case 'hideDefault': // a new default applies to every list again, so forget each eye's own choice
        HIDE_KEYS.forEach(k => { try { localStorage.removeItem('aw-hide-' + k); } catch {} });
        await Store.set('meta/settings', { hideCheckedDefault: d.v === '1' }); break;

      case 'check': {
        const day = Number(d.d);
        const cur = !!((S.days[day] && S.days[day].checks) || {})[d.k];
        await Store.set(P('days/' + day), { checks: { [d.k]: !cur } }); break;
      }
      case 'addItem': {
        const kind = d.add, day = Number(d.day), k = el.id || 'add-' + kind + '-' + day;
        const text = (S.drafts[k] || '').trim(); if (!text) return;
        S.drafts[k] = ''; render();
        await Store.add(P('todos'), { text, done: false, day, kind, order: Date.now(), created: Date.now() }); break;
      }
      case 'todo': {
        const t = S.todos.find(x => x.id === d.id);
        await Store.set(P('todos/' + d.id), { done: !t.done });
        // A Clinical Request's to-do: its Confirmed box in Clinical Tracking follows along.
        if (/^ra-/.test(t.id)) Sheets.confirmRideAlong(S.cohortKey, t.raKey || '', t.raRow || Number((t.id.match(/^ra-(\d+)-/) || [])[1]) || 0, !t.done)
          .catch(err => toast('Checked off here, but Confirmed in the Clinical Tracking sheet didn’t change: ' + err.message));
        break;
      }
      case 'delTodo': {
        const t = S.todos.find(x => x.id === d.id);
        // A deleted repeat to-do stays gone for this cohort, even after the template is saved again.
        if (t && t.repeat) await Store.set('cohorts/' + S.cohortKey, { removedRepeats: { [t.id]: true } });
        await Store.del(P('todos/' + d.id)); break;
      }

      case 'addShop': {
        const text = (S.drafts.shop || '').trim(); if (!text) return;
        S.drafts.shop = ''; render();
        await Store.add('shopping', { text, bought: false, auto: null, created: Date.now() }); break;
      }
      case 'bought': { const x = S.shopping.find(i => i.id === d.id); await Store.set('shopping/' + d.id, { bought: !x.bought }); break; }
      case 'delShop': await Store.del('shopping/' + d.id); break;

      case 'addPack': {
        const text = (S.drafts.pack || '').trim(); if (!text) return;
        S.drafts.pack = ''; render();
        await Store.add(P('packing'), { text, packed: false, order: Date.now(), created: Date.now() }); break;
      }
      case 'packed': { const x = S.packing.find(i => i.id === d.id); await Store.set(P('packing/' + d.id), { packed: !x.packed }); break; }
      case 'delPack': {
        const x = S.packing.find(i => i.id === d.id);
        if (x && x.repeat) await Store.set('cohorts/' + S.cohortKey, { removedRepeats: { [x.id]: true } });
        await Store.del(P('packing/' + d.id)); break;
      }

      case 'paid': {
        const cur = !!(S.staff[d.key] && S.staff[d.key].paid);
        await Store.set(P('staff/' + d.key), { name: d.name, paid: !cur }); break;
      }

      case 'doc': {
        const on = !!((S.cohortDoc && S.cohortDoc.docChecks) || {})[d.id];
        await Store.set('cohorts/' + S.cohortKey, { docChecks: { [d.id]: !on } }); break;
      }
      case 'printDocs': printDocs(); break;
      case 'cohortExport': cohortExport(); break;
      case 'binderOpen': S.binderOpen = d.id; render(); break;
      case 'binderClose': S.binderOpen = null; render(); break;
      case 'attend': {
        const s = studentBySid(d.sid);
        if (s.out) { await Store.set('cohorts/' + S.cohortKey, { notAttending: { [d.sid]: false } }); break; }
        // During the week it's a drop on today's day; before it, they just aren't coming.
        const today = currentWeekDay();
        await Store.set('cohorts/' + S.cohortKey, { notAttending: { [d.sid]: today || true } });
        await removeFromSquads(s.name, today || 1);
        if (today) toast(`${firstName(s.name)} dropped on Day ${today}. Taken out of squads from today on.`);
        break;
      }
      case 'binderPrint': {
        const id = S.binderOpen;
        S.binderOpen = null; render();
        await printBinders();
        if (id && S.todos.some(t => t.id === id)) await Store.set(P('todos/' + id), { done: true });
        break;
      }
      case 'openBag': S.bagOpen = d.d != null ? Number(d.d) : curDay(); render(); break;
      case 'closeBag': S.bagOpen = false; render(); break;
      case 'bagTab': S.bagTab = Number(d.b); render(); break;
      case 'toggleBagUse': {
        const b = Number(d.b); const cur = bagsInUse();
        const next = cur.includes(b) ? cur.filter(x => x !== b) : [...cur, b].sort((x, y) => x - y);
        await Store.set('cohorts/' + S.cohortKey, { bagsInUse: next }); break;
      }
      case 'bagItem': {
        const it = bagSections().flatMap(s => s.items).find(i => i.id === d.id);
        await setBagItem(S.bagOpen, Number(d.b), it, d.s); break;
      }
      case 'restOk': {
        const day = S.bagOpen, b = Number(d.b); const st = bagState(day, b); const upd = {};
        bagSections().forEach(sec => sec.items.forEach(it => { if (bagCarries(it, b) && !st[it.id]) upd[it.id] = 'ok'; }));
        await Store.set(P('days/' + day), { bags: { [b]: upd } });
        const later = bagsInUse().find(x => x > b && !bagDone(day, x));
        if (later) S.bagTab = later;
        render(); break;
      }

      case 'subFolderNone': toast(subErr[d.sid] ? 'Couldn’t look up their submissions folder: ' + subErr[d.sid] + (/unknown request/i.test(subErr[d.sid]) ? ' (the Admin Apps Script needs its new version deployed)' : '') : 'No submissions folder for them yet.'); break;
      case 'openStudent': {
        // Clicking Skills / the contact number / To fix / Attendance opens just that part.
        const cell = e && e.target.closest && e.target.closest('[data-part]');
        S.open = d.sid; S.openPart = d.part || (cell && cell.dataset.part) || null; S.spTab = 'overview'; S.lgSecOnce = null;
        if (S.openPart === 'contacts' || S.openPart === 'fix') { S.openPart = null; S.spTab = 'contacts'; } // (their Patient Contacts tab)
        render(); break;
      }
      case 'openAll': S.openPart = null; S.spTab = 'aw'; render(); break; // (from one Academy Week part: that tab, all of it)
      case 'closeStudent': S.open = null; S.openPart = null; render(); break;
      case 'pc': await changePc(d.sid, Number(d.by)); break;
      case 'pcType': S.pcType = d.sid; render(); setTimeout(() => { const i = document.getElementById('pc-type-' + d.sid); if (i) { i.focus(); i.select(); } }, 0); break;
      case 'skill': { // Done also ticks All skills (U) in the sheet; anything else unticks it
        await Store.set(P('students/' + d.sid), { skill: d.v });
        const st = studentBySid(d.sid); if (st && !!cellsOf(st)[RC.skills] !== (d.v === 'done')) await setCells(d.sid, { [RC.skills]: d.v === 'done' });
        break;
      }
      case 'behind': {
        const s = studentBySid(d.sid);
        const next = s.behind.includes(d.k) ? s.behind.filter(x => x !== d.k) : [...s.behind, d.k];
        await Store.set(P('students/' + d.sid), { behind: next }); break;
      }
      case 'cadd': S.drafts['cadd-' + d.sid] = el.checked; break;
      case 'dpOpen': {
        const open = S.datePick && S.datePick.key === d.k;
        // Review dates open on the month after the last one picked, else the orientation month.
        const multi = multiForm(d.k), prefix = d.k.slice(0, 3);
        const start = multi ? (multi.reviews[multi.reviews.length - 1] || S.drafts[prefix + 'firstDay'] || todayIso()) : (S.drafts[d.k] || todayIso());
        S.datePick = open ? null : { key: d.k, month: start.slice(0, 7) };
        render(); break;
      }
      case 'dpToggle': {
        const f = multiForm(d.k); if (!f) return;
        f.reviews = f.reviews.includes(d.iso) ? f.reviews.filter(x => x !== d.iso) : [...f.reviews, d.iso].sort();
        render(); break;
      }
      case 'dpDone': S.datePick = null; render(); break;
      case 'dpYears': S.datePick.years = !S.datePick.years; render(); break;
      case 'dpYear': { const [y, m] = S.datePick.month.split('-').map(Number); S.datePick.month = (y + Number(d.dir)) + '-' + String(m).padStart(2, '0'); render(); break; }
      case 'dpMonthPick': { const y = S.datePick.month.split('-')[0]; S.datePick.month = y + '-' + String(Number(d.m) + 1).padStart(2, '0'); S.datePick.years = false; render(); break; }
      case 'dpMonth': {
        const [y, m] = S.datePick.month.split('-').map(Number), nd = new Date(y, m - 1 + Number(d.dir), 1);
        S.datePick.month = isoOf(nd).slice(0, 7); render(); break;
      }
      case 'dpPick': {
        S.datePick = null;
        const m = d.k.match(/^(ie-|nc-)rev-new$/); // a review session date: added to the list
        if (m) { const f = courseForm(m[1]); if (f && !f.reviews.includes(d.iso)) f.reviews = [...f.reviews, d.iso].sort(); }
        else S.drafts[d.k] = d.iso;
        if (S.logs && (d.k === 'logsFrom' || d.k === 'logsTo')) S.logs[d.k === 'logsFrom' ? 'from' : 'to'] = d.iso; // (Logs filters)
        if (/^qzd-d-/.test(d.k)) qzdDate(d.k.slice(6), d.iso);
        if (/^cand-td-/.test(d.k)) { const r = candRow(d.k.slice(8)); if (r) await Store.set(candPath(r), { testDate: d.iso }); }
        render(); break;
      }
      case 'dpClear': { delete S.drafts[d.k]; S.datePick = null; if (/^qzd-d-/.test(d.k)) qzdDate(d.k.slice(6), '');
        if (S.logs && (d.k === 'logsFrom' || d.k === 'logsTo')) S.logs[d.k === 'logsFrom' ? 'from' : 'to'] = '';
        if (/^cand-td-/.test(d.k)) { const r = candRow(d.k.slice(8)); if (r) await Store.set(candPath(r), { testDate: '' }); }
        render(); break; }
      case 'revDel': { const f = courseForm(d.f); if (f) f.reviews = f.reviews.filter(x => x !== d.iso); render(); break; }
      case 'infoEditOpen': {
        const i = cohortInfo(), orig = {};
        COURSE_FIELDS.forEach(([k, , type]) => { const v = String(i[k] || ''); orig[k] = type === 'date' ? (isIsoDate(v) ? v : '') : v; S.drafts['ie-' + k] = orig[k]; });
        orig.reviews = (i.reviews || []).filter(isIsoDate);
        { const [n1, n2] = plainCourseNos(orig.courseNos).split(' / '); S.drafts['ie-courseNo1'] = n1 || ''; S.drafts['ie-courseNo2'] = n2 || '';
          const pn = await pinsLoad(S.cohortKey); S.drafts['ie-pin1'] = pn.pin1 || ''; S.drafts['ie-pin2'] = pn.pin2 || ''; orig.pins = pinValues('ie-'); }
        fillExtraDrafts('ie-'); orig.extras = extraValues('ie-');
        { const meta = cohortMeta(S.cohortKey), g = guessSeason(S.cohortKey);
          S.drafts['ie-season'] = meta.season || g.season; S.drafts['ie-year'] = String(meta.year || g.year || ''); S.drafts['ie-display'] = meta.display || '';
          orig.names = nameValues('ie-'); }
        S.infoEdit = { busy: false, err: '', reviews: [...orig.reviews], orig };
        render(); break;
      }
      case 'jblCodeOpen': // Setup Checklist → "Enter Course Code" (JBL copy course): Course Details with the JBL code box ready to type in
        await act('infoEditOpen');
        setTimeout(() => { const el = document.getElementById('ie-jbl'); if (el) el.focus(); }, 30); break;
      case 'courseNoOpen': // Setup Checklist → "Enter Course No.": Course Details with the course # box ready to type in
        await act('infoEditOpen');
        setTimeout(() => { const el = document.getElementById('ie-courseNo1'); if (el) el.focus(); }, 30); break;
      case 'infoEditClose': if (S.infoEdit && S.infoEdit.busy) return; S.infoEdit = null; clearCourseDrafts('ie-'); render(); break;
      case 'infoEditSave': {
        const f = S.infoEdit; if (!f || f.busy) return;
        const now = courseValues('ie-'), changed = {};
        COURSE_FIELDS.forEach(([k]) => { if (now[k] !== f.orig[k]) changed[k] = now[k]; });
        if (JSON.stringify(now.reviews) !== JSON.stringify(f.orig.reviews)) changed.reviews = now.reviews;
        const extras = extraValues('ie-'), extrasChanged = JSON.stringify(extras) !== JSON.stringify(f.orig.extras);
        const names = nameValues('ie-'), namesChanged = JSON.stringify(names) !== JSON.stringify(f.orig.names);
        if (names.year && !/^20\d\d$/.test(names.year)) { f.err = 'The year should look like 2027.'; render(); return; }
        if (namesChanged) {
          try { await Store.set('meta/cohorts', { [S.cohortKey]: names }); } catch (err) { f.err = err.message; render(); return; }
          // A new display name renames the cohort's Drive folder too (its files keep their names: the scripts look for those).
          if (names.display !== f.orig.names.display) Sheets.renameFolder(S.cohortKey, names.display || S.cohortKey)
            .catch(err => toast('Saved, but the Drive folder wasn’t renamed: ' + err.message));
        }
        const pins = pinValues('ie-');
        if (JSON.stringify(pins) !== JSON.stringify(f.orig.pins || {})) {
          try { await Store.set('vaoemsPins/' + S.cohortKey, pins); S.pins = S.pins || {}; S.pins[S.cohortKey] = pins; } catch (err) { f.err = err.message; render(); return; }
        }
        if (!Object.keys(changed).length && !extrasChanged) { S.infoEdit = null; clearCourseDrafts('ie-'); render(); return; }
        f.busy = true; f.err = ''; render();
        try {
          if (extrasChanged) await Store.set('cohorts/' + S.cohortKey, { details: extras }); // (times + location: kept with the app)
          if (Object.keys(changed).length) { applyInfo(await Sheets.saveSettings(S.cohortKey, changed)); S.kdAt = 0; } // Key Dates picks up the change
        } catch (err) { f.busy = false; f.err = err.message; render(); return; }
        S.infoEdit = null; clearCourseDrafts('ie-');
        toast(Object.keys(changed).length ? (cohortInfo().pending ? 'Saved on this device. It goes to ' + S.cohortKey + '’s sheet when you’re back online.' : 'Saved to ' + S.cohortKey + '’s sheet.') : 'Saved.'); render(); break;
      }
      case 'callToggle': { const k = 'call-' + d.sid; S.drafts[k] = !S.drafts[k]; render(); break; }
      case 'logContact': {
        const s = studentBySid(d.sid); const k = x => x + '-' + d.sid;
        const all = !!S.drafts[k('call')];
        const add = !all && S.drafts[k('cadd')] !== false;
        const num = all ? 'all' : String(S.drafts[k('cnum')] ?? '').trim();
        const fix = (S.drafts[k('cfix')] || '').trim();
        if (!num) { toast('Add the contact #, or pick All contacts.'); return; }
        if (all && !fix) { toast('Write what needs fixed on all their contacts.'); return; }
        await Store.add(P('contacts'), { sid: d.sid, num, fix, fixed: false, date: todayIso(), created: Date.now() });
        [k('cnum'), k('cfix'), k('cadd'), k('call')].forEach(x => delete S.drafts[x]);
        render();
        if (add) await changePc(d.sid, 1);
        toast(fix ? 'Saved. It’s on their “to fix” list.' : 'Saved.');
        break;
      }
      case 'fixed': { const c = S.contacts.find(x => x.id === d.id); await Store.set(P('contacts/' + d.id), { fixed: !c.fixed }); break; }
      case 'delContact':
        if (!confirm('Delete this contact note? (Their count in the sheet stays the same. Use − if it should go down.)')) return;
        await Store.del(P('contacts/' + d.id)); break;
      case 'addWarning': {
        const k = x => x + '-' + d.sid;
        const note = (S.drafts[k('wnote')] || '').trim();
        const type = S.drafts[k('wtype')] || DEFAULTS.warningTypes[0];
        const date = S.drafts[k('wdate')] || todayIso();
        await Store.add(P('warnings'), { sid: d.sid, date, type, note, created: Date.now() });
        [k('wnote'), k('wtype'), k('wdate')].forEach(x => delete S.drafts[x]);
        render(); break;
      }
      case 'editWarning': { // one at a time: the note turns into the add form, filled in
        const w = S.warnings.find(x => x.id === d.id); if (!w) break;
        if (S.warnEd) act('cancelWarning');
        S.warnEd = w.id; S.drafts['we-date-' + w.id] = w.date || todayIso(); S.drafts['we-type-' + w.id] = w.type || DEFAULTS.warningTypes[0]; S.drafts['we-note-' + w.id] = w.note || '';
        render();
        setTimeout(() => { const el = document.getElementById('we-note-' + w.id); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0);
        break;
      }
      case 'cancelWarning': {
        const id = S.warnEd; S.warnEd = null;
        if (id) ['date', 'type', 'note'].forEach(f => delete S.drafts['we-' + f + '-' + id]);
        if (S.datePick && /^we-date-/.test(S.datePick.key)) S.datePick = null;
        render(); break;
      }
      case 'saveWarning': {
        const id = d.id, g = f => S.drafts['we-' + f + '-' + id];
        await Store.set(P('warnings/' + id), { date: g('date') || todayIso(), type: g('type') || DEFAULTS.warningTypes[0], note: String(g('note') || '').trim(), edited: Date.now() });
        act('cancelWarning'); toast('Conduct note saved.'); break;
      }
      case 'delWarning':
        if (!confirm('Delete this conduct note?')) return;
        await Store.del(P('warnings/' + d.id)); break;

      case 'tplOpen': S.tplOpen = true; S.tplTab = d.t || 'setup'; render(); break;
      case 'tplTab': S.tplTab = d.t; render(); break;
      case 'tplBinderCount': { // (saved with the rest of Templates)
        const cur = cfg().packet.find(x => packetKey(x) === d.k); if (!cur) break;
        S.tplBinder = S.tplBinder || {};
        S.tplBinder[d.k] = Math.max(0, Math.min(50, (S.tplBinder[d.k] ?? cur.copies) + Number(d.by))); render(); break;
      }
      case 'tplClose':
        if ((TPL_KEYS.some(k => S.drafts[k] !== undefined) || S.tplBinder) && !confirm('Close without saving your changes?')) return;
        TPL_KEYS.forEach(k => delete S.drafts[k]); S.tplBinder = null;
        S.tplOpen = false; render(); break;
      case 'tplSave': {
        const c = cfg();
        const everyDay = lines(S.drafts['tpl-every'] ?? (c.checklist.everyDay || []).join('\n'));
        const days = {}, dayNotes = {};
        const packingList = lines(S.drafts['tpl-pack'] ?? c.packing.join('\n'));
        const setupList = lines(S.drafts['tpl-setup'] ?? c.setup.join('\n'));
        const courseTodoList = lines(S.drafts['tpl-ctodo'] ?? c.courseTodo.join('\n'));
        const binderList = lines(S.drafts['tpl-binder'] ?? c.binder.join('\n'));
        const docChecklist = Object.fromEntries(DOC_SECTIONS.map(k2 => [k2, lines(S.drafts['tpl-doc-' + k2] ?? (c.docs[k2] || []).join('\n'))]));
        ALL_DAYS.forEach(x => {
          days[x] = lines(S.drafts['tpl-todo-' + x] ?? ((c.checklist.days || {})[x] || []).join('\n'));
          dayNotes[x] = String(S.drafts['tpl-notes-' + x] ?? (c.dayNotes[x] || '')).replace(/\s+$/, '');
        });
        const binderCopies = Object.fromEntries(c.packet.filter(x => !x.cover).map(x => [packetKey(x), (S.tplBinder || {})[packetKey(x)] ?? x.copies]));
        await Store.set('meta/settings', { checklist: { everyDay, days }, dayNotes, packingList, docChecklist, setupList, binderList, courseTodoList, binderCopies });
        TPL_KEYS.forEach(k => delete S.drafts[k]); S.tplBinder = null;
        S.tplOpen = false; render();
        // The open cohort already has its lists; offer to add any new items to it.
        const doc = S.cohortDoc || {};
        const extra = doc.repeatsAdded ? missingRepeats({ everyDay, days }) : [];
        const extraPack = doc.packingAdded ? missingPacking(packingList) : [];
        const extraSetup = doc.setupAdded ? missingSetup(setupList).filter(x => !x.heading) : [];
        const extraCtodo = doc.ctodoAdded ? missingCtodo(courseTodoList) : [];
        const parts = [extra.length && `${extra.length} new to-do${extra.length === 1 ? '' : 's'}`, extraPack.length && `${extraPack.length} new packing item${extraPack.length === 1 ? '' : 's'}`,
          extraSetup.length && `${extraSetup.length} new setup item${extraSetup.length === 1 ? '' : 's'}`,
          extraCtodo.length && `${extraCtodo.length} new Course To-Do item${extraCtodo.length === 1 ? '' : 's'}`].filter(Boolean);
        if (parts.length && confirm(`Saved. Add the ${parts.join(' and ')} to ${S.cohortKey} too?`)) {
          await addRepeats(extra); await addPacking(extraPack); await addSetup(extraSetup.map(x => ({ ...x, i: x.i + 1000 }))); await addCtodo(extraCtodo.map(x => ({ ...x, i: x.i + 1000 })));
          toast('Added to ' + S.cohortKey + '.');
        } else toast('Templates saved.');
        break;
      }
      case 'skillsSheet': S.skillsSheet = true; render(); break;
      case 'skillsSheetClose': S.skillsSheet = false; render(); break;
      case 'bagEdOpen': S.bagEd = true; S.bagOpenP = {}; render(); break;
      case 'bagPocketFold': S.bagOpenP = { ...(S.bagOpenP || {}), [d.n]: !(S.bagOpenP || {})[d.n] }; render(); break;
      case 'bagEdClose': S.bagEd = false; render(); break;
      case 'bagSome': {
        const bag = bagCopy(), [p, j] = d.bi.split('-').map(Number), it = bagRaw(bag[p].items[j]);
        bag[p].items[j] = it.name + (it.some ? '' : ' ***');
        await saveBagList(bag); break;
      }
      case 'bagItemDel': {
        const bag = bagCopy(), [p, j] = d.bi.split('-').map(Number);
        bag[p].items.splice(j, 1); await saveBagList(bag); break;
      }
      case 'bagPocketDel': {
        const bag = bagCopy(), p = Number(d.p);
        if (bag[p].items.length && !confirm(`Delete “${bag[p].name}” and its ${bag[p].items.length} item${bag[p].items.length === 1 ? '' : 's'}?`)) return;
        if (bag.length === 1) { toast('The bag needs at least one pocket.'); return; }
        bag.splice(p, 1); await saveBagList(bag); break;
      }
      case 'someBag': {
        const all = Array.from({ length: cfg().bagCount }, (_, i) => i + 1);
        const cur = cfg().someBags[d.id] || all;
        const b = Number(d.b);
        const next = cur.includes(b) ? cur.filter(x => x !== b) : [...cur, b].sort((x, y) => x - y);
        await Store.set('meta/settings', { someBags: { [d.id]: next } }); break;
      }
      case 'schAdd': {
        const sd = schedFor(n), list = [...sd[d.list], d.list === 'blocks' ? { time: '', activity: '' } : { topic: '', content: '' }];
        await saveSched(n, { [d.list]: list }); break;
      }
      case 'schDel': {
        const sd = schedFor(n), i = Number(d.i), item = sd[d.list][i];
        const label = d.list === 'blocks' ? (item.activity || 'this time') : (item.topic || 'this station');
        if (!confirm('Remove “' + label + '” from Day ' + n + '?')) return;
        dropSchDrafts(n);
        await saveSched(n, { [d.list]: sd[d.list].filter((_, j) => j !== i) }); break;
      }
      case 'schMove': {
        const sd = schedFor(n), i = Number(d.i), j = i + Number(d.dir), list = [...sd[d.list]];
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        dropSchDrafts(n);
        await saveSched(n, { [d.list]: list }); break;
      }
      case 'squadCount': {
        const sq = squadsFor(n), count = Number(el.value), s = {};
        for (let i = 1; i <= count; i++) s[i] = { A: [...(((sq.s || {})[i] || {}).A || [])], B: [...(((sq.s || {})[i] || {}).B || [])] };
        for (let i = count + 1; i <= 6; i++) s[i] = { A: [], B: [] }; // saving merges, so clear removed squads on purpose
        if (count < sq.count && !confirm('Fewer squads? Students in the removed squads go back to “not in a squad.”')) { render(); return; }
        await saveSquads(n, { count, s }); break;
      }
      case 'squadAdd': {
        if (!el.value) return;
        const sq = squadsFor(n), s = JSON.parse(JSON.stringify(sq.s || {}));
        s[d.s] = s[d.s] || { A: [], B: [] }; s[d.s][d.t] = [...(s[d.s][d.t] || []), el.value];
        await saveSquads(n, { count: sq.count, s }); break;
      }
      case 'squadTeams': { // Off: Team B joins Team A (one list per squad); On: everyone starts in Team A
        const sq = squadsFor(n), on = d.v === '1', s = JSON.parse(JSON.stringify(sq.s || {}));
        if (!on) Object.keys(s).forEach(k => { s[k] = { A: [...((s[k] || {}).A || []), ...((s[k] || {}).B || [])], B: [] }; });
        await saveSquads(n, { count: sq.count, s, teams: on }); break;
      }
      case 'squadDel': {
        const sq = squadsFor(n), s = JSON.parse(JSON.stringify(sq.s || {}));
        s[d.s][d.t] = (s[d.s][d.t] || []).filter(x => x !== d.name);
        await saveSquads(n, { count: sq.count, s }); break;
      }
      case 'saveTemplate': {
        if (!confirm(`Use ${S.cohortKey}’s schedule (times, stations and notes; not squads or scenarios) as the template for every cohort?`)) return;
        const tpl = {};
        [1, 2, 3, 4, 5].forEach(x => { tpl[x] = stripScenarios(schedFor(x)); });
        await Store.set('meta/settings', { scheduleTemplate: tpl });
        if (S.schTplOpen) { S.schTplDraft = JSON.parse(JSON.stringify(tpl)); S.schTplDirty = false; render(); } // the editor shows what was just saved
        toast('Saved as the schedule template.'); break;
      }
      case 'schTplOpen':
        S.schTplDraft = Object.fromEntries([1, 2, 3, 4, 5].map(x => [x, stripScenarios(JSON.parse(JSON.stringify(schedTemplate(x))))]));
        S.schTplOpen = true; S.schTplTab = 1; S.schTplDirty = false; render(); break;
      case 'schTplTab': S.schTplTab = Number(d.n); render(); break;
      case 'schTplClose':
        if (S.schTplDirty && !confirm('Close without saving your changes?')) return;
        S.schTplOpen = false; S.schTplDraft = null; render(); break;
      case 'stplAdd': {
        const day = S.schTplDraft[S.schTplTab];
        day[d.list].push(d.list === 'blocks' ? { time: '', activity: '' } : { topic: '', content: '' });
        S.schTplDirty = true; render(); break;
      }
      case 'stplDel': {
        const list = S.schTplDraft[S.schTplTab][d.list], i = Number(d.i), item = list[i];
        const label = d.list === 'blocks' ? (item.activity || 'this time') : (item.topic || 'this station');
        if (!confirm('Remove “' + label + '” from the Day ' + S.schTplTab + ' template?')) return;
        list.splice(i, 1); S.schTplDirty = true; render(); break;
      }
      case 'stplMove': {
        const list = S.schTplDraft[S.schTplTab][d.list], i = Number(d.i), j = i + Number(d.dir);
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]]; S.schTplDirty = true; render(); break;
      }
      case 'schTplSave':
        await Store.set('meta/settings', { scheduleTemplate: S.schTplDraft });
        S.schTplOpen = false; S.schTplDraft = null; S.schTplDirty = false;
        toast('Schedule template saved.'); render(); break;
      case 'printDay': await printDays([n]); break;
      case 'printFrom': await printDays(weekDays().map(x => x.n).filter(x => x >= n)); break; // this day and the ones after it
      case 'printAll': await printDays(weekDays().map(x => x.n)); break;
      case 'shareOpen': S.shareOpen = true; render(); setTimeout(showShareQr, 30); break;
      case 'shareClose': S.shareOpen = false; render(); break;
      case 'shareMake': {
        if (!Store.configured) { toast('The instructor link works once you’re signed in for real (not in sample mode).'); return; }
        await Store.set('cohorts/' + S.cohortKey, { shareToken: newToken(), shareMade: Date.now() });
        await new Promise(r => setTimeout(r, 300)); await publish(); render(); setTimeout(showShareQr, 30); break;
      }
      case 'shareNew': case 'shareOff': {
        const old = S.cohortDoc && S.cohortDoc.shareToken;
        if (!confirm(a === 'shareOff' ? 'Turn the link off? Anyone using it (or the printed QR code) won’t be able to open it.' : 'Make a new link? The old link and any printed QR codes stop working.')) return;
        if (old) await Store.del('shared/' + old);
        await Store.set('cohorts/' + S.cohortKey, a === 'shareOff' ? { shareToken: null } : { shareToken: newToken(), shareMade: Date.now() });
        await new Promise(r => setTimeout(r, 300));
        if (a === 'shareNew') { await publish(); setTimeout(showShareQr, 30); }
        render(); break;
      }
      case 'evalQr': {
        S.evalQr = d.k; render();
        const key = S.cohortKey;
        if (!(S.evalLinks || {})[key]) {
          try { const links = await Sheets.evalLinks(key); S.evalLinks = { ...(S.evalLinks || {}), [key]: links }; }
          catch (err) { S.evalQr = null; toast(err.message + (/unknown request/i.test(err.message) ? ' (the Admin Apps Script needs its new version deployed)' : '')); }
          render();
        }
        break;
      }
      case 'evalQrClose': S.evalQr = null; render(); break;
      case 'evalQrDownload': {
        try { await downloadEvalQr(S.evalQr, S.cohortKey, new URL('eval.html?t=' + S.evalLinks[S.cohortKey][S.evalQr], location.href).href); }
        catch (err) { toast('Couldn’t make the QR image: ' + err.message); }
        break;
      }
      case 'peerSuggToggle': e && e.preventDefault(); S.peerSuggOpen = !S.peerSuggOpen; render(); break;
      case 'cfToggle': e && e.preventDefault(); S.cfOpen = !S.cfOpen; render(); break;
      case 'evalsOpen': S.evalsOpen = true; S.peerSuggOpen = true; S.cfOpen = true; render(); break; // (both parts open to start)
      case 'evalsClose': S.evalsOpen = false; render(); break;
      case 'fbPdfSave': {
        if (S.fbPdfBusy) break;
        S.fbPdfBusy = true; render();
        try {
          const r = await Sheets.saveFeedbackPdfs(S.cohortKey);
          toast(r.peer || r.feedback ? 'Saved to the Admin - ' + S.cohortKey + ' folder' + (r.peer && r.feedback ? '.' : r.peer ? ' (no instructor & course feedback yet).' : ' (no peer evaluations yet).') : 'No answers yet, so nothing was saved.');
        } catch (err) { toast('Couldn’t save the PDFs: ' + err.message); }
        S.fbPdfBusy = false; render(); break;
      }
      case 'evalQrCopy': {
        const url = new URL('eval.html?t=' + S.evalLinks[S.cohortKey][S.evalQr], location.href).href;
        try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast('Couldn’t copy the link.'); }
        break;
      }
      case 'shareCopy': {
        const url = shareUrl(S.cohortDoc.shareToken);
        try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast('Select the link and copy it.'); }
        break;
      }
      default:
        if (!(await scenAct(a, el, e)) && !(await emailAct(a, el, e)) && !(await adminAct(a, el, e)) && !(await tbAct(a, el)) && !(await staffAct(a, el)) && !(await ceuAct(a, el)) && !(await twAct(a, el)) && !(await packetAct(a, el)) && !(await certAct(a, el)) && !(await paperAct(a, el)) && !(await bpAct(a, el)) && !(await shipAct(a, el)) && !(await dueAct(a, el)) && !(await rosterAct(a, el)) && !(await hpAct(a, el)) && !(await invAct(a, el))) console.warn('Unknown action', a);
        break;
      case 'resetLayout':
        await Store.set('meta/settings', { layout: null, prepLayout: null, finalLayout: null, courseLayout: null, courseDoneLayout: null });
        S.view = sideByDate() === 'course' ? 'course' : 'day'; pref('view', S.view);
        toast('Layout reset.'); break;
    }
  } catch (err) {
    console.error(err);
    toast(err.message || 'Something went wrong.');
  }
}

function dropSchDrafts(n) { Object.keys(S.drafts).forEach(k => { if (k.startsWith('sch-' + n + '-')) delete S.drafts[k]; }); }
// The evaluation forms' QR codes (big, for the screen at the front of the room). The link code comes from the Admin
// Apps Script (evalLinks) once per cohort; it never changes, so a printed QR keeps working.
function evalQrModal() {
  const k = S.evalQr, links = (S.evalLinks || {})[S.cohortKey], url = links ? new URL('eval.html?t=' + links[k], location.href).href : '';
  return `<div class="overlay qr-overlay" data-act="evalQrClose"><div class="modal eval-qr" data-stop>
    <div class="modal-head"><h2>${EVAL_TITLES[k]}</h2><button class="x big" data-act="evalQrClose" aria-label="Close">×</button></div>
    <div class="pad">
      <p class="eval-qr-sub">${esc(cname())} · Scan with your phone’s camera</p>
      <div id="evalQr" class="eval-qr-code">${url ? '' : '<p class="muted">Getting the link…</p>'}</div>
      ${url ? `<div class="share-btns eval-qr-btns"><button class="btn" data-act="evalQrCopy">Copy link</button>
        <a class="btn" href="${esc(url)}" target="_blank" rel="noopener" data-name="${EVAL_TITLES[k]}">Open the form</a>
        <button class="btn" data-act="evalQrDownload">Download QR</button></div>` : ''}
    </div></div></div>`;
}
async function showEvalQr() {
  const el = document.getElementById('evalQr'), links = (S.evalLinks || {})[S.cohortKey];
  if (!el || !links || el.dataset.drawn === S.evalQr) return;
  try { await loadQr(); el.dataset.drawn = S.evalQr; drawQr(el, new URL('eval.html?t=' + links[S.evalQr], location.href).href, 360); } catch (e) { el.textContent = e.message; }
}
// Download QR: a projector-sized (1920×1080) picture of a form's QR code, in the forms' navy and orange, to put in
// Drive or slides and show without the Admin app. The link never changes for a cohort, so one picture lasts the week.
async function downloadEvalQr(k, cohort, url) {
  await loadQr();
  const tmp = document.createElement('div');
  new QRCode(tmp, { text: url, width: 640, height: 640, colorDark: '#0c2a43', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
  const qr = tmp.querySelector('canvas');
  const logo = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = 'logo.png'; });
  const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
  const g = c.getContext('2d'), navy = '#0c2a43', orange = '#e0702a', font = (w, px) => `${w} ${px}px "Helvetica Neue", Arial, sans-serif`;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1920, 1080);
  g.fillStyle = orange; g.fillRect(0, 1060, 1920, 20);
  g.drawImage(qr, 1120, 210, 640, 640);
  const x = 120;
  if (logo) g.drawImage(logo, x, 150, 170, 170);
  g.textBaseline = 'alphabetic';
  g.fillStyle = orange; g.font = font('bold', 34); if ('letterSpacing' in g) g.letterSpacing = '8px';
  g.fillText('ELEVATE EMS', x, 410);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  // The title, wrapped to the left half.
  g.fillStyle = navy; g.font = font('bold', 86);
  const lines = [], words = EVAL_TITLES[k].split(' ');
  words.forEach(w => { const last = lines[lines.length - 1]; if (last && g.measureText(last + ' ' + w).width <= 800) lines[lines.length - 1] = last + ' ' + w; else lines.push(w); });
  let y = 510; lines.forEach(l => { g.fillText(l, x, y); y += 100; });
  g.fillStyle = orange; g.fillRect(x, y - 50, 120, 8);
  g.fillStyle = '#3a3f45'; g.font = font('normal', 46); g.fillText(cohort, x, y + 40);
  g.fillStyle = '#6a737d'; g.font = font('normal', 40); g.fillText('Scan with your phone’s camera', x, y + 110);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${cohort} ${EVAL_TITLES[k]} QR.png`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function showShareQr() {
  const el = document.getElementById('shareQr');
  const token = S.cohortDoc && S.cohortDoc.shareToken;
  if (!el || !token) return;
  try { await loadQr(); drawQr(el, shareUrl(token), 180); } catch (e) { el.textContent = e.message; }
}

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

render();

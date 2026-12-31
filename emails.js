/* Emails: the Course page's Emails box, the draft preview, Setup → Email Templates and Book Codes.

   Loaded before app.js; everything here runs only when app.js calls it, so it can use
   app.js's S, Store, esc, render, students, cohortInfo, datePicker and so on.

   The app never sends anything to students. "Create Gmail draft" asks the Apps Script to
   put the drafts in gbrown@'s Drafts, where you read them over and send them yourself.

   Saved in Firebase:
     emailTemplates/{id}             your edits to a template (defaults.js has the starting ones), or a new one
     bookCodes/{code}                { code, added, order, sid, cohort, name, at }  (sid set = issued, never reused)
     cohorts/{key}                   emailsStart: the day the Emails box started for this cohort (anything due
                                     before that was already handled by hand), emailsInit (one-time setup claimed)
     cohorts/{key}/students/{sid}    sent: { templateId: 'yyyy-mm-dd' | 'before' }, bookCode,
                                     late: { date, time, makeup } (their own orientation; makeup = an original student
                                     on a make-up orientation, whose payment dates stay the cohort's), payDates: { next, final } (extension)
     cohorts/{key}/emailLog/{id}     { tpl, name, date, at, names, count, by }  (drafts made, newest first in the box) */

/* ---------- Templates ---------- */
const EM_NICK = () => DEFAULTS.email.nick;
function emailTemplates({ all = false } = {}) {
  const saved = S.emailTpls || {};
  const list = DEFAULTS.emailTemplates.map(t => ({ ...t, ...(saved[t.id] || {}), id: t.id, isDefault: true }));
  Object.values(saved).forEach(t => { if (!list.some(x => x.id === t.id)) list.push({ ...t }); });
  // Your order (dragged in Email Templates: meta/settings.emailTplOrder); any template not in it keeps its place after them.
  const ord = (S.settings && S.settings.emailTplOrder) || [], pos = (t, i) => { const k = ord.indexOf(t.id); return k < 0 ? 1e4 + i : k; };
  list.forEach((t, i) => { t._pos = pos(t, i); }); list.sort((a, b) => a._pos - b._pos); list.forEach(t => { delete t._pos; });
  return list.map(t => ({ ...t, when: { from: 'manual', days: 0, ...(t.when || {}) } })).filter(t => all || !t.off);
}
const tplById = id => emailTemplates({ all: true }).find(t => t.id === id);

// check (Cohort Graduates): everyone attending Academy Week, all checked; you uncheck anyone when you draft it.
const WHO = { all: 'Whole cohort', check: 'Cohort Graduates', textbook: 'Textbook ✓ students', 'unpaid-next': 'Haven’t paid Next', 'unpaid-final': 'Haven’t paid Final',
  firstclass: 'Missing a first class assignment', pick: 'Students you pick', 'cpr-tbd': 'Welcome went out before the CPR date & time',
  retake: 'Didn’t pass the final exam (starts checked)' };
// retake: their final exam score is in, under 80, and no retake score yet (Roster → Course grade).
const failedFinal = p => { const s = students().find(x => x.sid === p.sid), g = s ? gradeOf(s) : null; return !!g && g.final != null && g.final < PASS_MARK && g.retake == null; };
// The first class assignments (cohort sheet columns G, L, H), in the order the reminder lists them.
const FIRST_CLASS = [['fcp', 'first class paperwork/syllabus signatures'], ['rideAgreement', 'clinical agreement'], ['orientRoster', 'orientation roster']];
const andList = a => a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1];
// A template's time of day (when.hour, 0-23; when.lateHour for late enrollees, who can also be when.lateDays later).
const hourText = h => h === 12 ? 'noon' : h === 0 ? 'midnight' : (h > 12 ? h - 12 : h) + (h >= 12 ? ' PM' : ' AM');
const FROM = { enroll: 'As each student enrolls', orientation: 'Orientation', next: 'Next installment due', final: 'Final installment due', academy: 'Academy Week start', cpr: 'Once the CPR date & time are in', manual: 'Only when you pick it' };
function whenText(w) {
  if (w.from === 'enroll' || w.from === 'manual' || w.from === 'cpr') return FROM[w.from];
  const name = { orientation: 'orientation', next: 'Next is due', final: 'Final is due', academy: 'Academy Week' }[w.from];
  const n = Number(w.days) || 0, a = Math.abs(n);
  if (!n) return (w.from === 'next' || w.from === 'final') ? 'Morning ' + name : 'Day of ' + name;
  const span = a >= 14 && a % 7 === 0 ? (a / 7) + ' weeks' : a + ' day' + (a === 1 ? '' : 's');
  return span + (n < 0 ? ' before ' : ' after ') + name;
}
const whenFull = w => whenText(w) + (w.hour != null ? ' · ' + hourText(w.hour) : '')
  + (w.lateDays || w.lateHour != null ? ' (late enrollees: ' + (w.lateDays ? w.lateDays + ' day' + (w.lateDays === 1 ? '' : 's') + ' later' : 'same day')
    + (w.lateHour != null ? ', ' + hourText(w.lateHour) : '') + ')' : '');

/* ---------- Dates the way the emails write them ---------- */
// Dec 12 → Nov 12 (the last day of the month when that month is shorter)
const monthBefore = iso => { const [y, m, d] = iso.split('-').map(Number), last = new Date(y, m - 1, 0).getDate(); return isoOf(new Date(y, m - 2, Math.min(d, last))); };
const addDays = (iso, n) => { const d = parseIso(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
// "Saturday, January 9th" (plus ", 2027" when it isn't this year); short: "Sat., August 8th"
function emDate(iso, { short = false } = {}) {
  if (!isIsoDate(iso)) return '';
  const d = parseIso(iso);
  const wd = d.toLocaleDateString('en-US', { weekday: short ? 'short' : 'long' });
  const yr = d.getFullYear() !== new Date().getFullYear() ? ', ' + d.getFullYear() : '';
  return wd + (short ? '., ' : ', ') + d.toLocaleDateString('en-US', { month: 'long' }) + ' ' + ordinal(d.getDate()) + yr;
}
const emSoon = (iso, hour) => { const t = todayIso(), at = hour != null && iso >= t ? ' at ' + hourText(hour) : '';
  return !iso ? 'new' : iso === t ? 'today' + at : iso === addDays(t, 1) ? 'tomorrow' + at : iso < t ? 'was due ' + monthDay(iso) : monthDay(iso) + at; };
// Due now: a dated email is due from the start of its day, or from its time of day when it has one.
const emDueNow = r => !r.date || r.date < todayIso() || (r.date === todayIso() && new Date().getHours() >= (r.hour || 0));

/* ---------- Students, as the emails see them ---------- */
// Blocked (in the sheet) and not attending (in the app) are left out; Paused stay in.
// late: their own orientation date and time (late enrollees, and make-up orientations). payDates: an extension.
const validEmail = e => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(String(e || '').trim());
// The Next and Final installments: $500 each for classes before Summer 2027, $625 from Summer 2027 on ($500 deposit +
// $625 + $625 = $1,750). Test / custom cohorts use the new amount. The email templates say $500; drafts swap in the right one.
const NEW_PRICE_FROM = 'Summer 2027', TUITION_DEFAULT = 1750, DEPOSIT = 500;
const installmentFor = key => { const r = cohortRank(key || S.cohortKey); return r != null && r < cohortRank(NEW_PRICE_FROM) ? 500 : 625; };
// Discount (students/{sid}.discount { kind: 'amount' | 'pct', value, tuition, note }): from the Next and Final installments
// only, never the deposit. amount: $ off each installment. pct: % of tuition, half off each installment (10% of $1,750 =
// $87.50 off each). Their own emails show their amounts, and their payment reminders are their own drafts.
function discOff(dc) {
  if (!dc || !(Number(dc.value) > 0)) return 0;
  const off = dc.kind === 'pct' ? (Number(dc.tuition) || TUITION_DEFAULT) * Number(dc.value) / 100 / 2 : Number(dc.value);
  return Math.min(installmentFor(), Math.round(off * 100) / 100);
}
const usd = n => '$' + (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toFixed(2));
function emPerson(s) {
  const doc = S.studentsDoc[s.sid] || {}, sent = doc.sent || {};
  const late = doc.late && isIsoDate(doc.late.date) ? doc.late : null;
  const base = cohortInfo().firstDay;
  const orient = late ? late.date : isIsoDate(base) ? base : '';
  const pd = doc.payDates || {};
  // Payments follow a late enrollee's own orientation; a make-up orientation keeps the cohort's.
  const makeup = !!(late && late.makeup), payLate = late && !makeup, payFrom = payLate ? late.date : isIsoDate(base) ? base : '';
  return {
    sid: s.sid, name: s.name, email: String(s.email || '').trim(),
    textbook: !!s.textbook, paidNext: !!s.paidNext, paidFinal: !!s.paidFinal,
    late: !!late, makeup, orient, time: late ? String(late.time || '') : courseExtra().orientTime,
    next: isIsoDate(pd.next) ? pd.next : payFrom ? addDays(payFrom, payLate ? 14 : -1) : '',
    final: isIsoDate(pd.final) ? pd.final : payFrom ? addDays(payFrom, payLate ? 28 : 29) : '',
    ext: { next: isIsoDate(pd.next), final: isIsoDate(pd.final) },
    sent, bookCode: doc.bookCode || '', cprTold: !!doc.cprTold,
    disc: discOff(doc.discount), discNote: (doc.discount && doc.discount.note) || '', payAmt: installmentFor() - discOff(doc.discount),
    // Enrolled after the cohort's orientation and their own date isn't in yet.
    needsLate: !late && !sent.welcome && pastOrientation(),
    // First class assignments not ticked in the sheet yet (null until the Admin Apps Script sends those columns).
    missing: s.fcp === undefined ? null : FIRST_CLASS.filter(([k]) => !s[k]).map(([, label]) => label),
    orientRoster: !!s.orientRoster,
  };
}
const emPeople = () => students().filter(s => !s.out).map(emPerson);
// Their oldest unpaid payment whose due date has passed (null if none).
function overdueOf(p) {
  const t = todayIso();
  if (!p.paidNext && p.next && p.next < t) return { kind: 'next', label: 'next tuition installment', date: p.next };
  if (!p.paidFinal && p.final && p.final < t) return { kind: 'final', label: 'final tuition payment', date: p.final };
  return null;
}
const emPersonBySid = sid => { const s = students().find(x => x.sid === sid); return s ? emPerson(s) : null; };
// The cohort's own dates, for an email to the whole group.
function emCohortPerson() {
  const f = cohortInfo().firstDay, orient = isIsoDate(f) ? f : '';
  return { orient, time: courseExtra().orientTime, next: orient ? addDays(orient, -1) : '', final: orient ? addDays(orient, 29) : '', late: false, ext: {} };
}

function whoFits(t, p) {
  if (t.who === 'textbook') return p.textbook;
  if (t.who === 'unpaid-next') return !p.paidNext;
  if (t.who === 'unpaid-final') return !p.paidFinal;
  if (t.who === 'firstclass') return !!(p.missing && p.missing.length);
  if (t.who === 'pick') return false;
  if (t.who === 'retake') return failedFinal(p);
  // Their Welcome went out before the cohort's CPR date and time were both in (cprTold = it had both).
  if (t.who === 'cpr-tbd') return !!p.sent.welcome && !p.cprTold;
  return true;
}
// The date this email is due for this student, and whether it's their own (late enrollee / extension).
function emAnchor(from, p) {
  if (from === 'orientation') return { date: p.orient, custom: p.late };
  if (from === 'next') return { date: p.next, custom: (p.late && !p.makeup) || p.ext.next || p.disc > 0 };
  if (from === 'final') return { date: p.final, custom: (p.late && !p.makeup) || p.ext.final || p.disc > 0 };
  if (from === 'academy') return { date: (S.sheet && S.sheet.academyStart) || '', custom: false };
  return { date: '', custom: false };
}

/* ---------- What's due (the Emails box) ---------- */
// One row per email: everyone on the cohort's dates together, anyone on their own dates on their own.
function emailRows() {
  const start = (S.cohortDoc && S.cohortDoc.emailsStart) || todayIso();
  const people = emPeople(), rows = {}, undated = new Set();
  const skipped = (S.cohortDoc && S.cohortDoc.emailSkip) || {};
  emailTemplates().forEach(t => {
    const from = t.when.from;
    if (from === 'manual') return;
    // CPR follow-up: only once the CPR date (still ahead) and time are both in Course Details; due right away.
    if (from === 'cpr') {
      const cpr = cohortInfo().cpr;
      if (!isIsoDate(cpr) || cpr < todayIso() || !courseExtra().cprTime) return;
      const sids = people.filter(p => !p.sent[t.id] && whoFits(t, p)).map(p => p.sid);
      if (sids.length) rows[t.id + '|cohort|'] = { key: t.id + '|cohort|', tpl: t, date: '', custom: false, sids };
      return;
    }
    if (t.who === 'pick' || t.who === 'check' || t.who === 'retake') { // a reminder row; you choose who when you draft it (check = everyone starts checked; retake = who didn't pass the final)
      const a = emAnchor(from, emCohortPerson()), date = a.date ? addDays(a.date, Number(t.when.days) || 0) : '';
      if (from !== 'enroll' && !date) { undated.add(from); return; }
      const key = t.id + '|pick|' + date;
      if ((date && date < start) || people.some(p => p.sent[t.id])) return;
      const sids = t.who === 'retake' ? people.filter(failedFinal).map(p => p.sid) : people.map(p => p.sid);
      if (t.who === 'retake' && !sids.length) return; // (nobody to retake: no row)
      rows[key] = { key, tpl: t, date, custom: false, pick: true, hour: t.who === 'retake' ? t.when.hour : undefined, sids }; // (retake: after the final, not first thing)
      return;
    }
    people.forEach(p => {
      if (p.sent[t.id] || !whoFits(t, p)) return;
      let date = '', custom = false;
      if (from !== 'enroll') {
        if (p.needsLate && from !== 'academy') return; // waits for their own orientation date (asked on their Welcome)
        const a = emAnchor(from, p);
        if (!a.date) { undated.add(from); return; }
        date = addDays(a.date, (Number(t.when.days) || 0) + (a.custom && p.late ? Number(t.when.lateDays) || 0 : 0)); custom = a.custom;
        if (date < start || (t.since && date < t.since)) return; // before the Emails box (or this template) started: already handled by hand
      }
      const key = t.id + '|' + (custom ? p.sid : 'cohort') + '|' + date;
      const hour = custom && p.late && t.when.lateHour != null ? t.when.lateHour : t.when.hour;
      (rows[key] = rows[key] || { key, tpl: t, date, custom, hour, sids: [] }).sids.push(p.sid);
    });
  });
  // Same day: in the order of the template list (on track before behind, etc.).
  const order = Object.fromEntries(emailTemplates({ all: true }).map((t, i) => [t.id, i]));
  Object.keys(rows).forEach(k => { if (skipped[k]) delete rows[k]; }); // × "not needed for this cohort"
  const list = Object.values(rows).sort((a, b) => (a.date || '0').localeCompare(b.date || '0') || order[a.tpl.id] - order[b.tpl.id]);
  list.undated = undated;
  return list;
}
function rowWho(r) {
  const n = r.sids.length, s = n === 1 ? '' : 's';
  if (r.pick) return r.tpl.who === 'check' ? n + ' attending · uncheck anyone first' : r.tpl.who === 'retake' ? n + ' to retake · uncheck anyone first' : 'you pick who';
  if (r.custom || n === 1) { const p = emPersonBySid(r.sids[0]); return p ? esc(p.name) : '1 student'; }
  if (r.tpl.when.from === 'enroll') return n + ' new student' + s;
  if (/^unpaid/.test(r.tpl.who)) return n + ' unpaid';
  if (r.tpl.who === 'firstclass') return n + ' missing something';
  if (r.tpl.who === 'textbook') return n + ' with Textbook';
  if (r.tpl.who === 'cpr-tbd') return n + ' got their Welcome before it';
  return n + ' student' + s;
}
// Every row has a × (asks first): one student's email = not needed for them only; any other row = not needed for this cohort.
const emSkipOneRow = r => !r.pick && r.sids.length === 1;
const freeCodes = () => (S.bookCodes || []).filter(c => !c.sid).sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.code).localeCompare(String(b.code)));

const MAIL = '<svg viewBox="0 0 24 24"><rect x="3.5" y="5.5" width="17" height="13" rx="2.2"/><path d="M4 7l8 6 8-6"/></svg>';
function emailsBox() {
  const rows = emailRows(), t = todayIso();
  const due = rows.filter(emDueNow), later = rows.filter(r => !emDueNow(r));
  const row = r => `<li class="em-row ${r.date && r.date < t ? 'overdue' : ''}">
      <span class="em-main"><span class="em-name">${esc(r.tpl.name)}</span><span class="em-sub">${emSoon(r.date, r.hour)} · ${rowWho(r)}</span></span>
      ${emSkipOneRow(r) ? `<button class="x em-skip" data-act="emSkipOne" data-row="${esc(r.key)}" title="Not needed for this student" aria-label="Not needed for this student">×</button>`
        : `<button class="x em-skip" data-act="emSkip" data-row="${esc(r.key)}" title="Not needed for this cohort" aria-label="Not needed for this cohort">×</button>`}
      <button class="btn tiny" data-act="emDraft" data-row="${esc(r.key)}">Draft</button></li>`;
  const notes = [];
  if (rows.undated.has('orientation') || rows.undated.has('next') || rows.undated.has('final')) notes.push('Add the orientation date in Course Details to schedule the orientation and payment emails.');
  if (rows.undated.has('academy')) notes.push('Add the Academy Week start date in Course Details to schedule the Academy Week emails.');
  const needCodes = rows.filter(r => r.tpl.id === 'bookcode').reduce((n, r) => n + r.sids.filter(sid => !(emPersonBySid(sid) || {}).bookCode).length, 0);
  const free = freeCodes().length;
  // Book codes: the same rule and words as the Morning Email: once everyone waiting has one, 1 (or none) left.
  if (free - needCodes <= 1) {
    const n = (k, w) => k + ' ' + w + (k === 1 ? '' : 's'), left = free - needCodes;
    notes.push((needCodes ? `Book codes: ${n(free, 'unused code')}, ${n(needCodes, 'student')} waiting for one. ${left < 0 ? `You’re ${-left} short.` : left === 0 ? 'That uses them all.' : 'You’ll have 1 left.'}`
      : free === 0 ? 'No unused book codes left.' : 'Only 1 unused book code left.') + ' <button class="link" data-act="bookCodesOpen">Add codes</button>');
  }
  const log = [...(S.emailLog || [])].sort((a, b) => (b.at || 0) - (a.at || 0));
  return `${notes.map(n => `<p class="em-note">${n}</p>`).join('')}
    ${due.length ? `<p class="mini-head">Due now <span class="count">${due.length}</span></p>
      <ul class="em-list">${due.map(row).join('')}</ul>` : ''}
    ${later.length ? `<p class="mini-head">Upcoming</p>
      <ul class="em-list later">${later.map(row).join('')}</ul>` : ''}
    ${!due.length && !later.length ? '<p class="empty">No emails scheduled.</p>' : ''}
    ${log.length ? `<details class="em-done" ${S.emailDoneOpen ? 'open' : ''}><summary data-act="emailDoneToggle">Drafted <span class="count">${log.length}</span></summary>
      <ul class="em-list done">${log.slice(0, 20).map(x => `<li class="em-row"><span class="em-main"><span class="em-name">✓ ${esc(x.name)}</span>
        <span class="em-sub">${monthDay(isoOf(new Date(x.at)))} · ${x.count === 1 ? esc((x.names || [])[0] || '1 student') : x.count + ' students'}</span></span></li>`).join('')}</ul></details>` : ''}`;
}

/* ---------- Filling in a template ---------- */
// {if late}…{else}…{end}: words ("late", "group", "owes next", "has book" …) joined by "and", any of them with "not".
const EM_IFS = {
  late: p => !!(p && p.late), group: (p, g) => g, 'one student': (p, g) => !g,
  // Their Next payment is due before their own orientation (the cohort's students; not late enrollees or an extension past it).
  'before orientation': p => !p || !(isIsoDate(p.next) && isIsoDate(p.orient)) || p.next < p.orient,
  'owes next': p => !!(p && !p.paidNext), 'owes final': p => !!(p && !p.paidFinal),
  'owes tuition': p => !!(p && (!p.paidNext || !p.paidFinal)), 'paid in full': p => !!(p && p.paidNext && p.paidFinal),
  'has book': p => !!(p && p.textbook), 'needs book': p => !!(p && !p.textbook), extension: p => !!(p && (p.ext.next || p.ext.final)),
  'one missing': p => !!(p && p.missing && p.missing.length === 1),
  signing: p => !!(p && p.signLink), // their orientation roster signing link is in (Test cohorts until December)
  'cpr time': () => !!courseExtra().cprTime, // a CPR class time is in Course Details
};
function emTest(expr, p, group) {
  return expr.split(/\s+and\s+/i).every(term => {
    const neg = /^not\s+/i.test(term.trim()), k = term.trim().replace(/^not\s+/i, '').toLowerCase();
    const v = EM_IFS[k] ? EM_IFS[k](p, group) : false;
    return neg ? !v : v;
  });
}
function applyIfs(text, test) {
  // Innermost first, so an {if} can sit inside another one.
  const re = /\{if ([^{}]+)\}((?:(?!\{if )[\s\S])*?)(?:\{else\}((?:(?!\{if )[\s\S])*?))?\{end\}/i;
  let m, guard = 0;
  while ((m = re.exec(text)) && guard++ < 500) text = text.slice(0, m.index) + (test(m[1].trim()) ? m[2] : (m[3] || '')) + text.slice(m.index + m[0].length);
  return text;
}
function referralCode(name) {
  const clean = name.replace(/\s*\([^)]*\)/g, '').trim();
  let first, last;
  if (clean.includes(',')) [last, first] = clean.split(',').map(x => x.trim()); else { const w = clean.split(/\s+/); last = w.pop(); first = w.join(' '); }
  const yr = (String(S.cohortKey).match(/\d{4}/) || [''])[0].slice(2);
  return (first || '').charAt(0).toUpperCase() + String(last || '').replace(/[^A-Za-z]/g, '') + 'EMT' + yr;
}
function fullName(name) { const n = coverName(name); return (n.first + ' ' + n.last).trim(); }
// Every fill-in, for one student (p) or the whole group (p = null).
function emValues(p) {
  const i = cohortInfo(), c = p || emCohortPerson();
  const days = weekDays().filter(d => d.iso), aw = (S.sheet && S.sheet.academyStart) || '';
  const meet = i.meet ? (/^https?:/i.test(i.meet) ? i.meet : 'https://' + i.meet) : '';
  const v = {
    'first name': p ? firstName(p.name) : '', 'full name': p ? fullName(p.name) : '', cohort: S.cohortKey || '',
    'orientation date': emDate(c.orient), 'orientation time': c.time,
    'next due': emDate(c.next), 'final due': emDate(c.final),
    // The oldest payment they owe that's past due (the Payment overdue email).
    'overdue payment': p ? (overdueOf(p) || {}).label || '' : '', 'overdue date': p ? emDate((overdueOf(p) || {}).date || '') : '',
    'cpr date': emDate(i.cpr), 'cpr time': courseExtra().cprTime, 'academy week start': emDate(aw),
    'academy week location': courseExtra().awLocation, 'academy week instructions': courseExtra().awInfo,
    'academy week dates': days.length ? emDate(days[0].iso) + ' – ' + emDate(days[days.length - 1].iso) : '',
    'coursework deadline': isIsoDate(aw) ? emDate(addDays(aw, -1)) + ' at 8:00 AM' : '',
    'fingerprinting deadline': isIsoDate(aw) ? emDate(monthBefore(aw)) : '',
    'meet link': meet, 'jbl code': i.jbl || '',
    'referral code': p ? referralCode(p.name) : '', 'book code': p ? (p.code || p.bookCode || '') : '',
    'missing items': p && p.missing ? andList(p.missing) : '', 'sign link': p ? p.signLink || '' : '',
    'to-do list': p ? courseworkTodo(p) : '',
  };
  [1, 2, 3, 4, 5].forEach(n => { const d = days.find(x => x.n === n); v['day ' + n] = d ? emDate(d.iso, { short: true }) : '';
    v['day ' + n + ' weekday'] = d ? new Date(d.iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' }) : ''; }); // ("Monday")
  return v;
}
const EM_PERSONAL = ['first name', 'full name', 'referral code', 'book code', 'missing items', 'sign link', 'to-do list'];
// {to-do list}: the Coursework reminders' bullets (a week before Academy Week), from their roster row. JBL can't be seen
// from here, so the JBL rows come highlighted: type which ones, or delete the line (Readiness Quiz: delete the
// highlight to keep it). Only what isn't ticked shows up.
const TODO_BEFORE = 'which was to be completed before beginning any patient contacts.';
function courseworkTodo(p) {
  const s = students().find(x => x.sid === p.sid); if (!s) return '';
  const c = cellsOf(s), n = s.contacts || 0, out = [];
  out.push('Chapter quizzes: [[which ones, or delete this line]]');
  out.push('Module exams: [[which ones, or delete this line]]');
  if (!c[RC.cpr]) out.push('**CPR card** upload');
  if (!c[RC.vitals]) out.push('**Vital Signs Practice Assignment**, which was to be submitted before beginning any patient contacts.');
  if (!c[RC.clear]) {
    out.push('**Clinical Readiness Quiz**, ' + TODO_BEFORE + ' [[check JBL: delete this line if it’s done]]');
    out.push('**Clinical Clearance Attestation**, ' + TODO_BEFORE);
  }
  if (n < CONTACTS_MIN) out.push(`**Patient contacts:** the Student Portal currently shows **${n} of ${CONTACTS_DONE}**. You must have a minimum of ${CONTACTS_MIN} by Academy Week, and as your patient contact instructions explain, they need to be uploaded to the Student Portal for us to review before we can clear you for Academy Week.`);
  if (!c[RC.prep]) out.push('**Test Prep Practice Quiz**');
  if (!c[RC.comp]) out.push('**Academy Week Readiness & Compliance Attestation**');
  return out.map(x => '- ' + x).join('\n');
}
// → { subject, body, missing: [fill-ins that came out TBD] }
const OLD_SIGNOFF = /\n*Best regards,\s*\n\s*\n?\s*Gabriella Brown\s*\n\s*Elevate EMS, LLC\s*$/;
function emFill(t, p, group) {
  const vals = emValues(p), missing = new Set();
  if (/^coursework-/.test(t.id || '')) t = { ...t, body: String(t.body || '').replace(/^- \[\[item\]\]$/m, '{to-do list}') };
  // [[grade]]: their course grade from the app (Roster → Course Grade); left highlighted if it isn't in yet.
  const st = p && students().find(x => x.sid === p.sid), gr = st ? gradeOf(st).shown : null;
  if (gr != null) t = { ...t, subject: String(t.subject || '').replace(/\[\[grade\]\]/gi, gradeNum(gr)), body: String(t.body || '').replace(/\[\[grade\]\]/gi, gradeNum(gr)) };
  const fill = text => applyIfs(String(text || ''), expr => emTest(expr, p, group))
    .replace(/\{([^{}]+)\}/g, (m, k) => {
      const key = k.trim().toLowerCase();
      if (!(key in vals)) return m;
      if (vals[key]) return vals[key];
      // A student's own detail with no student (the group email, or no code yet): highlighted, not TBD.
      if (EM_PERSONAL.includes(key)) return '[[' + k.trim() + ']]';
      missing.add(k.trim()); return 'TBD';
    })
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject: fill(t.subject).replace(/\s+/g, ' '), body: fill(t.body).replace(OLD_SIGNOFF, ''), missing: [...missing] };
}

/* ---------- Email text → HTML (bold, italic, links, bullets) ---------- */
function emInline(s, { marks = false } = {}) {
  s = esc(s);
  const keep = [];
  const hold = html => { keep.push(html); return '\u0001' + (keep.length - 1) + '\u0002'; };
  s = s.replace(/\[\[([^\]]+)\]\]/g, (m, x) => hold(marks ? `<mark class="em-fill">${x}</mark>` : '[[' + x + ']]'));
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, x, u) => hold(`<a href="${u}" target="_blank" rel="noopener">${x}</a>`));
  s = s.replace(/https?:\/\/[^\s<\u0001]+[^\s<.,;:!?)\u0001]/g, u => hold(`<a href="${u}" target="_blank" rel="noopener">${u}</a>`));
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?=\S)(.+?)\*(?!\*)/g, '$1<i>$2</i>');
  return s.replace(/\u0001(\d+)\u0002/g, (m, n) => keep[Number(n)]);
}
function emHtml(text, opts = {}) {
  const body = String(text || '').split(/\n{2,}/).map(block => {
    let html = '', para = [], list = [];
    const flushP = () => { if (para.length) html += `<p style="margin:0 0 12px">${para.map(l => emInline(l, opts)).join('<br>')}</p>`; para = []; };
    const flushL = () => { if (list.length) html += `<ul style="margin:0 0 12px;padding-left:26px">${list.map(l => `<li style="margin:0 0 3px">${emInline(l, opts)}</li>`).join('')}</ul>`; list = []; };
    block.split('\n').forEach(l => {
      // A line that's only bold (**Orientation**) is a section header: a bit bigger, a little space above.
      const h = l.match(/^\s*\*\*([^*]+)\*\*\s*$/);
      if (h) { flushP(); flushL(); html += `<h3 style="font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;line-height:1.3;color:#222;margin:18px 0 6px">${emInline(h[1], opts)}</h3>`; return; }
      const m = l.match(/^\s*[-•]\s+(.*)$/); if (m) { flushP(); list.push(m[1]); } else { flushL(); para.push(l); }
    });
    flushP(); flushL();
    return html;
  }).join('');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">${body}</div>`;
}
const emPlain = text => String(text || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|[^*])\*(?=\S)(.+?)\*(?!\*)/g, '$1$2')
  .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, x, u) => x === u ? u : x + ' (' + u + ')');

const EM_SIG = '<p class="em-sig">Your Gmail signature (Best regards, Gabriella Brown, logo) is added here</p>';

/* ---------- The drafts one click makes ---------- */
// A "To: Nick, BCC everyone" email when it's for a group on the cohort's dates; otherwise one per student.
function emBuild(ed) {
  const t = tplById(ed.tplId);
  if (!t) return [];
  const people = ed.sids.map(emPersonBySid).filter(Boolean);
  people.forEach(p => { p.signLink = (ed.links || {})[p.sid] || ''; });
  if (t.id === 'bookcode') { // the codes these students would get (the real ones are claimed when the drafts are made)
    const free = freeCodes();
    people.filter(p => !p.bookCode).forEach((p, i) => { p.code = free[i] ? free[i].code : '[[no unused book code left]]'; });
  }
  const one = (t.send === 'each' || ed.custom || people.length === 1);
  const make = (key, group, list) => {
    let f = emFill(t, group ? null : list[0], group);
    // The installment amount wherever the template says $500: the cohort's ($625 from Summer 2027 on), or a discounted
    // student's own amount on their email.
    const amt = !group && list[0] ? list[0].payAmt : installmentFor();
    if (amt !== 500) { const swap = x => String(x || '').replace(/\$500(?![\d,.])/g, usd(amt)); f = { ...f, subject: swap(f.subject), body: swap(f.body) }; }
    const edit = (ed.edits || {})[key] || {};
    const emails = list.filter(p => validEmail(p.email)).map(p => p.email);
    // Under 18: their parent/guardian is copied (CC on the student's own email, BCC on the group one so no one sees it).
    const parents = list.map(p => { const d = S.studentsDoc[p.sid] || {}; return d.minor && d.guardian && validEmail(d.guardian.email) ? d.guardian.email.trim() : ''; }).filter(Boolean);
    return {
      key, group, people: list, noEmail: list.filter(p => !validEmail(p.email)),
      to: group ? EM_NICK() : emails.join(', '), cc: group ? '' : [t.ccNick ? EM_NICK() : '', ...parents].filter(Boolean).join(', '), bcc: group ? [...emails, ...parents].join(', ') : '',
      subject: edit.subject ?? f.subject, body: edit.body ?? f.body, auto: f, missing: f.missing, edited: !!(edit.subject != null || edit.body != null),
    };
  };
  if (one) return people.map(p => make(p.sid, false, [p]));
  // A group email has the cohort's amount: anyone with a discount gets their own draft with their amount instead.
  const disc = people.filter(p => p.disc > 0), rest = people.filter(p => !(p.disc > 0));
  return [...(rest.length > 1 ? [make('group', true, rest)] : rest.map(p => make(p.sid, false, [p]))), ...disc.map(p => make(p.sid, false, [p]))];
}
// Late enrollees in this batch whose own orientation date/time isn't saved yet.
const emNeedsLate = ed => ed.sids.map(emPersonBySid).filter(p => p && (p.needsLate || (p.late && !p.time)));

function emailDraftModal() {
  const ed = S.emailDraft, t = tplById(ed.tplId);
  if (!t) return '';
  const drafts = emBuild(ed), lateList = emNeedsLate(ed);
  ed.idx = Math.min(ed.idx || 0, Math.max(0, drafts.length - 1));
  const dr = drafts[ed.idx];
  const fills = dr ? (dr.subject + dr.body).match(/\[\[[^\]]+\]\]/g) || [] : [];
  const latePanel = lateList.length ? `<div class="em-late">
      ${lateList.map(p => `<div class="em-late-row"><p><b>${esc(p.name)}</b> enrolled after orientation. When is their orientation?</p>
        <div class="em-late-fields">${datePicker('eml-date-' + p.sid, { optional: true, empty: 'Pick a date', title: 'Their orientation' })}
          <input id="eml-time-${p.sid}" data-draft="eml-time-${p.sid}" class="${S.drafts['eml-time-' + p.sid] ? '' : 'need'}" placeholder="Time, e.g. 6:30 PM" value="${esc(S.drafts['eml-time-' + p.sid] || '')}" autocomplete="off">
          <button class="btn small primary" data-act="emLateSave" data-sid="${p.sid}">Save</button></div></div>`).join('')}
      <p class="muted small">Their payments follow their date: Next 2 weeks after it, Final 2 weeks after that.</p></div>` : '';
  const recips = dr ? `<div class="em-recips">
      <div><span>To</span><b>${esc(dr.to) || '<span class="tbd">no email in the sheet</span>'}</b></div>
      ${dr.cc ? `<div><span>Cc</span><b>${esc(dr.cc)}</b></div>` : ''}
      ${dr.group ? `<div><span>Bcc</span><details><summary>${dr.people.length - dr.noEmail.length} student${dr.people.length - dr.noEmail.length === 1 ? '' : 's'}</summary>
        <span class="muted small">${dr.people.filter(p => validEmail(p.email)).map(p => esc(p.name)).join(', ')}</span></details></div>` : ''}
      ${dr.noEmail.length ? `<p class="em-warn">No email on file for ${dr.noEmail.map(p => esc(p.name)).join(', ')}, so ${dr.group ? 'they’re left out' : 'this one is skipped'} for now.</p>` : ''}
      ${dr.missing.length ? `<p class="em-warn">Blank in Course Details, so the email says TBD: ${dr.missing.map(esc).join(', ')}</p>` : ''}
    </div>` : '';
  const nav = drafts.length > 1 ? `<div class="em-nav"><button class="x" data-act="emIdx" data-dir="-1" ${ed.idx ? '' : 'disabled'} aria-label="Previous">‹</button>
      <span>Email ${ed.idx + 1} of ${drafts.length} · <b>${esc(dr.people[0].name)}</b></span>
      <button class="x" data-act="emIdx" data-dir="1" ${ed.idx < drafts.length - 1 ? '' : 'disabled'} aria-label="Next">›</button></div>` : '';
  const ready = drafts.filter(x => x.to), skipped = drafts.length - ready.length;
  const blocked = !drafts.length ? 'Nobody to email.' : lateList.length ? 'Add their orientation date and time first.'
    : ed.linksBusy ? 'Making their orientation roster signing links…'
    : !ready.length ? 'Nobody here has an email on file.' : ready.some(x => /\[\[[^\]]+\]\]/.test(x.subject + x.body)) ? 'Fill in the highlighted parts first.' : '';
  return `<div class="overlay" data-act="emDraftClose"><div class="modal em-draft" data-stop>
    <div class="modal-head"><h2>${esc(t.name)}</h2>${ed.busy ? '' : '<button class="x big" data-act="emDraftClose" aria-label="Close">×</button>'}</div>
    <div class="modal-body pad-top" data-keep-scroll="emDraft">
      ${latePanel}
      ${t.note ? `<p class="em-note">${esc(t.note)}</p>` : ''}
      ${ed.linksErr ? `<p class="em-warn">Couldn’t make the signing links, so the emails go without them: ${esc(ed.linksErr)}</p>` : ''}
      ${nav}
      ${dr ? `${recips}
      <label class="field">Subject<input id="em-subj-${dr.key}" data-emedit="subject" data-key="${dr.key}" value="${esc(dr.subject)}" ${ed.busy ? 'disabled' : ''}></label>
      <div class="em-panes">
        <label class="field">Email text <span class="small">${dr.edited ? `changed for this email · <button class="link" data-act="emUndo" data-key="${dr.key}">undo my changes</button>` : 'edit anything here'}</span>
          <textarea id="em-body-${dr.key}" data-emedit="body" data-key="${dr.key}" data-keep-scroll="emBody" rows="18" ${ed.busy ? 'disabled' : ''}>${esc(dr.body)}</textarea></label>
        <div class="field">How it will look${fills.length ? ' <span class="em-fill-note">fill in the highlighted parts</span>' : ''}
          <div class="em-preview" data-keep-scroll="emPrev"><div id="emPreview">${emHtml(dr.body, { marks: true })}</div>${EM_SIG}</div></div>
      </div>` : '<p class="empty">Nobody left to email for this one.</p>'}
      ${ed.err ? `<div class="alert">${esc(ed.err)}</div>` : ''}
    </div>
    <div class="modal-foot"><span class="muted small">${ed.busy ? 'Making the drafts…' : blocked || 'Goes to your Gmail Drafts (gbrown@). Nothing is sent.'
      + (skipped ? ` ${skipped} without an email in the sheet ${skipped === 1 ? 'is' : 'are'} skipped for now.` : '')}</span>
      <button class="btn primary" data-act="emCreate" ${blocked || ed.busy ? 'disabled' : ''}>${ed.busy ? 'Creating…' : ready.length > 1 ? `Create ${ready.length} Gmail drafts` : 'Create Gmail draft'}</button></div>
  </div></div>`;
}

// + Draft an email: pick the template, then who it's for.
function emailPickModal() {
  const pk = S.emailPick, t = pk.tplId && tplById(pk.tplId);
  let body;
  if (!t) {
    body = `<p class="muted small">Any template, any time: send someone their book code early, a congratulations, an incomplete.</p>
      <div class="em-pick-list">${emailTemplates().map(x => `<button class="em-pick" data-act="emPickTpl" data-id="${x.id}"><b>${esc(x.name)}</b><span>${esc(whenFull(x.when))} · ${x.send === 'bcc' ? 'BCC' : 'one per student'}</span></button>`).join('')}</div>`;
  } else {
    const people = emPeople();
    const all = people.length && people.every(p => pk.sids.includes(p.sid));
    body = `<div class="em-pick-tools"><p class="muted small">${t.send === 'bcc' ? 'One email To: Nick with everyone you check in BCC (just one person gets it addressed to them).' : 'One email per student you check.'}</p>
      <button class="link" data-act="emPickAll" data-v="${all ? 0 : 1}">${all ? 'Uncheck all' : 'Check all'}</button></div>
      <div class="binder-list">${people.map(p => `<label>${circle(pk.sids.includes(p.sid), `data-act="emPickSid" data-sid="${p.sid}"`)}<span>${esc(p.name)}${p.sent[t.id] ? ` <em class="tag-soft">${p.sent[t.id] === 'skipped' ? 'not needed' : 'drafted ' + (p.sent[t.id] === 'before' ? 'before the app' : monthDay(p.sent[t.id]))}</em>` : ''}</span></label>`).join('')}</div>`;
  }
  return `<div class="overlay" data-act="emPickClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${t ? esc(t.name) : 'Draft an Email'}</h2><button class="x big" data-act="emPickClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">${body}</div>
    ${t ? `<div class="modal-foot"><button class="link" data-act="emPickTpl" data-id="">‹ Templates</button>
      <button class="btn primary" data-act="emPickGo" ${pk.sids.length ? '' : 'disabled'}>Preview ${pk.sids.length || ''}</button></div>` : ''}
  </div></div>`;
}

/* ---------- Student Emails (people icon on the Emails box) ---------- */
// Click a student's Orientation date: late enrollee (their own orientation; payments follow it).
// Click their due dates: Payments: an extension (only for alternative deadlines) and a discount.
// One chip per installment: ✓ once it's paid, otherwise its due date (red once it's passed). Either opens the Payments pop-up.
function payChips(p, { amt = true } = {}) { // (amt: their discounted amount under the chips; the Roster leaves it to the pop-up)
  const t = todayIso();
  const chip = (label, paid, due) => `<button class="pay-chip ${paid ? 'paid' : due && due < t ? 'late' : ''}" data-act="emExtOpen" data-sid="${p.sid}" title="${label} installment${paid ? ' paid' : due ? ' due ' + monthDay(due) : ''}">${label} ${paid ? '✓' : due ? monthDay(due) : 'TBD'}</button>`;
  return `<span class="pay-chips">${chip('Next', p.paidNext, p.next)}${chip('Final', p.paidFinal, p.final)}</span>${p.disc && amt ? `<span class="em-amt">${usd(p.payAmt)} each</span>` : ''}`;
}
// The Students page's Enrollment view (was the Student Emails pop-up): email and phone (copy), textbook, payments, orientation.
// The textbook's book icon shows their code and when it was issued; which emails went out is on their student page.
function emStudentsTable() {
  const q = S.search.trim().toLowerCase(), people = emPeople().filter(p => !q || p.name.toLowerCase().includes(q));
  const rows = people.map((p, i) => {
    const s = studentBySid(p.sid), book = s && (p.textbook || p.bookCode) ? bookMark(s, p) : '<span class="r-no">–</span>';
    return `<tr>
      <td class="muted">${i + 1}</td>
      <td>${s ? nameCell(s) : esc(p.name)}${p.late ? ` <em class="tag-soft">${p.makeup ? 'make-up orientation' : 'late enrollee'}</em>` : ''}${(p.ext.next || p.ext.final) && !(p.paidNext && p.paidFinal) ? ' <em class="tag-soft">$ extension</em>' : ''}${p.disc ? ` <em class="tag-soft" title="${esc(p.discNote || 'Discount')}">${esc(p.discNote || 'discount')}</em>` : ''}${S.studentsLoaded && needsOrientDate(p) ? ' <em class="tag-soft warn">needs orientation date</em>' : ''}
</td>
      <td>${validEmail(p.email) ? copyLine(p.email, 'Email') : '<span class="tbd">no email in the sheet</span>'}</td>
      <td>${s && s.phone ? copyLine(s.phone, 'Phone') : '<span class="r-no">–</span>'}</td>
      <td class="c">${book}</td>
      <td class="c">${payChips(p)}</td>
      <td class="c"><button class="cell-link" data-act="emLateOpen" data-sid="${p.sid}" title="Late enrollee: their own orientation">${p.orient ? monthDay(p.orient) + (p.late ? ' · ' + esc(p.time || 'time?') : '') : 'TBD'}</button></td>
</tr>`;
  }).join('');
  return `<table class="roster em-table"><colgroup><col style="width:3%"><col style="width:17%"><col style="width:27%"><col style="width:14%"><col style="width:8%"><col style="width:18%"><col style="width:13%"></colgroup><thead><tr><th>#</th><th>Student</th><th>Email</th><th>Phone</th><th class="c">Textbook</th><th class="c">Payments</th><th class="c">Orientation</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty">No students match.</td></tr>'}</tbody></table>`;
}
// Next/Final when there's no extension: 2 and 4 weeks after a late enrollee's orientation,
// otherwise the day before and 29 days after the cohort's.
function usualDue(lateDate) {
  const f = cohortInfo().firstDay, orient = isIsoDate(lateDate) ? lateDate : isIsoDate(f) ? f : '';
  if (!orient) return { next: '', final: '' };
  return isIsoDate(lateDate) ? { next: addDays(orient, 14), final: addDays(orient, 28) } : { next: addDays(orient, -1), final: addDays(orient, 29) };
}
function emStuEditModal() {
  const ed = S.emailStu, p = emPersonBySid(ed.sid);
  if (!p) return '';
  const k = x => 'ems-' + x + '-' + p.sid;
  let title, body, undo = '';
  if (ed.kind === 'late') {
    const date = S.drafts[k('date')], makeup = S.drafts[k('kind')] === 'makeup', due = usualDue(makeup ? '' : date), pd = (S.studentsDoc[p.sid] || {}).payDates || {};
    const pill = (v, label) => `<button class="chip ${(S.drafts[k('kind')] || 'late') === v ? 'on' : ''}" data-act="emLateKind" data-sid="${p.sid}" data-v="${v}">${label}</button>`;
    title = makeup ? 'Make-up Orientation' : 'Late Enrollee';
    body = `<p class="muted small">${esc(p.name)}’s own orientation. Their emails and orientation roster use it.</p>
      <div class="chips em-late-kind">${pill('late', 'Enrolled late')}${pill('makeup', 'Make-up (original student)')}</div>
      <div class="em-late-fields">${datePicker(k('date'), { optional: true, empty: 'Pick a date', title: 'Their orientation' })}
        <input id="${k('time')}" data-draft="${k('time')}" class="${S.drafts[k('time')] ? '' : 'need'}" placeholder="Time, e.g. 6:30 PM" value="${esc(S.drafts[k('time')] || '')}" autocomplete="off"></div>
      ${makeup ? `<p class="em-due-note">Payments stay on the cohort’s dates${due.next ? `: Next <b>${monthDay(due.next)}</b> · Final <b>${monthDay(due.final)}</b>` : ''}.${isIsoDate(pd.next) || isIsoDate(pd.final) ? ' (Their extension dates still apply.)' : ''}</p>`
        : isIsoDate(date) ? `<p class="em-due-note">Next due <b>${monthDay(due.next)}</b> · Final due <b>${monthDay(due.final)}</b>, set automatically.${isIsoDate(pd.next) || isIsoDate(pd.final) ? ' (Their extension dates still apply.)' : ''}</p>` : ''}`;
    if (p.late) undo = `<button class="link" data-act="emLateClear" data-sid="${p.sid}">Back to the cohort’s orientation</button>`;
  } else {
    const late = (S.studentsDoc[p.sid] || {}).late || {}, due = usualDue(late.makeup ? '' : late.date);
    title = 'Payments';
    const dk = S.drafts[k('dkind')] || 'none', inp = (x, ph, w) => `<input id="${k(x)}" data-draft="${k(x)}" data-disc="${p.sid}" class="disc-in" style="width:${w}px" inputmode="decimal" placeholder="${ph}" value="${esc(S.drafts[k(x)] ?? '')}" autocomplete="off">`;
    const chip = (v, l) => `<button class="chip ${dk === v ? 'on' : ''}" data-act="emDiscKind" data-sid="${p.sid}" data-v="${v}">${l}</button>`;
    body = `<p class="mini-head">Paid</p>${(st => st ? ceLine(st, [RC.next, 'Next installment paid']) + ceLine(st, [RC.final, 'Final installment paid']) : '')(studentBySid(p.sid))}
      <p class="mini-head">Due dates</p><p class="muted small">${esc(p.name)}’s payment deadlines. Change only the one you’re extending; their reminders move to the new date.</p>
      <div class="em-ext-fields"><span>Next installment</span>${datePicker(k('next'), { optional: true, empty: 'TBD', title: 'Next installment due' })}
        <span class="muted small">usually ${due.next ? monthDay(due.next) : 'TBD'}</span>
        <span>Final installment</span>${datePicker(k('final'), { optional: true, empty: 'TBD', title: 'Final installment due' })}
        <span class="muted small">usually ${due.final ? monthDay(due.final) : 'TBD'}</span></div>
      <p class="mini-head disc-head">Discount</p>
      <div class="chips">${chip('none', 'None')}${chip('amount', '$ off each installment')}${chip('pct', '% off tuition')}</div>
      ${dk === 'amount' ? `<div class="disc-row">$ ${inp('dval', '75', 80)} <span class="muted small">off the Next and the Final</span></div>`
        : dk === 'pct' ? `<div class="disc-row">${inp('dval', '10', 64)} % of ${inp('dtui', String(TUITION_DEFAULT), 90).replace('class="disc-in"', 'class="disc-in" title="Tuition"')} <span class="muted small">tuition, half off each installment</span></div>` : ''}
      ${dk !== 'none' ? `<label class="field disc-note">Note <input id="${k('dnote')}" data-draft="${k('dnote')}" placeholder="Military, scholarship…" value="${esc(S.drafts[k('dnote')] ?? '')}" autocomplete="off"></label>
        <p class="em-due-note" id="discPreview">${emDiscPreview(p.sid)}</p>` : ''}`;
    if (p.ext.next || p.ext.final) undo = `<button class="link" data-act="emExtClear" data-sid="${p.sid}">Back to the usual dates</button>`;
  }
  return `<div class="overlay" data-act="emStuEditClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${title}</h2><button class="x big" data-act="emStuEditClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">${body}</div>
    <div class="modal-foot">${undo}<button class="btn primary" data-act="${ed.kind === 'late' ? 'emLateSave2' : 'emExtSave'}" data-sid="${p.sid}">Save</button></div>
  </div></div>`;
}
// The Payments pop-up's discount as typed (not saved yet), and the line showing what they'll pay.
function emDiscDraft(sid) {
  const k = x => S.drafts['ems-' + x + '-' + sid], kind = k('dkind') || 'none';
  if (kind === 'none') return null;
  const num = v => Number(String(v ?? '').replace(/[$,%\s]/g, '')) || 0;
  return { kind, value: num(k('dval')), tuition: kind === 'pct' ? num(k('dtui')) || TUITION_DEFAULT : null, note: String(k('dnote') || '').trim() };
}
function emDiscPreview(sid) {
  const dc = emDiscDraft(sid), off = discOff(dc);
  if (!off) return 'Type the discount to see what they’ll pay.';
  const inst = installmentFor();
  return `Deposit <b>${usd(DEPOSIT)}</b> · Next <b>${usd(inst - off)}</b> · Final <b>${usd(inst - off)}</b> <span class="muted">(${usd(off)} off each)</span>`;
}
// Saves a student's late/extension change; a payment reminder already drafted for a date that
// just moved comes back for the new date.
async function emSaveStudent(sid, upd) {
  const before = emPersonBySid(sid);
  await Store.set(P('students/' + sid), upd);
  const doc = S.studentsDoc[sid] || {};
  S.studentsDoc[sid] = { ...doc, ...upd, late: 'late' in upd ? upd.late : doc.late, payDates: { ...(doc.payDates || {}), ...(upd.payDates || {}) } };
  const after = emPersonBySid(sid), resend = {};
  if (before && after) emailTemplates({ all: true }).forEach(t => {
    if ((t.when.from === 'next' && before.next !== after.next) || (t.when.from === 'final' && before.final !== after.final)) resend[t.id] = null;
  });
  if (Object.keys(resend).length) await Store.set(P('students/' + sid), { sent: resend });
}
const emStuDone = sid => { ['date', 'time', 'next', 'final', 'kind', 'dkind', 'dval', 'dtui', 'dnote'].forEach(x => delete S.drafts['ems-' + x + '-' + sid]); S.emailStu = null; };

/* ---------- Setup → Book Codes ---------- */
const JBL_PHONE = '1-800-832-0034'; // JB Learning Customer Service (more book codes); a plain phone link, so an iPhone calls from its own Phone app
function bookCodesModal() {
  const all = S.bookCodes || [], free = freeCodes(), used = all.filter(c => c.sid).sort((a, b) => (b.at || 0) - (a.at || 0));
  return `<div class="overlay" data-act="bookCodesClose"><div class="modal small-modal em-codes" data-stop>
    <div class="modal-head"><h2>Book Codes</h2><button class="x big" data-act="bookCodesClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top" data-keep-scroll="bookCodes">
      <p class="em-count"><span><b>${free.length}</b> unused · ${used.length} issued</span>
        <a class="jbl-call" href="tel:${JBL_PHONE.replace(/\D/g, '')}" title="Call JB Learning Customer Service for more codes">${LINK_ICONS.phone}<span>JB Learning: ${JBL_PHONE}</span></a></p>
      <label class="field">Paste new codes (one per line, or separated by commas or spaces)
        <textarea id="bcPaste" data-draft="bcPaste" rows="4">${esc(S.drafts.bcPaste || '')}</textarea></label>
      <button class="btn primary small" data-act="bookCodesAdd">Add codes</button>
      <p class="muted small">Each code goes to one student, once. A code stays theirs even if the draft is deleted, so it’s never handed out twice.</p>
      ${free.length ? `<p class="mini-head">Unused</p><div class="em-chips">${free.map(c => `<span class="name-chip">${esc(c.code)}<button class="x" data-act="bookCodeDel" data-id="${esc(c.id)}" aria-label="Remove" title="Remove (typo)">×</button></span>`).join('')}</div>` : ''}
      ${used.length ? `<p class="mini-head">Issued</p><table class="em-used">${used.map(c => `<tr><td>${esc(c.code)}</td><td>${esc(c.name || '')}</td><td class="muted">${esc(c.cohort || '')}</td><td class="muted">${c.at ? monthDay(isoOf(new Date(c.at))) : ''}</td></tr>`).join('')}</table>` : ''}
    </div>
  </div></div>`;
}

/* ---------- Setup → Email Templates ---------- */
const EM_HELP = `<details class="em-help"><summary>Formatting</summary>
  <p><b>Fill-ins</b> (a course detail left blank in Course Details says TBD; a student’s own name, referral code or book code shows highlighted when you preview the group email): {first name} {full name} {cohort} {orientation date} {orientation time} {next due} {final due} {CPR date} {CPR time} {academy week start} {academy week dates} {day 1} … {day 5} {academy week location} {academy week instructions} {coursework deadline} {fingerprinting deadline} {meet link} {JBL code} {referral code} {book code} {missing items} (their first class assignments not ticked in the sheet) {to-do list} (the Coursework reminders’ bullets: what they still owe from the roster, plus JBL lines to fill in or delete) {overdue payment} {overdue date} (the payment they’re late on: “next tuition installment” / “final tuition payment”, and when it was due) {sign link} (their orientation roster signing link)</p>
  <p><b>Only for some students:</b> {if late}…{else}…{end}. Words you can use: late, group (the To: Nick email), before orientation (their Next payment is due before their orientation), owes next, owes final, owes tuition, paid in full, has book, needs book, extension, one missing (one first class assignment left), signing (their signing link is in), cpr time (a CPR class time is in Course Details). Join with “and”; put “not” in front to flip one.</p>
  <p><b>Formatting:</b> **bold**, *italic*, [words](https://link), a line starting with “- ” is a bullet, a blank line starts a new paragraph. [[like this]] marks something you type in before the draft can be made.</p></details>`;
/* ---------- Inquiry replies (in the same editor) ----------
   The reply drafts the Admin Apps Script makes for website inquiries, voicemails and calls (inquiryReply_ in Code.gs):
   "Upcoming class" for the soonest upcoming cohort, "Late enrollment" while the current cohort still takes late starts.
   "Follow-up" for the Follow up button on the Inquiries box (draftFollowUps_ in Code.gs: a reply in your last thread with them).
   Saved as inquiryReplies/{regular|late|followup}; nothing saved = DEFAULTS.inquiryReplies. The preview fills in example values. */
const INQ_KINDS = { regular: 'Upcoming class', late: 'Late enrollment', followup: 'Follow-up' };
const inqKind = sel => String(sel || '').startsWith('inq:') ? String(sel).slice(4) : null;
const inqTpl = kind => { const t = (S.inqTpls || {})[kind] || {}, d = DEFAULTS.inquiryReplies[kind]; return { subject: t.subject || d.subject, body: t.body || d.body }; };
function inqExample(kind) {
  const st = (S.inq && S.inq.settings) || {}, up = (S.cohorts || []).find(c => /upcoming/i.test(c.status || '') && !isTestCohort(c.key));
  const f = { 'first name': 'Jordan', tuition: st.tuition || '$1,500', textbook: st.textbook || '$250', 'late fee': st.lateFee || '$100' };
  if (kind === 'regular' || kind === 'followup') return { fills: { ...f, cohort: up ? up.key : 'Spring 2027', season: (up ? up.key : 'Spring').split(' ')[0], 'orientation date': 'January 9th', 'orientation time': '11:00 AM', 'academy week dates': 'May 22-26th', 'starts in': 'in two weeks' }, conds: {} };
  return { fills: { ...f, cohort: 'Fall 2026', season: 'Fall', 'orientation date': 'August 15th', 'orientation time': '11:00 AM', 'academy week dates': 'December 12th-16th',
    'next cohort': 'Spring 2027', 'next orientation': 'on **January 9th**', 'next academy week': 'on **May 22nd-26th**', 'next academy week dates': 'May 22nd-26th', 'next academy week month': 'May' },
    conds: { 'next dates': true, 'next cohort': true } };
}
function inqFill(text, kind) {
  const ex = inqExample(kind);
  return String(text || '').replace(/\{if ([^}]+)\}([\s\S]*?)(?:\{else\}([\s\S]*?))?\{end\}/g, (m, k, a, b) => ex.conds[k.trim().toLowerCase()] ? a : (b || ''))
    .replace(/\{([a-z ]+)\}/gi, (m, k) => { const v = ex.fills[k.trim().toLowerCase()]; return v == null ? m : String(v); });
}
const inqPreviewHtml = (d, kind) => `<p class="em-prev-subj">${esc(inqFill(d.subject, kind).replace(/\*\*/g, ''))}</p>${emHtml(inqFill(d.body, kind), { marks: true })}`;
const INQ_HELP = `<details class="em-help"><summary>Fill-ins and formatting</summary>
  <p><b>Fill-ins:</b> {first name} {cohort} {season} {orientation date} {orientation time} {academy week dates} {starts in} (“in two weeks”, “next week”, “in 5 days”: until their class starts) {tuition} {textbook} {late fee} (the last three are in Reply settings, the pencil on the Inquiries box). <b>Late enrollment</b> also has the next class: {next cohort} {next orientation} {next academy week} (“on <b>January 9th</b>”, or “in <b>January</b>” before its dates are in), {next academy week dates} {next academy week month}.</p>
  <p><b>Only sometimes:</b> {if next dates}…{else}…{end} (the next cohort’s Academy Week date is in).</p>
  <p><b>Formatting:</b> **bold**, [words](https://link), a blank line starts a new paragraph. The preview uses example dates.</p></details>`;
function inqForm(d, kind) {
  return `<div class="em-tpl-form">
      <button class="link em-back" data-act="emtBack">‹ All templates</button>
      <p class="muted small em-inq-note">${kind === 'followup' ? 'The draft the <b>Follow up</b> button on the Inquiries box makes for each person you pick: a reply in your last email thread with them (the subject is only used when there’s no earlier email). It goes in your Gmail Drafts.'
        : `The reply draft made for a new inquiry${kind === 'regular' ? ' about the soonest upcoming class' : ' while the current class still takes late starts (with the next class as the other option)'}. It goes in your Gmail Drafts to the person who asked.`}</p>
      <label class="field">Subject<input id="emt-subject" data-emtpl="subject" value="${esc(d.subject)}"></label>
      <div class="em-panes">
        <label class="field">Email text<textarea id="emt-body" data-emtpl="body" rows="22">${esc(d.body)}</textarea></label>
        <div class="field">Preview <span class="muted small">(example dates)</span>
          <div class="em-preview"><div id="emtPreview">${inqPreviewHtml(d, kind)}</div>${EM_SIG}</div></div>
      </div>
      ${INQ_HELP}
    </div>`;
}
function emailTplModal() {
  const ed = S.emailTplEd, list = emailTemplates({ all: true });
  const d = ed.draft, ik = inqKind(ed.sel);
  const sample = ed.as === 'group' ? null : emPersonBySid(ed.as) || emPeople()[0] || null;
  const prev = d && !ik ? emFill(d, sample, !sample) : null;
  const opt = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('');
  const days = d && d.when ? Number(d.when.days) || 0 : 0;
  const form = d && ik ? inqForm(d, ik) : d ? `<div class="em-tpl-form">
      <button class="link em-back" data-act="emtBack">‹ All templates</button>
      <div class="em-tpl-row"><label class="field">Name<input id="emt-name" data-emtpl="name" value="${esc(d.name)}"></label>
        <label class="em-on">${circle(!d.off, 'data-emtpl="on" id="emt-on"')} Shows up in the Emails box</label></div>
      <label class="field">Subject<input id="emt-subject" data-emtpl="subject" value="${esc(d.subject)}"></label>
      <div class="em-tpl-row">
        <label class="field">When<select id="emt-from" data-emtpl="from">${opt(FROM, d.when.from)}</select></label>
        ${d.when.from === 'enroll' || d.when.from === 'manual' ? '' : `<label class="field em-days">Days<span><input id="emt-days" data-emtpl="days" type="number" min="0" value="${Math.abs(days)}" ${days === 0 ? 'hidden' : ''}>
          <select id="emt-dir" data-emtpl="dir"><option value="-1" ${days < 0 ? 'selected' : ''}>before</option><option value="0" ${days === 0 ? 'selected' : ''}>day of</option><option value="1" ${days > 0 ? 'selected' : ''}>after</option></select></span></label>`}
        <label class="field">Who<select id="emt-who" data-emtpl="who">${opt(WHO, d.who)}</select></label>
      </div>
      <div class="em-tpl-row"><div class="field">Sent as<div class="seg">
          <button class="${d.send === 'bcc' ? 'on' : ''}" data-act="emtSend" data-v="bcc">One email To: Nick, everyone in BCC</button>
          <button class="${d.send !== 'bcc' ? 'on' : ''}" data-act="emtSend" data-v="each">One per student</button></div></div>
        ${d.send !== 'bcc' ? `<label class="em-on">${circle(!!d.ccNick, 'data-emtpl="ccNick" id="emt-cc"')} CC Nick</label>` : ''}</div>
      <label class="field">Reminder for you <span class="small">(shows when you draft it; not in the email)</span><input id="emt-note" data-emtpl="note" value="${esc(d.note || '')}" placeholder="e.g. Attach the assessment sheet"></label>
      <div class="em-panes">
        <label class="field">Email text<textarea id="emt-body" data-emtpl="body" rows="22">${esc(d.body)}</textarea></label>
        <div class="field">Preview as <select id="emt-as" data-emtpl="as"><option value="group" ${ed.as === 'group' ? 'selected' : ''}>the group email</option>
          ${emPeople().map(p => `<option value="${p.sid}" ${sample && sample.sid === p.sid && ed.as !== 'group' ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
          <div class="em-preview"><div id="emtPreview"><p class="em-prev-subj">${esc(prev.subject)}</p>${emHtml(prev.body, { marks: true })}</div>${EM_SIG}</div></div>
      </div>
      ${EM_HELP}
    </div>` : '<p class="empty pad-top">Pick a template on the left.</p>';
  // On a narrow window the list and the editor take turns (ed.view: 'list' or 'edit').
  return `<div class="overlay" data-act="emtClose"><div class="modal em-tpl ${ed.view === 'edit' ? 'editing' : ''}" data-stop>
    <div class="modal-head"><h2>Email Templates</h2><button class="x big" data-act="emtClose" aria-label="Close">×</button></div>
    <div class="em-tpl-grid">
      <div class="em-tpl-list" data-keep-scroll="emTplList"><div class="em-tpl-order">${list.map(t => `<button class="em-pick ${ed.sel === t.id ? 'on' : ''} ${t.off ? 'off' : ''}" data-act="emtSel" data-id="${t.id}"><b>${esc(t.name)}</b><span>${esc(whenFull(t.when))}</span></button>`).join('')}</div>
        <button class="link em-new" data-act="emtNew">+ New template</button>
        <p class="mini-head em-inq-head">Inquiry replies</p>
        ${Object.entries(INQ_KINDS).map(([k, l]) => `<button class="em-pick ${ed.sel === 'inq:' + k ? 'on' : ''}" data-act="emtSel" data-id="inq:${k}"><b>${l}</b><span>${k === 'followup' ? 'Follow up button' : 'reply draft'}${(S.inqTpls || {})[k] ? ' · edited' : ''}</span></button>`).join('')}</div>
      <div class="modal-body" data-keep-scroll="emTpl">${form}</div>
    </div>
    <div class="modal-foot">${d && ((tplById(ed.sel) && tplById(ed.sel).isDefault && S.emailTpls[ed.sel]) || (ik && (S.inqTpls || {})[ik])) ? '<button class="link" data-act="emtReset">Back to the original</button>' : ''}
      ${d && tplById(ed.sel) && !tplById(ed.sel).isDefault ? '<button class="link" data-act="emtDel">Delete this template</button>' : ''}
      <span class="muted small">${ed.dirty ? 'Not saved yet.' : 'Changes apply to drafts made from now on.'}</span>
      <button class="btn primary" data-act="emtSave" ${ed.dirty ? '' : 'disabled'}>Save</button></div>
  </div></div>`;
}
const NEW_TPL = { name: 'New email', subject: '', body: 'Hi {first name}!\n\n', when: { from: 'manual', days: 0 }, who: 'pick', send: 'each' };
const emtCopy = t => t ? { name: t.name, subject: t.subject, body: t.body, when: { ...t.when }, who: t.who, send: t.send, ccNick: !!t.ccNick, note: t.note || '', off: !!t.off } : null;

/* ---------- Doing things ---------- */
// Once per cohort: everyone already on the roster counts as welcomed, and anything due before
// today was handled by hand, so the box starts with only what's ahead.
async function emailInit() {
  const key = S.cohortKey;
  if (!S.sheet || (S.cohortDoc && S.cohortDoc.emailsStart)) return;
  try {
    if (!(await Store.claim('cohorts/' + key, 'emailsInit')) || key !== S.cohortKey) return;
    await Store.quiet.set('cohorts/' + key, { emailsStart: todayIso() });
    await Promise.all(S.sheet.students.map(s => Store.quiet.set('cohorts/' + key + '/students/' + slug(s.name), { sent: { welcome: 'before' } })));
  } catch (e) { console.warn('Emails not set up yet:', e.message); }
}

// Gives each student without one the next unused code (checked on the server, so two computers can't give out the same one).
async function claimBookCode(p) {
  if (p.bookCode) return p.bookCode;
  for (const c of freeCodes()) {
    if (await Store.claimValue('bookCodes/' + c.id, 'sid', p.sid)) {
      await Store.set('bookCodes/' + c.id, { cohort: S.cohortKey, name: p.name, at: Date.now() });
      await Store.set(P('students/' + p.sid), { bookCode: c.code });
      return c.code;
    }
  }
  throw new Error('No unused book codes left. Add more in Settings → Book Codes.');
}

async function emCreate() {
  const ed = S.emailDraft, t = tplById(ed.tplId);
  if (!ed || ed.busy || !t) return;
  ed.busy = true; ed.err = ''; render();
  try {
    const drafts = emBuild(ed).filter(dr => dr.to); // anyone without an email in the sheet waits
    if (t.id === 'bookcode') { // the real codes, swapped in for the ones the preview showed
      for (const dr of drafts) {
        const p = dr.people[0], shown = p.code || p.bookCode, code = await claimBookCode(p);
        if (shown && shown !== code) { dr.body = dr.body.split(shown).join(code); dr.subject = dr.subject.split(shown).join(code); }
        p.bookCode = code;
      }
    }
    const out = drafts.map(dr => ({ to: dr.to, cc: dr.cc, bcc: dr.bcc, subject: dr.subject, html: emHtml(dr.body), text: emPlain(dr.body) }));
    let warn = '';
    for (let i = 0; i < out.length; i += 20) { const res = await Sheets.createDrafts(out.slice(i, i + 20)); if (res && res.warning) warn = res.warning; }
    const day = todayIso(), sids = drafts.flatMap(dr => dr.people.filter(p => validEmail(p.email)).map(p => p.sid));
    // A Welcome (or this CPR update) that had the CPR date and time in it: no CPR follow-up needed for them.
    const cprFull = isIsoDate(cohortInfo().cpr) && !!courseExtra().cprTime && (t.id === 'welcome' || t.id === 'cpr-update');
    await Promise.all(sids.map(sid => Store.set(P('students/' + sid), { sent: { [t.id]: day }, ...(cprFull ? { cprTold: true } : {}) })));
    const names = drafts.flatMap(dr => dr.people.filter(p => validEmail(p.email)).map(p => p.name));
    await Store.add(P('emailLog'), { tpl: t.id, name: t.name, date: ed.date || day, at: Date.now(), names, count: names.length, by: (S.user && S.user.email) || '' });
    S.emailDraft = null;
    Object.keys(S.drafts).forEach(k => { if (k.startsWith('eml-')) delete S.drafts[k]; });
    toast(out.length === 1 ? 'The draft is in your Gmail Drafts.' : out.length + ' drafts are in your Gmail Drafts.');
    if (warn) alert(warn);
  } catch (err) {
    ed.busy = false; ed.err = err.message;
  }
  render();
}

async function emailAct(a, el, e) {
  const d = el.dataset || {};
  switch (a) {
    case 'emSkip': {
      const r = emailRows().find(x => x.key === d.row);
      if (!r || !confirm(`${r.tpl.name}${r.date ? ' (' + monthDay(r.date) + ')' : ''} isn't needed for ${S.cohortKey}?\n\nIt comes off the Emails box and won't come back for this cohort.`)) return true;
      await Store.set('cohorts/' + S.cohortKey, { emailSkip: { [d.row]: true } }); return true;
    }
    case 'emSkipOne': { // one student's email (e.g. you sent them your own combined one): marked as handled for them only
      const r = emailRows().find(x => x.key === d.row), p = r && emPersonBySid(r.sids[0]);
      if (!r || !p || !confirm(`${r.tpl.name} isn't needed for ${p.name}?\n\nIt comes off the Emails box for them (only them).`)) return true;
      await Store.set(P('students/' + p.sid), { sent: { [r.tpl.id]: 'skipped' } }); render(); return true;
    }
    case 'emailDoneToggle': e && e.preventDefault(); S.emailDoneOpen = !S.emailDoneOpen; render(); return true;
    case 'emDraft': {
      const r = emailRows().find(x => x.key === d.row);
      if (!r) { render(); return true; }
      if (r.pick) { S.emailPick = { tplId: r.tpl.id, sids: r.tpl.who === 'check' ? emPeople().map(p => p.sid) : r.tpl.who === 'retake' ? emPeople().filter(failedFinal).map(p => p.sid) : [], date: r.date }; render(); return true; }
      S.emailDraft = { tplId: r.tpl.id, sids: r.sids, date: r.date, custom: r.custom, idx: 0, edits: {} };
      emLateDrafts(); render(); emSignLinks(); return true;
    }
    case 'emDraftClose':
      if (S.emailDraft && S.emailDraft.busy) return true;
      if (S.emailDraft && Object.keys(S.emailDraft.edits).length && !confirm('Close without making the draft? Your changes to the email will be lost.')) return true;
      S.emailDraft = null; render(); return true;
    case 'emIdx': { const ed = S.emailDraft; ed.idx = Math.max(0, (ed.idx || 0) + Number(d.dir)); render(); return true; }
    case 'emUndo': delete S.emailDraft.edits[d.key]; render(); return true;
    case 'emCreate': await emCreate(); return true;
    case 'emLateSave': {
      const date = S.drafts['eml-date-' + d.sid], time = String(S.drafts['eml-time-' + d.sid] || '').trim();
      if (!isIsoDate(date) || !time) { toast('Pick their orientation date and type the time.'); return true; }
      await Store.set(P('students/' + d.sid), { late: { date, time } });
      toast('Saved. Their emails and payment dates follow ' + monthDay(date) + '.'); render(); return true;
    }

    case 'emPickOpen': S.emailPick = { tplId: null, sids: [] }; render(); return true;
    case 'emPickClose': S.emailPick = null; render(); return true;
    case 'emPickTpl': {
      const t = d.id && tplById(d.id);
      // Starts with whoever the template is usually for (nobody for "students you pick").
      S.emailPick = { tplId: d.id || null, sids: t ? emPeople().filter(p => whoFits(t, p) && !p.sent[t.id]).map(p => p.sid) : [] };
      render(); return true;
    }
    case 'emPickSid': { const pk = S.emailPick; pk.sids = pk.sids.includes(d.sid) ? pk.sids.filter(x => x !== d.sid) : [...pk.sids, d.sid]; render(); return true; }
    case 'emPickAll': S.emailPick.sids = d.v === '1' ? emPeople().map(p => p.sid) : []; render(); return true;
    case 'emPickGo': {
      const pk = S.emailPick;
      S.emailDraft = { tplId: pk.tplId, sids: [...pk.sids], date: pk.date || '', custom: false, idx: 0, edits: {} };
      S.emailPick = null; emLateDrafts(); render(); emSignLinks(); return true;
    }

    case 'emStuOpen': S.view = 'students'; pref('view', 'students'); S.stuMode = 'roster'; setEnrollOpen(true); S.emailStu = null; render(); window.scrollTo(0, 0); return true; // (the Roster with Enrollment open)
    case 'emLateOpen': case 'emExtOpen': {
      const p = emPersonBySid(d.sid), late = (S.studentsDoc[d.sid] || {}).late || {};
      S.drafts['ems-date-' + d.sid] = isIsoDate(late.date) ? late.date : '';
      S.drafts['ems-time-' + d.sid] = late.time || '';
      // Enrolled late, or an original student on a make-up orientation (missed theirs: Absent on its roster).
      S.drafts['ems-kind-' + d.sid] = isIsoDate(late.date) ? (late.makeup ? 'makeup' : 'late') : p && !p.needsLate ? 'makeup' : 'late';
      S.drafts['ems-next-' + d.sid] = p.next || '';
      S.drafts['ems-final-' + d.sid] = p.final || '';
      const dc = (S.studentsDoc[d.sid] || {}).discount;
      S.drafts['ems-dkind-' + d.sid] = dc && Number(dc.value) > 0 ? dc.kind : 'none';
      S.drafts['ems-dval-' + d.sid] = dc && dc.value ? String(dc.value) : '';
      S.drafts['ems-dtui-' + d.sid] = dc && dc.tuition ? String(dc.tuition) : String(TUITION_DEFAULT);
      S.drafts['ems-dnote-' + d.sid] = (dc && dc.note) || '';
      S.emailStu = { sid: d.sid, kind: a === 'emLateOpen' ? 'late' : 'ext' }; render(); return true;
    }
    case 'emStuEditClose': emStuDone(S.emailStu.sid); render(); return true;
    case 'emLateSave2': {
      const date = S.drafts['ems-date-' + d.sid], time = String(S.drafts['ems-time-' + d.sid] || '').trim();
      if (!isIsoDate(date) || !time) { toast('Pick their orientation date and type the time.'); return true; }
      const makeup = S.drafts['ems-kind-' + d.sid] === 'makeup';
      await emSaveStudent(d.sid, { late: { date, time, makeup } });
      emStuDone(d.sid); toast(makeup ? 'Saved. Their orientation emails and roster follow ' + monthDay(date) + '; payments stay on the cohort’s dates.' : 'Saved. Their emails and payment dates follow ' + monthDay(date) + '.'); render(); return true;
    }
    case 'emLateKind': S.drafts['ems-kind-' + d.sid] = d.v; render(); return true;
    case 'emLateClear':
      if (!confirm('Put them back on the cohort’s orientation and payment dates?')) return true;
      await emSaveStudent(d.sid, { late: null }); emStuDone(d.sid); toast('Back on the cohort’s dates.'); render(); return true;
    case 'emExtSave': {
      const late = (S.studentsDoc[d.sid] || {}).late || {}, due = usualDue(late.makeup ? '' : late.date);
      const next = S.drafts['ems-next-' + d.sid], fin = S.drafts['ems-final-' + d.sid];
      // The usual date isn't an extension, so it isn't saved as one.
      const dc = emDiscDraft(d.sid);
      if (dc && !discOff(dc)) { toast('Type the discount amount (or pick None).'); return true; }
      await emSaveStudent(d.sid, { payDates: { next: isIsoDate(next) && next !== due.next ? next : null, final: isIsoDate(fin) && fin !== due.final ? fin : null }, discount: dc });
      emStuDone(d.sid); toast(dc ? `Saved. Their installments are ${usd(installmentFor() - discOff(dc))} each.` : 'Saved.'); render(); return true;
    }
    case 'emDiscKind': { // switching kind starts the amount fresh (or back to what's saved for that kind)
      const dc = (S.studentsDoc[d.sid] || {}).discount;
      if (S.drafts['ems-dkind-' + d.sid] !== d.v) S.drafts['ems-dval-' + d.sid] = dc && dc.kind === d.v ? String(dc.value || '') : '';
      S.drafts['ems-dkind-' + d.sid] = d.v;
      render(); return true;
    }
    case 'emExtClear':
      await emSaveStudent(d.sid, { payDates: { next: null, final: null } }); emStuDone(d.sid); toast('Back on the usual dates.'); render(); return true;

    case 'bookCodesOpen': S.bookCodesOpen = true; S.menuOpen = false; render(); return true;
    case 'bookCodesClose': S.bookCodesOpen = false; render(); return true;
    case 'bookCodesAdd': {
      const have = new Set((S.bookCodes || []).map(c => String(c.code)));
      const codes = String(S.drafts.bcPaste || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean).filter((x, i, arr) => arr.indexOf(x) === i);
      const fresh = codes.filter(x => !have.has(x));
      if (!codes.length) { toast('Paste the codes in first.'); return true; }
      const now = Date.now();
      await Promise.all(fresh.map((code, i) => Store.set('bookCodes/' + code.replace(/[^\w-]/g, '_'), { code, added: now, order: now + i, sid: null }, false)));
      S.drafts.bcPaste = '';
      toast(!fresh.length ? (codes.length === 1 ? 'That code is' : 'Those codes are') + ' already in the list.'
        : fresh.length + ' code' + (fresh.length === 1 ? '' : 's') + ' added' + (codes.length > fresh.length ? ` (${codes.length - fresh.length} already in the list)` : '') + '.');
      render(); return true;
    }
    case 'bookCodeDel': {
      const c = (S.bookCodes || []).find(x => x.id === d.id);
      if (!c || c.sid || !confirm('Remove code ' + c.code + '? (Only for a typo: an unused code is never given to anyone once removed.)')) return true;
      await Store.del('bookCodes/' + c.id); return true;
    }

    case 'emtOpen': {
      const first = emailTemplates({ all: true })[0];
      S.emailTplEd = { sel: first.id, draft: emtCopy(first), dirty: false, as: first.send === 'bcc' ? 'group' : (emPeople()[0] || {}).sid || 'group', view: 'list' };
      S.menuOpen = false; render(); return true;
    }
    case 'emtClose':
      if (S.emailTplEd.dirty && !confirm('Close without saving your changes?')) return true;
      S.emailTplEd = null; render(); return true;
    case 'emtSel': {
      const ed = S.emailTplEd;
      if (ed.dirty && ed.sel !== d.id && !confirm('Switch templates without saving your changes?')) return true;
      if (inqKind(d.id)) { Object.assign(ed, { sel: d.id, draft: { ...inqTpl(inqKind(d.id)) }, dirty: false, view: 'edit' }); render(); return true; }
      const t = tplById(d.id);
      Object.assign(ed, { sel: d.id, draft: emtCopy(t), dirty: false, view: 'edit', as: t.send === 'bcc' ? 'group' : (emPeople()[0] || {}).sid || 'group' });
      render(); return true;
    }
    case 'emtBack': S.emailTplEd.view = 'list'; render(); return true;
    case 'emtSend': S.emailTplEd.draft.send = d.v; S.emailTplEd.dirty = true; render(); return true;
    case 'emtNew': {
      const ed = S.emailTplEd;
      if (ed.dirty && !confirm('Start a new template without saving your changes?')) return true;
      const id = 'custom-' + Store.newId(), fresh = emtCopy(NEW_TPL);
      await Store.set('emailTemplates/' + id, fresh, false);
      Object.assign(ed, { sel: id, draft: emtCopy(NEW_TPL), dirty: false, view: 'edit', as: (emPeople()[0] || {}).sid || 'group' });
      render(); return true;
    }
    case 'emtSave': {
      const ed = S.emailTplEd, dr = ed.draft;
      if (inqKind(ed.sel)) { // an inquiry reply: the Admin Apps Script reads it for the next draft
        if (!String(dr.body || '').trim()) { toast('The email text is empty.'); return true; }
        await Store.set('inquiryReplies/' + inqKind(ed.sel), { subject: String(dr.subject || '').trim(), body: dr.body }, false);
        ed.dirty = false; toast('Saved. New inquiry replies use it.'); render(); return true;
      }
      if (!dr.name.trim()) { toast('Give it a name.'); return true; }
      await Store.set('emailTemplates/' + ed.sel, { ...dr, name: dr.name.trim(), when: { ...dr.when, from: dr.when.from, days: Number(dr.when.days) || 0 } }, false); // (keeps a time of day)
      ed.dirty = false; toast('Template saved.'); render(); return true;
    }
    case 'emtReset': {
      const ed = S.emailTplEd;
      if (!confirm('Put this template back the way it started? Your changes to it will be gone.')) return true;
      if (inqKind(ed.sel)) { await Store.del('inquiryReplies/' + inqKind(ed.sel)); Object.assign(ed, { draft: { ...DEFAULTS.inquiryReplies[inqKind(ed.sel)] }, dirty: false }); render(); return true; }
      await Store.del('emailTemplates/' + ed.sel);
      const t = DEFAULTS.emailTemplates.find(x => x.id === ed.sel);
      Object.assign(ed, { draft: emtCopy({ ...t, when: { ...t.when } }), dirty: false });
      render(); return true;
    }
    case 'emtDel': {
      const ed = S.emailTplEd;
      if (!confirm('Delete this template?')) return true;
      await Store.del('emailTemplates/' + ed.sel);
      const first = DEFAULTS.emailTemplates[0];
      Object.assign(ed, { sel: first.id, draft: emtCopy(tplById(first.id)), dirty: false });
      render(); return true;
    }
  }
  return false;
}
// A draft that can carry {sign link}: each student who hasn't signed their orientation roster gets their own
// private link (roster.js; only Test cohorts until December).
async function emSignLinks() {
  const ed = S.emailDraft, t = ed && tplById(ed.tplId);
  if (!t || !signingOn() || !/\{sign link\}/i.test(t.body + t.subject)) return;
  const people = ed.sids.map(emPersonBySid).filter(p => p && !p.orientRoster && isIsoDate(p.orient));
  if (!people.length) return;
  ed.linksBusy = true; ed.linksErr = ''; render();
  try {
    const links = {};
    for (const d of [...new Set(people.map(p => p.orient))]) {
      const r = rosterFor(d); if (!r) continue;
      Object.assign(links, await signLinksFor(r, people.filter(p => p.orient === d)));
    }
    if (S.emailDraft === ed) ed.links = links;
  } catch (e) { ed.linksErr = e.message + (/unknown request/i.test(e.message) ? ' (the Admin Apps Script needs its new version deployed)' : ''); }
  ed.linksBusy = false; render();
}

// The late-enrollee date/time boxes in the draft pop-up start from whatever's saved.
function emLateDrafts() {
  (S.emailDraft ? S.emailDraft.sids : []).forEach(sid => {
    const late = (S.studentsDoc[sid] || {}).late || {};
    if (S.drafts['eml-date-' + sid] === undefined && isIsoDate(late.date)) S.drafts['eml-date-' + sid] = late.date;
    if (S.drafts['eml-time-' + sid] === undefined && late.time) S.drafts['eml-time-' + sid] = late.time;
  });
}

// Typing in the draft pop-up or the template editor (called from app.js's input listener).
let emRedraw = 0;
function emailInput(t) {
  if (t.dataset.disc) { // Payments pop-up: the "what they'll pay" line follows the typing
    S.drafts[t.dataset.draft] = t.value;
    const el = document.getElementById('discPreview'); if (el) el.innerHTML = emDiscPreview(t.dataset.disc);
    return true;
  }
  if (t.dataset.emedit && S.emailDraft) {
    const ed = S.emailDraft, key = t.dataset.key;
    const dr = emBuild(ed).find(x => x.key === key); if (!dr) return true;
    const cur = ed.edits[key] || {};
    ed.edits[key] = { ...cur, [t.dataset.emedit]: t.value };
    if (cur.body == null && t.dataset.emedit === 'subject') ed.edits[key].body = dr.body; // keep the text as shown
    if (cur.subject == null && t.dataset.emedit === 'body') ed.edits[key].subject = dr.subject;
    const prev = document.getElementById('emPreview');
    if (prev && t.dataset.emedit === 'body') prev.innerHTML = emHtml(t.value, { marks: true });
    clearTimeout(emRedraw); emRedraw = setTimeout(render, 350); // the Create button and notes catch up after a pause
    return true;
  }
  if (t.dataset.emtpl && S.emailTplEd) {
    const ed = S.emailTplEd, dr = ed.draft, f = t.dataset.emtpl;
    if (f === 'as') { ed.as = t.value; render(); return true; }
    if (f === 'on') dr.off = !t.checked;
    else if (f === 'ccNick') dr.ccNick = t.checked;
    else if (f === 'from') { dr.when.from = t.value; if (t.value === 'enroll' || t.value === 'manual') dr.when.days = 0; else if (!dr.when.days) dr.when.days = -1; }
    else if (f === 'days' || f === 'dir') {
      // (the number box is hidden on "day of": switching to before/after starts it at 1)
      const dir = Number((document.getElementById('emt-dir') || {}).value), n = Math.abs(Number((document.getElementById('emt-days') || {}).value) || 0) || (dir ? 1 : 0);
      dr.when.days = dir < 0 ? -n : dir > 0 ? n : 0;
    } else dr[f] = t.value;
    ed.dirty = true;
    if ((f === 'body' || f === 'subject') && inqKind(ed.sel)) {
      const box = document.getElementById('emtPreview'); if (box) box.innerHTML = inqPreviewHtml(dr, inqKind(ed.sel));
      const foot = document.querySelector('.em-tpl .modal-foot .btn.primary'); if (foot) foot.disabled = false;
    } else if (f === 'body' || f === 'subject') {
      const sample = ed.as === 'group' ? null : emPersonBySid(ed.as) || emPeople()[0] || null;
      const p = emFill(dr, sample, !sample), box = document.getElementById('emtPreview');
      if (box) box.innerHTML = `<p class="em-prev-subj">${esc(p.subject)}</p>${emHtml(p.body, { marks: true })}`;
      const foot = document.querySelector('.em-tpl .modal-foot .btn.primary'); if (foot) foot.disabled = false;
    } else render();
    return true;
  }
  return false;
}

// Escape closes the top email pop-up (true when it did).
function emailEscape() {
  if (S.emailDraft) {
    const ed = S.emailDraft;
    if (!ed.busy && (!Object.keys(ed.edits).length || confirm('Close without making the draft? Your changes to the email will be lost.'))) S.emailDraft = null;
    return true;
  }
  if (S.emailPick) { S.emailPick = null; return true; }
  if (S.emailTplEd) { if (!S.emailTplEd.dirty || confirm('Close without saving your changes?')) S.emailTplEd = null; return true; }
  if (S.bookCodesOpen) { S.bookCodesOpen = false; return true; }
  if (S.emailStu) { emStuDone(S.emailStu.sid); return true; }
  return false;
}
function emailModals() {
  return (S.emailStu ? emStuEditModal() : '') + (S.emailPick ? emailPickModal() : '') + (S.emailDraft ? emailDraftModal() : '')
    + (S.emailTplEd ? emailTplModal() : '') + (S.bookCodesOpen ? bookCodesModal() : '');
}

/* ---------- Email Templates: drag a template up or down the list (no handle) ----------
   Mouse: press and move a few pixels (a plain click still opens it). Finger: press and hold, then drag (so the list
   still scrolls). The order saves to meta/settings.emailTplOrder and is the order everywhere (same-day emails too). */
(() => {
  let drag = null, eat = false;
  const finish = async () => {
    const d = drag; drag = null;
    clearTimeout(d.timer);
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
    document.removeEventListener('touchmove', noScroll);
    if (!d.on) return;
    d.btn.classList.remove('moving'); d.list.classList.remove('dragging');
    eat = true; setTimeout(() => { eat = false; }, 0); // (the click that ends a drag doesn't open the template)
    const ids = [...d.list.querySelectorAll('[data-id]')].map(b => b.dataset.id);
    S.dragging = null;
    if (ids.join() === d.was.join()) { render(); return; }
    S.settings = { ...(S.settings || {}), emailTplOrder: ids }; render();
    try { await Store.set('meta/settings', { emailTplOrder: ids }); } catch (err) { toast('Couldn’t save the order: ' + err.message); }
  };
  const start = () => { drag.on = true; S.dragging = { type: 'emtpl' }; drag.btn.classList.add('moving'); drag.list.classList.add('dragging'); };
  const move = ev => {
    if (!drag) return;
    if (!drag.on) {
      const far = Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 6;
      if (!far) return;
      if (drag.touch) { finish(); return; } // (moved before the hold: that's a scroll)
      start();
    }
    const list = drag.list, btn = drag.btn;
    const after = [...list.children].find(c => c !== btn && ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    if (after) { if (after !== btn.nextSibling) list.insertBefore(btn, after); } else if (list.lastElementChild !== btn) list.appendChild(btn);
  };
  const up = () => { if (drag) finish(); };
  const noScroll = ev => { if (drag && drag.on) ev.preventDefault(); };
  document.addEventListener('pointerdown', e => {
    const btn = e.target.closest && e.target.closest('.em-tpl-order > .em-pick');
    if (!btn || drag || e.button > 0) return;
    const list = btn.parentElement, touch = e.pointerType !== 'mouse';
    drag = { btn, list, touch, x: e.clientX, y: e.clientY, on: false, was: [...list.querySelectorAll('[data-id]')].map(b => b.dataset.id) };
    if (touch) drag.timer = setTimeout(() => { if (drag && !drag.on) start(); }, 350);
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    document.addEventListener('touchmove', noScroll, { passive: false });
  });
  document.addEventListener('click', e => { if (eat) { e.stopPropagation(); e.preventDefault(); eat = false; } }, true);
})();

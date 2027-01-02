/* CEU scans (Finalize → Final Steps → "Scan instructor CEUs", Jan 2027). Staff get VAOEMS CE hours for what they taught
   during Academy Week; Bella enters them in VAOEMS's CEScanner app (a script does it from the "Ready to Scan" file).
     The course PDF: VAOEMS's "Course Approval" PDF for the class (page 1 has the Course Number; the Sub-Topic List pages have one
       row per QR code: a 5-digit code, its subject, 1.0 hour). A subject can have several copies (Vitals 1, Vitals 2…). A QR code
       reads as the course number + the code ("00037" + "40020" = "0003740020"), so we only keep the text list and redraw them.
     Who taught what: each day's Station Content instructors (Schedule page), Days 1–4. No hours for the psychomotor exam (Day 5).
     Rules (VAOEMS): each copy of a subject's QR goes to ONE person per day (it resets the next day); a person's hours for the day
       (the schedule's first start to last end, 0800–1700 = 9) are split evenly across the subjects they taught that day, rounded
       DOWN to the nearest .25 (CEScanner takes .25 steps). Only EMT (B + their VAOEMS number) and EC or EC precepting (F + the
       number) hours can be scanned, both entered in one pass; never Paramedic, Nurse, AEMT or EMR. People marked Non-provider, or
       Paramedic/Nurse with no EC box, aren't listed at all. CEU types come from the Staff page's person window (the number can
       also come from the Staff Portal's VAOEMS cert card).
     Signing in: CEScanner starts by scanning the program's EC (Education Coordinator) F number. The PDF's page 1 names the
       Coordinator (usually Nick, printed with his level letter, E201600733); the login uses the same digits with F.
     Entering them: "Ready to Scan" downloads the list; the tested script (CEU Scan/ceu-auto.zsh, outside this repo, Jan 1
       2027) types it into CEScanner, and the file's howTo has the steps. The `used` count below resets each day: the same
       person can get the same subject again on another day (Bella's rule, don't add limits).
   Saved: cohorts/{key}.ceu = { course, file, subjects: [{ c, s }], at, coord: 'digits from the PDF', ec: 'digits picked here', days: { n: { hours, off: { name: true }, add: { name: [topics] },
     swap: { 'name|subject': subject } } }, ready: { at, by, providers } }
   meta/ceuMap = { map: { 'station topic': [subjects] }, alias: { 'typed name': 'Staff Directory name' } } (kept for every cohort). */
const isCeuLine = t => /^scan instructor ceus?/i.test(String(t || '').trim());
const CEU_LEVELS = { A: 'EMR', B: 'EMT', C: 'AEMT', E: 'Paramedic' };
const JSBARCODE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jsbarcode/3.11.6/JsBarcode.all.min.js';
const JSBARCODE_SRI = 'sha512-k2wo/BkbloaRU7gc/RkCekHr4IOVe10kYxJ/Q8dRPl7u3YshAQmg3WfZtIcseEk+nGBdK03fHBeLgXTxRmWCLQ==';

const ceuDoc = () => (S.cohortDoc || {}).ceu || {};
const ceuDayDoc = n => ((ceuDoc().days || {})[n]) || {};
// VAOEMS types the same subject a few ways ("PATH:PATHOPHYSIOLOGY", "ASSESS; PRACTICAL…", "MULTI -SYSTEM"): one name each.
const ceuNorm = s => String(s || '').toUpperCase().replace(/\s*[:;]\s*/g, ': ').replace(/\s*-\s*/g, '-').replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim();
const ceuTopicKey = t => String(t || '').trim().toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ');
const ceuMapOf = () => (S.ceuMap && S.ceuMap.map) || {};
// Starting picks for the stations we use (Jan 1 2027, Bella OK'd). A station's own saved picks (even none) win over these.
const CEU_DEFAULT_MAP = {
  'pharmacology': ['PHARM: PRACTICAL MEDICATION ADMINISTRATION'],
  'airway': ['AWMR: PRACTICAL MANAGEMENT'],
  'vital signs practice & bleeding control intro': ['ASSESS: PRACTICAL MONITORING DEVICES', 'TRA: BLEEDING'],
  'spinal immobilization': ['TRA: HEAD, FACIAL, NECK AND SPINE TRAUMA'],
  'lifting/moving & traction splint intro': ['PREP: WORKFORCE SAFETY AND WELLNESS', 'TRA: ORTHOPEDIC TRAUMA'],
  'group review of patient assessment flow': ['ASSESS: PRACTICAL PATIENT ASSESSMENT'],
  'ob & delivery': ['SPP: OBSTETRICS'],
  '12 leads & bleeding control': ['MED: CARDIOVASCULAR', 'TRA: BLEEDING'],
  'splinting': ['TRA: ORTHOPEDIC TRAUMA'],
  'medical scenarios': ['MED: PRACTICAL ASSESSMENT'],
  'trauma scenarios': ['TRA: PRACTICAL'],
  'random skills - airway, traction splint, backboard, splinting': ['TRA: PRACTICAL'],
  'ob overview & random scenarios': ['SPP: OBSTETRICS', 'ASSESS: PRACTICAL PATIENT ASSESSMENT'],
  'cpr scenario': ['SHOCK & RESUSCITATION'],
  'medical scenarios (w/ real patient actor)': ['MED: PRACTICAL ASSESSMENT'],
  'remaining rote & summative skills (random skills & scenarios)': ['TRA: PRACTICAL', 'ASSESS: PRACTICAL PATIENT ASSESSMENT'],
};
const ceuTopicSubs = t => { const k = ceuTopicKey(t), m = ceuMapOf(); return (Array.isArray(m[k]) ? m[k] : CEU_DEFAULT_MAP[k] || []).filter(Boolean); };
const q4 = h => Math.floor(h * 4 + 1e-9) / 4;
const ceuHrs = h => String(Math.round(h * 100) / 100);

// This course's subjects: name → its copies in the PDF's order ([{ c, n }]).
function ceuSubjects() {
  const out = new Map();
  (ceuDoc().subjects || []).forEach(x => { const k = ceuNorm(x.s); if (!out.has(k)) out.set(k, []); out.get(k).push({ c: x.c, n: out.get(k).length + 1 }); });
  return out;
}
// The days that get hours: Day 1–4 (not the psychomotor exam).
const ceuDays = () => weekDays().filter(d => d.n >= 1 && d.n <= 5 && d.n !== EXAM_DAY);
// The day's CE hours from its schedule: the first block's start to the last one's end, minus the 1-hour lunch
// ("0800 – 0830" … "1600 – 1700" = 9 − 1 = 8).
function ceuSchedHours(n) {
  const mins = t => { const d = String(t).padStart(4, '0'); return +d.slice(0, 2) * 60 + +d.slice(2); };
  let lo = null, hi = null;
  schedFor(n).blocks.forEach(b => { const m = String(b.time || '').match(/(\d{3,4})\s*[–—-]\s*(\d{3,4})/); if (!m) return;
    const a = mins(m[1]), z = mins(m[2]); if (lo === null || a < lo) lo = a; if (hi === null || z > hi) hi = z; });
  return lo !== null && hi > lo ? { hours: Math.max(0.25, Math.round((hi - lo - 60) / 15) / 4), from: String(Math.floor(lo / 60)).padStart(2, '0') + String(lo % 60).padStart(2, '0'), to: String(Math.floor(hi / 60)).padStart(2, '0') + String(hi % 60).padStart(2, '0') } : null;
}
const ceuHours = n => { const h = ceuDayDoc(n).hours; return typeof h === 'number' ? h : ((ceuSchedHours(n) || {}).hours || 8); };

// Who taught what that day: each station's instructor(s) ("Nick Brown / Bella Brown" = both), plus anyone added here.
function ceuTaught(n) {
  const out = new Map(), add = (nm, t) => { nm = String(nm || '').trim(); if (!nm || !t) return; const l = out.get(nm) || []; if (!l.some(x => ceuTopicKey(x) === ceuTopicKey(t))) l.push(t); out.set(nm, l); };
  schedFor(n).stations.forEach(st => { const t = String(st.topic || '').trim(); if (t) String(st.instructor || '').split(/\s*(?:\/|&|,|\band\b)\s*/i).forEach(nm => add(nm, t)); });
  Object.entries(ceuDayDoc(n).add || {}).forEach(([nm, ts]) => (ts || []).forEach(t => add(nm, t)));
  return out;
}
// Bella and Nick aren't on the Staff Directory (they're not paid through it), so their certs live here (checked on VAOEMS's
// provider search Jan 1 2027; both are VAOEMS Education Coordinators).
const CEU_OWNERS = [{ name: 'Bella Brown', cert: { num: '201600639', type: 'emt', ec: true }, owner: true },
  { name: 'Nick Brown', cert: { num: '201600733', type: 'para', ec: true }, owner: true }];
const ceuPeople = () => [...((S.staffAll && S.staffAll.people) || []), ...CEU_OWNERS.filter(o => !((S.staffAll && S.staffAll.people) || []).some(p => sameStaff(p.name, o.name)))];
// A typed name → their Staff Directory person (same name, or the one picked for it here), or Bella / Nick.
function ceuPerson(typed) {
  const people = ceuPeople();
  const al = ((S.ceuMap && S.ceuMap.alias) || {})[ceuTopicKey(typed)];
  return people.find(p => sameStaff(p.name, typed)) || (al ? people.find(p => p.name === al) : null) || null;
}
// The EC who signs in to CEScanner: picked here, else the PDF's Coordinator, else Nick. Anyone with an EC (F) number can be picked.
const ceuEcOpts = () => ceuPeople().filter(p => p.cert && p.cert.num && p.cert.ec);
// Never scanned (not listed, not asked for a number): Non-provider, or Paramedic/Nurse (AEMT, EMR) without an EC box.
const ceuSkip = p => { const c = p && p.cert, t = ceuType(c); return !!c && (t === 'none' || (t === 'para' && !c.pre && !c.ec)); };
function ceuEc() {
  const doc = ceuDoc(), num = doc.ec || doc.coord || CEU_OWNERS[1].cert.num, p = ceuEcOpts().find(x => x.cert.num === num);
  return { num, name: p ? p.name : '', id: 'F' + num };
}
const ceuIds = p => { const c = p && p.cert; return c && c.num ? [...(ceuType(c) === 'emt' ? ['B' + c.num] : []), ...(c.pre || c.ec ? ['F' + c.num] : [])] : []; };

// The whole plan: one entry per person with their days, subjects (which copy) and hours.
function ceuPlan() {
  const doc = ceuDoc(), subs = ceuSubjects(), people = new Map(), shortages = [];
  ceuDays().forEach(d => {
    const dd = ceuDayDoc(d.n), hours = ceuHours(d.n), used = {};
    [...ceuTaught(d.n).entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([typed, topics]) => {
      const p = ceuPerson(typed), name = p ? p.name : typed;
      if (ceuSkip(p)) return;
      const e = people.get(name) || { name, typed, person: p, ids: ceuIds(p), days: [] };
      people.set(name, e);
      const off = !!(dd.off || {})[name];
      let names = [...new Set(topics.flatMap(ceuTopicSubs))];
      names = [...new Set(names.map(s => (dd.swap || {})[name + '|' + s] || s))];
      const each = names.length ? q4(hours / names.length) : 0;
      const rows = names.map(s => {
        const copies = subs.get(s) || [];
        let cp = null;
        if (!off && e.ids.length) { const i = used[s] || 0; used[s] = i + 1; cp = copies[i] || null; }
        if (!off && e.ids.length && copies.length && !cp) shortages.push({ n: d.n, name, s, of: copies.length });
        return { s, copy: cp ? cp.n : 0, of: copies.length, c: cp ? cp.c : '', qr: cp ? doc.course + cp.c : '', short: !!copies.length && !cp && !off && !!e.ids.length, missing: !copies.length };
      });
      e.days.push({ n: d.n, iso: d.iso, off, hours, each, topics, unmatched: topics.filter(t => !ceuTopicSubs(t).length), rows, added: Object.keys(dd.add || {}).includes(typed) });
    });
  });
  const list = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { list, shortages };
}
// What's ready to scan: people with IDs, days they signed, rows with a QR.
function ceuScanList(plan = ceuPlan()) {
  return plan.list.filter(p => p.ids.length).map(p => ({ name: p.name, ids: p.ids,
    days: p.days.filter(d => !d.off && d.rows.some(r => r.qr)).map(d => ({ day: d.n, date: d.iso, hoursEach: d.each,
      subjects: d.rows.filter(r => r.qr).map(r => ({ qr: r.qr, code: r.c, subject: r.s, copy: r.copy })) })) })).filter(p => p.days.length);
}

/* ---------- The window ---------- */
async function ceuOpen() {
  S.ceu = { busy: null, msg: null };
  if (!S.ceuMap) { try { S.ceuMap = (await Store.get('meta/ceuMap')) || {}; } catch { S.ceuMap = {}; } }
  if (staffReady() && !staffFresh.all) loadStaffAll();
  render();
}
function ceuModal() {
  const doc = ceuDoc(), subs = ceuSubjects(), busy = S.ceu.busy;
  const staffOk = !!(S.staffAll && S.staffAll.people);
  const plan = staffOk ? ceuPlan() : null, scan = plan ? ceuScanList(plan) : [];
  const topics = [];
  ceuDays().forEach(d => ceuTaught(d.n).forEach(ts => ts.forEach(t => { if (!topics.some(x => ceuTopicKey(x) === ceuTopicKey(t))) topics.push(t); })));
  const unmatched = topics.filter(t => !ceuTopicSubs(t).length);
  const subOpts = [...subs.entries()].map(([s, cs]) => `<option value="${esc(s)}">${esc(s)}${cs.length > 1 ? ` (${cs.length})` : ''}</option>`).join('');
  const chip = (t, s) => `<span class="ceu-chip ${subs.has(s) ? '' : 'gone'}" title="${subs.has(s) ? (subs.get(s).length + ' QR code' + (subs.get(s).length === 1 ? '' : 's') + ' in this course') : 'Not in this course’s PDF'}">${esc(s)}<button class="x" data-act="ceuUnmap" data-t="${esc(ceuTopicKey(t))}" data-s="${esc(s)}" aria-label="Remove">×</button></span>`;
  const scans = scan.reduce((n, p) => n + p.days.reduce((m, d) => m + d.subjects.length, 0), 0);

  const pdfCard = `<section class="ceu-card"><h3><span class="ceu-n">1</span>VAOEMS course PDF</h3>
    <div class="ceu-pdf-line">${doc.course ? `<p>Course <b>${esc(doc.course)}</b> · ${(doc.subjects || []).length} QR codes · ${subs.size} subjects <span class="muted small">(${esc(doc.file || '')})</span></p>` : '<p class="muted">The class’s Course Approval PDF from VAOEMS (the one with a QR code for each sub-topic).</p>'}
    <label class="btn tiny ${doc.course ? '' : 'primary'}">${busy === 'pdf' ? 'Reading…' : doc.course ? 'Replace PDF' : '+ Upload PDF'}<input type="file" id="ceu-pdf" accept="application/pdf" hidden ${busy ? 'disabled' : ''}></label></div>
    ${doc.course ? (() => { const ec = ceuEc(), opts = ceuEcOpts();
      return `<p class="ceu-ec"><label>EC (scans in first) <select data-ceu-ec aria-label="EC who signs in to CEScanner">
        ${opts.some(p => p.cert.num === ec.num) ? '' : `<option value="${esc(ec.num)}" selected>${esc(ec.id)} (from the PDF)</option>`}
        ${opts.map(p => `<option value="${esc(p.cert.num)}" ${p.cert.num === ec.num ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <span class="muted small">signs in with ${esc(ec.id)}</span></p>`; })() : ''}</section>`;

  const mapCard = `<section class="ceu-card"><h3><span class="ceu-n">2</span>Stations → VAOEMS subjects <span class="muted small">remembered for every class</span></h3>
    ${!topics.length ? '<p class="empty">No station instructors on Days 1–4 yet (Schedule page → Station Content).</p>' : !doc.course ? '<p class="muted">Upload the PDF first.</p>'
      : `<ul class="ceu-map">${topics.map(t => `<li class="${ceuTopicSubs(t).length ? '' : 'need'}"><b>${esc(t)}</b>
        <span class="ceu-chips">${ceuTopicSubs(t).map(s => chip(t, s)).join('')}
        <select class="ceu-add" data-ceu-map="${esc(ceuTopicKey(t))}" aria-label="Add a VAOEMS subject"><option value="">${ceuTopicSubs(t).length ? '+ subject' : 'Pick a subject'}</option>${subOpts}</select></span></li>`).join('')}</ul>`}
    </section>`;

  const dayCards = !doc.course ? '' : !staffOk ? `<section class="ceu-card"><p class="loading">${S.staffAllErr ? 'Couldn’t load staff: ' + esc(S.staffAllErr) : 'Loading staff…'}</p></section>` : ceuDays().map(d => {
    const rows = plan.list.map(p => ({ p, day: p.days.find(x => x.n === d.n) })).filter(x => x.day);
    const sh = ceuSchedHours(d.n), dd = ceuDayDoc(d.n);
    const people = ceuPeople().filter(p => !p.inactive && !ceuSkip(p) && !rows.some(x => x.p.name === p.name));
    return `<section class="ceu-card ceu-day"><h3><span class="ceu-n">${d.n}</span>Day ${d.n}${d.iso ? ' · ' + esc(parseIso(d.iso).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' })) : ''}
      <label class="ceu-hours">Hours <input type="number" min="0.25" max="24" step="0.25" value="${ceuHrs(ceuHours(d.n))}" data-ceu-hours="${d.n}"></label>
      <span class="muted small">${typeof dd.hours === 'number' ? `changed <button class="link" data-act="ceuHoursReset" data-n="${d.n}">use the schedule’s</button>` : sh ? 'from the schedule ' + sh.from + '–' + sh.to + ', minus 1 hr lunch' : ''}</span></h3>
      ${rows.length ? `<ul class="ceu-people">${rows.map(({ p, day }) => ceuRow(p, day, d.n)).join('')}</ul>` : '<p class="empty">Nobody assigned to a station this day.</p>'}
      <div class="ceu-addp"><select data-ceu-addname="${d.n}" aria-label="Add someone"><option value="">+ Add additional provider</option>${people.map(p => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('')}</select>
        ${S.ceu.addFor && S.ceu.addFor.n === d.n ? `<select data-ceu-addtopic="${d.n}" aria-label="What they taught"><option value="">What did ${esc(S.ceu.addFor.name.split(' ')[0])} teach?</option>${topics.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}</select>` : ''}</div>
    </section>`;
  }).join('');

  const issues = [];
  if (plan) {
    if (unmatched.length) issues.push(`${unmatched.length} station${unmatched.length === 1 ? '' : 's'} not matched to a subject yet`);
    const noCert = plan.list.filter(p => p.person && !p.ids.length && p.days.some(d => !d.off));
    const unset = noCert.filter(p => !ceuType(p.person.cert)), needNum = noCert.filter(p => ceuType(p.person.cert));
    if (unset.length) issues.push('CEU type not marked yet (Staff page): ' + unset.map(p => esc(p.name)).join(', '));
    if (needNum.length) issues.push('No cert number yet (not scanned): ' + needNum.map(p => esc(p.name)).join(', '));
    const notStaff = plan.list.filter(p => !p.person && p.days.some(d => !d.off));
    if (notStaff.length) issues.push('Not on the Staff list: ' + notStaff.map(p => esc(p.name)).join(', '));
    if (plan.shortages.length) issues.push(plan.shortages.length + ' subject' + (plan.shortages.length === 1 ? ' is' : 's are') + ' out of QR copies (pick another subject on that row)');
  }
  const r = doc.ready;
  const readyCard = !doc.course || !plan ? '' : `<section class="ceu-card ceu-ready"><h3><span class="ceu-n">✓</span>Scan</h3>
    <p><b>${scan.length}</b> provider${scan.length === 1 ? '' : 's'} · <b>${scan.reduce((n, p) => n + p.days.length, 0)}</b> day entries · <b>${scans}</b> QR scans</p>
    ${issues.length ? `<ul class="ceu-issues">${issues.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}
    ${r ? `<p class="muted small">List made ${esc(monthDay(isoOf(new Date(r.at))))} by ${esc(r.by || '')}.</p>` : ''}
    ${S.ceu.msg ? `<div class="ceu-msg"><p class="small">Downloaded <b>${esc(S.ceu.msg.file)}</b>. Then:</p>
      <ol class="ceu-steps">
        <li>Open CEScanner and leave it on the sign-in screen.</li>
        <li><div class="ceu-msg-head"><p>Open Terminal (Cmd+Space, type Terminal), paste this and press Return. Hands off until it says Done; to stop it, click the Terminal window.</p>
          <button class="copy-btn" data-act="ceuCopy" data-what="cmd" title="Copy the command" aria-label="Copy the command">${COPY_ICON}</button></div>
          <div class="ceu-msg-text">${esc(S.ceu.msg.cmd)}</div></li>
        <li><div class="ceu-msg-head"><p>Paste this in a Claude chat so it checks every file:</p>
          <button class="copy-btn" data-act="ceuCopy" data-what="text" title="Copy the message" aria-label="Copy the message">${COPY_ICON}</button></div>
          <div class="ceu-msg-text">${esc(S.ceu.msg.text)}</div></li>
        <li>In CEScanner, click Upload File, then Upload, and log in to VAOEMS.</li>
      </ol></div>` : ''}
  </section>`;

  return `<div class="overlay" data-act="ceuClose"><div class="modal ceu-modal" data-stop>
    <div class="modal-head"><h2>CEU Scans <span class="muted small">${esc(cname())}</span></h2><button class="x big" data-act="ceuClose" aria-label="Close">×</button></div>
    <div class="modal-body">${pdfCard}${mapCard}${dayCards}${readyCard}</div>
    <div class="modal-foot"><button class="btn" data-act="ceuClose">Close</button>
      ${doc.course && plan ? `<button class="btn" data-act="ceuPrint" ${scan.length && !busy ? '' : 'disabled'} title="A printable sheet: each provider’s barcode, then each day’s QR codes one per row">${busy === 'print' ? 'Making it…' : 'Print QR sheet'}</button>
      <button class="btn primary" data-act="ceuReady" ${scan.length && !busy ? '' : 'disabled'} title="Downloads the list and shows the steps to scan it into CEScanner">Ready to Scan</button>` : ''}</div>
  </div></div>`;
}
// One person on one day: signed the roster (checkbox), their IDs, and each subject with its QR copy and hours.
function ceuRow(p, day, n) {
  const subs = ceuSubjects(), k = esc(p.name);
  const why = !p.person ? `<span class="ceu-warn">Not on the Staff list</span> <select data-ceu-alias="${esc(p.typed)}" aria-label="Who is this?"><option value="">Who is this?</option>${ceuPeople().map(x => `<option value="${esc(x.name)}">${esc(x.name)}</option>`).join('')}</select>`
    : !p.ids.length ? `<span class="ceu-warn">${ceuType(p.person.cert) ? 'No cert number yet' : 'CEU type not marked'}</span> <button class="link" data-act="ceuCert" data-name="${k}">${ceuType(p.person.cert) ? 'Add it' : 'Mark it'}</button>` : '';
  return `<li class="${day.off ? 'off' : ''}">
    <label class="ceu-who"><input type="checkbox" data-act="ceuOff" data-n="${n}" data-name="${k}" ${day.off ? '' : 'checked'} title="Signed that day’s roster"> <b>${esc(p.name)}</b></label>
    <span class="ceu-ids">${p.ids.map(esc).join(' · ') || why}${day.added ? ` <button class="link" data-act="ceuUnadd" data-n="${n}" data-name="${esc(p.typed)}">remove</button>` : ''}</span>
    <ul class="ceu-subs">${day.unmatched.map(t => `<li class="need">${esc(t)}: <span class="ceu-warn">not matched yet</span></li>`).join('')}
      ${day.rows.map(r => `<li><span>${esc(r.s)}</span>${r.missing ? ' <span class="ceu-warn">not in this course</span>'
        : r.short ? ` <span class="ceu-warn">out of copies (${r.of})</span> <select data-ceu-swap="${n}" data-name="${k}" data-s="${esc(r.s)}" aria-label="Use another subject"><option value="">Use instead…</option>${[...subs.keys()].map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select>`
        : r.copy ? ` <span class="muted small">copy ${r.copy}${r.of > 1 ? ' of ' + r.of : ''}</span>` : ''}
        ${!day.off && p.ids.length && !r.missing ? `<span class="ceu-h">${ceuHrs(day.each)} hrs</span>` : ''}</li>`).join('')}</ul>
  </li>`;
}

/* ---------- Reading the PDF ---------- */
// Page 1: "Course Number" then the number on the same line. Sub-Topic List pages: each line with a 5-digit code at the left,
// a subject, and its hours ("1.0").
async function ceuReadPdf(file) {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  let course = '', coord = '';
  const subjects = [];
  for (let pn = 1; pn <= pdf.numPages; pn++) {
    const items = (await (await pdf.getPage(pn)).getTextContent()).items.filter(i => String(i.str).trim())
      .map(i => ({ s: String(i.str).trim(), x: i.transform[4], y: Math.round(i.transform[5]) }));
    const lines = new Map();
    items.forEach(i => { const k = [...lines.keys()].find(y => Math.abs(y - i.y) <= 3); const key = k ?? i.y; if (!lines.has(key)) lines.set(key, []); lines.get(key).push(i); });
    let last = null; // (a long subject wraps onto the next line: "EOPS: MASS CASUALTY INCIDENTS DUE TO" / "TERRORISM AND DISASTER")
    [...lines.entries()].sort((a, b) => b[0] - a[0]).forEach(([y, l]) => {
      l.sort((a, b) => a.x - b.x);
      const ci = l.findIndex(i => /^course number$/i.test(i.s));
      if (!course && ci >= 0 && l[ci + 1] && /^\d{3,6}$/.test(l[ci + 1].s)) course = l[ci + 1].s;
      const oi = l.findIndex(i => /^coordinator$/i.test(i.s)), om = oi >= 0 && l[oi + 1] && l[oi + 1].s.match(/^[A-Z]?(\d{9})$/);
      if (!coord && om) coord = om[1];
      if (!/^\d{5}$/.test(l[0].s) || l[0].x > 90) {
        if (last && last.y - y < 30 && l.every(i => i.x > 150 && i.x < 380 && /[A-Za-z]/.test(i.s) && !/_{3}/.test(i.s))) { last.row.s = ceuNorm(last.row.s + ' ' + l.map(i => i.s).join(' ')); last.y = y; }
        else last = null;
        return;
      }
      const hrs = l.find(i => /^\d+(\.\d+)?$/.test(i.s) && i.x > 380), subj = l.filter(i => i !== l[0] && i !== hrs && /[A-Za-z]/.test(i.s)).map(i => i.s).join(' ');
      if (hrs && subj) { const row = { c: l[0].s, s: ceuNorm(subj) }; subjects.push(row); last = { row, y }; } else last = null;
    });
  }
  if (!course) throw new Error('Couldn’t find the Course Number on page 1. Is this the Course Approval PDF from VAOEMS?');
  if (!subjects.length) throw new Error('Couldn’t find the Sub-Topic List (the QR code rows) in that PDF.');
  return { course, subjects, coord };
}
async function ceuUpload(input) {
  const f = input.files[0]; input.value = '';
  if (!f || !S.cohortKey) return;
  S.ceu.busy = 'pdf'; render();
  try {
    const { course, subjects, coord } = await ceuReadPdf(f);
    await Store.set('cohorts/' + S.cohortKey, { ceu: { course, subjects, file: f.name, at: Date.now(), coord: coord || null, ec: null } });
    toast(`Read ${subjects.length} QR codes for course ${course}.`);
  } catch (e) { toast(e.message); }
  S.ceu.busy = null; render();
}

/* ---------- Ready to Scan / print ---------- */
// The Terminal command that runs the tested scan script (CEU Scan folder on Bella's Mac, outside this repo) on this list.
const ceuCmd = file => `zsh ~/Desktop/Projects/"Elevate EMS Admin/CEU Scan/ceu-auto.zsh" 1 999 ~/Downloads/"${file.replace(/(["\\$`])/g, '\\$1')}"`;
function ceuReadyFile() {
  const doc = ceuDoc(), scan = ceuScanList(), plan = ceuPlan();
  return { what: 'VAOEMS CEU scans for CEScanner', cohort: cname(), cohortKey: S.cohortKey, courseNumber: doc.course, made: new Date().toISOString(), by: meName(),
    login: (() => { const ec = ceuEc(); return { name: ec.name, id: ec.id }; })(),
    howTo: `Tested Jan 1 2027 (Fall 2026: 10 provider-days, all correct). 1) Bella runs this in Terminal with CEScanner open on its sign-in screen or Main Menu, then keeps hands off until it says Done: zsh ~/Desktop/Projects/"Elevate EMS Admin/CEU Scan/ceu-auto.zsh" 1 999 ~/Downloads/"CEU scan - ${cname()}.json". The script signs in with login.id and, for each provider-day: Scan CE, subject QRs, CE Hours dropdown per row = hoursEach (clicks only; typed digits trip the scanner), Next, Change Date = date, then the ids, close the Last Scanned popup, Finish Scan, Yes. It restarts CEScanner before any day that repeats a subject since sign-in (the "Topic number already scanned!" popup can swallow a scan). Files wait in ~/CEScanner/data. 2) Claude opens CEScanner > Upload File > each file's Review and checks ids, subjects, hours and date against this list; never click Upload. 3) Bella uploads. Rule: each subject QR copy goes to ONE provider per day and resets every day, so the same provider may get the same subject on another day. Claude's computer use can't type into CEScanner (clicks work), so only the script types.`,
    providers: scan,
    notScanned: plan.list.filter(p => !p.ids.length && p.days.some(d => !d.off)).map(p => ({ name: p.name, why: !p.person ? 'not on the Staff list' : !ceuType(p.person.cert) ? 'CEU type not marked' : 'cert number not entered' })),
    shortages: plan.shortages };
}
async function ceuReady() {
  const data = ceuReadyFile(), file = `CEU scan - ${cname()}.json`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = file;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  await Store.set('cohorts/' + S.cohortKey, { ceu: { ready: { at: Date.now(), by: meName(), providers: data.providers.length } } });
  S.ceu.msg = { file, cmd: ceuCmd(file),
    text: `The ${cname()} CEU scans are done in CEScanner. The list is in my Downloads folder: "${file}". Review every file on CEScanner's Upload screen against it (ids, subjects, hours, dates). Don't upload; I do that.` };
  render();
}
let jsbLoading;
function loadJsBarcode() {
  if (window.JsBarcode) return Promise.resolve();
  return jsbLoading || (jsbLoading = new Promise((ok, fail) => {
    const sc = document.createElement('script'); sc.src = JSBARCODE_URL; sc.integrity = JSBARCODE_SRI; sc.crossOrigin = 'anonymous';
    sc.onload = ok; sc.onerror = () => { jsbLoading = null; fail(new Error('Couldn’t load the barcode maker.')); };
    document.head.appendChild(sc);
  }));
}
// A printable sheet (the backup to Claude): each provider's barcode(s), then each day: the date to pick, one QR per row, hours.
async function ceuPrint() {
  const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to print the sheet.'); return; }
  S.ceu.busy = 'print'; render();
  try {
    await Promise.all([loadQr(), loadJsBarcode()]);
    const scan = ceuScanList(), box = document.createElement('div');
    const qr = text => { box.innerHTML = ''; new QRCode(box, { text, width: 150, height: 150, correctLevel: QRCode.CorrectLevel.M }); const c = box.querySelector('canvas'); return c ? c.toDataURL('image/png') : ''; };
    const bar = text => { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); JsBarcode(svg, text, { format: 'CODE128', height: 60, width: 2, fontSize: 16, margin: 8 }); return svg.outerHTML; };
    const day = iso => iso ? parseIso(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'numeric', day: 'numeric', year: 'numeric' }) : '';
    const body = scan.map(p => `<section class="p"><h1>${esc(p.name)}</h1><p class="step">Scan ${p.ids.length > 1 ? 'both provider barcodes' : 'the provider barcode'}, then choose course ${esc(ceuDoc().course)}</p>
      <div class="ids">${p.ids.map(id => `<div class="row">${bar(id)}</div>`).join('')}</div>
      ${p.days.map(d => `<div class="d"><h2>Day ${d.day} · pick ${esc(day(d.date))}</h2>${d.subjects.map(x => `<div class="row"><img src="${qr(x.qr)}" alt=""><div><b>${esc(x.subject)}</b><br><span>${esc(x.code)} · copy ${x.copy}</span><br><span class="h">Hours: ${ceuHrs(d.hoursEach)}</span></div></div>`).join('')}</div>`).join('')}</section>`).join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>CEU scans · ${esc(cname())}</title><style>
      body{font:14px -apple-system,Helvetica,Arial,sans-serif;color:#222;margin:24px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 6px;border-bottom:1px solid #ccc;padding-bottom:3px}
      .p{page-break-after:always}.p:last-child{page-break-after:auto}.step{color:#555;margin:0 0 8px}.row{display:flex;align-items:center;gap:18px;padding:14px 0;border-bottom:1px dashed #ddd;page-break-inside:avoid}
      .row img{width:120px;height:120px}.h{font-weight:600}span{color:#555}</style></head><body>${body}</body></html>`);
    w.document.close(); setTimeout(() => w.print(), 400);
  } catch (e) { w.close(); toast(e.message); }
  S.ceu.busy = null; render();
}

/* ---------- Saving ---------- */
async function ceuSaveMap(patch) {
  S.ceuMap = { ...(S.ceuMap || {}), map: { ...ceuMapOf(), ...(patch.map || {}) }, alias: { ...((S.ceuMap || {}).alias || {}), ...(patch.alias || {}) } };
  render();
  try { await Store.set('meta/ceuMap', patch); } catch (e) { toast('Couldn’t save: ' + e.message); }
}
const ceuSaveDay = (n, patch) => Store.set('cohorts/' + S.cohortKey, { ceu: { days: { [n]: patch } } }).catch(e => toast('Couldn’t save: ' + e.message));

document.addEventListener('change', e => {
  const t = e.target, d = t.dataset || {};
  if (!S.ceu) return;
  if (t.id === 'ceu-pdf' && t.files && t.files[0]) { ceuUpload(t); return; }
  if (d.ceuMap != null && t.value) { const cur = ceuTopicSubs(d.ceuMap); if (!cur.includes(t.value)) ceuSaveMap({ map: { [d.ceuMap]: [...cur, t.value] } }); return; }
  if (d.ceuHours != null) { const h = q4(parseFloat(t.value)); if (h > 0 && h <= 24) ceuSaveDay(d.ceuHours, { hours: h }); else render(); return; }
  if (d.ceuEc != null && t.value) { Store.set('cohorts/' + S.cohortKey, { ceu: { ec: t.value } }).catch(e => toast('Couldn’t save: ' + e.message)); return; }
  if (d.ceuAlias != null && t.value) { ceuSaveMap({ alias: { [ceuTopicKey(d.ceuAlias)]: t.value } }); return; }
  if (d.ceuSwap != null && t.value) { ceuSaveDay(d.ceuSwap, { swap: { [d.name + '|' + d.s]: t.value } }); return; }
  if (d.ceuAddname != null) { S.ceu.addFor = t.value ? { n: Number(d.ceuAddname), name: t.value } : null; render(); return; }
  if (d.ceuAddtopic != null && t.value && S.ceu.addFor) {
    const { n, name } = S.ceu.addFor, cur = (ceuDayDoc(n).add || {})[name] || [];
    S.ceu.addFor = null; ceuSaveDay(n, { add: { [name]: [...cur, t.value] }, off: { [name]: false } }); return;
  }
});

async function ceuAct(a, el = {}) {
  if (!a.startsWith('ceu')) return false;
  const d = el.dataset || {};
  switch (a) {
    case 'ceuOpen': await ceuOpen(); return true;
    case 'ceuClose': if (S.ceu && !S.ceu.busy) { S.ceu = null; render(); } return true;
    case 'ceuUnmap': { const cur = ceuTopicSubs(d.t); ceuSaveMap({ map: { [d.t]: cur.filter(s => s !== d.s) } }); return true; }
    case 'ceuOff': { const name = d.name, off = !!(ceuDayDoc(d.n).off || {})[name]; ceuSaveDay(d.n, { off: { [name]: !off } }); return true; }
    case 'ceuUnadd': ceuSaveDay(d.n, { add: { [d.name]: [] } }); return true;
    case 'ceuHoursReset': await Store.set('cohorts/' + S.cohortKey, { ceu: { days: { [d.n]: { hours: null } } } }); return true;
    case 'ceuCert': S.ceu = null; await staffAct('staffEdOpen', { dataset: { name: d.name } }); return true;
    case 'ceuReady': await ceuReady(); return true;
    case 'ceuPrint': await ceuPrint(); return true;
    case 'ceuCopy': try { await navigator.clipboard.writeText(S.ceu.msg[d.what === 'cmd' ? 'cmd' : 'text']); toast('Copied.'); } catch { toast('Select it and copy it.'); } return true;
  }
  return false;
}

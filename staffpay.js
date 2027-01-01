/* Staff page (header → Staff) and the Pay window (the "💵 Pay ___" line on someone's last day).
   Everything here comes from the separate "Elevate EMS Staff" Apps Script (STAFF_SCRIPT_URL in config.js), which reads and
   writes $ Finances (Payroll + Staff Directory tabs) and saves timesheet PDFs to Drive → Payroll Docs. Nothing about pay is
   kept in Firebase. Staff fill in their own times at staff.elevateemsacademy.com (a separate site).
     S.staffCo[cohort]  that cohort's people: days (role, times, hours, total, paid), flat-rate jobs, totals, missing days
     S.staffAll         the Staff Directory with this year's totals, what's owed, names on Staffing tabs not in the directory
     S.pay              the Pay window: { cohort, name, ed: { date: { role, start, end } }, flat, check, busy, err }
     S.staffEd          the add/edit person window */

const STAFF_PORTAL_URL = 'https://staff.elevateemsacademy.com';
// The Staff page's header icons (like the Admin page's; they open in the app's panel): the Staff Directory tab of
// $ Finances, and Payroll Documents (Drive's embeddable folder view: a plain folder link won't show in a panel).
const STAFF_DIR_SHEET = 'https://docs.google.com/spreadsheets/d/1RndW9t7N04G9RWRbkXRst-FXoY9NFePo5xiXJqBEf3Y/edit?gid=1674059817#gid=1674059817';
const PAYROLL_DOCS = '1bT0NbX2dRtObD7-64ytWag_XaTKGPC2a';
const PEOPLE_ICON = '<svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.4-3.2 2.6-5.2 5.5-5.2s5.1 2 5.5 5.2"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M15.2 14.1c.4-.1.9-.2 1.3-.2 2.4 0 4.2 1.7 4.5 4.5"/></svg>';
const PAY_ROLES = ['EC & Equivalent', 'Non-Certified Instructor', 'Assistant', 'Patient']; // the pay scale's names (rates: Payroll tab)
const staffReady = () => typeof STAFF_SCRIPT_URL === 'string' && !/PASTE/.test(STAFF_SCRIPT_URL) && Store.configured && !amHelper(); // (a helper: no staff pay)

const StaffApi = {
  async call(action, params = {}) {
    if (!staffReady()) throw new Error('The Staff Apps Script isn’t connected yet.');
    if (navigator.onLine === false) throw new Error('You’re offline.');
    const token = await Store.idToken();
    const res = await fetch(STAFF_SCRIPT_URL, { method: 'POST', body: JSON.stringify({ action, token, ...params }) });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'The Staff script didn’t answer.');
    return out;
  },
};
const money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const to12 = hm => { if (!hm) return ''; const [h, m] = hm.split(':').map(Number); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); };
// Times are military: typed "0745" (or "745") = 07:45, shown as 0745.
const hmT = t => { const d = String(t || '').replace(/\D/g, ''); if (d.length < 3 || d.length > 4) return ''; const h = +d.slice(0, -2), m = +d.slice(-2); return h <= 23 && m <= 59 ? String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') : ''; };
const milT = t => String(t || '').replace(':', '');
const qHours = (a, b) => { if (!a || !b) return 0; const m = t => { const [h, x] = t.split(':').map(Number); return h * 60 + x; }; const d = m(b) - m(a); return d > 0 ? Math.round(d / 15) / 4 : 0; };
const shortDay = iso => parseIso(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/* ---------- Loading ---------- */
// Like Inquiries: the last copy (kept on this computer, keepCopy) shows right away, and the fresh one replaces it
// when it comes in (staffFresh says which ones are fresh this visit).
const staffLoading = {}, staffFresh = {};
async function loadStaffCohort(cohort, fresh = false) {
  if (!staffReady() || !cohort || staffLoading['co:' + cohort]) return;
  S.staffCo = S.staffCo || {};
  if (!S.staffCo[cohort]) { const copy = keepCopy('staffco-' + cohort); if (copy) { S.staffCo[cohort] = copy; render(); } }
  staffLoading['co:' + cohort] = true; render();
  try { S.staffCo[cohort] = await StaffApi.call('adminCohort', { cohort, fresh }); S.staffCoErr = null; staffFresh['co:' + cohort] = true; keepCopy('staffco-' + cohort, S.staffCo[cohort]); }
  catch (e) { S.staffCoErr = e.message; console.warn('Staff pay not loaded:', e.message); }
  staffLoading['co:' + cohort] = false; render();
}
async function loadStaffAll(fresh = false) {
  if (!staffReady() || staffLoading.all) return;
  if (!S.staffAll) S.staffAll = keepCopy('staffall');
  staffLoading.all = true; S.staffAllErr = null; render();
  try { S.staffAll = await StaffApi.call('adminStaff', { fresh }); staffFresh.all = true; keepCopy('staffall', S.staffAll); }
  catch (e) { S.staffAllErr = e.message; }
  staffLoading.all = false; render();
}
// The cohort's pay info for one Staffing name (as typed on the Staffing tab).
function staffPayFor(staffName) {
  const co = staffCohortData();
  return co ? co.people.find(p => p.staffName === staffName || p.name === staffName) || null : null;
}
// This cohort's pay data: what's loaded, else the copy saved last time (shown at once; loadStaffCohort refreshes it quietly).
function staffCohortData() {
  S.staffCo = S.staffCo || {};
  if (!S.staffCo[S.cohortKey] && S.cohortKey) { const copy = keepCopy('staffco-' + S.cohortKey); if (copy) S.staffCo[S.cohortKey] = copy; }
  return S.staffCo[S.cohortKey] || null;
}

/* ---------- Staff page ---------- */
function staffView() { return staffReady() ? staffSwitch() + staffPage() : staffPage(); }
function staffPage() {
  if (!staffReady()) return `<section class="box"><p class="empty">The Staff page needs the Staff Apps Script connected (STAFF_SCRIPT_URL in config.js).</p></section>`;
  if (!staffFresh.all && !staffLoading.all && !S.staffAllErr) setTimeout(() => loadStaffAll(), 0);
  const a = S.staffAll || keepCopy('staffall');
  if (a && !S.staffAll) S.staffAll = a;
  if (!a) return S.staffAllErr ? `<div class="alert">Couldn’t load staff: ${esc(S.staffAllErr)} <button class="btn small" data-act="staffRefresh">Try again</button></div>` : '<p class="loading">Loading staff…</p>';
  if (staffTab() === 'stf') return staffingPage();
  const owed = [];
  a.people.forEach(p => p.unpaid.forEach(u => owed.push({ name: p.name, ...u })));
  const weekOf = c => ((a.weeks || []).some(w => w.cohort === c));
  return `<div class="board staff-board">
    <div class="board-col staff-main">${staffListBox(a)}</div>
    <div class="board-col">
      ${weekPayBox(a, owed)}
      ${a.unmatched.length ? `<section class="box"><div class="box-head admin-head"><h2>Not in the Staff Directory</h2></div>
        <p class="muted small">On a Staffing tab, but not on the Staff Directory tab (so they can’t sign in or be paid here yet).</p>
        <ul class="pay-owed">${a.unmatched.map(u => `<li><span><b>${esc(u.name)}</b><span class="muted small">${esc(u.cohort)}</span></span><span></span>
          <button class="btn tiny" data-act="staffEdOpen" data-new="${esc(u.name)}">Add</button></li>`).join('')}</ul></section>` : ''}
      <section class="box staff-portal-box"><div class="box-head admin-head"><h2>Staffing by Cohort<small>paid and not paid yet</small></h2></div>
        ${(a.cohorts || []).length ? `<ul class="pay-owed st-cohorts">${a.cohorts.map(c => `<li><span><b>${weekOf(c.cohort) ? `<button class="link-btn" data-act="stfGo" data-cohort="${esc(c.cohort)}" title="Availability & Staffing for this week">${esc(c.cohort)}</button>` : esc(c.cohort)}</b><span class="muted small">Academy Week${c.waiting ? ` · ${c.waiting} not paid yet (${money(c.unpaid)})` : ' · all paid'}</span></span>
          <b>${money(c.total)}</b><span></span></li>`).join('')}</ul>`
          : '<p class="empty">Nothing on the Payroll tab for a cohort yet.</p>'}
      </section>
    </div>
  </div>`;
}
// Staff page title: "Staff", or on Scheduling "Scheduling" with the week under it (▾ = the other upcoming weeks).
function staffTitle() {
  if (staffTab() !== 'stf') return '<h1>Staff</h1>';
  const weeks = (S.staffAll && S.staffAll.weeks) || [], key = stfKey(), w = weeks.find(x => x.cohort === key);
  const when = x => monthDay(x.start) + '–' + monthDay(x.end);
  if (!key) return '<h1>Scheduling</h1>';
  return `<h1>Scheduling</h1><div class="stf-week-pick"><button class="stf-week-btn" data-act="stfWeekMenu" aria-expanded="${!!S.stfWeekMenu}">${esc(key)} Academy Week${w ? ' · ' + when(w) : ''}${weeks.length > 1 ? ' ▾' : ''}</button>
    ${S.stfWeekMenu && weeks.length > 1 ? `<div class="stf-week-menu">${weeks.map(x => `<button class="${x.cohort === key ? 'on' : ''}" data-act="stfWeek" data-cohort="${esc(x.cohort)}">${esc(x.cohort)} Academy Week <span class="muted small">${when(x)}</span></button>`).join('')}</div>` : ''}</div>`;
}
// The week menu closes when you click anywhere else.
document.addEventListener('click', e => { if (S.stfWeekMenu && !e.target.closest('.stf-week-pick')) { S.stfWeekMenu = false; render(); } }, true);
// Staff page: Staff & Pay | Scheduling (in the header, like Course | Academy Week).
const staffTab = () => S.staffTab || pref('staffTab') || 'pay';
function staffTabs() {
  return `<button class="icon-btn ql-icon" data-act="staffQrOpen" title="Staff Portal link and QR code" aria-label="Staff Portal link and QR code">${QR_ICON}</button>`
    + `<button class="icon-btn ql-icon" data-act="payLink" data-k="dir" title="Staff Directory" aria-label="Staff Directory">${PEOPLE_ICON}</button>`
    + `<button class="icon-btn ql-icon" data-act="payLink" data-k="docs" title="Payroll Documents" aria-label="Payroll Documents">${LINK_ICONS.folder}</button>`
    + '<span class="head-div ql-div" aria-hidden="true"></span>';
}
// Staff & Pay | Scheduling: under the header, the same toggle as the Students page's Roster | In-Person (centered).
function staffSwitch() {
  return `<div class="stu-top"><span class="stu-top-left"></span><div class="stu-tabs" role="tablist" aria-label="Staff page">${[['pay', 'Staff & Pay'], ['stf', 'Scheduling']]
    .map(([k, l]) => `<button class="${staffTab() === k ? 'on' : ''}" role="tab" aria-selected="${staffTab() === k}" data-act="stfTab" data-t="${k}">${l}</button>`).join('')}</div><span class="stu-top-right"></span></div>`;
}
// The Staff list and the Academy Week Pay card: grouped by role (the pay scale's order), A–Z by first name in each.
// Volunteers go with EC & Equivalent (ours is an EC: the app only knows "Volunteer", not their level).
const STAFF_GROUPS = [['EC & Equivalent', ['EC & Equivalent', 'Volunteer']], ['Non-Certified Instructors', ['Non-Certified Instructor']], ['Assistants', ['Assistant']], ['Patients', ['Patient']]];
function staffGroups(list, roleOf = p => p.role, first = []) { // (first: groups shown above the pay scale's, like Admin)
  const nm = x => x.name || (x.p && x.p.name) || '', byName = (a, b) => nm(a).localeCompare(nm(b));
  const out = first.concat(STAFF_GROUPS).map(([g, roles]) => [g, list.filter(p => roles.includes(roleOf(p))).sort(byName)]);
  out.push(['No role picked', list.filter(p => !first.concat(STAFF_GROUPS).some(([, roles]) => roles.includes(roleOf(p)))).sort(byName)]);
  return out.filter(([, l]) => l.length);
}
// A group heading with its pay-scale rate ("EC & Equivalent · $35/hr"; from the Payroll tab's Pay Scale box, via the Staff script).
const GROUP_RATE = { 'EC & Equivalent': 'EC & Equivalent', 'Non-Certified Instructors': 'Non-Certified Instructor', Assistants: 'Assistant', Patients: 'Patient' };
function groupHead(g) {
  const rates = (S.staffAll && S.staffAll.rates) || {}, r = rates[GROUP_RATE[g]];
  return esc(g) + (r ? ` <span class="grp-rate">· ${money(r)}/hr</span>` : '');
}
// "Also" (the edit window): an extra role shown after their role, like "Patient · Admin assist". Just a label: kept in the
// app's database by their Staff Directory name (meta/staffAlso), like Name on forms.
const staffAlso = name => ((S.staffAlso || {})[fbKey(name)] || '').trim();
function staffListBox(a) {
  const away = a.people.filter(p => p.inactive);
  const bar = p => {
    if (p.role === 'Volunteer' && !p.year) return '<span class="muted small st-unpaid"><span class="off-phone">Volunteer · unpaid</span><span class="on-phone">Unpaid</span></span>';
    const pct = Math.min(100, (p.year / a.limit) * 100), soon = Math.min(100, ((p.year + p.coming) / a.limit) * 100);
    const cls = p.year >= a.limit ? 'over' : p.year >= a.alerts[0] ? 'near' : '';
    return `<div class="yr ${cls}" title="${money(p.year)} so far${p.coming ? ' + about ' + money(p.coming) + ' still scheduled' : ''} (limit ${money(a.limit)})">
      <div class="yr-bar"><span class="yr-soon" style="width:${soon}%"></span><span class="yr-now" style="width:${pct}%"></span></div>
      <span class="yr-num">${money(p.year)}${p.coming ? ` <span class="muted">+${money(p.coming)}</span>` : ''}</span></div>`;
  };
  // Portal and W-9 are checkmarks, and each column hides once every active person has it (volunteers don't need a
  // W-9); it comes back when someone new is missing one.
  const active = a.people.filter(p => !p.inactive);
  const showPortal = active.some(p => !p.account), showW9 = active.some(p => p.role !== 'Volunteer' && !(p.w9 && p.w9.on));
  const cols = (showPortal ? '' : ' no-portal') + (showW9 ? '' : ' no-w9');
  const folded = phFolded('staffDirFold'); // (phones only: folds until opened; remembered)
  return `<section class="box staff-list-box ${folded ? 'ph-folded' : ''}"><div class="box-head admin-head"><span class="box-head-left"><button class="eye" data-act="shirtsOpen" title="Staff Shirts" aria-label="Staff Shirts">${SHIRT_ICON}</button></span><h2>${phFoldBtn('staffDirFold', 'Staff Directory')}</h2><span class="head-actions">
      <button class="eye inq-reload ${staffLoading.all ? 'spin' : ''}" data-act="staffRefresh" title="${staffLoading.all ? 'Checking for changes…' : 'Read the sheets again'}" aria-label="Refresh">${RESET}</button>
      <button class="add-plus small-plus" data-act="staffEdOpen" title="Add someone" aria-label="Add someone">+</button></span></div>
    <div class="staff-table${cols}">
      <div class="st-row st-head"><span>Name</span><span>Phone</span><span>Email</span>${showPortal ? '<span class="c" title="Staff Portal account set up">Portal</span>' : ''}${showW9 ? '<span class="c">W-9</span>' : ''}<span class="c yr-head" title="Paid and not paid yet, from the Payroll tab. The faded part is what’s still on the schedule: about 8 hrs a day, plus flat amounts. Limit ${money(a.limit)}.">${a.year} total</span><span class="c" title="Student Feedback (instructor ratings), every cohort">Feedback</span></div>
      ${staffGroups(active).map(([g, list]) => `<div class="st-group">${groupHead(g)}</div>${list.map(staffRow).join('')}`).join('')}
      ${away.length ? `<button class="st-away-head" data-act="staffAway"><span class="inq-caret">${S.staffShowAway ? '▾' : '▸'}</span> Inactive <span class="count">${away.length}</span></button>
        ${S.staffShowAway ? staffGroups(away).flatMap(([, list]) => list).map(staffRow).join('') : ''}` : ''}
    </div></section>`;
  function staffRow(p) { return `<div class="st-row st-click ${p.inactive ? 'away' : ''}" data-act="staffEdOpen" data-name="${esc(p.name)}">
        <span class="st-name"><button class="link-btn" data-act="staffEdOpen" data-name="${esc(p.name)}">${esc(p.name)}</button>${hpKeyBtn(p.name)}${p.role || p.roleText ? `<span class="muted small st-role">${esc(p.role || p.roleText)}${staffAlso(p.name) ? ' · ' + esc(staffAlso(p.name)) : ''}</span>` : '<span class="small st-role tbd">No role picked</span>'}</span>
        <span class="st-phone">${p.phone ? `<a href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.phone)}</a>` : '<span class="tbd">None</span>'}</span>
        <span class="st-email">${p.email ? esc(p.email) : '<span class="tbd">None</span>'}</span>
        ${showPortal ? `<span class="c st-portal">${p.account ? '<span class="st-check" title="Staff Portal account set up">✓</span>' : '<span class="muted" title="No Staff Portal account yet">–</span>'}</span>` : ''}
        ${showW9 ? `<span class="c st-w9">${p.w9 && p.w9.on ? `<span class="st-check" title="${p.w9.paper ? 'Paper W-9 received ' + esc(p.w9.date) : 'W-9 on file since ' + esc(p.w9.date) + ' (Payroll Docs → ' + esc(p.name) + ')'}">✓</span>`
          : p.role === 'Volunteer' ? '<span class="muted" title="Volunteers don’t need a W-9">–</span>' : '<span class="muted" title="No W-9 yet">–</span>'}</span>` : ''}
        ${bar(p)}
        ${fbCell(p.name).replace('class="c', 'class="st-fb c')}
      </div>`; }
}
/* ---------- Academy Week Pay (the Staff page's right column, top) ----------
   The next Academy Week (a.weeks: not over yet, never Test cohorts): everyone paid on its Staffing tab (not volunteers), by role, with where they
   are (scheduled / working / payment due on their last day / paid). Tap someone: their Pay window, every day of the week,
   where "Pay as" can be changed before they work. Anyone still owed from another cohort is under Also owed. */
const weekRange = (a, b) => { const x = parseIso(a), y = parseIso(b), m = d => d.toLocaleDateString('en-US', { month: 'short' });
  return m(x) + ' ' + x.getDate() + '–' + (m(y) !== m(x) ? m(y) + ' ' + y.getDate() : y.getDate()); };
const EST_HRS = 8; // (the Staff script's estimate for a day without times: EST_HOURS_PER_DAY)
const nextWeek = a => [...((a && a.weeks) || [])].sort((x, y) => x.start < y.start ? -1 : 1)[0];
function weekPayBox(a, owed) {
  const w = nextWeek(a);
  const co = w && S.staffCo && S.staffCo[w.cohort];
  if (w && !staffFresh['co:' + w.cohort] && !staffLoading['co:' + w.cohort]) setTimeout(() => loadStaffCohort(w.cohort), 0);
  const others = owed.filter(o => !w || o.cohort !== w.cohort);
  const ownRow = o => `<li><span><b>${esc(o.name)}</b><span class="muted small">${o.cohort ? esc(o.cohort) + ' Academy Week' : 'Other (on the Payroll tab)'}</span></span>
    <b>${money(o.amount)}</b>${o.cohort ? `<button class="btn tiny" data-act="payOpen" data-name="${esc(o.name)}" data-cohort="${esc(o.cohort)}">Pay</button>` : '<span></span>'}</li>`;
  let body;
  if (!w) body = '<p class="empty">No Academy Week coming up.</p>';
  else if (!co) body = S.staffCoErr ? `<div class="alert">${esc(S.staffCoErr)}</div>` : '<p class="loading">Loading…</p>';
  else {
    const t = co.today || todayIso(), rates = co.rates || {};
    const rows = co.people.filter(p => !(p.volunteer || p.maxRole === 'Volunteer')) // (never paid: they're on Scheduling)
      .filter(p => p.matched || p.days.length || (p.others || []).length || p.hourly).map(p => {
      const sched = p.days.filter(d => d.n > 0 && d.date), dates = [...new Set(sched.map(d => d.date).concat((p.others || []).map(o => o.date)))].filter(Boolean).sort();
      const first = dates[0], last = dates[dates.length - 1], n = dates.length;
      // What it comes to: days with times as they are, the rest about 8 hours at their Pay as rate, plus extra pay and flat slots.
      const est = p.days.reduce((t2, d) => t2 + (d.row ? d.total : d.date && d.n > 0 ? EST_HRS * ((d.custom ? d.rate : rates[d.role]) || 0) : 0), 0)
        + p.flats.reduce((t2, f) => t2 + (f.reimb ? 0 : f.total), 0) + (p.others || []).filter(o => !o.made && !o.unpaid).reduce((t2, o) => t2 + o.amount, 0)
        + (p.hourly ? p.hourly.total : 0); // (hourly work: the shifts logged so far)
      const vol = p.volunteer || p.maxRole === 'Volunteer';
      let status, due = false;
      if (!n && p.hourly) { // (hourly work only: due once they've signed it)
        const hs = p.hourly, owes = hs.shifts.some(x => !x.paid);
        if (hs.signed && owes && hs.wait) status = 'Hourly · waiting for ' + hs.wait.to + ' paycheck';
        else if (hs.signed && owes) { status = 'Payment due · signed ' + shortDay(localIso(hs.signedAt)); due = true; }
        else status = hs.shifts.length && !owes ? 'Paid ✓' : 'Hourly · ' + hs.hours + ' hrs logged';
      }
      else if (!n) status = 'Not on the schedule';
      else if (t < first) status = `Scheduled ${n} day${n === 1 ? '' : 's'}`;
      else if (t > last) { if (vol) status = 'Done'; else if (p.paid && !p.unpaid) status = 'Paid ✓'; else { status = 'Payment due · since ' + shortDay(last); due = true; } }
      else if (t === last) { status = vol ? 'Last day today' : (p.paid && !p.unpaid ? 'Paid ✓' : 'Last day today · payment due'); due = !vol && !(p.paid && !p.unpaid); }
      else if (dates.includes(t)) status = `Working today · day ${dates.indexOf(t) + 1} of ${n}`;
      else { const nx = dates.find(x => x > t); status = `Worked ${dates.filter(x => x < t).length} of ${n} · next: ${parseIso(nx).toLocaleDateString('en-US', { weekday: 'short' })}`; }
      if (n && p.hourly && t < last) { // (days on the schedule and hourly work too: before their last day)
        const hs = p.hourly;
        if (hs.signed && hs.shifts.some(x => !x.paid) && hs.wait) status += ' + hourly (waiting for ' + hs.wait.to + ' paycheck)';
        else if (hs.signed && hs.shifts.some(x => !x.paid)) { status += ' · hourly signed, payment due'; due = true; }
        else status += ' + hourly work';
      }
      const final = p.paid && !p.unpaid && t >= (last || t), exact = final || !p.days.some(d => !d.row && d.date && d.n > 0) && !(p.others || []).some(o => !o.made && !o.unpaid);
      // Admin: only admin/Other slots and/or hourly work this week (no station days): its own group, at the top.
      const admin = !vol && !p.days.some(d => d.date && d.n > 0) && ((p.others || []).length > 0 || !!p.hourly);
      return { p, status, due, amount: vol ? null : final ? p.total : est, approx: !exact, vol, admin };
    });
    body = rows.length ? staffGroups(rows, r => r.admin ? 'Admin' : r.vol ? 'Volunteer' : r.p.maxRole, [['Admin', ['Admin']]]).map(([g, list]) => `<p class="wp-group">${groupHead(g)}</p><ul class="pay-owed wp-list">${list.map(r => `<li class="${r.due ? 'wp-due' : ''}">
        <button class="wp-person" data-act="payOpen" data-name="${esc(r.p.name)}" data-cohort="${esc(w.cohort)}"><b>${esc(r.p.name)}</b>
          <span class="small wp-amt" ${r.approx ? 'title="About 8 hours a day until they put in their times"' : ''}>${(r.approx ? 'about ' : '') + money(r.amount)}</span></button>
        <span class="small wp-status">${esc(r.status)}</span></li>`).join('')}</ul>`).join('')
      : '<p class="empty">Nobody on this week’s Staffing tab yet.</p>';
  }
  return `<section class="box week-pay"><div class="box-head admin-head"><h2>Academy Week Pay${w ? `<small>${esc(w.cohort)} · ${weekRange(w.start, w.end)}</small>` : ''}</h2></div>
    ${body}
    ${others.length ? `<p class="wp-group">Also owed</p><ul class="pay-owed">${others.map(ownRow).join('')}</ul>` : ''}
  </section>`;
}
function showStaffQr() {
  const el = document.getElementById('staffQr');
  if (!el || el.dataset.done) return;
  el.dataset.done = '1';
  loadQr().then(() => drawQr(el, STAFF_PORTAL_URL, 220)).catch(e => { el.textContent = e.message; });
}

/* ---------- Add / edit a person ---------- */
// CEUs (Jan 2027): Non-provider / EMT / Paramedic/Nurse (older certs have a level letter instead), plus EC precepting and EC.
const CEU_TYPES = { none: 'Non-provider', emt: 'EMT', para: 'Paramedic/Nurse' };
const ceuType = c => (c && (c.type || ({ B: 'emt', A: 'para', C: 'para', E: 'para' })[c.level])) || '';
function staffEdModal() {
  const e = S.staffEd, v = k => esc(S.drafts['se-' + k] ?? ''), wk = nextWeek(S.staffAll);
  const f = (k, label, type = 'text', ph = '') => `<label class="field">${label}<input id="se-${k}" type="${type}" data-draft="se-${k}" value="${v(k)}" placeholder="${ph}" autocomplete="off"></label>`;
  return `<div class="overlay" data-act="staffEdClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${e.orig ? esc(e.orig) + (hpByName(e.orig) ? hpKeyBtn(e.orig) : '') : 'Add someone'}</h2><button class="x big" data-act="staffEdClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${f('name', 'Name (as they should be paid)')}
      <label class="field">Maximum eligible role<select id="se-role" data-draft="se-role">
        <option value="">Pick one</option>${[...PAY_ROLES, 'Volunteer', ...(S.drafts['se-role'] && ![...PAY_ROLES, 'Volunteer'].includes(S.drafts['se-role']) ? [S.drafts['se-role']] : [])]
          .map(r => `<option ${r === S.drafts['se-role'] ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
      ${f('also', 'Additional Role', 'text', 'Ex. Admin assist')}
      <div class="se-shirt"><label class="field">Shirt size${sizeSel('se-shirt')}</label>
        <label class="check-line se-zip"><input type="checkbox" data-act="staffEdZip" ${S.drafts['se-zipOn'] ? 'checked' : ''}> <span>Quarter zip</span></label>
        ${S.drafts['se-zipOn'] ? `<label class="field">Quarter zip size${sizeSel('se-zip')}</label>` : ''}</div>
      ${f('phone', 'Phone', 'tel')}
      ${f('email', 'Email', 'email')}
      <div class="se-em"><span class="muted small">Emergency contact</span>
        <div class="se-em-row">${f('emName', 'Name')}${f('emPhone', 'Phone', 'tel')}${f('emRel', 'Relationship')}</div></div>
      ${f('notes', 'Notes')}
      <div class="se-cert"><span class="muted small">CEUs <em>(optional; only EMT and EC hours can be scanned, and the Staff Portal asks just those people for their number)</em></span>
        <div class="se-cert-row"><label class="field">Type<select id="se-certType" data-draft="se-certType"><option value="">Not set</option>${Object.entries(CEU_TYPES)
          .map(([k, l]) => `<option value="${k}" ${S.drafts['se-certType'] === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          ${f('certNum', 'VAOEMS cert number (9 digits)', 'text', 'Ex. 201600639')}</div>
        <div class="se-cert-checks"><label class="check-line"><input type="checkbox" data-act="staffEdCertPre" ${S.drafts['se-certPre'] ? 'checked' : ''}> <span>EC precepting</span></label>
        <label class="check-line"><input type="checkbox" data-act="staffEdCertEc" ${S.drafts['se-certEc'] ? 'checked' : ''}> <span>EC</span></label></div></div>
      ${f('evalName', 'Name on the Instructor &amp; Course Feedback forms', 'text', 'First name, nickname, rank, etc.')}
      <p class="muted small se-hint">Leave it blank to use their first name.</p>
      ${e.orig ? '<hr class="se-sep">' : ''}
      ${e.orig && S.drafts['se-role'] !== 'Volunteer' ? (e.w9On && !e.w9PaperWas
        ? `<p class="muted small">W-9 on file since ${esc(e.w9Date)} (sent from the Staff Portal).</p>`
        : `<label class="check-line se-away"><input type="checkbox" data-act="staffEdW9Paper" ${e.w9Paper ? 'checked' : ''}> <span><b>W-9 received on paper</b>${e.w9PaperWas ? ' since ' + esc(e.w9Date) : ''} · W-9 shows ✓ and Staff Portal clears reminder</span></label>`) : ''}
      <label class="check-line se-away"><input type="checkbox" data-act="staffEdInactive" ${e.inactive ? 'checked' : ''}> <span><b>Inactive</b> · away for now (school, out of town). Not listed for scheduling; their pay and info stay. Saved in the Staff Directory’s Status column.</span></label>
      ${e.orig && e.account ? `<p class="small"><button class="link" data-act="staffResetPw">Reset their Staff Portal password</button></p>` : ''}
      ${e.orig ? `<p class="small"><button class="link" data-act="hpOpen" data-name="${esc(e.orig)}">${hpByName(e.orig) ? 'Admin app: access, to-dos and notes' : 'Give them their own Admin app sign-in'}</button></p>` : ''}
      ${e.err ? `<div class="alert">${esc(e.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${e.orig && S.drafts['se-role'] !== 'Volunteer' && wk ? `<button class="link se-hourly" data-act="staffEdHourly" title="Opens their Pay window for ${esc(wk.cohort)} Academy Week">Set up hourly work</button>` : ''}
      <button class="btn primary" data-act="staffEdSave" ${e.busy ? 'disabled' : ''}>${e.busy ? 'Saving…' : 'Save'}</button></div>
  </div></div>`;
}

/* ---------- Pay window ---------- */
function payModal() {
  const P = S.pay, co = S.staffCo && S.staffCo[P.cohort];
  const p = co && (co.people.find(x => x.name === P.name || x.staffName === P.name) || payStub(P.name));
  const head = `<div class="modal-head"><h2>${esc(p ? p.name : P.name)}</h2><button class="x big" data-act="payClose" aria-label="Close">×</button></div>`;
  if (!co || !p) return `<div class="overlay" data-act="payClose"><div class="modal pay-modal" data-stop>${head}
    <div class="modal-body pad-top">${S.staffCoErr && !co ? `<div class="alert">${esc(S.staffCoErr)}</div>`
      : co ? `<p class="empty">${esc(P.name)} isn’t on ${esc(P.cohort)}’s Staffing tab and has nothing on the Payroll tab for it.</p>` : '<p class="loading">Loading…</p>'}</div></div></div>`;
  const rates = co.rates || {};
  const dayRow = d => {
    const ed = P.ed[d.date] || {}, role = ed.role ?? d.role, start = ed.start ?? milT(d.start), end = ed.end ?? milT(d.end);
    const hrs = qHours(hmT(start), hmT(end)), rate = d.custom ? d.rate : rates[role] ?? d.rate, dirty = P.ed[d.date] && (role !== d.role || start !== milT(d.start) || end !== milT(d.end));
    const lock = d.paid || !d.editable;
    const slotTag = d.slotRole && role !== d.slotRole && !d.paid ? `<span class="tag-soft" title="Their slot on Staffing is ${esc(d.slot)}; this day is paid as ${esc(role)}">${esc(d.slot === 'EC' ? 'EC' : d.slotRole)} slot</span>` : '';
    const sigTag = slotTag + (!d.row ? '<span class="tag-soft notimes">no times yet</span>'
      : d.needsSig ? `<span class="tag-soft warn" title="${d.fix ? 'Changed by ' + esc(d.fix.by) + (d.fix.from ? ' from ' + esc(d.fix.from) : '') : ''}">${d.fix ? 'correction · ' : ''}needs signature</span>`
      : d.signed ? `<span class="tag-soft sage-soft">signed${d.signedHow === 'inperson' ? ' in person' : ''} ✓</span>` : '');
    return `<div class="pay-row ${d.paid ? 'paid' : ''} ${!d.row ? 'empty-day' : ''}">
      <span class="pr-date">${shortDay(d.date)}${d.exam ? ' <span class="muted small">exam</span>' : ''}${sigTag}${d.over && !d.paid ? `<span class="tag-soft warn" title="Their maximum eligible role is ${esc(p.maxRole)}">above ${esc(p.maxRole)}</span>` : ''}</span>
      ${lock ? `<span>${esc(d.role)}</span><span>${d.start ? milT(d.start) + '–' + milT(d.end) : '—'}</span>`
        : `${d.custom ? `<span title="An hourly Other slot (its rate is set on Scheduling)">${esc(d.role)}</span>` : `<select data-payf="role" data-date="${d.date}" aria-label="Role">${PAY_ROLES.map(r => `<option ${r === role ? 'selected' : ''}>${r}</option>`).join('')}</select>`}
           <span class="pr-times"><input type="text" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${esc((d.sched || '0800–1700').split('–')[0])}" id="pay-s-${d.date}" data-payf="start" data-date="${d.date}" value="${esc(start)}" aria-label="Start">
           <input type="text" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${esc((d.sched || '0800–1700').split('–')[1] || '')}" id="pay-e-${d.date}" data-payf="end" data-date="${d.date}" value="${esc(end)}" aria-label="End"></span>`}
      <span class="pr-num">${hrs || d.hours ? (lock ? d.hours : hrs) + ' hrs' : ''}</span>
      <span class="pr-num">${lock ? money(d.total) : hrs ? money(hrs * rate) : !d.row && d.n > 0 ? `<span class="muted" title="About ${EST_HRS} hours, until they put in their times">≈ ${money(EST_HRS * rate)}</span>` : ''}<span class="muted small"> ${money(rate)}/hr</span></span>
      <span class="pr-act">${dirty ? `<button class="btn tiny" data-act="paySaveDay" data-date="${d.date}" ${P.busy ? 'disabled' : ''}>Save</button>`
        : d.row && d.needsSig ? `<button class="btn tiny" data-act="paySign" data-date="${d.date}" ${P.busy ? 'disabled' : ''} title="They sign on this computer">Sign here</button>`
        : d.paid ? `<span class="tag sage-tag">Paid${d.check ? ' #' + esc(d.check) : ''}</span>`
        : !d.editable ? '<span class="muted small">typed on the sheet</span>'
        : d.row ? `<button class="x" data-act="payClearDay" data-date="${d.date}" title="Clear this day's times" aria-label="Clear">×</button>` : ''}</span>
    </div>`;
  };
  const flatRow = f => `<div class="pay-row flat ${f.paid ? 'paid' : ''}"><span class="pr-date">${shortDay(f.date)}</span><span class="pr-desc">${f.reimb ? 'Reimbursement' : 'Extra pay'}: ${esc(f.desc)}${f.reimb ? ' <span class="muted small" title="Paying them back for something they bought: not income, so it doesn’t count toward their yearly limit">(not income)</span>' : ''}</span><span></span>
    <span class="pr-num">${money(f.total)}</span><span class="pr-act">${f.paid ? `<span class="tag sage-tag">Paid${f.check ? ' #' + esc(f.check) : ''}</span>`
      : `<button class="x" data-act="payFlatDel" data-row="${f.row}" title="Delete" aria-label="Delete">×</button>`}</span></div>`;
  const days = co.days.filter(d => d.date);
  const fl = P.flat;
  const flatForm = fl ? `<div class="pay-flat-form">
      <select data-payflat="kind" aria-label="Kind"><option value="extra" ${fl.kind !== 'reimb' ? 'selected' : ''}>Extra pay</option><option value="reimb" ${fl.kind === 'reimb' ? 'selected' : ''}>Reimbursement</option></select>
      <select data-payflat="date" aria-label="Date">${days.map(d => `<option value="${d.date}" ${d.date === fl.date ? 'selected' : ''}>${shortDay(d.date)}</option>`).join('')}</select>
      <input id="pay-fdesc" data-payflat="desc" value="${esc(fl.desc)}" placeholder="${fl.kind === 'reimb' ? 'What they bought (ex. food)' : 'What for (ex. gas)'}">
      <input id="pay-famt" data-payflat="amount" value="${esc(fl.amount)}" placeholder="$" inputmode="decimal">
      <button class="btn tiny" data-act="payFlatAdd" ${P.busy ? 'disabled' : ''}>Add</button><button class="link" data-act="payFlatCancel">Cancel</button></div>`
    : `<button class="link" data-act="payFlatOpen">+ Add extra</button>`;
  return `<div class="overlay" data-act="payClose"><div class="modal pay-modal" data-stop>${head}
    <div class="modal-body pad-top">
      <p class="muted small">${esc(P.cohort)} Academy Week${p.maxRole ? ' · ' + esc(p.maxRole) : p.matched ? ' · no maximum eligible role picked yet' : ''}${p.phone ? ' · ' + esc(p.phone) : ''}${p.email ? ' · ' + esc(p.email) : ''}${p.matched ? (p.account ? '' : ' · hasn’t set up the Staff Portal yet') : ''}</p>
      ${!p.matched ? `<div class="alert">${esc(p.name)} isn’t on the Staff Directory tab, so they can’t sign in to put in times. <button class="btn small" data-act="staffEdOpen" data-new="${esc(p.name)}">Add them</button></div>` : ''}
      <div class="pay-table">${p.days.map(dayRow).join('')}${p.flats.map(flatRow).join('')}</div>
      ${payHourly(P, p)}
      ${(S.payDue || []).filter(x => x.waitFor === P.cohort && x.cohort !== P.cohort && (x.name === p.name || x.name === p.staffName)).map(x =>
        `<p class="pay-sign-note"><span>Also with this paycheck: ${esc(x.cohort)} hourly work · <b>${money(x.amount)}</b></span><button class="btn small" data-act="payOpen" data-name="${esc(x.name)}" data-cohort="${esc(x.cohort)}">Open</button></p>`).join('')}
      ${p.days.some(d => !d.row && !d.paid && d.n > 0 && d.editable) ? '<p class="muted small">A day without times yet: change its role to pay it differently from its Staffing slot (like EC pay on an Assistant day). It saves right away, and they see it on the Staff Portal. ≈ is about 8 hours, until they put in their times.</p>' : ''}
      <div class="pay-under">${p.paid ? '' : flatForm}<span class="pay-total">Total <b>${money(p.total)}</b>${p.unpaid && p.unpaid !== p.total ? ` · <span class="muted">${money(p.unpaid)} not paid yet</span>` : ''}</span></div>
      ${p.missing.length && !p.paid ? `<p class="muted small">No times yet for ${p.missing.map(shortDay).join(', ')}. They can fill them in on the Staff Portal, or you can type them here (military time, like 0800), and then they sign.</p>` : ''}
      ${p.hourly && p.hourly.shifts.length && !p.hourly.signed && p.hourly.shifts.some(x => !x.paid) ? `<p class="pay-sign-note"><span>${esc(p.name.split(' ')[0])} hasn’t signed ${p.hourly.wasSigned ? 'the changed ' : ''}hourly work yet. You can still pay; the timesheet shows it unsigned.</span></p>` : ''}
      ${(p.unsigned || []).length ? `<p class="pay-sign-note"><span>${p.unsigned.length} day${p.unsigned.length === 1 ? '' : 's'} need${p.unsigned.length === 1 ? 's' : ''} ${esc(p.name.split(' ')[0])}’s signature (${p.unsigned.map(shortDay).join(', ')}). They can sign on their phone, or here.</span>
        ${p.unsigned.length > 1 ? `<button class="btn small" data-act="paySignAll" ${P.busy ? 'disabled' : ''}>Sign all ${p.unsigned.length} here</button>` : ''}</p>` : ''}
      ${P.err ? `<div class="alert">${esc(P.err)}</div>` : ''}
      ${P.pdfUrl ? `<p class="small">Timesheet saved to Payroll Docs → ${esc(p.name)}. <a href="${esc(P.pdfUrl)}" target="_blank" rel="noopener" data-chrome>Open it ↗</a></p>` : ''}
    </div>
    <div class="modal-foot pay-foot">
      ${p.unpaid > 0 ? `<button class="btn primary" data-act="payCheckOpen" ${P.busy || staffLoading['co:' + P.cohort] ? 'disabled' : ''}>${P.busy ? 'Saving…' : staffLoading['co:' + P.cohort] ? 'Checking for the latest…' : 'Pay · ' + money(p.unpaid)}</button>`
      : p.paid ? `<span class="muted">Paid${p.checks.length ? ' · Check #' + p.checks.map(esc).join(', #') : ''}</span>
        <button class="btn small" data-act="payPdf" ${P.busy ? 'disabled' : ''}>Timesheet PDF</button>
        <button class="link" data-act="payUndo" ${P.busy ? 'disabled' : ''}>Undo paid</button>` : '<span class="muted">Nothing to pay yet.</span>'}
    </div>
  </div></div>`;
}

/* ---------- Hourly work (Pay window): a job you set up (what, $/hr, the days it can be logged); they log shifts on the
   Staff Portal and sign once at the end (Staff script: hjob:/hsig:, shifts are "Hourly - …" Payroll rows). ---------- */
function payHourly(P, p) {
  const h = p.hourly, J = P.hjob, H = P.hshift;
  if (J) return `<div class="ph-box"><p class="ph-head"><b>${h ? 'Change hourly work' : 'Set up hourly work'}</b> <span class="muted small">${esc(p.name.split(' ')[0])} logs shifts on the Staff Portal and signs once when done.</span></p>
    <div class="ph-form">
      <label>What it’s for<input id="ph-what" data-payhj="what" value="${esc(J.what)}" placeholder="Academy Week prep"></label>
      <label>Rate<span class="ph-rate">$<input id="ph-rate" data-payhj="rate" value="${esc(J.rate)}" inputmode="decimal" placeholder="17.50">/hr</span></label>
      <div class="ph-dates"><span>Days they can log</span>${datePicker('hj-start', { optional: true, empty: 'First day', title: 'First day' })}<span class="muted">to</span>${datePicker('hj-end', { optional: true, empty: 'Last day', title: 'Last day' })}</div>
    </div>
    <div class="ph-foot">${h && h.setUp && !h.shifts.length ? '<button class="link danger" data-act="payHjobDel">Remove</button>' : ''}<button class="link" data-act="payHjobCancel">Cancel</button>
      <button class="btn tiny primary" data-act="payHjobSave" ${P.busy ? 'disabled' : ''}>Save</button></div></div>`;
  if (!h) return p.paid ? '' : `<p class="ph-add"><button class="link" data-act="payHjobOpen">+ Set up hourly work</button></p>`;
  const shift = x => H && H.row === x.row ? shiftForm(H) : `<div class="pay-row ${x.paid ? 'paid' : ''}"><span class="pr-date">${shortDay(x.date)}</span>
      <span class="pr-desc">${x.did ? esc(x.did) : '<span class="muted">(no note)</span>'}</span><span>${milT(x.start)}–${milT(x.end)}</span>
      <span class="pr-num">${x.hours} hrs</span><span class="pr-num">${money(x.total)}</span>
      <span class="pr-act">${x.paid ? `<span class="tag sage-tag">Paid${x.check ? ' #' + esc(x.check) : ''}</span>` : `<button class="x" data-act="payHshiftOpen" data-row="${x.row}" title="Change" aria-label="Change">${ICONS.pencil}</button><button class="x" data-act="payHshiftDel" data-row="${x.row}" title="Delete" aria-label="Delete">×</button>`}</span></div>`;
  function shiftForm(e) {
    return `<div class="pay-row ph-shift-form"><span class="pr-date">${datePicker('hs-date', { optional: true, empty: 'Date', title: 'Shift date' })}</span>
      <input id="ph-did" data-payhs="did" value="${esc(e.did)}" placeholder="What they did">
      <span class="pr-times"><input id="ph-s" type="text" inputmode="numeric" maxlength="4" data-payhs="start" value="${esc(e.start)}" placeholder="0900" aria-label="Start"><input id="ph-e" type="text" inputmode="numeric" maxlength="4" data-payhs="end" value="${esc(e.end)}" placeholder="1200" aria-label="End"></span>
      <span></span><span></span><span class="pr-act ph-acts"><button class="link" data-act="payHshiftCancel">Cancel</button><button class="btn tiny" data-act="payHshiftSave" ${P.busy ? 'disabled' : ''}>Save</button></span></div>`;
  }
  const span = h.start ? `${shortDay(h.start)} – ${shortDay(h.end)}` : '';
  return `<div class="ph-box"><p class="ph-head"><b>Hourly work: ${esc(h.what)}</b> <span class="muted small">${money(h.rate)}/hr${span ? ' · ' + span : ''}</span>
      ${h.setUp && !p.paid ? `<button class="x" data-act="payHjobOpen" title="Change the rate, dates or what it’s for" aria-label="Change">${ICONS.pencil}</button>` : ''}
      <span class="ph-sig">${h.signed ? `<span class="tag-soft sage-soft">signed ${shortDay(String(h.signedAt).slice(0, 10))} ✓</span>${h.shifts.some(x => !x.paid) ? '<button class="link small" data-act="payHreopen" title="Unlock their shifts so they can fix them and sign again">Reopen</button>' : ''}`
        : h.shifts.length ? `<span class="tag-soft warn">${h.wasSigned ? 'changed · ' : ''}not signed yet</span>` : '<span class="muted small">no shifts yet</span>'}</span></p>
    ${h.signed && h.shifts.some(x => !x.paid) ? `<p class="ph-wait">${h.wait ? `Waiting for the <b>${esc(h.wait.to)}</b> paycheck · <button class="link small" data-act="payHwaitNow" ${P.busy ? 'disabled' : ''}>Pay now instead</button>`
      : `<button class="link small" data-act="payWaitOpen" data-name="${esc(p.name)}" data-cohort="${esc(P.cohort)}" data-amount="${h.shifts.filter(x => !x.paid).reduce((t2, x) => t2 + x.total, 0)}">Wait for a later paycheck…</button>`}</p>` : ''}
    <div class="pay-table">${h.shifts.map(shift).join('')}${H && !H.row ? shiftForm(H) : ''}</div>
    <p class="ph-under">${h.setUp && !H ? '<button class="link" data-act="payHshiftOpen" data-row="0">+ Add a shift</button>' : '<span></span>'}<span>${h.hours} hrs · <b>${money(h.total)}</b></span></p></div>`;
}
async function payHourlyAct(a, d) {
  const P = S.pay, p = payPerson(), h = p && p.hourly, co = S.staffCo[P.cohort];
  const call = (action, extra) => payDo(() => StaffApi.call(action, { cohort: P.cohort, name: p.name, ...extra }));
  switch (a) {
    case 'payHjobOpen': {
      const first = ((co.days || []).find(x => x.date) || {}).date || todayIso();
      P.hjob = { what: h ? h.what : 'Academy Week prep', rate: h ? String(h.rate) : '' };
      S.drafts['hj-start'] = h && h.start ? h.start : todayIso(); S.drafts['hj-end'] = h && h.end ? h.end : addDays(first, -1);
      render(); return true;
    }
    case 'payHjobCancel': P.hjob = null; render(); return true;
    case 'payHjobSave': {
      const J = P.hjob;
      await call('adminHourlyJob', { what: J.what, rate: String(J.rate).replace(/[$,]/g, ''), start: S.drafts['hj-start'] || '', end: S.drafts['hj-end'] || '' });
      if (!P.err) P.hjob = null; render(); return true;
    }
    case 'payHjobDel': if (!confirm('Remove hourly work for ' + p.name + '?')) return true; await call('adminHourlyJob', { del: true }); if (!P.err) P.hjob = null; render(); return true;
    case 'payHshiftOpen': {
      const x = h.shifts.find(y => y.row === Number(d.row));
      P.hshift = x ? { row: x.row, start: milT(x.start), end: milT(x.end), did: x.did || '' } : { row: 0, start: '', end: '', did: '' };
      S.drafts['hs-date'] = x ? x.date : (todayIso() > h.end ? h.end : todayIso() < h.start ? h.start : todayIso()); render(); return true;
    }
    case 'payHshiftCancel': P.hshift = null; render(); return true;
    case 'payHshiftSave': {
      const H = P.hshift;
      await call('adminHourlyShift', { row: H.row || 0, date: S.drafts['hs-date'] || '', start: H.start, end: H.end, did: H.did.trim() });
      if (!P.err) P.hshift = null; render(); return true;
    }
    case 'payHshiftDel': if (!confirm('Delete this shift?')) return true; await call('adminHourlyShift', { row: Number(d.row), del: true }); return true;
    case 'payHwaitNow': // (back to paying it on its own: the banner asks right away)
      await payDo(async () => { const out = await StaffApi.call('adminHourlyWait', { cohort: P.cohort, name: p.name, to: '', cohortData: true }); S.payDue = out.pay || []; keepCopy('paydue', S.payDue); return out; });
      return true;
    case 'payHreopen': if (!confirm('Reopen ' + p.name.split(' ')[0] + '’s hourly work? Their shifts unlock and their signature comes off until they sign again.')) return true; await call('adminHourlyReopen', {}); return true;
  }
  return false;
}
/* ---------- Pay banner (top of every page) ----------
   From the Staff script (adminPayDue, every 15 minutes while the app is open): someone's last Academy Week day, from 2:30 pm
   that day until they're paid, and signed hourly work with shifts not paid yet. Each name opens their Pay window;
   Later hides who's on it for 2 hours (this device). */
const PAY_BANNER_MIN = 14 * 60 + 30, PAY_SNOOZE_MS = 2 * 3600e3, PAY_DUE_EVERY = 15 * 60e3;
const localIso = at => at ? new Date(at).toLocaleDateString('en-CA') : ''; // (yyyy-mm-dd on this computer's clock)
const payKey = x => x.name + '|' + x.cohort;
let payDueAt = 0, payDueBusy = false, payBannerWas = '';
function paySnoozes() { try { return JSON.parse(localStorage.getItem('payBannerSnooze') || '{}') || {}; } catch { return {}; } }
async function loadPayDue() {
  if (payDueBusy || !staffReady() || !S.user) return;
  payDueBusy = true;
  try { const out = await StaffApi.call('adminPayDue', {}); S.payDue = out.pay || []; keepCopy('paydue', S.payDue); payDueAt = Date.now(); }
  catch (e) { console.warn('Pay banner:', e.message); payDueAt = Date.now() - PAY_DUE_EVERY + 2 * 60e3; } // (try again in 2 minutes)
  payDueBusy = false; render();
}
function payBannerItems() {
  const t = todayIso(), now = new Date(), min = now.getHours() * 60 + now.getMinutes(), sn = paySnoozes();
  if (!S.payDue) S.payDue = keepCopy('paydue'); // (the copy from last time, until the fresh one comes)
  // Hourly work shows once signed, unless it's waiting for a later paycheck: then on that pay day, like Academy Week pay.
  const due = (S.payDue || []).filter(x => (x.about > 0 || x.missing) && ((x.hourly && !x.waitFor) || x.lastDay < t || (x.lastDay === t && min >= PAY_BANNER_MIN)));
  // Waiting hourly work for someone whose Academy Week pay is due too: one line for them (with: what's folded in).
  const goesWith = (x, y) => x.waitFor && !y.hourly && y.cohort === x.waitFor && y.name === x.name;
  return due.filter(x => !due.some(y => goesWith(x, y))).map(y => {
    const w = due.filter(x => goesWith(x, y)), add = w.reduce((t2, x) => t2 + x.amount, 0);
    return w.length ? { ...y, with: w, amount: y.amount + add, about: y.about + add } : y;
  }).filter(x => !(sn[payKey(x)] > Date.now()));
}
function payBanner() {
  const items = payBannerItems();
  if (!items.length) return '';
  const why = x => x.waitFor ? x.cohort + ' hourly work, with the ' + x.waitFor + ' paycheck'
    : x.hourly ? 'hourly work signed' + (x.today ? '' : ' ' + shortDay(x.signedOn)) : x.today ? 'last day today' : 'since ' + shortDay(x.lastDay);
  const incl = x => x.with ? ` <span class="muted small">(includes ${money(x.with.reduce((t2, w) => t2 + w.amount, 0))} ${x.with.map(w => esc(w.cohort)).join(' + ')} hourly work)</span>` : '';
  const amt = x => (x.missing ? 'about ' : '') + money(x.missing ? x.about : x.amount);
  const name = x => `<button class="link-btn pb-name" data-act="payOpen" data-name="${esc(x.name)}" data-cohort="${esc(x.cohort)}" title="${esc(x.cohort)}${x.hourly ? ' hourly work' : ' Academy Week'}: open their Pay window">${esc(x.name)}</button>`;
  const one = items.length === 1 && items[0];
  return `<div class="pay-banner" role="status"><span class="pb-ico" aria-hidden="true">💵</span>
    <span class="pb-txt">${one ? `Pay ${name(one)} · <b>${amt(one)}</b> · <span class="muted">${why(one)}</span>${incl(one)}${one.missing ? ' <span class="muted small">(times not in yet)</span>' : ''}`
      : `Time to pay: ${items.map(x => `${name(x)} <span class="muted small">${amt(x)}</span>`).join(' · ')}`}</span>
    ${one ? `<button class="btn small primary" data-act="payOpen" data-name="${esc(one.name)}" data-cohort="${esc(one.cohort)}">${one.hourly && !one.waitFor ? 'Pay now' : 'Pay'}</button>` : ''}
    ${one && one.hourly && !one.waitFor ? `<button class="btn small" data-act="payWaitOpen" data-name="${esc(one.name)}" data-cohort="${esc(one.cohort)}" data-amount="${one.amount}">Wait…</button>` : ''}
    <button class="link" data-act="payBannerLater" title="Hide for 2 hours">Later</button></div>`;
}
// Every 30 seconds: ask the Staff script again after 15 minutes, and redraw when the banner should change (2:30 pm, a snooze ending).
setInterval(() => {
  if (!S || !S.user || !staffReady()) return;
  if (Date.now() - payDueAt >= PAY_DUE_EVERY) { loadPayDue(); return; }
  const now = payBannerItems().map(payKey).join(';');
  if (now !== payBannerWas) { payBannerWas = now; render(); }
}, 30000);

// Wait…: which Academy Week paycheck someone's signed hourly work goes with (S.payWait; Staff script adminPayWeeks / adminHourlyWait).
function payWaitModal() {
  const W = S.payWait, first = W.name.split(' ')[0];
  const list = W.weeks == null ? '<p class="loading">Loading…</p>' : !W.weeks.length ? '<p class="empty">No upcoming Academy Weeks with dates yet.</p>'
    : `<div class="pw-weeks">${W.weeks.map(w => `<label class="pw-week"><input type="radio" name="pw-week" data-act="payWaitPick" data-v="${esc(w.cohort)}" ${W.pick === w.cohort ? 'checked' : ''}>
        <span><b>${esc(w.cohort)} Academy Week</b> <span class="muted small">· paid ${shortDay(w.payDay)}</span>${w.working ? ' <span class="tag-soft sage-soft">working</span>' : ''}</span></label>`).join('')}</div>`;
  return `<div class="overlay" data-act="payWaitClose"><div class="modal confirm pay-wait" data-stop>
    <div class="modal-head"><h2>Wait to pay</h2><button class="x big" data-act="payWaitClose" aria-label="Close">×</button></div>
    <div class="modal-body"><p>Pay ${esc(first)}’s ${esc(W.cohort)} hourly work (<b>${money(Number(W.amount) || 0)}</b>) with which paycheck?</p>${list}
      ${W.err ? `<div class="alert">${esc(W.err)}</div>` : ''}
      <p class="muted small">The pay banner and Morning Email skip it until that pay day. Then it shows on the banner (in one line with their Academy Week pay, if they’re working that week).</p></div>
    <div class="modal-foot"><button class="link" data-act="payWaitClose">Cancel</button><button class="btn primary" data-act="payWaitSave" ${W.busy || !W.pick ? 'disabled' : ''}>${W.busy ? 'Saving…' : 'Wait'}</button></div>
  </div></div>`;
}
function staffModals() { return (S.pay ? payModal() + (S.pay.check ? checkModal() : '') : '') + (S.payWait ? payWaitModal() : '') + (S.staffEd ? staffEdModal() : '') + (S.staffQrOpen ? staffQrModal() : '') + (S.shirtsOpen ? shirtsModal() : '') + staffingModals(); }
/* ---------- Staff Shirts (the header's shirt icon) ----------
   One shirt each (and a quarter zip for the regulars), logo on the front. Instructor style (Dark Heather, INSTRUCTOR on
   the back): EC & Equivalent, Non-Certified Instructors and volunteers. Patients & Assistants: Graphite Heather, nothing
   on the back. Quarter zips match their shirt color, nothing on the back. Sizes come from the edit window
   (meta/staffSizes); the links and who's made are in meta/staffShirts. Inactive staff are left off. */
const SHIRT_SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
const SHIRT_ICON = '<svg viewBox="0 0 24 24"><path d="M9 3.5l-5 2.5-1.5 4.5 3.5 1.5V20.5h12V12l3.5-1.5L20 6l-5-2.5c-.5 1.5-1.6 2.3-3 2.3S9.5 5 9 3.5z"/></svg>';
const NINJA_URL = 'https://ninjatransfers.com/pages/welcome?tab=my-orders'; // (the logo transfers: Ninja Transfers, your orders)
const PRINT_ICON = '<svg viewBox="0 0 24 24"><path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/><path d="M17 12h.01"/></svg>';
const staffSize = name => (S.staffSizes || {})[fbKey(name)] || {};
const shirtLinks = () => (S.staffShirts && S.staffShirts.links) || {};
const shirtMade = (name, k) => !!((((S.staffShirts && S.staffShirts.made) || {})[fbKey(name)] || {})[k]);
const sizeSel = id => `<select id="${id}" data-draft="${id}"><option value="">Pick a size</option>${SHIRT_SIZES.map(z => `<option ${S.drafts[id] === z ? 'selected' : ''}>${z}</option>`).join('')}</select>`;
function shirtsModal() {
  const a = S.staffAll || { people: [] }, people = a.people.filter(p => !p.inactive);
  const inst = p => ['EC & Equivalent', 'Non-Certified Instructor', 'Volunteer'].includes(p.role), oth = p => ['Assistant', 'Patient'].includes(p.role);
  const links = shirtLinks();
  const linkLine = k => S.shirtLinkEd === k
    ? `<span class="shirt-link-ed"><input id="shirt-link" data-draft="shirt-link" value="${esc(S.drafts['shirt-link'] || '')}" placeholder="Paste the link" autocomplete="off">
        <button class="btn tiny" data-act="shirtLinkSave">Save</button><button class="link" data-act="shirtLinkCancel">Cancel</button></span>`
    : `${links[k] ? `<a href="${esc(links[k])}" target="_blank" rel="noopener" data-chrome>Open link ↗</a>` : '<span class="muted small">No link yet</span>'}
       <button class="eye" data-act="shirtLinkEd" data-k="${k}" title="${links[k] ? 'Change' : 'Add'} the link" aria-label="Edit link">${ICONS.pencil}</button>`;
  const section = (title, key, note, list, k) => {
    const sizeOf = p => k === 'zip' ? staffSize(p.name).zip : staffSize(p.name).shirt;
    const counts = SHIRT_SIZES.map(z => [z, list.filter(p => sizeOf(p) === z).length]).filter(([, n]) => n);
    const made = list.filter(p => shirtMade(p.name, k)).length;
    return `<section class="shirt-sec"><div class="shirt-head"><h3>${title}</h3><span class="shirt-link">${linkLine(key)}</span></div>
      <p class="muted small">${note}${list.length ? ` · ${made} of ${list.length} made` : ''}</p>
      ${counts.length ? `<p class="shirt-counts">${counts.map(([z, n]) => `<span><b>${n}</b> ${z}</span>`).join('')}</p>` : ''}
      ${list.length ? `<ul class="shirt-list">${list.sort((x, y) => x.name.localeCompare(y.name)).map(p => `<li>
        <label class="check-line"><input type="checkbox" data-act="shirtMade" data-name="${esc(p.name)}" data-k="${k}" ${shirtMade(p.name, k) ? 'checked' : ''}> <span>${esc(p.name)}</span></label>
        <span class="${sizeOf(p) ? '' : 'tbd small'}">${esc(sizeOf(p) || 'no size yet')}</span></li>`).join('')}</ul>` : '<p class="empty">Nobody yet.</p>'}
    </section>`;
  };
  const zips = p => staffSize(p.name).zipOn;
  return `<div class="overlay" data-act="shirtsClose"><div class="modal shirts-modal" data-stop>
    <div class="modal-head"><h2>Staff Shirts</h2><span class="panel-actions">
      <a class="icon-btn" href="${NINJA_URL}" target="_blank" rel="noopener" data-chrome title="Ninja Transfers (your orders)" aria-label="Ninja Transfers">${PRINT_ICON}</a>
      <button class="x big" data-act="shirtsClose" aria-label="Close">×</button></span></div>
    <div class="modal-body pad-top">
      <div class="shirt-grid">
        ${section('Instructor shirts', 'instShirt', 'Dark Heather · <b>INSTRUCTOR</b> on the back', people.filter(inst), 'shirt')}
        ${section('Patient &amp; Assistant shirts', 'othShirt', 'Graphite Heather · nothing on the back', people.filter(oth), 'shirt')}
        ${section('Instructor quarter zips', 'instZip', 'Dark Heather · nothing on the back', people.filter(p => inst(p) && zips(p)), 'zip')}
        ${section('Patient &amp; Assistant quarter zips', 'othZip', 'Graphite Heather · nothing on the back', people.filter(p => oth(p) && zips(p)), 'zip')}
      </div>
    </div></div></div>`;
}
// The Staff Portal's link and QR code (the header's QR icon): to show a new staff member where to sign up.
function staffQrModal() {
  return `<div class="overlay qr-overlay" data-act="staffQrClose"><div class="modal small-modal staff-qr-modal" data-stop>
    <div class="modal-head"><h2>Staff Portal<small>schedule and timesheets</small></h2><button class="x big" data-act="staffQrClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <p class="center staff-link"><a href="${STAFF_PORTAL_URL}" target="_blank" rel="noopener" data-chrome>${STAFF_PORTAL_URL.replace('https://', '')}</a>
        <button class="eye" data-act="staffCopyLink" title="Copy link" aria-label="Copy link"><svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg></button></p>
      <div class="staff-qr" id="staffQr"></div>
    </div></div></div>`;
}

/* ---------- Writing the check (Pay → this → Check given · Paid) ---------- */
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function numWords(n) {
  if (n === 0) return 'zero';
  const under1000 = x => { const h = Math.floor(x / 100), r = x % 100;
    const rest = r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : '');
    return [h ? ONES[h] + ' hundred' : '', rest].filter(Boolean).join(' '); };
  const parts = [[1e6, 'million'], [1e3, 'thousand'], [1, '']].map(([v, name]) => { const x = Math.floor(n / v) % 1000; return x ? under1000(x) + (name ? ' ' + name : '') : ''; });
  return parts.filter(Boolean).join(' ');
}
// "$345.00" → "Three hundred forty-five and 00/100"
function checkWords(amount) {
  const cents = Math.round(amount * 100), d = Math.floor(cents / 100), c = cents % 100;
  const w = numWords(d);
  return w.charAt(0).toUpperCase() + w.slice(1) + ' and ' + String(c).padStart(2, '0') + '/100';
}
function nextCheckNo() { const last = String(keepCopy('lastCheck') || ''); return /^\d+$/.test(last) ? String(Number(last) + 1) : ''; }
function checkModal() {
  const P = S.pay, p = payPerson(), un = p.unsigned || [];
  const today = new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
  return `<div class="overlay check-overlay" data-act="payCheckClose"><div class="modal small-modal check-modal" data-stop>
    <div class="modal-head"><h2>Write the check</h2><button class="x big" data-act="payCheckClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <div class="check-face">
        <div class="cf-top"><span>Date <b>${today}</b></span><label>No. <input id="pay-check" data-draft="pay-check" value="${esc(S.drafts['pay-check'] ?? '')}" inputmode="numeric" autocomplete="off" placeholder="1001"></label></div>
        <div class="cf-row"><span class="cf-label">Pay to the order of</span><b class="cf-line">${esc(p.name)}</b><b class="cf-amt">${money(p.unpaid)}</b></div>
        <div class="cf-row"><b class="cf-line cf-words">${esc(checkWords(p.unpaid))}</b><span class="cf-label">dollars</span></div>
        <div class="cf-row"><span class="cf-label">Memo</span><span class="cf-line">${esc(P.cohort)} Academy Week</span></div>
      </div>
      ${un.length ? `<p class="pay-sign-note"><span>${un.length} day${un.length === 1 ? ' isn’t' : 's aren’t'} signed yet (${un.map(shortDay).join(', ')}). You can still pay; the timesheet will show ${un.length === 1 ? 'it' : 'them'} as not signed.</span></p>` : ''}
      ${P.err ? `<div class="alert">${esc(P.err)}</div>` : ''}
    </div>
    <div class="modal-foot pay-foot"><button class="link" data-act="payCheckClose">Cancel</button>
      <button class="btn primary" data-act="payMark" ${P.busy ? 'disabled' : ''}>${P.busy ? 'Saving…' : 'Check given · Paid'}</button></div>
  </div></div>`;
}

// Typing in the Pay window (times, role, the flat-rate line).
function staffInput(t) {
  if (foodInput(t)) return true;
  if (t.id === 'stf-o-pay') { S.drafts['stf-o-pay'] = t.value; render(); setTimeout(() => { const x = document.getElementById(t.value === 'hourly' ? 'stf-o-rate' : 'stf-o-amt'); if (x) x.focus(); }, 0); return true; }
  if (t.id === 'stf-o-kind') { S.drafts['stf-o-kind'] = t.value; render(); if (t.value === 'Other') setTimeout(() => { const x = document.getElementById('stf-o-what'); if (x) x.focus(); }, 0); return true; }
  if (t.dataset.payf && S.pay) {
    const d = t.dataset.date, co = S.staffCo[S.pay.cohort], p = co && co.people.find(x => x.name === S.pay.name || x.staffName === S.pay.name);
    const day = p && p.days.find(x => x.date === d);
    // Pay as, on a day without times yet: saved right away (the portal and estimates use it from then on).
    if (t.dataset.payf === 'role' && day && !day.row && !S.pay.ed[d]) { payAsSet(p.name, d, t.value); return true; }
    const ed = S.pay.ed[d] = S.pay.ed[d] || { role: day.role, start: milT(day.start), end: milT(day.end) };
    if (t.dataset.payf === 'role') ed.role = t.value;
    else { const digits = t.value.replace(/\D/g, '').slice(0, 4); if (t.value !== digits) t.value = digits; ed[t.dataset.payf] = digits; }
    render(); return true;
  }
  if (t.dataset.payhj && S.pay && S.pay.hjob) { S.pay.hjob[t.dataset.payhj] = t.value; return true; }
  if (t.dataset.payhs && S.pay && S.pay.hshift) { let v = t.value; if (t.dataset.payhs !== 'did') { v = v.replace(/\D/g, '').slice(0, 4); if (t.value !== v) t.value = v; } S.pay.hshift[t.dataset.payhs] = v; return true; }
  if (t.dataset.payflat && S.pay && S.pay.flat) { S.pay.flat[t.dataset.payflat] = t.value; if (t.dataset.payflat === 'kind') render(); return true; }
  return false;
}
function staffEscape() {
  if (S.payWait) { if (!S.payWait.busy) S.payWait = null; return true; }
  if (staffingEscape()) return true;
  if (S.staffQrOpen) { S.staffQrOpen = false; return true; }
  if (S.shirtsOpen) { if (S.shirtLinkEd) S.shirtLinkEd = null; else S.shirtsOpen = false; return true; }
  if (S.staffEd) { if (S.staffEd.busy) return true; S.staffEd = null; return true; }
  if (S.pay && (S.pay.hjob || S.pay.hshift)) { S.pay.hjob = null; S.pay.hshift = null; return true; }
  if (S.pay && S.pay.check) { if (S.pay.busy) return true; S.pay.check = false; return true; }
  if (S.pay) { if (S.pay.busy) return true; S.pay = null; return true; }
  return false;
}

function payAsSet(name, date, role) {
  const P = S.pay;
  return payDo(async () => { const out = await StaffApi.call('adminPayAs', { cohort: P.cohort, name, date, role }); toast(`${shortDay(date)}: paid as ${role}.`); return out; });
}
async function payDo(fn) {
  const P = S.pay; P.busy = true; P.err = ''; render();
  try { const out = await fn(); if (out && out.people) { S.staffCo[P.cohort] = out; keepCopy('staffco-' + P.cohort, out); } staffFresh.all = false; }
  catch (e) { P.err = e.message; }
  P.busy = false; render();
}

async function staffAct(a, el = {}) {
  if (a.startsWith('stf')) return staffingAct(a, el);
  const d = el.dataset || {};
  if (a.startsWith('food')) return foodAct(a, d);
  if (/^payH/.test(a) && S.pay) return payHourlyAct(a, d);
  switch (a) {
    case 'staffRefresh': S.staffAllErr = null; loadStaffAll(true); return true;
    case 'payLink': S.adminPanel = d.k === 'docs'
      ? { name: 'Payroll Documents', url: 'https://drive.google.com/embeddedfolderview?id=' + PAYROLL_DOCS + '#list', chrome: 'https://drive.google.com/drive/folders/' + PAYROLL_DOCS }
      : { name: 'Staff Directory', url: STAFF_DIR_SHEET }; render(); return true;
    case 'w9Info': toast('They fill out their W-9 on the Staff Portal (the person icon → W-9). This checks itself off when it’s in.'); return true;
    case 'fbOpen': S.fbOpen = d.who; render(); return true;
    case 'fbClose': S.fbOpen = null; render(); return true;
    case 'staffQrOpen': S.staffQrOpen = true; render(); return true;
    case 'shirtsOpen': S.shirtsOpen = true; S.shirtLinkEd = null; render(); return true;
    case 'shirtsClose': S.shirtsOpen = false; S.shirtLinkEd = null; render(); return true;
    case 'shirtMade': await Store.set('meta/staffShirts', { made: { [fbKey(d.name)]: { [d.k]: !shirtMade(d.name, d.k) } } }); return true;
    case 'shirtLinkEd': S.shirtLinkEd = d.k; S.drafts['shirt-link'] = (shirtLinks()[d.k] || ''); render(); setTimeout(() => { const x = document.getElementById('shirt-link'); if (x) x.focus(); }, 0); return true;
    case 'shirtLinkCancel': S.shirtLinkEd = null; render(); return true;
    case 'shirtLinkSave': {
      const v = String(S.drafts['shirt-link'] || '').trim();
      if (v && !/^https?:\/\//i.test(v)) { toast('Paste the whole link (starting with https://).'); return true; }
      await Store.set('meta/staffShirts', { links: { [S.shirtLinkEd]: v } }); S.shirtLinkEd = null; render(); return true;
    }
    case 'staffQrClose': S.staffQrOpen = false; render(); return true;
    case 'staffCopyLink': try { await navigator.clipboard.writeText(STAFF_PORTAL_URL); toast('Link copied.'); } catch { toast(STAFF_PORTAL_URL); } return true;
    case 'payOpen': {
      if (!staffReady()) { toast('The Staff Apps Script isn’t connected yet.'); return true; }
      const cohort = d.cohort || S.cohortKey;
      S.pay = { cohort, name: d.name, ed: {}, flat: null, busy: false, err: '', pdfUrl: '', check: false }; S.drafts['pay-check'] = '';
      render();
      await loadStaffCohort(cohort, true); // (always the latest here: this is where money gets marked paid)
      return true;
    }
    case 'payClose': if (S.pay && !S.pay.busy) { S.pay = null; render(); loadPayDue(); } return true; // (the pay banner: paid people drop off)
    case 'payWaitOpen': {
      if (!staffReady()) { toast('The Staff Apps Script isn’t connected yet.'); return true; }
      const W = S.payWait = { name: d.name, cohort: d.cohort, amount: d.amount, weeks: null, pick: '', busy: false, err: '' }; render();
      try { W.weeks = (await StaffApi.call('adminPayWeeks', { name: d.name })).weeks || []; const w = W.weeks.find(x => x.working) || W.weeks[0]; W.pick = w ? w.cohort : ''; }
      catch (e) { W.weeks = []; W.err = e.message; }
      render(); return true;
    }
    case 'payWaitPick': if (S.payWait) { S.payWait.pick = d.v; render(); } return true;
    case 'payWaitClose': if (S.payWait && !S.payWait.busy) { S.payWait = null; render(); } return true;
    case 'payWaitSave': {
      const W = S.payWait; if (!W || !W.pick || W.busy) return true;
      W.busy = true; W.err = ''; render();
      try {
        const inPay = S.pay && S.pay.cohort === W.cohort;
        const out = await StaffApi.call('adminHourlyWait', { name: W.name, cohort: W.cohort, to: W.pick, cohortData: inPay });
        S.payDue = out.pay || []; keepCopy('paydue', S.payDue);
        if (inPay && out.people) { S.staffCo[W.cohort] = out; keepCopy('staffco-' + W.cohort, out); }
        const w = W.weeks.find(x => x.cohort === W.pick); S.payWait = null; staffFresh.all = false;
        toast(`Waiting for the ${W.pick} paycheck${w ? ' (' + shortDay(w.payDay) + ')' : ''}.`);
      } catch (e) { W.busy = false; W.err = e.message; }
      render(); return true;
    }
    case 'payBannerLater': { // (hides who's on it now for 2 hours; anyone new still shows)
      const sn = paySnoozes(), until = Date.now() + PAY_SNOOZE_MS;
      payBannerItems().forEach(x => { sn[payKey(x)] = until; });
      try { localStorage.setItem('payBannerSnooze', JSON.stringify(sn)); } catch { /* fine */ }
      render(); return true;
    }
    case 'paySaveDay': {
      const P = S.pay, ed = P.ed[d.date], name = payPerson().name;
      await payDo(async () => { const out = await StaffApi.call('adminSaveDay', { cohort: P.cohort, name, date: d.date, role: ed.role, start: ed.start, end: ed.end }); delete P.ed[d.date]; return out; });
      return true;
    }
    case 'payClearDay': {
      if (!confirm('Clear this day’s times?')) return true;
      const P = S.pay, name = payPerson().name;
      await payDo(async () => { const out = await StaffApi.call('adminSaveDay', { cohort: P.cohort, name, date: d.date, clear: true }); delete P.ed[d.date]; return out; });
      return true;
    }
    case 'payFlatOpen': { const co = S.staffCo[S.pay.cohort], p = payPerson(); S.pay.flat = { kind: 'extra', date: (p.days[p.days.length - 1] || co.days[0] || {}).date || '', desc: '', amount: '' }; render(); setTimeout(() => { const x = document.getElementById('pay-fdesc'); if (x) x.focus(); }, 0); return true; }
    case 'payFlatCancel': S.pay.flat = null; render(); return true;
    case 'payFlatAdd': {
      const P = S.pay, f = P.flat;
      await payDo(async () => { const out = await StaffApi.call('adminFlat', { cohort: P.cohort, name: payPerson().name, date: f.date, desc: f.desc, amount: f.amount, kind: f.kind }); P.flat = null; return out; });
      return true;
    }
    case 'payFlatDel': {
      if (!confirm('Delete this line?')) return true;
      const P = S.pay;
      await payDo(() => StaffApi.call('adminFlat', { cohort: P.cohort, name: payPerson().name, row: Number(d.row), del: true }));
      return true;
    }
    case 'paySign': case 'paySignAll': {
      const P = S.pay, p = payPerson(), dates = a === 'paySignAll' ? [...(p.unsigned || [])] : [d.date];
      const days = p.days.filter(x => dates.includes(x.date));
      const what = days.map(x => `${shortDay(x.date)} ${milT(x.start)}–${milT(x.end)}`).join(' · ');
      const png = await sigPadOpen(`${p.name} signs ${dates.length > 1 ? dates.length + ' days' : shortDay(dates[0])}`, `${p.name.split(' ')[0]} signs with the trackpad or mouse. ${what}`);
      if (!png) return true;
      await payDo(async () => {
        const out = await StaffApi.call('adminSign', { cohort: P.cohort, name: p.name, dates, png }); toast('Signed.');
        StaffApi.call('adminRefreshTimesheet', { cohort: P.cohort, name: p.name }).catch(() => {}); // (the timesheet PDF catches up in the background)
        return out;
      });
      return true;
    }
    case 'payCheckOpen': {
      if (staffLoading['co:' + S.pay.cohort]) { toast('Checking for the latest first… one moment.'); return true; }
      const P = S.pay;
      const dirty = payPerson().days.some(x => { const e = P.ed[x.date]; return e && (e.role !== x.role || e.start !== milT(x.start) || e.end !== milT(x.end)); });
      if (dirty && !confirm('A day has changes that aren’t saved. Pay without them?')) return true;
      if (!S.drafts['pay-check']) S.drafts['pay-check'] = nextCheckNo();
      P.check = true; P.err = ''; render();
      setTimeout(() => { const x = document.getElementById('pay-check'); if (x) { x.focus(); x.select(); } }, 0);
      return true;
    }
    case 'payCheckClose': if (S.pay && !S.pay.busy) { S.pay.check = false; render(); } return true;
    case 'payMark': {
      const P = S.pay, check = String(S.drafts['pay-check'] || '').trim().replace(/^#/, '');
      if (!check) { toast('Type the check number.'); return true; }
      await payDo(async () => {
        const out = await StaffApi.call('adminMarkPaid', { cohort: P.cohort, name: payPerson().name, check });
        P.ed = {}; P.check = false; P.pdfUrl = out.pdfUrl || ''; keepCopy('lastCheck', check);
        if (out.pdfErr) P.err = 'Paid, but the timesheet PDF wasn’t saved: ' + out.pdfErr;
        toast('Paid · ' + money(out.paidTotal) + ' · Check #' + check);
        return out;
      });
      return true;
    }
    case 'payUndo': {
      if (!confirm('Mark this as not paid? (The timesheet PDF goes to the trash.)')) return true;
      const P = S.pay;
      await payDo(async () => { const out = await StaffApi.call('adminUnpay', { cohort: P.cohort, name: payPerson().name }); P.pdfUrl = ''; return out; });
      return true;
    }
    case 'payPdf': {
      const P = S.pay;
      if (P.pdfUrl) { window.open(P.pdfUrl, '_blank', 'noopener'); return true; }
      P.busy = true; render();
      try { const out = await StaffApi.call('adminTimesheetPdf', { cohort: P.cohort, name: payPerson().name }); P.pdfUrl = out.url; window.open(out.url, '_blank', 'noopener'); }
      catch (e) { P.err = e.message; }
      P.busy = false; render(); return true;
    }
    case 'staffEdOpen': {
      const p = d.name && S.staffAll ? S.staffAll.people.find(x => x.name === d.name) : null;
      const base = p || { name: d.new || '', role: '', phone: '', email: '', notes: '', emergency: {} };
      Object.entries({ name: base.name, role: base.role || base.roleText, phone: base.phone, email: base.email, notes: base.notes,
        emName: (base.emergency || {}).name, emPhone: (base.emergency || {}).phone, emRel: (base.emergency || {}).relation })
        .forEach(([k, v]) => { S.drafts['se-' + k] = v || ''; });
      S.drafts['se-evalName'] = (S.evalNames || {})[fbKey(base.name)] || '';
      S.drafts['se-also'] = staffAlso(base.name);
      { const z = staffSize(base.name); S.drafts['se-shirt'] = z.shirt || ''; S.drafts['se-zip'] = z.zip || ''; S.drafts['se-zipOn'] = !!z.zipOn; }
      { const c = (p && p.cert) || {}; S.drafts['se-certType'] = ceuType(c); S.drafts['se-certNum'] = c.num || ''; S.drafts['se-certPre'] = !!c.pre; S.drafts['se-certEc'] = !!c.ec; }
      const w9 = (p && p.w9) || {};
      S.staffEd = { orig: p ? p.name : '', account: p ? p.account : false, inactive: !!(p && p.inactive), busy: false, err: '',
        w9On: !!w9.on, w9Date: w9.date || '', w9Paper: !!(w9.on && w9.paper), w9PaperWas: !!(w9.on && w9.paper) };
      render(); setTimeout(() => { const x = document.getElementById('se-' + (p ? 'phone' : 'name')); if (x) x.focus(); }, 0);
      return true;
    }
    case 'staffEdInactive': S.staffEd.inactive = !S.staffEd.inactive; render(); return true;
    case 'staffEdZip': S.drafts['se-zipOn'] = !S.drafts['se-zipOn']; render(); return true;
    case 'staffEdW9Paper': S.staffEd.w9Paper = !S.staffEd.w9Paper; render(); return true;
    case 'staffEdCertEc': S.drafts['se-certEc'] = !S.drafts['se-certEc']; render(); return true;
    case 'staffEdCertPre': S.drafts['se-certPre'] = !S.drafts['se-certPre']; render(); return true;
    case 'staffAway': S.staffShowAway = !S.staffShowAway; render(); return true;
    case 'staffEdClose': if (S.staffEd && !S.staffEd.busy) { S.staffEd = null; render(); } return true;
    case 'staffEdHourly': { // (their Pay window for the next Academy Week, open to the hourly setup if there's none yet)
      const wk = nextWeek(S.staffAll), name = S.staffEd && S.staffEd.orig;
      if (!wk || !name || S.staffEd.busy) return true;
      S.staffEd = null;
      await staffAct('payOpen', { dataset: { name, cohort: wk.cohort } });
      const p = S.pay && S.pay.name === name && S.staffCo[wk.cohort] && payPerson();
      if (p && !p.hourly && !S.pay.hjob) await payHourlyAct('payHjobOpen', {});
      return true;
    }
    case 'staffEdSave': {
      const e = S.staffEd, g = k => String(S.drafts['se-' + k] || '').trim();
      if (!g('name')) { e.err = 'Type their name.'; render(); return true; }
      // CEUs: sent only when it changed (all blank = cleared).
      const cWas = ((S.staffAll && S.staffAll.people.find(x => x.name === e.orig)) || {}).cert || null, w = cWas || {};
      const cNum = g('certNum').replace(/^[A-Za-z]/, '').replace(/\D/g, ''), cType = g('certType'), cPre = !!S.drafts['se-certPre'], cEc = !!S.drafts['se-certEc'];
      const cNew = cType || cNum || cPre || cEc ? { type: cType, num: cNum, pre: cPre, ec: cEc } : null;
      const certSame = !cNew ? !cWas || (!ceuType(w) && !w.num && !w.pre && !w.ec) : ceuType(w) === cType && (w.num || '') === cNum && !!w.pre === cPre && !!w.ec === cEc;
      if (cNum && !/^\d{9}$/.test(cNum)) { e.err = 'VAOEMS cert number: 9 digits (no letter in front).'; render(); return true; }
      if (e.orig && g('name') !== e.orig && !confirm(`Change the name from ${e.orig} to ${g('name')}? Their rows on the Payroll tab change too.`)) return true;
      e.busy = true; e.err = ''; render();
      try {
        S.staffAll = await StaffApi.call('adminSavePerson', { orig: e.orig, name: g('name'), role: g('role'), phone: g('phone'), email: g('email'), notes: g('notes'),
          emergency: { name: g('emName'), phone: g('emPhone'), relation: g('emRel') }, inactive: !!e.inactive,
          ...(e.w9Paper !== e.w9PaperWas ? { w9Paper: e.w9Paper } : {}), ...(certSame ? {} : { cert: cNew || { clear: true } }) });
        // Name on forms (the Student Feedback form): kept in the app's database by their name, blank = first name.
        const en = g('evalName'), was = (S.evalNames || {})[fbKey(e.orig || g('name'))] || '';
        if (en !== was || (e.orig && e.orig !== g('name'))) {
          const names = { ...(S.evalNames || {}) };
          if (e.orig) delete names[fbKey(e.orig)];
          if (en) names[fbKey(g('name'))] = en;
          await Store.set('meta/evalNames', { names }, false);
        }
        const al = g('also'), alWas = staffAlso(e.orig || g('name'));
        if (al !== alWas || (e.orig && e.orig !== g('name') && alWas)) {
          const names = { ...(S.staffAlso || {}) };
          if (e.orig) delete names[fbKey(e.orig)];
          if (al) names[fbKey(g('name'))] = al;
          await Store.set('meta/staffAlso', { names }, false);
        }
        // Shirt and quarter zip sizes (app database, by their Staff Directory name).
        const zNew = { shirt: g('shirt'), zip: S.drafts['se-zipOn'] ? g('zip') : '', zipOn: !!S.drafts['se-zipOn'] }, zWas = staffSize(e.orig || g('name'));
        if (JSON.stringify(zNew) !== JSON.stringify({ shirt: zWas.shirt || '', zip: zWas.zip || '', zipOn: !!zWas.zipOn }) || (e.orig && e.orig !== g('name'))) {
          const names = { ...(S.staffSizes || {}) };
          if (e.orig) delete names[fbKey(e.orig)];
          if (zNew.shirt || zNew.zipOn) names[fbKey(g('name'))] = zNew;
          await Store.set('meta/staffSizes', { names }, false);
        }
        S.staffEd = null; toast('Saved to the Staff Directory.');
        if (S.cohortKey) loadStaffCohort(S.cohortKey, true);
        Object.keys(stfFresh).forEach(k => { stfFresh[k] = false; }); // (Scheduling reads Inactive again)
      } catch (err) { e.err = err.message; e.busy = false; }
      render(); return true;
    }
    case 'staffResetPw': {
      const e = S.staffEd;
      if (!confirm(`Reset ${e.orig}'s password? They'll set up their account again (with their name and phone number).`)) return true;
      e.busy = true; render();
      try { S.staffAll = await StaffApi.call('adminResetPassword', { name: e.orig }); e.account = false; toast('Done. They can set up their account again.'); }
      catch (err) { e.err = err.message; }
      e.busy = false; render(); return true;
    }
  }
  return false;
}
function payPerson() {
  const co = S.staffCo[S.pay.cohort];
  return co.people.find(x => x.name === S.pay.name || x.staffName === S.pay.name) || payStub(S.pay.name);
}
// Someone in the Staff Directory with nothing for this cohort yet: an empty Pay window, so hourly work can be set up for them.
function payStub(name) {
  const d = ((S.staffAll && S.staffAll.people) || []).find(x => x.name === name);
  return d ? { name: d.name, staffName: d.name, matched: true, maxRole: d.role || '', phone: d.phone || '', email: d.email || '', account: !!d.account,
    days: [], flats: [], others: [], missing: [], unsigned: [], checks: [], total: 0, unpaid: 0, paid: false, hourly: null } : null;
}

/* ---------- "Finalize staffing" (Course To-Do, 6 weeks before Academy Week) ----------
   Added once to the Course To-Do template, and once to each cohort that already has its Course To-Do
   (checked when its Academy Week has already started). Its button opens Staff → Availability & Staffing for the cohort. */
const STAFFING_ITEM = 'Finalize staffing', STAFFING_TPL = STAFFING_ITEM + ' [due 6 weeks before academy week]';
const isStaffingItem = text => /^finalize staffing/i.test(String(text || '').trim());
let staffingTplTried = false, staffingTried = null;
async function seedStaffingTodo() {
  const st = S.settings;
  if (st && !st.staffingTodo && !staffingTplTried) {
    staffingTplTried = true;
    try {
      if (await Store.claim('meta/settings', 'staffingTodo')) {
        const list = [...(st.courseTodoList || DEFAULTS.courseTodoList)];
        if (!list.some(l => isStaffingItem(tplText(l)))) { list.push(STAFFING_TPL); await Store.quiet.set('meta/settings', { courseTodoList: list }); }
      }
    } catch (e) { console.warn('Staffing to-do template not added:', e.message); }
  }
  const key = S.cohortKey, doc = S.cohortDoc;
  if (!doc || !S.todosLoaded || !doc.ctodoAdded || doc.staffingTodo || staffingTried === key) return; // (a new cohort gets it from the template)
  staffingTried = key;
  try {
    if (!(await Store.claim('cohorts/' + key, 'staffingTodo')) || key !== S.cohortKey) return;
    const id = 'ctodo-' + slug(STAFFING_ITEM);
    if (S.todos.some(t => t.id === id || (t.kind === 'ctodo' && isStaffingItem(t.text))) || (doc.removedRepeats || {})[id]) return;
    const start = S.sheet && S.sheet.academyStart, began = isIsoDate(start) && start <= todayIso();
    await Store.quiet.set(P('todos/' + id), { text: STAFFING_ITEM, done: began, day: SETUP, kind: 'ctodo', order: 99000, created: Date.now(), repeat: true }, false);
  } catch (e) { console.warn('Staffing to-do not added:', e.message); }
}
function staffingLink() {
  return `<button class="btn tiny" data-act="stfGo" data-cohort="${esc(S.cohortKey)}" title="Staff → Availability & Staffing for this cohort">Staffing</button>`;
}

/* ---------- Staff page → Availability & Staffing ----------
   One upcoming Academy Week at a time (the buttons up top). From the Staff script (adminStaffing): the week's days,
   every slot on that cohort's Staffing tab (by its label, like "Instructor 3"), everyone on Staff Directory with their
   availability (what they picked on the Staff Portal, or what you entered: one click per box), and the plan:
     plan.students   your student count (empty = enrolled), plan.stations { date: n },
     plan.draft      { "Instructor 3|2": "Jason Kearney" } picks that aren't on the Staffing tab yet. Staff only see the
                     Staffing tab, so you can move people around here; "Put on the Staffing tab" writes them all.
   Station math: skills days = the fewest stations with 5 or fewer students each (6 each shown as a hint if you're
   short); the last day (psychomotor exam) = 3 stations → 3 instructors + 3 assistants + 3 patients. 1 instructor per
   station; Nick counts like anyone in an Instructor slot (on unless you take him off that day), Bella if you add her. */
const AV_LABEL = { yes: 'Available', maybe: 'Maybe', no: 'Unavailable' };
const AV_NEXT = { '': 'yes', yes: 'maybe', maybe: 'no', no: '' };
const isVolunteer = (co, name) => co.people.some(p => p.role === 'Volunteer' && sameStaff(p.name, name));
const isOwner = name => OWNERS.some(o => sameStaff(o, name));
const OWNERS = ['Nick Brown', 'Bella Brown'];
const stfLoading = {}, stfFresh = {};
const stfKey = () => {
  const weeks = (S.staffAll && S.staffAll.weeks) || [];
  if (S.stfKey && (weeks.some(w => w.cohort === S.stfKey) || (S.stf && S.stf[S.stfKey] && !isTestCohort(S.stfKey)))) return S.stfKey; // (never a test cohort)
  const saved = pref('stfKey');
  return (weeks[0] && weeks[0].cohort) || (saved && !isTestCohort(saved) ? saved : '');
};
async function loadStaffing(cohort, fresh = false) {
  if (!staffReady() || !cohort || stfLoading[cohort]) return;
  S.stf = S.stf || {};
  if (!S.stf[cohort]) { const copy = keepCopy('stf-' + cohort); if (copy) S.stf[cohort] = copy; }
  stfLoading[cohort] = true; S.stfErr = null; render();
  try { S.stf[cohort] = await StaffApi.call('adminStaffing', { cohort, fresh }); stfFresh[cohort] = true; keepCopy('stf-' + cohort, S.stf[cohort]); }
  catch (e) { S.stfErr = e.message; }
  stfLoading[cohort] = false; render();
}
const stfCo = () => (S.stf && S.stf[stfKey()]) || null;
const enrolledCount = co => (stfKey() === S.cohortKey && S.sheet ? attending().length : (co && co.enrolled) || 0);
const studentCount = co => enrolledCount(co); // (always the roster: you staff from it a few weeks out)
// Assistants and Patients: one per station on the exam day, none on other days, plus any you open on the Staffing tab
// itself (an OPEN or a name in an Assistant/Patient row that day: an event or scenario, like the day before the exam).
function dayPlan(co, day) {
  const n = studentCount(co), over = ((co.plan && co.plan.stations) || {})[day.date];
  const i = (co.days || []).filter(x => x.date).findIndex(x => x.date === day.date);
  const onSheet = kind => i < 0 ? 0 : (co.sections || []).filter(s => slotKind(s.role) === kind).flatMap(s => s.rows)
    .filter(r => { const v = cellOf(co, r, i); return v === 'OPEN' || filled(v); }).length;
  if (day.exam) { const st = over != null ? Number(over) : 3; return { stations: st, auto: over == null, need: { Instructor: st, Assistant: Math.max(st, onSheet('Assistant')), Patient: Math.max(st, onSheet('Patient')) } }; }
  const st = over != null ? Number(over) : Math.max(1, Math.ceil(n / 5)), six = Math.max(1, Math.ceil(n / 6));
  return { stations: st, auto: over == null, per: st ? Math.ceil(n / st) : 0, six: six < st ? six : null, need: { Instructor: st, Assistant: onSheet('Assistant'), Patient: onSheet('Patient') } };
}
const slotKind = role => role === 'EC' ? 'Instructor' : role;
const PM_MINUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8"/></svg>', PM_PLUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8M8 4v8"/></svg>';
// Other slots (admin help, photographer…: a flat amount or hourly, never a station): everyone in one that day, plus one empty slot.
function otherSlots(co, i) {
  const rows = co.sections.filter(s => s.role === 'Other').flatMap(s => s.rows);
  if (!rows.length) return [];
  const info = r => ((co.plan && co.plan.other) || {})[r.label + '|' + i] || {};
  const out = rows.map(r => ({ ...r, value: cellOf(co, r, i), draft: isDraft(co, r, i) })).filter(x => filled(x.value)).map(x => ({ ...x, info: info(x) }));
  const spare = rows.find(r => !filled(cellOf(co, r, i)));
  if (spare) out.push({ ...spare, value: 'OPEN', spare: true, info: {} });
  else { const last = rows[rows.length - 1].label, m = last.match(/^(.*?)(\d+)\s*$/), label = m ? m[1] + (Number(m[2]) + 1) : 'Other ' + (rows.length + 1), dv = draftOf(co)[label + '|' + i];
    out.push({ label, cells: [], value: dv !== undefined ? dv : 'OPEN', draft: dv !== undefined, added: true, spare: !filled(dv), info: info({ label }) }); }
  return out;
}
const filled = v => v && v !== 'OPEN' && v !== '—';
const draftOf = co => (co.plan && co.plan.draft) || {};
// What's in a slot with the draft on top, and whether that's a draft pick.
const cellOf = (co, r, i) => { const d = draftOf(co)[r.label + '|' + i]; return d !== undefined ? d : r.cells[i]; };
const isDraft = (co, r, i) => draftOf(co)[r.label + '|' + i] !== undefined;
const sameStaff = (a, b) => { const n = x => String(x || '').toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim(); return !!a && !!b && n(a) === n(b); };
// (Nick and Bella: Available unless you changed that day)
const availOf = (co, name, date) => { const o = (co.owners || []).find(x => sameStaff(x.name, name)); if (o) return (o.avail || {})[date] || { s: 'yes' };
  const p = co.people.find(x => sameStaff(x.name, name)); return p ? (p.avail || {})[date] || null : null; };
const AV_NEXT_OWNER = { yes: 'maybe', maybe: 'no', no: 'yes' };
const shortMd = iso => parseIso(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });

function staffingPage() {
  const key = stfKey();
  if (!key) return '<section class="box"><p class="empty">No Academy Weeks coming up (a cohort needs an Academy Week Start date on its roster).</p></section>';
  if (!stfFresh[key] && !stfLoading[key] && !S.stfErr) setTimeout(() => loadStaffing(key), 0);
  S.stf = S.stf || {};
  const co = S.stf[key] || keepCopy('stf-' + key);
  if (co && !S.stf[key]) S.stf[key] = co;
  if (!co) return S.stfErr ? `<div class="alert">Couldn’t load staffing: ${esc(S.stfErr)} <button class="btn small" data-act="stfRefresh">Try again</button></div>` : '<p class="loading">Loading staffing…</p>';
  if (co.missing) return `<section class="box"><p class="empty">${esc(key)}’s sheet doesn’t have a Staffing tab (with a “Role / Slot” row) yet.${co.staffingUrl ? ` <a href="${esc(co.staffingUrl)}" target="_blank" rel="noopener">Open the sheet ↗</a>` : ''}</p></section>`;
  co.plan = co.plan || { stations: {}, draft: {} };
  return stfAvailBox(co, co.days.filter(d => d.date)) + stfSchedule(co);
}
// The Schedule half (day columns + Send to Staffing tab): the Staff page, and the Prep tab's full-schedule pop-up.
function stfSchedule(co) {
  co.plan = co.plan || { stations: {}, draft: {} };
  const days = co.days.filter(d => d.date);
  const ch = Object.keys(sheetChanges(co)).length;
  const saving = stfPending ? '<span class="stf-saving">Saving…</span>' : S.stfSaved ? '<span class="stf-saved">Saved ✓</span>' : '';
  return `<div class="stf-sched-head ${ch ? 'has' : ''}"><h2>Schedule</h2>${saving}
      ${ch ? `<span>${ch} update${ch === 1 ? '' : 's'} to send to the Staffing tab <span class="muted small">(staff don’t see ${ch === 1 ? 'it' : 'them'} yet)</span></span>
        <span class="stf-sched-actions"><button class="btn primary small" data-act="stfApply" ${S.stfBusy ? 'disabled' : ''}>${S.stfBusy ? 'Saving…' : 'Send to Staffing tab'}</button>
        <button class="link" data-act="stfClearDraft" ${S.stfBusy ? 'disabled' : ''}>Clear</button></span>`
      : '<span class="muted small">Picks are a draft until you send them to the Staffing tab.</span>'}</div>
    <div class="stf-week" style="--n:${days.length}">${days.map((d, i) => stfDay(co, d, i, dayPlan(co, d))).join('')}</div>`;
}
// The slots a day shows for one kind (Instructor / Assistant / Patient): as many as it needs (the station count), in
// Staffing tab order, plus new ones ("Instructor 6") when the tab doesn't have enough rows, plus any row past that
// count that still has someone in it (marked extra, so nobody disappears).
function daySlots(co, i, kind, need) {
  const rows = co.sections.filter(s => slotKind(s.role) === kind).flatMap(s => s.rows);
  if (!rows.length) return [];
  const out = rows.slice(0, need).map(r => ({ ...r, value: cellOf(co, r, i), draft: isDraft(co, r, i) }));
  const last = rows[rows.length - 1].label, m = last.match(/^(.*?)(\d+)\s*$/), base = m ? m[1] : kind + ' ', n0 = m ? Number(m[2]) : rows.length;
  for (let k = rows.length; k < need; k++) {
    const label = base + (n0 + k - rows.length + 1), dv = draftOf(co)[label + '|' + i];
    out.push({ label, cells: [], value: dv !== undefined ? dv : 'OPEN', draft: dv !== undefined, added: true });
  }
  rows.slice(need).forEach(r => { const v = cellOf(co, r, i); if (filled(v)) out.push({ ...r, value: v, draft: isDraft(co, r, i), extra: true }); });
  return out;
}
// What goes on the Staffing tab: every slot of every day as the plan has it (needed slots OPEN until filled, the rest "—"),
// only where that's different from the tab now.
function sheetChanges(co) {
  const out = {}, days = co.days.filter(d => d.date);
  days.forEach((d, i) => {
    const plan = dayPlan(co, d);
    ['Instructor', 'Assistant', 'Patient'].forEach(kind => {
      const rows = co.sections.filter(s => slotKind(s.role) === kind).flatMap(s => s.rows), need = plan.need[kind] || 0;
      if (!rows.length) return;
      rows.forEach((r, k) => {
        const dv = draftOf(co)[r.label + '|' + i], cur = r.cells[i] || '';
        const want = dv !== undefined ? dv : k < need ? (filled(cur) ? cur : 'OPEN') : (filled(cur) ? cur : '—');
        if (want !== cur) out[r.label + '|' + i] = want;
      });
      daySlots(co, i, kind, need).filter(x => x.added).forEach(x => { out[x.label + '|' + i] = x.value; });
    });
    co.sections.filter(s => s.role === 'Other').flatMap(s => s.rows).forEach(r => { // (Other: a name, or "—")
      const dv = draftOf(co)[r.label + '|' + i], cur = r.cells[i] || '', want = dv !== undefined ? (filled(dv) ? dv : '—') : (filled(cur) ? cur : '—');
      if (want !== cur) out[r.label + '|' + i] = want;
    });
    otherSlots(co, i).filter(x => x.added && filled(x.value)).forEach(x => { out[x.label + '|' + i] = x.value; });
  });
  return out;
}
function stfDay(co, d, i, plan) {
  const onDay = name => co.sections.some(s => s.rows.some(r => sameStaff(cellOf(co, r, i), name))) || Object.entries(draftOf(co)).some(([k, v]) => k.endsWith('|' + i) && sameStaff(v, name));
  let open = 0;
  const secs = ['Instructor', 'Assistant', 'Patient'].map(kind => {
    const need = plan.need[kind] || 0, slots = daySlots(co, i, kind, need);
    if (!slots.length) return need ? `<p class="muted small">No ${kind} rows on the Staffing tab.</p>` : '';
    const have = slots.filter(x => !x.extra && filled(x.value)).length;
    open += Math.max(0, need - have);
    if (!need && !slots.some(x => x.extra)) return '';
    return `<div class="stf-sec"><div class="stf-sec-head"><b>${kind}s</b><span class="${have >= need ? 'stf-ok' : 'stf-short'}">${have}/${need}${have < need ? ' · ' + (need - have) + ' open' : ' ✓'}</span></div>
      ${slots.map(x => { const v = x.value, a = filled(v) ? availOf(co, v, d.date) : null;
        return `<button class="stf-slot ${filled(v) ? 'has' : 'open'} ${x.draft || x.added ? 'draft' : ''} ${x.extra ? 'extra' : ''} ${a && a.s === 'no' ? 'bad' : a && a.s === 'maybe' ? 'meh' : ''}" data-act="stfPick" data-label="${esc(x.label)}" data-day="${i}" data-date="${d.date}" data-kind="${kind}" ${x.added ? 'data-added="1"' : ''}
          title="${x.extra ? 'Not needed for ' + need + ' station' + (need === 1 ? '' : 's') + '. Click to change.' : x.added ? 'A new row: added to the Staffing tab when you put the draft on it' : x.draft ? 'Draft: on the Staffing tab it’s ' + esc(x.cells[i] || 'OPEN') : ''}">
          <span class="muted small">${esc(x.label)}</span><span>${filled(v) ? esc(v) + (isVolunteer(co, v) ? ' <span class="muted small">· volunteer</span>' : '') : '<b class="stf-open-tag">OPEN</b>'}</span>
          ${filled(v) && ownHoursOf(co, v, d.date) ? `<em class="tag-soft own-hrs" title="Their own hours this day">${esc(ownHoursOf(co, v, d.date))}</em>` : ''}
          ${x.extra ? '<em class="tag-soft">extra</em>' : a && a.s === 'no' ? '<em class="tag-soft bad">unavailable</em>' : a && a.s === 'maybe' ? '<em class="tag-soft meh">maybe</em>' : ''}</button>`; }).join('')}</div>`;
  }).join('');
  return `<section class="box stf-day ${open ? '' : 'covered'}">
    <div class="stf-day-head"><b>Day ${d.n} - ${esc(shortMd(d.date))}</b>${d.exam ? '<span class="muted small">Psychomotor exam</span>' : ''}</div>
    <button class="link-btn stf-hours" data-act="stfHoursOpen" data-day="${i}" title="Everyone’s hours this day (their Staff Portal shows them)">Staff hours ${esc(d.sched || '0800–1700')} ${ICONS.pencil}</button>
    <div class="stf-stations"><button class="pm" data-act="stfStations" data-date="${d.date}" data-day="${i}" data-n="${plan.stations - 1}" ${plan.stations <= 1 ? 'disabled' : ''} aria-label="Fewer stations">${PM_MINUS}</button>
      <span><b>${plan.stations}</b> station${plan.stations === 1 ? '' : 's'}</span>
      <button class="pm" data-act="stfStations" data-date="${d.date}" data-day="${i}" data-n="${plan.stations + 1}" aria-label="More stations">${PM_PLUS}</button>
      ${plan.auto ? '' : `<button class="link small" data-act="stfStations" data-date="${d.date}" data-day="${i}" data-n="" title="Back to the count from the number of students">reset</button>`}</div>
    <p class="muted small stf-math">${d.exam ? 'An instructor, an assistant and a patient at each testing station.' : `${plan.per} or fewer students each${plan.six ? `<br>Or ${plan.six} station${plan.six === 1 ? '' : 's'} meets 6:1 ratio.` : ''}`}</p>
    <div class="stf-owners">${OWNERS.map(o => { const on = onDay(o), first = o.split(' ')[0];
      return `<button class="chip ${on ? 'on' : ''}" data-act="stfOwner" data-name="${o}" data-day="${i}" title="${on ? 'Take ' + first + ' off this day' : 'Put ' + first + ' in an open Instructor slot'}">${on ? first + ' ✓' : '+ ' + first}</button>`; }).join('')}</div>
    ${secs}
    ${(() => { const os = otherSlots(co, i); return os.length ? `<div class="stf-sec stf-other"><div class="stf-sec-head"><b>Other</b><span class="muted small">flat or hourly</span></div>
      ${os.map(x => `<button class="stf-slot ${x.spare ? 'spare' : 'has'} ${x.draft || (x.added && !x.spare) ? 'draft' : ''}" data-act="stfPick" data-label="${esc(x.label)}" data-day="${i}" data-date="${d.date}" data-other="1" ${x.added ? 'data-added="1"' : ''}>
        ${x.spare ? '<span class="muted small">+ Other · Ex. Admin help</span>' : `<span class="muted small">${esc(x.info.what || 'Other')}</span><span>${esc(x.value)}${otherPayText(x.info) ? ` <span class="muted small">· ${otherPayText(x.info)}</span>` : ''}</span>`}</button>`).join('')}</div>` : ''; })()}
  </section>`;
}
/* ---------- Prep tab: Staffing box (in place of Notes) + the full schedule pop-up ----------
   One line per day: who's scheduled (the Staffing tab with your draft picks on top) and how many slots are open.
   "View full schedule" opens the Schedule half of Staff → Scheduling for this cohort, working exactly the same. */
function prepStaffingBody() {
  const key = S.cohortKey;
  if (!staffReady()) return '<p class="muted small">Staffing loads from the Staff script (not in sample mode).</p>';
  S.stf = S.stf || {};
  if (!S.stf[key]) { const copy = keepCopy('stf-' + key); if (copy) S.stf[key] = copy; }
  if (!stfFresh[key] && !stfLoading[key]) setTimeout(() => loadStaffing(key), 0);
  const co = S.stf[key];
  if (!co) return stfLoading[key] ? '<p class="muted small">Loading staffing…</p>' : S.stfErr ? `<p class="muted small">Couldn’t load staffing: ${esc(S.stfErr)}</p>` : '';
  if (co.missing) return '<p class="muted small">This cohort’s sheet doesn’t have a Staffing tab yet.</p>';
  const days = (co.days || []).filter(d => d.date);
  const rows = days.map((d, i) => {
    const plan = dayPlan(co, d);
    let open = 0;
    const names = [];
    ['Instructor', 'Assistant', 'Patient'].forEach(kind => {
      const need = plan.need[kind] || 0, slots = daySlots(co, i, kind, need);
      open += Math.max(0, need - slots.filter(x => !x.extra && filled(x.value)).length);
      slots.filter(x => filled(x.value)).forEach(x => names.push(x.value));
    });
    otherSlots(co, i).filter(x => !x.spare && filled(x.value)).forEach(x => names.push((x.info.what ? x.info.what + ': ' : '') + x.value));
    const uniq = names.filter((v, k) => names.findIndex(w => sameStaff(w, v)) === k);
    return `<li><b>${esc(shortMd(d.date).replace(',', ''))}</b><span>${uniq.map(esc).join(', ') || '<span class="muted">nobody yet</span>'}${open ? ` <span class="stf-short">· ${open} open</span>` : ''}</span></li>`;
  }).join('');
  return `<ul class="prep-staff">${rows}</ul>`;
}
// Everyone in an Instructor or EC slot on Scheduling one day (draft picks on top): the station Instructor
// pickers on that day's Schedule. Empty in sample mode or before staffing loads.
function dayInstructors(iso) {
  const key = S.cohortKey;
  if (!staffReady() || !key || !iso) return [];
  S.stf = S.stf || {};
  if (!S.stf[key]) { const copy = keepCopy('stf-' + key); if (copy) S.stf[key] = copy; }
  if (!stfFresh[key] && !stfLoading[key] && !S.stfErr) setTimeout(() => loadStaffing(key), 0);
  const co = S.stf[key];
  if (!co || co.missing || !co.sections) return [];
  const days = (co.days || []).filter(d => d.date), i = days.findIndex(d => d.date === iso);
  if (i < 0) return [];
  const names = daySlots(co, i, 'Instructor', dayPlan(co, days[i]).need.Instructor || 0).filter(x => filled(x.value)).map(x => x.value);
  return names.filter((v, k) => names.findIndex(w => sameStaff(w, v)) === k);
}
function stfSchedModal() {
  const co = S.stf && S.stf[S.cohortKey];
  return `<div class="overlay" data-act="stfSchedClose"><div class="modal stf-sched-modal" data-stop>
    <div class="modal-head"><h2>Staffing <span class="muted small">${esc(S.cohortKey)} Academy Week</span></h2>
      <span class="head-tools"><button class="btn small" data-act="stfSchedStaff" title="Staff page: directory, availability, pay">Open Staff ↗</button>
      <button class="x big" data-act="stfSchedClose" aria-label="Close">×</button></span></div>
    <div class="modal-body">${!co ? '<p class="loading">Loading staffing…</p>' : co.missing ? '<p class="muted">No Staffing tab on this cohort’s sheet yet.</p>' : stfSchedule(co)}</div></div></div>`;
}
const ROLE_ORDER = ['EC & Equivalent', 'Non-Certified Instructor', 'Assistant', 'Patient', 'Volunteer'];
const ROLE_GROUP = ['EC & Equivalent', 'Non-Certified Instructors', 'Assistants', 'Patients', 'Volunteers', 'No role picked'];
const roleRank = r => { const i = ROLE_ORDER.indexOf(r); return i < 0 ? 5 : i; };
// Availability: each click goes no answer → ✓ → ? → ✕ → no answer; ✎ (bottom right) for a note; * = has a note.
// The eye hides people with no ✓ or ? that week (a row you've just changed stays until you leave or switch weeks).
const stfTouched = new Set();
function stfAvailBox(co, days) {
  const hide = pref('stfHideNo') === '1';
  const cell = (p, d) => { const a = (p.avail || {})[d.date] || (p.owner ? { s: 'yes' } : {});
    return `<span class="av-wrap"><button class="av-cell ${a.s ? 'is-' + a.s : ''}" data-act="stfAvCycle" data-name="${esc(p.name)}" data-date="${d.date}" title="${esc((a.s ? AV_LABEL[a.s] : 'No answer yet') + (a.note ? ': ' + a.note : '') + (a.by ? ' (entered by ' + a.by + ')' : a.s ? ' (from the Staff Portal)' : ''))}">
      ${a.s === 'yes' ? '✓' : a.s === 'maybe' ? '?' : a.s === 'no' ? '✕' : '·'}${a.note ? '<i class="av-star">*</i>' : ''}</button>
      <button class="av-pen" data-act="stfAvEd" data-name="${esc(p.name)}" data-date="${d.date}" title="Note" aria-label="Note">✎</button></span>`; };
  const useful = p => days.some(d => ['yes', 'maybe'].includes(((p.avail || {})[d.date] || {}).s));
  // Fixed order (nothing moves when you click): by role, then A–Z. Inactive people (Staff Directory Status) aren't listed.
  const people = co.people.filter(p => !p.inactive).sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.name.localeCompare(b.name));
  const shown = hide ? people.filter(p => useful(p) || stfTouched.has(p.name)) : people, gone = people.length - shown.length;
  const owners = (co.owners || []).map(o => ({ ...o, owner: true }));
  const ownerRows = owners.length ? owners.map(p => `<span class="av-name">${esc(p.name)}</span>${days.map(d => cell(p, d)).join('')}`).join('') : '';
  const rows = ownerRows + shown.map((p, i) => (i === 0 || roleRank(shown[i - 1].role) !== roleRank(p.role) ? `<span class="av-group">${esc(ROLE_GROUP[roleRank(p.role)])}</span>` : '')
    + `<span class="av-name">${esc(p.name)}</span>${days.map(d => cell(p, d)).join('')}`).join('');
  const count = d => co.people.filter(p => ((p.avail || {})[d.date] || {}).s === 'yes').length;
  const label = hide ? 'Show everyone' : 'Hide people who are unavailable or haven’t answered';
  const key = stfKey(), n = studentCount(co);
  const left = `<aside class="stf-side">
      <div class="stf-card"><b>${n}</b> student${n === 1 ? '' : 's'}<span class="muted small">from the roster</span></div>
      <div class="stf-card">${co.locked ? '<b>Locked</b><span class="muted small">staff reach out to you now</span>' : co.lockOn ? `Staff availability due<b>${monthDay(co.lockOn)}</b>` : '<span class="muted small">No Academy Week date yet</span>'}</div></aside>`;
  const right = `<aside class="stf-side">${hide && gone ? `<div class="stf-card"><b>${gone}</b>${gone === 1 ? 'staff member' : 'staff'} hidden<span class="muted small">no ✓ or ? yet</span>
      <button class="link" data-act="stfHideNo">Show all</button></div>` : ''}</aside>`; // (the eye's count; empty otherwise)
  const folded = phFolded('stfAvFold'); // (phones only: folds until opened; remembered)
  return `<section class="box stf-avail ${folded ? 'ph-folded' : ''}"><div class="box-head stf-av-head"><h2>${phFoldBtn('stfAvFold', 'Availability')}</h2>
      <span class="head-actions"><button class="eye ${hide ? 'off' : ''}" data-act="stfHideNo" title="${label}" aria-label="${label}">${hide ? EYE_OFF : EYE}</button>
        <button class="eye inq-reload ${stfLoading[key] ? 'spin' : ''}" data-act="stfRefresh" title="Read the Staffing tab again" aria-label="Refresh">${RESET}</button>
        ${co.staffingUrl ? `<a class="btn tiny" href="${esc(co.staffingUrl)}" target="_blank" rel="noopener" data-name="${esc(key)} Staffing">Staffing tab ↗</a>` : ''}</span></div>
    <div class="stf-av-body">${left}<div class="stf-av-main">
    <div class="av-grid" style="--n:${days.length}">
      <span></span>${days.map(d => `<span class="av-h"><span class="off-phone">${esc(shortMd(d.date))}</span><span class="on-phone">${esc(parseIso(d.date).toLocaleDateString('en-US', { weekday: 'short' }))}<br>${parseIso(d.date).getDate()}</span><span class="muted small"><span class="off-phone">${count(d)} available</span><span class="on-phone">${count(d)} ✓</span></span></span>`).join('')}
      ${rows}
    </div>
    ${hide && !shown.length ? '<p class="empty">Nobody has said they’re available yet.</p>' : ''}</div>${right}</div></section>`;
}
function stfPickModal() {
  const k = S.stfPick, co = stfCo(), i = Number(k.day), rows = co.sections.flatMap(s => s.rows);
  const slot = rows.find(r => r.label === k.label) || { cells: [] }, cur = cellOf(co, slot, i);
  const taken = name => rows.find(r => r.label !== k.label && sameStaff(cellOf(co, r, i), name));
  // Shown: ✓ Available, then ? Maybe, who can fill this kind of slot. Everyone else is behind "Show everyone else".
  const groups = { yes: [], maybe: [], none: [], no: [], role: [] };
  const away = co.people.filter(p => p.inactive);
  co.people.filter(p => !p.inactive).forEach(p => { const a = (p.avail || {})[k.date];
    if (!canFill(k.kind, p.role)) groups.role.push({ ...p, a }); else groups[a && a.s ? a.s : 'none'].push({ ...p, a }); });
  const person = (p, cls = '') => { const t = taken(p.name), on = sameStaff(cur, p.name);
    return `<button class="pick-row ${cls} ${on ? 'on' : ''}" data-act="stfSet" data-name="${esc(p.name)}" ${t || on || S.stfBusy ? 'disabled' : ''}>
      <span><b>${esc(p.name)}</b>${p.role ? `<span class="muted small"> · ${esc(p.role)}</span>` : ''}</span>
      <span class="muted small">${on ? 'in this slot' : t ? 'on the schedule' : [k.other && usualOf(p.name) ? `<b class="usual">${esc(usualOf(p.name).what)} ${otherPayText(usualOf(p.name))}</b>` : '', p.a && p.a.note ? esc(p.a.note) : ''].filter(Boolean).join(' · ')}</span></button>`; };
  const usualOf = name => { const x = co.people.concat(co.owners || []).find(q => sameStaff(q.name, name)); return x && x.usual && (x.usual.amount || x.usual.rate) ? x.usual : null; };
  const group = (title, list, cls) => list.length ? `<p class="pick-h">${title}</p>${list.map(p => person(p, cls)).join('')}` : '';
  const okind = S.drafts['stf-o-kind'] === 'Other' ? 'Other' : 'Admin help';
  const oth = k.other ? `<div class="stf-other-fields ${okind === 'Other' ? 'typed' : ''} ${filled(cur) ? 'has-save' : ''}">
      <label class="field">What for<select id="stf-o-kind">${['Admin help', 'Other'].map(o => `<option ${o === okind ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
      ${okind === 'Other' ? `<label class="field">What is it?<input id="stf-o-what" data-draft="stf-o-what" value="${esc(S.drafts['stf-o-what'] ?? '')}" placeholder="Ex. Photographer" autocomplete="off"></label>` : ''}
      <label class="field">Pay<select id="stf-o-pay"><option value="" ${otherHourly() ? '' : 'selected'}>Flat amount</option><option value="hourly" ${otherHourly() ? 'selected' : ''}>Hourly</option></select></label>
      ${otherHourly() ? `<label class="field">Rate<input id="stf-o-rate" data-draft="stf-o-rate" value="${esc(S.drafts['stf-o-rate'] ?? '')}" placeholder="$/hr" inputmode="decimal" autocomplete="off"></label>`
        : `<label class="field">Amount<input id="stf-o-amt" data-draft="stf-o-amt" value="${esc(S.drafts['stf-o-amt'] ?? '')}" placeholder="$" inputmode="decimal" autocomplete="off"></label>`}
      ${filled(cur) ? `<div class="field stf-o-save"><span>&nbsp;</span><button class="btn small" data-act="stfOtherSave" ${S.stfBusy ? 'disabled' : ''}>Save</button></div>` : ''}</div>
      <p class="muted small">${otherHourly() ? 'Paid by the hour on their timesheet that day: they put in their times and sign, like everyone else.' : 'Added to their pay on that day as a flat amount (no timesheet).'}${filled(cur) ? '' : ' Then pick who:'}</p>` : '';
  // Their hours this day (someone in the slot, not Other): the day's Staff Hours, or their own (an EC in training…).
  const dayHrs = (co.days.filter(x => x.date)[i] || {}).sched || '0800–1700', own = filled(cur) ? ownHoursOf(co, cur, k.date) : '', E = S.stfOwnEd;
  const hrs = !k.other && filled(cur) ? `<div class="stf-own">${E ? `<b>${esc(cur.split(' ')[0])}’s hours</b>
      <span class="stf-own-times"><input id="stf-own-s" data-draft="stf-own-s" value="${esc(S.drafts['stf-own-s'] ?? '')}" inputmode="numeric" maxlength="4" placeholder="0730" aria-label="Start" autocomplete="off"><span class="muted">to</span><input id="stf-own-e" data-draft="stf-own-e" value="${esc(S.drafts['stf-own-e'] ?? '')}" inputmode="numeric" maxlength="4" placeholder="1800" aria-label="End" autocomplete="off"></span>
      <span class="stf-own-acts"><button class="link" data-act="stfOwnCancel">Cancel</button><button class="btn tiny primary" data-act="stfOwnSave" ${S.stfBusy ? 'disabled' : ''}>Save</button></span>`
    : own ? `<span><b>${esc(cur.split(' ')[0])}’s hours:</b> ${esc(own)} <span class="muted small">(the day is ${esc(dayHrs)})</span></span>
      <span class="stf-own-acts"><button class="link" data-act="stfOwnOpen">Change</button><button class="link" data-act="stfOwnClear" ${S.stfBusy ? 'disabled' : ''}>Same as the day</button></span>`
    : `<span><b>${esc(cur.split(' ')[0])}’s hours:</b> same as the day (${esc(dayHrs)})</span><span class="stf-own-acts"><button class="link" data-act="stfOwnOpen">Set different hours</button></span>`}</div>` : '';
  return `<div class="overlay" data-act="stfPickClose"><div class="modal small-modal stf-pick" data-stop>
    <div class="modal-head"><h2>${esc(k.label)} · ${parseIso(k.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</h2><button class="x big" data-act="stfPickClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${hrs}
      ${oth}
      ${OWNERS.filter(o => (availOf(co, o, k.date) || {}).s !== 'no' || S.stfShowAll).map(o => { const a = availOf(co, o, k.date); return person({ name: o, role: '', a: a && (a.s !== 'yes' || a.note) ? a : null }, a && a.s === 'no' ? 'bad' : a && a.s === 'maybe' ? 'meh' : ''); }).join('')}
      ${group('Available', groups.yes, 'yes')}${group('Maybe', groups.maybe, 'meh')}
      ${!groups.yes.length && !groups.maybe.length ? `<p class="muted small">Nobody${k.kind !== 'Other' && k.kind !== 'Patient' ? ' who can fill a ' + k.kind.toLowerCase() + ' slot' : ''} has said they’re available this day yet.</p>` : ''}
      ${(() => { const rest = groups.none.length + groups.no.length + groups.role.length + away.length + OWNERS.filter(o => (availOf(co, o, k.date) || {}).s === 'no').length;
        if (!rest) return '';
        if (!S.stfShowAll) return `<button class="link pick-away" data-act="stfShowAll">Show everyone else (${rest})</button>`;
        return group('No answer yet', groups.none, '') + group('Unavailable', groups.no, 'bad')
          + group(k.kind === 'Instructor' ? 'Not an instructor' : 'Not an assistant or above', groups.role, 'away')
          + group('Inactive (away for now)', away.map(p => ({ ...p, a: (p.avail || {})[k.date] })), 'away'); })()}
    </div>
    <div class="modal-foot pay-foot"><span class="muted small">${S.stfBusy ? 'Saving…' : 'Goes in the draft'}</span>
      <span>${k.other ? (filled(cur) ? `<button class="btn small" data-act="stfSet" data-name="—" ${S.stfBusy ? 'disabled' : ''}>Remove</button>` : '')
        : `<button class="btn small" data-act="stfSet" data-name="OPEN" ${cur === 'OPEN' || !cur || S.stfBusy ? 'disabled' : ''}>OPEN</button>
      <button class="btn small" data-act="stfSet" data-name="—" title="This slot isn't needed this day" ${cur === '—' || S.stfBusy ? 'disabled' : ''}>— not needed</button>`}</span></div>
  </div></div>`;
}
// Someone's own hours on a day (Scheduling → their slot), or ''.
const ownHoursOf = (co, name, date) => { const x = (co.ownHours || []).find(h => h.date === date && sameStaff(h.name, name)); return x ? x.sched : ''; };
// A day's Staff Hours (everyone that day): saved on the Staffing tab's Staff Hours row right away.
function stfHoursModal() {
  const co = stfCo(), H = S.stfHrs, d = co && co.days.filter(x => x.date)[H.day];
  if (!d) return '';
  return `<div class="overlay" data-act="stfHoursClose"><div class="modal small-modal stf-hours-modal" data-stop>
    <div class="modal-head"><h2>Staff hours · Day ${d.n} <span class="muted small">${esc(shortMd(d.date))}</span></h2><button class="x big" data-act="stfHoursClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <p class="muted small">Everyone working this day sees these hours on their Staff Portal. Anyone with their own hours keeps theirs.</p>
      <div class="stf-own-times"><input id="stf-h-s" data-draft="stf-h-s" value="${esc(S.drafts['stf-h-s'] ?? '')}" inputmode="numeric" maxlength="4" placeholder="0800" aria-label="Start" autocomplete="off"><span class="muted">to</span><input id="stf-h-e" data-draft="stf-h-e" value="${esc(S.drafts['stf-h-e'] ?? '')}" inputmode="numeric" maxlength="4" placeholder="1700" aria-label="End" autocomplete="off"></div>
    </div>
    <div class="modal-foot">${(d.sched || '0800–1700') !== '0800–1700' ? `<button class="link" data-act="stfHoursReset" ${S.stfBusy ? 'disabled' : ''}>Back to 0800–1700</button>` : ''}
      <button class="btn primary" data-act="stfHoursSave" ${S.stfBusy ? 'disabled' : ''}>${S.stfBusy ? 'Saving…' : 'Save'}</button></div>
  </div></div>`;
}
function stfAvModal() {
  const e = S.stfAv, co = stfCo(), p = stfPerson(stfKey(), e.name), a = (p.avail || {})[e.date] || {};
  return `<div class="overlay" data-act="stfAvClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${esc(e.name)} · ${parseIso(e.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</h2><button class="x big" data-act="stfAvClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <div class="seg av-seg">${['yes', 'maybe', 'no'].map(s => `<button class="${e.s === s ? 'on ' + s : ''}" data-act="stfAvS" data-s="${s}">${AV_LABEL[s]}</button>`).join('')}</div>
      <label class="field">Note<input id="stf-av-note" data-draft="stf-av-note" value="${esc(S.drafts['stf-av-note'] ?? a.note ?? '')}" placeholder="Optional, like “until 1500”" maxlength="200" autocomplete="off"></label>
      ${isOwner(e.name) ? '<p class="muted small">Just for you two to remember (Available unless you change it).</p>'
        : `<p class="muted small">${a.s ? (a.by ? `Entered by ${esc(a.by)}.` : `${esc(e.name.split(' ')[0])} picked this on the Staff Portal.`) : 'No answer yet.'} It shows on their Staff Portal as “added by ${S.user && /^nbrown@/i.test(S.user.email || '') ? 'Nick' : 'Bella'}”, and they can still change it until it locks.</p>`}
    </div>
    <div class="modal-foot pay-foot">${a.s ? `<button class="link" data-act="stfAvSave" data-clear="1">Clear</button>` : '<span></span>'}
      <button class="btn primary" data-act="stfAvSave" ${!e.s ? 'disabled' : ''}>Save</button></div>
  </div></div>`;
}
function staffingModals() { return (S.stfHrs && stfCo() ? stfHoursModal() : '') + (S.stfSched ? stfSchedModal() : '') + (S.stfPick && stfCo() ? stfPickModal() : '') + (S.stfAv && stfCo() ? stfAvModal() : ''); }
// Picks, station counts, Nick/Bella: shown right away, saved in the background one after another (the banner says
// Saving… / Saved ✓). If one doesn't go through, the page reloads what's really saved.
let stfQueue = Promise.resolve(), stfPending = 0;
function stfQuick(calls) {
  const key = stfKey(); stfPending++; S.stfSaved = false; render();
  stfQueue = stfQueue.then(async () => {
    try {
      let out; for (const c of calls) out = await StaffApi.call(c.action, { cohort: key, ...c.params });
      if (stfPending === 1 && out && out.plan && S.stf[key]) { S.stf[key].plan = { ...S.stf[key].plan, ...out.plan }; keepCopy('stf-' + key, S.stf[key]); }
      if (stfPending === 1) { S.stfSaved = true; setTimeout(() => { S.stfSaved = false; render(); }, 2000); }
    } catch (e) { toast('Not saved: ' + e.message); loadStaffing(key, true); }
    stfPending--; render();
  });
}
// Other "What for": Admin help, or Other (typed in).
const otherWhat = () => S.drafts['stf-o-kind'] === 'Other' ? String(S.drafts['stf-o-what'] || '').trim() : 'Admin help';
const setOtherWhat = w => { if (!w || w === 'Admin help') { S.drafts['stf-o-kind'] = 'Admin help'; S.drafts['stf-o-what'] = ''; } else { S.drafts['stf-o-kind'] = 'Other'; S.drafts['stf-o-what'] = w; } };
// An Other slot's pay: a flat amount, or hourly (a timesheet day at its own $/hr). { what, pay, amount, rate }
const otherHourly = () => S.drafts['stf-o-pay'] === 'hourly';
const otherPayOf = () => { const n = k => String(S.drafts[k] || '').replace(/[$,]/g, '').replace(/\/\s*h(ou)?r$/i, '').trim();
  return otherHourly() ? { what: otherWhat(), pay: 'hourly', rate: n('stf-o-rate'), amount: 0 } : { what: otherWhat(), pay: 'flat', amount: n('stf-o-amt'), rate: 0 }; };
const otherPayOk = o => !!String(o.what || '').trim() && parseFloat(o.pay === 'hourly' ? o.rate : o.amount) > 0;
const otherPayMsg = () => otherHourly() ? 'Fill in what it’s for and the hourly rate.' : 'Fill in what it’s for and the flat amount.';
const setOtherPay = x => { setOtherWhat(x.what || ''); S.drafts['stf-o-pay'] = x.pay === 'hourly' ? 'hourly' : '';
  S.drafts['stf-o-amt'] = x.pay !== 'hourly' && x.amount ? String(x.amount) : ''; S.drafts['stf-o-rate'] = x.pay === 'hourly' && x.rate ? String(x.rate) : ''; };
const otherPayText = x => x.pay === 'hourly' ? (x.rate ? money(x.rate) + '/hr' : '') : (x.amount ? money(x.amount) : '');
// Who can fill which slot (by Maximum Eligible Role). Volunteers: any slot.
const SLOT_ROLES = { Instructor: ['EC & Equivalent', 'Non-Certified Instructor', 'Volunteer'], Assistant: ['EC & Equivalent', 'Non-Certified Instructor', 'Assistant', 'Volunteer'] };
const canFill = (kind, role) => !SLOT_ROLES[kind] || SLOT_ROLES[kind].includes(role);
// The same change adminDraftSlot makes, here first (so the page shows it at once).
function draftLocal(co, label, day, name, virtual, other) {
  const k = label + '|' + day, row = co.sections.flatMap(s => s.rows).find(r => r.label === label), sheet = row ? row.cells[day] : '';
  co.plan.draft = { ...draftOf(co) }; co.plan.other = { ...(co.plan.other || {}) };
  if (name === sheet || (name === 'OPEN' && !sheet && !virtual)) delete co.plan.draft[k]; else co.plan.draft[k] = name;
  if (other && filled(name)) { const pay = { what: String(other.what).trim(), pay: other.pay === 'hourly' ? 'hourly' : 'flat', amount: Number(other.amount) || 0, rate: Number(other.rate) || 0 };
    co.plan.other[k] = { ...(co.plan.other[k] || {}), ...pay };
    const x = co.people.concat(co.owners || []).find(q => sameStaff(q.name, name)); if (x) x.usual = pay; }
  else if (!filled(name)) delete co.plan.other[k];
  keepCopy('stf-' + stfKey(), co);
}
// (someone already on another slot that day?)
const takenOn = (co, label, day, name) => filled(name) && co.sections.flatMap(s => s.rows).concat(Object.keys(draftOf(co)).filter(k => k.endsWith('|' + day)).map(k => ({ label: k.slice(0, k.lastIndexOf('|')), cells: [] })))
  .find(r => r.label !== label && sameStaff(cellOf(co, r, day), name));
async function stfDo(fn) {
  const key = stfKey(); S.stfBusy = true; render();
  try { const out = await fn(); if (out && out.sections) { S.stf[key] = out; keepCopy('stf-' + key, out); } return true; }
  catch (e) { toast(e.message); return false; }
  finally { S.stfBusy = false; render(); }
}
// Availability clicks: shown at once, saved one after another.
let avQueue = Promise.resolve();
const avPending = {}; // "cohort|name|date" → { s, note, prev, t }
const stfPerson = (key, name) => { const co = (S.stf && S.stf[key]) || { people: [] }; return co.people.concat(co.owners || []).find(x => x.name === name); };
function stfSaveAvail(name, date, s, note) {
  const key = stfKey(), p = stfPerson(key, name), me = S.user && /^nbrown@/i.test(S.user.email || '') ? 'Nick' : 'Bella';
  if (!p) return;
  p.avail = p.avail || {};
  const k = key + '|' + name + '|' + date, was = avPending[k];
  const prev = was ? was.prev : (p.avail[date] ? { ...p.avail[date] } : null); // (what's saved, if this save fails)
  if (!s && !note) delete p.avail[date]; else p.avail[date] = { s, note, by: me };
  stfTouched.add(name);
  keepCopy('stf-' + key, S.stf[key]); render();
  if (was) clearTimeout(was.t);
  const e = avPending[k] = { s, note, prev };
  e.t = setTimeout(() => {
    avQueue = avQueue.then(() => StaffApi.call('adminSaveAvail', { cohort: key, name, date, s, note })
      .then(out => { // (only this box, and only if you haven't clicked it again since)
        if (avPending[k] !== e) return;
        delete avPending[k];
        const q = stfPerson(key, name), saved = (out.avail || {})[date];
        if (q && saved) { q.avail = q.avail || {}; q.avail[date] = saved; keepCopy('stf-' + key, S.stf[key]); }
      })
      .catch(err => {
        if (avPending[k] !== e) return;
        delete avPending[k];
        const q = stfPerson(key, name);
        if (q) { q.avail = q.avail || {}; if (prev) q.avail[date] = prev; else delete q.avail[date]; keepCopy('stf-' + key, S.stf[key]); render(); }
        toast('Not saved (' + name + ', ' + shortMd(date) + '): ' + err.message);
      }));
  }, 500);
}
async function staffingAct(a, el = {}) {
  const d = el.dataset || {}, key = stfKey(), co = stfCo();
  switch (a) {
    case 'stfTab': S.staffTab = d.t; pref('staffTab', d.t); stfTouched.clear(); render(); return true;
    case 'stfWeek': S.stfKey = d.cohort; pref('stfKey', d.cohort); S.stfErr = null; S.stfWeekMenu = false; stfTouched.clear(); render(); return true;
    case 'stfWeekMenu': S.stfWeekMenu = !S.stfWeekMenu; render(); return true;
    case 'stfHideNo': pref('stfHideNo', pref('stfHideNo') === '1' ? '0' : '1'); stfTouched.clear(); render(); return true;
    // The Prep tab's full schedule (this cohort's week; the pickers and Send work on it like on the Staff page).
    case 'stfSchedOpen': S.stfSched = true; S.stfKey = S.cohortKey; if (!stfFresh[S.cohortKey]) loadStaffing(S.cohortKey); render(); return true;
    case 'stfSchedClose': S.stfSched = false; render(); return true;
    case 'stfSchedStaff': S.stfSched = false; S.view = 'staff'; pref('view', 'staff'); S.staffTab = 'stf'; pref('staffTab', 'stf'); S.stfKey = S.cohortKey; pref('stfKey', S.stfKey); render(); window.scrollTo(0, 0); return true;
    case 'stfGo': // the Finalize staffing to-do, or a cohort in Staffing by Cohort
      S.view = 'staff'; pref('view', 'staff'); S.staffTab = 'stf'; pref('staffTab', 'stf'); S.stfKey = d.cohort || S.cohortKey; pref('stfKey', S.stfKey);
      S.open = null; S.menuOpen = false; S.stfErr = null; render(); window.scrollTo(0, 0); return true;
    case 'stfRefresh': S.stfErr = null; loadStaffing(key, true); return true;
    case 'stfStations': {
      const old = co.plan.stations || {}, st = { ...old }, i = Number(d.day), day = co.days.filter(x => x.date)[i], before = dayPlan(co, day);
      if (d.n === '') delete st[d.date]; else st[d.date] = Math.max(1, Number(d.n));
      co.plan.stations = st; const now = dayPlan(co, day);
      // Fewer stations: anyone in a slot that's no longer needed comes off that day (you're asked first).
      const gone = [];
      ['Instructor', 'Assistant', 'Patient'].forEach(kind => {
        const was = before.need[kind] || 0, is = now.need[kind] || 0;
        if (is < was) daySlots(co, i, kind, was).filter(x => !x.extra).slice(is).forEach(x => { if (filled(x.value)) gone.push(x); });
      });
      if (gone.length && !confirm(gone.map(x => `${x.value} is in ${x.label}`).join('\n') + `\n\nTake ${gone.length === 1 ? 'them' : 'them all'} off ${shortMd(d.date)}?`)) { co.plan.stations = old; render(); return true; }
      gone.forEach(x => draftLocal(co, x.label, i, '—', !!x.added));
      keepCopy('stf-' + key, co); render();
      stfQuick(gone.map(x => ({ action: 'adminDraftSlot', params: { label: x.label, day: i, name: '—', virtual: !!x.added } })).concat([{ action: 'adminSavePlan', params: { stations: st } }]));
      return true;
    }
    case 'stfPick': if (!S.stfBusy) {
      S.stfPick = { label: d.label, day: d.day, date: d.date, added: !!d.added, other: !!d.other, kind: d.other ? 'Other' : d.kind || 'Instructor' }; S.stfShowAll = false;
      if (d.other) setOtherPay(((co.plan && co.plan.other) || {})[d.label + '|' + d.day] || {});
      render(); } return true;
    case 'stfOtherSave': {
      const k = S.stfPick, row = co.sections.flatMap(s => s.rows).find(r => r.label === k.label), cur = row ? cellOf(co, row, Number(k.day)) : (draftOf(co)[k.label + '|' + k.day] || '');
      const other = otherPayOf();
      if (!otherPayOk(other)) { toast(otherPayMsg()); return true; }
      draftLocal(co, k.label, Number(k.day), cur, k.added, other); S.stfPick = null; render();
      stfQuick([{ action: 'adminDraftSlot', params: { label: k.label, day: k.day, name: cur, virtual: k.added, other } }]);
      return true;
    }
    case 'stfPickClose': S.stfPick = null; S.stfShowAll = false; S.stfOwnEd = false; render(); return true;
    case 'stfOwnOpen': { const k = S.stfPick, row = co.sections.flatMap(s => s.rows).find(r => r.label === k.label), cur = row ? cellOf(co, row, Number(k.day)) : '';
      const [a, b] = (ownHoursOf(co, cur, k.date) || (co.days.filter(x => x.date)[Number(k.day)] || {}).sched || '0800–1700').split('–');
      S.drafts['stf-own-s'] = a || ''; S.drafts['stf-own-e'] = b || ''; S.stfOwnEd = true; render();
      setTimeout(() => { const x = document.getElementById('stf-own-s'); if (x) x.select(); }, 0); return true; }
    case 'stfOwnCancel': S.stfOwnEd = false; render(); return true;
    case 'stfOwnSave': case 'stfOwnClear': {
      const k = S.stfPick, row = co.sections.flatMap(s => s.rows).find(r => r.label === k.label), cur = row ? cellOf(co, row, Number(k.day)) : (draftOf(co)[k.label + '|' + k.day] || '');
      if (!filled(cur)) return true;
      const start = a === 'stfOwnSave' ? String(S.drafts['stf-own-s'] || '').trim() : '', end = a === 'stfOwnSave' ? String(S.drafts['stf-own-e'] || '').trim() : '';
      if (a === 'stfOwnSave' && (!start || !end)) { toast('Type their start and end time, like 0730 and 1800.'); return true; }
      if (await stfDo(() => StaffApi.call('adminOwnHours', { cohort: key, name: cur, date: k.date, start, end }))) { S.stfOwnEd = false; toast(start ? cur.split(' ')[0] + '’s hours saved. They see them on their Staff Portal.' : 'Back to the day’s hours.'); }
      return true;
    }
    case 'stfHoursOpen': { const day = co.days.filter(x => x.date)[Number(d.day)]; if (!day) return true;
      const [s0, e0] = (day.sched || '0800–1700').split('–'); S.drafts['stf-h-s'] = s0 || ''; S.drafts['stf-h-e'] = e0 || ''; S.stfHrs = { day: Number(d.day) }; render();
      setTimeout(() => { const x = document.getElementById('stf-h-s'); if (x) x.select(); }, 0); return true; }
    case 'stfHoursClose': if (!S.stfBusy) { S.stfHrs = null; render(); } return true;
    case 'stfHoursSave': case 'stfHoursReset': {
      const day = co.days.filter(x => x.date)[S.stfHrs.day], start = a === 'stfHoursSave' ? String(S.drafts['stf-h-s'] || '').trim() : '', end = a === 'stfHoursSave' ? String(S.drafts['stf-h-e'] || '').trim() : '';
      if (a === 'stfHoursSave' && (!start || !end)) { toast('Type the start and end time, like 1030 and 1700.'); return true; }
      if (await stfDo(() => StaffApi.call('adminDayHours', { cohort: key, day: day.n - 1, start, end }))) { S.stfHrs = null; toast('Staff hours saved. Everyone that day sees them on their Staff Portal.'); }
      return true;
    }
    case 'stfShowAll': S.stfShowAll = true; render(); return true;
    case 'stfSet': {
      const k = S.stfPick;
      if (k.other && d.name !== '—') { // (left empty: their usual, from last time)
        const x = co.people.concat(co.owners || []).find(q => sameStaff(q.name, d.name)), u = x && x.usual;
        if (u && !String(S.drafts['stf-o-amt'] || '').trim() && !String(S.drafts['stf-o-rate'] || '').trim()) setOtherPay(u); // (pay left empty: their usual)
      }
      if (k.other && d.name !== '—' && !otherPayOk(otherPayOf())) { toast(otherPayMsg().replace(/\.$/, ' first.')); return true; }
      const other = k.other && d.name !== '—' ? otherPayOf() : undefined;
      const t = takenOn(co, k.label, Number(k.day), d.name);
      if (t) { toast(`${d.name} is already on ${t.label} that day.`); return true; }
      draftLocal(co, k.label, Number(k.day), d.name, k.added, other); S.stfPick = null; S.stfShowAll = false; render();
      stfQuick([{ action: 'adminDraftSlot', params: { label: k.label, day: k.day, name: d.name, virtual: k.added, other } }]);
      return true;
    }
    case 'stfApply': {
      if (stfPending) await stfQueue; // (the last picks first)
      const changes = sheetChanges(co), n = Object.keys(changes).length;
      if (!confirm(`Put ${n} change${n === 1 ? '' : 's'} on ${key}’s Staffing tab? Staff will see ${n === 1 ? 'it' : 'them'} on their Schedule.`)) return true;
      if (await stfDo(() => StaffApi.call('adminApplyDraft', { cohort: key, changes }))) toast('On the Staffing tab.');
      return true;
    }
    case 'stfClearDraft': if (confirm('Clear the draft? The slots go back to what’s on the Staffing tab.')) await stfDo(() => StaffApi.call('adminSavePlan', { cohort: key, clearDraft: true })); return true;
    case 'stfOwner': { // Nick / Bella on or off a day (in the draft): into the first open Instructor slot it needs, or back off
      const i = Number(d.day), day = co.days.filter(x => x.date)[i], need = dayPlan(co, day).need.Instructor, slots = daySlots(co, i, 'Instructor', need);
      const mine = co.sections.flatMap(s => s.rows).map(r => ({ ...r, value: cellOf(co, r, i) })).concat(slots.filter(x => x.added)).find(x => sameStaff(x.value, d.name));
      if (mine) { const extra = slots.find(x => x.label === mine.label && x.extra), name = extra ? '—' : 'OPEN';
        draftLocal(co, mine.label, i, name, !!mine.added); render();
        stfQuick([{ action: 'adminDraftSlot', params: { label: mine.label, day: i, name, virtual: !!mine.added } }]); return true; }
      const free = slots.find(x => !x.extra && !filled(x.value));
      if (!free) { toast(`All ${need} instructor slot${need === 1 ? ' is' : 's are'} filled that day. Add a station (+) first.`); return true; }
      draftLocal(co, free.label, i, d.name, !!free.added); render();
      stfQuick([{ action: 'adminDraftSlot', params: { label: free.label, day: i, name: d.name, virtual: !!free.added } }]);
      return true;
    }
    case 'stfAvCycle': { const p = stfPerson(key, d.name); if (!p) return true;
      if (isOwner(d.name)) { const a = (p.avail || {})[d.date] || { s: 'yes' }, next = AV_NEXT_OWNER[a.s || 'yes']; stfSaveAvail(d.name, d.date, next === 'yes' && !a.note ? '' : next, a.note || ''); return true; } // (✓ = the default: nothing saved)
      const a = (p.avail || {})[d.date] || {}; stfSaveAvail(d.name, d.date, AV_NEXT[a.s || ''], a.note || ''); return true; }
    case 'stfAvEd': { const p = stfPerson(key, d.name), cur = (p.avail || {})[d.date] || (isOwner(d.name) ? { s: 'yes' } : {});
      S.stfAv = { name: d.name, date: d.date, s: cur.s || '' }; S.drafts['stf-av-note'] = cur.note || ''; render();
      setTimeout(() => { const x = document.getElementById('stf-av-note'); if (x) x.focus(); }, 0); return true; }
    case 'stfAvS': S.stfAv.s = d.s; render(); return true;
    case 'stfAvClose': S.stfAv = null; render(); return true;
    case 'stfAvSave': { const e = S.stfAv, clear = !!d.clear; stfSaveAvail(e.name, e.date, clear ? '' : e.s, clear ? '' : String(S.drafts['stf-av-note'] || '').trim()); S.stfAv = null; render(); return true; }
  }
  return false;
}
function staffingEscape() {
  if (S.stfHrs) { if (!S.stfBusy) S.stfHrs = null; return true; }
  if (S.stfOwnEd) { S.stfOwnEd = false; return true; }
  if (S.stfAv) { S.stfAv = null; return true; }
  if (S.stfPick) { S.stfPick = null; return true; }
  if (S.stfSched) { S.stfSched = false; return true; }
  return false;
}


/* ---------- Instructor feedback (the Student Feedback form, eval.html) ----------
   Every cohort's cohorts/{key}/evals (kind "feedback"), read while the Staff page is open. Each answer rates every
   instructor who had worked so far that week (by their Staffing-tab name); here they're matched to the Staff
   Directory the way the Staff page matches names ("Alianna (Ali) Tran" = "Ali Tran" = "Alianna Tran").
   Nick and Bella aren't in the directory: theirs are in Course feedback (Students page) and the Bulletin's Student Feedback. Test cohorts: only in each person's
   by-cohort list (marked test), never in the averages. */
const fbBare = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9() ]+/g, ' ').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
const fbKey = name => String(name || '').trim(); // (Name on forms is kept by their Staff Directory name)
function fbAliases(name) {
  const n = String(name || '').toLowerCase().replace(/\s+/g, ' ').trim(), out = [fbBare(name)];
  const m = n.match(/^(\S+) \((.+?)\) (.+)$/);
  if (m) out.push(fbBare(m[1] + ' ' + m[3]), fbBare(m[2] + ' ' + m[3]));
  else out.push(fbBare(n.replace(/\s*\(.*?\)\s*/g, ' ')));
  return out.filter((x, i) => x && out.indexOf(x) === i);
}
const FB_OWNERS = [{ who: 'Nick', names: ['nick', 'nicholas', 'nick brown', 'nicholas brown'] }, { who: 'Bella', names: ['bella', 'gabriella', 'bella brown', 'gabriella brown'] }];
const FB_KEYS = [['knowledge', 'Knowledge'], ['teaching', 'Teaching'], ['approach', 'Approachability']];
const isTestKey = k => /^(test|qa)\b/i.test(String(k || ''));
let fbWatching = null;
function watchAllEvals() {
  const keys = (S.cohorts || []).map(c => c.key).filter(Boolean).sort().join('|');
  if (!Store.configured || fbWatching === keys) return;
  (S.fbUnwatch || []).forEach(u => u()); S.fbUnwatch = []; fbWatching = keys;
  S.allEvals = S.allEvals || {};
  keys.split('|').filter(Boolean).forEach(k => S.fbUnwatch.push(Store.watch('cohorts/' + k + '/evals', list => { S.allEvals[k] = list.filter(e => e.kind === 'feedback'); render(); })));
  S.fbUnwatch.push(Store.watch('meta/evalNames', d => { S.evalNames = (d && d.names) || {}; }));
  S.fbUnwatch.push(Store.watch('meta/staffSizes', d => { S.staffSizes = (d && d.names) || {}; render(); })); // (shirt / quarter zip sizes)
  S.fbUnwatch.push(Store.watch('meta/staffShirts', d => { S.staffShirts = d || {}; render(); })); // (the links and who's made)
  S.fbUnwatch.push(Store.watch('meta/staffAlso', d => { S.staffAlso = (d && d.names) || {}; render(); })); // (the Staff list's "Also" labels)
}
// Who an instructor rating belongs to: a directory name, or 'Nick' / 'Bella'.
function fbWho(id) {
  const b = fbBare(id), own = FB_OWNERS.find(o => o.names.includes(b));
  if (own) return own.who;
  const people = (S.staffAll && S.staffAll.people) || [];
  let hit = people.filter(p => fbAliases(p.name).includes(b));
  if (!hit.length && !b.includes(' ')) hit = people.filter(p => fbAliases(p.name).some(a => a.split(' ')[0] === b));
  return hit.length === 1 ? hit[0].name : id;
}
// Everything for one person: all-time (not test cohorts), by cohort, comments, each rating.
function fbFor(who) {
  // (Ratings are optional on the form: each category averages only the answers given; n = answers with any rating.)
  const out = { n: 0, sum: {}, cnt: {}, byCohort: [], comments: [], rows: [] };
  const score = v => { const n = Number(v); return n >= 1 && n <= 5 ? n : null; };
  const avgs = (sum, cnt) => Object.fromEntries(FB_KEYS.map(([k]) => [k, cnt[k] ? sum[k] / cnt[k] : null]));
  const mean = a => { const v = FB_KEYS.map(([k]) => a[k]).filter(x => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  Object.entries(S.allEvals || {}).sort(([a], [b]) => (cohortRank(b) ?? 0) - (cohortRank(a) ?? 0)).forEach(([key, list]) => {
    const c = { key, test: isTestKey(key), n: 0, sum: {}, cnt: {}, days: [] };
    list.forEach(e => (e.instructors || []).filter(x => fbWho(x.id) === who).forEach(x => {
      if (String(x.feedback || '').trim()) out.comments.push({ text: x.feedback, key, day: e.day, test: c.test, id: e.id });
      if (!FB_KEYS.some(([k]) => score(x[k]) != null)) return; // (a comment only)
      c.n++; if (!c.days.includes(e.day)) c.days.push(e.day);
      FB_KEYS.forEach(([k]) => { const v = score(x[k]); if (v != null) { c.sum[k] = (c.sum[k] || 0) + v; c.cnt[k] = (c.cnt[k] || 0) + 1; } });
      out.rows.push({ key, test: c.test, ...Object.fromEntries(FB_KEYS.map(([k]) => [k, score(x[k])])) });
    }));
    if (!c.n) return;
    c.avg = avgs(c.sum, c.cnt); c.overall = mean(c.avg);
    out.byCohort.push(c);
    if (!c.test) { out.n += c.n; FB_KEYS.forEach(([k]) => { out.sum[k] = (out.sum[k] || 0) + (c.sum[k] || 0); out.cnt[k] = (out.cnt[k] || 0) + (c.cnt[k] || 0); }); }
  });
  if (out.n) { out.avg = avgs(out.sum, out.cnt); out.overall = mean(out.avg); }
  return out;
}
function fbCell(name) {
  watchAllEvals();
  const f = fbFor(name);
  if (!f.n && !f.byCohort.length) return '<span class="c muted small">–</span>';
  return `<span class="c"><button class="link-btn fb-link" data-act="fbOpen" data-who="${esc(name)}">${f.n ? `<b>${f.overall.toFixed(1)}</b> <span class="muted small">· ${f.n}</span>` : '<span class="muted small">test only</span>'}</button></span>`;
}
// One person's feedback (from the Feedback column).
function fbModal() {
  const who = S.fbOpen, f = fbFor(who), avg = f.avg;
  const n1 = v => v != null ? v.toFixed(1) : '–';
  const tiles = a => `<div class="peer-grid fb-grid">${FB_KEYS.map(([k, l]) => `<div><span>${l}</span><b>${n1(a[k])}</b></div>`).join('')}</div>`;
  return `<div class="overlay" data-act="fbClose"><div class="modal fb-modal" data-stop>
    <div class="modal-head"><h2>${esc(who)}<small class="muted"> · Instructor &amp; Course Feedback</small></h2><button class="x big" data-act="fbClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${f.n ? `<h3 class="fb-h">All cohorts <span class="muted small">${f.n} rating${f.n === 1 ? '' : 's'}</span></h3>${tiles(avg)}` : '<p class="muted">No ratings from real cohorts yet.</p>'}
      ${f.byCohort.length ? `<h3 class="fb-h">By cohort</h3><ul class="fb-cohorts">${f.byCohort.map(c => `<li><span><b>${esc(c.key)}</b>${c.test ? ' <span class="tag">test</span>' : ''}<span class="muted small"> · ${c.n} rating${c.n === 1 ? '' : 's'}</span></span>
        <span class="fb-mini">${FB_KEYS.map(([k, l]) => `<span title="${l}">${l} <b>${n1(c.avg[k])}</b></span>`).join('')}</span></li>`).join('')}</ul>` : ''}
      <h3 class="fb-h">Comments <span class="muted small">${f.comments.length}</span></h3>
      ${f.comments.length ? `<ul class="fb-comments">${f.comments.map(c => `<li>${esc(c.text)} <span class="muted small">· ${esc(c.key)}${c.test ? ' (test)' : ''}</span></li>`).join('')}</ul>` : '<p class="muted small">No written feedback yet.</p>'}
      ${f.rows.length ? `<details class="fb-each"><summary>Each rating (${f.rows.length})</summary><ul class="peer-rows">${f.rows.map(r => `<li>${FB_KEYS.map(([k, l]) => `<span>${l} <b>${r[k] ?? '–'}</b></span>`).join('<span class="dot">·</span>')}<span class="muted small"> · ${esc(r.key)}</span></li>`).join('')}</ul></details>` : ''}
    </div></div></div>`;
}

/* ---------- Food Order (Academy Week days, under Notes): kept in the Staff script (food:<cohort>|<date>) ----------
   You pick who decides; the decider (or you) sets the place, menu link and order-by time; everyone on that day's
   schedule orders on the Staff Portal; you and Nick order here. Copy orders → paste when you order; Mark ordered locks it.
   The last copy shows at once (keepCopy food-<cohort>|<date>) and refreshes quietly every minute while the box is open. */
const foodFresh = {}, foodBusy = {};
const meFull = () => meName() + ' Brown';
const foodKeyOf = date => S.cohortKey + '|' + date;
async function loadFood(date, force = false) {
  const k = foodKeyOf(date);
  if (foodBusy[k] || (!force && foodFresh[k] && Date.now() - foodFresh[k] < 60e3)) return;
  foodBusy[k] = true; foodFresh[k] = Date.now();
  try { const out = await StaffApi.call('adminFood', { cohort: S.cohortKey, date }); S.food[k] = out; keepCopy('food-' + k, out); S.foodErr = null; }
  catch (e) { S.foodErr = e.message; }
  foodBusy[k] = false; render();
}
async function foodDo(date, action, params, msg) {
  const k = foodKeyOf(date);
  S.foodSaving = true; render();
  try { const out = await StaffApi.call(action, { cohort: S.cohortKey, date, ...params }); S.food[k] = out; keepCopy('food-' + k, out); foodFresh[k] = Date.now(); if (msg) toast(msg); return true; }
  catch (e) { toast('Not saved: ' + e.message); return false; }
  finally { S.foodSaving = false; render(); }
}
function foodData(n) {
  const date = dayDate(n); if (!date || !staffReady()) return null;
  const k = foodKeyOf(date); S.food = S.food || {};
  if (!S.food[k]) { const c = keepCopy('food-' + k); if (c) S.food[k] = c; }
  setTimeout(() => loadFood(date), 0);
  return { date, k, x: S.food[k] || null };
}
const foodOrderLine = o => `${o.name}: ${o.order}${o.notes ? ' (' + o.notes + ')' : ''}`;
// Folded Food Order (just its header at the bottom; Notes fills the rest): your choice per day on this computer
// (localStorage foodFold), else folded once it's marked ordered.
function foodFoldKey(date) { return 'foodFold:' + S.cohortKey + '|' + date; }
function foodFolded(n) {
  const fd = foodData(n); if (!fd) return false;
  let v = null; try { v = localStorage.getItem(foodFoldKey(fd.date)); } catch { /* fine */ }
  return v ? v === 'closed' : !!(fd.x && (fd.x.food || {}).ordered);
}
function foodFoldSet(date, closed) { try { localStorage.setItem(foodFoldKey(date), closed ? 'closed' : 'open'); } catch { /* fine */ } }
function foodHeadBtns(n) {
  const fd = foodData(n); if (!fd) return '';
  const folded = foodFolded(n), f = (fd.x && fd.x.food) || {}, no = (f.orders || []).length;
  const fold = `<button class="eye fo-fold" data-act="foodFold" data-date="${fd.date}" data-on="${folded ? '0' : '1'}" title="${folded ? 'Show the food order' : 'Fold it away (Notes gets the room)'}" aria-label="${folded ? 'Show' : 'Fold'}">${folded ? '▸' : '▾'}</button>`;
  if (folded) return `<span class="fo-status muted small">${f.ordered ? 'Ordered ✓ ' + esc(new Date(f.ordered.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })) : no + ' order' + (no === 1 ? '' : 's')}</span>` + fold;
  if (!fd.x) return fold;
  return (no ? `<button class="eye" data-act="foodCopy" data-date="${fd.date}" title="Copy orders (${no})" aria-label="Copy orders (${no})">${COPY_ICON}</button>` : '')
    + `<button class="eye ${foodBusy[fd.k] ? 'spin' : ''}" data-act="foodRefresh" data-date="${fd.date}" title="Check for new orders" aria-label="Check for new orders">${RELOAD}</button>` + fold;
}
function foodBox(n) {
  if (!staffReady()) return '<p class="muted small">The Food Order needs the Staff script connected.</p>';
  const fd = foodData(n); if (!fd) return '<p class="muted small">Add the Academy Week start date in Course Details first.</p>';
  if (!fd.x) return S.foodErr ? `<p class="muted small">Couldn’t load: ${esc(S.foodErr)}</p>` : '<p class="loading">Loading…</p>';
  const { date, k } = fd, f = fd.x.food, people = fd.x.people || [], dv = (id, v) => S.drafts[id] ?? v ?? '';
  const ordered = !!f.ordered;
  const names = [...new Set(['Bella Brown', 'Nick Brown', ...people])];
  const dec = `<label class="fo-dec">Who’s picking<select id="food-dec" data-date="${date}" ${ordered || S.foodSaving ? 'disabled' : ''}>
      <option value="">Not set</option>${names.map(p => `<option ${f.decider === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>`;
  const editing = !ordered && (S.foodEd === k || (!f.place && /^(bella|nick) brown$/i.test(f.decider || '')));
  const place = editing ? `<div class="fo-place-form">
      <input id="fd-place-${date}" data-draft="fd-place-${date}" value="${esc(dv('fd-place-' + date, f.place))}" placeholder="Where from (ex. Chipotle on Broad St)" autocomplete="off">
      <input id="fd-menu-${date}" data-draft="fd-menu-${date}" value="${esc(dv('fd-menu-' + date, f.menu))}" placeholder="Menu link (https://…)" autocomplete="off">
      <span class="fo-row"><input id="fd-by-${date}" class="fo-by" data-draft="fd-by-${date}" value="${esc(dv('fd-by-' + date, f.by))}" placeholder="Order by 1100" inputmode="numeric" maxlength="4" autocomplete="off">
      ${f.place ? `<button class="link" data-act="foodEdCancel">Cancel</button>` : ''}<button class="btn tiny primary" data-act="foodPlaceSave" data-date="${date}" ${S.foodSaving ? 'disabled' : ''}>Save</button></span></div>`
    : f.place ? `<p class="fo-place"><b>${esc(f.place)}</b>${f.menu ? ` · <a href="${esc(f.menu)}" target="_blank" rel="noopener" data-chrome>Menu ↗</a>` : ''}${f.by ? ` · <span class="muted">order by ${esc(f.by)}</span>` : ''}
        ${ordered ? '' : `<button class="eye fo-edit" data-act="foodEd" data-date="${date}" title="Change the place" aria-label="Change the place">${ICONS.pencil}</button>`}</p>`
    : f.decider ? `<p class="muted small">Waiting on ${esc(f.decider.split(' ')[0])} to pick the place (their Staff Portal).</p>` : '';
  const orders = f.orders || [], has = o => orders.some(x => x.name.toLowerCase() === o.toLowerCase() || x.name.toLowerCase().split(' ')[0] === o.toLowerCase().split(' ')[0] && x.name.toLowerCase().split(' ').pop() === o.toLowerCase().split(' ').pop());
  const missing = f.place ? people.filter(p => !has(p)) : [];
  // An order for anyone (they told you in person): who (you to start, Nick, or anyone on the schedule who hasn't ordered;
  // tap an order in the list to change or remove it), what, notes.
  const who = dv('fd-who-' + date, meFull()), cur = orders.find(o => o.name.toLowerCase() === who.toLowerCase());
  const whoOpts = [...new Set([meFull(), meFull() === 'Bella Brown' ? 'Nick Brown' : 'Bella Brown', ...people.filter(p => !has(p)), ...(cur ? [cur.name] : [])])]
    .filter(n => n === who || !orders.some(o => o.name.toLowerCase() === n.toLowerCase()) || n === meFull());
  const myForm = f.place && !ordered ? `<div class="fo-mine"><select id="fd-who-${date}" data-draft="fd-who-${date}" aria-label="Whose order">${whoOpts.map(n => `<option value="${esc(n)}" ${n === who ? 'selected' : ''}>${esc(n === meFull() ? 'Me' : n)}</option>`).join('')}</select>
      <input id="fd-order-${date}" data-draft="fd-order-${date}" value="${esc(dv('fd-order-' + date, S.drafts['fd-who-' + date] === undefined && cur ? cur.order : ''))}" placeholder="${who === meFull() ? 'Your order' : esc(who.split(' ')[0]) + '’s order'}" autocomplete="off">
      <input id="fd-notes-${date}" data-draft="fd-notes-${date}" value="${esc(dv('fd-notes-' + date, S.drafts['fd-who-' + date] === undefined && cur ? cur.notes : ''))}" placeholder="Notes" autocomplete="off">
      <span class="fo-mine-btns">${cur ? `<button class="link" data-act="foodDel" data-date="${date}" data-name="${esc(cur.name)}">Remove</button>` : ''}<button class="btn tiny" data-act="foodMine" data-date="${date}" ${S.foodSaving ? 'disabled' : ''}>${cur ? 'Save' : 'Add'}</button></span></div>` : '';
  const list = orders.length ? `<ul class="fo-list">${orders.map(o => `<li ${ordered ? '' : `data-act="foodPick" data-date="${date}" data-name="${esc(o.name)}" title="Change or remove this order"`} class="${!ordered ? 'fo-tap' : ''} ${cur && cur.name === o.name ? 'on' : ''}"><b>${esc(o.name)}</b> ${esc(o.order)}${o.notes ? ` <span class="muted">· ${esc(o.notes)}</span>` : ''}</li>`).join('')}</ul>` : '';
  const foot = f.place ? `<div class="fo-foot">${ordered ? `<span class="tag sage-tag">Ordered ✓ ${esc(new Date(f.ordered.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }))}</span><button class="link" data-act="foodOrdered" data-date="${date}" data-on="0">Undo</button>`
        : `<button class="btn tiny primary" data-act="foodOrdered" data-date="${date}" data-on="1" ${S.foodSaving ? 'disabled' : ''}>Mark ordered</button>`}</div>` : '';
  return `<div class="fo">${dec}${place}${list}${missing.length ? `<p class="muted small fo-missing">Still to order: ${missing.map(esc).join(', ')}</p>` : ''}${myForm}${foot}</div>`;
}
function foodInput(t) {
  if (t.id !== 'food-dec') return false;
  foodDo(t.dataset.date, 'adminFoodSet', { decider: t.value }, t.value ? (t.value === meFull() ? 'You’re picking.' : t.value.split(' ')[0] + ' is picking. They’ll see it on their Staff Portal.') : 'Picker cleared.');
  return true;
}
async function foodAct(a, d) {
  switch (a) {
    case 'foodRefresh': loadFood(d.date, true); render(); return true;
    case 'foodEd': { const k = foodKeyOf(d.date), f = (S.food[k] || {}).food || {}; S.foodEd = k;
      S.drafts['fd-place-' + d.date] = f.place || ''; S.drafts['fd-menu-' + d.date] = f.menu || ''; S.drafts['fd-by-' + d.date] = f.by || ''; render(); return true; }
    case 'foodEdCancel': S.foodEd = null; render(); return true;
    case 'foodPlaceSave': {
      const g = id => String(S.drafts[id + d.date] ?? '').trim();
      if (!g('fd-place-')) { toast('Type where the food is from.'); return true; }
      if (await foodDo(d.date, 'adminFoodSet', { place: g('fd-place-'), menu: g('fd-menu-'), by: g('fd-by-') }, 'Saved. Everyone on today’s schedule can order on the Staff Portal.')) {
        S.foodEd = null; ['fd-place-', 'fd-menu-', 'fd-by-'].forEach(p => delete S.drafts[p + d.date]); render(); }
      return true;
    }
    case 'foodPick': { // tap an order: it fills the row to change (or Remove)
      const f = (S.food[foodKeyOf(d.date)] || {}).food || {}, o = (f.orders || []).find(x => x.name === d.name); if (!o) return true;
      S.drafts['fd-who-' + d.date] = o.name; S.drafts['fd-order-' + d.date] = o.order; S.drafts['fd-notes-' + d.date] = o.notes || ''; render();
      setTimeout(() => { const x = document.getElementById('fd-order-' + d.date); if (x) x.focus(); }, 0); return true;
    }
    case 'foodMine': case 'foodDel': {
      const name = a === 'foodDel' ? d.name : (S.drafts['fd-who-' + d.date] || meFull());
      const order = a === 'foodDel' ? '' : String(S.drafts['fd-order-' + d.date] ?? '').trim(), notes = a === 'foodDel' ? '' : String(S.drafts['fd-notes-' + d.date] ?? '').trim();
      const f = (S.food[foodKeyOf(d.date)] || {}).food || {}, had = (f.orders || []).some(o => o.name.toLowerCase() === name.toLowerCase());
      const who = name === meFull() ? 'Your' : name.split(' ')[0] + '’s';
      if (!order && !had) { toast('Type the order first.'); return true; }
      if (await foodDo(d.date, 'adminFoodOrder', { name, order, notes }, order ? who + ' order’s in.' : who + ' order was removed.')) {
        ['fd-who-', 'fd-order-', 'fd-notes-'].forEach(p => delete S.drafts[p + d.date]); render(); }
      return true;
    }
    case 'foodCopy': {
      const f = (S.food[foodKeyOf(d.date)] || {}).food || {};
      const text = (f.place ? f.place + '\n' : '') + (f.orders || []).map(foodOrderLine).join('\n');
      try { await navigator.clipboard.writeText(text); toast('Orders copied.'); } catch { toast('Couldn’t copy.'); }
      return true;
    }
    case 'foodFold': foodFoldSet(d.date, d.on === '1'); render(); return true;
    case 'foodOrdered': foodFoldSet(d.date, d.on === '1'); await foodDo(d.date, 'adminFoodSet', { ordered: d.on === '1' }, d.on === '1' ? 'Marked ordered. Orders are locked.' : 'Orders are open again.'); return true;
  }
  return false;
}

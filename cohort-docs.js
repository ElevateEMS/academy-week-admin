/* New cohort documents: "<cohort> Hybrid EMT Syllabus" (dates filled in), "<cohort> Suggested Schedule" (its weekly
   Meet dates counted from orientation, plus the syllabus's due-by and Academy Week dates),
   and an "Admin - <cohort>" folder with "<cohort> Dropped Students Record", made in the cohort's Drive
   folder by the Admin Apps Script (makeCohortDocs). Made right after "+ New cohort"; for any other
   cohort, the Setup Checklist's Syllabus / Suggested schedule items have a Make button (then Open ↗).
   Links are kept as cohorts/{key}.docs.
   The dates come from Course Details, written the way the syllabus writes them. Blank ones say TBD. */

const SYL_WD = ['Sun.', 'Mon.', 'Tues.', 'Wed.', 'Thurs.', 'Fri.', 'Sat.'];
const sylMonth = d => d.toLocaleDateString('en-US', { month: 'long' });
// "May 23rd, 2026" / "May 23rd" / "Sat., May 23rd" / "Sunday, September 13th, 2026"
const sylDate = (iso, { year = true } = {}) => { if (!isIsoDate(iso)) return ''; const d = parseIso(iso); return sylMonth(d) + ' ' + ordinal(d.getDate()) + (year ? ', ' + d.getFullYear() : ''); };
const sylDay = iso => isIsoDate(iso) ? SYL_WD[parseIso(iso).getDay()] + ', ' + sylDate(iso, { year: false }) : '';
const sylLong = iso => isIsoDate(iso) ? parseIso(iso).toLocaleDateString('en-US', { weekday: 'long' }) + ', ' + sylDate(iso) : '';
// "August 8-12, 2026", "May 30-June 3, 2026", "December 30, 2026-January 3, 2027"
function sylRange(a, b) {
  if (!isIsoDate(a) || !isIsoDate(b)) return '';
  const x = parseIso(a), y = parseIso(b);
  if (x.getFullYear() !== y.getFullYear()) return sylMonth(x) + ' ' + x.getDate() + ', ' + x.getFullYear() + '-' + sylMonth(y) + ' ' + y.getDate() + ', ' + y.getFullYear();
  if (x.getMonth() !== y.getMonth()) return sylMonth(x) + ' ' + x.getDate() + '-' + sylMonth(y) + ' ' + y.getDate() + ', ' + y.getFullYear();
  return sylMonth(x) + ' ' + x.getDate() + '-' + y.getDate() + ', ' + y.getFullYear();
}
// "10:00 AM – 2:00 PM" (Course Details' CPR time) → "1000-1400"; '' if either end can't be read.
const milRange = t => { const [a, b] = String(t || '').split(/\s*(?:[-–—]|to)\s*/i).map(milTime); return a && b ? a + '-' + b : ''; };
function syllabusFills() {
  const i = cohortInfo(), c = emCohortPerson(), aw = (S.sheet && S.sheet.academyStart) || '';
  const days = [1, 2, 3, 4, 5].map(dayDate);
  const f = {
    term: S.cohortKey || '',
    'orientation date': sylDate(c.orient), 'orientation day': sylDay(c.orient),
    'academy week dates': sylRange(days[0], days[4]),
    'cpr date': sylLong(i.cpr),
    'cpr time': courseExtra().cprTime || 'time TBD', // "(10:00 AM – 2:00 PM)" / "(time TBD)"
    'orientation times': (t => t ? t + '-' + milPlus(t, 4) : '1100-1500')(milTime(courseExtra().orientTime)), // the schedule table: "1100-1500" (4 hours slotted with VAOEMS, Dec 28 2026)
    'academy week location': courseExtra().awLocation,
    'coursework deadline': isIsoDate(aw) ? sylDate(addDays(aw, -1)) + ' at 8:00 AM' : '',
    'next due': sylDate(c.next, { year: false }), 'final due': sylDate(c.final, { year: false }),
    // The schedule table's Key Dates rows (Dec 22), from dates the app already has:
    'cpr signup deadline': isIsoDate(i.cpr) ? sylDay(addDays(i.cpr, -14)) : '', // (sign-ups close 2 weeks before the CPR day)
    'final due day': sylDay(c.final), 'cpr day': sylDay(i.cpr),
    'cpr times': milRange(courseExtra().cprTime), // "10:00 AM – 2:00 PM" → "1000-1400"
    'background day': isIsoDate(aw) ? sylDay((d => { d.setMonth(d.getMonth() - 1); return isoOf(d); })(parseIso(aw))) : '', // (a month before Academy Week, like the roster's overdue check)
    'coursework due day': isIsoDate(aw) ? sylDay(addDays(aw, -1)) : '',
  };
  days.forEach((iso, n) => { f['day ' + (n + 1)] = sylDay(iso); });
  return f;
}
const cohortDocs = () => (S.cohortDoc && S.cohortDoc.docs) || null;

// On the Setup Checklist's "Syllabus" and "Suggested schedule" items: Make (both at once) until they're made, then Open ↗.
function setupDocBtn(text) {
  const kind = /^\s*syllabus\s*$/i.test(text) ? 'syllabus' : /^\s*suggested schedule\s*$/i.test(text) ? 'schedule' : null;
  if (!kind) return '';
  if (S.docsBusy === S.cohortKey) return '<span class="muted small">Making…</span>';
  const d = cohortDocs();
  if (!d) return `<button class="btn tiny" data-act="makeDocs" title="Makes this cohort’s syllabus (dates filled in), suggested schedule and Admin folder in the cohort folder">Make</button>`;
  return `<a class="btn tiny" href="${esc(d[kind])}" target="_blank" rel="noopener" data-name="${esc(S.cohortKey + (kind === 'syllabus' ? ' Syllabus' : ' Suggested Schedule'))}">Open ↗</a>`;
}
async function makeCohortDocs({ quiet = false } = {}) {
  const key = S.cohortKey;
  if (!key || !S.sheet || S.docsBusy === key) return;
  S.docsBusy = key; render();
  try {
    // (+ the two dates the schedule counts its weeks from: orientation and Academy Week's first day)
    const res = await Sheets.makeCohortDocs(key, { ...syllabusFills(), orientIso: emCohortPerson().orient, awIso: (S.sheet && S.sheet.academyStart) || '' });
    await Store.set('cohorts/' + key, { docs: res.docs });
    const tbd = Object.entries(syllabusFills()).filter(([, v]) => !v).map(([k]) => k);
    const note = res.scheduleNote ? ' ' + res.scheduleNote : '';
    if (!quiet || tbd.length || note) toast(`${res.made.length ? 'Made ' + res.made.join(', ') : 'They were already there'}.${tbd.length ? ' Some dates say TBD in the syllabus (' + tbd.join(', ') + ').' : ''}${note}`);
  } catch (e) {
    alert(`Couldn’t make ${key}’s syllabus and schedule:\n\n${e.message}`);
  } finally { if (S.docsBusy === key) S.docsBusy = null; render(); }
}

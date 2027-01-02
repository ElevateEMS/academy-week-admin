/* Talks to the "Elevate EMS Admin" Apps Script (was "Academy Week Admin Backend"), which reads the Google Sheets:
     listCohorts                 -> Student Cohort Config, "Cohorts" tab
     loadCohort(key)             -> that cohort's Student Roster tab (names, column P, Academy Week Start)
                                    and its Staffing tab (who works which day)
     changeContacts(key, s, by)  -> adds/subtracts from that student's column P
     setCells(key, s, cells)     -> changes their roster boxes, { letter: value } (Students page; outbox when offline)
     setPsych(key, row, name, cells) -> the Psychomotor Exam tab's row: { med, medRe, trauma, traumaRe, notes } (outbox when offline)
     addPsychTester(key, name)   -> someone outside the class onto that tab ({ row, name })
     psychFile(key, person, kind, file) -> an Additional Psychomotor Exam Candidate's eligibility letter ("letter") or a
                                    VAOEMS scenario ("scenario") into "Admin - <cohort>/Psychomotor Exam - <Name>" ({ file, folderUrl })
     psychExport(key, person, info) -> their results PDF for VAOEMS, saved in that folder ({ pdfUrl, folderUrl })
     exportCohort(key, tabs)     -> "<cohort> Cohort Files (exported <date>).zip" in the Admin folder: the app's Course Records .xlsx
                                    (tabs) + an Excel copy of every Google Sheet in the cohort folder ({ name, url, sheets, skipped, zip (base64, '' if huge) })
     removeCohortData(key, typed) -> a Former cohort out of the app (Finalize → Remove from app): final backup JSON first, then
                                    cohorts/<key> cleared, a note left ({ removed, backup: { name, url, where } })
     saveStudentRecord(key, name, html) -> "<Name> - Student Record (<date>).pdf" in the Admin folder, made from html ({ name, url })
     psychMove(from, to, person) -> a tester between a cohort's exam and a private one ("" = private): Drive folder + Psychomotor Exam tab row ({ folderUrl, row })
     setPhone(key, s, phone)     -> their phone, as the note on their name (B) on the roster
     evalLinks(key)              -> the cohort's Peer Evaluation / Student Feedback form link codes (eval.html, QR codes)
     setPortalStatus(key, s, status, todo) -> Active / Paused in their AD (Portal Status); from an overdue payment to-do,
                                    the to-do remembers the pause so paying unpauses them
     changeStudent(key, s, ch)   -> a new name and/or email ({ name, email }): the roster, the Student Hub's Assignment Log,
                                    Review Session Sign-Ups and submissions folder, and their history here (see changeStudent_)
     moveStudent(key, name, to)  -> to another Active/Upcoming cohort: roster row + history here (see moveStudent_)
     dropStudent(key, s, drop)   -> Drop / Withdraw ({ kind, date, note }): off the main roster (the rows under them move
                                    up), onto the dropped list under it as Blocked, a row in the Dropped Students Record,
                                    and two Course To-Dos (JBL report then access, VAOEMS disposition)
     listScenarios               -> the scenario Docs in the Medical and Trauma folders (names, links)
     createCohort(key, info)     -> adds a cohort to the config sheet and makes its folder + sheets (Admin script provisionCohort_),
                                    then any course details typed in go into its settings box
     setStatus(key, status)      -> Upcoming / Active / Former in the config sheet (column F); Former moves the
                                    cohort folder into "Former Cohorts" (and back to My Drive if made current again)
     saveSettings(key, info)     -> writes course details (only the fields sent) into the settings box
     createDrafts(drafts)        -> puts emails in gbrown@'s Gmail Drafts ({ to, cc, bcc, subject, html, text }); never sends
     docPdf(id)                  -> a Google Doc as a PDF (base64), for the shirt-shipping print packet
     makeCohortDocs(key, fills)  -> the cohort's syllabus (dates filled in), suggested schedule and Admin folder
     cohortDates                 -> each Upcoming/Active cohort's Orientation, Full CPR and Academy Week start
                                    (for Key Dates on the Admin page)
     listInquiries / checkInquiries / saveInquiry / deleteInquiry / saveInquirySettings
                                 -> the Info Requests tracker on the Admin page (the config sheet's Info Requests tab)
     listShares / saveShare(share) / stopShare(id)
                                 -> the Partner Progress View: who sees which cohort or student, and how much (the config
                                    sheet's Partner Shares tab); each answers with the whole list again
     signLinks(key, roster, names) -> each student's private orientation roster signing link code (Test cohorts until December)
     rosterSigs(key, date)       -> the signatures on one orientation roster so far (app database), with the images
     saveRosterList(key, date, list) -> who's on that roster (names, times), for the student signing page
     clearRosterSig(key, date, name) -> takes one off and unticks their Orientation Roster box (H)
     saveRosterPdf(key, name, pdf) -> the finished roster PDF (base64) into the cohort's Admin folder (replaces one of the same name)
     rosterPdfFile(url)          -> a saved roster PDF back out of Drive ({ pdf (base64), name }), for Download
     saveFeedbackPdfs(key)       -> "<cohort> Peer Evaluations" + "<cohort> Instructor & Course Feedback" PDFs into the Admin folder (replaces the old ones)
     financeInfo(date)           -> the Quick Log's expense categories ({ tab, categories }) from "<year> Expenses" in $ Finances
     logExpense(item)            -> one expense as a row there ({ date, category, amount, notes, photo }) -> { tab, row, receipt }
     resetTestCohort(key, typed) -> a Test cohort back to brand new (app data, its sheet's rows, its folder's files to the trash)

   Each student comes with their email (C), Textbook (D), Next (E) and Final (F) installment checkboxes, and
   their first class assignments: First Class Paperwork (G) as fcp, Orientation Roster (H) as orientRoster,
   Ride Along Agreement (L) as rideAgreement.
   Each student also has cells: every roster column the Students page shows, by letter (D–AD, see RC in defaults.js; checkboxes true/false),
   and loadCohort sends choices: { P, W, Y, Z, AA, AB, AC } (the sheet's own dropdown options).
   loadCohort also brings the cohort's settings box (AF/AG: JBL code, dates, Meet link,
   review dates, and the VAOEMS course # in AF4 / late course # in AG4) as `info`, plus its status and links
   to its sheet and folder.

   In sample mode it answers with pretend data instead. */
const Sheets = (() => {
  if (!Store.configured) return sampleSheets();

  // No internet: an error with .offline set (the outbox below keeps changes; reads fall back to the last copy).
  const offlineErr = () => Object.assign(new Error('You’re offline.'), { offline: true });
  // Calls that only read (everything else changes something in Google, so ⌘Z can't undo that step: store.js Undo).
  const AUTO = /^(saveRosterList)$/; // (the app saves roster lists on its own)
  const READS = /^(refreshPortal|cohortDates|contactFile|contactFiles|docPdf|evalLinks|financeInfo|listCohorts|listInquiries|listScenarios|listShares|loadCohort|moduleReviews|rosterPdfFile|rosterSigs|shirtSheet|signLinks)$/;
  async function call(action, params = {}) {
    if (!READS.test(action) && !AUTO.test(action) && !flushing && typeof Undo !== 'undefined') Undo.sheet(action);
    if (navigator.onLine === false) throw offlineErr();
    let token, res;
    try {
      token = await Store.idToken();
      // Sent as plain text on purpose: Apps Script can't answer the extra "preflight"
      // check browsers make for JSON requests.
      res = await fetch(APPS_SCRIPT_URL, { method: 'POST', body: JSON.stringify({ action, token, ...params }) });
    } catch (e) {
      if (e instanceof TypeError || /network/i.test(e.code || e.message || '')) throw offlineErr();
      throw e;
    }
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'The Google Sheet didn’t answer.');
    return out;
  }

  /* ---------- Outbox: changes made while offline ----------
     Saving an inquiry or partner, deleting one, a Quick Log entry and Course Details: with no internet they're kept on
     this device (localStorage 'aw-outbox', in order) and shown right away (marked pending), then sent in the same order
     once it's back online. A new inquiry/partner gets a "tmp-" id until it's sent; later changes to it follow it. */
  const OUTBOX = 'aw-outbox';
  const readBox = () => { try { return JSON.parse(localStorage.getItem(OUTBOX)) || []; } catch { return []; } };
  const writeBox = list => { localStorage.setItem(OUTBOX, JSON.stringify(list)); }; // (throws when there's no room: the caller says so)
  const who = () => /^nbrown@/i.test((S.user && S.user.email) || '') ? 'Nick' : 'Bella';
  let flushing = false;
  function enqueue(action, params, extra = {}) {
    const list = readBox();
    list.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), action, params, at: Date.now(), ...extra });
    try { writeBox(list); } catch { throw new Error('Couldn’t save this on the device to send later (a photo may be too big). Try again once you’re online.'); }
    render();
  }
  async function viaOutbox(action, params, optimistic, extra) {
    if (typeof Undo !== 'undefined') Undo.sheet(action);
    if (!readBox().length) { // (with something already waiting, this goes after it, in order)
      try { return { live: await call(action, params) }; } catch (e) { if (!e.offline) throw e; }
    }
    enqueue(action, params, extra);
    setTimeout(() => Sheets.flushOutbox(), 0);
    return { queued: optimistic() };
  }
  // What a saved inquiry/partner looks like before the sheet has it.
  function pendingRow(listName, item, tmp) {
    const list = (S.inq && S.inq[listName]) || [];
    const cur = item.id ? list.find(x => x.id === item.id) : null;
    const { contact, editContact, ...rest } = item;
    const row = { ...(cur || { id: tmp, received: item.received || item.added || todayIso(), added: item.added || todayIso(), source: item.source || 'Call', message: item.message || '', reply: '', contacts: [] }), ...rest, pending: true };
    let contacts = [...((cur && cur.contacts) || [])];
    if (editContact) { const i = editContact.i; if (editContact.del) contacts.splice(i, 1); else if (contacts[i]) contacts[i] = { ...contacts[i], d: editContact.d, note: editContact.note }; }
    if (contact) contacts.push({ ...contact, by: who() });
    row.contacts = contacts;
    return row;
  }
  function putRow(listName, row, oldId) { // into S.inq (and the copy kept on this device)
    if (!S.inq) return;
    const list = S.inq[listName] = S.inq[listName] || [];
    const i = list.findIndex(x => x.id === (oldId || row.id));
    if (i >= 0) list[i] = row; else list.unshift(row);
    keepCopy('inq', S.inq);
  }
  const saveRow = (action, listName) => async item => {
    const tmp = item.id ? null : 'tmp-' + Date.now();
    const r = await viaOutbox(action, { item }, () => pendingRow(listName, item, tmp), tmp ? { tmp } : {});
    return r.live ? r.live.item : r.queued;
  };
  const deleteRow = (action, listName) => async id => {
    if (String(id).startsWith('tmp-')) { // never sent: just drop it and its waiting changes
      writeBox(readBox().filter(op => op.tmp !== id && !(op.params.item && op.params.item.id === id)));
      return {};
    }
    const r = await viaOutbox(action, { id }, () => ({ queued: true }));
    return r.live || r.queued;
  };
  // Sends what's waiting, oldest first. Stops at the first one that can't go (offline, or the sheet said no: shown in the bar).
  async function flushOutbox() {
    if (flushing || navigator.onLine === false || !S.user) return;
    let list = readBox(); if (!list.length) return;
    flushing = true; render();
    const ids = {}; let sent = 0, inq = false, settings = false;
    try {
      while ((list = readBox()).length) {
        const op = list[0], params = JSON.parse(JSON.stringify(op.params));
        if (params.item && ids[params.item.id]) params.item.id = ids[params.item.id];
        if (params.id && ids[params.id]) params.id = ids[params.id];
        let out;
        try { out = await call(op.action, params); }
        catch (e) {
          if (e.offline) break;
          op.err = e.message; writeBox([op, ...list.slice(1)]); break;
        }
        if (op.tmp && out.item) { ids[op.tmp] = out.item.id; writeBox(readBox().map(o => { // later changes to it now use its real id
          if (o.params.item && o.params.item.id === op.tmp) o.params.item.id = out.item.id; if (o.params.id === op.tmp) o.params.id = out.item.id; return o; })); }
        if (out.item) putRow(op.action === 'savePartner' ? 'partners' : 'items', out.item, op.tmp || out.item.id);
        if (/Inquiry|Partner/.test(op.action)) inq = true;
        if (op.action === 'saveSettings') settings = true;
        writeBox(readBox().slice(1)); sent++;
      }
    } finally { flushing = false; }
    if (sent) {
      toast(sent === 1 ? '1 change synced.' : sent + ' changes synced.');
      if (inq && typeof loadInquiries === 'function') loadInquiries();
      if (settings && S.cohortKey && typeof loadSheet === 'function') loadSheet();
    }
    render();
  }

  return {
    listCohorts: () => call('listCohorts').then(o => o.cohorts),
    refreshPortal: () => call('refreshPortal'), // (Dec 29: Settings → Refresh Student Portal now)
    loadCohort: key => call('loadCohort', { cohort: key }),
    changeContacts: (key, student, by) =>
      call('changeContacts', { cohort: key, row: student.row, name: student.name, by }).then(o => o.count),
    setCells: async (key, student, cells) => { // (shown right away; with no internet it waits in the outbox)
      const r = await viaOutbox('setRosterCells', { cohort: key, row: student.row, name: student.name, cells }, () => ({ queued: true }));
      return r.live || r.queued;
    },
    setPsych: async (key, row, name, cells) => { const r = await viaOutbox('setPsychCells', { cohort: key, row, name, cells }, () => ({ queued: true })); return r.live || r.queued; },
    addPsychTester: (key, name) => call('addPsychTester', { cohort: key, name }),
    psychFile: (key, person, kind, f) => call('psychFile', { cohort: key, person, kind, fileName: f.name, mime: f.type, data: f.data }),
    psychExport: (key, person, info) => call('psychExport', { cohort: key, person, info }),
    psychDraft: (key, person, draft) => call('psychDraft', { cohort: key, person, draft }), // (NREMT email as a Gmail draft, attachments included)
    adminFile: (key, kind, f) => call('adminFile', { cohort: key, kind, fileName: f.name, mime: f.type, data: f.data }), // (the MCI rosters file, into the cohort's Admin folder)
    psychMove: (from, to, person) => call('psychMove', { from, to, person }),
    exportCohort: (key, tabs) => call('exportCohort', { cohort: key, tabs }),
    saveStudentRecord: (key, name, html) => call('saveStudentRecord', { cohort: key, name, html }),
    removeCohortData: (key, typed) => call('removeCohortData', { cohort: key, typed }),
    setPhone: (key, student, phone) => call('setPhone', { cohort: key, row: student.row, name: student.name, phone }), // the note on their name
    contactFiles: (key, student) => call('contactFiles', { cohort: key, name: student.name, email: student.email }), // { files: [{ k ('tr' | '3'), to, id, mime, name, at }], folderUrl }
    contactFile: (key, student, id) => call('contactFile', { cohort: key, name: student.name, email: student.email, id }), // { mime, data (base64) }
    saveContactFile: (key, student, f) => call('saveContactFile', { cohort: key, name: student.name, email: student.email, kind: f.kind, from: f.from, to: f.to, data: f.data }), // { id, name, url }: paper contacts / All Patient Contacts.pdf into their folder
    setContactsNote: (key, student, note) => call('setContactsNote', { cohort: key, row: student.row, name: student.name, note }), // the note on their Patient Contacts cell (column Q)
    evalLinks: key => call('evalLinks', { cohort: key }).then(o => o.links), // { peer, feedback }: the eval.html link codes
    setPortalStatus: (key, student, status, todo) => call('setPortalStatus', { cohort: key, name: student.name, email: student.email, status, todo }), // { status }
    dropStudent: (key, student, drop) => call('dropStudent', { cohort: key, name: student.name, email: student.email, ...drop }), // { line, docUrl, warnings }
    reviewSignups: key => call('reviewSignups', { cohort: key }), // { rows: [{ row, name, email, dates: [iso], question, questionAt, shot, reviewed }] } (2027: questions: [{ date, question, shot, at, reviewed, row }] instead)
    setReviewReviewed: (key, row, email, on) => call('setReviewReviewed', { cohort: key, row, email, on }), // { reviewed }
    setReviewDemo: (key, email, name, date) => call('setReviewDemo', { cohort: key, email, name, date }), // their Patient Assessment Demonstration date (yyyy-MM-dd, '' = clear) → { demo }
    portalActive: key => call('portalActive', { cohort: key }), // { active: [{ name, email, since }] } (in the Student Portal now: Code.gs portalActive_)
    studentLogs: (key, q) => call('studentLogs', { cohort: key, q: q || '' }), // { assign: [{ at, name, email, what, status, link, note }], logins: [{ at, name, email, ended, mins }], activity } newest first (q: a name / email: every matching row, no cap)
    submissionFolder: (key, student, email) => call('submissionFolder', { cohort: key, name: student.name, email }), // { url } ('' = none yet)
    changeStudent: (key, student, ch) => call('changeStudent', { cohort: key, name: student.name, newName: ch.name, newEmail: ch.email }), // { name, email, warnings }
    moveStudent: (key, name, to) => call('moveStudent', { cohort: key, name, to }), // { name, cohort, row, warnings }
    listScenarios: () => call('listScenarios').then(o => o.scenarios),
    createCohort: (key, info) => call('createCohort', { cohort: key, info }),
    setStatus: (key, status) => call('setStatus', { cohort: key, status }),
    renameFolder: (key, name) => call('renameFolder', { cohort: key, name }), // the cohort's Drive folder → its display name
    syncGrades: key => call('syncGrades', { cohort: key }), // { students, courseCells }: the Grades tab + column U, from the quiz server's grades
    scheduleWeeks: key => call('scheduleWeeks', { cohort: key }), // { weeks: [{ week, lectures }] } from "<key> Suggested Schedule"
    setScheduleTitle: (key, custom) => call('setScheduleTitle', { cohort: key, custom }), // { changed, syllabus: n } heading ↔ "Course Schedule"
    saveSettings: async (key, info) => {
      const r = await viaOutbox('saveSettings', { cohort: key, info }, () => {
        const base = key === S.cohortKey && S.sheet ? { ...(S.sheet.info || {}) } : {}, next = { ...base, ...info, pending: true };
        if ('courseNos' in info) { const [a = '', b = ''] = String(info.courseNos || '').split('/').map(x => x.trim()); Object.assign(next, { courseNo: a, lateCourseNo: b }); }
        return next;
      });
      return r.live ? r.live.info : r.queued;
    },
    createDrafts: drafts => call('createDrafts', { drafts }), // { count, warning } (warning: made without your signature)
    docPdf: id => call('docPdf', { id }).then(o => o.pdf), // a Google Doc as a PDF (base64), for the print packet
    makeCohortDocs: (key, fills) => call('makeCohortDocs', { cohort: key, fills }), // { made, found, docs: { syllabus, schedule, adminFolder, dropped } }
    listInquiries: () => call('listInquiries'),     // website info requests: { items, settings, waitingReason, lastCheck, timerOn }
    checkInquiries: () => call('checkInquiries'),   // check now (makes any drafts), then the same as listInquiries
    saveInquirySettings: settings => call('saveInquirySettings', { settings }).then(o => o.settings),
    saveInquiry: saveRow('saveInquiry', 'items'),     // a call you add, or changes to a row (outbox when offline)
    deleteInquiry: deleteRow('deleteInquiry', 'items'),
    inquiryMessage: id => call('inquiryMessage', { id }), // a website inquiry's whole message (from its form email): { item }
    draftFollowUps: (ids, okNames) => call('draftFollowUps', { ids, okNames: okNames || [] }),
    studentMatch: () => call('studentMatch'), // current students by email / phone / name → cohort: { who } // the Follow up button: { items, made, skipped } (drafts in gbrown@'s Drafts)
    draftInquiryReply: id => call('draftInquiryReply', { id }), // "Make reply draft": { item, waiting } (the reply in gbrown@'s Drafts)
    savePartner: saveRow('savePartner', 'partners'), // Info Requests → Partners: a new one, or changes (outbox when offline)
    deletePartner: deleteRow('deletePartner', 'partners'),
    listShares: () => call('listShares').then(o => o.shares), // [{ id, partnerId, partner, cohort, student, email, level, added, by }]
    saveShare: share => call('saveShare', { share }).then(o => o.shares), // { id?, partnerId, cohort, student, email, level } ('' student = whole cohort)
    stopShare: id => call('stopShare', { id }).then(o => o.shares),
    cohortDates: () => call('cohortDates').then(o => o.cohorts), // [{ key, status, firstDay, cpr, academyStart }]
    shirtSheet: key => call('shirtSheet', { cohort: key }), // { name, url, rows: [{ row, printed, full, email, size, street, unit, city, state, zip, shipped, note }] }
    signLinks: (key, roster, names) => call('signLinks', { cohort: key, roster, names }).then(o => o.links), // { name: code }
    rosterSigs: (key, date) => call('rosterSigs', { cohort: key, date }).then(o => o.sigs), // [{ name, signedAt, late, png (base64) }]
    saveRosterList: (key, date, list) => call('saveRosterList', { cohort: key, date, list }), // who's on it, for the signing page
    clearRosterSig: (key, date, name) => call('clearRosterSig', { cohort: key, date, name }),
    saveRosterPdf: (key, name, pdf) => call('saveRosterPdf', { cohort: key, name, pdf }), // { url, name, replaced }
    rosterPdfFile: url => call('rosterPdfFile', { url }), // { pdf (base64), name }
    moduleReviews: () => call('moduleReviews'), // { rows: [{ at, cohort, module, weakest, strongest, comments }], url } (the Module Evaluation form)
    saveFeedbackPdfs: key => call('saveFeedbackPdfs', { cohort: key }), // { at, peer: { url, name, n } | null, feedback: … | null } (also saved on the cohort as feedbackPdfs)
    financeInfo: (date, kind) => call('financeInfo', { date, kind }),
    finCloseYear: year => call('finCloseYear', { year }), // "$ Close out last year" → Run: { year, records, files, receipts, hidden, archive, already }
    logExpense: async item => { const r = await viaOutbox('logExpense', { item }, () => ({ queued: true, tab: (item.date || '').slice(0, 4) + ' ' + item.kind })); return r.live || r.queued; },
    // A "Schedule ride alongs" to-do checked off (or not): ticks Confirmed on their Clinical Tracking row (outbox when offline).
    confirmRideAlong: async (key, raKey, row, done) => { const r = await viaOutbox('confirmRideAlong', { cohort: key, raKey, row, done }, () => ({ queued: true })); return r.live || r.queued; },
    // The outbox: how many are waiting, the first one's error (if the sheet turned it down), send now, drop the stuck one.
    outbox: () => { const l = readBox(); return { count: l.length, err: l[0] && l[0].err || '', flushing }; },
    outboxOps: () => readBox().map(o => ({ action: o.action, params: o.params })), // (what's waiting: laid on top of a fresh copy)
    flushOutbox,
    dropFirstOutbox: () => { writeBox(readBox().slice(1)); render(); },
    resetTestCohort: (key, typed) => call('resetTestCohort', { cohort: key, confirm: typed }), // { docs, trashed, sheetsCleared }
  };
})();

// Sample mode's Partner Progress View shares (sheets.js listShares; changes last until the page reloads).
let sampleShares = [{ id: 's-1', partnerId: 'p-1', partner: 'Henrico Hatzalah', cohort: 'Fall 2026', student: '', email: '', level: 'Full progress', added: '2026-11-30', by: 'Bella' }];
const sampleInquiries = {
  items: [
    { id: 'a', received: '2026-10-24', source: 'Website', name: 'Morgan Ellis', email: 'morgan@example.com', phone: '(804) 555-0141', message: 'Looking for more info', cohort: 'Spring 2027', status: 'Needs follow-up', notes: '', reply: 'Drafted 2026-10-24' },
    { id: 'b', received: '2026-10-20', source: 'Voicemail', name: 'Taylor Brooks', email: '', phone: '(804) 555-0167', message: 'hi my name is Taylor Brooks I was calling to speak to someone about the program if someone could call me back', cohort: 'Spring 2027', status: 'Needs follow-up', notes: '', reply: '' },
    { id: 'c', received: '2026-10-02', source: 'Website', name: 'Sam Rivera', email: 'sam@example.com', phone: '', message: 'Can you tell me more about the program?', cohort: 'Spring 2027', status: 'Responded', notes: 'Asked about payment plan', reply: 'Drafted 2026-10-02' },
    { id: 'd', received: '2026-09-12', source: 'Call', name: 'Jordan Lee', email: 'jordan@example.com', phone: '(804) 555-0182', message: '', cohort: 'Fall 2026', status: 'Enrolled', notes: '', reply: '' },
  ],
  partners: [
    { id: 'p-1', added: '2026-09-02', org: 'Henrico Hatzalah', contact: 'Chris Porter', phone: '(804) 555-0140', email: 'chris@example.org', type: 'Agency', about: 'Sponsoring members', status: 'Active partner/advertiser', notes: '', contacts: [], followUp: '', logins: 'chris@example.org, training@example.org' },
    { id: 'p-2', added: '2026-10-11', org: 'Orange County Fire & EMS', contact: 'Dana Pruitt', phone: '', email: 'dpruitt@example.gov', type: 'Department', about: 'Recruits', status: 'Active partner/advertiser', notes: '', contacts: [], followUp: '', logins: '' },
  ],
  cohorts: ['Fall 2026', 'Spring 2027'],
  settings: { tuition: '$1,500', textbook: '$250', lateFee: '$100', months: { spring: ['January', 'May'], summer: ['May', 'August'], fall: ['August', 'December'] } },
  waitingReason: 'No upcoming cohort yet. Add the next one with + New cohort (with its dates).', lastCheck: new Date().toISOString(), timerOn: true,
};
function sampleSheets() {
  const names = ['Alvarez, Marco', 'Bennett, Kayla', 'Chen, Olivia', 'Dawson, Tyler (TJ)', 'Ellis, Jordan',
    'Foster, Amara', 'Grant, Elijah', 'Hughes, Sophie', 'Iverson, Caleb', 'Jackson, Nia', 'Keller, Ryan',
    'Lopez, Isabella', 'Morgan, Avery', 'Nguyen, Daniel', 'Owens, Harper', 'Patel, Riya', 'Test Student'];
  const KEY = 'academy-week-sample-pc';
  const sampleSigs = {}; // sample mode: no student signs (Copy signing link opens nothing real)
  const counts = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  const samplePsych = (() => { try { return JSON.parse(localStorage.getItem(KEY + '-psych')) || {}; } catch { return {}; } })();
  // Pretend roster boxes (D–AC) for the Students page, plus whatever's been changed here.
  const sampleCellStore = (() => { try { return JSON.parse(localStorage.getItem(KEY + '-cells')) || {}; } catch { return {}; } })();
  const sampleCells = (name, i) => ({ // (by RC: the Dec 2026 roster layout)
    [RC.book]: i % 3 === 0, [RC.next]: i % 4 !== 1, [RC.final]: i % 5 === 0, [RC.fcp]: i % 3 !== 1, [RC.orient]: i % 6 !== 2, [RC.cpr]: i % 2 === 0,
    [RC.cprSign]: i % 2 ? '9/13/2026' : '', [RC.fp]: i % 5 !== 3, [RC.agree]: i % 4 !== 2, [RC.vitals]: i % 2 === 0, [RC.review]: i % 3 === 0,
    [RC.clear]: i % 3 !== 2, [RC.sched]: i % 3 === 0 ? 'Requested' : i % 3 === 1 ? 'Self Scheduled' : '',
    [RC.contacts]: String(counts[name] ?? [10, 7, 3, 10, 5, 0, 12, 9][i % 8]), [RC.comp]: i % 4 === 0, [RC.prep]: i % 3 === 0,
    [RC.finalExam]: i % 5 === 0 ? '84' : '', [RC.grade]: ['91', '86', '76', '', '88', '94', '79', ''][i % 8], [RC.skills]: i % 4 === 0,
    [RC.psych]: i % 4 === 0 ? 'Pass' : '', [RC.lcp]: false, [RC.vaoems]: i % 7 === 0 ? 'Submitted' : '', [RC.nremtDispo]: '',
    [RC.n1]: i % 9 === 0 ? 'Pass' : '', [RC.n2]: '', [RC.n3]: '',
    [RC.notes]: i === 3 ? 'Paid for alternative orientation' : i === 5 ? 'With a rescue squad, getting their own CPR' : '',
    ...(sampleCellStore[name] || {}),
  });
  const start = new Date(); start.setDate(start.getDate() - 1); // "today" is Day 2 in sample mode
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const wait = v => new Promise(r => setTimeout(() => r(v), 150));

  const staff = [
    { name: 'Nick', role: 'Instructor', days: [1, 2, 3, 4, 5] },
    { name: 'Bella', role: 'Instructor', days: [5] },
    { name: 'Jo', role: 'Instructor', days: [1, 2, 3, 4, 5] },
    { name: 'Mark', role: 'Instructor', days: [1, 2] },
    { name: 'Dana', role: 'Instructor', days: [2, 3, 4] },
    { name: 'Sam', role: 'Assistant', days: [5] },
    { name: 'Riley', role: 'Patient', days: [5] },
  ];
  const subs = ['Skills', 'Scenarios', 'Review', 'Final Review', 'Psychomotor'];
  const labels = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'];

  const cohorts = [
    { key: 'Spring 2026', status: 'Former' },
    { key: 'Fall 2026', status: 'Active' },
    { key: 'Test 2026', status: 'Active' },
  ];
  const orient = new Date(start); orient.setDate(orient.getDate() - 119);
  const reviews = [7, 14, 28, 42].map(n => { const d = new Date(orient); d.setDate(d.getDate() + n); return iso(d); });

  const blank = { jbl: '', firstDay: '', cpr: '', academyStart: '', meet: '', reviews: [], courseNo: '', lateCourseNo: '', courseNos: '' };
  const saved = {}; // course details "written to the sheet" in sample mode
  const fresh = key => (cohorts.find(c => c.key === key) || {}).status === 'Upcoming' && !saved[key];
  const infoFor = key => saved[key] || (fresh(key) ? { ...blank }
    : { jbl: '6B37F3', firstDay: iso(orient), cpr: '', academyStart: iso(start), meet: 'meet.google.com/abc-defg-hij', reviews });

  return {
    listCohorts: () => wait(cohorts.map(c => ({ ...c, sheetUrl: 'https://docs.google.com/spreadsheets/' }))),
    async createCohort(key, info) {
      if (cohorts.some(c => c.key === key)) throw new Error(key + ' is already in the config sheet.');
      cohorts.push({ key, status: 'Upcoming' });
      if (info && Object.keys(info).length) saved[key] = { ...blank, ...info };
      return wait({ cohort: key, info: saved[key] || null });
    },
    async saveSettings(key, info) {
      const next = { ...infoFor(key), ...info };
      if ('courseNos' in info) { const [a = '', b = ''] = String(info.courseNos || '').split('/').map(x => x.trim()); Object.assign(next, { courseNo: a, lateCourseNo: b, courseNos: [a, b].filter(Boolean).join(' / ') }); }
      saved[key] = next;
      return wait(saved[key]);
    },
    async setStatus(key, status) {
      const c = cohorts.find(x => x.key === key); if (c) c.status = status;
      return wait({ cohort: key, status });
    },
    async renameFolder(key, name) { console.log('Sample mode: the folder would be renamed', name); return wait({ cohort: key, name }); },
    async syncGrades() { return { students: 0, courseCells: 0 }; },
    async contactFiles(key, student) { // sample: a Training Record and 5 contacts (the 5th a combined file of 3)
      return wait({ files: [{ k: 'tr', id: 'tr', mime: 'image/svg+xml', name: student.name + ' - Clinical Training Record.pdf' }]
        .concat([1, 2, 3, 4].map(n => ({ k: String(n), to: n, id: 'c' + n, mime: 'image/svg+xml', name: student.name + ' - Patient Contact #' + n + '.png' })),
          [{ k: '5', to: 7, id: 'c5', mime: 'image/svg+xml', name: student.name + ' - Patient Contacts #5-7.pdf' }]), folderUrl: '' });
    },
    async contactFile(key, student, id) { // sample: a plain page with its name on it
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100"><rect width="850" height="1100" fill="#fff" stroke="#ccc"/><text x="60" y="120" font-family="sans-serif" font-size="40" fill="#02273d">${id === 'tr' ? 'Clinical Training Record' : 'Patient Contact ' + id.slice(1)}</text>${Array.from({ length: 24 }, (_, i) => `<line x1="60" x2="790" y1="${200 + i * 36}" y2="${200 + i * 36}" stroke="#dde"/>`).join('')}</svg>`;
      return wait({ mime: 'image/svg+xml', data: btoa(svg) });
    },
    async saveContactFile(key, student, f) { console.log('Sample mode: a PDF would be saved to their folder', f.kind, f.from, f.to, Math.round(f.data.length * 0.75 / 1024) + ' KB'); return wait({ id: 'x', name: f.kind, url: '' }); },
    async setContactsNote(key, student, note) { console.log('Sample mode: the Patient Contacts cell note would be', note); return wait({ note }); },
    async scheduleWeeks() { // sample: a weekly schedule like the master's (week 0 = orientation)
      const L = ['State and course paperwork/signatures', 'Ch 1 EMS Systems Ch 2 Safety', 'Ch 3 Legal/Ethical Ch 4 Documentation Ch 5 Terminology', 'Ch 6 Human Body Ch 7 Lifespan Ch 8 Lifting/Moving **Module 1 Exam**',
        'Ch 9 Team Approach Ch 10 Assessment', 'Ch 11 Airway Ch 12 Pharm', 'Ch 13 Shock Ch 14 BLS Resuscitation', 'Ch 15 Medical Overview **Module 2 Exam** Ch 16 Respiratory', 'Ch 17 Cardiac Ch 18 Neuro',
        'Ch 19 GI/GU Ch 20 Endocrine', 'Ch 21 Allergy Ch 22 Toxicology', 'Ch 23 Behavioral **Module 3 Exam** Ch 24 Trauma Overview', 'Ch 25 Bleeding Ch 26 Soft-tissue Ch 27 Face/Neck', 'Ch 28 Head/Spine Ch 29 Chest',
        'Ch 30 Abdominal Ch 31 Ortho **Module 4 Exam**', 'Ch 32 Environment Ch 33 GYN', 'Ch 34 OB & Neonatal Care', 'Ch 35 Special Patients Ch 36 Transport Operations', 'Ch 37 Extrication Ch 38 MCIM Ch 39 Terrorism (no lecture/quiz)', '**Module 5 Exam** **Study for Final Exam**'];
      return wait({ weeks: L.map((lectures, week) => ({ week, lectures })) });
    },
    async setScheduleTitle(key, custom) { console.log('Sample mode: the schedule heading would say', custom ? 'Course Schedule' : 'Suggested Course Schedule'); return wait({ changed: true, syllabus: 1 }); },
    loadCohort: key => { const info = infoFor(key); return wait({
      cohort: key,
      status: (cohorts.find(c => c.key === key) || {}).status || '',
      sheetUrl: 'https://docs.google.com/spreadsheets/', folderUrl: 'https://drive.google.com/drive/',
      info,
      academyStart: info.academyStart, reviewAssess: true, // (sample: has the Review Session Assessment column)
      students: names.map((name, i) => ({ row: i + 5, name, status: 'Active', contacts: counts[name] ?? (i % 4 === 0 ? 3 : 5),
        email: i === 6 ? '' : slug(name).replace(/-/g, '.') + '@example.com', textbook: i % 3 === 0, paidNext: i % 4 !== 1, paidFinal: i % 5 === 0,
        fcp: i % 3 !== 1, orientRoster: !!sampleSigs[name], rideAgreement: i % 4 !== 2, cells: sampleCells(name, i), phone: i === 6 ? '' : '(804) 555-01' + String(10 + i) })),
      psych: { choices: ['Testing', 'Pass', 'Fail'], rows: [...names.map((name, i) => ({ row: i + 5, name, med: '', medRe: '', trauma: '', traumaRe: '', notes: '', ...(samplePsych[i + 5] || {}) })),
        { row: 23, name: 'Redden, Scarlet', med: '', medRe: '', trauma: '', traumaRe: '', notes: 'Registered to join testing day', ...(samplePsych[23] || {}) },
        ...Object.entries(samplePsych).filter(([r, o]) => o.name && Number(r) > 23).map(([r, o]) => ({ row: Number(r), med: '', medRe: '', trauma: '', traumaRe: '', notes: '', ...o }))] },
      choices: { [RC.sched]: ['Requested', 'Self Scheduled'], [RC.psych]: ['Pass', 'Fail', 'Retest'], [RC.vaoems]: ['Pending', 'Submitted', 'Complete'], [RC.nremtDispo]: ['Pending', 'Submitted', 'Complete'],
        [RC.n1]: ['Pass', 'Fail', 'Scheduled'], [RC.n2]: ['Pass', 'Fail', 'Scheduled'], [RC.n3]: ['Pass', 'Fail', 'Scheduled'] },
      days: labels.map((label, i) => ({ n: i + 1, label, sub: subs[i] })),
      staff,
    }); },
    async createDrafts(drafts) { console.log('Sample mode: these would be Gmail drafts', drafts); return wait({ count: drafts.length }); },
    async docPdf() { return wait(null); }, // (the packet shows a stand-in page for each Google Doc)
    async listInquiries() { return wait(sampleInquiries); },
    async checkInquiries() { return wait(Object.assign({ drafted: 0, waiting: 0 }, sampleInquiries)); },
    async inquiryMessage(id) { return wait({ item: sampleInquiries.items.find(x => x.id === id) || null }); },
    async studentMatch() { return wait({ who: { emails: {}, phones: {}, names: {} } }); },
    async draftFollowUps(ids) { const d = new Date().toISOString().slice(0, 10), items = sampleInquiries.items.filter(x => ids.includes(x.id)); items.forEach(o => { o.reply = 'Follow-up drafted ' + d; }); return wait({ items, made: items.length, skipped: [] }); },
    async draftInquiryReply(id) { const o = sampleInquiries.items.find(x => x.id === id); if (o) o.reply = 'Drafted ' + new Date().toISOString().slice(0, 10); return wait({ item: o, waiting: '' }); },
    async saveInquirySettings(st) { sampleInquiries.settings = st; return wait(st); },
    async saveInquiry(item) {
      const list = sampleInquiries.items, o = item.id ? list.find(x => x.id === item.id) : null;
      const row = o || { id: 'call-' + Date.now(), received: item.received, source: 'Call', message: '', reply: '', status: 'Needs follow-up' };
      const { contact, ...rest } = item;
      Object.assign(row, rest);
      row.contacts = [...(row.contacts || []), ...(o ? [] : [{ d: row.received, by: 'Bella', note: 'Call' }]), ...(contact ? [{ ...contact, by: 'Bella' }] : [])];
      if (!o) list.unshift(row);
      return wait({ ...row });
    },
    async shirtSheet(key) {
      const r = (printed, size, street, unit, city, state, zip, shipped = false, note = '') =>
        ({ row: 0, full: '', printed, email: slug(printed).replace(/-/g, '.') + '@example.com', size, street, unit, city, state, zip, shipped, note });
      return wait({ name: key + ' Clinical Agreements - Shirt Info', url: 'https://docs.google.com/spreadsheets/', rows: [
        r('Jordan Lee', 'M', '12 oak st', '', 'richmond', 'Virginia', '23220'),
        r('Sam Rivera', 'L', '400 Pine Ave', '110', 'Randolph', 'NJ', '7869', false, '2 shirts'),
        r('Alex Kim', 'S', '9 Elm Ct', '(already have one)', 'Chester', 'VA', '23831', false, 'Doesn’t need'),
        r('Casey Moore', 'XL', '3 Birch Rd', '', 'Midlothian', 'VA', '23112', true),
        r('Taylor Reed', 'L', '50 Old Rd', '', 'Clemson', 'SC', '29631'),
        r('Taylor Reed', 'L', '77 New Rd', '', 'Midlothian', 'VA', '23112'),
        r('Morgan Hale', 'M', '', '', 'Henrico', 'VA', '23228'),
      ] });
    },
    async cohortDates() {
      return wait(cohorts.filter(c => /^(active|upcoming)$/i.test(c.status)).map(c => { const i = infoFor(c.key);
        return { key: c.key, status: c.status, firstDay: i.firstDay, cpr: i.cpr, academyStart: i.academyStart }; }));
    },
    async signLinks(key, roster, names) { return wait(Object.fromEntries(names.map(n => [n, 'sample.' + btoa(JSON.stringify({ c: key, d: roster.date, n }))]))); },
    async saveRosterList(key, date, list) { return wait({ saved: true }); },
    async rosterSigs(key, date) { return wait(Object.entries(sampleSigs).filter(([, v]) => v.date === date).map(([name, v]) => ({ name, signedAt: v.at, late: false, png: v.png }))); },
    async clearRosterSig(key, date, name) { delete sampleSigs[name]; return wait({ cleared: true }); },
    async rosterPdfFile() { throw new Error('Sample mode has no Drive file.'); },
    async confirmRideAlong(key, raKey, row, done) { console.log('Sample mode: Confirmed would be', done, 'for', raKey || 'row ' + row); return wait({ row }); },
    async resetTestCohort() { throw new Error('Sample mode has nothing to reset.'); },
    async evalLinks() { return wait({ peer: 'sample', feedback: 'sample' }); },
    async setPortalStatus(key, student, status) { return wait({ status }); },
    async dropStudent(key, student, drop) { console.log('Sample mode:', student.name, 'would be', drop); return wait({ line: 37, docUrl: 'https://drive.google.com/', warnings: [] }); },
    async reviewSignups() { // sample: a few of the pretend students on the next review dates, two with questions
      const dates = ((S.sheet && S.sheet.info && S.sheet.info.reviews) || []).filter(v => /^\d{4}-\d{2}-\d{2}$/.test(v)).sort();
      const names = ((S.sheet && S.sheet.students) || []).map(x => x.name).slice(0, 9);
      // (the 2027 shape: each question has its session date and its own row; student 1 sent two for the same session)
      const up = dates.filter(d => d >= new Date().toISOString().slice(0, 10)), d0 = up[0] || dates[0] || '', d1 = up[1] || d0;
      const qsFor = i => i === 1 ? [{ date: d0, question: 'Can we go over the difference between the primary and secondary assessment?', shot: '', at: '2026-11-28T09:15', reviewed: false, row: 101 },
          { date: d0, question: 'Also: when do we use a nasal cannula vs. a non-rebreather?', shot: '', at: '2026-11-29T18:40', reviewed: false, row: 102 }]
        : i === 4 ? [{ date: d1, question: 'Pediatric vitals ranges', shot: 'https://drive.google.com/', at: '2026-11-28T09:20', reviewed: false, row: 103 }] : [];
      return wait({ rows: names.map((name, i) => ({ row: i + 2, name, email: 'student' + i + '@example.com', dates: dates.filter((d, j) => (i + j) % 3 !== 0).slice(0, 3),
        questions: qsFor(i), demo: i % 3 === 1 ? (dates.filter((d, j) => (i + j) % 3 !== 0)[0] || '') : '' })) });
    },
    async setReviewReviewed(key, row, email, on) { console.log('Sample mode: Reviewed', on, 'for row', row); return wait({ reviewed: on }); },
    async setReviewDemo(key, email, name, date) { console.log('Sample mode: demonstration date', date || '(cleared)', 'for', email); return wait({ demo: date || '' }); },
    async portalActive(key) { const x = ((S.sheet && S.sheet.students) || [])[0]; return wait({ active: x ? [{ name: x.name, email: (x.email || '').toLowerCase(), since: Date.now() - 18 * 60000 }] : [] }); }, // (sample: one pretend student on)
    async studentLogs(key, q) { // sample: a few uploads and sign-ins for the pretend students (q: just the matching ones)
      const st = ((S.sheet && S.sheet.students) || []).slice(0, 8), now = Date.now(), h = 36e5, what = ['First Class Paperwork', 'CPR Card', 'HIPAA Training', 'Review Session Sign-Up', 'Orientation Roster'];
      const assign = [], logins = [], activity = [];
      st.forEach((x, i) => {
        for (let j = 0; j < 3; j++) assign.push({ at: now - (i * 7 + j * 30) * h, name: x.name, email: x.email || '', what: what[(i + j) % what.length], status: j % 2 ? 'Attested' : 'Submitted', link: j % 2 ? '' : 'https://drive.google.com/', note: '' });
        for (let j = 0; j < 4; j++) { const at = now - (i * 5 + j * 20) * h; logins.push({ at, name: x.name, email: x.email || '', ended: j % 2 ? at + 25 * 6e4 : null, mins: j % 2 ? 25 : null, reopen: j > 1, device: j % 2 ? 'iPhone · Safari (home screen)' : 'Mac · Chrome' }); }
        [['Lecture', 'Ch ' + (i + 1) + ' · Sample chapter'], ['PowerPoint', 'Ch ' + (i + 1) + ' · Sample chapter'], ['Page', 'Course Content'], ['Study guide', 'Ch ' + (i + 2) + ' · Sample chapter'], ['Study Resources', 'Terminology Review (download)']]
          .forEach(([type, detail], j) => activity.push({ at: now - (i * 6 + j * 9) * h, name: x.name, email: x.email || '', device: j % 2 ? 'iPhone · Safari' : 'Mac · Chrome', type, detail }));
      });
      const newest = (a, b) => b.at - a.at;
      const m = x => !q || (x.name + ' ' + x.email).toLowerCase().includes(String(q).toLowerCase());
      return wait({ assign: assign.filter(m).sort(newest), logins: logins.filter(m).sort(newest), activity: activity.filter(m).sort(newest), q: q || '' });
    },
    async submissionFolder(key, student) { console.log('Sample mode: submissions folder for', student.name); return wait({ url: 'https://drive.google.com/drive/folders/sample' }); },
    async changeStudent(key, student, ch) { console.log('Sample mode:', student.name, 'would become', ch); return wait({ name: ch.name, email: ch.email, warnings: [] }); },
    async moveStudent(key, name, to) { console.log('Sample mode:', name, 'would move from', key, 'to', to); return wait({ name, cohort: to, row: 5, warnings: [] }); },
    async financeInfo(date, kind) { return wait(kind === 'Income' ? { tab: '2026 Income', categories: ['Spring', 'Summer', 'Fall', 'Textbook'] } : { tab: '2026 Expenses', categories: ['Advertising', 'Business supplies', 'Subscriptions', 'Textbooks'] }); },
    async logExpense(item) { console.log('Sample mode: expense', item); return wait({ tab: '2026 Expenses', row: 40, receipt: '' }); },
    async moduleReviews() { return wait({ url: 'https://docs.google.com/', rows: [
      { at: '2026-06-04T13:22:55', cohort: 'Summer 2026', module: 'Module 1', weakest: 'Chapter 8: hard to show lifting on slides. More pictures.', strongest: 'Chapter 7, the tips and tricks', comments: 'Maybe add a study guide for the exam.' },
      { at: '2026-06-16T16:21:58', cohort: 'Summer 2026', module: 'Module 2', weakest: 'Pharmacology', strongest: 'BLS', comments: 'n/a' }] }); },
    async saveFeedbackPdfs(key) { console.log('Sample mode: the feedback PDFs would be saved for', key); return wait({ at: new Date().toISOString(), peer: { url: 'https://drive.google.com/', n: 1 }, feedback: { url: 'https://drive.google.com/', n: 1 } }); },
    async saveRosterPdf(key, name) { console.log('Sample mode: the roster PDF would be saved as', name); return wait({ url: 'https://drive.google.com/', name, replaced: false }); },
    async savePartner(item) { const p = { id: item.id || 'p-' + Date.now(), added: todayIso(), status: 'New', contacts: [], followUp: '', ...item }; delete p.contact; return wait(p); },
    async deletePartner(id) { sampleShares = sampleShares.filter(x => x.partnerId !== id); return wait({ deleted: true }); },
    async listShares() { return wait(sampleShares.map(x => ({ ...x }))); },
    async saveShare(sh) {
      if (!['Grade only', 'Grade + activity', 'Full progress'].includes(sh.level)) throw new Error('Pick how much they see.');
      let o = sh.id ? sampleShares.find(x => x.id === sh.id) : sampleShares.find(x => x.partnerId === sh.partnerId && x.cohort === sh.cohort && x.student === (sh.student || ''));
      if (!o) { const p = (sampleInquiries.partners || []).find(x => x.id === sh.partnerId) || {}; o = { id: 's-' + Date.now(), partnerId: sh.partnerId, partner: p.org || p.contact || '', cohort: sh.cohort, student: sh.student || '', email: sh.email || '' }; sampleShares.push(o); }
      Object.assign(o, { level: sh.level, added: todayIso(), by: 'Bella' });
      return this.listShares();
    },
    async stopShare(id) { sampleShares = sampleShares.filter(x => x.id !== id); return this.listShares(); },
    async deleteInquiry(id) { sampleInquiries.items = sampleInquiries.items.filter(x => x.id !== id); return wait({ deleted: true }); },
    async makeCohortDocs(key, fills) { console.log('Sample mode: syllabus fill-ins', fills); const u = 'https://drive.google.com/'; return wait({ made: [key + ' Hybrid EMT Syllabus', key + ' Suggested Schedule', key + ' Dropped Students Record'], found: [], docs: { syllabus: u, schedule: u, adminFolder: u, dropped: u } }); },
    listScenarios: () => wait(SCEN.SEED.map(x => ({ id: x.id, title: x.title, cat: x.cat, url: 'https://docs.google.com/document/d/' + x.id + '/edit' }))),
    async setPsych(key, row, name, cells) { samplePsych[row] = { ...(samplePsych[row] || {}), ...cells }; try { localStorage.setItem(KEY + '-psych', JSON.stringify(samplePsych)); } catch {} return wait({ row }); },
    async setPhone(key, student, phone) { console.log('Sample mode: phone for', student.name, 'would be', phone); return wait({ phone }); },
    async psychFile(key, person, kind, f) { return wait({ file: { id: 'sample-' + Date.now(), url: 'https://drive.google.com/', name: (kind === 'letter' ? 'Eligibility letter - ' : 'Scenario - ') + f.name }, folderUrl: 'https://drive.google.com/' }); },
    async psychMove(from, to, person) { const r = to ? await this.addPsychTester(to, person) : { row: 0 }; return wait({ folderUrl: 'https://drive.google.com/', row: r.row }); },
    async removeCohortData() { throw new Error('Sample mode has nothing to remove.'); },
    async saveStudentRecord(key, name, html) { console.log('Sample mode: the record PDF would be made for', name); window.__lastRecord = html; return wait({ name: name + ' - Student Record (sample).pdf', url: 'https://drive.google.com/' }); },
    async exportCohort(key, tabs) { console.log('Sample mode: the export would have these tabs', tabs); window.__lastExport = tabs; return wait({ name: key + ' Cohort Files (sample).zip', url: 'https://drive.google.com/', sheets: 0, skipped: [], zip: '' }); },
    async adminFile(key, kind, f) { return wait({ file: { id: 'sample-' + Date.now(), url: 'https://drive.google.com/', name: key + ' MCI rosters - ' + f.name } }); },
    async psychDraft(key, person, draft) { console.log('Sample mode: a Gmail draft would be made', draft); return wait({ url: 'https://mail.google.com/', attached: (draft.fileIds || []).length }); },
    async psychExport(key, person, info) { console.log('Sample mode: the results PDF would be made with', info); return wait({ pdfUrl: 'https://drive.google.com/', folderUrl: 'https://drive.google.com/' }); },
    async addPsychTester(key, name) { const row = 24 + Object.keys(samplePsych).filter(r => Number(r) > 23).length; samplePsych[row] = { name }; try { localStorage.setItem(KEY + '-psych', JSON.stringify(samplePsych)); } catch {} return wait({ row, name }); },
    async setCells(key, student, cells) { const c = sampleCellStore[student.name] = { ...(sampleCellStore[student.name] || {}), ...cells };
      try { localStorage.setItem(KEY + '-cells', JSON.stringify(sampleCellStore)); } catch {} return wait({ cells: c }); },
    async changeContacts(key, student, by) {
      const now = Math.max(0, (counts[student.name] ?? student.contacts ?? 0) + by);
      counts[student.name] = now;
      try { localStorage.setItem(KEY, JSON.stringify(counts)); } catch {}
      return wait(now);
    },
  };
}

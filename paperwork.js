/* Class paperwork (Academy Week → Prep → "Print class paperwork", printer icon): one PDF of everything to print for a
   class, set up for double-sided printing (every copy starts on its own sheet: a 1-page form gets a blank back), or
   single-sided with no blank backs when every copy is one page.
   Counts start from who's attending when the pop-up opens; − / + changes them for this print only (0 = left out).
   - Academy Week rosters (aw-roster.pdf, your EMS Course Roster, 4 pages): one per day, filled in with that day's date,
     the VAOEMS course # and the attending students (legal "First Last", alphabetical by last name). Times stay blank.
   - MCI roster (mcim-roster.pdf, the state's fillable form): Last / First name in each row (10 on page 1, 13 on each
     page after), Page _ of _, Total Number of Students. The filled boxes are taken off the form and written as text.
   - CPR skills check-off sheets (cpr-infant/adult/bls.pdf): a set per student checking off at Academy Week.
   - The rest print blank: MCI student forms, Pharmacology answer key, peer evaluations, student feedback, the last class
     signature page, and the extras (all 0 to start): W-9 (page 1 only), skills sheets, Clinical Training Record,
     Patient Contact Form, academic counseling.
   "Print daily schedules" (also Prep) prints every day's schedule at once, the same as Print all on the Day pages.
   Made in the browser with pdf-lib (packet.js loads it). */

const PAPER_ITEM = 'Print class paperwork', SCHED_PRINT_ITEM = 'Print daily schedules';
const isPaperItem = text => /^print class paperwork$/i.test(String(text).trim());
const isSchedPrintItem = text => /^print daily schedules?$/i.test(String(text).trim());

// def(n) = how many to start with when n students are attending.
const PAPER_LIST = [
  { pdf: 'aw-roster.pdf', name: 'Academy Week rosters', note: '1 per day · names filled in', def: () => weekDays().length, fill: 'aw' },
  { pdf: 'mcim-roster.pdf', name: 'MCI roster', note: 'names filled in', def: () => 1, fill: 'mcim' },
  { pdf: 'mcim-student.pdf', name: 'MCI student forms', note: '1 per student', def: n => n },
  // CPR skills check-off: each form its own sheet (Infant front/back; Adult and BLS each with a blank back). Starts at
  // the attending students whose CPR Sign-Up (roster J, from the Student Hub) is "Academy".
  { pdf: 'cpr-infant.pdf', files: ['cpr-infant.pdf', 'cpr-adult.pdf', 'cpr-bls.pdf'], name: 'CPR skills check-off sheets', note: '1 set per student checking off at Academy Week · Infant, Adult/AED, BLS',
    def: () => attending().filter(s => /^academy/i.test(String(cellsOf(s).J || '').trim())).length },
  { pdf: 'pharm-key.pdf', name: 'Pharmacology answer key', note: '1 per student + 1', def: n => n + 1 },
  { pdf: 'peer-eval.pdf', name: 'Peer evaluations', note: '1 per student', def: n => n },
  { pdf: 'student-feedback.pdf', name: 'Student feedback (instructor reviews)', note: '1 per student', def: n => n },
  { pdf: 'last-class-signatures.pdf', name: 'Last class signature page', note: '1 per student', def: n => n },
];
const PAPER_EXTRAS = [
  { pdf: 'w9.pdf', name: 'W-9 for new staff', note: 'page 1', pages: [0] },
  { pdf: 'skills-scenario-eval.pdf', name: 'Scenario Evaluation' },
  { pdf: 'skills-assessment.pdf', name: 'Assessment skill sheet' },
  { pdf: 'skills-airway.pdf', name: 'Airway' },
  { pdf: 'skills-bleeding.pdf', name: 'Bleeding' },
  { pdf: 'skills-splinting.pdf', name: 'Splinting (Long Bone / Joint)' },
  { pdf: 'skills-traction.pdf', name: 'Traction Splint' },
  { pdf: 'skills-spinal.pdf', name: 'Spinal Immobilization' },
  { pdf: 'clinical-training-record.pdf', name: 'Clinical Training Record' },
  { pdf: 'patient-contact-form.pdf', name: 'Patient Contact Form' },
  { pdf: 'academic-counseling.pdf', name: 'Academic counseling' },
].map(x => ({ ...x, def: () => 0 }));

// Where things go on aw-roster.pdf (points from the top of the page): the row centers on pages 1 and 2 (15 each).
const AW_FORM = { date: [68, 63.5], courseNo: [[233, 374], 145], name: [74, 210],
  rows: [[0, 285.3], [1, 127.9]], step: 27.17, perPage: 15 };

const paperPeople = () => attending().slice().sort((a, b) => lastFirst(a).localeCompare(lastFirst(b)));
const legalName = name => { const c = String(name).replace(/\s*\([^)]*\)/g, '').trim(); if (!c.includes(',')) { const w = c.split(/\s+/); return { last: w.pop() || '', first: w.join(' ') }; } const [last, ...first] = c.split(','); return { last: last.trim(), first: first.join(',').trim() }; };
const paperCount = (x, n) => (S.paper.counts[x.pdf] ?? x.def(n));

function paperRows(list, n, dis) {
  return `<div class="pk-rows">${list.map(x => { const c = paperCount(x, n);
    return `<div class="pk-row ${c ? '' : 'off'}"><span class="pk-name">${esc(x.name)}${x.note ? ` <span class="muted small">${esc(x.note)}</span>` : ''}</span>
      <span class="pk-ctl"><button type="button" class="btn tiny" data-act="paperCount" data-k="${esc(x.pdf)}" data-by="-1" ${c <= 0 || dis ? 'disabled' : ''} aria-label="One fewer ${esc(x.name)}">−</button>
        ${pkNum(c, 'paperCount', x.pdf, x.name, dis, true)}<button type="button" class="btn tiny" data-act="paperCount" data-k="${esc(x.pdf)}" data-by="1" ${c >= 99 || dis ? 'disabled' : ''} aria-label="One more ${esc(x.name)}">+</button></span></div>`; }).join('')}</div>`;
}

function paperModal() {
  const p = S.paper;
  if (p.url) {
    return `<div class="overlay" data-act="paperClose"><div class="modal pdf packet-view" data-stop>
      <div class="modal-head"><h2>Class Paperwork <span class="muted small">${p.sheets} sheet${p.sheets === 1 ? '' : 's'} of paper</span></h2>
        <span class="panel-actions"><a class="btn small" href="${p.url}" target="_blank" rel="noopener" data-chrome>Open in new tab ↗</a>
        <button class="btn small primary" data-act="paperPrint">${PRINTER_SMALL} Print</button>
        <button class="x big" data-act="paperClose" aria-label="Close">×</button></span></div>
      <p class="bp-note">${p.single ? 'Print <b>single-sided</b>. Everything here is one page.' : 'Print <b>double-sided</b> (flip on long edge). Every copy starts on its own sheet.'}</p>
      <iframe id="paperFrame" src="${p.url}" title="Class paperwork"></iframe>
    </div></div>`;
  }
  const n = paperPeople().length, dis = p.busy ? 'disabled' : '';
  const total = [...PAPER_LIST, ...PAPER_EXTRAS].reduce((t, x) => t + paperCount(x, n), 0);
  return `<div class="overlay" data-act="paperClose"><div class="modal binder bp-modal paper-modal" data-stop>
    <div class="modal-head"><h2>Print class paperwork</h2>${p.busy ? '' : '<button class="x big" data-act="paperClose" aria-label="Close">×</button>'}</div>
    <div class="modal-body">
      <div class="pk-bar"><span class="muted small">Counts are for the ${n} student${n === 1 ? '' : 's'} attending Academy Week</span>
        <span class="pk-all"><button class="link" data-act="paperAll" data-to="0" ${dis}>Clear all</button> · <button class="link" data-act="paperAll" ${dis}>Reset</button></span></div>
      ${paperRows(PAPER_LIST, n, dis)}
      <p class="mini-head">Extras <span class="count">backup copies</span></p>
      ${paperRows(PAPER_EXTRAS, n, dis)}
      <p class="paper-remind">Print yourself: <b>final exam answer keys</b> and <b>scratch paper</b>.</p>
      ${p.err ? `<div class="alert">${esc(p.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${p.busy ? '<span class="muted small">Putting it together…</span>' : ''}
      <button class="btn primary" data-act="paperMake" ${p.busy || !total ? 'disabled' : ''}>${p.busy ? 'Working…' : 'Make the PDF'}</button></div>
  </div></div>`;
}
function paperClose() {
  if (S.paper && S.paper.url) URL.revokeObjectURL(S.paper.url);
  S.paper = null; render();
}

async function paperBytes(file, name) {
  const res = await fetch(file);
  if (!res.ok) throw new Error(`Couldn’t open ${name} (${file}).`);
  return res.arrayBuffer();
}

// One day's Academy Week roster (4 pages), filled in.
async function awRosterPages(PDFLib, bytes, iso, people) {
  const doc = await PDFLib.PDFDocument.load(bytes), pages = doc.getPages();
  const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica), ink = PDFLib.rgb(0.05, 0.12, 0.23);
  const H = pages[0].getHeight();
  const fit = (s, w, size) => { while (size > 6 && font.widthOfTextAtSize(s, size) > w) size -= 0.5; return size; };
  const text = (pg, s, x, top, size) => pg.drawText(s, { x, y: H - top, size, font, color: ink });
  if (iso) [0, 2].forEach(i => pages[i] && text(pages[i], mdy(iso), AW_FORM.date[0], AW_FORM.date[1], 10));
  const no = plainCourseNos(cohortInfo().courseNos || cohortInfo().courseNo || '').split(' / ')[0] || '';
  if (no) { const [[x0, x1], top] = AW_FORM.courseNo, z = fit(no, x1 - x0 - 6, 10); text(pages[0], no, (x0 + x1) / 2 - font.widthOfTextAtSize(no, z) / 2, top, z); }
  people.slice(0, AW_FORM.perPage * AW_FORM.rows.length).forEach((s, i) => {
    const [page, first] = AW_FORM.rows[Math.floor(i / AW_FORM.perPage)], mid = first + AW_FORM.step * (i % AW_FORM.perPage);
    const n = legalName(s.name), name = (n.first + ' ' + n.last).trim(), [x0, x1] = AW_FORM.name;
    text(pages[page], name, x0 + 5, mid + 3.5, fit(name, x1 - x0 - 8, 10));
  });
  return doc;
}

// The MCI roster: page 1 holds 10 names, each page after it 13 (a fresh copy of page 2 each time).
async function mcimPages(PDFLib, bytes, people) {
  const chunks = [people.slice(0, 10)];
  for (let i = 10; i < people.length; i += 13) chunks.push(people.slice(i, i + 13));
  const docs = [];
  for (const [pi, chunk] of chunks.entries()) {
    const doc = await PDFLib.PDFDocument.load(bytes), form = doc.getForm();
    const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica), ink = PDFLib.rgb(0.05, 0.12, 0.23);
    const page = doc.getPage(pi === 0 ? 0 : 1);
    // Write in the box where field `name` is, and take that field off (so its empty box can't cover the words).
    const put = (field, s, center = false) => {
      let f; try { f = form.getTextField(field); } catch { return; }
      const r = f.acroField.getWidgets()[0].getRectangle();
      try { form.removeField(f); } catch { /* the words still go on the page */ }
      s = String(s || ''); if (!s) return;
      let size = Math.min(11, r.height - 2); while (size > 6 && font.widthOfTextAtSize(s, size) > r.width - 8) size -= 0.5;
      const x = center ? r.x + (r.width - font.widthOfTextAtSize(s, size)) / 2 : r.x + 4;
      page.drawText(s, { x, y: r.y + r.height / 2 - size * 0.35, size, font, color: ink });
    };
    const rowName = i => pi === 0 ? ['Last NameRow' + (i + 1), 'First NameRow' + (i + 1)]
      : i < 10 ? ['Last NameRow' + (i + 1) + '_2', 'First NameRow' + (i + 1) + '_2'] : ['Last NameRow' + (i + 1), 'First NameRow' + (i + 1)];
    chunk.forEach((s, i) => { const n = legalName(s.name), [l, f] = rowName(i); put(l, n.last); put(f, n.first); });
    put(pi === 0 ? 'Page' : 'Page_2', String(pi + 1), true);
    put(pi === 0 ? 'of' : 'of_2', String(chunks.length), true);
    if (pi === 0) put('Total Number of Students', String(people.length), true);
    docs.push({ doc, index: pi === 0 ? 0 : 1 });
  }
  return docs;
}

async function paperMake() {
  const p = S.paper; p.busy = true; p.err = ''; render();
  try {
    const PDFLib = await loadPdfLib(), people = paperPeople(), n = people.length;
    const list = [...PAPER_LIST, ...PAPER_EXTRAS].map(x => ({ ...x, copies: paperCount(x, n) })).filter(x => x.copies > 0);
    const bytes = await Promise.all(list.map(x => x.files ? Promise.all(x.files.map(f => paperBytes(f, x.name))) : paperBytes(x.pdf, x.name)));
    const out = await PDFLib.PDFDocument.create();
    // Every copy's pages are gathered first: all 1-page copies = single-sided (no blank backs); otherwise an odd count
    // gets a blank back (same size as its last page) so the next copy starts a fresh sheet when printed double-sided.
    const sets = [], addSet = pages => sets.push(pages);
    for (const [i, x] of list.entries()) {
      if (x.fill === 'aw') {
        const days = weekDays();
        for (let c = 0; c < x.copies; c++) {
          const d = days[c], doc = await awRosterPages(PDFLib, bytes[i], d ? dayDate(d.n) : null, people);
          addSet(await out.copyPages(doc, doc.getPageIndices()));
        }
        continue;
      }
      if (x.fill === 'mcim') {
        const docs = await mcimPages(PDFLib, bytes[i], people);
        for (let c = 0; c < x.copies; c++) {
          const pages = [];
          for (const d of docs) pages.push(...await out.copyPages(d.doc, [d.index]));
          addSet(pages);
        }
        continue;
      }
      if (x.files) { // (a set of separate forms: each its own copy, so each starts on its own sheet)
        const srcs = await Promise.all(bytes[i].map(b => PDFLib.PDFDocument.load(b)));
        for (let c = 0; c < x.copies; c++) for (const src of srcs) addSet(await out.copyPages(src, src.getPageIndices()));
        continue;
      }
      const src = await PDFLib.PDFDocument.load(bytes[i]), idx = x.pages || src.getPageIndices();
      for (let c = 0; c < x.copies; c++) addSet(await out.copyPages(src, idx));
    }
    p.single = sets.every(pg => pg.length === 1);
    sets.forEach(pages => { pages.forEach(pg => out.addPage(pg)); if (!p.single && pages.length % 2) { const { width, height } = pages[pages.length - 1].getSize(); out.addPage([width, height]); } });
    out.setTitle(S.cohortKey + ' Class Paperwork');
    const pdf = await out.save();
    p.url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    p.sheets = p.single ? out.getPageCount() : out.getPageCount() / 2;
  } catch (e) { p.err = e.message; }
  p.busy = false; render();
}

// A typed count (the box between − and +): saved when you press Enter or click away. 0–99, this print only.
function pkNumSet(t) {
  const v = Math.max(0, Math.min(99, parseInt(String(t.value).replace(/\D/g, ''), 10) || 0)), k = t.dataset.k;
  if (t.dataset.pkset === 'paperCount' && S.paper && !S.paper.busy) S.paper.counts[k] = v;
  else if (t.dataset.pkset === 'bpCount' && S.bp && !S.bp.busy) S.bp.counts[k] = v;
  else return;
  render();
}
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('.pk-num')) pkNumSet(e.target); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('.pk-num')) e.target.blur(); });
document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('.pk-num')) e.target.select(); });

async function paperAct(a, el = {}) {
  const d = el.dataset || {};
  switch (a) {
    case 'paperOpen': S.paper = { counts: {}, busy: false, err: '' }; render(); return true;
    case 'paperClose': if (S.paper && S.paper.busy) return true; paperClose(); return true;
    case 'paperCount': {
      const x = [...PAPER_LIST, ...PAPER_EXTRAS].find(y => y.pdf === d.k); if (!x || S.paper.busy) return true;
      S.paper.counts[d.k] = Math.max(0, Math.min(99, paperCount(x, paperPeople().length) + Number(d.by))); render(); return true;
    }
    case 'paperAll': if (!S.paper || S.paper.busy) return true; // Clear all (every count 0) or Reset (the usual counts)
      S.paper.counts = d.to === '0' ? Object.fromEntries([...PAPER_LIST, ...PAPER_EXTRAS].map(x => [x.pdf, 0])) : {}; render(); return true;
    case 'paperMake': await paperMake(); return true;
    case 'paperPrint': {
      const f = document.getElementById('paperFrame');
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(S.paper.url, '_blank'); }
      return true;
    }
    case 'schedPrintAll': await printDays(weekDays().map(x => x.n)); return true;
  }
  return false;
}

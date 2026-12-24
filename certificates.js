/* Certificates of completion (Academy Week → Prep → "Print certificates" to-do, printer icon): one PDF, a page of
   certificate-blank.pdf (the Canva design, Letter landscape, no name) for each student attending Academy Week, with
   their preferred name in a script font in the blank space under "Proudly presented to". The bottom middle stays empty
   for the seal (1.75 in). Made in the browser with pdf-lib (packet.js loads it) + fontkit for the script font. */

const CERT_PDF = 'certificate-blank.pdf';
const FONTKIT_URL = 'https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js', FONTKIT_SRI = 'sha256-2N9WG5+6mOJPLlEw5AlIgJKBu7xVogxBI1nxoKXrNaY=';
const CERT_FONT_URL = 'PinyonScript-Regular.ttf'; // (kept with the app, Dec 23 2026: the same font every time, not Google's always-latest copy)
// Where the name goes on the 792 × 612 pt page: centered, its baseline this far up from the bottom, at most this wide.
const CERT_NAME = { baseline: 296, size: 62, maxWidth: 500, color: [0.1, 0.1, 0.1] };
const isCertItem = text => /certificate/i.test(text);

// "Evans, Isabel (Milo)" → "Milo Evans"; "Caldwell, Dalantae" → "Dalantae Caldwell".
const certName = (name, legal = false) => { const last = String(name).includes(',') ? String(name).split(',')[0].trim() : ''; return ((legal ? legalFirst(name) : firstName(name)) + (last ? ' ' + last : '')).trim(); };
// Someone with a preferred name ("Smith, Christopher (Chris)") can get their legal first name instead: the switch in the
// pop-up, remembered on them (students/{sid}.certLegal).
const legalFirst = name => (String(name).split(',')[1] || '').replace(/\([^)]*\)/g, '').trim();
const certHasPref = name => /\(([^)]+)\)/.test(name) && !!legalFirst(name) && legalFirst(name).toLowerCase() !== firstName(name).toLowerCase();
const certLegal = s => certHasPref(s.name) && !!((S.studentsDoc || {})[s.sid] || {}).certLegal;
const certNameFor = s => certName(s.name, certLegal(s));

let fontkitLoading = null;
function loadFontkit() {
  if (window.fontkit) return Promise.resolve(window.fontkit);
  if (!fontkitLoading) fontkitLoading = new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = FONTKIT_URL; s.integrity = FONTKIT_SRI; s.crossOrigin = 'anonymous'; s.onload = () => ok(window.fontkit);
    s.onerror = () => { fontkitLoading = null; fail(new Error('Couldn’t load the certificate font tools. Check the internet and try again.')); };
    document.head.appendChild(s);
  });
  return fontkitLoading;
}

function certModal() {
  const c = S.cert;
  if (c.url) {
    return `<div class="overlay" data-act="certClose"><div class="modal pdf packet-view" data-stop>
      <div class="modal-head"><h2>Certificates <span class="muted small">${c.pages} page${c.pages === 1 ? '' : 's'}</span></h2>
        <span class="panel-actions"><a class="btn small" href="${c.url}" target="_blank" rel="noopener" data-chrome>Open in new tab ↗</a>
        <button class="btn small primary" data-act="certPrint">${PRINTER_SMALL} Print</button>
        <button class="x big" data-act="certClose" aria-label="Close">×</button></span></div>
      <iframe id="certFrame" src="${c.url}" title="Certificates"></iframe>
    </div></div>`;
  }
  const list = attending(), on = list.filter(s => !c.skip[s.sid]);
  return `<div class="overlay" data-act="certClose"><div class="modal small-modal cert-modal" data-stop>
    <div class="modal-head"><h2>Print certificates</h2>${c.busy ? '' : '<button class="x big" data-act="certClose" aria-label="Close">×</button>'}</div>
    <div class="modal-body pad-top">
      <p class="muted small">Everyone attending Academy Week, with the name as it will print. Uncheck anyone who shouldn’t get one.
        Print on Letter paper, landscape, at 100% (Actual size).</p>
      <div class="pk-bar"><span class="muted small">${on.length} of ${list.length} checked</span>
        <span class="pk-all"><button class="link" data-act="certAll" data-on="0" ${c.busy ? 'disabled' : ''}>Uncheck all</button> · <button class="link" data-act="certAll" data-on="1" ${c.busy ? 'disabled' : ''}>Check all</button></span></div>
      <ul class="cert-list">${list.map(s => `<li><label>${circle(!c.skip[s.sid], `data-act="certToggle" data-sid="${s.sid}"`)}<span class="cert-name">${esc(certNameFor(s))}</span>
        <span class="muted small">${esc(s.name)}</span></label>${certHasPref(s.name) ? `<span class="cert-pick" role="group" aria-label="First name on the certificate">${[[false, firstName(s.name)], [true, legalFirst(s.name)]].map(([lg, label]) =>
          `<button class="${certLegal(s) === lg ? 'on' : ''}" data-act="certFirst" data-sid="${s.sid}" data-legal="${lg ? 1 : 0}" aria-pressed="${certLegal(s) === lg}">${esc(label)}</button>`).join('')}</span>` : ''}</li>`).join('') || '<li class="muted">No one is attending yet.</li>'}</ul>
      ${c.err ? `<div class="alert">${esc(c.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${c.busy ? '<span class="muted small">Putting them together…</span>' : `<span class="muted small">${on.length} certificate${on.length === 1 ? '' : 's'}</span>`}
      <button class="btn primary" data-act="certMake" ${c.busy || !on.length ? 'disabled' : ''}>${c.busy ? 'Working…' : 'Make the PDF'}</button></div>
  </div></div>`;
}
function certClose() {
  if (S.cert && S.cert.url) URL.revokeObjectURL(S.cert.url);
  S.cert = null; render();
}
async function certMake() {
  const c = S.cert; c.busy = true; c.err = ''; render();
  try {
    const [PDFLib, fontkit] = await Promise.all([loadPdfLib(), loadFontkit()]);
    const [blankRes, fontRes] = await Promise.all([fetch(CERT_PDF), fetch(CERT_FONT_URL)]);
    if (!blankRes.ok) throw new Error('Couldn’t open the blank certificate (' + CERT_PDF + ').');
    if (!fontRes.ok) throw new Error('Couldn’t load the script font. Check the internet and try again.');
    const blank = await PDFLib.PDFDocument.load(await blankRes.arrayBuffer());
    const out = await PDFLib.PDFDocument.create();
    out.registerFontkit(fontkit);
    const font = await out.embedFont(await fontRes.arrayBuffer());
    const who = attending().filter(s => !c.skip[s.sid]);
    for (const s of who) {
      const [page] = await out.copyPages(blank, [0]);
      out.addPage(page);
      const name = certNameFor(s), { width } = page.getSize();
      let size = CERT_NAME.size;
      while (size > 28 && font.widthOfTextAtSize(name, size) > CERT_NAME.maxWidth) size -= 2; // (a long name shrinks to fit)
      const w = font.widthOfTextAtSize(name, size);
      page.drawText(name, { x: (width - w) / 2, y: CERT_NAME.baseline, size, font, color: PDFLib.rgb(...CERT_NAME.color) });
    }
    out.setTitle(S.cohortKey + ' Certificates of Completion');
    const bytes = await out.save();
    c.url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    c.pages = out.getPageCount();
  } catch (e) { c.err = e.message; }
  c.busy = false; render();
}
async function certAct(a, el = {}) {
  const d = el.dataset || {};
  switch (a) {
    case 'certOpen': S.cert = { skip: {}, busy: false, err: '' }; render(); return true;
    case 'certClose': if (S.cert && S.cert.busy) return true; certClose(); return true;
    case 'certToggle': S.cert.skip[d.sid] = !S.cert.skip[d.sid]; render(); return true;
    case 'certAll': if (S.cert.busy) return true; S.cert.skip = d.on === '1' ? {} : Object.fromEntries(attending().map(s => [s.sid, true])); render(); return true;
    case 'certFirst': { // preferred or legal first name on their certificate (remembered on them)
      const legal = d.legal === '1'; S.studentsDoc = S.studentsDoc || {};
      S.studentsDoc[d.sid] = { ...(S.studentsDoc[d.sid] || {}), certLegal: legal }; render();
      await Store.set(P('students/' + d.sid), { certLegal: legal }); return true;
    }
    case 'certMake': await certMake(); return true;
    case 'certPrint': {
      const f = document.getElementById('certFrame');
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(S.cert.url, '_blank'); }
      return true;
    }
  }
  return false;
}

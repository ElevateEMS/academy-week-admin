/* PDF pages as pictures, for Safari on an iPad (Dahlia's Forms, scenarios and Binders: helper.js; she's on an iPhone).
   Safari only shows and prints the FIRST page of a PDF inside a pop-up. So each page is drawn as a picture with pdf.js
   (loaded the first time it's needed): the pop-up shows them stacked, and Print puts every page in #print-root (one per
   sheet of paper, styles.css) and prints the page itself. Drawn once per file and kept until the pop-up closes. */
const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
let pdfjsLoading = null;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!pdfjsLoading) pdfjsLoading = new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = PDFJS_URL; s.integrity = 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ=='; s.crossOrigin = 'anonymous'; // (tamper check)
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; ok(window.pdfjsLib); };
    s.onerror = () => { pdfjsLoading = null; fail(new Error('Couldn’t load the PDF viewer. Check the internet connection and try again.')); };
    document.head.appendChild(s);
  });
  return pdfjsLoading;
}
// url → { pages: [{ src, w, h }] (w/h in points), busy, err, done (a promise) }
const pdfPics = {};
function pdfRender(url) {
  if (pdfPics[url]) return pdfPics[url].done;
  const e = pdfPics[url] = { pages: [], busy: true, err: '' };
  e.done = (async () => {
    try {
      const lib = await loadPdfJs(), doc = await lib.getDocument({ url, isEvalSupported: false }).promise; // (isEvalSupported off: pdf.js's known font bug, CVE-2024-4367)
      for (let i = 1; i <= doc.numPages; i++) {
        if (pdfPics[url] !== e) return e; // (closed meanwhile)
        const pg = await doc.getPage(i), one = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 2.5 }); // (180 dpi: sharp on paper)
        const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
        e.pages.push({ src: URL.createObjectURL(blob), w: one.width, h: one.height });
        c.width = c.height = 0; render();
      }
    } catch (err) { e.err = err.message; }
    e.busy = false; render();
    return e;
  })();
  return e.done;
}
// The pages, stacked (call it from a pop-up's markup; it starts drawing them the first time). Once they're all drawn
// they also go into #print-root, so Print has nothing left to wait for.
function pdfPagesHtml(url) {
  if (!pdfPics[url]) setTimeout(() => pdfRender(url), 0);
  const e = pdfPics[url] || { pages: [], busy: true, err: '' };
  if (pdfReady(url)) pdfStage(url, e.pages);
  return `<div class="pdf-pages" data-keep-scroll="pdfpages">${e.pages.map((p, i) => `<img src="${p.src}" style="aspect-ratio: ${p.w} / ${p.h}" alt="Page ${i + 1}">`).join('')}
    ${e.err ? `<div class="alert">Couldn’t show it: ${esc(e.err)}</div>` : e.busy ? `<p class="loading">${e.pages.length ? 'Loading the rest…' : 'Loading the pages…'}</p>` : ''}</div>`;
}
const pdfReady = url => { const e = pdfPics[url]; return !!(e && !e.busy && !e.err && e.pages.length); };

/* ---------- Print ----------
   An iPhone/iPad quietly ignores a print window that opens after any wait, even a split second. So the pages are put in
   #print-root ahead of time (pdfStage), the Print button stays off until they're ready, and the tap itself prints (the
   click listener at the bottom, ahead of the app's own clicks). If the phone still doesn't open the print window, the
   pop-up offers Share instead (Share → Print always works): pdfBlockedHtml. */
const pdfStaged = {}; // key (a url, or a binder's seq.key) → the pictures, one per sheet (null = blank)
function pdfStage(key, pics) {
  pdfStaged[key] = pics;
  const root = document.getElementById('print-root');
  if (root.dataset.pdf === key && root.querySelector('.pdf-print-page')) return;
  // A sideways (landscape) page is turned to fill the upright sheet, the way a Mac prints it (the pharm answer key).
  root.innerHTML = pics.map(p => `<div class="pdf-print-page${p && p.w > p.h ? ' land' : ''}">${p ? `<img src="${p.src}" alt="">` : ''}</div>`).join('');
  root.dataset.pdf = key;
}
// The Print button (data-pdfprint = the key, data-name = the file name for Share).
const pdfPrintBtn = (key, name, ready) => `<button class="btn small primary" data-pdfprint="${esc(key)}" data-name="${esc(name)}" ${ready ? '' : 'disabled'}>${PRINTER_SMALL} ${ready ? 'Print' : 'Loading…'}</button>`;
let pdfPrinted = false;
addEventListener('beforeprint', () => { pdfPrinted = true; });
addEventListener('afterprint', () => { pdfPrinted = true; });
function pdfPrintNow(key, name) {
  if (pdfStaged[key]) pdfStage(key, pdfStaged[key]); // (something else printed since: put these back)
  pdfPrinted = false; S.pdfBlocked = '';
  window.print();
  setTimeout(() => { // (no print window: offer Share)
    if (pdfPrinted || !pdfStaged[key]) return;
    S.pdfBlocked = key; render(); pdfFileFor(key, name);
  }, 2000);
}
// The "didn't open" note under the pop-up's title.
function pdfBlockedHtml(key) {
  if (S.pdfBlocked !== key) return '';
  const f = pdfFiles[key] || {};
  return `<p class="bp-note">${f.err ? 'Couldn’t get it ready to share: ' + esc(f.err)
    : `Your phone didn’t open the print window. Tap <b>Share</b>, then <b>Print</b>. <button class="btn small" data-pdfshare="${esc(key)}" ${f.file ? '' : 'disabled'}>${f.file ? 'Share' : 'Getting it ready…'}</button>`}</p>`;
}
// One PDF of exactly what Print would print (a binder: its sheets put together, with the blank backs).
const pdfFiles = {}, pdfSeqs = {};
async function pdfFileFor(key, name) {
  if (pdfFiles[key]) return;
  const f = pdfFiles[key] = {};
  try {
    let blob;
    const seq = pdfSeqs[key];
    if (!seq) blob = await (await fetch(key)).blob();
    else {
      const PDFLib = await loadPdfLib(), out = await PDFLib.PDFDocument.create(), src = {};
      for (const x of seq) {
        if (x.blank) { out.addPage([612, 792]); continue; }
        const d = src[x.url] || (src[x.url] = await PDFLib.PDFDocument.load(await (await fetch(x.url)).arrayBuffer()));
        const [pg] = await out.copyPages(d, [x.i]); out.addPage(pg);
      }
      blob = new Blob([await out.save()], { type: 'application/pdf' });
    }
    if (pdfFiles[key] !== f) return; // (closed meanwhile)
    f.url = URL.createObjectURL(blob);
    f.file = new File([blob], (String(name || '').replace(/[\\/:*?"<>|]/g, '').trim() || 'Print') + '.pdf', { type: 'application/pdf' });
  } catch (err) { f.err = err.message; }
  render();
}
function pdfShareNow(key) {
  const f = pdfFiles[key]; if (!f || !f.file) return;
  if (navigator.canShare && navigator.canShare({ files: [f.file] })) navigator.share({ files: [f.file] }).catch(() => {});
  else window.open(f.url, '_blank');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pdfprint], [data-pdfshare]'); if (!b) return;
  e.stopPropagation(); // (not the app's click handling: nothing may come between the tap and the print window)
  if (b.disabled) return;
  if (b.dataset.pdfshare) pdfShareNow(b.dataset.pdfshare); else pdfPrintNow(b.dataset.pdfprint, b.dataset.name);
}, true);

// The pop-up closed: its pictures go (url, or a binder's seq.key).
function pdfForget(key) {
  const f = pdfFiles[key]; if (f) { delete pdfFiles[key]; if (f.url) URL.revokeObjectURL(f.url); }
  delete pdfStaged[key]; delete pdfSeqs[key];
  if (S.pdfBlocked === key) S.pdfBlocked = '';
  const e = pdfPics[key]; if (!e) return;
  delete pdfPics[key];
  e.pages.forEach(p => URL.revokeObjectURL(p.src));
}

// A packet made of the same few files over and over (a helper's binder: helper.js): seq = [{ url, i } | { blank: true }].
// Each file's pages are drawn once and reused, so 60 pages cost what 12 do. seq.key names it for Print and Share.
let pdfSeqN = 0;
const pdfSeqPage = x => x.blank ? null : ((pdfPics[x.url] || {}).pages || [])[x.i];
function pdfSeqHtml(seq) {
  const pics = seq.map(pdfSeqPage);
  if (!seq.key) seq.key = 'binder-' + (++pdfSeqN);
  pdfSeqs[seq.key] = seq; pdfStage(seq.key, pics);
  return `<div class="pdf-pages" data-keep-scroll="pdfpages">${pics.map((p, n) => p ? `<img src="${p.src}" style="aspect-ratio: ${p.w} / ${p.h}" alt="Page ${n + 1}">`
    : `<div class="pdf-blank" title="Blank back of the sheet before">Blank (back of the sheet before)</div>`).join('')}</div>`;
}

/* PDF pages as pictures, for Safari on an iPad (Dahlia's Forms, scenarios and Binders: helper.js).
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
    s.src = PDFJS_URL;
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
      const lib = await loadPdfJs(), doc = await lib.getDocument(url).promise;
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
// The pages, stacked (call it from a pop-up's markup; it starts drawing them the first time).
function pdfPagesHtml(url) {
  if (!pdfPics[url]) setTimeout(() => pdfRender(url), 0);
  const e = pdfPics[url] || { pages: [], busy: true, err: '' };
  return `<div class="pdf-pages" data-keep-scroll="pdfpages">${e.pages.map((p, i) => `<img src="${p.src}" style="aspect-ratio: ${p.w} / ${p.h}" alt="Page ${i + 1}">`).join('')}
    ${e.err ? `<div class="alert">Couldn’t show it: ${esc(e.err)}</div>` : e.busy ? `<p class="loading">${e.pages.length ? 'Loading the rest…' : 'Loading the pages…'}</p>` : ''}</div>`;
}
// Every page, one per sheet of paper.
async function pdfPrint(url) {
  const e = await pdfRender(url);
  if (e.err || !e.pages.length) { toast('Couldn’t print it' + (e.err ? ': ' + e.err : '.')); return; }
  const root = document.getElementById('print-root');
  root.innerHTML = e.pages.map(p => `<div class="pdf-print-page"><img src="${p.src}" alt=""></div>`).join('');
  await Promise.all([...root.querySelectorAll('img')].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
  window.print();
}
// The pop-up closed: its pictures go.
function pdfForget(url) {
  const e = pdfPics[url]; if (!e) return;
  delete pdfPics[url];
  e.pages.forEach(p => URL.revokeObjectURL(p.src));
}

// A packet made of the same few files over and over (a helper's binder: helper.js): seq = [{ url, i } | { blank: true }].
// Each file's pages are drawn once and reused, so 60 pages cost what 12 do.
const pdfSeqPage = x => x.blank ? null : ((pdfPics[x.url] || {}).pages || [])[x.i];
function pdfSeqHtml(seq) {
  const pics = seq.map(pdfSeqPage);
  return `<div class="pdf-pages" data-keep-scroll="pdfpages">${pics.map((p, n) => p ? `<img src="${p.src}" style="aspect-ratio: ${p.w} / ${p.h}" alt="Page ${n + 1}">`
    : `<div class="pdf-blank" title="Blank back of the sheet before">Blank (back of the sheet before)</div>`).join('')}</div>`;
}
async function pdfPrintSeq(seq) {
  const root = document.getElementById('print-root');
  root.innerHTML = seq.map(x => { const p = pdfSeqPage(x); return `<div class="pdf-print-page">${p ? `<img src="${p.src}" alt="">` : ''}</div>`; }).join('');
  await Promise.all([...root.querySelectorAll('img')].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
  window.print();
}

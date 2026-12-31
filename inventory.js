/* Inventory (Admin page → the box icon next to Links; phones: the Inventory button in the Admin page's row). Not tied to a
   cohort. Shared by Bella, Nick and any helper with Inventory turned on (Staff page → their key icon), who can do everything.
   Firestore:
     inventory/{id}   { kind: 'supply' | 'equip', name, qty, min (supplies: low at this count or fewer; 0 = never),
                        cond (equipment: 'good' | 'repair' | 'out'), note, link (where to buy more),
                        buys (supplies: [{ id, n, paid, at, by }], each Restock), cost (equipment: what one cost),
                        created, updatedAt, updatedBy (first name) }
   Supplies at or under their "Reorder at" number are low: orange, at the top, and counted on the header icon.
   A supply's cost each = everything paid ÷ everything bought (its Restocks); "About $X on hand" = count × cost each. */
const INV_ICON = '<svg viewBox="0 0 24 24"><path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4M12 11.5v9"/></svg>';
const INV_COND = { good: 'Good', repair: 'Needs repair', out: 'Out of service' };
const invAll = () => S.inventory || [];
const invLow = x => x.kind === 'supply' && Number(x.min) > 0 && Number(x.qty || 0) <= Number(x.min);
const invLowList = () => invAll().filter(invLow);
const invCanSee = () => !amHelper() || hOn('inventory');
const invTab = () => S.invTab === 'equip' ? 'equip' : 'supply';
const invWatch = () => Store.watch('inventory', list => { S.inventory = list; render(); });
const invWhen = at => { if (!at) return ''; const d = new Date(at);
  return new Date().toDateString() === d.toDateString() ? 'today' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };

const invBuys = x => Array.isArray(x.buys) ? x.buys : [];
// What one costs: a supply's average over its Restocks, equipment's Cost each. null = no cost yet.
function invEach(x) {
  if (x.kind === 'equip') return Number(x.cost) > 0 ? Number(x.cost) : null;
  const b = invBuys(x).filter(y => Number(y.n) > 0), n = b.reduce((t, y) => t + Number(y.n), 0), paid = b.reduce((t, y) => t + Number(y.paid || 0), 0);
  return n && paid ? paid / n : null;
}
const invMoney = v => { const n = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')) * 100) / 100; return Number.isFinite(n) && n > 0 ? n : 0; };
const invRound = n => '$' + Math.round(n).toLocaleString('en-US');
const invUrl = u => { u = String(u || '').trim(); return !u ? '' : /^https?:\/\//i.test(u) ? u : 'https://' + u; };
const invStore = u => { try { return new URL(invUrl(u)).hostname.replace(/^(www|smile)\./, ''); } catch { return ''; } };
const invBuyBtn = x => x.link && invStore(x.link) ? `<a class="inv-buy" href="${esc(invUrl(x.link))}" target="_blank" rel="noopener" title="Opens in a new tab">Buy · ${esc(invStore(x.link))}</a>` : '';

// The header button (Mac): just the icon, "Inventory" on hover, the low count in orange.
function invHeaderBtn() {
  if (!invCanSee()) return '';
  const n = invLowList().length;
  return `<button class="icon-btn inv-btn ${S.view === 'inventory' ? 'on' : ''}" data-act="view" data-v="inventory" title="${n ? `Inventory: ${n} low` : 'Inventory'}" aria-label="Inventory">${INV_ICON}${n ? `<span class="inv-badge">${n}</span>` : ''}</button>`;
}

/* ---------- The page ---------- */
function invTitle() { return '<h1>Inventory</h1>'; }
function invView() {
  if (!S.inventory) return '<p class="muted tb-loading">Loading the inventory…</p>';
  const tab = invTab(), q = String(S.drafts['inv-q'] || '').trim().toLowerCase();
  const of = k => invAll().filter(x => x.kind === k);
  const list = of(tab).filter(x => !q || (x.name + ' ' + (x.note || '')).toLowerCase().includes(q))
    .sort((a, b) => (tab === 'supply' ? invLow(b) - invLow(a) : 0) || String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }));
  const low = invLowList();
  const tabBtn = (k, label) => `<button class="${tab === k ? 'on' : ''}" data-act="invTab" data-k="${k}">${label} <span class="inv-n">${of(k).length}</span></button>`;
  return `<div class="inv">
    <div class="inv-bar">
      <div class="side-switch inv-tabs" role="group" aria-label="Supplies or Equipment">${tabBtn('supply', 'Supplies')}${tabBtn('equip', 'Equipment')}</div>
      <input id="inv-q" class="inv-search" data-inv="q" value="${esc(S.drafts['inv-q'] || '')}" placeholder="Search" aria-label="Search" autocomplete="off">
      <button class="btn primary small inv-add" data-act="invNew">+ Add</button>
    </div>
    ${tab === 'supply' && low.length ? `<div class="inv-low-note"><span><b>${low.length} ${low.length === 1 ? 'supply is' : 'supplies are'} low</b> · ${low.slice(0, 4).map(x => esc(x.name)).join(', ')}${low.length > 4 ? '…' : ''}</span>
      <button class="btn small" data-act="invCopy">Copy reorder list</button></div>` : ''}
    ${invTotal(of(tab), tab)}
    <section class="box inv-box">${list.length ? `<ul class="inv-list">${list.map(tab === 'supply' ? invSupplyRow : invEquipRow).join('')}</ul>`
      : `<p class="empty">${q ? 'Nothing matches.' : tab === 'supply' ? 'No supplies yet. Tap + Add for gauze, gloves, glucose…' : 'No equipment yet. Tap + Add for manikins, BP cuffs, AEDs…'}</p>`}</section>
  </div>`;
}
// "About $1,240 on hand" (and how many have no cost yet).
function invTotal(items, tab) {
  const priced = items.filter(x => invEach(x) != null), none = items.length - priced.length;
  if (!priced.length) return '';
  const sum = priced.reduce((t, x) => t + invEach(x) * Number(x.qty || 0), 0);
  return `<p class="inv-total">About <b>${invRound(sum)}</b> ${tab === 'supply' ? 'on hand' : 'in equipment'}${none ? ` <span class="muted">· ${none} without a cost yet</span>` : ''}</p>`;
}
const invUpdated = x => x.updatedAt ? `<span class="inv-upd">Updated ${invWhen(x.updatedAt)}${x.updatedBy ? ' by ' + esc(x.updatedBy) : ''}</span>` : '';
const invName = x => `<button class="inv-name" data-act="invEdit" data-id="${esc(x.id)}"><b>${esc(x.name || 'No name')}</b>${x.note ? `<span class="inv-note">${esc(x.note)}</span>` : ''}</button>`;
const invSub = bits => `<span class="inv-sub">${bits.filter(Boolean).join('<span class="inv-dot">·</span>')}</span>`;
function invSupplyRow(x) {
  const low = invLow(x), each = invEach(x);
  return `<li class="inv-row ${low ? 'low' : ''}"><div class="inv-main">${invName(x)}
      ${invSub([Number(x.min) > 0 ? `<span class="inv-min">Reorder at ${Number(x.min)}</span>` : '', each != null ? `<span class="inv-each">${money(each)} each</span>` : '', invUpdated(x)])}</div>
    <span class="inv-acts">${invBuyBtn(x)}<button class="btn tiny inv-rs" data-act="invRestock" data-id="${esc(x.id)}">Restock</button></span>
    <span class="inv-step"><button class="inv-pm" data-act="invStep" data-id="${esc(x.id)}" data-n="-1" aria-label="One less" ${Number(x.qty || 0) <= 0 ? 'disabled' : ''}>−</button>
      <input id="inv-qty-${esc(x.id)}" class="inv-qty" data-inv-qty="${esc(x.id)}" value="${Number(x.qty || 0)}" inputmode="numeric" aria-label="On hand">
      <button class="inv-pm" data-act="invStep" data-id="${esc(x.id)}" data-n="1" aria-label="One more">+</button></span></li>`;
}
function invEquipRow(x) {
  const c = INV_COND[x.cond] ? x.cond : 'good';
  const each = invEach(x);
  return `<li class="inv-row"><div class="inv-main">${invName(x)}
      ${invSub([`<span class="inv-cond c-${c}">${INV_COND[c]}</span>`, each != null ? `<span class="inv-each">${money(each)} each</span>` : '', invUpdated(x)])}</div>
    <span class="inv-acts">${invBuyBtn(x)}</span>
    <span class="inv-own">${Number(x.qty || 0)} <span class="muted small">owned</span></span></li>`;
}

/* ---------- Add / edit ---------- */
function invModal() {
  const e = S.invEd, x = e.id ? invAll().find(y => y.id === e.id) : null, sup = e.kind === 'supply';
  const fld = (k, label, attrs = '') => `<label class="field">${label}<input id="inv-${k}" data-draft="inv-${k}" value="${esc(S.drafts['inv-' + k] ?? '')}" autocomplete="off" ${attrs}></label>`;
  return `<div class="overlay" data-act="invClose"><div class="modal small-modal inv-ed" data-stop>
    <div class="modal-head"><h2>${x ? 'Edit item' : 'Add to Inventory'}</h2><button class="x big" data-act="invClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${x ? '' : `<div class="side-switch inv-kind" role="group" aria-label="Supply or Equipment">
        <button class="${sup ? 'on' : ''}" data-act="invKind" data-k="supply">Supply</button><button class="${sup ? '' : 'on'}" data-act="invKind" data-k="equip">Equipment</button></div>
        <p class="muted small inv-kind-hint">${sup ? 'Gets used up and reordered.' : 'Gear you keep.'}</p>`}
      ${fld('name', 'Name', `placeholder="${sup ? 'e.g. 4x4 gauze' : 'e.g. Adult CPR manikin'}"`)}
      <div class="inv-2">${sup ? fld('qty', 'On hand', 'inputmode="numeric"') + fld('min', 'Reorder at', 'inputmode="numeric" placeholder="e.g. 5"')
        : fld('qty', 'How many', 'inputmode="numeric"') + `<label class="field">Condition<select id="inv-cond" data-draft="inv-cond">${Object.entries(INV_COND).map(([k, l]) =>
          `<option value="${k}" ${(S.drafts['inv-cond'] || 'good') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`}</div>
      ${sup ? '<p class="muted small inv-min-hint">It turns orange at this count or fewer. Leave it empty to never flag it.</p>' : ''}
      ${sup && !x ? fld('paid', 'What you paid for these (total, optional)', 'inputmode="decimal" placeholder="e.g. $38.40"') : ''}
      ${sup ? '' : fld('cost', 'Cost each (optional)', 'inputmode="decimal" placeholder="e.g. $450"')}
      ${fld('link', 'Where to buy more (link)', 'type="url" inputmode="url" placeholder="Paste the store page, e.g. amazon.com/…"')}
      ${fld('note', 'Note', 'placeholder="Size, item number, where it’s kept…"')}
      ${x && sup ? invHistory(x) : ''}
      ${e.err ? `<div class="alert">${esc(e.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${x ? `<button class="trash-btn foot-trash" data-act="invDelete" title="Delete" aria-label="Delete">${ICONS.trash}</button>` : '<span></span>'}
      <button class="btn primary" data-act="invSave" ${e.busy ? 'disabled' : ''}>${e.busy ? 'Saving…' : 'Save'}</button></div>
  </div></div>`;
}
// A supply's purchases (its Restocks), newest first: tap one to fix it, × to take it out. Neither changes the count.
function invHistory(x) {
  const b = invBuys(x).slice().sort((p, q) => (q.at || 0) - (p.at || 0));
  return `<div class="inv-hist"><p class="mini-head">Purchases${b.length ? ` <span class="inv-avg">${money(invEach(x) || 0)} each on average</span>` : ''}</p>
    ${b.length ? `<ul class="inv-hist-list">${b.map(y => `<li><button class="inv-hist-row" data-act="invBuyEdit" data-id="${esc(x.id)}" data-b="${esc(y.id)}">
        <span>${invWhen(y.at)}${y.at && new Date(y.at).getFullYear() !== new Date().getFullYear() ? ', ' + new Date(y.at).getFullYear() : ''}</span>
        <span><b>${Number(y.n)}</b> for ${money(y.paid)} <span class="muted">(${money(Number(y.paid) / Number(y.n || 1))} each)</span></span>
        <span class="muted small">${esc(y.by || '')}</span></button>
        <button class="x" data-act="invBuyDel" data-id="${esc(x.id)}" data-b="${esc(y.id)}" title="Take this purchase out" aria-label="Take this purchase out">×</button></li>`).join('')}</ul>
      <p class="muted small">Fixing or taking out a purchase changes the average, not the count.</p>`
    : '<p class="muted small">None yet. Use <b>Restock</b> on its row when an order comes in.</p>'}</div>`;
}
// Restock: how many came in and what you paid in total (adds to the count). Also fixes a purchase (b: its id; the count stays).
function invRsModal() {
  const r = S.invRs, x = invAll().find(y => y.id === r.id); if (!x) return '';
  const n = invNum(S.drafts['rs-n']), paid = invMoney(S.drafts['rs-paid']);
  const fld = (k, label, attrs) => `<label class="field">${label}<input id="rs-${k}" data-draft="rs-${k}" data-rs="1" value="${esc(S.drafts['rs-' + k] ?? '')}" autocomplete="off" ${attrs}></label>`;
  return `<div class="overlay" data-act="invRsClose"><div class="modal small-modal inv-ed inv-rs-ed" data-stop>
    <div class="modal-head"><h2>${r.b ? 'Fix purchase' : 'Restock'} <span class="muted small">${esc(x.name)}</span></h2><button class="x big" data-act="invRsClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <div class="inv-2">${fld('n', 'How many', 'inputmode="numeric" placeholder="e.g. 4"')}${fld('paid', 'Paid in total', 'inputmode="decimal" placeholder="e.g. $38.40"')}</div>
      <p class="muted small inv-rs-calc" id="rs-calc">${invRsCalc(x, n, paid)}</p>
      ${r.err ? `<div class="alert">${esc(r.err)}</div>` : ''}
    </div>
    <div class="modal-foot"><span></span><button class="btn primary" data-act="invRsSave" ${r.busy ? 'disabled' : ''}>${r.busy ? 'Saving…' : r.b ? 'Save' : 'Add to count'}</button></div>
  </div></div>`;
}
function invRsCalc(x, n, paid) {
  const bits = [];
  if (n && paid) bits.push(`${money(paid / n)} each`);
  if (n && !S.invRs.b) bits.push(`On hand goes from ${Number(x.qty || 0)} to ${Number(x.qty || 0) + n}`);
  return bits.join(' · ') || 'Leave Paid empty if you don’t know it; the count still goes up.';
}
async function invRsSave() {
  const r = S.invRs, x = invAll().find(y => y.id === r.id); if (!x) { S.invRs = null; render(); return; }
  const n = invNum(S.drafts['rs-n']), paid = invMoney(S.drafts['rs-paid']);
  if (!n) { r.err = 'How many came in?'; render(); return; }
  const buys = invBuys(x).map(y => ({ ...y }));
  const data = { ...invStamp() };
  if (r.b) { const y = buys.find(z => z.id === r.b); if (y) { y.n = n; y.paid = paid; } data.buys = buys; }
  else { data.qty = Number(x.qty || 0) + n; if (paid) data.buys = [...buys, { id: Store.newId(), n, paid, at: Date.now(), by: meName() }]; }
  r.busy = true; r.err = ''; render();
  try { await Store.set('inventory/' + x.id, data); S.invRs = null; toast(r.b ? 'Saved.' : `Added ${n}. On hand: ${data.qty}.`); }
  catch (err) { r.busy = false; r.err = 'Couldn’t save: ' + err.message; }
  render();
}
function invOpenRs(id, b) {
  const x = invAll().find(y => y.id === id); if (!x) return;
  const y = b ? invBuys(x).find(z => z.id === b) : null;
  S.invRs = { id, b: y ? y.id : null, busy: false, err: '' };
  S.drafts['rs-n'] = y ? String(Number(y.n)) : ''; S.drafts['rs-paid'] = y ? String(Number(y.paid)) : '';
  render(); setTimeout(() => { const el = document.getElementById('rs-n'); if (el) el.focus(); }, 0);
}

function invOpenEd(x, kind) {
  S.invEd = { id: x ? x.id : null, kind: x ? x.kind : kind, busy: false, err: '' };
  S.drafts['inv-name'] = x ? x.name || '' : ''; S.drafts['inv-qty'] = x ? String(Number(x.qty || 0)) : '';
  S.drafts['inv-min'] = x && Number(x.min) > 0 ? String(Number(x.min)) : ''; S.drafts['inv-cond'] = x && INV_COND[x.cond] ? x.cond : 'good';
  S.drafts['inv-note'] = x ? x.note || '' : ''; S.drafts['inv-link'] = x ? x.link || '' : ''; S.drafts['inv-paid'] = '';
  S.drafts['inv-cost'] = x && Number(x.cost) > 0 ? String(Number(x.cost)) : '';
  render(); setTimeout(() => { const el = document.getElementById('inv-name'); if (el && !x) el.focus(); }, 0);
}
const invNum = v => { const n = Math.floor(Number(String(v ?? '').replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 ? n : 0; };
const invStamp = () => ({ updatedAt: Date.now(), updatedBy: meName() });
async function invSave() {
  const e = S.invEd, name = String(S.drafts['inv-name'] || '').trim();
  if (!name) { e.err = 'Give it a name.'; render(); return; }
  const data = { kind: e.kind, name, qty: invNum(S.drafts['inv-qty']), note: String(S.drafts['inv-note'] || '').trim(), link: invUrl(S.drafts['inv-link']), ...invStamp() };
  if (e.kind === 'supply') data.min = invNum(S.drafts['inv-min']);
  else { data.cond = INV_COND[S.drafts['inv-cond']] ? S.drafts['inv-cond'] : 'good'; data.cost = invMoney(S.drafts['inv-cost']); }
  const paid = invMoney(S.drafts['inv-paid']); // (a new supply: what its first ones cost, as its first Restock)
  if (!e.id && e.kind === 'supply' && paid && data.qty) data.buys = [{ id: Store.newId(), n: data.qty, paid, at: Date.now(), by: meName() }];
  e.busy = true; e.err = ''; render();
  try {
    if (e.id) await Store.set('inventory/' + e.id, data);
    else await Store.add('inventory', { ...data, created: Date.now() });
    S.invTab = e.kind; S.invEd = null; toast(e.id ? 'Saved.' : 'Added.');
  } catch (err) { e.busy = false; e.err = 'Couldn’t save: ' + err.message; }
  render();
}
function invSetQty(id, qty) {
  const x = invAll().find(y => y.id === id); if (!x) return;
  qty = Math.max(0, qty);
  if (qty === Number(x.qty || 0)) { render(); return; }
  Store.set('inventory/' + id, { qty, ...invStamp() }).catch(err => toast('Couldn’t save: ' + err.message));
}
function invCopy() {
  const low = invLowList().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const text = low.map(x => { const each = invEach(x);
    return `${x.name}: have ${Number(x.qty || 0)} (reorder at ${Number(x.min)})${each != null ? ' · about ' + money(each) + ' each' : ''}${x.note ? ' · ' + x.note : ''}${x.link ? '\n  ' + invUrl(x.link) : ''}`; }).join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
    .then(() => toast(`Copied ${low.length} ${low.length === 1 ? 'item' : 'items'}.`), () => toast('Couldn’t copy. Try again.'));
}

/* ---------- Hooks (app.js) ---------- */
async function invAct(a, el) {
  const d = (el && el.dataset) || {};
  switch (a) {
    case 'invOpen': if (S.view !== 'inventory') S.prevView = S.view; S.view = 'inventory'; pref('view', 'inventory'); render(); window.scrollTo(0, 0); return true;
    case 'invTab': S.invTab = d.k; render(); return true;
    case 'invNew': invOpenEd(null, invTab()); return true;
    case 'invEdit': { const x = invAll().find(y => y.id === d.id); if (x) invOpenEd(x); return true; }
    case 'invKind': S.invEd.kind = d.k; render(); return true;
    case 'invClose': if (S.invEd && !S.invEd.busy) { S.invEd = null; render(); } return true;
    case 'invSave': await invSave(); return true;
    case 'invDelete': {
      const x = invAll().find(y => y.id === S.invEd.id);
      if (!x || !confirm(`Delete “${x.name}” from Inventory?`)) return true;
      S.invEd = null; render();
      await Store.del('inventory/' + x.id); toast('Deleted.'); return true;
    }
    case 'invStep': { const x = invAll().find(y => y.id === d.id); if (x) invSetQty(x.id, Number(x.qty || 0) + Number(d.n)); return true; }
    case 'invCopy': invCopy(); return true;
    case 'invRestock': invOpenRs(d.id); return true;
    case 'invBuyEdit': invOpenRs(d.id, d.b); return true;
    case 'invRsClose': if (S.invRs && !S.invRs.busy) { S.invRs = null; render(); } return true;
    case 'invRsSave': await invRsSave(); return true;
    case 'invBuyDel': {
      const x = invAll().find(y => y.id === d.id), y = x && invBuys(x).find(z => z.id === d.b);
      if (!y || !confirm(`Take out the purchase of ${Number(y.n)} for ${money(y.paid)}? The count stays the same.`)) return true;
      await Store.set('inventory/' + x.id, { buys: invBuys(x).filter(z => z.id !== y.id), ...invStamp() }); return true;
    }
  }
  return false;
}
// Typing: the search box filters as you type; a count saves when you leave it (or press Enter).
function invInput(t) {
  if (t.dataset.inv === 'q') { S.drafts['inv-q'] = t.value; render(); return true; }
  if (t.dataset.invQty) return true;
  if (t.dataset.rs && S.invRs) { // Restock: the "each" line follows what's typed (no redraw, so typing isn't interrupted)
    S.drafts[t.dataset.draft] = t.value;
    const x = invAll().find(y => y.id === S.invRs.id), el = document.getElementById('rs-calc');
    if (x && el) el.innerHTML = invRsCalc(x, invNum(S.drafts['rs-n']), invMoney(S.drafts['rs-paid']));
    return true;
  }
  return false;
}
document.addEventListener('change', e => { const t = e.target; if (t.dataset && t.dataset.invQty) invSetQty(t.dataset.invQty, invNum(t.value)); });
document.addEventListener('keydown', e => { const t = e.target; if (e.key === 'Enter' && t.dataset && t.dataset.invQty) { e.preventDefault(); t.blur(); } });
function invEscape() {
  if (S.invRs) { if (!S.invRs.busy) S.invRs = null; return true; }
  if (!S.invEd) return false; if (!S.invEd.busy) S.invEd = null; return true;
}
// Enter in the Restock window saves it.
document.addEventListener('keydown', e => { if (e.key === 'Enter' && S.invRs && e.target.dataset && e.target.dataset.rs) { e.preventDefault(); invRsSave(); } });

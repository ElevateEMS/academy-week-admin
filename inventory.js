/* Inventory (Admin page → the box icon next to Links; phones: the Inventory button in the Admin page's row). Not tied to a
   cohort. Shared by Bella, Nick and any helper with Inventory turned on (Staff page → their key icon), who can do everything.
   What you have (counts, condition, where to buy more, roughly what it's worth). What you spent stays in $ Finances.
   Firestore:
     inventory/{id}            { name, cat (a category id; '' = No category), qty, min (low at this count or fewer; 0 = never),
                                 price + per (price for that many; per defaults to 1), cond ('good' | 'fair' | 'poor' |
                                 'repair' | 'replace'; older 'out' = 'replace'),
                                 donated (true: given to us; its price is then its value, optional), link (where to buy more), note, created, updatedAt, updatedBy (first name) }
                               (Items from before Dec 31's categories: kind 'equip' = the Equipment category, its cost = price
                               for 1; a supply's buys average = price for 1. Saving the item writes the new fields.)
     inventoryMeta/categories  { list: [{ id, name }] }   (the order is the page's order; starts as the three in INV_START)
   Low = at or under its "Reorder at" number: orange (it stays where it is), counted on the header icon.
   Order inside a category: yours (item.order; drag a row up or down, or press and hold on a phone), else A–Z; new ones last. */
const INV_ICON = '<svg viewBox="0 0 24 24"><path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4M12 11.5v9"/></svg>';
const INV_DL = '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 15.5v3c0 .8.7 1.5 1.5 1.5h12c.8 0 1.5-.7 1.5-1.5v-3"/></svg>';
const INV_COND = { good: 'Good', fair: 'Fair', poor: 'Poor', repair: 'Needs repair', replace: 'Needs replaced' };
const invCond = x => x.cond === 'out' ? 'replace' : INV_COND[x.cond] ? x.cond : 'good'; // (Out of service, before Dec 31: Needs replaced)
// The condition dropdown: one condition, or Needs attention (Poor, Needs repair, Needs replaced).
const invCondOk = x => { const f = S.invCondPick || ''; return !f || (f === 'attn' ? ['poor', 'repair', 'replace'].includes(invCond(x)) : invCond(x) === f); };
const INV_PER = [1, 2, 5, 10, 12, 15, 20, 24, 25, 50, 100];
const INV_START = [{ id: 'jumpbag', name: 'Jump Bag Supplies' }, { id: 'airway', name: 'Airway Supplies' }, { id: 'equipment', name: 'Equipment' }];
const invAll = () => S.inventory || [];
const invLow = x => Number(x.min) > 0 && Number(x.qty || 0) <= Number(x.min);
const invLowList = () => invAll().filter(invLow);
const invCanSee = () => !amHelper() || hOn('inventory');
const invCats = () => (S.invCats && Array.isArray(S.invCats.list) ? S.invCats.list : INV_START);
const invCatName = id => (invCats().find(c => c.id === id) || {}).name || '';
// Its category (older items: equipment → Equipment, supplies → none), as long as that category still exists.
const invCat = x => { const c = x.cat !== undefined ? x.cat : x.kind === 'equip' ? 'equipment' : ''; return invCats().some(y => y.id === c) ? c : ''; };
function invWatch() {
  const a = Store.watch('inventory', list => { S.inventory = list; render(); });
  const b = Store.watch('inventoryMeta/categories', d => {
    S.invCats = d;
    if (!d && !S.invSeeded) { S.invSeeded = true; Store.quiet.set('inventoryMeta/categories', { list: INV_START }).catch(() => {}); } // (the first time: the three to start with)
    render();
  });
  return () => { a(); b(); };
}
const invWhen = at => { if (!at) return ''; const d = new Date(at);
  return new Date().toDateString() === d.toDateString() ? 'today' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
// What one costs: price ÷ per (older items: equipment's cost, or a supply's average over its restocks). null = no price.
function invEach(x) {
  if (Number(x.price) > 0) return Number(x.price) / (Number(x.per) > 0 ? Number(x.per) : 1);
  if (x.price === undefined && Number(x.cost) > 0) return Number(x.cost);
  const b = x.price === undefined && Array.isArray(x.buys) ? x.buys.filter(y => Number(y.n) > 0) : [];
  const n = b.reduce((t, y) => t + Number(y.n), 0), paid = b.reduce((t, y) => t + Number(y.paid || 0), 0);
  return n && paid ? paid / n : null;
}
const invMoney = v => { const n = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')) * 100) / 100; return Number.isFinite(n) && n > 0 ? n : 0; };
const invRound = n => '$' + Math.round(n).toLocaleString('en-US');
const invUrl = u => { u = String(u || '').trim(); return !u ? '' : /^https?:\/\//i.test(u) ? u : 'https://' + u; };
const invStore = u => { try { return new URL(invUrl(u)).hostname.replace(/^(www|smile)\./, ''); } catch { return ''; } };
const invBuyBtn = x => x.link && invStore(x.link) ? `<a class="inv-buy" href="${esc(invUrl(x.link))}" target="_blank" rel="noopener" data-chrome title="Opens in Chrome">Buy · ${esc(invStore(x.link))}</a>` : '';
const invNum = v => { const n = Math.floor(Number(String(v ?? '').replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 ? n : 0; };
const invStamp = () => ({ updatedAt: Date.now(), updatedBy: meName() });
const invFolded = () => new Set(String(pref('invFold') || '').split(',').filter(Boolean));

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
  const q = String(S.drafts['inv-q'] || '').trim().toLowerCase(), only = S.invCatPick || '';
  const cats = [...invCats(), { id: '', name: 'No category' }].filter(c => !only || c.id === only.replace(/^_none$/, ''));
  const shown = invAll().filter(x => (!q || (x.name + ' ' + (x.note || '')).toLowerCase().includes(q)) && invCondOk(x)), filtering = !!(q || S.invCondPick);
  const low = invLowList(), folded = invFolded(), sortable = !q && !S.invCatPick && !S.invCondPick; // (dragging only on the whole list)
  const groups = cats.map(c => {
    const items = shown.filter(x => invCat(x) === c.id).sort(invSort);
    if (!items.length && (c.id === '' || filtering)) return ''; // (No category, or nothing matching the search / condition: left out)
    const shut = folded.has(c.id || '_none') && !filtering, nLow = items.filter(invLow).length;
    return `<section class="box inv-group"><button class="inv-ghead" data-act="invFold" data-k="${esc(c.id || '_none')}" aria-expanded="${!shut}">
        <span class="inv-caret ${shut ? '' : 'open'}" aria-hidden="true">›</span><h2>${esc(c.name)}</h2><span class="inv-n">${items.length}</span>${nLow ? `<span class="inv-glow">${nLow} low</span>` : ''}</button>
      ${shut ? '' : items.length ? `<ul class="inv-list${sortable ? ' inv-sortable' : ''}" data-inv-cat="${esc(c.id)}">${items.map(invRow).join('')}</ul>` : '<p class="empty">Nothing here yet.</p>'}</section>`;
  }).join('');
  const opt = (v, l) => `<option value="${esc(v)}" ${only === v ? 'selected' : ''}>${esc(l)}</option>`;
  return `<div class="inv">
    <div class="inv-bar">
      <label class="inv-pick"><span class="sr-only">Category</span><select id="inv-catpick" data-inv-sel="pick" aria-label="Category">${opt('', 'All categories')}${invCats().map(c => opt(c.id, c.name)).join('')}${invAll().some(x => !invCat(x)) ? opt('_none', 'No category') : ''}</select></label>
      <label class="inv-pick inv-cpick"><span class="sr-only">Condition</span><select id="inv-condpick" data-inv-sel="cond" aria-label="Condition">${[['', 'All conditions'], ['attn', 'Needs attention'], ...Object.entries(INV_COND)].map(([v, l]) =>
        `<option value="${v}" ${(S.invCondPick || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <input id="inv-q" class="inv-search" data-inv="q" value="${esc(S.drafts['inv-q'] || '')}" placeholder="Search" aria-label="Search" autocomplete="off">
      <span class="inv-tools"><button class="btn small inv-cats-btn" data-act="invCatsOpen">${ICONS.pencil}Categories</button>
      <button class="btn primary small inv-add" data-act="invNew">+ Add</button></span>
    </div>
    ${low.length ? `<div class="inv-low-note"><span><b>${low.length} ${low.length === 1 ? 'item is' : 'items are'} low</b> · ${low.slice(0, 4).map(x => esc(x.name)).join(', ')}${low.length > 4 ? '…' : ''}</span>
      <button class="btn small" data-act="invCopy">Copy reorder list</button></div>` : ''}
    ${invAll().length ? groups || `<p class="empty inv-none">Nothing ${S.invCondPick ? 'with that condition' : 'matches'}.</p>` : '<section class="box inv-group"><p class="empty">Nothing yet. Tap <b>+ Add</b> for gauze, BP cuffs, manikins…</p></section>'}
    ${invAll().length ? `<button class="inv-export" data-act="invExport" title="Export spreadsheet" aria-label="Export spreadsheet (everything on hand today, with values)">${INV_DL}</button>` : ''}
  </div>`;
}
// A row: the name (and any tags: condition, Donated), then cost · note on one line; Reorder at and "Updated … by …" are in its pop-up.
function invRow(x) {
  const low = invLow(x), each = invEach(x), c = invCond(x);
  const tags = [c !== 'good' ? `<span class="inv-cond c-${c}">${INV_COND[c]}</span>` : '', x.donated ? '<span class="inv-don">Donated</span>' : ''].join('');
  const sub = [each != null ? `<span class="inv-each">${money(each)} each</span>` : '', x.note ? `<span class="inv-note">${esc(x.note)}</span>` : ''].filter(Boolean);
  return `<li class="inv-row ${low ? 'low' : ''}" data-inv-id="${esc(x.id)}"><div class="inv-main">
      <button class="inv-name" data-act="invEdit" data-id="${esc(x.id)}"><span class="inv-nline"><b>${esc(x.name || 'No name')}</b>${tags}</span>${sub.length ? `<span class="inv-sub">${sub.join('<span class="inv-dot">·</span>')}</span>` : ''}</button></div>
    ${x.link ? `<span class="inv-acts">${invBuyBtn(x)}</span>` : ''}
    <span class="inv-step"><button class="inv-pm" data-act="invStep" data-id="${esc(x.id)}" data-n="-1" aria-label="One less" ${Number(x.qty || 0) <= 0 ? 'disabled' : ''}>−</button>
      <input id="inv-qty-${esc(x.id)}" class="inv-qty" data-inv-qty="${esc(x.id)}" value="${Number(x.qty || 0)}" inputmode="numeric" aria-label="On hand">
      <button class="inv-pm" data-act="invStep" data-id="${esc(x.id)}" data-n="1" aria-label="One more">+</button></span></li>`;
}

/* ---------- Add / edit ---------- */
function invModal() {
  const e = S.invEd, x = e.id ? invAll().find(y => y.id === e.id) : null, dr = k => esc(S.drafts['inv-' + k] ?? '');
  const inp = (k, ph, attrs = '') => `<input id="inv-${k}" data-draft="inv-${k}" value="${dr(k)}" placeholder="${ph}" aria-label="${ph}" autocomplete="off" ${attrs}>`;
  const cat = S.drafts['inv-cat'] ?? '', per = S.drafts['inv-per'] || '1', don = !!S.drafts['inv-don'];
  return `<div class="overlay" data-act="invClose"><div class="modal small-modal inv-ed" data-stop>
    <div class="modal-head"><h2>${x ? 'Edit item' : 'Add to Inventory'}</h2><button class="x big" data-act="invClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${inp('name', 'Name', 'class="inv-in"')}
      <div class="inv-row3"><label class="field inv-catf">Category<select id="inv-cat" data-draft="inv-cat" data-inv-sel="cat">
        <option value="" ${cat === '' ? 'selected' : ''}>No category</option>${invCats().map(c => `<option value="${esc(c.id)}" ${cat === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        <option value="__new" ${cat === '__new' ? 'selected' : ''}>+ New category…</option></select></label>
        <label class="field">On hand${inp('qty', '#', 'inputmode="numeric"')}</label><label class="field">Reorder at${inp('min', '#', 'inputmode="numeric"')}</label></div>
      ${cat === '__new' ? inp('newcat', 'New category name', 'class="inv-in"') : ''}
      <div class="inv-row3"><label class="field inv-pricef">${don ? 'Value' : 'Cost'}<span class="inv-dollar"><span aria-hidden="true">$</span><input id="inv-price" data-draft="inv-price" value="${dr('price')}" inputmode="decimal" autocomplete="off"></span></label>
        <label class="field inv-forf">For<select id="inv-per" data-draft="inv-per" data-inv-sel="per">${INV_PER.map(n => `<option value="${n}" ${per === String(n) ? 'selected' : ''}>${n}</option>`
          + (n === 1 ? `<option value="other" ${per === 'other' ? 'selected' : ''}>Other…</option>` : '')).join('')}</select></label>
        ${per === 'other' // (Other: its number in the Donated spot; a pack you counted out was bought, not donated)
          ? `<label class="field inv-otherf">How many${inp('perother', '#', 'inputmode="numeric"')}</label>`
          : `<label class="inv-don-box"><input type="checkbox" class="inv-cb" id="inv-don" data-act="invDon" ${don ? 'checked' : ''}><span>Donated</span></label>`}</div>
      <label class="inv-in-wrap"><span class="sr-only">Condition</span><select id="inv-cond" data-draft="inv-cond" aria-label="Condition">${Object.entries(INV_COND).map(([k, l]) =>
        `<option value="${k}" ${(S.drafts['inv-cond'] || 'good') === k ? 'selected' : ''}>Condition: ${l}</option>`).join('')}</select></label>
      ${inp('link', 'Link to reorder', 'type="url" inputmode="url" class="inv-in"')}
      ${inp('note', 'Notes', 'class="inv-in"')}
      ${e.err ? `<div class="alert">${esc(e.err)}</div>` : ''}
    </div>
    <div class="modal-foot">${x ? `<button class="trash-btn foot-trash" data-act="invDelete" title="Delete" aria-label="Delete">${ICONS.trash}</button>${x.updatedAt ? `<span class="muted small inv-ed-upd">Updated ${invWhen(x.updatedAt)}${x.updatedBy ? ' by ' + esc(x.updatedBy) : ''}</span>` : ''}` : '<span></span>'}
      <button class="btn primary" data-act="invSave" ${e.busy ? 'disabled' : ''}>${e.busy ? 'Saving…' : 'Save'}</button></div>
  </div></div>`;
}
function invOpenEd(x) {
  S.invEd = { id: x ? x.id : null, busy: false, err: '' };
  const each = x ? invEach(x) : null, per = x && Number(x.per) > 1 ? Number(x.per) : 1;
  const price = !x ? '' : Number(x.price) > 0 ? String(Number(x.price)) : each != null ? String(Math.round(each * 100) / 100) : '';
  Object.assign(S.drafts, { 'inv-name': x ? x.name || '' : '', 'inv-qty': x ? String(Number(x.qty || 0)) : '', 'inv-min': x && Number(x.min) > 0 ? String(Number(x.min)) : '',
    'inv-cat': x ? invCat(x) : (S.invCatPick && S.invCatPick !== '_none' ? S.invCatPick : ''), 'inv-newcat': '', 'inv-price': price,
    'inv-per': INV_PER.includes(per) ? String(per) : 'other', 'inv-perother': INV_PER.includes(per) ? '' : String(per),
    'inv-cond': x ? invCond(x) : 'good', 'inv-don': !!(x && x.donated), 'inv-link': x ? x.link || '' : '', 'inv-note': x ? x.note || '' : '' });
  render(); setTimeout(() => { const el = document.getElementById('inv-name'); if (el && !x) el.focus(); }, 0);
}
async function invSave() {
  const e = S.invEd, name = String(S.drafts['inv-name'] || '').trim();
  if (!name) { e.err = 'Give it a name.'; render(); return; }
  let cat = S.drafts['inv-cat'] || '';
  if (cat === '__new') {
    const n = String(S.drafts['inv-newcat'] || '').trim();
    if (!n) { e.err = 'Name the new category (or pick one).'; render(); return; }
    const have = invCats().find(c => c.name.toLowerCase() === n.toLowerCase());
    cat = have ? have.id : Store.newId();
    if (!have) await Store.set('inventoryMeta/categories', { list: [...invCats(), { id: cat, name: n }] });
  }
  const per = S.drafts['inv-per'] === 'other' ? invNum(S.drafts['inv-perother']) || 1 : Number(S.drafts['inv-per']) || 1;
  const data = { name, cat, qty: invNum(S.drafts['inv-qty']), min: invNum(S.drafts['inv-min']), price: invMoney(S.drafts['inv-price']), per,
    cond: INV_COND[S.drafts['inv-cond']] ? S.drafts['inv-cond'] : 'good', donated: S.drafts['inv-per'] !== 'other' && !!S.drafts['inv-don'], link: invUrl(S.drafts['inv-link']), note: String(S.drafts['inv-note'] || '').trim(), ...invStamp() };
  e.busy = true; e.err = ''; render();
  try {
    if (e.id) { const was = invAll().find(y => y.id === e.id); if (was && invCat(was) !== cat) data.order = invNextOrder(cat); await Store.set('inventory/' + e.id, data); } // (moved to another category: last there)
    else await Store.add('inventory', { ...data, created: Date.now(), order: invNextOrder(cat) }); // (new: last in its category)
    S.invEd = null; toast(e.id ? 'Saved.' : 'Added.');
  } catch (err) { e.busy = false; e.err = 'Couldn’t save: ' + err.message; }
  render();
}
function invSetQty(id, qty) {
  const x = invAll().find(y => y.id === id); if (!x) return;
  qty = Math.max(0, qty);
  if (qty === Number(x.qty || 0)) { render(); return; }
  Store.set('inventory/' + id, { qty, ...invStamp() }).catch(err => toast('Couldn’t save: ' + err.message));
}

/* ---------- Categories: rename, move up / down, delete (its items go to No category), add ---------- */
function invCatsModal() {
  const list = invCats();
  return `<div class="overlay" data-act="invCatsClose"><div class="modal small-modal inv-ed inv-cats" data-stop>
    <div class="modal-head"><h2>Categories</h2><button class="x big" data-act="invCatsClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <ul class="inv-cat-list">${list.map((c, i) => `<li>
        <input id="invc-${esc(c.id)}" class="inv-in" data-inv-cat="${esc(c.id)}" value="${esc(c.name)}" aria-label="Category name" autocomplete="off">
        <button class="inv-mv" data-act="invCatMove" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move up">↑</button>
        <button class="inv-mv" data-act="invCatMove" data-i="${i}" data-d="1" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>
        <button class="trash-btn" data-act="invCatDel" data-id="${esc(c.id)}" title="Delete" aria-label="Delete">${ICONS.trash}</button></li>`).join('')}</ul>
      <div class="inv-cat-add"><input id="invc-new" class="inv-in" data-draft="invc-new" data-inv-catadd="1" value="${esc(S.drafts['invc-new'] || '')}" placeholder="New category" aria-label="New category" autocomplete="off">
        <button class="btn small" data-act="invCatAdd">Add</button></div>
    </div>
  </div></div>`;
}
const invCatsSave = list => Store.set('inventoryMeta/categories', { list });
async function invCatAdd() {
  const n = String(S.drafts['invc-new'] || '').trim(); if (!n) return;
  if (invCats().some(c => c.name.toLowerCase() === n.toLowerCase())) { toast('You already have that one.'); return; }
  S.drafts['invc-new'] = '';
  await invCatsSave([...invCats(), { id: Store.newId(), name: n }]);
  setTimeout(() => { const el = document.getElementById('invc-new'); if (el) el.focus(); }, 0);
}

/* ---------- Copy reorder list / Export ---------- */
function invCopy() {
  const low = invLowList().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const text = low.map(x => { const each = invEach(x);
    return `${x.name}: have ${Number(x.qty || 0)} (reorder at ${Number(x.min)})${each != null ? ' · about ' + money(each) + ' each' : ''}${x.note ? ' · ' + x.note : ''}${x.link ? '\n  ' + invUrl(x.link) : ''}`; }).join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
    .then(() => toast(`Copied ${low.length} ${low.length === 1 ? 'item' : 'items'}.`), () => toast('Couldn’t copy. Try again.'));
}
// A spreadsheet (CSV) of everything on hand today: by category, with what one costs and the total value, and the grand total.
function invExport() {
  const cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }; // (a leading = + - @ can't run as a formula)
  const order = [...invCats().map(c => c.id), ''], rows = [['Category', 'Item', 'On hand', 'Cost', 'For', 'Each', 'Total value', 'Donated', 'Condition', 'Reorder at', 'Link', 'Notes', 'Last updated']];
  let sum = 0, given = 0;
  invAll().slice().sort((a, b) => order.indexOf(invCat(a)) - order.indexOf(invCat(b)) || String(a.name).localeCompare(String(b.name))).forEach(x => {
    const each = invEach(x), qty = Number(x.qty || 0), val = each != null ? each * qty : null; if (val != null) { sum += val; if (x.donated) given += val; }
    const price = Number(x.price) > 0 ? Number(x.price) : each, per = Number(x.price) > 0 && Number(x.per) > 1 ? Number(x.per) : 1;
    rows.push([invCatName(invCat(x)) || 'No category', x.name, qty, price != null ? price.toFixed(2) : '', price != null ? per : '', each != null ? each.toFixed(2) : '', val != null ? val.toFixed(2) : '', x.donated ? 'Yes' : '',
      INV_COND[invCond(x)], Number(x.min) > 0 ? Number(x.min) : '', x.link || '', x.note || '', x.updatedAt ? new Date(x.updatedAt).toLocaleDateString('en-US') + (x.updatedBy ? ' (' + x.updatedBy + ')' : '') : '']);
  });
  rows.push([], ['', 'Total value', '', '', '', '', sum.toFixed(2)], ['', 'Purchased value', '', '', '', '', (sum - given).toFixed(2)],
    ['', 'Donated value', '', '', '', '', given.toFixed(2)], ['', 'As of ' + new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })]);
  const blob = new Blob([rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `Elevate EMS Inventory ${todayIso()}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- Order inside a category (drag) ---------- */
const invSort = (a, b) => { const oa = Number.isFinite(a.order) ? a.order : Infinity, ob = Number.isFinite(b.order) ? b.order : Infinity;
  return oa - ob || String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }); };
const invNextOrder = cat => { const os = invAll().filter(x => invCat(x) === cat && Number.isFinite(x.order)).map(x => x.order);
  return os.length ? Math.max(...os) + 1 : invAll().filter(x => invCat(x) === cat).length; };
// Mac: press on a row (not its name, Buy, − / + or count) and drag. Phone: press and hold ~½ s, then drag (so scrolling
// still scrolls). The row moves in place while you drag; letting go saves the new order for that category.
let invDrag = null, invDragJustEnded = 0;
const INV_NO_DRAG = 'button, a, input, select, textarea';
document.addEventListener('pointerdown', e => {
  const row = e.target.closest && e.target.closest('.inv-sortable > .inv-row');
  if (!row || e.button > 0 || (e.pointerType !== 'touch' && e.target.closest(INV_NO_DRAG))) return;
  const d = invDrag = { row, list: row.parentElement, id: row.dataset.invId, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === 'touch', timer: 0 };
  if (d.touch) d.timer = setTimeout(() => { if (invDrag === d) invDragStart(d); }, 450);
});
function invDragStart(d) {
  d.on = true; S.dragging = true; // (no redraws mid-drag: app.js render)
  d.row.classList.add('inv-dragging'); d.list.classList.add('inv-sorting');
  if (d.touch && navigator.vibrate) try { navigator.vibrate(10); } catch {}
}
document.addEventListener('pointermove', e => {
  const d = invDrag; if (!d) return;
  if (!d.on) {
    const far = Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > (d.touch ? 10 : 5);
    if (d.touch) { if (far) { clearTimeout(d.timer); invDrag = null; } return; } // (moved before the hold: it's a scroll)
    if (!far) return;
    invDragStart(d);
  }
  e.preventDefault();
  const rows = [...d.list.children].filter(r => r !== d.row);
  const before = rows.find(r => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
  if (before) { if (d.row.nextElementSibling !== before) d.list.insertBefore(d.row, before); }
  else if (d.list.lastElementChild !== d.row) d.list.appendChild(d.row);
}, { passive: false });
// (a phone: once the hold has picked a row up, the page doesn't scroll under your finger)
document.addEventListener('touchmove', e => { if (invDrag && invDrag.on) e.preventDefault(); }, { passive: false });
function invDragEnd() {
  const d = invDrag; invDrag = null; if (!d) return;
  clearTimeout(d.timer);
  if (!d.on) return;
  invDragJustEnded = Date.now();
  d.row.classList.remove('inv-dragging'); d.list.classList.remove('inv-sorting'); S.dragging = false;
  const ids = [...d.list.children].map(r => r.dataset.invId), stamp = invStamp();
  ids.forEach((id, i) => { const x = invAll().find(y => y.id === id); if (x && x.order !== i) { x.order = i; Store.set('inventory/' + id, { order: i, ...(id === d.id ? stamp : {}) }).catch(err => toast('Couldn’t save the order: ' + err.message)); } });
  render();
}
document.addEventListener('pointerup', invDragEnd);
document.addEventListener('pointercancel', invDragEnd);
// (letting go over the name mustn't also open it)
document.addEventListener('click', e => { if (Date.now() - invDragJustEnded < 300 && e.target.closest && e.target.closest('.inv-row')) { e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener('contextmenu', e => { if (invDrag && invDrag.touch) e.preventDefault(); }); // (no long-press menu while holding a row)

/* ---------- Hooks (app.js) ---------- */
async function invAct(a, el) {
  const d = (el && el.dataset) || {};
  switch (a) {
    case 'invOpen': if (S.view !== 'inventory') S.prevView = S.view; S.view = 'inventory'; pref('view', 'inventory'); render(); window.scrollTo(0, 0); return true;
    case 'invFold': { const f = invFolded(); f.has(d.k) ? f.delete(d.k) : f.add(d.k); pref('invFold', [...f].join(',')); render(); return true; }
    case 'invNew': invOpenEd(null); return true;
    case 'invEdit': { const x = invAll().find(y => y.id === d.id); if (x) invOpenEd(x); return true; }
    case 'invDon': S.drafts['inv-don'] = !!el.checked; render(); return true;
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
    case 'invExport': invExport(); return true;
    case 'invCatsOpen': S.invCatsOpen = true; S.drafts['invc-new'] = ''; render(); return true;
    case 'invCatsClose': S.invCatsOpen = false; render(); return true;
    case 'invCatAdd': await invCatAdd(); return true;
    case 'invCatMove': {
      const list = invCats().slice(), i = Number(d.i), j = i + Number(d.d);
      if (j < 0 || j >= list.length) return true;
      [list[i], list[j]] = [list[j], list[i]]; await invCatsSave(list); return true;
    }
    case 'invCatDel': {
      const c = invCats().find(y => y.id === d.id); if (!c) return true;
      const n = invAll().filter(x => invCat(x) === c.id).length;
      if (!confirm(`Delete the category “${c.name}”?${n ? ` Its ${n} ${n === 1 ? 'item moves' : 'items move'} to No category (nothing is deleted).` : ''}`)) return true;
      await invCatsSave(invCats().filter(y => y.id !== c.id));
      if (S.invCatPick === c.id) S.invCatPick = '';
      return true; // (its items show under No category on their own: invCat checks the category still exists)
    }
  }
  return false;
}
// Typing: the search box filters as you type; dropdowns that change the window; counts and category names save when you leave them.
function invInput(t) {
  if (t.dataset.inv === 'q') { S.drafts['inv-q'] = t.value; render(); return true; }
  if (t.dataset.invSel === 'pick') { S.invCatPick = t.value; render(); return true; }
  if (t.dataset.invSel === 'cond') { S.invCondPick = t.value; render(); return true; }
  if (t.dataset.invSel === 'cat' || t.dataset.invSel === 'per') {
    const was = S.drafts[t.dataset.draft]; S.drafts[t.dataset.draft] = t.value;
    if (t.dataset.invSel === 'per' && t.value === 'other') S.drafts['inv-don'] = false;
    if (was !== t.value) { render(); const f = t.value === '__new' ? 'inv-newcat' : t.value === 'other' ? 'inv-perother' : ''; if (f) setTimeout(() => { const el = document.getElementById(f); if (el) el.focus(); }, 0); }
    return true;
  }
  if (t.dataset.invQty || t.dataset.invCat) return true;
  return false;
}
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset) return;
  if (t.dataset.invQty) invSetQty(t.dataset.invQty, invNum(t.value));
  if (t.dataset.invCat) { const n = t.value.trim(), list = invCats().map(c => c.id === t.dataset.invCat ? { ...c, name: n || c.name } : c); invCatsSave(list); }
});
document.addEventListener('keydown', e => {
  const t = e.target; if (e.key !== 'Enter' || !t.dataset) return;
  if (t.dataset.invQty || t.dataset.invCat) { e.preventDefault(); t.blur(); }
  else if (t.dataset.invCatadd) { e.preventDefault(); invCatAdd(); }
});
// Enter in a typing box of the Add / Edit window saves the item (like Save); dropdowns are left alone.
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key !== 'Enter' || e.isComposing || !S.invEd || S.invEd.busy || !t || t.tagName !== 'INPUT' || !t.closest('.inv-ed') || t.closest('.inv-cats')) return;
  e.preventDefault(); e.stopPropagation();
  if (t.dataset.draft) S.drafts[t.dataset.draft] = t.value; // (what's in the box right now)
  invSave();
}, true);
function invEscape() {
  if (S.invEd) { if (!S.invEd.busy) S.invEd = null; return true; }
  if (S.invCatsOpen) { S.invCatsOpen = false; return true; }
  return false;
}

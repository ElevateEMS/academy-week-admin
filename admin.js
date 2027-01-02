/* Admin page (header → logo or Admin): the business side, not tied to a cohort. Shared by Bella and Nick.
   Firestore:
     meta/admin        { info: { started, insurance, phone, portal, website }, links: [{ id, name, url }] }
     adminTodos/{id}   { text, done, created, doneAt }
     adminDates/{id}   { date (YYYY-MM-DD), text, created }
     adminNotes/{id}   { text, color, created, order, remind (YYYY-MM-DD or '') }   (sticky notes; remind → Morning Email)
   Info Requests (website inquiries → reply drafts) live in the Admin Apps Script, not Firebase:
   listInquiries / checkInquiries / saveInquirySettings (sheets.js).
   Quick Links and the portal/website open in a big panel inside the app (nearly the whole window),
   with "Open in Chrome ↗". */

const NOTE_COLORS = ['yellow', 'blush', 'sage', 'blue', 'paper'];
// Sticky notes: Bella and Nick's Bulletin, or a helper's own (helper.js: helpers/{email}/stickies).
const notesCol = () => amHelper() ? hp('stickies') : 'adminNotes';
const PENDING_TAG = ' <span class="pending-tag" title="Saved on this device; it goes to the Google Sheet when you’re back online">⏳ waiting to sync</span>';
const ARROW = '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5c0 .8-.7 1.5-1.5 1.5h-11c-.8 0-1.5-.7-1.5-1.5v-11C4 6.7 4.7 6 5.5 6H10"/></svg>';

function adminWatch() {
  return [
    Store.watch('meta/admin', d => { S.admin = d || {}; render(); }),
    Store.watch('adminTodos', list => { S.adminTodos = list; render(); tdLinkDone(); tdCleanup(); finCloseSeed(); }),
    Store.watch('adminDates', list => { S.adminDates = list; render(); }),
    Store.watch('adminNotes', list => { S.adminNotes = list; render(); }),
    Store.watch('reports', list => { S.reports = list; render(); }), // (Problem Reports from the Student Portal: rpCard)
    ...dcWatch(), // (Discounts: Bella + Nick only)
  ];
}
const adminInfo = () => ({ ...DEFAULTS.adminInfo, ...((S.admin && S.admin.info) || {}) });
const adminLinks = () => ((S.admin && S.admin.links) || DEFAULTS.adminLinks).filter(l => l.id !== 'payroll'); // (Payroll moved to the Staff page's To Pay card)
const fullUrl = u => { u = String(u || '').trim(); return !u || /^https?:\/\//i.test(u) ? u : 'https://' + u; };

// Left: Business Info over Changes for Future Classes; middle: Inquiries; right: the Bulletin (To Do card + sticky notes).
// (Key Dates came off the page Oct 26, 2026: adminDatesBox is kept but not shown; dates you added stay saved.)
function adminView() {
  const b = (act, label, icon, attrs = '') => `<button class="ph-nav-btn" data-act="${act}" ${attrs}><span class="ph-nav-ic">${icon}</span><span>${label}</span></button>`;
  return `<div class="admin-ph-nav on-phone-flex">${b('twOpen', 'Time', STOPWATCH_ICON, twLive() ? 'data-run="1"' : '')}${b('view', 'Test Bank', ICONS.testbank, 'data-v="testbank"')}${b('view', 'Staff', ICONS.staff, 'data-v="staff"')}${b('view', 'Inventory', INV_ICON + (invLowList().length ? `<span class="inv-badge">${invLowList().length}</span>` : ''), 'data-v="inventory"')}${b('phLinksOpen', 'Links', LINK_ICONS.link || PH_LINK_ICON)}</div>
  <div class="board admin-board">
    <div class="board-col">${adminInfoBox()}${adminChangesBox()}</div>
    <div class="board-col">${adminInquiryBox()}${adminPartnersBox()}${adminDiscountsBox()}</div>
    <div class="board-col">${adminNotesBox()}</div>
  </div>`;
}
const adminHead = (title, extra = '') => `<div class="box-head admin-head"><h2>${title}</h2>${extra ? `<span class="head-actions">${extra}</span>` : ''}</div>`;

/* ---------- Business Info ---------- */
// "May 1, 2024 · 2 yrs 5 mos in business"
function inBusiness(iso) {
  const a = parseIso(iso), b = new Date();
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) m--;
  if (m < 0) return '';
  const y = Math.floor(m / 12), mo = m % 12;
  const parts = [y ? y + (y === 1 ? ' yr' : ' yrs') : '', mo ? mo + (mo === 1 ? ' mo' : ' mos') : ''].filter(Boolean);
  return parts.length ? parts.join(' ') + ' in business' : 'just started';
}
// Business Info fields: [label in the box, label in the edit window, input type, placeholder].
// Plus any you add yourself (meta/admin.custom: [{ id, label, value }], keyed 'c:' + id in the order).
// Their order is yours to set (drag the grip in the edit window); saved as meta/admin.infoOrder.
const INFO_FIELDS = {
  started: ['Started', 'Business start date', 'date', ''],
  phone: ['Phone', 'Business phone', 'tel', '(804) 555-0100'],
  website: ['Website', 'Website link', 'url', 'www.elevateemsacademy.com'],
  portal: ['Student Portal', 'Student Portal link', 'url', 'student.elevateemsacademy.com'],
  insurance: ['Insurance', 'Insurance company', 'text', ''],
  address: ['Address', 'Business address', 'text', 'Street, city, state ZIP'],
  ein: ['EIN', 'EIN', 'text', '12-3456789'],
};
const infoCustom = () => (S.admin && S.admin.custom) || [];
function infoOrder() {
  const keys = [...Object.keys(INFO_FIELDS), ...infoCustom().map(c => 'c:' + c.id)];
  const saved = ((S.admin && S.admin.infoOrder) || []).filter(k => keys.includes(k));
  return [...saved, ...keys.filter(k => !saved.includes(k))];
}
function adminInfoBox() {
  const i = adminInfo();
  const none = '<span class="tbd">Not added</span>';
  const row = (label, val) => `<div class="info-row"><span>${label}</span><b>${val}</b></div>`;
  const site = (name, url) => url ? `<button class="link-btn" data-act="adminOpenUrl" data-name="${esc(name)}" data-url="${esc(fullUrl(url))}">${esc(url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</button>` : none;
  const val = {
    started: isIsoDate(i.started) ? `${esc(longDate(i.started))}<span class="muted small info-sub">${inBusiness(i.started)}</span>` : none,
    phone: i.phone ? `<a href="tel:${esc(i.phone.replace(/[^\d+]/g, ''))}">${esc(i.phone)}</a>` : none,
    website: site('Website', i.website),
    portal: site('Student Portal', i.portal),
    insurance: i.insurance ? esc(i.insurance) : none,
    address: i.address ? esc(i.address) : none,
    ein: i.ein ? esc(i.ein) : none,
  };
  const custom = Object.fromEntries(infoCustom().map(c => [c.id, c]));
  const rowFor = k => {
    if (INFO_FIELDS[k]) return row(INFO_FIELDS[k][0], val[k]);
    const c = custom[k.slice(2)], v = String(c.value || '');
    return row(esc(c.label), !v ? none : /^(https?:\/\/|www\.)\S+$/i.test(v) ? site(c.label, v) : esc(v)); // a link opens in the panel
  };
  // Phones: folded to its title until tapped (remembered on this device); desktop always shows it all.
  const folded = pref('infoFold') !== 'open';
  return `<section class="box shaded admin-info ${folded ? 'ph-folded' : ''}">
    ${adminHead(`<button class="info-fold on-phone" data-act="infoFold" aria-expanded="${!folded}"><span class="inq-caret">${folded ? '▸' : '▾'}</span></button>Business Info`, `<button class="eye" data-act="adminInfoOpen" title="Edit business info" aria-label="Edit business info">${ICONS.pencil}</button>`)}
    <div class="info-rows">${infoOrder().map(rowFor).join('')}</div>
  </section>`;
}
function adminInfoModal() {
  const f = k => {
    if (k.startsWith('c:')) { // one you added: its own name and what it says, and a × to take it out
      const id = k.slice(2), lk = 'aic-label-' + id, vk = 'aic-value-' + id;
      return `<div class="ai-row ai-custom" data-k="${k}"><span class="ai-grip" data-aigrip title="Drag to reorder" aria-label="Drag to reorder">${ICONS.grip}</span>
        <div class="field">
          <input id="${lk}" data-draft="${lk}" class="ai-name" value="${esc(S.drafts[lk] ?? '')}" placeholder="Name it (e.g. OEMS program #)" aria-label="Field name" autocomplete="off">
          <input id="${vk}" data-draft="${vk}" value="${esc(S.drafts[vk] ?? '')}" placeholder="What it says" aria-label="Field value" autocomplete="off">
        </div>
        <button class="x" data-act="aiCustomDel" data-id="${esc(id)}" title="Remove this field" aria-label="Remove this field">×</button></div>`;
    }
    const [, label, type, ph] = INFO_FIELDS[k];
    const field = type === 'date' // the app's own calendar (cream), not the browser's
      ? `<div class="field">${label}<span class="ai-date">${datePicker('ai-' + k, { optional: true, title: label })}</span></div>`
      : `<label class="field">${label}<input id="ai-${k}" type="${type}" data-draft="ai-${k}" value="${esc(S.drafts['ai-' + k] ?? '')}" placeholder="${ph}" autocomplete="off"></label>`;
    return `<div class="ai-row" data-k="${k}"><span class="ai-grip" data-aigrip title="Drag to reorder" aria-label="Drag to reorder">${ICONS.grip}</span>${field}</div>`; };
  return `<div class="overlay" data-act="adminInfoClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Business Info</h2><button class="x big" data-act="adminInfoClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <p class="muted small ai-hint">Drag the grip to change the order.</p>
      <div class="ai-list">${S.adminOrderDraft.map(f).join('')}</div>
      <button class="btn small" data-act="aiCustomAdd">+ Add a field</button>
    </div>
    <div class="modal-foot"><button class="btn primary" data-act="adminInfoSave">Save</button></div>
  </div></div>`;
}

/* ---------- Quick Links ---------- */
// Quick Links: icon buttons in the header (Admin page only), left of the gear. Each link has an icon
// (LINK_ICONS); a new one without one shows its first letter. Edited from Setup → Quick Links.
const PH_LINK_ICON = '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>';
const LINK_ICONS = {
  dollar: '<svg viewBox="0 0 24 24"><path d="M12 3v18"/><path d="M16.5 7.5c-.6-1.4-2.3-2.3-4.5-2.3-2.6 0-4.4 1.3-4.4 3.2 0 4.4 9.1 2.3 9.1 6.9 0 2-1.9 3.4-4.7 3.4-2.4 0-4.2-1-4.8-2.6"/></svg>',
  paycheck: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h5M6 14h3"/><path d="M17 9.2v5.6M18.6 10.2c-.3-.6-.9-1-1.7-1-1 0-1.6.5-1.6 1.2 0 1.6 3.4.9 3.4 2.6 0 .7-.7 1.3-1.8 1.3-.9 0-1.6-.4-1.8-1"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7.5 2.8v5.6c0 4.6-3.1 8.4-7.5 9.6-4.4-1.2-7.5-5-7.5-9.6V5.8z"/><path d="M8.7 12.2l2.3 2.3 4.4-4.8"/></svg>',
  box: '<svg viewBox="0 0 24 24"><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></svg>',
  calendar: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3.5 7.5c0-1.1.9-2 2-2H10l2 2.5h6.5c1.1 0 2 .9 2 2v7.5c0 1.1-.9 2-2 2h-13c-1.1 0-2-.9-2-2z"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M7 16v-5M12 16V7M17 16v-8"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4M9 12h6M9 15.5h6"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5z"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5.5" width="17" height="13" rx="2.2"/><path d="M4 7l8 6 8-6"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><path d="M6.5 3.8l2.6-.3 1.5 4-1.9 1.4a11 11 0 0 0 6.4 6.4l1.4-1.9 4 1.5-.3 2.6c-.1 1-1 1.8-2 1.7C10.6 18.8 5.2 13.4 4.8 5.8c-.1-1 .7-1.9 1.7-2z"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  // An open book (JB Learning) and the Star of Life (VAOEMS).
  book: '<svg viewBox="0 0 24 24"><path d="M12 6.5c-1.8-1.4-4.6-2-8-1.8v12.8c3.4-.2 6.2.4 8 1.8 1.8-1.4 4.6-2 8-1.8V4.7c-3.4-.2-6.2.4-8 1.8z"/><path d="M12 6.5v12.8"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M10.2 3h3.6v5.9l5.1-2.95 1.8 3.1L15.6 12l5.1 2.95-1.8 3.1-5.1-2.95V21h-3.6v-5.9l-5.1 2.95-1.8-3.1L8.4 12 3.3 9.05l1.8-3.1 5.1 2.95z"/><path d="M12 7.5v9"/></svg>',
};
const DEFAULT_LINK_ICON = { certkeeper: 'shield', finances: 'dollar', payroll: 'paycheck' };
const linkIcon = l => LINK_ICONS[l.icon || DEFAULT_LINK_ICON[l.id]] || `<span class="ql-letter">${esc((l.name || '?').trim().charAt(0).toUpperCase())}</span>`;
// One Links button (Mac): a menu under it with Quick Log and the quick links (the phone has the same list: the Links tile).
function adminHeaderLinks() {
  const row = (act, label, icon, attrs = '') => `<button class="menu-item hl-item" data-act="${act}" ${attrs}><span class="hl-ic">${icon || ''}</span><span>${label}</span></button>`;
  return `<div class="menu-wrap hl-wrap"><button class="icon-btn ${S.hlOpen ? 'on' : ''}" data-act="hlToggle" title="Links" aria-label="Links" aria-expanded="${!!S.hlOpen}">${PH_LINK_ICON}</button>
      ${S.hlOpen ? `<div class="menu hl-menu" data-stop>${row('qlOpen', 'Quick Log', RECEIPT_ICON)}${adminLinks().map(l => row('adminOpen', esc(l.name), linkIcon(l), `data-id="${esc(l.id)}"`)).join('')}</div>` : ''}</div>`
    + invHeaderBtn() // (Inventory, next to Links: inventory.js)
    + '<span class="head-div ql-div" aria-hidden="true"></span>';
}

/* ---------- Quick Log: an expense or income into "<year> Expenses" / "<year> Income" in $ Finances ----------
   (Admin header button, and quicklog.html.) Expense is picked to start. */
// Date (today unless you change it), category (that tab's own dropdown, read from the sheet), amount, notes, and a
// receipt photo if you have one (saved in Finances → "<year> receipts"; the row's Notes link to it).
const CASH_ICON = '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M12 8.4v7.2"/><path d="M14 10.1c-.3-.6-1-1-2-1-1.1 0-1.9.6-1.9 1.4 0 1.9 4 1 4 2.9 0 .8-.8 1.4-2.1 1.4-1 0-1.8-.4-2.1-1.1"/><path d="M5.5 9v0M18.5 15v0"/></svg>';
const RECEIPT_ICON = '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4L6 21z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/></svg>';
const qlKind = () => S.drafts['ql-kind'] === 'Income' ? 'Income' : 'Expenses';
// The tab name + link from last time on this device (so "Open 2026 Expenses" is there right away, not popping in
// once the sheet answers); only while it's the same year as the date picked.
function qlSavedTab(kind) {
  const t = keepCopy('qlTab-' + kind) || {}, year = String(S.drafts['ql-date'] || todayIso()).slice(0, 4);
  return t.tab && String(t.tab).slice(0, 4) === year ? { tab: t.tab, url: t.url || '' } : { tab: '', url: '' };
}
function qlStart() {
  S.drafts['ql-kind'] = 'Expenses'; S.drafts['ql-date'] = todayIso();
  S.ql = { cats: keepCopy('qlCats-Expenses') || [], ...qlSavedTab('Expenses'), loading: true, busy: false, err: '', photo: null, done: '' };
  S.drafts['ql-date'] = todayIso(); S.drafts['ql-cat'] = ''; S.drafts['ql-amount'] = ''; S.drafts['ql-notes'] = '';
  setTimeout(qlLoad, 0); // (qlShell calls this while drawing the page)
}
async function qlLoad() {
  const q = S.ql; if (!q) return;
  q.loading = true;
  const kind = qlKind();
  try {
    const r = await Sheets.financeInfo(S.drafts['ql-date'] || todayIso(), kind);
    if (kind !== qlKind() || S.ql !== q) return; // (switched while it loaded)
    q.cats = r.categories || []; q.tab = r.tab; q.url = r.url || ''; q.err = ''; keepCopy('qlCats-' + kind, q.cats);
    keepCopy('qlTab-' + kind, { tab: q.tab, url: q.url });
  }
  catch (e) { if (!e.offline) q.err = e.message; } // (offline: the categories from last time)
  q.loading = false; render();
}
function qlForm() {
  const q = S.ql, v = k => esc(S.drafts['ql-' + k] ?? '');
  const cats = [...new Set([...q.cats, S.drafts['ql-cat']].filter(Boolean))];
  const kind = qlKind(), miles = /mileage/i.test(S.drafts['ql-cat'] || ''); // (Mileage: a number of miles, not $; the sheet does the math)
  const pick = (k, label, icon) => `<button class="ql-k ${kind === k ? 'on' : ''}" data-act="qlKind" data-k="${k}" aria-pressed="${kind === k}">${icon}<span>${label}</span></button>`;
  return `<div class="ql-kind" role="group" aria-label="Expense or income">${pick('Expenses', 'Expense', RECEIPT_ICON)}${pick('Income', 'Income', CASH_ICON)}</div>
    ${q.err ? `<p class="em-note">${esc(q.err)}</p>` : ''}
    ${q.done ? `<p class="ql-done">✓ ${esc(q.done)}</p>` : ''}
    <div class="inq-fields two">
      <div class="field">Date<span class="ai-date">${datePicker('ql-date', { title: 'Date of the expense' })}</span></div>
      <label class="field">${miles ? 'Miles' : 'Amount'}<span class="ql-amount ${miles ? 'miles' : ''}">${miles ? '' : '<i>$</i>'}<input id="ql-amount" data-draft="ql-amount" value="${v('amount')}" inputmode="decimal" placeholder="${miles ? '0' : '0.00'}" autocomplete="off"></span></label>
    </div>
    <label class="field">Category<select id="ql-cat" data-draft="ql-cat"><option value="">${q.loading && !cats.length ? 'Loading…' : 'Pick a category'}</option>${cats.map(c => `<option ${S.drafts['ql-cat'] === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <label class="field">Notes<input id="ql-notes" data-draft="ql-notes" value="${v('notes')}" placeholder="${kind === 'Income' ? 'Who and what for, e.g. Beeson - deposit' : miles ? 'Where to, e.g. ODEMSA round trip' : 'What it was, e.g. Amazon folders x10'}" autocomplete="off"></label>
    <div class="field"><span>${kind === 'Income' ? 'Photo' : 'Receipt'} (optional)</span>
      ${q.photo ? `<div class="ql-photo">${q.photo.preview ? `<img src="${q.photo.preview}" alt="Receipt">` : `<span class="muted small">${esc(q.photo.name)}</span>`}
          <button class="link" data-act="qlPhotoClear">Remove</button></div>`
        : `<label class="btn ql-pick">${RECEIPT_ICON}<span>Add a photo</span><input id="ql-file" type="file" accept="image/*,application/pdf" hidden></label>`}</div>`;
}
function qlModal() {
  const q = S.ql;
  return `<div class="overlay" data-act="qlClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Quick Log</h2><button class="x big" data-act="qlClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">${qlForm()}</div>
    <div class="modal-foot"><span class="muted small">${q.tab ? 'Adds a row to ' + esc(q.tab) : ''}${q.url ? ` · <a class="link" href="${esc(q.url)}" target="_blank" rel="noopener">Open ${esc(q.tab)} ↗</a>` : ''}</span>
      <button class="btn primary" data-act="qlSave" ${q.busy ? 'disabled' : ''}>${q.busy ? 'Saving…' : qlKind() === 'Income' ? 'Add income' : 'Add expense'}</button></div>
  </div></div>`;
}
// quicklog.html (phone shortcut): just the Quick Log.
function qlShell() {
  if (!S.ql) qlStart();
  const q = S.ql;
  // (the title down to the Open button sit in the middle of the screen; the two small links stay at the bottom)
  return `<main class="calls-wrap ql-wrap">${offlineBar()}<div class="ql-body"><header class="calls-top"><img src="logo.png" alt=""><h1>Quick Log</h1></header>${qlForm()}
    <button class="btn primary wide ql-save" data-act="qlSave" ${q.busy ? 'disabled' : ''}>${q.busy ? 'Saving…' : qlKind() === 'Income' ? 'Add income' : 'Add expense'}</button>
    ${q.tab ? `<p class="muted small ql-tab">Adds a row to ${esc(q.tab)} in $ Finances.</p>` : ''}
    ${q.url ? `<a class="btn ql-open" href="${esc(q.url)}" target="_blank" rel="noopener" data-chrome>Open ${esc(q.tab)} ↗</a>` : ''}</div>
    <p class="calls-foot"><a href="./" class="link">Open the full app</a> · <button class="link" data-act="signout">Sign out</button></p></main>`;
}
// A photo: made smaller (longest side 1600px, JPEG) so it uploads quickly; a PDF (or one the browser can't draw) goes as it is.
function qlReadFile(file) {
  const asData = f => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => bad(r.error); r.readAsDataURL(f); });
  if (!/^image\//.test(file.type) || /heic|heif/i.test(file.type)) return asData(file).then(url => ({ url, type: file.type || 'application/octet-stream', preview: /^image\/(jpe?g|png|gif|webp)$/.test(file.type) ? url : '' }));
  return asData(file).then(url => new Promise(ok => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const small = c.toDataURL('image/jpeg', 0.82); ok({ url: small, type: 'image/jpeg', preview: small });
    };
    img.onerror = () => ok({ url, type: file.type, preview: '' });
    img.src = url;
  }));
}
function linksEdModal() {
  const list = S.linksDraft;
  return `<div class="overlay" data-act="linksEdClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Links</h2><button class="x big" data-act="linksEdClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <p class="muted small">The icons at the top of the Admin page. Each opens inside the app (with Open in Chrome there too). Drag the grip to reorder; click an icon to change it.</p>
      <div class="lk-list">${list.map((l, i) => `<div class="lk-row" data-i="${i}">
        <span class="ai-grip lk-grip" data-lkgrip title="Drag to reorder" aria-label="Drag to reorder">${ICONS.grip}</span>
        <button type="button" class="icon-btn lk-ic ${S.lkPick === i ? 'on' : ''}" data-act="lkPick" data-i="${i}" title="Change icon" aria-label="Change icon">${linkIcon(l)}</button>
        <input id="lk-${i}-name" data-lk="${i}:name" value="${esc(l.name)}" placeholder="Name" autocomplete="off">
        <input id="lk-${i}-url" data-lk="${i}:url" value="${esc(l.url)}" placeholder="Link" autocomplete="off">
        <button class="x" data-act="lkDel" data-i="${i}" aria-label="Remove ${esc(l.name)}">×</button>
        ${S.lkPick === i ? `<div class="lk-icons">${Object.keys(LINK_ICONS).map(k => `<button type="button" class="icon-btn ${l.icon === k ? 'on' : ''}" data-act="lkIcon" data-i="${i}" data-k="${k}" title="${k}">${LINK_ICONS[k]}</button>`).join('')}
          <button type="button" class="icon-btn" data-act="lkIcon" data-i="${i}" data-k="" title="First letter"><span class="ql-letter">${esc((l.name || '?').charAt(0).toUpperCase())}</span></button></div>` : ''}
      </div>`).join('') || '<p class="empty">No links yet.</p>'}</div>
      <button class="btn small" data-act="lkAdd">+ Add a link</button>
    </div>
    <div class="modal-foot"><button class="btn primary" data-act="lkSave">Save</button></div>
  </div></div>`;
}
// Every link that would open a new Chrome tab (Docs, Sheets, the instructor link, to-do links…) opens in this panel
// instead, with "Open in Chrome ↗" there. Google Meet (it needs the camera), Drive folders (Google won't
// show them in a panel: "you need access"), Google Ads and links marked data-chrome still go straight to Chrome,
// and so does ⌘/Ctrl-click.
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[target="_blank"][href]');
  if (!a || a.hasAttribute('data-chrome') || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const url = a.href;
  if (!/^https?:/i.test(url) || inChrome(url)) return;
  e.preventDefault();
  const name = a.dataset.name || a.textContent.replace(/↗/g, '').trim() || 'Link';
  S.adminPanel = { name, url }; render();
});
function openPanel(name, url) { // a Drive folder or Meet goes to Chrome instead (see above)
  if (inChrome(url)) { window.open(url, '_blank', 'noopener'); return; }
  S.adminPanel = { name, url }; render();
}
// Sites that won't show inside the panel: Meet, Drive folders, Google Ads (it only allows itself), the Squarespace website (it says "same site only"),
// JB Learning and the VAOEMS portal (both need their own sign-in in Chrome). The Student Portal and Docs/Sheets are fine in the panel.
const inChrome = url => /\/\/meet\.google\.com\//i.test(url) || /\/\/drive\.google\.com\/(drive\/)?(u\/\d+\/)?folders\//i.test(url)
  || /\/\/ads\.google\.com(\/|$|\?)/i.test(url)
  || /\/\/(www\.)?elevateemsacademy\.com(\/|$)/i.test(url)
  || /\/\/([a-z0-9-]+\.)*jblearning\.com(\/|$)/i.test(url) || /\/\/vdhems\.vdh\.virginia\.gov(\/|$)/i.test(url);
// The panel lives outside #app, drawn only when it opens or changes: the page redraws a lot (the Staff page several
// times while its data comes in), and redrawing an iframe reloads the sheet inside it.
function syncAdminPanel() {
  let root = document.getElementById('panelRoot');
  if (!root) { root = document.createElement('div'); root.id = 'panelRoot'; document.body.appendChild(root); }
  const p = S.adminPanel, key = p ? p.name + '|' + p.url : '';
  if (root.dataset.key === key) return;
  root.dataset.key = key; root.innerHTML = p ? adminPanel() : '';
}
function adminPanel() {
  const p = S.adminPanel;
  return `<div class="overlay" data-act="adminPanelClose"><div class="modal pdf admin-panel" data-stop>
    <div class="modal-head"><h2>${esc(p.name)}</h2><span class="panel-actions">
      <a class="btn small" href="${esc(p.chrome || p.url)}" target="_blank" rel="noopener" data-chrome data-act="adminPanelClose">Open in Chrome ↗</a>
      <button class="x big" data-act="adminPanelClose" aria-label="Close">×</button></span></div>
    <iframe src="${esc(p.url)}" title="${esc(p.name)}" allow="clipboard-read; clipboard-write"></iframe>
  </div></div>`;
}

/* ---------- To Do (the card at the top of the Bulletin) ----------
   adminTodos/{id} also has: due (yyyy-MM-dd), note, links [{ name, url }], who ('bella' | 'nick' | 'both'; none = both),
   repeat { n, unit: 'day' | 'week' | 'month', day (month: day of the month) } or null, snooze (yyyy-MM-dd or '').
   A repeating item keeps its schedule: ticking it moves `due` to the next date on that schedule after today (it never
   goes to the done list). Snooze moves it just this once: it shows on the snooze date instead of `due`.
   The Morning Email lists them (by who) with their links and a Done link: ?todoDone=<id>&on=<date> ticks it here. */
const TD_SOON = 2; // days ahead an item counts as coming up now (same as the Morning Email's heads-up)
const GOOGLE_ADS_ACCOUNT = 'elevateemsacademy@gmail.com'; // Google Ads opens in this Google account
const tdWhen = t => isIsoDate(t.snooze) ? t.snooze : isIsoDate(t.due) ? t.due : '';
const tdWho = t => t.who === 'bella' || t.who === 'nick' ? t.who : 'both';
// A to-do's link: Google Ads gets ?authuser= so it opens in the business account even with other Google accounts signed in.
function tdUrl(u) {
  u = fullUrl(u);
  if (!/^https?:\/\/ads\.google\.com(\/|$|\?)/i.test(u) || /[?&]authuser=/i.test(u)) return u;
  return u + (u.includes('?') ? '&' : '?') + 'authuser=' + encodeURIComponent(GOOGLE_ADS_ACCOUNT);
}
const addMonthsKeep = (iso, n, day) => { // n months on, on `day` (or the month's last day if it's shorter)
  const d = parseIso(iso); d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day || parseIso(iso).getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return isoOf(d);
};
const tdStep = (iso, r) => r.unit === 'month' ? addMonthsKeep(iso, r.n, r.day) : addDays(iso, r.n * (r.unit === 'week' ? 7 : 1));
function tdNext(t) { // the next date on its schedule that's after today
  let d = tdStep(t.due, t.repeat);
  for (let i = 0; d <= todayIso() && i < 1000; i++) d = tdStep(d, t.repeat);
  return d;
}
// "every 2 weeks on Sunday", "every month on the 1st", "every 3 days"
function repLabel(r, due) {
  if (!r) return '';
  const every = r.n === 1 ? 'every ' + r.unit : `every ${r.n} ${r.unit}s`;
  if (!isIsoDate(due)) return every;
  if (r.unit === 'week') return every + ' on ' + parseIso(due).toLocaleDateString('en-US', { weekday: 'long' });
  if (r.unit === 'month') return every + ' on the ' + ordinal(r.day || parseIso(due).getDate());
  return every;
}
const repShort = r => !r ? '' : r.n === 1 ? { day: 'daily', week: 'weekly', month: 'monthly' }[r.unit] : `${r.n} ${{ day: 'days', week: 'wks', month: 'mos' }[r.unit]}`;
function tdChip(t) {
  const w = tdWhen(t); if (!w) return '';
  const days = Math.round((parseIso(w) - parseIso(todayIso())) / 864e5);
  const label = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 0 ? 'was ' + dueDay(w) : dueDay(w);
  return `<button class="due-chip ${days <= TD_SOON && days >= 0 ? 'soon' : ''} ${days < 0 ? 'late' : ''}" data-act="tdOpen" data-id="${t.id}" title="${isIsoDate(t.snooze) ? 'Snoozed to ' + dueDay(t.snooze) : 'Due date'}">${isIsoDate(t.snooze) ? '💤 ' : ''}${label}</button>`;
}
function tdLine(t) {
  const w = tdWhen(t), who = tdWho(t);
  const cls = t.done ? 'done' : w && w < todayIso() ? 'td-late' : w === todayIso() ? 'td-today' : '';
  // (not data-chrome: they open in the app's panel like other links; Google Ads, Meet, Drive folders… still go to Chrome, see inChrome)
  const links = (t.links || []).filter(l => l && l.url).map(l => `<a class="td-link" href="${esc(tdUrl(l.url))}" target="_blank" rel="noopener" data-name="${esc(l.name || 'Link')}">${esc(l.name || 'Link')} ↗</a>`).join('');
  // Like the Course To-Do: the repeat and due date (and × once done) float at the top right and the words flow around
  // them; the links get their own small row under the words (several of them don't fit beside the date).
  const right = `<span class="td-right">${t.repeat ? `<span class="td-rep" title="Repeats ${esc(repLabel(t.repeat, t.due))}">↻ ${repShort(t.repeat)}</span>` : ''}${t.done ? '' : tdChip(t)}${t.done ? `<button class="x" data-act="adminTodoDel" data-id="${t.id}" aria-label="Delete">×</button>` : ''}</span>`;
  return `<li class="td-line td-row ${cls}" ${t.done ? '' : `draggable="true" data-drag="item" data-id="${t.id}"`}>
    ${circle(t.done, `data-act="adminTodo" data-id="${t.id}" aria-label="Check off"`)}
    <div class="td-main">${right}<span class="td-txt" role="button" tabindex="0" data-act="tdOpen" data-id="${t.id}" title="Open">${who !== 'both' ? `<span class="td-who" title="For ${who === 'bella' ? 'Bella' : 'Nick'}">${who === 'bella' ? 'B' : 'N'}</span>` : ''}<span class="txt">${esc(t.text)}${reviewBtn(t)}</span>${t.note ? `<span class="td-note">${esc(t.note)}</span>` : ''}</span>${links || finRunBtn(t) ? `<div class="td-meta td-links-row">${finRunBtn(t)}${links}</div>` : ''}</div></li>`;
}
// Private psychomotor exams (Tally sign-ups whose date isn't a cohort's exam day): a white section under To Do, only
// while someone's there. Tapping one opens the same pop-up as a cohort's Additional Psychomotor Exam Candidates.
/* ---------- Problem Reports (Dec 23): the Student Portal's "Report a problem" (reports/<id>, written by its script) ----------
   At the top of the Bulletin while any are open: what, who, when, what they wrote, the page they were on, their device,
   the last things they opened and the screenshot. Mark fixed folds it into Fixed (Undo there). They're emailed to Bella
   and Nick too, and the Morning Email lists the open ones. */
function rpCard() {
  const all = (S.reports || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0));
  const open = all.filter(r => r.status !== 'fixed'), fixed = all.filter(r => r.status === 'fixed').slice(0, 15);
  if (!open.length) return '';
  const when = ms => ms ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const li = (r, done) => `<li class="${done ? 'done' : ''}"><div class="rp-top"><b>${esc(r.kind || 'Problem')}</b><span class="muted small">${esc(r.name || r.email || '')}${r.cohort ? ' · ' + esc(cname(r.cohort)) : ''} · ${esc(when(r.at))}</span>
      ${done ? `<button class="link rp-undo" data-act="rpSet" data-id="${esc(r.id)}" data-v="open">Undo</button>` : `<button class="btn tiny" data-act="rpSet" data-id="${esc(r.id)}" data-v="fixed">Mark fixed</button>`}</div>
    ${done ? '' : `<p class="rp-text">${esc(r.text || '')}</p>
    <p class="muted small rp-meta">${[r.page && 'Page: ' + esc(r.page), r.device && esc(r.device), (r.recent || []).length && 'Last opened: ' + (r.recent || []).slice(0, 3).map(esc).join(' · ')].filter(Boolean).join(' · ')}
      ${r.shot ? ` · <a class="link" href="${esc(r.shot)}" target="_blank" rel="noopener">Screenshot ↗</a>` : ''}${r.email ? ` · <a class="link" href="mailto:${esc(r.email)}">Email them</a>` : ''}</p>`}</li>`;
  return `<div class="td-card rp-card"><div class="td-head"><h3>Problem Reports <b class="disc-badge">${open.length}</b></h3></div>
    <ul class="rp-list">${open.map(r => li(r, false)).join('')}</ul>
    ${fixed.length ? `<button class="rv-fold" data-act="rpFold" aria-expanded="${!!S.rpFixedOpen}">${S.rpFixedOpen ? '▾' : '▸'} Fixed (${fixed.length})</button>${S.rpFixedOpen ? `<ul class="rp-list">${fixed.map(r => li(r, true)).join('')}</ul>` : ''}` : ''}</div>`;
}
function privPsychCard() {
  const list = Object.values(S.privPsych || {}).filter(c => !c.archived).sort((a, b) => String(a.testDate || '9').localeCompare(String(b.testDate || '9')));
  if (!list.length) return '';
  const res = c => ['med', 'trauma'].map(st => { const v = c[st + 'Re'] || c[st]; return v ? PSY_LABEL[st] + ' ' + v : ''; }).filter(Boolean).join(' · ');
  return `<div class="td-card priv-psych"><div class="td-head"><h3>Private Psychomotor Exams</h3></div>
    <ul class="priv-list">${list.map(c => `<li><button class="name-link" data-act="psychOpen" data-row="p:${esc(c.id)}">${esc(c.name || c.id)}</button>
      <span class="muted small">${c.testDate ? esc(monthDay(c.testDate)) : 'no date'}${c.testTime ? ' · ' + esc(c.testTime) : ''}${c.reason ? ' · ' + esc(c.reason) : ''}${res(c) ? ' · ' + esc(res(c)) : ''}${c.export ? ' · exported ✓' : ''}</span></li>`).join('')}</ul></div>`;
}
function adminTodoCard() {
  const soon = addDays(todayIso(), TD_SOON), open = S.adminTodos.filter(t => !t.done);
  const byWhen = (a, b) => tdWhen(a).localeCompare(tdWhen(b)) || (a.created || 0) - (b.created || 0);
  const now = open.filter(t => !tdWhen(t) || tdWhen(t) <= soon);
  // Drag to reorder: once you've moved one, the list keeps your order (adminTodos/{id}.order); a new to-do starts at
  // the bottom. Before any dragging: dated ones first (soonest first), then undated ones (oldest first).
  const legacy = (a, b) => (!!tdWhen(b) - !!tdWhen(a)) || (tdWhen(a) && tdWhen(b) ? byWhen(a, b) : (a.created || 0) - (b.created || 0));
  const mine = (a, b) => (a.order != null && b.order != null) ? a.order - b.order : a.order != null ? -1 : b.order != null ? 1 : legacy(a, b);
  const dated = [], plain = now.sort(mine);
  const later = open.filter(t => tdWhen(t) > soon).sort(byWhen);
  const done = S.adminTodos.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  // The arrow by "To Do" shows everything: scheduled items (faded, under what's due) and the Completed section.
  // Closed, only what's due within TD_SOON days (and undated ones) shows. Remembered on this device.
  if (S.tdAll === undefined) S.tdAll = pref('tdAll') === '1';
  const all = S.tdAll, hidden = later.length + done.length;
  const empty = all || !hidden ? 'Nothing to do. Tap + to add one.' : 'Nothing due right now.';
  return `<div class="td-card">
    <div class="td-head"><h3>To Do${hidden ? `<button class="td-all" data-act="tdAllToggle" aria-expanded="${all}" title="${all ? 'Show only what’s due' : 'Show scheduled and completed'}" aria-label="${all ? 'Show only what’s due' : 'Show scheduled and completed'}">${all ? '▾' : '▸'}</button>` : ''}</h3><span class="head-actions">
      <button class="add-plus small-plus" data-act="tdNew" title="Add a to-do" aria-label="Add a to-do">+</button></span></div>
    <div class="td-scroll">
      ${dated.length + plain.length || !(all && later.length) ? `<ul class="checks td-list drop-list" data-drop="items" data-kind="admintodo">${[...dated, ...plain].map(tdLine).join('') || `<li class="empty">${empty}</li>`}</ul>` : ''}
      ${all && later.length ? `<ul class="checks td-list td-scheduled">${later.map(tdLine).join('')}</ul>` : ''}
      ${all && done.length ? `<button class="td-up-toggle" data-act="tdDoneToggle" aria-expanded="${!!S.tdDoneOpen}">${S.tdDoneOpen ? '▾' : '▸'} Completed (${done.length})</button>
        ${S.tdDoneOpen ? `<ul class="checks td-list td-done">${done.map(tdLine).join('')}</ul>` : ''}` : ''}
    </div>
  </div>`;
}
// The to-do window (+ or click an item's words).
const TD_REPEATS = [['', 'Doesn’t repeat'], ['w1', 'Every week'], ['w2', 'Every 2 weeks'], ['m1', 'Every month'], ['custom', 'Custom']];
function tdModal() {
  const e = S.tdEd, t = e.id ? S.adminTodos.find(x => x.id === e.id) : null;
  if (e.id && !t) return '';
  const rep = S.drafts['td-rep'] || '', who = S.drafts['td-who'] || 'both';
  const sn = S.drafts['td-snooze'] || '';
  const chip = (act, v, cur, label) => `<button type="button" class="chip small ${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${label}</button>`;
  return `<div class="overlay" data-act="tdClose"><div class="modal small-modal td-modal" data-stop>
    <div class="modal-head"><h2>${t ? 'To-Do' : 'New To-Do'}</h2>
      <span class="td-head-r"><div class="side-switch inq-seg td-who-seg" role="group" aria-label="Who it’s for">${[['bella', 'Bella'], ['nick', 'Nick'], ['both', 'Both']].map(([v, l]) =>
        `<button type="button" class="${who === v ? 'on' : ''}" data-act="tdWho" data-v="${v}" aria-pressed="${who === v}">${l}</button>`).join('')}</div>
      <button class="x big" data-act="tdClose" aria-label="Close">×</button></span></div>
    <div class="modal-body pad-top">
      <label class="field">Title<input id="td-text" data-draft="td-text" data-add="tdSave" value="${esc(S.drafts['td-text'] ?? '')}" autocomplete="off"></label>
      <label class="field">Note (optional)<input id="td-note" data-draft="td-note" value="${esc(S.drafts['td-note'] ?? '')}" autocomplete="off"></label>
      <div class="td-row">
        <div class="field">Due<span class="ai-date">${datePicker('td-due', { optional: !rep, empty: 'No due date', title: 'Due date' })}</span></div>
        <label class="field">Repeat<select id="td-rep" data-draft="td-rep">${TD_REPEATS.map(([v, l]) => `<option value="${v}" ${rep === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      ${rep === 'custom' ? `<div class="td-custom">Every <input id="td-rn" data-draft="td-rn" type="number" min="1" max="99" inputmode="numeric" value="${esc(S.drafts['td-rn'] || '1')}" aria-label="How many">
        <select id="td-ru" data-draft="td-ru" aria-label="Days, weeks or months">${['day', 'week', 'month'].map(u => `<option value="${u}" ${(S.drafts['td-ru'] || 'week') === u ? 'selected' : ''}>${u}s</option>`).join('')}</select></div>` : ''}
      <button type="button" class="link td-addlink" data-act="tdLinkAdd">+ Add a link</button>
      ${e.links.length ? `<div class="td-links">${e.links.map((l, i) => `<div class="td-lrow">
          <input id="tdl-${i}-name" data-tdl="${i}:name" value="${esc(l.name)}" placeholder="Name" autocomplete="off">
          <input id="tdl-${i}-url" data-tdl="${i}:url" value="${esc(l.url)}" placeholder="Link" autocomplete="off">
          <button class="x" data-act="tdLinkDel" data-i="${i}" aria-label="Remove link">×</button></div>`).join('')}</div>` : ''}
      ${t && !t.done && (sn || (isIsoDate(t.due) && t.due <= addDays(todayIso(), TD_SOON))) ? `<div class="field td-snooze">Snooze <span class="td-hint inline">${t.repeat ? 'just this time; the schedule stays the same' : 'moves it to a new day'}</span>
        <div class="fu-row"><span class="ai-date">${datePicker('td-snooze', { optional: true, empty: 'Pick a date', title: 'Snooze until' })}</span>
          ${chip('tdSnooze', addDays(todayIso(), 1), sn, 'Tomorrow')}${chip('tdSnooze', addDays(todayIso(), 7), sn, 'Next week')}</div></div>` : ''}
    </div>
    <div class="modal-foot">${t ? `<button class="trash-btn foot-trash" data-act="tdDelete" title="Delete" aria-label="Delete">${ICONS.trash}</button>` : '<span></span>'}
      <button class="btn primary" data-act="tdSave">${t ? 'Save' : 'Add'}</button></div>
  </div></div>`;
}
// The repeat picked in the window ({ n, unit, day } or null).
function tdRepeatDraft() {
  const rep = S.drafts['td-rep'] || '';
  if (!rep) return null;
  const r = rep === 'custom' ? { n: Math.max(1, Math.min(99, Math.round(Number(S.drafts['td-rn']) || 1))), unit: S.drafts['td-ru'] || 'week' }
    : { n: Number(rep.slice(1)), unit: rep[0] === 'm' ? 'month' : 'week' };
  if (r.unit === 'month') r.day = parseIso(S.drafts['td-due'] || todayIso()).getDate();
  return r;
}
function tdOpen(t) {
  const r = t && t.repeat;
  S.drafts['td-text'] = t ? t.text || '' : ''; S.drafts['td-note'] = t ? t.note || '' : '';
  S.drafts['td-due'] = t && isIsoDate(t.due) ? t.due : '';
  S.drafts['td-rep'] = !r ? '' : r.n === 1 && r.unit === 'week' ? 'w1' : r.n === 2 && r.unit === 'week' ? 'w2' : r.n === 1 && r.unit === 'month' ? 'm1' : 'custom';
  S.drafts['td-rn'] = r ? String(r.n) : '1'; S.drafts['td-ru'] = r ? r.unit : 'week';
  S.drafts['td-who'] = t ? tdWho(t) : /^nbrown@/i.test((S.user && S.user.email) || '') ? 'nick' : 'bella';
  S.drafts['td-snooze'] = t && isIsoDate(t.snooze) ? t.snooze : '';
  S.tdEd = { id: t ? t.id : null, links: ((t && t.links) || []).map(l => ({ name: l.name || '', url: l.url || '' })) };
  render();
  if (!t) setTimeout(() => { const i = document.getElementById('td-text'); if (i) i.focus(); }, 0);
}
async function tdTick(t) {
  if (t.done) { await Store.set('adminTodos/' + t.id, { done: false, doneAt: null }); return; }
  if (t.repeat && isIsoDate(t.due)) {
    const next = tdNext(t);
    await Store.set('adminTodos/' + t.id, { due: next, snooze: '', lastDone: Date.now() });
    toast(`Done. Next one: ${parseIso(next).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}.`);
    return;
  }
  await Store.set('adminTodos/' + t.id, { done: true, doneAt: Date.now(), snooze: '' });
}
/* ---------- "$ Close out last year" (Jan 2027): a yearly to-do (adminTodos/finClose, due Jan 1) with a Run button ----------
   Run asks first, then the Admin script (finCloseYear_) saves last year's tabs as a frozen copy + PDF + Excel in
   Finances → Taxes → "<year> Finance Records" with its receipts folder, hides last year's tabs, and moves the year
   before into "$ Finances Archive". Then the to-do gets links to both and moves on to next Jan 1. */
const FIN_CLOSE_ID = 'finClose';
let finSeeding = false;
function finCloseSeed() { // made once, the first time the real list loads (a fixed id, so two devices can't make two)
  if (finSeeding || !Store.configured || amHelper() || !S.adminTodos.length || S.adminTodos.some(t => t.id === FIN_CLOSE_ID)) return;
  finSeeding = true;
  Store.set('adminTodos/' + FIN_CLOSE_ID, { text: '$ Close out last year', note: 'Log last year’s processing fees first, then Run.', action: 'finClose',
    due: todayIso().slice(0, 4) + '-01-01', repeat: { n: 12, unit: 'month', day: 1 }, who: 'bella', links: [], snooze: '', done: false, created: Date.now() }).catch(() => { finSeeding = false; });
}
const finRunBtn = t => t.action === 'finClose' && !t.done ? `<button class="btn tiny td-run" data-act="finCloseRun" data-id="${t.id}" ${S.finBusy ? 'disabled' : ''}>${S.finBusy ? 'Running…' : 'Run'}</button>` : '';
async function finCloseRun(t) {
  if (!Store.configured) { toast('Not in sample mode.'); return; }
  const y = Number(todayIso().slice(0, 4)) - 1;
  if (!confirm(`Close out ${y}?\n\nLog ${y}’s processing fees first if you haven’t.\n\n• Saves ${y}’s Income, Expenses and Transfers (frozen copy, PDF, Excel) and its receipts folder in Finances → Taxes → ${y} Finance Records\n• Hides the ${y} tabs in $ Finances\n• Moves the ${y - 1} tabs to “$ Finances Archive” (their $ Overview numbers stay as plain numbers)`)) return;
  S.finBusy = true; render();
  try {
    const r = await Sheets.finCloseYear(y);
    const links = [r.records && { name: r.records.name, url: r.records.url }, r.archive && { name: '$ Finances Archive', url: r.archive.url }].filter(Boolean);
    if (links.length) await Store.set('adminTodos/' + t.id, { links });
    if (isIsoDate(t.due) && t.due <= todayIso()) await tdTick(t);
    S.finClose = r;
  } catch (e) { toast('Couldn’t close it out: ' + e.message); }
  S.finBusy = false; render();
}
function finCloseModal() {
  const r = S.finClose, a = r.archive;
  const li = (ok, txt) => `<li>${ok ? '✓' : '–'} ${txt}</li>`;
  return `<div class="overlay" data-act="finCloseDone"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${r.year} closed out${r.already ? ' (already)' : ''}</h2><button class="x big" data-act="finCloseDone" aria-label="Close">×</button></div>
    <div class="modal-body pad-top"><ul class="fin-close-list">
      ${li(true, `Saved in <a href="${esc(r.records.url)}" target="_blank" rel="noopener">${esc(r.records.name)} ↗</a>${r.files.length ? ': ' + esc(r.files.join(', ')) : ''}`)}
      ${li(r.receipts.length, r.receipts.length ? 'Moved ' + esc(r.receipts.join(', ')) : 'No loose receipts folder to move')}
      ${li(r.hidden.length, r.hidden.length ? 'Hid ' + esc(r.hidden.join(', ')) : 'Its tabs were already hidden')}
      ${a ? li(true, `Moved ${esc(a.tabs.join(', '))} to <a href="${esc(a.url)}" target="_blank" rel="noopener">$ Finances Archive ↗</a> (${a.frozen} $ Overview number${a.frozen === 1 ? '' : 's'} kept as plain numbers)`) : li(false, `No ${r.year - 1} tabs to archive`)}
    </ul></div>
  </div></div>`;
}
// Checked-off items delete themselves a week after they were checked (whenever the app is open, on any device).
const TD_KEEP_DONE_DAYS = 7;
const tdCleaning = new Set();
function tdCleanup() {
  const cutoff = Date.now() - TD_KEEP_DONE_DAYS * 864e5;
  S.adminTodos.filter(t => t.done && t.doneAt && t.doneAt < cutoff && !tdCleaning.has(t.id)).forEach(t => {
    tdCleaning.add(t.id);
    Store.del('adminTodos/' + t.id).catch(() => {}).finally(() => tdCleaning.delete(t.id));
  });
}
// The Morning Email's Done link (?todoDone=<id>&on=<the date it was listed for>): ticks it once the to-dos load.
// The date check stops a second click (or an old email) from moving a repeating one on again.
let tdFromLink = (() => { const q = new URLSearchParams(location.search); return q.get('todoDone') ? { id: q.get('todoDone'), on: q.get('on') || '' } : null; })();
async function tdLinkDone() {
  const p = tdFromLink; if (!p) return;
  tdFromLink = null;
  try { history.replaceState(null, '', location.pathname + location.hash); } catch {}
  const t = S.adminTodos.find(x => x.id === p.id);
  if (!t) { toast('That to-do isn’t there anymore.'); return; }
  if (t.done || (p.on && tdWhen(t) !== p.on)) { toast(`Already checked off: ${t.text}`); return; }
  await tdTick(t);
  if (!t.repeat) toast(`Checked off: ${t.text}`);
}

/* ---------- Changes for Future Classes ----------
   "Do before next cohort" items are kept the way they always were: as kind 'next' to-dos in the cohort
   before the one they're for, which shows them on its Setup Checklist (and in its Course To-Do once the
   rest of the checklist is done). New ones here go to the soonest Upcoming cohort, so they're kept in
   the cohort just before it; with no Upcoming cohort yet, in the newest cohort, so they land on the next
   one you add. "Future updates" is one shared list (updates/). */
function changesHome() {
  const ranked = S.cohorts.map(c => ({ ...c, r: cohortRank(c.key) })).filter(c => c.r != null).sort((a, b) => a.r - b.r);
  const up = ranked.find(c => /upcoming/i.test(c.status || ''));
  if (up) { const before = ranked.filter(c => c.r < up.r).pop(); return { src: before ? before.key : null, target: up.key }; }
  const last = ranked[ranked.length - 1];
  return { src: last ? last.key : null, target: null };
}
let unwatchNext = null, nextFor = null;
function watchAdminNext(key) {
  if (key === nextFor) return;
  if (unwatchNext) unwatchNext();
  unwatchNext = null; nextFor = key; S.adminNext = [];
  if (key) unwatchNext = Store.watch('cohorts/' + key + '/todos', list => { S.adminNext = list.filter(x => x.kind === 'next'); render(); });
}
function adminChangesBox() {
  const home = changesHome();
  watchAdminNext(home.src);
  const plus = (k, label) => `<button class="add-plus small-plus" data-act="chAdd" data-k="${k}" title="${label}" aria-label="${label}">+</button>`;
  const byOrder = (a, c) => (a.order || a.created || 0) - (c.order || c.created || 0), byNew = (a, c) => (a.created || 0) - (c.created || 0);
  const nxt = [...(S.adminNext || [])].sort(byOrder);
  const updKey = x => x.order != null ? x.order : (x.created || 0); // (dragged ones keep `order`; the rest go by when they were added)
  const upd = [...S.updates.filter(x => !x.done), ...S.updates.filter(x => x.done)].sort((a, c) => (a.done ? 1 : 0) - (c.done ? 1 : 0) || updKey(a) - updKey(c));
  const grip = `<span class="ai-grip ch-grip" data-chgrip title="Drag to reorder" aria-label="Drag to reorder">${ICONS.grip}</span>`;
  const k = 'add-anext-' + SETUP;
  const where = home.target ? esc(home.target) + '’s' : 'the next cohort’s';
  return `<section class="box admin-changes ${hidden('next') ? 'hide-done' : ''}">
    ${adminHead('Changes for Future Classes', nxt.some(t => t.done) || S.updates.some(x => x.done) ? hideToggle('next') : '')}
    <p class="mini-head with-plus">Do before next cohort ${home.src ? plus('anext', 'Add a change') : ''}</p>
    <p class="muted small changes-foot">${home.src ? `Shows up on ${where} Setup Checklist.` : 'Add a cohort first.'}</p>
    ${S.changesAdd === 'anext' ? `<div class="add-row"><input id="${k}" data-draft="${k}" data-add="adminNext" data-chadd="anext" placeholder="Type a change, then Enter" value="${esc(S.drafts[k] || '')}"></div>` : ''}
    <ul class="checks ch-list" data-chlist="anext">${nxt.map(x => `<li class="${x.done ? 'done' : ''} td-row" data-chid="${x.id}">${grip}
      <label>${circle(x.done, `data-act="adminNextDone" data-id="${x.id}"`)}<span><span class="td-right">${dueBits('anext', x, x.done)}<button class="x" data-act="adminNextDel" data-id="${x.id}" aria-label="Delete">×</button></span>${hlTxt('anext', x.id, x.text, x.hl)}${reviewBtn(x)}</span></label></li>`).join('') || '<li class="empty">Nothing yet.</li>'}</ul>
    <hr class="box-sep"><p class="mini-head with-plus">Future updates ${plus('upd', 'Add an update')}</p>
    ${S.changesAdd === 'upd' ? `<div class="add-row"><input id="updIn" data-draft="upd" data-add="upd" data-chadd="upd" placeholder="Type an update, then Enter" value="${esc(S.drafts.upd || '')}"></div>` : ''}
    <ul class="checks ch-list" data-chlist="upd">${upd.map(x => `<li class="${x.done ? 'done' : ''} td-row" data-chid="${x.id}">${grip}
      <label>${circle(x.done, `data-act="updDone" data-id="${x.id}"`)}<span><span class="td-right">${dueBits('upd', x, x.done)}<button class="x" data-act="delUpd" data-id="${x.id}" aria-label="Delete">×</button></span>${hlTxt('upd', x.id, x.text, x.hl)}${reviewBtn(x)}</span></label></li>`).join('') || '<li class="empty">Nothing yet.</li>'}</ul>
  </section>`;
}

/* ---------- Key Dates ---------- */
function daysAway(iso) {
  const n = Math.round((parseIso(iso) - parseIso(todayIso())) / 864e5);
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? 'in ' + n + ' days' : -n + ' days ago';
}
// Each Upcoming/Active cohort's Orientation, Full CPR and Academy Week come in on their own from its
// Course Details (the cohort's sheet, via the Apps Script). They have no ×: change them in Course Details.
async function loadCohortDates() {
  if (S.kdBusy) return;
  S.kdBusy = true;
  try { S.kdCohorts = await Sheets.cohortDates(); S.kdErr = ''; keepCopy('kd', S.kdCohorts); }
  catch (e) { S.kdErr = /unknown request/i.test(e.message) ? 'Course dates need the new Admin Apps Script version deployed.' : e.message; }
  S.kdBusy = false; S.kdAt = Date.now();
  if (!S.kdErr && typeof hpCohortSync === 'function') hpCohortSync(); // (helpers' Academy Week windows follow the dates)
  render();
}
// Bella's and Nick's recerts from CertKeeper (its elevateCerts function, which only answers our two
// staff sign-ins): certs that expire, once they're inside their earliest CertKeeper reminder.
// CertKeeper sends the reminder emails; this only shows them here. They stay up until renewed there.
const CERTKEEPER_URL = 'https://us-central1-certkeeper-e198e.cloudfunctions.net/elevateCerts';
async function loadRecerts() {
  if (S.rcBusy || !Store.configured) return;
  S.rcBusy = true;
  try {
    const res = await fetch(CERTKEEPER_URL, { headers: { Authorization: 'Bearer ' + await Store.idToken() } });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || 'CertKeeper didn’t answer.');
    S.recerts = out.certs || []; S.rcErr = ''; keepCopy('rc', S.recerts);
  } catch (e) { S.rcErr = 'Couldn’t check CertKeeper: ' + e.message; }
  S.rcBusy = false; S.rcAt = Date.now(); render();
}
const recertKeyDates = () => (S.recerts || []).filter(c => isIsoDate(c.expiresOn))
  .map(c => ({ id: 'ck-' + c.id, date: c.expiresOn, text: `${c.who}: ${c.abbr || c.name} expires`, auto: true, recert: true }));

const AW_DAYS = 5; // Academy Week: start date + 4 more days
function cohortKeyDates() {
  const out = [];
  (S.kdCohorts || []).forEach(c => {
    if (/^(test|qa)\b/i.test(c.key)) return;
    if (isIsoDate(c.firstDay)) out.push({ id: 'o-' + c.key, date: c.firstDay, text: c.key + ' Orientation', auto: true });
    if (isIsoDate(c.cpr)) out.push({ id: 'c-' + c.key, date: c.cpr, text: c.key + ' Full CPR course', auto: true });
    if (isIsoDate(c.academyStart)) {
      const end = new Date(parseIso(c.academyStart)); end.setDate(end.getDate() + AW_DAYS - 1);
      out.push({ id: 'a-' + c.key, date: c.academyStart, end: isoOf(end), text: c.key + ' Academy Week', auto: true });
    }
  });
  return out;
}
// "Nov 9–13" or "Nov 30–Dec 4"
function dateRange(a, b) {
  const x = parseIso(a), y = parseIso(b), m = d => d.toLocaleDateString('en-US', { month: 'short' });
  return m(x) + ' ' + x.getDate() + '–' + (m(x) === m(y) ? '' : m(y) + ' ') + y.getDate();
}
function adminDatesBox() {
  if (!S.kdAt && !S.kdCohorts) S.kdCohorts = keepCopy('kd'); // last time's, shown at once while the fresh ones load
  if (!S.rcAt && !S.recerts) S.recerts = keepCopy('rc');
  if (!S.kdBusy && (!S.kdAt || Date.now() - S.kdAt > 5 * 60e3)) setTimeout(() => loadCohortDates(), 0); // fresh every 5 minutes while open
  if (!S.rcBusy && (!S.rcAt || Date.now() - S.rcAt > 30 * 60e3)) setTimeout(() => loadRecerts(), 0); // CertKeeper: every 30 minutes
  const t = todayIso(), byDate = (a, b) => a.date.localeCompare(b.date);
  const all = [...S.adminDates, ...cohortKeyDates(), ...recertKeyDates()];
  const over = x => !x.recert && (x.end || x.date) < t; // Academy Week stays up until its last day is over; a recert until it's renewed
  const next = all.filter(x => !over(x)).sort(byDate);
  const past = all.filter(over).sort(byDate).reverse();
  const item = x => {
    const now = x.end && x.date <= t && t <= x.end;
    const away = now ? 'this week' : x.recert && x.date < t ? 'expired' : daysAway(x.date);
    const soon = now || (x.recert && x.date < t) || (x.date >= t && Math.round((parseIso(x.date) - parseIso(t)) / 864e5) <= (x.recert ? 30 : 14));
    // Cohort dates skip the year (their title has it); your own dates show it when it isn't this year.
    const when = x.end ? dateRange(x.date, x.end)
      : parseIso(x.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(!x.auto && x.date.slice(0, 4) !== t.slice(0, 4) ? { year: 'numeric' } : {}) });
    return `<li class="${x.date < t ? 'past' : ''}"><span class="kd-date">${esc(when)}</span>
      <span class="kd-text">${esc(x.text)}</span><span class="kd-away ${soon ? 'soon' : ''}">${away}</span>
      ${x.auto ? '' : `<button class="x" data-act="adminDateDel" data-id="${x.id}" aria-label="Delete">×</button>`}</li>`;
  };
  return `<section class="box admin-dates">
    ${adminHead('Key Dates', (past.length ? `<button class="eye ${S.adminShowPast ? '' : 'off'}" data-act="adminPastToggle" title="${S.adminShowPast ? 'Hide' : 'Show'} past dates" aria-label="${S.adminShowPast ? 'Hide' : 'Show'} past dates">${S.adminShowPast ? EYE : EYE_OFF}</button>` : '') + '<button class="add-plus small-plus" data-act="adminDateOpen" title="Add a date" aria-label="Add a date">+</button>')}
    ${S.adminDateAdd ? `<div class="kd-form"><div class="kd-add">${datePicker('ad-date')}<input id="ad-text" data-draft="ad-text" data-add="adminDate" placeholder="What’s happening?" value="${esc(S.drafts['ad-text'] || '')}" autocomplete="off"></div>
      <div class="link-add-foot"><button class="link" data-act="adminDateCancel">Cancel</button><button class="btn small primary" data-act="adminDateAdd">Add date</button></div></div>` : ''}
    <ul class="checks key-dates">${next.map(item).join('') || '<li class="empty">No dates coming up.</li>'}${S.adminShowPast ? past.map(item).join('') : ''}</ul>
    ${S.kdErr ? `<p class="muted small">${esc(S.kdErr)}</p>` : ''}${S.rcErr ? `<p class="muted small">${esc(S.rcErr)}</p>` : ''}
  </section>`;
}

/* ---------- Info Requests ----------
   The Admin Apps Script checks every hour for website form emails (forwarded from the admin Gmail)
   and makes a reply draft in gbrown@'s Drafts. This box shows the last 30 days and the reply settings. */
const SEASONS_INQ = [['spring', 'Spring'], ['summer', 'Summer'], ['fall', 'Fall']];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
async function loadInquiries(check = false) {
  if (S.inqBusy) return;
  S.inqBusy = check ? 'check' : 'load'; render();
  try {
    const res = await (check ? Sheets.checkInquiries() : Sheets.listInquiries());
    S.inq = res; S.inqErr = ''; keepCopy('inq', res);
    if (check) toast([res.added ? `${res.added} new` : '', res.drafted ? `${res.drafted} reply draft${res.drafted === 1 ? '' : 's'} in your Gmail Drafts` : ''].filter(Boolean).join(' · ') || 'Nothing new.');
  } catch (e) {
    S.inqErr = e.offline ? '' : /unknown request/i.test(e.message) ? 'The Admin Apps Script needs its new version deployed.' : e.message; // (offline: the last copy)
  }
  S.inqBusy = null; S.inqAt = Date.now(); render();
}
const INQ_STATUSES = ['Missed call', 'Needs follow-up', 'Plans to enroll', 'Responded', 'Enrolled', 'Close Out'];
const NEW_CALL_STATUSES = ['Responded', 'Plans to enroll', 'Needs follow-up', 'Missed call']; // what an inquiry you're adding can be (Missed call: calls only)
// Adding one: no date filled in. Responded / Plans to enroll come back on their own (inqAutoDue: 2 weeks before their
// cohort starts, the hint under Follow up on says when); a missed call or Needs follow-up is due today.
const newInqFollow = () => '';
// When the hourly check brings a Responded / Plans to enroll back to Needs follow-up (the same rule as the Admin script's
// inqAutoDue_): 2 weeks before their cohort's first day; less than 2 weeks before (or in late enrollment) 3 days after you
// last talked; Not sure yet / not set up: 14 days after.
function inqAutoDue(last, cohort) {
  const c = ((S.inq && S.inq.cohortDays) || {})[String(cohort || '').trim()];
  if (c && c.firstDay) {
    const pre = addDays(c.firstDay, -14);
    if (last < pre) return { due: pre, why: '2 weeks before ' + cohort };
    if (last <= c.lateEnd) return { due: addDays(last, 3), why: '3 days after' };
  }
  return { due: addDays(last, 14), why: '14 days after' };
}
const NEW_INQ_SOURCES = ['Call', 'Email', 'Text']; // how they reached out (Website forms and voicemails come in by themselves)
const TEXT_ICON = '<svg viewBox="0 0 24 24"><path d="M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17h-1A1.5 1.5 0 0 1 3 15.5V7a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M8 10h8M8 13h5"/></svg>';
const SOURCE_ICONS = { Call: () => LINK_ICONS.phone, Email: () => LINK_ICONS.mail, Text: () => TEXT_ICON };
const INQ_SECTION = { 'Missed call': 'Missed calls' }; // a section's heading, when it isn't the status itself
const inqStatus = x => x.status === 'Not interested' ? 'Close Out' : x.status; // (renamed; an older saved list may still say it)
// Their contact history (newest last) and the last time you talked.
const inqContacts = x => Array.isArray(x.contacts) ? x.contacts : [];
const inqLastTalk = x => inqContacts(x).filter(c => c.by !== 'Automatic').map(c => c.d).filter(isIsoDate).sort().pop() || '';
const INQ_ALL_ICON = '<svg viewBox="0 0 24 24"><path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z"/><path d="M3.5 12l8.5 4.5 8.5-4.5"/><path d="M3.5 16l8.5 4.5 8.5-4.5"/></svg>';
const INQ_SOURCE_IC = { Website: 'globe', Voicemail: 'phone', 'Missed call': 'phone', Call: 'phone' };
const inqSlug = st => String(st || '').toLowerCase().replace(/[^a-z]+/g, '-');
const inqDate = iso => isIsoDate(iso) ? parseIso(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
// Follow up on: a date you pick ("call me back in a month"). On that day the hourly check moves an inquiry to Needs
// follow-up (a partner shows under Follow up), and it's in the Morning Email. Logging a contact clears it.
function followUpField(key, empty = 'No date') {
  const quick = [['1 week', 7, '1 wk'], ['2 weeks', 14, '2 wks'], ['1 month', 'm', '1 mo']]; // (the short words on a phone)
  return `<div class="field fu-field"><span>Follow up on</span>
    <div class="fu-row"><span class="ai-date">${datePicker(key, { optional: true, empty, title: 'Follow up on' })}</span>
      ${quick.map(([l, n, sh]) => `<button class="chip small" data-act="fuQuick" data-k="${key}" data-n="${n}" title="${l}"><span class="fu-l">${l}</span><span class="fu-s">${sh}</span></button>`).join('')}
      ${S.drafts[key] ? `<button class="x fu-clear" data-act="fuQuick" data-k="${key}" data-n="" title="Clear the date" aria-label="Clear the date">×</button>` : ''}</div></div>`;
}
// An inquiry with no date picked: what the hourly check will do on its own (inqAutoDue: 2 weeks before their cohort).
function inqAutoFollow(it, status, cohort) {
  if (['Needs follow-up', 'Missed call'].includes(status)) return 'Now: ' + inqDate(it.statusChanged || it.received || todayIso()); // (since it went there)
  if (['Enrolled', 'Close Out'].includes(status)) return 'None';
  const last = [it.received || todayIso(), it.statusChanged, ...inqContacts(it).map(c => c.d)].filter(isIsoDate).sort().pop() || todayIso();
  const a = inqAutoDue(last, cohort === undefined ? it.cohort : cohort);
  return 'Auto: ' + inqDate(a.due) + (/^2 weeks/.test(a.why) ? ' (' + a.why + ')' : '');
}
const monthAhead = () => { const x = parseIso(todayIso()), day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + 1); x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return isoOf(x); };
// The list's grey line: the latest "What happened" you logged, otherwise Notes (or what they wrote).
const lastNote = x => [...inqContacts(x)].reverse().find(c => c.note && c.by !== 'Automatic' && !/^(Call|Email|Text|Website|Voicemail)$/.test(c.note));
// Needs follow-up / Missed call with a follow-up date still to come: not due yet (listed under Follow up later; on the
// date the hourly check puts it back under Needs follow-up).
const inqLater = x => ['Needs follow-up', 'Missed call'].includes(inqStatus(x)) && isIsoDate(x.followUp) && x.followUp > todayIso();
const fuText = iso => isIsoDate(iso) ? 'follow up ' + (iso <= todayIso() ? 'now' : inqDate(iso)) : '';

/* ---------- Info Requests → Partners (agencies, schools, employers…) ---------- */
const PT_STATUSES = ['New', 'Quote sent', 'Waiting on them', 'Active partner/advertiser', 'Closed'];
const ptStatus = x => x.status === 'Active partner' ? 'Active partner/advertiser' : x.status; // (renamed Oct 27, 2026)
const PT_TYPES = ['Department', 'School', 'Agency']; // then any you've typed, then Other (which asks what)
const PT_ICON = '<svg viewBox="0 0 24 24"><path d="M4 20.5V6.5l8-3 8 3v14"/><path d="M2.5 20.5h19"/><path d="M8 9.5h2M14 9.5h2M8 13.5h2M14 13.5h2M10.5 20.5v-3.5h3v3.5"/></svg>';
const ptDue = x => isIsoDate(x.followUp) && x.followUp <= todayIso() && x.status !== 'Closed';
function partnerLists(term) {
  const all = (S.inq && S.inq.partners) || [], open = S.inqOpen || {};
  const found = term ? all.filter(x => [x.org, x.contact, x.email, x.notes, x.about, x.type, x.phone].some(v => String(v || '').toLowerCase().includes(term))) : null;
  const row = x => `<li class="inq-row" data-act="ptOpen" data-id="${esc(x.id)}">
      <span class="inq-ic" title="${esc(x.type || 'Partner')}">${PT_ICON}</span>
      <span class="inq-main"><span class="inq-name">${esc(x.org || x.contact || 'No name')}${x.pending ? PENDING_TAG : ''}</span>
        <span class="inq-sub">${[term || ptDue(x) ? ptStatus(x) : '', x.org ? x.contact : '', x.about, fuText(x.followUp), (lastNote(x) || {}).note || x.notes].filter(Boolean).map(esc).join(' · ')}</span></span></li>`;
  if (found) return `<p class="mini-head inq-sec"><span>Search</span><span class="count">${found.length}</span></p>
      <ul class="checks inq-list">${found.map(row).join('') || '<li class="empty">Nobody matches.</li>'}</ul>`;
  const due = all.filter(x => ptDue(x) && ptStatus(x) !== PT_ACTIVE), of = st => all.filter(x => ptStatus(x) === st && !ptDue(x));
  // Only the statuses someone's in; Closed is its own line at the bottom, closed until you tap it.
  const section = (st, always) => {
    const list = of(st), k = 'p:' + st, isOpen = always || open[k];
    if (!list.length) return '';
    return `<p class="mini-head inq-sec ${always ? '' : 'toggle'}" ${always ? '' : `data-act="inqSec" data-s="${esc(k)}"`}>
        <span>${always ? '' : `<span class="inq-caret">${isOpen ? '▾' : '▸'}</span>`}${st}</span><span class="count">${list.length}</span></p>
      ${isOpen ? `<ul class="checks inq-list">${list.map(row).join('') || '<li class="empty">None.</li>'}</ul>` : ''}`;
  };
  return (due.length ? `<p class="mini-head inq-sec"><span>Needs follow-up</span><span class="count">${due.length}</span></p>
      <ul class="checks inq-list">${due.map(row).join('')}</ul>` : '')
    + section('New', true) + section('Quote sent') + section('Waiting on them') + section('Closed')
    || '<p class="empty">No prospective partners. Active ones are in the Partners box.</p>';
}
// Admin page → Partners (under Inquiries): the active partners (Active partner/advertiser). An inquiry changed to that
// status moves here; + adds one straight in. Each row: what they can see, a follow-up if one's due. Tap = their window.
// Active partners in your order (drag the grip in the Partners box; saved as meta/admin.partnerOrder, which the
// partner site's "Viewing as" list follows too). Not placed yet: A–Z, after the ones you've placed.
function ptOrdered(list) {
  const order = (S.admin && S.admin.partnerOrder) || [], at = id => { const i = order.indexOf(id); return i < 0 ? Infinity : i; };
  return [...list].sort((a, b) => (at(a.id) - at(b.id)) || (a.org || a.contact || '').localeCompare(b.org || b.contact || ''));
}
function adminPartnersBox() {
  const all = ptOrdered(((S.inq && S.inq.partners) || []).filter(x => ptStatus(x) === PT_ACTIVE));
  const shares = pvShares();
  const row = x => {
    const mine = shares.filter(y => y.partnerId === x.id), byCo = {};
    mine.forEach(y => { (byCo[y.cohort] = byCo[y.cohort] || []).push(y); });
    const seen = Object.keys(byCo).sort().map(c => { const w = byCo[c].find(y => !y.student), n = byCo[c].filter(y => y.student).length;
      return c + ' (' + (w ? w.level.replace(' progress', '') : n + ' student' + (n === 1 ? '' : 's')) + ')'; });
    const bits = [seen.join(' · ') || 'Nothing shared yet', !ptLogins(x).length ? 'nobody can sign in yet' : '', ptDue(x) ? fuText(x.followUp) : ''].filter(Boolean), nNew = pmNew(x.id);
    return `<li class="inq-row" data-act="ptOpen" data-id="${esc(x.id)}" data-ptid="${esc(x.id)}">${all.length > 1 ? `<span class="ai-grip pt-grip" data-ptgrip title="Drag to reorder" aria-label="Drag to reorder">${ICONS.grip}</span>` : ''}
      <span class="inq-ic" title="${esc(x.type || 'Partner')}">${PT_ICON}</span>
      <span class="inq-main"><span class="inq-name">${esc(x.org || x.contact || 'No name')}${x.pending ? PENDING_TAG : ''}${nNew ? ` <span class="pm-new">${nNew} new</span>` : ''}</span>
        <span class="inq-sub">${bits.map(esc).join(' · ')}</span></span></li>`;
  };
  return `<section class="box admin-partners">
    ${adminHead('Active Partners', '<button class="add-plus small-plus" data-act="ptNewDirect" title="Add an active partner" aria-label="Add an active partner">+</button>')}
    ${!S.inq ? '<p class="empty">Loading…</p>' : all.length ? `<ul class="checks inq-list pt-list">${all.map(row).join('')}</ul>`
      : '<p class="empty">No active partners yet. Tap + to add one, or change an inquiry’s status to Active partner/advertiser.</p>'}
  </section>`;
}
function ptEdModal() {
  const e = S.ptEd, it = e.item || {}, v = k => esc(S.drafts['pt-' + k] ?? '');
  const typed = [...new Set(((S.inq && S.inq.partners) || []).map(x => x.type).filter(t => t && !PT_TYPES.includes(t) && t !== 'Other'))].sort();
  const types = [...PT_TYPES, ...typed, 'Other'];
  return `<div class="overlay" data-act="ptEdClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${e.direct ? 'Add a partner' : e.isNew ? `Add an Inquiry <span class="inq-src">${NEW_INQ_SOURCES.map(x => `<button class="eye ${S.drafts['pt-source'] === x ? 'on' : ''}" data-act="ptSource" data-s="${x}" title="${x}" aria-label="${x}" aria-pressed="${S.drafts['pt-source'] === x}">${SOURCE_ICONS[x]()}</button>`).join('')}</span>` : esc(it.org || it.contact || 'Partner')}${!e.isNew && gvUrl(it.phone)
      ? ` <a class="eye inq-gv" href="${gvUrl(it.phone)}" target="_blank" rel="noopener" data-chrome title="Call ${esc(it.phone)} with Google Voice" aria-label="Call ${esc(it.phone)} with Google Voice">${LINK_ICONS.phone}</a>` : ''}${!e.isNew && ptStatus(it) !== 'Closed'
      ? ` <a class="pv-view-link" href="${PARTNER_PORTAL_URL}/?as=${encodeURIComponent(it.id)}" target="_blank" rel="noopener" data-chrome title="Open the partner site the way they see it (you sign in there with your own email)">See their view ↗</a>` : ''}</h2>
      <button class="x big" data-act="ptEdClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${e.isNew ? '' : `<p class="muted small">Added ${esc(inqDate(it.added))}</p>`}
      ${e.direct ? '' : `<label class="field inq-status-pick">Status<select id="pt-status" data-draft="pt-status">${PT_STATUSES.map(st => `<option ${S.drafts['pt-status'] === st ? 'selected' : ''}>${st}</option>`).join('')}</select></label>`}
      <div class="inq-fields two">
        <label class="field">Organization<input id="pt-org" data-draft="pt-org" value="${v('org')}" autocomplete="off"></label>
        <label class="field">Contact person<input id="pt-contact" data-draft="pt-contact" value="${v('contact')}" autocomplete="off"></label>
        <label class="field">Phone<input id="pt-phone" data-draft="pt-phone" value="${v('phone')}" autocomplete="off" inputmode="tel"></label>
        <label class="field">Email<input id="pt-email" data-draft="pt-email" value="${v('email')}" autocomplete="off"></label>
        <label class="field">Type<select id="pt-type" data-draft="pt-type"><option value="">—</option>${types.map(t => `<option ${S.drafts['pt-type'] === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        ${S.drafts['pt-type'] === 'Other' ? `<label class="field">What kind<input id="pt-type-other" data-draft="pt-type-other" value="${v('type-other')}" placeholder="e.g. Hospital, Training platform" autocomplete="off"></label>` : ''}
        <label class="field">For<input id="pt-about" data-draft="pt-about" value="${v('about')}" autocomplete="off"></label>
      </div>
      ${e.direct ? `<label class="field">Who can sign in<textarea id="pt-logins" data-draft="pt-logins" rows="2" placeholder="Their emails, one per line" autocomplete="off">${esc(S.drafts['pt-logins'] || '')}</textarea></label>` : ''}
      ${e.isNew && !e.direct ? `<div class="field">Date of the ${(S.drafts['pt-source'] || 'Call').toLowerCase()}<span class="ai-date">${datePicker('pt-added', { title: 'Date of the ' + (S.drafts['pt-source'] || 'Call').toLowerCase() })}</span></div>` : ''}
      <label class="field">Notes<textarea id="pt-notes" data-draft="pt-notes" rows="4" placeholder="What they want, what you quoted…">${v('notes')}</textarea></label>
      ${followUpField('pt-follow')}
      ${e.isNew ? '' : ptShareSection(it)}
      ${e.isNew ? '' : pmPartnerSection(it)}
      ${e.isNew ? '' : inqHistory(it, e, 'pt')}
    </div>
    <div class="modal-foot">${e.isNew ? '' : `<button class="trash-btn foot-trash" data-act="ptDelete" title="Delete" aria-label="Delete">${ICONS.trash}</button>`}
      <button class="btn primary" data-act="ptSave" ${e.busy ? 'disabled' : ''}>${e.busy ? 'Saving…' : e.direct ? 'Add partner' : e.isNew ? 'Add ' + (S.drafts['pt-source'] || 'Call').toLowerCase() : 'Save'}</button></div>
  </div></div>`;
}
/* ---------- Partner Progress View: sharing (partners.elevateemsacademy.com) ----------
   A partner (from the Partners list) sees a whole cohort (Course Details → Partners) or one student (the share icon in
   their pop-up), at one of three levels. Saved in the config sheet's Partner Shares tab (Admin Code.gs saveShare_); the
   partner site's own script reads it. Who can sign in for a partner: their emails, in the Partner window. */
const PARTNER_PORTAL_URL = 'https://partners.elevateemsacademy.com';
const PV_LEVELS = [['Grade only', 'Their course grade'],
  ['Grade + activity', 'The grade, plus Student Portal sign-ins: last sign-in, this week, time spent'],
  ['Full progress', 'Grade and activity, plus assignments, patient contacts, clinical clearance, CPR, background check and the Academy Week attestation']];
const PV_ICON = '<svg viewBox="0 0 24 24"><path d="M12 14.5v-11"/><path d="M8.5 7 12 3.5 15.5 7"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>';
// The shares (all cohorts): the last copy at once, a fresh one from the sheet in the background (every 5 minutes while in use).
function pvShares() {
  if (!S.pvList) S.pvList = keepCopy('pvShares');
  if (!S.pvBusy && (!S.pvAt || Date.now() - S.pvAt > 5 * 60e3)) setTimeout(pvLoad, 0);
  return S.pvList || [];
}
async function pvLoad() {
  if (S.pvBusy) return;
  S.pvBusy = true;
  try { S.pvList = await Sheets.listShares(); keepCopy('pvShares', S.pvList); S.pvErr = ''; }
  catch (e) { S.pvErr = e.offline ? '' : /unknown request/i.test(e.message) ? 'The Admin Apps Script needs its new version deployed.' : e.message; }
  S.pvBusy = false; S.pvAt = Date.now(); render();
}
// The Partners list (Inquiries → Partners), loaded if it isn't yet.
function pvPartners() {
  if (!S.inq) S.inq = keepCopy('inq');
  if (!S.inqAt && !S.inqBusy && !S.inqErr) setTimeout(() => loadInquiries(), 0);
  return ((S.inq && S.inq.partners) || []).filter(x => !x.pending);
}
const pvPartner = x => pvPartners().find(p => p.id === x.partnerId);
const pvOrg = x => { const p = pvPartner(x); return (p && (p.org || p.contact)) || x.partner || 'Partner'; };
const ptLogins = p => String((p && p.logins) || '').split(/[\s,;]+/).filter(Boolean);
const pvEmailOf = s => String((emPerson(s) || {}).email || s.email || '').trim().toLowerCase();
const pvIsStudent = (x, s) => !!x.student && (x.student === s.name || (!!x.email && x.email === pvEmailOf(s)));
const pvCohortShares = key => pvShares().filter(x => x.cohort === key);
// Course Details → Partners: who sees the whole cohort (and how many single students are shared).
// Course Details → Partners. Not shared: the share icon + "Not shared" (opens Share progress). Shared: one line per
// partner, [speech icon] their name (+ "· 2 students" when they only see some): the icon opens your messages with them
// about this cohort, the name opens Share progress (their level, Stop sharing). The "Partners" label adds another
// partner. New messages from them: a line under theirs ("1 new message").
const PM_ICON = '<svg viewBox="0 0 24 24"><path d="M16 9.6c3.3 0 6 2.2 6 5 0 1.3-.6 2.5-1.6 3.4l.9 2.8-3.1-1.4c-.7.2-1.4.3-2.2.3-3.3 0-6-2.2-6-5s2.7-5.1 6-5.1z" style="fill:currentColor;stroke:none"/><path d="M10 3.4c4.4 0 8 2.9 8 6.5s-3.6 6.5-8 6.5c-1 0-2-.1-2.9-.4L3 17.8l1.3-3.6C2.9 13 2 11.5 2 9.9c0-3.6 3.6-6.5 8-6.5z" style="fill:var(--paper)"/><circle cx="6.6" cy="9.9" r="1.1" style="fill:currentColor;stroke:none"/><circle cx="10" cy="9.9" r="1.1" style="fill:currentColor;stroke:none"/><circle cx="13.4" cy="9.9" r="1.1" style="fill:currentColor;stroke:none"/></svg>'; // (two speech bubbles, like the partner site's)
function pvInfoLabel() {
  return pvCohortShares(S.cohortKey).length ? '<button class="pv-label" data-act="pvOpen" data-more="1" title="Share this cohort with another partner">Partners</button>' : 'Partners';
}
function pvInfoValue() {
  const all = pvCohortShares(S.cohortKey);
  if (!all.length) return `<button class="cell-link pv-row" data-act="pvOpen" title="Share this cohort’s progress with a partner">${PV_ICON}<span>Not shared</span></button>`;
  const pids = [...new Set(all.map(x => x.partnerId))];
  return `<span class="pv-lines">${pids.map(pid => {
    const mine = all.filter(x => x.partnerId === pid), whole = mine.some(x => !x.student), ones = mine.filter(x => x.student).length;
    const org = pvOrg(mine[0]), nNew = pmNew(pid, S.cohortKey);
    return `<span class="pv-line-c"><button class="pv-chat" data-act="pmOpen" data-pid="${esc(pid)}" data-cohort="${esc(S.cohortKey)}" title="Messages with ${esc(org)}" aria-label="Messages with ${esc(org)}">${PM_ICON}</button><button class="cell-link pv-name" data-act="pvOpen" title="${esc(org)}: what they see, or stop sharing">${esc(org)}${whole ? '' : ` · ${ones} student${ones === 1 ? '' : 's'}`}</button></span>${nNew
      ? `<button class="cell-link pv-newmsg" data-act="pmOpen" data-pid="${esc(pid)}" data-cohort="${esc(S.cohortKey)}">${nNew} new message${nNew === 1 ? '' : 's'}</button>` : ''}`;
  }).join('')}</span>`;
}
// The share icon in a student's pop-up (filled in once a partner sees them, by themselves or with the whole cohort).
function pvBtn(s) {
  const who = pvCohortShares(S.cohortKey).filter(x => !x.student || pvIsStudent(x, s)).map(pvOrg);
  const tip = who.length ? 'Shared with ' + [...new Set(who)].join(', ') : 'Share progress with a partner';
  return `<button class="sub-folder pv-ic ${who.length ? 'on' : ''}" data-act="pvOpen" data-sid="${s.sid}" title="${esc(tip)}" aria-label="${esc(tip)}">${PV_ICON}</button>`;
}
function pvLine(x, { showStudent = false } = {}) {
  const p = pvPartner(x), noLogin = p && !ptLogins(p).length;
  return `<li class="pv-line"><span class="pv-who"><b>${esc(pvOrg(x))}</b>${showStudent ? ` <span class="muted">· ${esc(x.student)}</span>` : ''}
      ${noLogin ? '<span class="pv-warn">Nobody can sign in yet</span>' : ''}
      <a class="pv-see" href="${PARTNER_PORTAL_URL}/?as=${encodeURIComponent(x.partnerId)}" target="_blank" rel="noopener" data-chrome title="Open the partner site the way they see it (you sign in there with your own email)">See their view ↗</a></span>
    ${S.pvEd.saving === x.id ? '<span class="muted small pv-saving">Saving…</span>' : ''}
    <select data-pv-lv="${esc(x.id)}" aria-label="How much ${esc(pvOrg(x))} sees" ${S.pvEd.busy || S.pvEd.saving ? 'disabled' : ''}>${PV_LEVELS.map(([l]) => `<option ${l === x.level ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <button class="link pv-stop" data-act="pvStop" data-id="${esc(x.id)}" ${S.pvEd.busy ? 'disabled' : ''}>Stop sharing</button></li>`;
}
function pvModal() {
  const e = S.pvEd, s = e.sid ? studentBySid(e.sid) : null, all = pvCohortShares(S.cohortKey);
  const mine = s ? all.filter(x => pvIsStudent(x, s)) : all.filter(x => !x.student);
  const whole = s ? all.filter(x => !x.student) : [], singles = s ? [] : all.filter(x => x.student);
  const taken = new Set(mine.map(x => x.partnerId));
  // (only Active partner/advertiser partners can be picked)
  const parts = ptOrdered(pvPartners().filter(p => !taken.has(p.id) && ptStatus(p) === PT_ACTIVE));
  const pid = S.drafts['pv-partner'] || '', pick = parts.find(p => p.id === pid), lv = S.drafts['pv-level'] || '';
  return `<div class="overlay" data-act="pvClose"><div class="modal small-modal pv-modal" data-stop>
    <div class="modal-head"><h2>Share progress<span class="pv-sub">${s ? esc(s.name) : esc(S.cohortKey) + ' · whole cohort'}</span></h2><button class="x big" data-act="pvClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${S.pvErr ? `<p class="alert">${esc(S.pvErr)}</p>` : ''}
      ${mine.length ? `<ul class="pv-list">${mine.map(x => pvLine(x)).join('')}</ul>` : ''}
      ${whole.length ? `<p class="muted small pv-note">${whole.map(x => `<b>${esc(pvOrg(x))}</b> sees the whole cohort (${esc(x.level)})`).join('<br>')}${mine.some(x => whole.some(w => w.partnerId === x.partnerId)) ? '<br>Shared both ways: they see the higher level.' : ''}</p>` : ''}
      ${singles.length ? `<p class="mini-head">Single students</p><ul class="pv-list">${singles.map(x => pvLine(x, { showStudent: true })).join('')}</ul>` : ''}
      ${mine.length ? `<button class="pv-more cf-divider" data-act="pvMore" aria-expanded="${!!e.more}"><span class="inq-caret">${e.more ? '▾' : '▸'}</span> Share with another partner</button>` : '<p class="mini-head cf-divider">Share with</p>'}
      ${mine.length && !e.more ? '' : `${e.newP ? pvNewForm() : `<label class="field">Partner<select id="pv-partner" data-draft="pv-partner"><option value="">${parts.length ? 'Pick a partner…' : 'No other active partners'}</option>${parts.map(p => `<option value="${esc(p.id)}" ${p.id === pid ? 'selected' : ''}>${esc(p.org || p.contact)}</option>`).join('')}<option value="__new">+ New partner…</option></select></label>`}
      ${pick && !ptLogins(pick).length ? `<p class="alert pv-alert">Nobody can sign in for ${esc(pick.org || pick.contact)} yet. Add their emails under <b>Who can sign in</b> in their Partner window (Inquiries → Partners).</p>` : ''}
      ${parts.length || pick ? `<div class="pv-levels" role="radiogroup" aria-label="How much they see">${PV_LEVELS.map(([l, about]) => `<button class="pv-lv ${lv === l ? 'on' : ''}" role="radio" aria-checked="${lv === l}" data-act="pvLv" data-v="${esc(l)}"><span class="pv-dot"></span><span><b>${l}</b><span class="muted small">${about}</span></span></button>`).join('')}</div>
        <p class="muted small pv-never">They never see payments, notes or anything you’ve flagged. Paused shows as Active.</p>` : ''}`}
    </div>
    <div class="modal-foot"><span class="pv-url">${copyLine(PARTNER_PORTAL_URL.replace(/^https:\/\//, ''), 'Link')}</span>
      ${(!mine.length || e.more) && !e.newP && (parts.length || pick) ? `<button class="btn primary" data-act="pvAdd" ${e.busy || !pick || !lv ? 'disabled' : ''}>${e.busy ? 'Saving…' : 'Share'}</button>` : ''}</div>
  </div></div>`;
}
// Share progress → "+ New partner…": a short form right in the pop-up. It saves as Active partner/advertiser and is picked.
function pvNewForm() {
  const v = k => esc(S.drafts['pv-new-' + k] || ''), b = S.pvEd.newBusy;
  return `<div class="pv-new"><p class="mini-head">New partner</p>
    <label class="field">Organization<input id="pv-new-org" data-draft="pv-new-org" value="${v('org')}" autocomplete="off"></label>
    <label class="field">Contact person<input id="pv-new-contact" data-draft="pv-new-contact" value="${v('contact')}" autocomplete="off"></label>
    <label class="field">Who can sign in<textarea id="pv-new-logins" data-draft="pv-new-logins" rows="2" placeholder="Their emails, one per line">${esc(S.drafts['pv-new-logins'] || '')}</textarea></label>
    <div class="pv-new-btns"><button class="link" data-act="pvNewCancel" ${b ? 'disabled' : ''}>Cancel</button><button class="btn small primary" data-act="pvNewSave" ${b ? 'disabled' : ''}>${b ? 'Adding…' : 'Add partner'}</button></div></div>`;
}
// The Partner window: who can sign in, and everything shared with them (any cohort) with Stop sharing.
// Only for an Active partner/advertiser (the Status picked in the window, before Save), unless they still have sign-in
// emails or something shared: then it stays, with a note, so access is never hidden while it's on.
const PT_ACTIVE = 'Active partner/advertiser';
function ptShareSection(it) {
  const mine = pvShares().filter(x => x.partnerId === it.id).sort((a, b) => a.cohort.localeCompare(b.cohort) || a.student.localeCompare(b.student));
  const active = S.drafts['pt-status'] === PT_ACTIVE, stillOn = mine.length || ptLogins(it).length || String(S.drafts['pt-logins'] || '').trim();
  if (!active && !stillOn) return '';
  return `<p class="mini-head cf-divider">Partner Progress View</p>
    ${active ? '' : '<p class="alert pv-alert">Not an active partner. Stop sharing and remove their emails if they shouldn’t see students.</p>'}
    <label class="field">Who can sign in<textarea id="pt-logins" data-draft="pt-logins" rows="2" placeholder="Their emails, one per line" autocomplete="off">${esc(S.drafts['pt-logins'] || '')}</textarea></label>
    <p class="muted small">They sign in at ${copyLine(PARTNER_PORTAL_URL.replace(/^https:\/\//, ''), 'Link')} with a code emailed to them.</p>
    ${mine.length ? `<ul class="pv-list pt-shares">${mine.map(x => `<li class="pv-line"><span class="pv-who"><b>${esc(x.cohort)}</b> <span class="muted">· ${x.student ? esc(x.student) : 'whole cohort'} · ${esc(x.level)}</span></span>
        <button class="link pv-stop" data-act="pvStop" data-id="${esc(x.id)}" ${S.ptEd.shareBusy ? 'disabled' : ''}>Stop sharing</button></li>`).join('')}</ul>`
      : '<p class="muted small">Nothing shared with them yet. Share a cohort from its Course Details, or one student from their pop-up.</p>'}`;
}
/* ---------- Partner messages (partners.elevateemsacademy.com ⇄ you) ----------
   One conversation per partner per cohort, in the app's database: partnerMsgs/<id> = { partnerId, partner, cohort, sid,
   student ('' = about the cohort), from ('partner' | 'elevate'), by, byName, text, at, editedAt, seenUs, seenThem }.
   Partners write from their site (the Partner Portal script saves it and emails you both). Your replies go through that
   same script (PARTNER_SCRIPT_URL in config.js) so it can email the partner; opening a conversation marks theirs read.
   Shown in: the Partners box (· N new), the Partner window (Messages), a student's pop-up (Partner notes, their tagged
   messages) and Course Details → Partners (Messages · N new). The email's Open in Admin link: ?pm=<message id>. */
let PM_LINK = new URLSearchParams(location.search).get('pm') || ''; // (the email's Open in Admin: that message's id)
if (PM_LINK) history.replaceState(null, '', location.pathname);
function pmStart() {
  if (S.pmWatching || !S.user) return;
  S.pmWatching = true;
  Store.watch('partnerMsgs', list => { S.pmAll = Array.isArray(list) ? list : []; pmDeepLink(); render(); });
}
function pmDeepLink() {
  if (!PM_LINK || !S.pmAll) return;
  const m = S.pmAll.find(x => x.id === PM_LINK);
  PM_LINK = '';
  if (m) pmOpenThread({ partnerId: m.partnerId, cohort: m.cohort, sid: '' });
  else toast('That message isn’t there anymore.');
}
const pmList = () => { pmStart(); return S.pmAll || []; };
const pmThread = (pid, cohort) => pmList().filter(m => m.partnerId === pid && m.cohort === cohort).sort((a, b) => a.at - b.at);
const pmNew = (pid, cohort) => pmList().filter(m => m.partnerId === pid && (!cohort || m.cohort === cohort) && m.from === 'partner' && !m.seenUs).length;
const pmOrg = pid => { const p = pvPartners().find(x => x.id === pid); return (p && (p.org || p.contact)) || ((pmList().find(m => m.partnerId === pid) || {}).partner) || 'Partner'; };
// The students a partner can see in a cohort (only known for the cohort that's open): for the "About" list.
function pmStudentsFor(pid, cohort) {
  if (cohort !== S.cohortKey || !S.sheet) return [];
  const mine = pvCohortShares(cohort).filter(x => x.partnerId === pid), whole = mine.some(x => !x.student);
  return students().filter(s => whole || mine.some(x => pvIsStudent(x, s)));
}
async function pmCall(action, params) {
  if (!Store.configured || typeof PARTNER_SCRIPT_URL === 'undefined' || /PASTE/.test(PARTNER_SCRIPT_URL)) { // sample mode: straight into the app's database
    if (action === 'adminMsgDelete') { await Store.del('partnerMsgs/' + params.id); return {}; }
    if (params.id) { await Store.set('partnerMsgs/' + params.id, { text: params.text, editedAt: Date.now() }); return {}; }
    const id = 'm' + Date.now();
    await Store.set('partnerMsgs/' + id, { partnerId: params.partnerId, partner: pmOrg(params.partnerId), cohort: params.cohort, sid: params.sid || '', student: params.student || '',
      from: 'elevate', by: (S.user && S.user.email) || '', byName: /^nbrown@/i.test((S.user && S.user.email) || '') ? 'Nick' : 'Bella', text: params.text, at: Date.now(), editedAt: null, seenUs: true, seenThem: false }, false);
    console.log('Sample mode: the partner would get an email that you replied.');
    return { id };
  }
  const token = await Store.idToken();
  const res = await fetch(PARTNER_SCRIPT_URL, { method: 'POST', body: JSON.stringify({ action, token, ...params }) });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error || 'The Partner Portal script didn’t answer.');
  return out;
}
// Open a conversation (partnerId null: pick which partner first, from Course Details with more than one).
function pmOpenThread(o) {
  S.pm = { partnerId: o.partnerId || null, cohort: o.cohort, sid: o.sid || '', text: '', tag: o.sid || '', edit: null, busy: false, err: '' };
  pmMarkRead(); render(); pmScroll();
}
function pmMarkRead() {
  const p = S.pm; if (!p || !p.partnerId) return;
  pmThread(p.partnerId, p.cohort).filter(m => m.from === 'partner' && !m.seenUs).forEach(m => { m.seenUs = true; Store.quiet.set('partnerMsgs/' + m.id, { seenUs: true }); });
}
const pmScroll = () => setTimeout(() => { const l = document.getElementById('pm-msgs'); if (l) l.scrollTop = l.scrollHeight; }, 30);
const pmWhen = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function pmMsg(m, { tag = true } = {}) {
  const p = S.pm || {}, ours = m.from === 'elevate';
  return `<li class="pm-msg ${ours ? 'ours' : ''}">
    <div class="pm-top"><b>${ours ? 'Elevate EMS' + (m.byName ? ' · ' + esc(m.byName) : '') : esc(m.partner || 'Partner') + (m.byName ? ' · ' + esc(m.byName) : '')}</b><span>${esc(pmWhen(m.at))}${m.editedAt ? ' · edited' : ''}${!ours && !m.seenUs ? ' · <b class="pm-new">new</b>' : ''}</span></div>
    ${tag && m.student ? `<span class="pm-tag">${esc(m.student)}</span>` : ''}
    ${p.edit === m.id ? `<textarea id="pm-edit" rows="3">${esc(m.text)}</textarea><div class="pm-acts"><button class="link" data-act="pmEditCancel">Cancel</button><button class="btn small primary" data-act="pmEditSave" data-id="${esc(m.id)}" ${p.busy ? 'disabled' : ''}>Save</button></div>`
      : `<p>${esc(m.text)}</p>${ours && S.pm ? `<div class="pm-acts"><button class="link" data-act="pmEdit" data-id="${esc(m.id)}">Edit</button><button class="link pm-del" data-act="pmDelete" data-id="${esc(m.id)}">Delete</button></div>` : ''}`}
  </li>`;
}
function pmModal() {
  const p = S.pm;
  if (!p.partnerId) { // Course Details with more than one partner: which conversation?
    const pids = [...new Set([...pvCohortShares(p.cohort).map(x => x.partnerId), ...pmList().filter(m => m.cohort === p.cohort).map(m => m.partnerId)])];
    return `<div class="overlay" data-act="pmClose"><div class="modal small-modal pm-modal" data-stop>
      <div class="modal-head"><h2>Partner messages<span class="pv-sub">${esc(p.cohort)}</span></h2><button class="x big" data-act="pmClose" aria-label="Close">×</button></div>
      <div class="modal-body pad-top"><ul class="checks inq-list">${pids.map(id => `<li class="inq-row" data-act="pmPick" data-id="${esc(id)}"><span class="inq-main"><span class="inq-name">${esc(pmOrg(id))}</span>
        <span class="inq-sub">${pmThread(id, p.cohort).length} message${pmThread(id, p.cohort).length === 1 ? '' : 's'}${pmNew(id, p.cohort) ? ' · ' + pmNew(id, p.cohort) + ' new' : ''}</span></span></li>`).join('') || '<li class="empty">No partners on this cohort yet.</li>'}</ul></div></div></div>`;
  }
  const all = pmThread(p.partnerId, p.cohort), list = all.filter(m => !p.sid || m.sid === p.sid);
  const sts = pmStudentsFor(p.partnerId, p.cohort), named = new Map(all.filter(m => m.sid).map(m => [m.sid, m.student]));
  sts.forEach(s => named.set(s.sid, s.name));
  const stName = p.sid ? named.get(p.sid) || 'this student' : '';
  return `<div class="overlay" data-act="pmClose"><div class="modal small-modal pm-modal" data-stop>
    <div class="modal-head"><h2>${esc(pmOrg(p.partnerId))}<span class="pv-sub">${esc(p.cohort)} · messages</span></h2><button class="x big" data-act="pmClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${p.sid ? `<p class="muted small pm-filter">Showing messages about ${esc(stName)} · <button class="link" data-act="pmAll">Show all</button></p>` : ''}
      <ul class="pm-msgs" id="pm-msgs">${list.map(m => pmMsg(m, { tag: !p.sid })).join('') || `<li class="muted small pm-empty">No messages ${p.sid ? 'about them ' : ''}yet.</li>`}</ul>
      <div class="pm-new-box">
        <label class="pm-about">About <select id="pm-tag"><option value="">The course itself</option>${[...named].sort((a, b) => a[1].localeCompare(b[1])).map(([sid, n]) => `<option value="${esc(sid)}" ${sid === p.tag ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <textarea id="pm-text" rows="3" placeholder="Write to ${esc(pmOrg(p.partnerId))}…">${esc(p.text || '')}</textarea>
        ${p.err ? `<p class="alert">${esc(p.err)}</p>` : ''}
        <p class="muted small pm-hint">They get an email that you replied (not the message itself).</p>
      </div>
    </div>
    <div class="modal-foot"><button class="btn primary" data-act="pmSend" ${p.busy ? 'disabled' : ''}>${p.busy ? 'Sending…' : 'Send'}</button></div>
  </div></div>`;
}
// A student's pop-up → Partner notes: the messages tagged with them, from each partner that can see them.
function pmStudentSection(s) {
  const shares = pvCohortShares(S.cohortKey).filter(x => !x.student || pvIsStudent(x, s));
  const pids = [...new Set([...shares.map(x => x.partnerId), ...pmList().filter(m => m.cohort === S.cohortKey && m.sid === s.sid).map(m => m.partnerId)])];
  if (!pids.length) return '';
  return `<section class="sp-card sp-wide pm-sec"><h3>Partner notes <span class="muted small">messages about ${esc(firstName(s.name))} with their partner</span></h3>
    ${pids.map(pid => { const msgs = pmThread(pid, S.cohortKey).filter(m => m.sid === s.sid), n = msgs.filter(m => m.from === 'partner' && !m.seenUs).length;
      return `<div class="pm-sp"><div class="pm-sp-head"><b>${esc(pmOrg(pid))}</b>${n ? `<span class="pm-new">${n} new</span>` : ''}
        <button class="btn small" data-act="pmOpen" data-pid="${esc(pid)}" data-cohort="${esc(S.cohortKey)}" data-sid="${esc(s.sid)}">${msgs.length ? 'Open · reply' : 'Write to them'}</button></div>
        ${msgs.length ? `<ul class="pm-msgs pm-inline">${msgs.slice(-3).map(m => pmMsg(m, { tag: false })).join('')}</ul>${msgs.length > 3 ? `<p class="muted small">${msgs.length - 3} earlier · Open to see all</p>` : ''}` : '<p class="muted small">No messages about them yet.</p>'}</div>`; }).join('')}
  </section>`;
}
// The Partner window → Messages: one line per cohort (shared, or with messages).
function pmPartnerSection(it) {
  const cohorts = [...new Set([...pvShares().filter(x => x.partnerId === it.id).map(x => x.cohort), ...pmList().filter(m => m.partnerId === it.id).map(m => m.cohort)])].sort();
  if (!cohorts.length) return '';
  return `<p class="mini-head cf-divider">Messages</p><ul class="checks inq-list">${cohorts.map(c => { const t = pmThread(it.id, c), n = pmNew(it.id, c), last = t[t.length - 1];
    return `<li class="inq-row" data-act="pmOpen" data-pid="${esc(it.id)}" data-cohort="${esc(c)}"><span class="inq-main"><span class="inq-name">${esc(c)}${n ? ` <span class="pm-new">${n} new</span>` : ''}</span>
      <span class="inq-sub">${t.length ? t.length + ' message' + (t.length === 1 ? '' : 's') + ' · last ' + esc(pmWhen(last.at)) + (last.student ? ' · ' + esc(last.student) : '') : 'No messages yet · tap to write'}</span></span></li>`; }).join('')}</ul>`;
}
async function pmAct(a, el) {
  const d = el.dataset || {}, p = S.pm;
  if (a === 'pmOpen') { pmOpenThread({ partnerId: d.pid || null, cohort: d.cohort, sid: d.sid || '' }); return true; }
  if (a === 'pmPick') { p.partnerId = d.id; pmMarkRead(); render(); pmScroll(); return true; }
  if (a === 'pmClose') { if (p && !p.busy) { S.pm = null; render(); } return true; }
  if (a === 'pmAll') { p.sid = ''; render(); pmScroll(); return true; }
  if (a === 'pmEdit') { p.edit = d.id; render(); return true; }
  if (a === 'pmEditCancel') { p.edit = null; render(); return true; }
  if (a === 'pmEditSave' || a === 'pmDelete' || a === 'pmSend') {
    if (a === 'pmDelete' && !confirm('Delete this message? They won’t see it anymore either.')) return true;
    const text = a === 'pmEditSave' ? (document.getElementById('pm-edit') || {}).value : (document.getElementById('pm-text') || {}).value;
    if (a !== 'pmDelete' && !String(text || '').trim()) { p.err = 'Type a message first.'; render(); return true; }
    const sid = p.tag || '', named = pmThread(p.partnerId, p.cohort).find(m => m.sid === sid), st = pmStudentsFor(p.partnerId, p.cohort).find(s => s.sid === sid);
    p.busy = true; p.err = ''; render();
    try {
      if (a === 'pmDelete') await pmCall('adminMsgDelete', { id: d.id });
      else if (a === 'pmEditSave') await pmCall('adminMsgSave', { id: d.id, text });
      else { await pmCall('adminMsgSave', { partnerId: p.partnerId, cohort: p.cohort, sid, student: sid ? (st ? st.name : named ? named.student : '') : '', text }); p.text = ''; toast('Sent. They’ll get an email.'); }
      p.edit = null;
    } catch (err) { p.err = /unknown request/i.test(err.message) ? 'The Partner Portal script needs its new version deployed.' : err.message; }
    p.busy = false; render(); pmScroll(); return true;
  }
  return false;
}
const RELOAD = '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg>';
// calls: the Inquiries page (calls.html, Nick's phone shortcut): a search box, a big "Add a call",
// and a Calls / All switch (Calls = phone calls and voicemails, not the website forms).
function adminInquiryBox({ calls = false } = {}) {
  if (!S.inq && !S.inqAt) S.inq = keepCopy('inq'); // the last list at once; the fresh one replaces it
  if (!S.inqAt && !S.inqErr && !S.inqBusy) setTimeout(() => loadInquiries(), 0);
  else if (S.inqAt && Date.now() - S.inqAt > 5 * 60e3 && !S.inqBusy) setTimeout(() => loadInquiries(), 0); // fresh every 5 minutes while open
  if (!S.inqOpen) { try { S.inqOpen = JSON.parse(pref('inqOpen') || '{}'); } catch { S.inqOpen = {}; } } // (this device's last choice)
  const q = S.inq, open = S.inqOpen;
  // Phone filter (Inquiries page): calls, voicemails, missed calls and texts only (no website forms or emails).
  const items = (q ? q.items : []).filter(x => !calls || !S.inqCallsOnly || !['Website', 'Email'].includes(x.source));
  const term = calls ? String(S.drafts['inq-search'] || '').trim().toLowerCase() : '', digits = term.replace(/\D/g, '');
  const found = term ? items.filter(x => [x.name, x.email, x.notes, x.message, x.cohort].some(v => String(v || '').toLowerCase().includes(term))
    || (digits.length >= 3 && String(x.phone || '').replace(/\D/g, '').includes(digits))) : null;
  const of = st => items.filter(x => inqStatus(x) === st && !inqLater(x));
  const later = items.filter(inqLater).sort((a, b) => a.followUp < b.followUp ? -1 : 1);
  const waiting = items.filter(x => x.reply === 'Waiting').length;
  const row = x => `<li class="inq-row" data-act="inqOpen" data-id="${esc(x.id)}">
      <span class="inq-ic" title="${esc(x.source)}">${LINK_ICONS[INQ_SOURCE_IC[x.source] || 'globe']}</span>
      <span class="inq-main"><span class="inq-name">${esc(x.name || x.phone || x.email || 'No name')}${x.pending ? PENDING_TAG : ''}</span>
        <span class="inq-sub">${[term ? inqStatus(x) : '', inqLastTalk(x) ? 'last talked ' + inqDate(inqLastTalk(x)) : inqDate(x.received), fuText(x.followUp), x.cohort, x.reply === 'Waiting' ? 'reply waiting' : /^Drafted/.test(x.reply) && x.status === 'Needs follow-up' ? 'reply drafted' : '', (lastNote(x) || {}).note || x.notes || x.message].filter(Boolean).map(esc).join(' · ')}</span></span>${inqStatus(x) === 'Missed call' ? `<button class="x inq-del" data-act="inqDelQuick" data-id="${esc(x.id)}" title="Delete (spam)" aria-label="Delete">×</button>` : ''}</li>`;
  // Missed calls (only when there are some) are always open; Needs follow-up (always listed, closed to start: the Follow
  // up button works through it), Plans to enroll, Responded, Enrolled and Close Out (last) open with a click (remembered
  // on this device), and the last four only show when someone's in them.
  const section = (st, always) => {
    const list = of(st), isOpen = always || open[st];
    if (!list.length && st !== 'Needs follow-up') return '';
    return `<p class="mini-head inq-sec ${always ? '' : 'toggle'}" ${always ? '' : `data-act="inqSec" data-s="${esc(st)}"`}>
        <span>${always ? '' : `<span class="inq-caret">${isOpen ? '▾' : '▸'}</span>`}${INQ_SECTION[st] || st}</span><span class="count">${list.length}</span></p>
      ${isOpen ? `<ul class="checks inq-list">${list.map(row).join('') || `<li class="empty">${st === 'Needs follow-up' ? 'All inquiries answered.' : 'None.'}</li>`}</ul>` : ''}`;
  };
  const lists = found ? `<p class="mini-head inq-sec"><span>Search</span><span class="count">${found.length}</span></p>
      <ul class="checks inq-list">${found.map(row).join('') || '<li class="empty">Nobody matches.</li>'}</ul>`
    : (of('Missed call').length ? section('Missed call', true) : '') + section('Needs follow-up')
      + (later.length ? `<p class="mini-head inq-sec toggle" data-act="inqSec" data-s="later"><span><span class="inq-caret">${open.later ? '▾' : '▸'}</span>Follow up later</span><span class="count">${later.length}</span></p>
        ${open.later ? `<ul class="checks inq-list">${later.map(row).join('')}</ul>` : ''}` : '')
      + section('Plans to enroll') + section('Responded') + section('Enrolled') + section('Close Out');
  if (!S.inqTab) S.inqTab = pref('inqTab') === 'partners' ? 'partners' : 'students';
  const pt = S.inqTab === 'partners';
  // Top left: Students / Partners (tap to switch; this device remembers). Under the title, a note when the other side
  // needs you: "Students: 2 missed calls, 1 needs follow-up. View →" / "Partners: 1 needs follow-up. View →".
  const tabs = `<button class="status-pill inq-tab ${pt ? 'pt' : ''}" data-act="inqTab" data-t="${pt ? 'students' : 'partners'}" title="Switch to ${pt ? 'Students' : 'Partners'}">${pt ? 'Partners' : 'Students'}</button>`;
  // The Inquiries phone page: Students | Partners side by side, the one you're on highlighted.
  const seg = `<div class="side-switch inq-seg" role="group" aria-label="Students or partners">
      <button class="${pt ? '' : 'on'}" data-act="inqTab" data-t="students">Students</button><button class="${pt ? 'on' : ''}" data-act="inqTab" data-t="partners">Partners</button></div>`;
  let otherNote = '';
  if (q && pt) {
    const mc = q.items.filter(x => inqStatus(x) === 'Missed call' && !inqLater(x)).length, nf = q.items.filter(x => inqStatus(x) === 'Needs follow-up' && !inqLater(x)).length;
    const bits = [mc ? mc + ' missed call' + (mc === 1 ? '' : 's') : '', nf ? nf + ' needs follow-up' : ''].filter(Boolean);
    if (bits.length) otherNote = '<b>Students:</b> ' + bits.join(', ') + '.';
  } else if (q) {
    const due = (q.partners || []).filter(ptDue).length;
    if (due) otherNote = '<b>Partners:</b> ' + due + ' needs follow-up.';
  }
  // Follow up (Students side): left, next to Students / Partners.
  const fuN = q && !pt ? fuDueCount() : 0;
  const fuBtn = q && !pt ? `<button class="btn tiny inq-fu-btn" data-act="fuOpen" title="${fuN ? fuN + ' to follow up with (class starts in the next 2 weeks)' : 'Nobody due right now'}">Follow up${fuN ? `<span class="fu-n">${fuN}</span>` : ''}</button>` : '';
  const otherBar = otherNote ? `<p class="em-note inq-other">${otherNote} <button class="link" data-act="inqTab" data-t="${pt ? 'students' : 'partners'}">View →</button></p>` : '';
  const tools = calls && q ? `<div class="calls-tools">
      <button class="btn primary calls-add" data-act="${pt ? 'ptNew' : 'inqNew'}">+ Inquiry</button>
      <input id="inq-search" class="calls-search" type="search" data-draft="inq-search" value="${esc(S.drafts['inq-search'] || '')}" placeholder="${pt ? 'Search partners' : 'Search name or phone'}" autocomplete="off" aria-label="Search">
    </div>` : '';
  return `<section class="box admin-inq ${calls ? 'calls-box' : ''}">
    ${adminHead(calls ? '' : 'Inquiries', (q && calls && !pt ? `<button class="eye inq-filter ${S.inqCallsOnly ? 'on' : ''}" data-act="inqCallsOnly" data-v="${S.inqCallsOnly ? 0 : 1}"
        title="${S.inqCallsOnly ? 'Showing calls, voicemails and texts · tap for all' : 'Showing all · tap for calls, voicemails and texts only'}" aria-label="${S.inqCallsOnly ? 'Show all' : 'Show calls only'}">${S.inqCallsOnly ? LINK_ICONS.phone : INQ_ALL_ICON}</button>`
      : q && !calls && !pt ? `<button class="eye" data-act="inqSetOpen" title="Reply settings: tuition, textbook, months" aria-label="Reply settings">${ICONS.pencil}</button>` : '')
      + `<button class="eye inq-reload ${S.inqBusy ? 'spin' : ''}" data-act="inqCheck" title="Check for new requests now" aria-label="Check for new requests now" ${S.inqBusy ? 'disabled' : ''}>${RELOAD}</button>`
      + (q && !calls ? (pt ? '<button class="add-plus small-plus" data-act="ptNew" title="Add an inquiry" aria-label="Add an inquiry">+</button>'
        : '<button class="add-plus small-plus" data-act="inqNew" title="Add an inquiry" aria-label="Add an inquiry">+</button>') : '')) // (the phone page has its big + Inquiry)
      .replace('<h2>', (q ? (calls ? seg + fuBtn : `<span class="status-wrap inq-left">${tabs}${fuBtn}</span>`) : '') + '<h2>')}
    ${otherBar}
    ${S.inqErr ? `<p class="em-note">${esc(S.inqErr)}</p>` : ''}
    ${q && !q.timerOn && !pt ? '<p class="em-note">The hourly check is off. In the Admin Apps Script, run <b>setupInquiryCheck</b> once.</p>' : ''}
    ${waiting && q.waitingReason && !pt ? `<p class="em-note">${waiting} reply draft${waiting === 1 ? '' : 's'} waiting: ${esc(q.waitingReason)}</p>` : ''}
    ${!q && !S.inqErr ? '<p class="empty">Loading…</p>' : ''}
    ${tools}${q ? (pt ? partnerLists(term) : lists) : ''}
  </section>`;
}
/* ---------- Follow up (the button on the Inquiries box) ----------
   One row per PERSON: Needs follow-up inquiries sharing an email or phone number are one person ("2 inquiries").
   Email tab: everyone with an email (on any of their inquiries); checked to start = their class (Interested in; blank =
   the soonest) starts in the next 2 weeks and no follow-up drafted yet; the rest of Needs follow-up under them,
   unchecked. Draft → the "Follow-up" template in your Gmail Drafts, one per person, as a reply in your last thread with
   them (draftFollowUps_ in Code.gs; all their inquiries get "Follow-up drafted"). Call tab: people with a phone and NO
   email (email first): tap to call, Log call notes it on all their inquiries. Tap a name: a pop-up with their whole
   message(s) (a website one cut short before Dec 31 is read again from its form email: inquiryMessage_). */
const FU_DRAFTED = x => /^Follow-up drafted/.test(x.reply || '');
// "first last" keys for a name (the same as Code.gs nameKeys_): "Malveaux, Jacob (Jake)" → jacob malveaux, jake malveaux.
function fuNameKeys(raw) {
  let s = String(raw || '').trim(); if (!s) return [];
  const nick = (s.match(/\(([^)]+)\)/) || [])[1] || '';
  s = s.replace(/\([^)]*\)/g, ' ');
  let first = '', last = '';
  if (s.includes(',')) { const [l, f] = s.split(','); last = l; first = f || ''; }
  else { const w = s.trim().split(/\s+/); first = w[0] || ''; last = w.length > 1 ? w[w.length - 1] : ''; }
  const clean = t => String(t || '').toLowerCase().replace(/[^a-z\s'-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const L = clean(last).pop() || '', F = clean(first)[0] || '', N = clean(nick)[0] || '';
  if (!F || !L) return [];
  return [F + ' ' + L].concat(N && N !== F ? [N + ' ' + L] : []);
}
// A current student? (S.fuWho: the Active / Upcoming rosters, read when Follow up opens.) { cohort, by } or null.
function fuStudent(p) {
  const w = S.fuWho; if (!w) return null;
  for (const x of p.items) {
    const e = String(x.email || '').trim().toLowerCase(), d = fuPhone(x);
    if (e && w.emails[e]) return { cohort: w.emails[e], by: 'email' };
    if (d && w.phones[d]) return { cohort: w.phones[d], by: 'phone' };
  }
  for (const x of p.items) { const k = fuNameKeys(x.name).find(n => w.names[n]); if (k) return { cohort: w.names[k], by: 'name' }; }
  return null;
}
const fuPhone = x => { const d = String(x.phone || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : ''; };
function fuPeople() {
  const q = S.inq || {}, days = q.cohortDays || {}, today = todayIso(), soon = addDays(today, 14);
  const pool = (q.items || []).filter(x => inqStatus(x) === 'Needs follow-up' && !inqLater(x));
  // Group by email or phone (either one matching joins them).
  const groups = [], byKey = {};
  pool.forEach(x => {
    const keys = [String(x.email || '').trim().toLowerCase(), fuPhone(x)].filter(k => k && (k.includes('@') || k.length === 10));
    let g = keys.map(k => byKey[k]).find(Boolean);
    if (!g) { g = { items: [] }; groups.push(g); }
    g.items.push(x); keys.forEach(k => { byKey[k] = g; });
  });
  const starts = x => (days[x.cohort || q.defaultCohort] || {}).firstDay || '';
  return groups.map(g => {
    const items = g.items.sort((x, y) => (y.received || '') < (x.received || '') ? -1 : 1), top = items[0];
    const st = items.map(starts).filter(Boolean).sort()[0] || '';
    return { key: top.id, ids: items.map(x => x.id), items, top, name: (items.find(x => x.name) || top).name || '',
      email: (items.find(x => /@/.test(x.email || '')) || {}).email || '', phone: (items.find(fuPhone) || {}).phone || '',
      cohort: (items.find(x => x.cohort) || {}).cohort || '', starts: st, soon: !!st && st >= today && st <= soon,
      drafted: items.some(FU_DRAFTED), draftedOn: (items.filter(FU_DRAFTED).map(x => String(x.reply).slice(-10)).sort().pop() || ''),
      talked: items.map(inqLastTalk).filter(Boolean).sort().pop() || '', came: items.map(x => x.received).filter(Boolean).sort().pop() || '',
      touched: items.flatMap(x => [x.received, ...inqContacts(x).filter(c => c.by !== 'Automatic' || /emailed|found in sent/i.test(c.note || '')).map(c => c.d)]).filter(isIsoDate).sort().pop() || '' };
  });
}
// This round = from 2 weeks before their class starts. Done for this round: drafted (or talked to) since it began.
// Talked to in the last 7 days (a call or note, an email found in Sent, or they only just came in): not suggested.
function fuState(p) {
  const today = todayIso(), round = p.starts ? addDays(p.starts, -14) : addDays(today, -14), week = addDays(today, -7);
  const drafted = !!p.draftedOn && p.draftedOn >= round, recent = !!p.touched && (p.touched >= week || p.touched >= round);
  return { drafted, recent };
}
// The next follow-up round: 2 weeks before the next cohort that starts after this one's window.
function fuNextRound() {
  const q = S.inq || {}, today = todayIso();
  const next = Object.entries(q.cohortDays || {}).map(([k, v]) => ({ k, at: v.firstDay ? addDays(v.firstDay, -14) : '' })).filter(c => c.at && c.at > today).sort((a, b) => a.at < b.at ? -1 : 1)[0];
  return next ? `Next round: ${inqDate(next.at)} (2 weeks before ${next.k}).` : '';
}
const fuDueCount = () => S.inq ? fuLists('email').soon.length + fuLists('call').soon.length : 0;
function fuLists(kind = 'email') {
  // (email first: a phone number that has an email on ANY of their inquiries, even one already Responded, isn't a call)
  const emailed = new Set(((S.inq || {}).items || []).filter(x => /@/.test(x.email || '')).map(fuPhone).filter(Boolean));
  const ppl = fuPeople().filter(p => kind === 'call' ? !p.email && fuPhone(p) && !emailed.has(fuPhone(p)) : !!p.email)
    .map(p => Object.assign(p, { student: fuStudent(p) })).filter(p => !p.student || p.student.by === 'name'); // (on a roster by email / phone: left out)
  const isSoon = p => { const st = fuState(p); return p.soon && !st.drafted && !st.recent; };
  return { soon: ppl.filter(isSoon), rest: ppl.filter(p => !isSoon(p)) };
}
function fuStart() {
  S.fu = { tab: pref('fuTab') === 'call' ? 'call' : 'email', picked: new Set(), busy: false, skipped: null, restOpen: false, checking: !S.fuWho };
  const pick = () => { if (S.fu) { S.fu.picked = new Set(fuLists().soon.filter(p => !p.student).map(p => p.key)); S.fu.checking = false; render(); } };
  if (S.fuWho && Date.now() - (S.fuWhoAt || 0) < 5 * 60e3) { pick(); return; }
  render();
  Sheets.studentMatch().then(r => { S.fuWho = r.who || { emails: {}, phones: {}, names: {} }; S.fuWhoAt = Date.now(); pick(); })
    .catch(err => { if (S.fu) { S.fu.checking = false; S.fu.rosterErr = /unknown request/i.test(err.message) ? 'the Admin Apps Script needs its new version deployed' : err.message; pick(); } });
}
const fuTel = ph => { const d = String(ph || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? '+1' + d : ''; };
function fuModal() {
  const f = S.fu, call = f.tab === 'call', { soon, rest } = fuLists(f.tab), n = [...f.picked].filter(k => soon.concat(rest).some(p => p.key === k)).length;
  const tabs = `<div class="side-switch fu-tabs" role="group" aria-label="Email or call"><button class="${call ? '' : 'on'}" data-act="fuTab" data-t="email">Email</button><button class="${call ? 'on' : ''}" data-act="fuTab" data-t="call">Call</button></div>`;
  const row = p => {
    const bits = [p.cohort, p.starts ? 'starts ' + inqDate(p.starts) : '', p.talked ? 'last talked ' + inqDate(p.talked) : 'came in ' + inqDate(p.came),
      p.items.length > 1 ? p.items.length + ' inquiries' : '', p.drafted ? 'follow-up drafted ' + inqDate(p.draftedOn) : '',
      !p.drafted && fuState(p).recent && p.soon ? 'talked ' + inqDate(p.touched) : ''].filter(Boolean);
    const tag = p.student ? `<span class="fu-stu" title="Same name as a student on the ${esc(p.student.cohort)} roster">Possible student: ${esc(p.student.cohort)}</span>` : '';
    return `<li class="fu-row">${call ? '' : `<label class="fu-check">${circle(f.picked.has(p.key), `data-act="fuPick" data-id="${esc(p.key)}" aria-label="Include ${esc(p.name || p.email)}"`)}</label>`}
      <div class="fu-main"><div class="fu-line"><button class="fu-name" data-act="fuToggle" data-id="${esc(p.key)}" title="See their message"><b>${esc(p.name || p.phone || p.email)}${tag}</b><span class="muted small">${bits.map(esc).join(' · ')}</span></button>
        ${call ? `<span class="fu-call-acts">${fuTel(p.phone) ? `<a class="fu-tel" href="tel:${fuTel(p.phone)}">${LINK_ICONS.phone}${esc(p.phone)}</a>` : ''}<button class="btn tiny fu-log" data-act="fuLog" data-id="${esc(p.key)}">Log call</button></span>` : ''}</div></div></li>`;
  };
  const restList = rest.length ? `<p class="mini-head fu-head toggle" data-act="fuRest"><span><span class="inq-caret">${f.restOpen ? '▾' : '▸'}</span>Others in Needs follow-up</span><span class="count">${rest.length}</span></p>
      ${f.restOpen ? `<ul class="fu-list">${rest.map(row).join('')}</ul>` : ''}` : '';
  return `<div class="overlay" data-act="fuClose"><div class="modal small-modal fu-modal" data-stop>
    <div class="modal-head"><h2>Follow up</h2>${tabs}<button class="x big" data-act="fuClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${!call && f.skipped ? `<div class="alert">Couldn’t draft ${f.skipped.length === 1 ? 'one' : f.skipped.length}: ${f.skipped.map(k => `<b>${esc(k.name)}</b> (${esc(k.why)})`).join(', ')}</div>` : ''}
      ${f.checking ? '<p class="muted small fu-checking">Checking against the current rosters…</p>' : f.rosterErr ? `<p class="em-note">Couldn’t check the rosters (${esc(f.rosterErr)}). Drafting still checks them.</p>` : ''}
      <p class="mini-head fu-head"><span>Class starts in the next 2 weeks</span><span class="count">${soon.length}</span></p>
      <ul class="fu-list">${soon.map(row).join('') || `<li class="empty">Nobody to ${call ? 'call' : 'follow up with'} right now.${fuNextRound() ? ' ' + esc(fuNextRound()) : ''}</li>`}</ul>
      ${restList}
      <p class="muted small fu-note">${call ? 'Only people without an email are here (anyone with one is on Email). Tap a number to call; <b>Log call</b> notes what happened, and once they’re not Needs follow-up they come off this list.'
        : 'One draft per person, as a reply in your last email thread with them, using the <b>Follow-up</b> template (Email Templates). Nothing is sent.'}</p>
    </div>
    ${call ? '' : `<div class="modal-foot"><span></span><button class="btn primary" data-act="fuDraft" ${n && !f.busy && !f.checking ? '' : 'disabled'}>${f.busy ? 'Drafting…' : f.checking ? 'Checking…' : `Draft ${n} follow-up${n === 1 ? '' : 's'}`}</button></div>`}
  </div></div>`;
}
// Their message(s), on top of the Follow up pop-up. Website ones are read again (once) for the whole text.
function fuMsgModal() {
  const p = fuPeople().find(x => x.key === S.fuMsg.key);
  if (!p) return '';
  const notes = p.items.flatMap(x => inqContacts(x).filter(c => c.note && c.by !== 'Automatic')).sort((a, b) => (a.d || '') < (b.d || '') ? -1 : 1), last = notes[notes.length - 1];
  const msgs = p.items.map(x => `<div class="fu-m"><p class="fu-lbl">${esc(x.source || 'Inquiry')} · ${esc(inqDate(x.received))}${x.cohort ? ' · ' + esc(x.cohort) : ''}</p>
      <p class="fu-msg">${x.message ? esc(x.message) : `<span class="muted">No message (${esc(String(x.source || 'call').toLowerCase())}).</span>`}${(S.fuMsgBusy || {})[x.id] ? ' <span class="muted small">· getting the whole message…</span>' : ''}</p></div>`).join('');
  return `<div class="overlay fu-msg-overlay" data-act="fuMsgClose"><div class="modal small-modal fu-msg-modal" data-stop>
    <div class="modal-head"><h2>${esc(p.name || p.email || p.phone)}</h2><button class="x big" data-act="fuMsgClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <p class="fu-contact">${[p.email ? `<a href="mailto:${esc(p.email)}" data-chrome>${esc(p.email)}</a>` : '', fuTel(p.phone) ? `<a href="tel:${fuTel(p.phone)}">${esc(p.phone)}</a>` : ''].filter(Boolean).join(' · ')}</p>
      ${msgs}
      ${last || p.top.notes ? `<div class="fu-m"><p class="fu-lbl">Your last note</p><p class="fu-msg">${esc(last ? inqDate(last.d) + ' · ' + last.note : p.top.notes)}</p></div>` : ''}
    </div>
  </div></div>`;
}
async function fuFetchMsgs(p) {
  S.fuMsgBusy = S.fuMsgBusy || {}; S.fuMsgDone = S.fuMsgDone || {};
  const want = p.items.filter(x => x.source === 'Website' && !S.fuMsgDone[x.id]);
  if (!want.length) return;
  want.forEach(x => { S.fuMsgBusy[x.id] = true; S.fuMsgDone[x.id] = true; }); render();
  await Promise.all(want.map(async x => {
    try {
      const r = await Sheets.inquiryMessage(x.id), list = S.inq.items, i = list.findIndex(y => y.id === x.id);
      if (r && r.item && i >= 0) list[i] = r.item;
    } catch (err) { S.fuMsgDone[x.id] = false; console.warn('Whole message not read: ' + err.message); }
    delete S.fuMsgBusy[x.id];
  }));
  keepCopy('inq', S.inq); render();
}
async function fuAct(a, el) {
  const d = (el && el.dataset) || {}, f = S.fu;
  if (a === 'fuOpen') { fuStart(); return true; }
  if (a === 'fuMsgClose') { S.fuMsg = null; render(); return true; }
  if (!f) return true;
  if (a === 'fuClose') { if (!f.busy) { S.fu = null; render(); } return true; }
  if (a === 'fuPick') { el.checked ? f.picked.add(d.id) : f.picked.delete(d.id); render(); return true; }
  if (a === 'fuToggle') { const p = fuPeople().find(x => x.key === d.id); if (p) { S.fuMsg = { key: p.key }; render(); fuFetchMsgs(p); } return true; }
  if (a === 'fuTab') { f.tab = d.t === 'call' ? 'call' : 'email'; pref('fuTab', f.tab); render(); return true; }
  if (a === 'fuRest') { f.restOpen = !f.restOpen; render(); return true; }
  if (a === 'fuLog') { // the Log a Contact window (p 'fu'), status Responded to start; saved on all their inquiries
    const p = fuPeople().find(x => x.key === d.id); if (!p) return true;
    S.fuLogEd = { item: p.top, others: p.ids.filter(id => id !== p.top.id) };
    S.drafts['lg-date'] = todayIso(); S.drafts['lg-note'] = ''; S.drafts['lg-status'] = 'Responded'; S.drafts['fu-follow'] = '';
    S.logEd = { p: 'fu', busy: false }; render(); setTimeout(() => { const e2 = document.getElementById('lg-note'); if (e2) e2.focus(); }, 0); return true;
  }
  if (a === 'fuDraft') {
    if (f.busy) return true;
    if (f.checking) return true;
    const ppl = fuLists('email').soon.concat(fuLists('email').rest), chosen = ppl.filter(p => f.picked.has(p.key) && p.email);
    const emailIds = p => p.ids.filter(id => /@/.test((S.inq.items.find(x => x.id === id) || {}).email || ''));
    const ids = chosen.flatMap(emailIds), okNames = chosen.filter(p => p.student).flatMap(emailIds); // (a possible student you checked on purpose)
    if (!ids.length) return true;
    f.busy = true; f.skipped = null; render();
    try {
      const r = await Sheets.draftFollowUps(ids, okNames), list = S.inq.items;
      (r.items || []).forEach(o => { const i = list.findIndex(x => x.id === o.id); if (i >= 0) list[i] = o; });
      keepCopy('inq', S.inq);
      if (r.made) toast(`${r.made} follow-up draft${r.made === 1 ? '' : 's'} in your Gmail Drafts.`);
      if (r.skipped && r.skipped.length) { f.busy = false; f.skipped = r.skipped; f.picked = new Set([...f.picked].filter(k => !(r.items || []).some(o => o.id === k))); }
      else S.fu = null;
    } catch (err) {
      f.busy = false;
      alert('Couldn’t make the drafts: ' + (/unknown request/i.test(err.message) ? 'the Admin Apps Script needs its new version deployed.' : err.message));
    }
    render(); return true;
  }
  return false;
}
// The whole Inquiries page (calls.html): just Info Requests, sized for a phone.
function callsShell() {
  if (S.inqCallsOnly === undefined) S.inqCallsOnly = pref('inqCallsOnly') === '1'; // this device's last choice (All until switched)
  return `<header class="calls-top"><img src="logo.png" alt=""><h1>Inquiries</h1></header>
  <main class="calls-wrap">${offlineBar()}${adminInquiryBox({ calls: true })}
    <p class="calls-foot"><a href="./" class="link">Open the full app</a> · <button class="link" data-act="signout">Sign out</button></p></main>
  ${adminModals()}${S.dueEd ? dueModal() : ''}`;
}
// Calling someone back goes through Google Voice (on gbrown@), with their number ready to call.
// On a computer that's the Google Voice site; on an iPhone the link should open the Voice app.
const GV_ACCOUNT = 'gbrown@elevateemsacademy.com';
function gvUrl(phone) {
  const d = String(phone || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return d.length === 10 ? `https://voice.google.com/calls?a=nc,%2B1${d}&authuser=${encodeURIComponent(GV_ACCOUNT)}` : '';
}
// Contact history in a request's window: every time you talked (newest first); + opens Log a Contact on top.
function inqHistory(it, e, p = 'ie2') {
  const list = [...inqContacts(it)].reverse();
  return `<div class="inq-hist"><p class="mini-head with-plus">Contact history
      <button class="add-plus small-plus" data-act="logOpen" data-p="${p}" title="Log a contact" aria-label="Log a contact">+</button></p>
    <ul class="inq-hist-list">${list.map((c, j) => `<li class="hist-line" data-act="histOpen" data-p="${p}" data-i="${list.length - 1 - j}" title="Tap to change or delete"><b>${esc(inqDate(c.d))}</b> · ${esc(c.by || '')}${c.note ? ' · ' + esc(c.note) : ' · <i class="muted">(blank)</i>'}</li>`).join('') || '<li class="muted">Nothing logged yet.</li>'}</ul></div>`;
}
// One contact history line (tap it in the list): fix its date or what happened, or delete it. i: its place in the
// saved list (oldest first); the line as it was goes along so a line changed elsewhere meanwhile isn't touched.
function histEdModal() {
  const H = S.histEd;
  return `<div class="overlay log-overlay" data-act="histClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Contact history</h2><button class="x big" data-act="histClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <div class="inq-fields two">
        <div class="field">When<span class="ai-date">${datePicker('he-date', { title: 'Date' })}</span></div>
        <div class="field">Who<span class="hist-by">${esc(H.orig.by || '—')}</span></div>
      </div>
      <label class="field">What happened<textarea id="he-note" data-draft="he-note" rows="4">${esc(S.drafts['he-note'] || '')}</textarea></label>
    </div>
    <div class="modal-foot"><button class="link" data-act="histDel" ${H.busy ? 'disabled' : ''}>Delete line</button>
      <button class="btn primary" data-act="histSave" ${H.busy ? 'disabled' : ''}>${H.busy ? 'Saving…' : 'Save'}</button></div>
  </div></div>`;
}
// Log a Contact (over an inquiry's or partner's window): when, what happened, the status now. Saves right away.
function logContactModal() {
  const L = S.logEd, p = L.p, sts = p === 'pt' ? PT_STATUSES : INQ_STATUSES;
  return `<div class="overlay log-overlay" data-act="logClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Log a Contact</h2><button class="x big" data-act="logClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <div class="inq-fields two">
        <div class="field">When<span class="ai-date">${datePicker('lg-date', { title: 'Date you talked' })}</span></div>
        <label class="field">Status<select id="lg-status" data-draft="lg-status">${sts.map(st => `<option ${S.drafts['lg-status'] === st ? 'selected' : ''}>${st}</option>`).join('')}</select></label>
      </div>
      <label class="field">What happened<input id="lg-note" data-draft="lg-note" value="${esc(S.drafts['lg-note'] || '')}" placeholder="${p === 'pt' ? 'e.g. Sent the quote, they’ll ask their board' : 'e.g. Called back, wants Spring 2027 dates'}" autocomplete="off"></label>
      ${(S.drafts[p + '-follow'] || '') ? '<p class="muted small">Their follow-up date clears (pick a new one in their window if you want one).</p>' : ''}
    </div>
    <div class="modal-foot"><button class="btn primary" data-act="logSave" ${L.busy ? 'disabled' : ''}>${L.busy ? 'Saving…' : 'Log it'}</button></div>
  </div></div>`;
}
// "Interested in": the current cohorts, the next 2 seasons after the last one (Summer 2027, Fall 2027…), and any other
// training you've typed before (Psychomotor exam, CPR…), so it's only typed once.
const INQ_SEASONS = ['Spring', 'Summer', 'Fall'];
function inqInterestOptions(it = {}) {
  const have = [...new Set([...(S.inq ? S.inq.cohorts : []), S.inq && S.inq.defaultCohort, it.cohort].filter(Boolean))];
  const ranked = [...new Set([...have, ...S.cohorts.map(c => c.key)])].filter(k => cohortRank(k) != null).sort((a, b) => cohortRank(a) - cohortRank(b));
  const next = [];
  const last = ranked[ranked.length - 1];
  if (last) {
    let [season, year] = last.split(/\s+/); let i = INQ_SEASONS.findIndex(x => x.toLowerCase() === season.toLowerCase()); year = Number(year);
    if (i < 0) i = 2;
    for (let n = 0; n < 2; n++) { i++; if (i > 2) { i = 0; year++; } next.push(INQ_SEASONS[i] + ' ' + year); }
  }
  const typed = [...new Set(((S.inq && S.inq.items) || []).map(x => String(x.cohort || '').trim()).filter(c => c && cohortRank(c) == null))].sort();
  return [...new Set([...have, ...next, ...typed])];
}
// One request: status, who, cohort, notes (and what they wrote or said). New = a call you're adding.
function inqEdModal() {
  const e = S.inqEd, it = e.item || {}, v = k => esc(S.drafts['ie2-' + k] ?? '');
  return `<div class="overlay" data-act="inqEdClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${e.isNew ? `Add an Inquiry <span class="inq-src">${NEW_INQ_SOURCES.map(x => `<button class="eye ${S.drafts['ie2-source'] === x ? 'on' : ''}" data-act="inqSource" data-s="${x}" title="${x}" aria-label="${x}" aria-pressed="${S.drafts['ie2-source'] === x}">${SOURCE_ICONS[x]()}</button>`).join('')}</span>` : esc(it.name || it.phone || it.email || 'Inquiry')}${!e.isNew && gvUrl(it.phone)
      ? ` <a class="eye inq-gv" href="${gvUrl(it.phone)}" target="_blank" rel="noopener" data-chrome title="Call ${esc(it.phone)} with Google Voice" aria-label="Call ${esc(it.phone)} with Google Voice">${LINK_ICONS.phone}</a>` : ''}</h2>
      <button class="x big" data-act="inqEdClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${e.isNew ? '' : `<p class="muted small">${esc(it.source)} · ${esc(inqDate(it.received))}${it.reply ? ' · reply ' + esc(it.reply.toLowerCase()) : ''}</p>`}
      ${it.message ? `<p class="inq-msg">${esc(it.message)}</p>` : ''}
      ${e.isNew ? `<div class="inq-status two">${NEW_CALL_STATUSES.filter(st => st !== 'Missed call' || S.drafts['ie2-source'] === 'Call').map(st => `<button class="chip ${S.drafts['ie2-status'] === st ? 'on' : ''}" data-act="inqStatus" data-s="${esc(st)}">${st}</button>`).join('')}</div>`
        : `<label class="field inq-status-pick">Status<select id="ie2-status" data-draft="ie2-status">${INQ_STATUSES.map(st => `<option ${S.drafts['ie2-status'] === st ? 'selected' : ''}>${st}</option>`).join('')}</select></label>`}
      <div class="inq-fields two">
        <label class="field">Name<input id="ie2-name" data-draft="ie2-name" value="${v('name')}" autocomplete="off"></label>
        <label class="field">Phone<input id="ie2-phone" data-draft="ie2-phone" value="${v('phone')}" autocomplete="off" inputmode="tel"></label>
        <label class="field">Email<input id="ie2-email" data-draft="ie2-email" value="${v('email')}" autocomplete="off"></label>
        <label class="field">Interested in<select id="ie2-cohort" data-draft="ie2-cohort"><option value="">Not sure yet</option>${inqInterestOptions(it).map(c => `<option ${S.drafts['ie2-cohort'] === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__other" ${S.drafts['ie2-cohort'] === '__other' ? 'selected' : ''}>Type another…</option></select></label>
        ${S.drafts['ie2-cohort'] === '__other' ? `<label class="field">Training<input id="ie2-cohort-other" data-draft="ie2-cohort-other" value="${v('cohort-other')}" placeholder="e.g. Psychomotor exam, CPR" autocomplete="off"></label>` : ''}
      </div>
      ${e.isNew ? `<div class="field">Date of the ${(S.drafts['ie2-source'] || 'Call').toLowerCase()}<span class="ai-date">${datePicker('ie2-received', { title: 'Date of the ' + (S.drafts['ie2-source'] || 'Call').toLowerCase() })}</span></div>` : ''}
      ${e.isNew && S.drafts['ie2-source'] === 'Email' ? `<label class="field">What they wrote<textarea id="ie2-message" data-draft="ie2-message" rows="4" placeholder="Paste their email (optional)">${v('message')}</textarea></label>` : ''}
      <label class="field">Notes<textarea id="ie2-notes" data-draft="ie2-notes" rows="4" placeholder="What they asked, when to call back…">${v('notes')}</textarea></label>
      ${followUpField('ie2-follow', inqAutoFollow(it, S.drafts['ie2-status'], S.drafts['ie2-cohort']))}
      ${e.isNew ? '' : inqHistory(it, e)}
    </div>
    <div class="modal-foot">${e.isNew ? '' : `<button class="trash-btn foot-trash" data-act="inqDelete" title="Delete" aria-label="Delete">${ICONS.trash}</button>`}
      ${!e.isNew && /@/.test(it.email || '') ? `<button class="btn inq-draft" data-act="inqDraft" ${e.drafting || e.busy ? 'disabled' : ''} title="The info-request reply, in your Gmail Drafts, about the class under Interested in (the soonest class if blank)">${e.drafting ? 'Drafting…' : (/^Drafted/.test(it.reply || '') ? 'Draft again' : 'Draft info request reply') + ((it.cohort && !/^not sure/i.test(it.cohort)) || (S.inq && S.inq.defaultCohort) ? ' · ' + esc((it.cohort && !/^not sure/i.test(it.cohort)) ? it.cohort : S.inq.defaultCohort) : '')}</button>` : ''}
      <button class="btn primary" data-act="inqSave" ${e.busy ? 'disabled' : ''}>${e.busy ? 'Saving…' : e.isNew ? 'Add ' + (S.drafts['ie2-source'] || 'Call').toLowerCase() : 'Save'}</button></div>
  </div></div>`;
}
function inqSetModal() {
  const v = k => esc(S.drafts['iq-' + k] ?? '');
  const sel = (k, cur) => `<select id="iq-${k}" data-draft="iq-${k}">${MONTH_NAMES.map(m => `<option ${m === cur ? 'selected' : ''}>${m}</option>`).join('')}</select>`;
  return `<div class="overlay" data-act="inqSetClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Inquiry Replies</h2><button class="x big" data-act="inqSetClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      <p class="muted small">What the reply drafts say. Dates come from the cohorts’ Course Details.</p>
      <div class="inq-fields">
        <label class="field">Tuition<input id="iq-tuition" data-draft="iq-tuition" value="${v('tuition')}"></label>
        <label class="field">Textbook (about)<input id="iq-textbook" data-draft="iq-textbook" value="${v('textbook')}"></label>
        <label class="field">Late orientation fee<input id="iq-lateFee" data-draft="iq-lateFee" value="${v('lateFee')}"></label>
      </div>
      <p class="mini-head">Usual months <span class="count">for a next cohort that isn’t added yet</span></p>
      <div class="inq-months"><span></span><b>Orientation</b><b>Academy Week</b>
        ${SEASONS_INQ.map(([k, label]) => `<span>${label}</span>${sel(k + '-0', S.drafts['iq-' + k + '-0'])}${sel(k + '-1', S.drafts['iq-' + k + '-1'])}`).join('')}</div>
    </div>
    <div class="modal-foot"><button class="btn primary" data-act="inqSetSave" ${S.inqSaving ? 'disabled' : ''}>${S.inqSaving ? 'Saving…' : 'Save'}</button></div>
  </div></div>`;
}

/* ---------- Sticky Notes ---------- */
// Sticky Notes' order: dragged ones keep `order`; ones never moved go newest first (and a new one goes first).
const noteKey = n => n.order != null ? n.order : -(n.created || 0);
function adminNotesBox() {
  return `<section class="box shaded admin-notes">
    ${adminHead('Bulletin', '<button class="add-plus small-plus" data-act="adminNoteAdd" title="New sticky note" aria-label="New sticky note">+</button>')}
    ${rpCard()}
    ${adminTodoCard()}
    ${privPsychCard()}
    ${stickiesHtml()}
    ${fbBulletinCard()}
  </section>`;
}
// The sticky notes themselves (the Admin page's Bulletin; a helper's Bulletin too, without reminders: those go to the
// Morning Email, which is Bella's).
function stickiesHtml() {
  const notes = [...S.adminNotes].sort((a, b) => noteKey(a) - noteKey(b)), bells = !amHelper();
  return `<div class="stickies">${notes.map(n => {
      const id = 'an-' + n.id, due = isIsoDate(n.remind) && n.remind <= todayIso();
      return `<div class="sticky c-${NOTE_COLORS.includes(n.color) ? n.color : 'yellow'}${due ? ' remind-due' : ''}" data-nid="${n.id}">
        <button class="x sticky-x" data-act="adminNoteDel" data-id="${n.id}" aria-label="Delete note">×</button>
        <div id="${id}" class="sticky-ed${noteBlank(n) ? ' is-empty' : ''}" contenteditable="true" data-anote="${n.id}" data-ph="Type a note" role="textbox" aria-multiline="true" aria-label="Sticky note">${noteHtml(n)}</div>
        <div class="sticky-foot"><span class="sticky-tools"><span class="ai-grip sticky-grip" data-ngrip title="Drag to move" aria-label="Drag to move">${ICONS.grip}</span>
          <button class="dot" data-act="adminNoteColor" data-id="${n.id}" title="Change color" aria-label="Change color"></button>
          ${isIsoDate(n.remind) || !bells ? '' : `<button class="sticky-bell" data-act="nrOpen" data-id="${n.id}" title="Remind me" aria-label="Remind me">${BELL}</button>`}</span>
          ${isIsoDate(n.remind) && bells ? `<button class="sticky-remind" data-act="nrOpen" data-id="${n.id}" title="${due ? 'Reminder is due: tap to move or clear it' : 'Reminder: tap to change'}">${BELL}${inqDate(n.remind)}</button>` : ''}</div>
      </div>`;
    }).join('') || '<p class="empty">No sticky notes. Tap + to add one.</p>'}</div>`;
}

/* ---------- Student Feedback, every cohort (bottom of the Bulletin) ----------
   The Student Feedback form's course questions and Nick's and Bella's ratings, all cohorts together (Test cohorts
   left out). One line here; the pop-up has Course (cohort by cohort, all-time, comments) and Nick & Bella. */
function fbReal() { // { cohortKey: [feedback answers] } without Test cohorts, newest cohort first
  watchAllEvals();
  return Object.entries(S.allEvals || {}).filter(([k, l]) => !isTestKey(k) && l.length)
    .sort(([a], [b]) => (cohortRank(b) ?? 0) - (cohortRank(a) ?? 0));
}
function fbBulletinCard() {
  const real = fbReal(), all = courseFeedback(real.flatMap(([k, l]) => l.map(e => ({ ...e, key: k }))));
  const course = all.program != null && all.aw != null ? (all.program + all.aw) / 2 : all.program ?? all.aw;
  const mean = a => { const v = FB_KEYS.map(([k]) => a[k]).filter(x => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const own = who => { const o = all.owners[who], m = o.n ? mean(o.avg) : null; return m != null ? `${who} ${m.toFixed(1)}` : ''; };
  const bits = [course != null ? 'Course ' + course.toFixed(1) : '', own('Nick'), own('Bella')].filter(Boolean);
  return `<button class="fb-card" data-act="fbAdminOpen"><span class="fb-card-title">Instructor &amp; Course Feedback <span class="fb-card-arrow">▸</span></span>
    ${bits.length ? `<span class="muted small">${bits.join(' · ')}</span>` : ''}</button>`; // (nothing yet from the Student Feedback form: just the title)
}
function fbAdminModal() {
  const tab = S.fbAdmin === 'owners' || S.fbAdmin === 'reviews' ? S.fbAdmin : 'course', real = fbReal();
  const tabs = `<div class="side-switch fb-tabs">${[['course', 'Course'], ['owners', 'Nick & Bella'], ['reviews', 'Module Reviews']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="fbAdminOpen" data-t="${k}">${l}</button>`).join('')}</div>`;
  const n1 = v => v != null ? v.toFixed(1) : '–';
  let body;
  if (tab === 'course') {
    const rows = real.map(([k, l]) => ({ k, f: courseFeedback(l) })), all = courseFeedback(real.flatMap(([k, l]) => l.map(e => ({ ...e, key: k }))));
    const said = (h, pick) => { const items = rows.flatMap(r => pick(r.f).map(x => ({ ...x, k: r.k })));
      return `<div class="cf-sec"><p class="cf-h">${h} <span class="muted small">${items.length}</span></p>${items.length ? `<ul class="cf-said">${items.map(x => `<li>${starBtn('cf:' + x.k + ':' + x.id + ':' + x.f, x.text, h + ' · ' + x.k)}${esc(x.text)} <span class="muted small">· ${esc(x.k)}</span></li>`).join('')}</ul>` : '<p class="muted small">None written yet.</p>'}</div>`; };
    body = !rows.length ? '<p class="muted">No feedback from a real cohort yet.</p>' : `
      <table class="roster fb-table"><thead><tr><th>Cohort</th><th class="c">Responses</th><th class="c">The Program</th><th class="c">Academy Week</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td><b>${esc(r.k)}</b></td><td class="c">${r.f.n}</td><td class="c">${n1(r.f.program)}</td><td class="c">${n1(r.f.aw)}</td></tr>`).join('')}
        <tr class="fb-total"><td><b>All cohorts</b></td><td class="c">${all.n}</td><td class="c"><b>${n1(all.program)}</b></td><td class="c"><b>${n1(all.aw)}</b></td></tr></tbody></table>
      <div class="cf-body">
        ${[['The Program', FB_PROGRAM, all.q.program], ['Academy Week', FB_AW, all.q.aw]].map(([h, qs, av]) => `<div class="cf-sec"><p class="cf-h">${h} <span class="muted small">all cohorts</span></p>
          <ul class="cf-qs">${qs.map((q, i) => `<li><span>${esc(q)}</span><b>${n1(av[i])}</b></li>`).join('')}</ul></div>`).join('')}
        ${said('What worked well', f => f.worked)}${said('Constructive criticism', f => f.criticism)}
      </div>`;
  } else if (tab === 'reviews') {
    body = moduleReviewsBody();
  } else {
    body = `<div class="cf-body">${['Nick', 'Bella'].map(who => {
      const f = fbFor(who), real2 = f.byCohort.filter(c => !c.test), comments = f.comments.filter(c => !c.test);
      return `<div class="cf-sec"><p class="cf-h">${who} <span class="muted small">${f.n} rating${f.n === 1 ? '' : 's'}</span></p>
        ${f.n ? `<ul class="cf-qs">${FB_KEYS.map(([k, l]) => `<li><span>${l}</span><b>${n1(f.avg[k])}</b></li>`).join('')}</ul>
          <p class="cf-h fb-sub">By cohort</p><ul class="cf-qs">${real2.map(c => `<li><span>${esc(c.key)} <span class="muted small">· ${c.n}</span></span><b>${n1(c.overall)}</b></li>`).join('')}</ul>
          <p class="cf-h fb-sub">Comments <span class="muted small">${comments.length}</span></p>
          ${comments.length ? `<ul class="cf-said">${comments.map(c => `<li>${starBtn('own:' + c.key + ':' + c.id + ':' + who, c.text, who + ' feedback · ' + c.key)}${esc(c.text)} <span class="muted small">· ${esc(c.key)}</span></li>`).join('')}</ul>` : '<p class="muted small">None written yet.</p>'}`
        : '<p class="muted small">No ratings from a real cohort yet.</p>'}</div>`; }).join('')}</div>`;
  }
  return `<div class="overlay" data-act="fbAdminClose"><div class="modal fb-admin" data-stop>
    <div class="modal-head"><h2>Instructor &amp; Course Feedback</h2>${tabs}<button class="x big" data-act="fbAdminClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top" data-keep-scroll="fbAdmin">${body}</div></div></div>`;
}
/* ---------- Module Reviews (the "Module Evaluation" Google Form, read by the Admin script) ----------
   No ratings on that form: which module, the weakest and strongest presentation, and comments, all typed. Grouped by
   cohort (by the date it was sent) and module. Blank / "n/a" / "no" answers are left out. */
const MR_SKIP = /^(n\/?a|na|no|nope|none|nothing|no comments?|not really|nah|-+|\.+|(no(ne|thing)?,? )?not (at )?(this|the) (time|moment)|nothing (at )?(this|the) (time|moment))$/i;
const MR_SKIP_WORDS = ['n/a', 'na', 'n.a', 'no', 'nope', 'none', 'nothing', 'nah'];
const mrKeep = t => { const x = String(t || '').trim().replace(/[!.:)\s]+$/, ''); if (!x || MR_SKIP.test(x)) return false;
  const words = x.toLowerCase().split(/[\s,;\-–—]+/).map(w => w.replace(/[!.:)(]+$/, '')).filter(Boolean); // ("n/a none", "N/A - none")
  return !words.every(w => MR_SKIP_WORDS.includes(w)); };
// The last copy (kept on this computer) shows right away; a fresh read replaces it in the background, once per visit.
let mrFresh = false;
async function loadModuleReviews() {
  if (S.mrLoading) return;
  S.mrLoading = true; S.mrErr = ''; render();
  try { S.mr = await Sheets.moduleReviews(); mrFresh = true; keepCopy('modrev', S.mr); }
  catch (e) { if (!S.mr) S.mrErr = /unknown request/i.test(e.message) ? 'The Admin Apps Script needs its new version deployed.' : e.message; }
  S.mrLoading = false; render();
}
function moduleReviewsBody() {
  if (!S.mr) S.mr = keepCopy('modrev');
  if (!mrFresh && !S.mrLoading && !S.mrErr) setTimeout(loadModuleReviews, 0);
  if (S.mrErr) return `<div class="alert">${esc(S.mrErr)} <button class="btn small" data-act="mrReload">Try again</button></div>`;
  if (!S.mr) return '<p class="loading">Reading the Module Evaluation responses…</p>';
  const rows = S.mr.rows.filter(r => r.cohort), cohorts = [...new Set(rows.map(r => r.cohort))].reverse(); // (newest first)
  if (!cohorts.length) return '<p class="muted">No module reviews yet.</p>';
  const key = cohorts.includes(S.mrCohort) ? S.mrCohort : cohorts[0], mine = rows.filter(r => r.cohort === key);
  const mods = [...new Set(mine.map(r => r.module).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const when = at => parseIso(at.slice(0, 10)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const list = (h, m, f) => { const items = mine.filter(r => r.module === m && mrKeep(r[f])).sort((a, b) => b.at.localeCompare(a.at));
    return `<div class="mr-col"><p class="cf-h mr-h">${h} <span class="muted small">${items.length}</span></p>${items.length ? `<ul class="cf-said">${items.map(r =>
      `<li>${starBtn('mr:' + r.at + ':' + f, r[f], m + ' review · ' + key + (f === 'weakest' ? ' (weakest)' : f === 'strongest' ? ' (strongest)' : ''))}${esc(r[f])} <span class="muted small">· ${when(r.at)}</span></li>`).join('')}</ul>` : '<p class="muted small">None.</p>'}</div>`; };
  return `<div class="mr-top"><label class="mr-pick">Cohort <select data-mr="cohort" aria-label="Cohort">${cohorts.map(c => `<option ${c === key ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <span class="muted small">${mine.length} response${mine.length === 1 ? '' : 's'}</span>
      <button class="link small" data-act="adminOpenUrl" data-name="Module Evaluation (Responses)" data-url="${esc(S.mr.url)}">Open the responses ↗</button>
      <button class="eye inq-reload ${S.mrLoading ? 'spin' : ''}" data-act="mrReload" title="Read the responses again" aria-label="Refresh">${RESET}</button></div>
    ${mods.map(m => { const n = mine.filter(r => r.module === m).length;
      return `<details class="mr-mod" ${S.mrOpen === key + '|' + m ? 'open' : ''}><summary data-act="mrMod" data-k="${esc(key + '|' + m)}"><b>${esc(m)}</b> <span class="muted small">${n} response${n === 1 ? '' : 's'}</span></summary>
        <div class="mr-cols">${list('Weakest', m, 'weakest')}${list('Strongest', m, 'strongest')}${list('Comments', m, 'comments')}</div></details>`; }).join('')}`;
}

/* ---------- Stars (feedback → a list) ----------
   ☆ on a Module Review answer or a course feedback comment: pick To Do, Do before next cohort, or Future updates, and
   the comment becomes an item there (with where it came from). ★ shows where it went; Unstar doesn't delete the item.
   meta/feedbackStars: { stars: { <key>: { to, at } } }. */
const STAR_TO = { todo: 'To Do', next: 'Do before next cohort', future: 'Future updates' };
let starWatching = false;
function starBtn(key, text, src) {
  if (!starWatching && Store.configured !== undefined) { starWatching = true; Store.watch('meta/feedbackStars', d => { S.fbStars = (d && d.stars) || {}; render(); }); }
  const st = (S.fbStars || {})[key];
  return `<button class="star-btn ${st ? 'on' : ''}" data-act="fbStar" data-k="${esc(key)}" data-text="${esc(text)}" data-src="${esc(src)}" title="${st ? 'Added to ' + STAR_TO[st.to] : 'Add to a list'}" aria-label="${st ? 'Starred' : 'Star'}">${st ? '★' : '☆'}</button>`;
}
// 💬 on an item made from a starred review: the whole review in a small pop-up.
const BUBBLE = '<svg viewBox="0 0 24 24"><path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5V16.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/></svg>';
// (A span, not a button: it sits inline at the end of the title, even inside the To Do card's title button.)
const reviewBtn = x => x && x.review && x.review.text ? `<span class="rev-btn" role="button" tabindex="0" data-act="reviewShow" data-text="${esc(x.review.text)}" data-src="${esc(x.review.src || '')}" title="See the full review" aria-label="See the full review">${BUBBLE}</span>` : '';
// Steps for a checklist item (a list icon at the end of its title opens them), matched by the item's words.
const HOWTO = [
  [/jbl settings/i, 'JBL settings', `<h4>Each chapter</h4><ul>
    <li>Hide Skills if present</li><li>Show Clinical Judgement Scenario</li>
    <li>Add “(practice quiz)” after “Assessment in Action”</li><li>Add “(practice NREMT style questions)” after “Clinical Judgement Scenario”</li>
    <li>Add quiz “Chapter __ Quiz”<ul><li>Timing: course dates</li><li>Category: quizzes</li><li>Grade to pass: 0</li><li>Unlimited attempts</li><li>Highest grade</li><li>20 questions</li></ul></li></ul>
    <h4>Module exams</h4><ul>
    <li>“Module __ Exam”</li><li>Listed with the last chapter of the module</li><li>Timing: course dates</li><li>Time limit: 2 hours, enabled</li>
    <li>Category: exams</li><li>Grade to pass: 0</li><li>Attempts: 1</li><li>70 questions</li></ul>`],
  // The Drop / Withdraw to-do "Download JBL report and then remove JBL access" (do these before removing them: it deletes their records).
  [/download jbl report/i, 'JB Learning reports', `<p class="muted small">Do these before you remove their access (removing them deletes their records).</p>
    <p class="howto-step"><b>Grades:</b><br>Grades → User Report → their name → Cmd+P (Save as PDF)</p>
    <p class="howto-step"><b>Daily Activity Layout:</b><br>Participants → their name → Reports → All logs</p>
    <p class="howto-step"><b>All logs (students with academic dishonesty):</b><br>Reports → Logs → their name → Get these logs → scroll all the way to the bottom to download</p>`],
];
const howtoOf = text => HOWTO.find(([re]) => re.test(String(text || '')));
const LIST_ICON = '<svg viewBox="0 0 24 24"><path d="M9 6.5h10.5M9 12h10.5M9 17.5h10.5"/><circle cx="5" cy="6.5" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17.5" r="1"/></svg>';
const howtoBtn = text => { const h = howtoOf(text); return h ? `<span class="rev-btn howto-btn" role="button" tabindex="0" data-act="howtoShow" data-k="${HOWTO.indexOf(h)}" title="${esc(h[1])} steps" aria-label="${esc(h[1])} steps">${LIST_ICON}</span>` : ''; };
function howtoModal() {
  const [, title, html] = HOWTO[S.howto] || [];
  return `<div class="overlay" data-act="howtoClose"><div class="modal small-modal howto-modal" data-stop>
    <div class="modal-head"><h2>${esc(title || '')}</h2><button class="x big" data-act="howtoClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">${html || ''}</div></div></div>`;
}
function reviewModal() {
  const x = S.reviewShow;
  return `<div class="overlay" data-act="reviewClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Full review</h2><button class="x big" data-act="reviewClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top"><blockquote class="star-quote">${esc(x.text)}</blockquote>${x.src ? `<p class="muted small">${esc(x.src)}</p>` : ''}</div>
  </div></div>`;
}
function fbStarModal() {
  const x = S.fbStarEd, st = (S.fbStars || {})[x.key];
  return `<div class="overlay" data-act="fbStarClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>${st ? 'Starred' : 'Add to a list'}</h2><button class="x big" data-act="fbStarClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top"><blockquote class="star-quote">${esc(x.text)}</blockquote><p class="muted small">${esc(x.src)}</p>
      ${st ? `<p>Added to <b>${STAR_TO[st.to]}</b>.</p>` : `<label class="field">Title<input id="star-title" data-draft="star-title" value="${esc(S.drafts['star-title'] ?? '')}" autocomplete="off"></label>
        <p class="muted small">Shorten it if you like. The full review stays with it (💬 on the item).</p><div class="star-picks">${Object.entries(STAR_TO).map(([k, l]) => `<button class="btn" data-act="fbStarTo" data-to="${k}" ${k === 'next' && !changesHome().src ? 'disabled title="No cohort to put it on yet"' : ''}>${l}</button>`).join('')}</div>`}
    </div>
    ${st ? `<div class="modal-foot"><button class="btn" data-act="fbUnstar">Unstar</button></div>` : ''}
  </div></div>`;
}

// Remind me: a date on a sticky. From that day it's in the Morning Email (Reminders) every morning and has a rose
// edge here, until you move the date, clear it, or delete the note.
const BELL = '<svg viewBox="0 0 24 24"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
function noteRemindModal() {
  const n = S.adminNotes.find(x => x.id === S.noteRemind) || {}, quick = [['1 week', 7], ['2 weeks', 14], ['1 month', 'm']];
  const first = String(n.text || '').trim().split('\n')[0];
  return `<div class="overlay" data-act="nrClose"><div class="modal small-modal" data-stop>
    <div class="modal-head"><h2>Remind me</h2><button class="x big" data-act="nrClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${first ? `<p class="muted small nr-note">${esc(first.length > 90 ? first.slice(0, 90) + '…' : first)}</p>` : ''}
      <div class="field fu-field"><span>Remind me on</span>
        <div class="fu-row"><span class="ai-date">${datePicker('nr-date', { optional: true, empty: 'Pick a date', title: 'Remind me on' })}</span>
          ${quick.map(([l, k]) => `<button class="chip small" data-act="fuQuick" data-k="nr-date" data-n="${k}">${l}</button>`).join('')}</div></div>
      <p class="muted small">It shows up in the Morning Email every morning from that day until you clear it or pick a new date.</p>
    </div>
    <div class="modal-foot">${isIsoDate(n.remind) ? '<button class="btn" data-act="nrClear">Clear reminder</button>' : ''}
      <button class="btn primary" data-act="nrSave">Save</button></div>
  </div></div>`;
}
/* Sticky note text: a formatted box (⌘B bold, ⌘I italics). Saved as adminNotes/{id}.html (one <div> per line; a "- " line
   is a list line, class sn-li + sn-l0…4 for how far it's indented) plus .text, the same thing as plain text ("  - " for
   an indented line), which the Morning Email's Reminders read. Notes from before Oct 29, 2026 only have .text. */
const SN_MAX_LEVEL = 4;
const snLevel = el => { const m = (el.className || '').match(/sn-l(\d)/); return m ? Number(m[1]) : 0; };
const noteBlank = n => !String(n.text || '').trim();
function noteHtml(n) {
  if (n.html) return cleanNoteHtml(n.html);
  const lines = String(n.text || '').split('\n');
  return lines.map(line => {
    const m = line.match(/^(\s*)(- .*)$/);
    if (m) return `<div class="sn-li sn-l${Math.min(SN_MAX_LEVEL, Math.floor(m[1].length / 2))}">${esc(m[2])}</div>`;
    return `<div>${esc(line) || '<br>'}</div>`;
  }).join('');
}
// Only lines, line breaks, bold and italics are kept (anything pasted or saved is boiled down to those).
function cleanInline(node) {
  let out = '';
  node.childNodes.forEach(c => {
    if (c.nodeType === 3) out += esc(c.nodeValue);
    else if (c.nodeType !== 1) return;
    else if (c.tagName === 'BR') out += '<br>';
    else {
      const tag = c.tagName, st = c.style || {};
      const bold = tag === 'B' || tag === 'STRONG' || Number(st.fontWeight) >= 600 || st.fontWeight === 'bold';
      const ital = tag === 'I' || tag === 'EM' || st.fontStyle === 'italic';
      const mark = tag === 'MARK' || (st.backgroundColor && !/transparent|rgba\(0, 0, 0, 0\)/.test(st.backgroundColor)); // a highlight
      let inner = cleanInline(c);
      if (mark) inner = '<mark class="hl">' + inner + '</mark>';
      if (/^(DIV|P|LI)$/.test(tag)) inner = (out && !/<br>$/.test(out) ? '<br>' : '') + inner; // (a block inside a line: its own line)
      if (ital) inner = '<i>' + inner + '</i>';
      if (bold) inner = '<b>' + inner + '</b>';
      out += inner;
    }
  });
  return out;
}
function cleanNoteHtml(html) {
  const box = document.createElement('div');
  box.innerHTML = html;
  snNormalize(box);
  return [...box.children].map(d => `<div${d.classList.contains('sn-li') ? ` class="sn-li sn-l${snLevel(d)}"` : ''}>${cleanInline(d) || '<br>'}</div>`).join('') || '<div><br></div>';
}
// Every line is its own <div> right inside the box; a line starting with "- " is a list line (and stops being one when it doesn't).
function snNormalize(el) {
  let line = null;
  [...el.childNodes].forEach(c => {
    if (c.nodeType === 1 && c.tagName === 'DIV') { line = null; return; }
    if (c.nodeType === 3 && !c.nodeValue && !line) { c.remove(); return; }
    if (!line) { line = document.createElement('div'); el.insertBefore(line, c); }
    line.appendChild(c); // (the same text node, so the cursor stays where it was)
  });
  if (!el.children.length) el.innerHTML = '<div><br></div>';
  [...el.children].forEach(d => {
    const li = /^- /.test(d.textContent.replace(/ /g, ' ')) || (d.classList.contains('sn-li') && /^-\s*$/.test(d.textContent));
    if (li) { const lv = snLevel(d); d.className = 'sn-li sn-l' + lv; } else d.removeAttribute('class');
  });
}
function notePlain(el) {
  return [...el.children].map(d => (d.classList.contains('sn-li') ? '  '.repeat(snLevel(d)) : '') + d.innerText.replace(/\n$/, '').replace(/ /g, ' ')).join('\n').replace(/\s+$/, '');
}
const noteSaveTimers = {};
function saveStickySoon(el, now = false) {
  const nid = el.dataset.anote;
  clearTimeout(noteSaveTimers[nid]);
  const go = () => { if (!el.isConnected && !now) return; Store.set(notesCol() + '/' + nid, { html: cleanNoteHtml(el.innerHTML), text: notePlain(el) }); };
  if (now) go(); else noteSaveTimers[nid] = setTimeout(go, 600);
}
const noteLine = el => { const sel = getSelection(); let n = sel.rangeCount ? sel.getRangeAt(0).startContainer : null; while (n && n.parentNode !== el) n = n.parentNode; return n && n.nodeType === 1 ? n : null; };
const caretAt = (node, offset) => { const r = document.createRange(); r.setStart(node, offset); r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); };
const caretAtStartOfText = (line, skip) => { // just after the first `skip` characters of a line
  const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); let t, left = skip;
  while ((t = w.nextNode())) { if (t.nodeValue.length >= left) { caretAt(t, left); return; } left -= t.nodeValue.length; }
  caretAt(line, line.childNodes.length);
};
// Enter on a list line starts the next one with "- " (Enter on an empty "- " ends the list); Tab / Shift+Tab move a list line in or out.
document.addEventListener('keydown', e => {
  const el = e.target.closest && e.target.closest('.sticky-ed[data-anote]');
  if (!el || e.isComposing) return;
  if ((e.metaKey || e.ctrlKey) && /^[bi]$/i.test(e.key)) { // (the browser does the bold/italics; this just keeps the shortcut here)
    e.preventDefault(); document.execCommand(e.key.toLowerCase() === 'b' ? 'bold' : 'italic'); return;
  }
  const line = noteLine(el);
  if (!line || !line.classList.contains('sn-li')) return;
  if (e.key === 'Tab') {
    e.preventDefault();
    const lv = Math.max(0, Math.min(SN_MAX_LEVEL, snLevel(line) + (e.shiftKey ? -1 : 1)));
    line.className = 'sn-li sn-l' + lv; saveStickySoon(el); return;
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    if (/^-\s*$/.test(line.textContent.replace(/ /g, ' '))) { // an empty "- " line: end the list
      e.preventDefault(); line.removeAttribute('class'); line.innerHTML = '<br>'; caretAt(line, 0); saveStickySoon(el); return;
    }
    el._afterEnter = { level: snLevel(line) };
  }
});
document.addEventListener('input', e => {
  const el = e.target.closest && e.target.closest('.sticky-ed[data-anote]');
  if (!el) return;
  const after = el._afterEnter; el._afterEnter = null;
  if (after && e.inputType === 'insertParagraph') { // the new line after a list line: "- " in front, same indent
    const line = noteLine(el);
    if (line && !/^-[ \u00a0]/.test(line.textContent)) {
      if (line.firstChild && line.firstChild.nodeName === 'BR' && line.childNodes.length === 1) line.innerHTML = '';
      line.insertBefore(document.createTextNode('-\u00a0'), line.firstChild); // (a no-break space, so it isn't dropped while typing)
      line.className = 'sn-li sn-l' + after.level; caretAtStartOfText(line, 2);
    }
  }
  snNormalize(el);
  el.classList.toggle('is-empty', !el.textContent.trim());
  saveStickySoon(el);
}, true);
document.addEventListener('focusout', e => { const el = e.target.closest && e.target.closest('.sticky-ed[data-anote]'); if (el && !S.rendering) saveStickySoon(el, true); });
// Pasting: the words only (no colors or fonts from where they came from).
document.addEventListener('paste', e => {
  const el = e.target.closest && e.target.closest('.sticky-ed[data-anote]');
  if (!el) return;
  e.preventDefault();
  document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
});

/* Highlighting in a sticky note: select words → Highlight (the same honey as the to-do lists); click a highlight →
   Remove highlight. Saved in the note's html as <mark class="hl">. */
function stickyPop(el, e) {
  const sel = getSelection();
  if (sel.rangeCount && !sel.isCollapsed && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
    const range = sel.getRangeAt(0).cloneRange();
    hlShow(range.getBoundingClientRect(), 'Highlight', { stickyAdd: { el, range } });
    return;
  }
  const mark = e.target.closest && e.target.closest('mark.hl, span[style*="background"]');
  if (mark && el.contains(mark)) hlShow({ left: e.clientX, top: e.clientY - 6, width: 0 }, 'Remove highlight', { stickyRemove: { el, mark } });
}
function stickyHighlight({ el, range }) {
  el.focus({ preventScroll: true });
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
  const mark = document.createElement('mark'); mark.className = 'hl';
  try { mark.appendChild(range.extractContents()); range.insertNode(mark); } catch { return; }
  sel.removeAllRanges(); snNormalize(el); saveStickySoon(el, true);
}
function stickyUnhighlight({ el, mark }) {
  const p = mark.parentNode; if (!p) return;
  while (mark.firstChild) p.insertBefore(mark.firstChild, mark);
  p.removeChild(mark); p.normalize(); saveStickySoon(el, true);
}

/* Bulletin layout: like Pinterest. Each sticky spans as many 2px rows as it's tall, so short notes stack up beside a tall one.
   Re-measured whenever a note changes size (typing) or the window does. */
const STICKY_GAP = 12;
let stickyRO = null;
function layoutSticky(el) { el.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((el.getBoundingClientRect().height + STICKY_GAP) / 2)); }
function layoutStickies() {
  const list = document.querySelectorAll('.stickies .sticky');
  if (!list.length) return;
  if (!stickyRO && window.ResizeObserver) stickyRO = new ResizeObserver(entries => entries.forEach(en => layoutSticky(en.target)));
  list.forEach(el => { layoutSticky(el); if (stickyRO) stickyRO.observe(el); });
}

/* ---------- Hooks called from app.js ---------- */
function adminModals() {
  return (S.dcEd ? dcModal() : '') + (S.fu ? fuModal() : '') + (S.fuMsg ? fuMsgModal() : '') + (S.ql && !window.QUICKLOG_ONLY ? qlModal() : '') + (S.adminInfoEd ? adminInfoModal() : '') + (S.faqOpen && typeof faqModal === 'function' ? faqModal() : '') + (S.fbStarEd ? fbStarModal() : '') + (S.reviewShow ? reviewModal() : '') + (S.howto != null ? howtoModal() : '') + (S.inqSet ? inqSetModal() : '')
    + (S.inqEd ? inqEdModal() : '') + (S.ptEd ? ptEdModal() : '') + (S.pvEd ? pvModal() : '') + (S.pm ? pmModal() : '') + (PM_LINK && S.user ? (pmStart(), '') : '') + (S.logEd ? logContactModal() : '') + (S.histEd ? histEdModal() : '') + (S.noteRemind ? noteRemindModal() : '') + (S.linksDraft ? linksEdModal() : '') + (S.tdEd ? tdModal() : '') + (S.finClose ? finCloseModal() : '');
}
function adminInput(t) {
  // Dropdowns that change the window: Other / Type another… opens its box; the status changes the follow-up hint.
  if (['pt-type', 'pt-status', 'ie2-cohort', 'ie2-status', 'ql-cat'].includes(t.id)) { // (ql-cat: Mileage swaps Amount for Miles)
    S.drafts[t.id] = t.value; render();
    const box = { 'pt-type': 'pt-type-other', 'ie2-cohort': 'ie2-cohort-other' }[t.id];
    if (box && (t.value === 'Other' || t.value === '__other')) setTimeout(() => { const el = document.getElementById(box); if (el) el.focus(); }, 0);
    return true;
  }
  if (t.id === 'ql-file' && t.files && t.files[0]) { // Quick Log receipt (input or change, whichever comes first)
    if (t.dataset.read) return true;
    t.dataset.read = '1';
    const f = t.files[0];
    qlReadFile(f).then(r => { if (S.ql) { S.ql.photo = { data: r.url.split(',')[1], type: r.type, name: f.name, preview: r.preview }; render(); } })
      .catch(() => toast('Couldn’t read that photo.'));
    return true;
  }
  if (t.dataset.pvLv) { // Share progress: a different level for one that's already shared (shows at once; back only if it fails)
    if (t.dataset.busy) return true;
    t.dataset.busy = '1';
    pvLevel(t.dataset.pvLv, t.value);
    return true;
  }
  if (t.id === 'pm-text' && S.pm) { S.pm.text = t.value; return true; }
  if (t.id === 'pm-tag' && S.pm) { S.pm.tag = t.value; return true; }
  if (t.id === 'pv-partner') {
    if (t.value === '__new') { S.pvEd.newP = true; S.drafts['pv-partner'] = ''; ['org', 'contact', 'logins'].forEach(k => { S.drafts['pv-new-' + k] = ''; }); render(); setTimeout(() => { const o = document.getElementById('pv-new-org'); if (o) o.focus(); }, 30); return true; }
    S.drafts['pv-partner'] = t.value; render(); return true;
  }
  if (t.id === 'inq-search') { S.drafts['inq-search'] = t.value; render(); return true; } // Inquiries page: filter as you type
  if (t.dataset.tdl && S.tdEd) { const [i, k] = t.dataset.tdl.split(':'); S.tdEd.links[Number(i)][k] = t.value; return true; }
  if (t.id === 'td-rep' || t.id === 'td-ru') {
    if (S.drafts[t.id] === t.value && t.id === 'td-rep') return true; // (input + change both arrive)
    S.drafts[t.id] = t.value;
    if (t.id === 'td-rep' && t.value && !S.drafts['td-due']) S.drafts['td-due'] = todayIso();
    render(); return true;
  }
  if (t.id === 'td-rn') { S.drafts['td-rn'] = t.value; return true; }
  if (t.dataset.lk && S.linksDraft) { const [i, k] = t.dataset.lk.split(':'); S.linksDraft[Number(i)][k] = t.value; return true; }
  if (t.dataset.anote) return true; // (sticky notes save themselves: see the sticky note input listener)
  if (t.dataset.mr === 'cohort') { S.mrCohort = t.value; S.mrOpen = null; render(); return true; } // (Module Reviews: which cohort)
  return false;
}
function adminEscape() {
  if (S.dcEd) { if (S.datePick) S.datePick = null; else if (!S.dcEd.busy) S.dcEd = null; return true; }
  if (S.howto != null) { S.howto = null; return true; }
  if (S.fuMsg) { S.fuMsg = null; return true; } // (their message, on top of Follow up)
  if (S.fu && !S.logEd) { if (!S.fu.busy) S.fu = null; return true; } // (Log call's window on top closes first)
  if (S.reviewShow) { S.reviewShow = null; return true; }
  if (S.finClose) { S.finClose = null; return true; }
  if (S.fbStarEd) { S.fbStarEd = null; return true; }
  if (S.faqOpen) { S.faqOpen = false; return true; }
  if (S.histEd) { if (S.histEd.busy) return true; S.histEd = null; S.datePick = null; }
  else if (S.noteRemind) { S.noteRemind = null; S.datePick = null; }
  else if (S.tdEd) { if (S.datePick) S.datePick = null; else S.tdEd = null; }
  else if (S.logEd) { if (S.logEd.busy) return true; S.logEd = null; }
  else if (S.inqEd) { if (S.inqEd.busy) return true; S.inqEd = null; }
  else if (S.ptEd) { if (S.ptEd.busy) return true; S.ptEd = null; }
  else if (S.linksDraft) { S.linksDraft = null; S.lkPick = null; }
  else if (S.inqSet) { if (S.inqSaving) return true; S.inqSet = false; }
  else if (S.adminPanel) S.adminPanel = null;
  else if (S.adminInfoEd) S.adminInfoEd = false;
  else if (S.adminTodoAdd) { S.adminTodoAdd = false; delete S.drafts['ad-todo']; }
  else if (S.adminDateAdd) { S.adminDateAdd = false; delete S.drafts['ad-text']; delete S.drafts['ad-date']; }
  else return false;
  return true;
}
// Enter in one of the Admin page's add lines.
function adminEnter(t) {
  const a = { adminTodo: 'adminTodoAdd', adminDate: 'adminDateAdd', adminNext: 'adminNextAdd', tdSave: 'tdSave' }[t.dataset.add];
  if (!a) return false;
  adminAct(a, t);
  return true;
}
async function pvLevel(id, level) {
  const x = (S.pvList || []).find(y => y.id === id); if (!x || !S.pvEd) return;
  const was = x.level; x.level = level; S.pvEd.saving = id; render();
  try { S.pvList = await Sheets.saveShare({ id, level }); keepCopy('pvShares', S.pvList); S.pvAt = Date.now(); toast('Changed to ' + level + '.'); }
  catch (err) { x.level = was; alert('Couldn’t change it: ' + (/unknown request/i.test(err.message) ? 'the Admin Apps Script needs its new version deployed.' : err.message)); }
  if (S.pvEd) S.pvEd.saving = null;
  render();
}
async function pvSave(share, done) {
  const box = S.pvEd || S.ptEd;
  if (box) box[S.pvEd ? 'busy' : 'shareBusy'] = true;
  render();
  try { S.pvList = await (share.stop ? Sheets.stopShare(share.stop) : Sheets.saveShare(share)); keepCopy('pvShares', S.pvList); S.pvAt = Date.now(); toast(done); }
  catch (err) { alert('Couldn’t save: ' + (/unknown request/i.test(err.message) ? 'the Admin Apps Script needs its new version deployed.' : err.message)); }
  if (box) box[S.pvEd ? 'busy' : 'shareBusy'] = false;
  render();
}
async function adminAct(a, el = {}, e) {
  if (/^dc[A-Z]/.test(a) && await dcAct(a, el.dataset || {})) return true; // (Discounts)
  if (/^pm[A-Z]/.test(a) && await pmAct(a, el)) return true;
  if (/^fu[A-Z]/.test(a) && await fuAct(a, el)) return true; // (the Follow up pop-up)
  if (a === 'pvOpen') { S.pvEd = { sid: (el.dataset || {}).sid || null, busy: false, more: !!(el.dataset || {}).more }; S.drafts['pv-partner'] = ''; S.drafts['pv-level'] = ''; pvShares(); pvPartners(); render(); return true; }
  if (a === 'pvClose') { if (S.pvEd && !S.pvEd.busy) { S.pvEd = null; render(); } return true; }
  if (a === 'pvMore') { S.pvEd.more = !S.pvEd.more; render(); return true; }
  if (a === 'pvNewCancel') { S.pvEd.newP = false; render(); return true; }
  if (a === 'pvNewSave') {
    const e = S.pvEd, g = k => String(S.drafts['pv-new-' + k] || '').trim();
    if (!g('org') && !g('contact')) { toast('Add the organization or a contact name.'); return true; }
    e.newBusy = true; render();
    try {
      const saved = await Sheets.savePartner({ org: g('org'), contact: g('contact'), logins: g('logins'), status: PT_ACTIVE, source: 'Direct', added: todayIso() });
      S.inq = S.inq || keepCopy('inq') || { items: [], partners: [] };
      const list = S.inq.partners = S.inq.partners || [], i = list.findIndex(x => x.id === saved.id);
      if (i >= 0) list[i] = saved; else list.unshift(saved);
      keepCopy('inq', S.inq);
      e.newP = false; S.drafts['pv-partner'] = saved.id; toast('Partner added.');
    } catch (err) { alert('Couldn’t add them: ' + err.message); }
    e.newBusy = false; render(); return true;
  }
  if (a === 'pvLv') { S.drafts['pv-level'] = el.dataset.v; render(); return true; }
  if (a === 'pvAdd') {
    const sh = S.pvEd, s = sh && sh.sid ? studentBySid(sh.sid) : null;
    if (!sh || sh.busy || !S.drafts['pv-partner'] || !S.drafts['pv-level']) return true;
    await pvSave({ partnerId: S.drafts['pv-partner'], cohort: S.cohortKey, student: s ? s.name : '', email: s ? pvEmailOf(s) : '', level: S.drafts['pv-level'] }, 'Shared.');
    S.drafts['pv-partner'] = ''; S.drafts['pv-level'] = ''; render(); return true;
  }
  if (a === 'pvStop') {
    const x = pvShares().find(y => y.id === el.dataset.id);
    if (!x || !confirm(`Stop sharing ${x.student || x.cohort} with ${pvOrg(x)}? They won’t see ${x.student ? 'them' : 'this cohort'} anymore.`)) return true;
    await pvSave({ stop: x.id }, 'Stopped sharing.'); return true;
  }
  if (a === 'qlOpen') { qlStart(); render(); return true; }
  if (a === 'qlClose') { if (S.ql && !S.ql.busy) { S.ql = null; render(); } return true; }
  if (a === 'qlPhotoClear') { S.ql.photo = null; render(); return true; }
  if (a === 'qlKind') { // Expense / Income: that tab's categories
    if (!S.ql || qlKind() === el.dataset.k) return true;
    S.drafts['ql-kind'] = el.dataset.k; S.drafts['ql-cat'] = '';
    Object.assign(S.ql, { cats: keepCopy('qlCats-' + qlKind()) || [], ...qlSavedTab(qlKind()), err: '', done: '' });
    render(); qlLoad(); return true;
  }
  if (a === 'qlSave') {
    const q = S.ql; if (!q || q.busy) return true;
    const g = k => String(S.drafts['ql-' + k] ?? '').trim();
    const item = { kind: qlKind(), date: g('date') || todayIso(), category: g('cat'), amount: g('amount'), notes: g('notes'),
      photo: q.photo ? { data: q.photo.data, type: q.photo.type, name: q.photo.name } : null };
    if (!(Number(item.amount.replace(/[$,\s]/g, '')) > 0)) { toast('Type the amount.'); return true; }
    if (!item.category) { toast('Pick a category.'); return true; }
    q.busy = true; q.done = ''; render();
    try {
      const r = await Sheets.logExpense(item);
      const amt = `$${Number(item.amount.replace(/[$,\s]/g, '')).toFixed(2)} · ${item.category}`;
      const msg = r.queued ? `${amt} saved on this device. It goes into ${r.tab} when you’re back online.`
        : `${amt} added to ${r.tab}${r.receipt ? ' (with the receipt)' : ''}.${r.made ? ` New year: made the ${r.made} tabs + $ Overview row.` : ''}`;
      if (window.QUICKLOG_ONLY) { // the phone page stays open for the next one
        Object.assign(q, { busy: false, photo: null, done: msg, err: '' }); S.drafts['ql-amount'] = ''; S.drafts['ql-notes'] = ''; S.drafts['ql-cat'] = '';
      } else { S.ql = null; toast(msg); }
    } catch (e) { q.busy = false; q.err = 'Couldn’t add it: ' + e.message + (/unknown request/i.test(e.message) ? ' (the Admin Apps Script needs its new version deployed)' : ''); }
    render(); return true;
  }
  const d = el.dataset || {};
  switch (a) {
    case 'rpSet': await Store.set('reports/' + d.id, d.v === 'fixed' ? { status: 'fixed', fixedAt: Date.now(), fixedBy: (S.user && S.user.email) || '' } : { status: 'open', fixedAt: null }); toast(d.v === 'fixed' ? 'Marked fixed.' : 'Moved back to open.'); return true;
    case 'rpFold': S.rpFixedOpen = !S.rpFixedOpen; render(); return true;
    case 'adminOpen': { const l = adminLinks().find(x => x.id === d.id); if (l) openPanel(l.name, fullUrl(l.url)); return true; }
    case 'adminOpenUrl': openPanel(d.name, d.url); return true;
    case 'inqCallsOnly': S.inqCallsOnly = d.v === '1'; pref('inqCallsOnly', d.v === '1' ? '1' : '0'); render(); return true; // remembered on this device
    case 'adminNextAdd': {
      const k = 'add-anext-' + SETUP, text = String(S.drafts[k] || '').trim(), src = changesHome().src;
      if (!text || !src) return true;
      S.drafts[k] = ''; render();
      await Store.add('cohorts/' + src + '/todos', { text, done: false, day: SETUP, kind: 'next', order: Date.now(), created: Date.now() });
      return true;
    }
    case 'adminNextDone': {
      const x = (S.adminNext || []).find(i => i.id === d.id);
      if (x && nextFor) await Store.set('cohorts/' + nextFor + '/todos/' + d.id, { done: !x.done });
      return true;
    }
    case 'adminNextDel': if (nextFor) await Store.del('cohorts/' + nextFor + '/todos/' + d.id); return true;
    case 'inqCheck': await loadInquiries(true); return true;
    case 'inqSetOpen': {
      const st = (S.inq && S.inq.settings) || {};
      ['tuition', 'textbook', 'lateFee'].forEach(k => { S.drafts['iq-' + k] = st[k] || ''; });
      SEASONS_INQ.forEach(([k]) => [0, 1].forEach(i => { S.drafts['iq-' + k + '-' + i] = ((st.months || {})[k] || [])[i] || ''; }));
      S.inqSet = true; render(); return true;
    }
    case 'inqSetClose': if (!S.inqSaving) { S.inqSet = false; render(); } return true;
    case 'inqSetSave': {
      const g = k => String(S.drafts['iq-' + k] || '').trim();
      const settings = { tuition: g('tuition'), textbook: g('textbook'), lateFee: g('lateFee'), months: {} };
      SEASONS_INQ.forEach(([k]) => { settings.months[k] = [g(k + '-0'), g(k + '-1')]; });
      S.inqSaving = true; render();
      try { const saved = await Sheets.saveInquirySettings(settings); if (S.inq) S.inq.settings = saved; S.inqSet = false; toast('Reply settings saved.'); }
      catch (e) { alert('Couldn’t save: ' + e.message); }
      S.inqSaving = false; render(); return true;
    }
    case 'adminPanelClose': S.adminPanel = null; render(); return true;
    case 'mrReload': S.mrErr = ''; loadModuleReviews(); return true;
    case 'mrMod': e && e.preventDefault(); S.mrOpen = S.mrOpen === d.k ? null : d.k; render(); return true;
    case 'fbStar': S.fbStarEd = { key: d.k, text: d.text, src: d.src }; S.drafts['star-title'] = String(d.text || '').replace(/\s+/g, ' ').trim(); render();
      setTimeout(() => { const x = document.getElementById('star-title'); if (x) { x.focus(); x.select(); } }, 0); return true;
    case 'fbStarClose': S.fbStarEd = null; render(); return true;
    case 'reviewShow': S.reviewShow = { text: d.text, src: d.src }; render(); return true;
    case 'reviewClose': S.reviewShow = null; render(); return true;
    case 'howtoShow': S.howto = Number(d.k); render(); return true;
    case 'howtoClose': S.howto = null; render(); return true;
    case 'fbStarTo': {
      const x = S.fbStarEd; if (!x) return true;
      const text = String(S.drafts['star-title'] || '').replace(/\s+/g, ' ').trim() || x.text.replace(/\s+/g, ' ').trim();
      const review = { text: x.text, src: x.src }; // (the whole review: 💬 on the item)
      S.fbStarEd = null; delete S.drafts['star-title']; render();
      if (d.to === 'todo') await Store.add('adminTodos', { text, note: '', review, due: '', repeat: null, who: 'both', links: [], snooze: '', done: false, created: Date.now() });
      else if (d.to === 'next') { const src = changesHome().src; if (!src) { toast('No cohort to put it on yet.'); return true; }
        await Store.add('cohorts/' + src + '/todos', { text, review, done: false, day: SETUP, kind: 'next', order: Date.now(), created: Date.now() }); }
      else await Store.add('updates', { text, review, done: false, created: Date.now(), from: '' });
      await Store.set('meta/feedbackStars', { stars: { [x.key]: { to: d.to, at: Date.now() } } });
      toast('Added to ' + STAR_TO[d.to] + '.'); return true;
    }
    case 'fbUnstar': {
      const x = S.fbStarEd; S.fbStarEd = null;
      const stars = { ...(S.fbStars || {}) }; delete stars[x.key];
      await Store.set('meta/feedbackStars', { stars }, false); render(); return true;
    }
    case 'faqCat': S.faqCat = Number(d.c); render(); return true;
    case 'faqBack': S.faqCat = null; render(); return true;
    case 'faqOpen': S.faqOpen = true; S.faqQ = ''; S.faqCat = null; render(); setTimeout(() => { const x = document.getElementById('faq-q'); if (x) x.focus(); }, 0); return true;
    case 'faqClose': S.faqOpen = false; render(); return true;
    case 'adminInfoOpen': {
      const i = adminInfo();
      Object.keys(INFO_FIELDS).forEach(k => { S.drafts['ai-' + k] = i[k] || ''; });
      infoCustom().forEach(c => { S.drafts['aic-label-' + c.id] = c.label || ''; S.drafts['aic-value-' + c.id] = c.value || ''; });
      S.adminOrderDraft = infoOrder(); S.adminInfoEd = true; render(); return true;
    }
    case 'aiCustomAdd': {
      const id = Store.newId();
      S.drafts['aic-label-' + id] = ''; S.drafts['aic-value-' + id] = '';
      S.adminOrderDraft = [...S.adminOrderDraft, 'c:' + id]; render();
      setTimeout(() => { const el = document.getElementById('aic-label-' + id); if (el) el.focus(); }, 0); return true;
    }
    case 'aiCustomDel': S.adminOrderDraft = S.adminOrderDraft.filter(k => k !== 'c:' + d.id); render(); return true;
    case 'adminInfoClose': S.adminInfoEd = false; render(); return true;
    case 'adminInfoSave': {
      const info = Object.fromEntries(Object.keys(INFO_FIELDS).map(k => [k, String(S.drafts['ai-' + k] || '').trim()]));
      info.portal = fullUrl(info.portal); info.website = fullUrl(info.website);
      // Fields you added: a blank one (no name, nothing in it) is dropped; one with only a value is called "Other".
      const custom = S.adminOrderDraft.filter(k => k.startsWith('c:')).map(k => { const id = k.slice(2);
        return { id, label: String(S.drafts['aic-label-' + id] || '').trim(), value: String(S.drafts['aic-value-' + id] || '').trim() }; })
        .filter(c => c.label || c.value).map(c => ({ ...c, label: c.label || 'Other' }));
      const keep = new Set(custom.map(c => 'c:' + c.id));
      const order = S.adminOrderDraft.filter(k => !k.startsWith('c:') || keep.has(k));
      await Store.set('meta/admin', { info, custom, infoOrder: order });
      Object.keys(S.drafts).filter(k => k.startsWith('ai-') || k.startsWith('aic-')).forEach(k => delete S.drafts[k]);
      S.adminInfoEd = false; toast('Business info saved.'); render(); return true;
    }
    case 'linksEdOpen': S.menuOpen = false; S.linksDraft = adminLinks().map(l => ({ ...l, icon: l.icon ?? DEFAULT_LINK_ICON[l.id] ?? '' })); S.lkPick = null; render(); return true;
    case 'linksEdClose': S.linksDraft = null; S.lkPick = null; render(); return true;
    case 'lkPick': S.lkPick = S.lkPick === Number(d.i) ? null : Number(d.i); render(); return true;
    case 'lkIcon': S.linksDraft[Number(d.i)].icon = d.k; S.lkPick = null; render(); return true;
    case 'lkDel': S.linksDraft.splice(Number(d.i), 1); S.lkPick = null; render(); return true;
    case 'lkAdd': S.linksDraft.push({ id: Store.newId(), name: '', url: '', icon: '' }); render();
      setTimeout(() => { const i = document.getElementById('lk-' + (S.linksDraft.length - 1) + '-name'); if (i) i.focus(); }, 0); return true;
    case 'lkSave': {
      const links = S.linksDraft.map(l => ({ id: l.id, name: String(l.name || '').trim(), url: fullUrl(l.url), icon: l.icon || '' }));
      if (links.some(l => !l.name || !l.url)) { toast('Each link needs a name and a link (or remove it).'); return true; }
      await Store.set('meta/admin', { links }); S.linksDraft = null; S.lkPick = null; toast('Links saved.'); render(); return true;
    }
    case 'inqSec': S.inqOpen = { ...(S.inqOpen || {}), [d.s]: !(S.inqOpen || {})[d.s] }; pref('inqOpen', JSON.stringify(S.inqOpen)); render(); return true;
    case 'inqOpen': case 'inqNew': {
      const it = a === 'inqNew' ? {} : (S.inq.items.find(x => x.id === d.id) || {});
      ['name', 'phone', 'email', 'notes', 'cohort'].forEach(k => { S.drafts['ie2-' + k] = it[k] || ''; });
      if (a === 'inqNew') S.drafts['ie2-cohort'] = (S.inq && S.inq.defaultCohort) || ''; // the cohort the reply would be about
      S.drafts['ie2-status'] = (it.status && inqStatus(it)) || (a === 'inqNew' ? 'Responded' : 'Needs follow-up'); S.drafts['ie2-received'] = todayIso();
      S.drafts['ie2-follow'] = a === 'inqNew' ? newInqFollow('Responded') : it.followUp || '';
      S.drafts['ie2-cdate'] = todayIso(); S.drafts['ie2-cnote'] = ''; S.drafts['ie2-source'] = 'Call'; S.drafts['ie2-message'] = ''; S.drafts['ie2-cohort-other'] = '';
      S.inqEd = { item: it, isNew: a === 'inqNew', busy: false }; render(); return true;
    }
    case 'logOpen': {
      const p = d.p || 'ie2', cur = S.drafts[p + '-status'];
      S.drafts['lg-date'] = todayIso(); S.drafts['lg-note'] = '';
      S.drafts['lg-status'] = p === 'ie2' && cur === 'Missed call' ? 'Responded' : cur; // (called back)
      S.logEd = { p, busy: false }; render(); setTimeout(() => { const el = document.getElementById('lg-note'); if (el) el.focus(); }, 0); return true;
    }
    case 'logClose': if (S.logEd && !S.logEd.busy) { S.logEd = null; render(); } return true;
    case 'histOpen': {
      const ed = d.p === 'pt' ? S.ptEd : S.inqEd; if (!ed) return true;
      const c = inqContacts(ed.item)[Number(d.i)]; if (!c) return true;
      S.drafts['he-date'] = isIsoDate(c.d) ? c.d : todayIso(); S.drafts['he-note'] = c.note || '';
      S.histEd = { p: d.p, i: Number(d.i), orig: { d: c.d, by: c.by, note: c.note || '' }, busy: false }; render(); return true;
    }
    case 'histClose': if (S.histEd && !S.histEd.busy) { S.histEd = null; S.datePick = null; render(); } return true;
    case 'histSave': case 'histDel': {
      const H = S.histEd, p = H && H.p, ed = p === 'pt' ? S.ptEd : S.inqEd; if (!H || !ed || H.busy) return true;
      const note = String(S.drafts['he-note'] || '').trim();
      if (a === 'histSave' && !note) { toast('Type what happened (or delete the line).'); return true; }
      if (a === 'histDel' && !confirm('Delete this line from the contact history?')) return true;
      const item = { id: ed.item.id, editContact: { i: H.i, orig: H.orig, ...(a === 'histDel' ? { del: true } : { d: S.drafts['he-date'] || H.orig.d, note }) } };
      H.busy = true; render();
      try {
        const saved = await (p === 'pt' ? Sheets.savePartner(item) : Sheets.saveInquiry(item));
        const list = p === 'pt' ? (S.inq.partners = S.inq.partners || []) : S.inq.items, i = list.findIndex(x => x.id === saved.id);
        if (i >= 0) list[i] = saved;
        keepCopy('inq', S.inq);
        ed.item = saved; S.histEd = null; S.datePick = null; toast(a === 'histDel' ? 'Line deleted.' : 'Saved.');
      } catch (err) { H.busy = false; alert('Couldn’t save it: ' + err.message); }
      render(); return true;
    }
    case 'logSave': {
      const L = S.logEd, p = L.p, ed = p === 'pt' ? S.ptEd : p === 'fu' ? S.fuLogEd : S.inqEd; if (!ed || L.busy) return true; // (fu: Log call in the Follow up pop-up)
      if (!String(S.drafts['lg-note'] || '').trim()) { toast('Type what happened.'); return true; }
      const item = { id: ed.item.id, status: S.drafts['lg-status'], contact: { d: S.drafts['lg-date'] || todayIso(), note: String(S.drafts['lg-note'] || '').trim() } };
      L.busy = true; render();
      try {
        const saved = await (p === 'pt' ? Sheets.savePartner(item) : Sheets.saveInquiry(item));
        const list = p === 'pt' ? (S.inq.partners = S.inq.partners || []) : S.inq.items, i = list.findIndex(x => x.id === saved.id);
        if (i >= 0) list[i] = saved;
        keepCopy('inq', S.inq);
        ed.item = saved; S.drafts[p + '-status'] = p === 'pt' ? ptStatus(saved) : inqStatus(saved); S.drafts[p + '-follow'] = saved.followUp || '';
        if (p === 'fu') { // (the same note on their other inquiries, so a duplicate doesn't stay in Needs follow-up)
          for (const id of (S.fuLogEd.others || [])) {
            try { const o = await Sheets.saveInquiry({ ...item, id }), j = list.findIndex(x => x.id === o.id); if (j >= 0) list[j] = o; } catch (e2) { console.warn(e2); }
          }
          keepCopy('inq', S.inq); S.fuLogEd = null;
        }
        S.logEd = null; toast('Logged.');
      } catch (err) { L.busy = false; alert('Couldn’t log it: ' + err.message); }
      render(); return true;
    }
    case 'fuQuick': { // follow-up quick picks: 1 week, 2 weeks, 1 month (same day next month), or clear
      let to = '';
      if (d.n === 'm') to = monthAhead();
      else if (d.n) to = addDays(todayIso(), Number(d.n));
      S.drafts[d.k] = to; render(); return true;
    }
    case 'inqTab': S.inqTab = d.t; pref('inqTab', d.t); delete S.drafts['inq-search']; render(); return true;
    case 'ptOpen': case 'ptNew': {
      const it = a === 'ptNew' ? {} : (((S.inq && S.inq.partners) || []).find(x => x.id === d.id) || {});
      ['org', 'contact', 'phone', 'email', 'about', 'notes', 'type'].forEach(k => { S.drafts['pt-' + k] = it[k] || ''; });
      S.drafts['pt-status'] = it.status ? ptStatus(it) : 'New'; S.drafts['pt-follow'] = a === 'ptNew' ? monthAhead() : it.followUp || ''; // (a new one: a month out) S.drafts['pt-type-other'] = '';
      S.drafts['pt-source'] = 'Call'; S.drafts['pt-added'] = todayIso(); S.drafts['pt-logins'] = ptLogins(it).join('\n');
      S.ptEd = { item: it, isNew: a === 'ptNew', busy: false }; render(); return true;
    }
    case 'ptNewDirect': { // Partners box "+": straight in as an Active partner/advertiser
      ['org', 'contact', 'phone', 'email', 'about', 'notes', 'type', 'logins'].forEach(k => { S.drafts['pt-' + k] = ''; });
      S.drafts['pt-status'] = PT_ACTIVE; S.drafts['pt-follow'] = '';
      S.ptEd = { item: {}, isNew: true, direct: true, busy: false }; render(); return true;
    }
    case 'ptSource': S.drafts['pt-source'] = d.s; render(); return true;
    case 'ptEdClose': if (!S.ptEd.busy) { S.ptEd = null; S.logEd = null; render(); } return true;
    case 'ptSave': {
      const e = S.ptEd, g = k => String(S.drafts['pt-' + k] ?? '').trim();
      const item = { org: g('org'), contact: g('contact'), phone: g('phone'), email: g('email'), about: g('about'), notes: g('notes'),
        type: g('type') === 'Other' ? (g('type-other') || 'Other') : g('type'), status: g('status'), followUp: g('follow') };
      if (!item.org && !item.contact) { toast('Add the organization or a contact name.'); return true; }
      if (!e.isNew) { item.id = e.item.id; item.logins = g('logins'); }
      else if (e.direct) { item.source = 'Direct'; item.added = todayIso(); item.status = PT_ACTIVE; item.logins = g('logins'); }
      else { item.source = g('source') || 'Call'; item.added = g('added') || todayIso(); }
      e.busy = true; render();
      try {
        const saved = await Sheets.savePartner(item);
        S.inq.partners = S.inq.partners || [];
        const list = S.inq.partners, i = list.findIndex(x => x.id === saved.id);
        if (i >= 0) list[i] = saved; else list.unshift(saved);
        keepCopy('inq', S.inq);
        S.ptEd = null; toast(e.direct ? 'Partner added.' : e.isNew ? 'Inquiry added.' : 'Saved.');
      } catch (err) { e.busy = false; alert('Couldn’t save: ' + err.message); }
      render(); return true;
    }
    case 'ptDelete': {
      const it = S.ptEd.item;
      if (!confirm(`Delete ${it.org || it.contact || 'this partner'} from Partners?`)) return true;
      S.ptEd.busy = true; render();
      try { await Sheets.deletePartner(it.id); S.inq.partners = (S.inq.partners || []).filter(x => x.id !== it.id); keepCopy('inq', S.inq); S.ptEd = null; }
      catch (err) { S.ptEd.busy = false; alert('Couldn’t delete: ' + err.message); }
      render(); return true;
    }
    case 'inqStatus': { // (a new one: the follow-up date goes with the status, unless you picked your own)
      const was = S.drafts['ie2-status'];
      S.drafts['ie2-status'] = d.s;
      if (S.inqEd && S.inqEd.isNew && (S.drafts['ie2-follow'] || '') === newInqFollow(was)) S.drafts['ie2-follow'] = newInqFollow(d.s);
      render(); return true;
    }
    case 'inqSource': // (Missed call only fits a call)
      S.drafts['ie2-source'] = d.s;
      if (d.s !== 'Call' && S.drafts['ie2-status'] === 'Missed call') { S.drafts['ie2-status'] = 'Responded'; S.drafts['ie2-follow'] = newInqFollow('Responded'); }
      render(); return true;
    case 'inqEdClose': if (!S.inqEd.busy) { S.inqEd = null; S.logEd = null; render(); } return true;
    case 'inqSave': {
      const e = S.inqEd, g = k => String(S.drafts['ie2-' + k] ?? '').trim();
      const item = { name: g('name'), phone: g('phone'), email: g('email'), notes: g('notes'), cohort: g('cohort') === '__other' ? g('cohort-other') : g('cohort'), status: g('status'), followUp: g('follow') };
      if (e.isNew) {
        item.received = g('received') || todayIso(); item.source = g('source') || 'Call';
        if (item.source === 'Email') item.message = g('message');
        if (!item.name && !item.phone && !item.email) { toast('Add a name, phone number or email.'); return true; }
      }
      else item.id = e.item.id;
      e.busy = true; render();
      try {
        const saved = await Sheets.saveInquiry(item);
        const list = S.inq.items, i = list.findIndex(x => x.id === saved.id);
        if (i >= 0) list[i] = saved; else list.unshift(saved);
        keepCopy('inq', S.inq);
        S.inqEd = null; toast(e.isNew ? (item.source || 'Call') + ' added.' : 'Saved.');
      } catch (err) { e.busy = false; alert('Couldn’t save: ' + err.message); }
      render(); return true;
    }
    case 'inqDraft': { // the info-request reply in Gmail Drafts (saved email; asks to Save first if it was just changed)
      const e = S.inqEd; if (!e || e.drafting) return true;
      if (String(S.drafts['ie2-email'] ?? '').trim() !== String(e.item.email || '').trim()) { toast('Save their new email first.'); return true; }
      if (/^Drafted (\d{4}-\d{2}-\d{2})/.test(e.item.reply || '') && !confirm(`A reply draft was already made ${inqDate(e.item.reply.slice(8))}. Make another one?`)) return true;
      e.drafting = true; render();
      try {
        const r = await Sheets.draftInquiryReply(e.item.id), list = S.inq.items, i = list.findIndex(x => x.id === r.item.id);
        if (i >= 0) list[i] = r.item;
        keepCopy('inq', S.inq); e.item = r.item;
        toast(r.waiting ? 'No draft yet: ' + r.waiting + ' It drafts itself once there are dates.' : 'Reply draft is in your Gmail Drafts.');
      } catch (err) { alert('Couldn’t make the draft: ' + err.message); }
      e.drafting = false; render(); return true;
    }
    case 'inqDelQuick': { // a missed call's × (spam): gone at once, no asking; it won't come back (the script remembers it)
      const it = (S.inq.items || []).find(x => x.id === el.dataset.id); if (!it) return true;
      S.inq.items = S.inq.items.filter(x => x.id !== it.id); keepCopy('inq', S.inq); render();
      try { await Sheets.deleteInquiry(it.id); }
      catch (err) { S.inq.items = [...S.inq.items, it]; keepCopy('inq', S.inq); render(); alert('Couldn’t delete: ' + err.message); }
      return true;
    }
    case 'inqDelete': {
      const it = S.inqEd.item;
      if (!confirm(`Delete ${it.name || it.phone || it.email || 'this inquiry'} from Inquiries?`)) return true;
      S.inqEd.busy = true; render();
      try { await Sheets.deleteInquiry(it.id); S.inq.items = S.inq.items.filter(x => x.id !== it.id); keepCopy('inq', S.inq); S.inqEd = null; }
      catch (err) { S.inqEd.busy = false; alert('Couldn’t delete: ' + err.message); }
      render(); return true;
    }
    case 'adminTodoOpen': S.adminTodoAdd = true; render(); setTimeout(() => { const i = document.getElementById('ad-todo'); if (i) i.focus(); }, 0); return true;
    case 'adminDateOpen': S.adminDateAdd = true; render(); setTimeout(() => { const i = document.getElementById('ad-text'); if (i) i.focus(); }, 0); return true;
    case 'adminDateCancel': S.adminDateAdd = false; delete S.drafts['ad-text']; delete S.drafts['ad-date']; render(); return true;
    case 'adminTodoAdd': {
      const text = String(S.drafts['ad-todo'] || '').trim(); if (!text) return true;
      delete S.drafts['ad-todo'];
      await Store.add('adminTodos', { text, done: false, created: Date.now() }); return true;
    }
    case 'adminTodo': {
      const t = S.adminTodos.find(x => x.id === d.id); if (!t) return true;
      await tdTick(t); return true;
    }
    case 'finCloseRun': { const t = S.adminTodos.find(x => x.id === d.id); if (t && !S.finBusy) await finCloseRun(t); return true; }
    case 'finCloseDone': S.finClose = null; render(); return true;
    case 'fbAdminOpen': S.fbAdmin = d.t || 'course'; render(); return true;
    case 'fbAdminClose': S.fbAdmin = null; render(); return true;
    case 'tdNew': tdOpen(null); return true;
    case 'tdOpen': { const t = S.adminTodos.find(x => x.id === d.id); if (t) tdOpen(t); return true; }
    case 'tdClose': S.tdEd = null; S.datePick = null; render(); return true;
    case 'tdAllToggle': S.tdAll = !S.tdAll; S.tdDoneOpen = false; pref('tdAll', S.tdAll ? '1' : '0'); render(); return true; // (Completed starts closed)
    case 'tdDoneToggle': S.tdDoneOpen = !S.tdDoneOpen; render(); return true;
    case 'tdWho': S.drafts['td-who'] = d.v; render(); return true;
    case 'tdSnooze': S.drafts['td-snooze'] = S.drafts['td-snooze'] === d.v ? '' : d.v; render(); return true;
    case 'tdLinkAdd': S.tdEd.links.push({ name: '', url: '' }); render();
      setTimeout(() => { const i = document.getElementById('tdl-' + (S.tdEd.links.length - 1) + '-name'); if (i) i.focus(); }, 0); return true;
    case 'tdLinkDel': S.tdEd.links.splice(Number(d.i), 1); render(); return true;
    case 'tdDelete': {
      const e = S.tdEd; if (!e || !e.id || !confirm('Delete this to-do?')) return true;
      S.tdEd = null; S.datePick = null; render();
      await Store.del('adminTodos/' + e.id); return true;
    }
    case 'tdSave': {
      const e = S.tdEd; if (!e) return true;
      const g = k => String(S.drafts['td-' + k] ?? '').trim();
      const text = g('text');
      if (!text) { toast('Type the to-do.'); return true; }
      const links = e.links.map(l => ({ name: String(l.name || '').trim(), url: fullUrl(l.url) })).filter(l => l.url);
      const repeat = tdRepeatDraft(), due = g('due') || (repeat ? todayIso() : '');
      let snooze = g('snooze'); if (snooze && snooze <= due) snooze = ''; // (snooze only ever moves it later)
      const item = { text, note: g('note'), due, repeat, who: g('who') || 'both', links, snooze };
      S.tdEd = null; S.datePick = null; render();
      if (e.id) await Store.set('adminTodos/' + e.id, item);
      else await Store.add('adminTodos', { ...item, done: false, created: Date.now() });
      toast(e.id ? 'Saved.' : 'To-do added.'); return true;
    }
    case 'adminTodoDel': await Store.del('adminTodos/' + d.id); return true;
    case 'adminTodoClear':
      if (!confirm('Clear the checked to-dos?')) return true;
      await Promise.all(S.adminTodos.filter(t => t.done).map(t => Store.del('adminTodos/' + t.id))); return true;
    case 'adminDateAdd': {
      const text = String(S.drafts['ad-text'] || '').trim(), date = S.drafts['ad-date'] || todayIso();
      if (!text) { toast('Type what the date is for.'); return true; }
      delete S.drafts['ad-text']; delete S.drafts['ad-date']; S.adminDateAdd = false;
      await Store.add('adminDates', { date, text, created: Date.now() }); render(); return true;
    }
    case 'adminDateDel': await Store.del('adminDates/' + d.id); return true;
    case 'adminPastToggle': S.adminShowPast = !S.adminShowPast; render(); return true;
    case 'adminNoteAdd': {
      const first = Math.min(0, ...S.adminNotes.map(noteKey));
      const id = await Store.add(notesCol(), { text: '', color: 'yellow', created: Date.now(), order: first - 1000 });
      setTimeout(() => { const t = document.getElementById('an-' + id); if (t) t.focus(); }, 50); return true;
    }
    case 'adminNoteColor': {
      const n = S.adminNotes.find(x => x.id === d.id); if (!n) return true;
      const i = NOTE_COLORS.indexOf(n.color);
      await Store.set(notesCol() + '/' + n.id, { color: NOTE_COLORS[(i + 1) % NOTE_COLORS.length] }); return true;
    }
    case 'nrOpen': {
      const n = S.adminNotes.find(x => x.id === d.id); if (!n) return true;
      S.noteRemind = n.id; S.drafts['nr-date'] = isIsoDate(n.remind) ? n.remind : ''; render(); return true;
    }
    case 'nrClose': S.noteRemind = null; S.datePick = null; render(); return true;
    case 'nrSave': case 'nrClear': {
      const id = S.noteRemind, to = a === 'nrSave' ? S.drafts['nr-date'] || '' : '';
      if (a === 'nrSave' && !isIsoDate(to)) { toast('Pick a date.'); return true; }
      S.noteRemind = null; S.datePick = null; delete S.drafts['nr-date'];
      await Store.set(notesCol() + '/' + id, { remind: to }); render();
      toast(to ? 'Reminder set for ' + inqDate(to) + '.' : 'Reminder cleared.'); return true;
    }
    case 'adminNoteDel': {
      const n = S.adminNotes.find(x => x.id === d.id);
      if (n && String(n.text || '').trim() && !confirm('Delete this sticky note?')) return true;
        await Store.del(notesCol() + '/' + d.id); return true;
    }
  }
  return false;
}

// The To Do add line closes again when you click away and it's empty (it stays open after Enter for the next one).
document.addEventListener('focusout', e => {
  const t = e.target;
  if (!t.dataset || t.dataset.aclose !== 'todo' || S.rendering || t.value.trim()) return;
  setTimeout(() => { if (S.adminTodoAdd && !String(S.drafts['ad-todo'] || '').trim() && document.activeElement !== document.getElementById('ad-todo')) { S.adminTodoAdd = false; render(); } }, 150);
});

// Business Info edit window: drag a field by its grip to move it (works with a mouse or a finger).
document.addEventListener('pointerdown', e => {
  const grip = e.target.closest && e.target.closest('[data-aigrip]');
  if (!grip) return;
  e.preventDefault();
  const row = grip.closest('.ai-row'), list = row.parentElement;
  S.dragging = { type: 'aiorder' }; // (no redraws mid-drag)
  row.classList.add('moving');
  const move = ev => {
    const after = [...list.children].find(c => c !== row && ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    if (after) { if (after !== row.nextSibling) list.insertBefore(row, after); } else if (list.lastElementChild !== row) list.appendChild(row);
  };
  const up = () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    row.classList.remove('moving');
    S.adminOrderDraft = [...list.children].map(c => c.dataset.k);
    S.dragging = null; render();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
});

// Sticky Notes: drag one by its grip to move it among the others (mouse or finger); the order is saved.
document.addEventListener('pointerdown', e => {
  const grip = e.target.closest && e.target.closest('[data-ngrip]');
  if (!grip) return;
  e.preventDefault();
  const note = grip.closest('.sticky'), list = note.parentElement;
  S.dragging = { type: 'notes' }; // (no redraws mid-drag)
  note.classList.add('moving');
  const move = ev => {
    const over = [...list.children].find(c => c !== note && c.classList.contains('sticky') && (r => ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom)(c.getBoundingClientRect()));
    if (!over) return;
    const r = over.getBoundingClientRect(), after = ev.clientX > r.left + r.width / 2;
    const ref = after ? over.nextSibling : over;
    if (ref !== note && note.nextSibling !== ref) list.insertBefore(note, ref);
  };
  const up = async () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    note.classList.remove('moving');
    const ids = [...list.querySelectorAll('.sticky')].map(c => c.dataset.nid);
    S.dragging = null;
    const was = [...S.adminNotes].sort((a, b) => noteKey(a) - noteKey(b)).map(n => n.id);
    if (ids.join() !== was.join()) {
      S.adminNotes = S.adminNotes.map(n => ({ ...n, order: ids.indexOf(n.id) * 1000 }));
      render();
      await Promise.all(ids.map((nid, i) => Store.set(notesCol() + '/' + nid, { order: i * 1000 })));
    } else render();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
});

// Changes for Future Classes: drag an item by its grip to move it up or down its list; the order is saved.
document.addEventListener('pointerdown', e => {
  const grip = e.target.closest && e.target.closest('[data-chgrip]');
  if (!grip) return;
  e.preventDefault();
  const row = grip.closest('li'), list = row.parentElement, which = list.dataset.chlist;
  S.dragging = { type: 'changes' }; // (no redraws mid-drag)
  row.classList.add('moving');
  const move = ev => {
    const after = [...list.children].find(c => c !== row && ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    if (after) { if (after !== row.nextSibling) list.insertBefore(row, after); } else if (list.lastElementChild !== row) list.appendChild(row);
  };
  const up = async () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    row.classList.remove('moving');
    const ids = [...list.querySelectorAll('[data-chid]')].map(c => c.dataset.chid);
    S.dragging = null;
    const path = id => which === 'upd' ? 'updates/' + id : 'cohorts/' + nextFor + '/todos/' + id;
    if (which === 'upd') S.updates = S.updates.map(x => ids.includes(x.id) ? { ...x, order: ids.indexOf(x.id) * 1000 } : x);
    else S.adminNext = (S.adminNext || []).map(x => ids.includes(x.id) ? { ...x, order: ids.indexOf(x.id) * 1000 } : x);
    render();
    if (which !== 'upd' && !nextFor) return;
    await Promise.all(ids.map((id, i) => Store.set(path(id), { order: i * 1000 })));
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
});

// Partners box: drag a partner by its grip to move it up or down; the order is saved (meta/admin.partnerOrder).
let ptDragEnd = 0;
document.addEventListener('pointerdown', e => {
  const grip = e.target.closest && e.target.closest('[data-ptgrip]');
  if (!grip) return;
  e.preventDefault();
  const row = grip.closest('li'), list = row.parentElement;
  S.dragging = { type: 'partners' }; // (no redraws mid-drag)
  row.classList.add('moving');
  const move = ev => {
    const after = [...list.children].find(c => c !== row && ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    if (after) { if (after !== row.nextSibling) list.insertBefore(row, after); } else if (list.lastElementChild !== row) list.appendChild(row);
  };
  const up = async () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    row.classList.remove('moving');
    ptDragEnd = Date.now();
    const ids = [...list.querySelectorAll('[data-ptid]')].map(c => c.dataset.ptid);
    const old = (S.admin && S.admin.partnerOrder) || [];
    S.dragging = null;
    if (ids.join() === old.filter(id => ids.includes(id)).join() && old.length >= ids.length) { render(); return; }
    const order = [...ids, ...old.filter(id => !ids.includes(id))]; // (keeps the spot of anyone not on the list right now)
    S.admin = { ...(S.admin || {}), partnerOrder: order };
    render();
    try { await Store.set('meta/admin', { partnerOrder: order }); } catch (err) { toast('Couldn’t save the order. Try again.'); }
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
});
// (the grip, or the end of a drag, never opens the partner)
document.addEventListener('click', e => {
  if ((e.target.closest && e.target.closest('[data-ptgrip]')) || Date.now() - ptDragEnd < 400) { e.preventDefault(); e.stopPropagation(); }
}, true);

// Links window: drag a link by its grip to move it (mouse or finger).
document.addEventListener('pointerdown', e => {
  const grip = e.target.closest && e.target.closest('[data-lkgrip]');
  if (!grip || !S.linksDraft) return;
  e.preventDefault();
  const row = grip.closest('.lk-row'), list = row.parentElement;
  S.dragging = { type: 'lkorder' }; S.lkPick = null; // (no redraws mid-drag)
  row.classList.add('moving');
  const move = ev => {
    const after = [...list.children].find(c => c !== row && ev.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    if (after) { if (after !== row.nextSibling) list.insertBefore(row, after); } else if (list.lastElementChild !== row) list.appendChild(row);
  };
  const up = () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    row.classList.remove('moving');
    const order = [...list.children].map(c => Number(c.dataset.i));
    S.linksDraft = order.map(i => S.linksDraft[i]);
    S.dragging = null; render();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
});

/* ---------- Discounts (Jan 2027, payments step 2) ----------
   Bella + Nick only: helpers never see the box, and discountCodes/* is staff-only (the rules' catch-all).
   discountCodes/{CODE}  { code, kind: 'person' | 'public' | 'referral', type: '$' | '%', amount, maxUses (0 = no limit),
                           ends (yyyy-MM-dd; '' = no end, referral codes), on, who, email, note,
                           ref: { cohort, sid, name, email } (referral: whose code it is), created, used (the checkout counts, step 3+) }
   A code comes off TUITION only (never books) and never off the deposit: the next / final installments, or full tuition
   paid up front. Used at a deposit-only enrollment, it's saved and comes off their next + final (the checkout, step 3).
   A referral code gives the new student nothing; the student it belongs to earns DC_REF_PCT of the new student's tuition,
   after the drop period (step 6). Referral codes are made on their own for Active / Upcoming cohorts' students (dcRefSync).
   A student's own discount ($ off each installment or % of tuition) stays in the Payments pop-up (emails.js). */
const DC_REF_PCT = 10;
const dcLive = c => c.on !== false && (!c.ends || c.ends >= todayIso()) && !(c.maxUses > 0 && (c.used || 0) >= c.maxUses);
const dcOffText = c => c.kind === 'referral' ? `Referral · ${DC_REF_PCT}% back to ${c.ref ? c.ref.name : 'them'}`
  : (c.type === '%' ? `${c.amount}%` : usd(Number(c.amount) || 0)) + ' off tuition';
const dcState = c => c.on === false ? 'Off' : c.ends && c.ends < todayIso() ? 'Ended' : c.maxUses > 0 && (c.used || 0) >= c.maxUses ? 'Used up' : '';
function dcWatch() {
  if (amHelper()) return [];
  return [Store.watch('discountCodes', list => { S.dcList = list || []; render(); if (S.cohortKey) dcRefSync(S.cohortKey); })];
}
function adminDiscountsBox() {
  if (amHelper()) return '';
  const all = S.dcList, open = k => pref('dcFold:' + k) === 'open';
  const sub = c => [dcOffText(c), c.kind === 'referral' ? (c.ref && c.ref.cohort) : c.who, c.note,
    c.kind === 'referral' ? ((c.used || 0) + ' enrolled with it') : c.maxUses > 0 ? `${c.used || 0}/${c.maxUses} used` : `${c.used || 0} used`,
    c.ends ? (c.ends < todayIso() ? 'ended ' : 'ends ') + shortDate(c.ends) : ''].filter(Boolean).map(esc).join(' · ');
  const row = c => `<li class="inq-row dc-row" data-act="dcOpen" data-id="${esc(c.code)}"><span class="inq-main"><span class="inq-name"><span class="dc-code">${esc(c.code)}</span>${dcState(c) ? ` <em class="tag-soft">${dcState(c)}</em>` : ''}</span>
    <span class="inq-sub">${sub(c)}</span></span></li>`;
  const fold = (k, label, list) => list.length ? `<div class="rv-past"><button class="rv-fold" data-act="dcFold" data-k="${k}" aria-expanded="${open(k)}">${open(k) ? '▾' : '▸'} ${label} (${list.length})</button>${open(k) ? `<ul class="checks inq-list">${list.map(row).join('')}</ul>` : ''}</div>` : '';
  let body = '<p class="empty">Loading…</p>';
  if (all) {
    const codes = all.filter(c => c.kind !== 'referral'), refs = all.filter(c => c.kind === 'referral').sort((a, b) => a.code.localeCompare(b.code));
    const live = codes.filter(dcLive).sort((a, b) => String(a.ends || '9').localeCompare(String(b.ends || '9'))), done = codes.filter(c => !dcLive(c)).sort((a, b) => (b.created || 0) - (a.created || 0));
    body = `${live.length ? `<ul class="checks inq-list">${live.map(row).join('')}</ul>` : '<p class="empty">No codes working right now. Tap + to make one.</p>'}
      ${fold('done', 'Ended or off', done)}${fold('ref', 'Referral codes', refs)}`;
  }
  return `<section class="box admin-discounts">
    ${adminHead('Discounts', '<button class="add-plus small-plus" data-act="dcNew" title="Make a discount code" aria-label="Make a discount code">+</button>')}
    ${body}
  </section>`;
}
function dcModal() {
  const e = S.dcEd, c = e.item || {}, v = k => esc(S.drafts['dc-' + k] ?? ''), kind = S.drafts['dc-kind'] || 'person', type = S.drafts['dc-type'] || '$';
  const chip = (act, val, cur, label) => `<button class="chip ${cur === val ? 'on' : ''}" data-act="${act}" data-v="${val}">${label}</button>`;
  const ref = kind === 'referral';
  return `<div class="overlay" data-act="dcClose"><div class="modal small-modal dc-modal" data-stop>
    <div class="modal-head"><h2>${e.isNew ? 'New discount code' : ref ? 'Referral code' : 'Discount code'}</h2><button class="x big" data-act="dcClose" aria-label="Close">×</button></div>
    <div class="modal-body pad-top">
      ${ref ? `<p class="muted small">${esc(c.ref ? c.ref.name : '')}’s code (${esc(c.ref ? c.ref.cohort : '')}). Anyone who enrolls with it earns ${esc(c.ref ? c.ref.name.split(',').pop().trim() : 'them')} ${DC_REF_PCT}% of the new student’s tuition back, after the drop period. It doesn’t take anything off for the new student.</p>`
        : `<div class="chips dc-kind">${chip('dcKind', 'person', kind, 'For one person')}${chip('dcKind', 'public', kind, 'Public (holiday, etc.)')}</div>
      ${kind === 'person' ? `<div class="dc-two"><label class="field">Their name<input id="dc-who" data-draft="dc-who" value="${v('who')}" placeholder="Molly Smith" autocomplete="off"></label>
        <label class="field">Email <span class="muted small">(optional)</span><input id="dc-email" data-draft="dc-email" type="email" value="${v('email')}" placeholder="molly@example.com" autocomplete="off"></label></div>` : ''}
      <label class="field">Why <span class="muted small">(optional)</span><input id="dc-note" data-draft="dc-note" list="dcNotes" value="${v('note')}" placeholder="Healthcare provider, military, holiday…" autocomplete="off"></label>
      <datalist id="dcNotes"><option value="Healthcare provider"><option value="Military"><option value="Returning student"><option value="Holiday special"><option value="Follow-up"></datalist>
      <p class="mini-head">Discount <span class="muted small">(tuition only, never the deposit or books)</span></p>
      <div class="dc-amt">${chip('dcType', '$', type, '$ off')}${chip('dcType', '%', type, '% off')}
        <input id="dc-amount" data-draft="dc-amount" inputmode="decimal" value="${v('amount')}" placeholder="${type === '%' ? '10' : '100'}" autocomplete="off" aria-label="Amount"><span class="muted small">${type === '%' ? '% of their tuition' : 'off their tuition'}</span></div>`}
      <div class="dc-two">
        <label class="field">Code<span class="dc-code-in"><input id="dc-code" data-draft="dc-code" value="${v('code')}" placeholder="Blank = one made for you" autocomplete="off" autocapitalize="characters" spellcheck="false">${(e.isNew || !(c.used > 0)) && !S.drafts['dc-code'] ? `<button class="link" data-act="dcSuggest">Suggest one</button>` : ''}</span></label>
        ${ref ? '' : `<label class="field">How many uses<input id="dc-uses" data-draft="dc-uses" inputmode="numeric" value="${v('uses')}" placeholder="${kind === 'person' ? '1' : 'No limit'}" autocomplete="off"></label>`}
      </div>
      ${ref ? '' : `<div class="field dc-ends">Ends<span class="ai-date">${datePicker('dc-ends', { optional: true, empty: 'Pick a date', title: 'Last day it works' })}</span></div>`}
      ${e.isNew ? '' : `<div class="chips dc-onoff">${chip('dcOn', 'on', S.drafts['dc-on'] !== false ? 'on' : 'off', 'Turned on')}${chip('dcOn', 'off', S.drafts['dc-on'] !== false ? 'on' : 'off', 'Turned off')}</div>
        <p class="muted small">${(c.used || 0) ? `Used ${c.used} time${c.used === 1 ? '' : 's'}.` : 'Not used yet.'}${c.created ? ' Made ' + esc(shortDate(isoOf(new Date(c.created)))) + '.' : ''}</p>`}
      ${e.err ? `<p class="err">${esc(e.err)}</p>` : ''}
    </div>
    <div class="modal-foot">${!e.isNew && !(c.used > 0) ? '<button class="link danger" data-act="dcDel">Delete</button>' : ''}<button class="btn primary" data-act="dcSave" ${e.busy ? 'disabled' : ''}>${e.busy ? 'Saving…' : 'Save'}</button></div>
  </div></div>`;
}
// A code from what's typed: MOLLY100 (a person: first name + the amount), HOLIDAY150, HERO10.
function dcSuggest() {
  const d = k => String(S.drafts['dc-' + k] || '').trim(), amt = String(Number(String(d('amount')).replace(/[$,%\s]/g, '')) || '');
  const word = s => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 10);
  const who = d('who'), first = who.includes(',') ? who.split(',').pop().trim().split(/\s+/)[0] : who.split(/\s+/)[0];
  const base = (S.drafts['dc-kind'] || 'person') === 'person' ? word(first || 'STUDENT') : word((d('note').split(/\s+/)[0]) || 'SPECIAL');
  let code = base + amt, n = 2;
  while ((S.dcList || []).some(c => c.code === code && (!S.dcEd || S.dcEd.id !== code))) code = base + amt + '-' + n++;
  return code;
}
function dcFill(c) {
  const put = (k, val) => { S.drafts['dc-' + k] = val; };
  put('kind', c.kind || 'person'); put('type', c.type || '$'); put('who', c.who || ''); put('email', c.email || ''); put('note', c.note || '');
  put('amount', c.amount ? String(c.amount) : ''); put('code', c.code || ''); put('uses', c.maxUses ? String(c.maxUses) : '');
  put('ends', c.ends || ''); put('on', c.on !== false);
}
async function dcSave() {
  const e = S.dcEd, old = e.item || null, d = k => S.drafts['dc-' + k], kind = old && old.kind === 'referral' ? 'referral' : d('kind') || 'person';
  const code = String(d('code') || '').trim().toUpperCase() || (e.isNew ? dcSuggest() : old.code);
  const amount = Number(String(d('amount') || '').replace(/[$,%\s]/g, '')), uses = Number(String(d('uses') || '').trim() || (kind === 'person' ? 1 : 0));
  const err = !/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(code) ? 'Codes are 3–24 letters, numbers or dashes.'
    : (S.dcList || []).some(c => c.code === code && (!old || old.code !== code)) ? code + ' is already a code.'
    : kind !== 'referral' && !(amount > 0) ? 'Type how much it takes off.'
    : kind !== 'referral' && d('type') === '%' && amount > 100 ? 'A percent can’t be over 100.'
    : kind !== 'referral' && !(uses >= 0 && Number.isInteger(uses)) ? 'Uses should be a whole number (blank = no limit).'
    : kind !== 'referral' && !isIsoDate(d('ends')) ? 'Pick the last day it works, so a shared code can’t live forever.'
    : kind === 'person' && !String(d('who') || '').trim() ? 'Type who it’s for.' : '';
  if (err) { e.err = err; render(); return; }
  const data = kind === 'referral' ? { ...old, code, on: d('on') !== false }
    : { code, kind, type: d('type') === '%' ? '%' : '$', amount, maxUses: uses, ends: d('ends'), on: e.isNew ? true : d('on') !== false,
      who: kind === 'person' ? String(d('who') || '').trim() : '', email: kind === 'person' ? String(d('email') || '').trim() : '', note: String(d('note') || '').trim(),
      created: old ? old.created || Date.now() : Date.now(), used: old ? old.used || 0 : 0 };
  delete data.id;
  e.busy = true; e.err = ''; render();
  try {
    await Store.set('discountCodes/' + code, data, false);
    if (old && old.code !== code) await Store.del('discountCodes/' + old.code);
    S.dcEd = null; toast(e.isNew ? code + ' is ready to use.' : 'Saved.');
  } catch (err2) { e.busy = false; e.err = 'Couldn’t save: ' + (err2.message || err2); }
  render();
}
// Referral codes, made on their own: every student on an Active / Upcoming cohort gets one (LASTNAME + 2 digits, kept forever).
let dcRefBusy = false;
async function dcRefSync(key) {
  if (amHelper() || dcRefBusy || !S.dcList || !S.sheet || key !== S.cohortKey) return;
  const co = (S.cohorts || []).find(x => x.key === key);
  if (!co || isOldCohort(co) || !/active|upcoming/i.test(co.status || '')) return;
  const have = new Set(S.dcList.filter(x => x.kind === 'referral' && x.ref && x.ref.cohort === key).map(x => x.ref.sid));
  const need = students().filter(s => !s.out && s.sid && !have.has(s.sid));
  if (!need.length) return;
  dcRefBusy = true;
  const taken = new Set(S.dcList.map(x => x.code));
  try {
    for (const s of need) {
      const nm = String(s.name || ''), last = (nm.includes(',') ? nm.split(',')[0] : nm.trim().split(/\s+/).pop() || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'REFER';
      let h = 0; for (const ch of key + s.sid) h = (h * 31 + ch.charCodeAt(0)) % 90;
      let n = h + 10, code = last + n;
      while (taken.has(code)) { n = n >= 99 ? 10 : n + 1; code = last + n; }
      taken.add(code);
      await Store.set('discountCodes/' + code, { code, kind: 'referral', type: '$', amount: 0, maxUses: 0, ends: '', on: true, who: '', email: '', note: '',
        ref: { cohort: key, sid: s.sid, name: nm, email: String(s.email || '').trim() }, created: Date.now(), used: 0 }, false);
    }
  } catch (err) { console.warn('Referral codes not made:', err); }
  dcRefBusy = false;
}
async function dcAct(a, d) {
  switch (a) {
    case 'dcNew': dcFill({}); S.drafts['dc-ends'] = addDays(todayIso(), 30); S.dcEd = { isNew: true, item: null, busy: false, err: '' }; render(); return true;
    case 'dcOpen': { const c = (S.dcList || []).find(x => x.code === d.id); if (!c) return true; dcFill(c); S.dcEd = { isNew: false, id: c.code, item: c, busy: false, err: '' }; render(); return true; }
    case 'dcClose': if (S.dcEd && !S.dcEd.busy) { S.dcEd = null; S.datePick = null; render(); } return true;
    case 'dcKind': S.drafts['dc-kind'] = d.v; if (d.v === 'public' && S.drafts['dc-ends'] === addDays(todayIso(), 30)) S.drafts['dc-ends'] = addDays(todayIso(), 21); render(); return true;
    case 'dcType': S.drafts['dc-type'] = d.v; render(); return true;
    case 'dcOn': S.drafts['dc-on'] = d.v === 'on'; render(); return true;
    case 'dcSuggest': S.drafts['dc-code'] = dcSuggest(); render(); return true;
    case 'dcFold': pref('dcFold:' + d.k, pref('dcFold:' + d.k) === 'open' ? '' : 'open'); render(); return true;
    case 'dcSave': await dcSave(); return true;
    case 'dcDel': {
      const c = S.dcEd && S.dcEd.item; if (!c || !confirm('Delete ' + c.code + '? It stops working right away.')) return true;
      await Store.del('discountCodes/' + c.code); S.dcEd = null; toast('Deleted.'); render(); return true;
    }
  }
  return false;
}

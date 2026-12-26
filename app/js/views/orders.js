// Shop orders made in MORO (server/Orders.gs). One module, two screens:
//  - "My order" (route orders, the cashier): the cashier opens a shift in the shop they work in now (no other
//    cashier can take it until the shift ends), writes the shop's order (every item may be ordered, picked
//    by store or department; only "available / not available" shows, never a quantity or a price), keeps it
//    as a draft or sends it (for the next day), follows it, and receives it when it arrives.
//  - "Approve orders" (route orderapprove, distribution): the quantities of a sent order are approved (a line
//    may be changed or set to 0), or the order is rejected with a reason.
import { call } from '../api.js';
import { Data, STORES } from '../data.js';
import { t, errText, getLang } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog, icon } from '../ui.js';
import { field, newId, combo, unitSwitch } from '../components.js';
import { shrink, photoButton } from '../photos.js';
import { Outbox } from '../outbox.js';
import { paintPics } from '../itempics.js';
import { awake } from '../activity.js';

const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PURCHASE = 'PURCHASE';

const PILL = { draft: 'out', sent: 'soon', approved: 'soon', ready: 'in', in_trip: 'soon', loaded: 'soon', delivered: 'soon', received: 'in',
  invoiced: 'in', rejected: 'low', cancelled: 'out', merged: 'out' };
const SHORT_REASONS = ['damaged', 'short_in_trip', 'loading_error', 'other'];
// the cashier's tabs: a tab shows the orders of these statuses
const CASHIER_TABS = { new: null, draft: ['draft'], sent: ['sent', 'approved', 'ready', 'in_trip', 'loaded'], delivered: ['delivered'],
  archive: ['received', 'invoiced', 'rejected', 'cancelled', 'merged'] };
const APPROVE_TABS = ['follow', 'sent', 'approved', 'ready', 'diff', 'rejected', ''];
// the stages of an order on the follow-up tab, in order
// a small order of one item that purchasing bought for a shop's shortage and brought straight to it (Shortfalls.buy)
const boughtByPurchasing = (o) => !!o.parent_id && (o.lines || []).length === 1 && o.lines[0].purchase === 'shortage';
const STAGES = ['sent', 'approved', 'ready', 'in_trip', 'loaded', 'delivered', 'received', 'invoiced'];
const tabs = { orders: 'new', orderapprove: 'sent' };
let cleanup = null;
// the order being written, saved as a draft on the server at once (before a shift ends or the user signs out)
let openOrderSave = null;
export async function saveOpenOrder() { if (openOrderSave) await openOrderSave(); }

/** The cashier ends the shift with the amount collected in it (before the shop is free for another cashier).
 *  Also from the button in the top bar, on every screen. True when the shift was ended. */
// a quantity against what was ordered: less in red ▼, more in blue ▲ ('' shows nothing)
const mk = (l, q, sq) => {
  if (q === '' || q === null || q === undefined) return h('td.num', '');
  const c = Number(q) === Number(l.qty) ? '' : Number(q) < Number(l.qty) ? 'lt' : 'gt';
  return h('td', { class: 'num' + (c ? ' q-' + c : '') }, sq(q), c ? h('span', c === 'lt' ? ' ▼' : ' ▲') : null);
};

export async function endShift() {
  await saveOpenOrder();
  // a shop's assistant leaves the shop: nothing to declare
  if ((Data.user || {}).role === 'shop_assistant') {
    if (!(await confirm(t('shop_leave_confirm')))) return false;
    try { await call('orders.shiftEnd', {}); await Data.refresh(); window.dispatchEvent(new Event('moro-shift')); return true; } catch (e) { toast(errText(e), 'err'); return false; }
  }
  const res = await dialog((close) => {
    const amount = trackFilled(h('input.input.num#sh-amount', { type: 'number', step: 'any', min: 0, inputmode: 'decimal' }));
    const note = trackFilled(h('input.input#sh-note'));
    const ok = () => (amount.value === '' || Number(amount.value) < 0 ? flash(amount) : close({ amount: Number(amount.value), note: note.value.trim() }));
    return [h('h3', t('shift_end')), h('p', t('shift_end_confirm')), field(t('shift_amount'), amount), field(t('note'), note),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('shift_end')))];
  });
  if (!res) return false;
  try { await call('orders.shiftEnd', res); await Data.refresh(); window.dispatchEvent(new Event('moro-shift')); return true; } catch (e) { toast(errText(e), 'err'); return false; }
}

export async function render(root, name) {
  if (cleanup) cleanup();
  const approveMode = name === 'orderapprove';
  // a branch manager: one of their branches, chosen on this screen (kept on the device), never a shift
  const MGR_SHOP = 'moro.orders.mgrShop';
  const mgr = !approveMode && (Data.user || {}).role === 'branch_manager' && !(Data.user || {}).shop;
  const myBranches = mgr ? ((Data.user || {}).branches || []) : [];
  let mgrShop = '';
  if (mgr) { try { mgrShop = localStorage.getItem(MGR_SHOP) || ''; } catch { /* storage blocked */ } if (!myBranches.includes(mgrShop)) mgrShop = myBranches.length === 1 ? myBranches[0] : ''; }
  const shop = mgr ? mgrShop : (Data.user || {}).shop;
  // the shop goes with every call of a branch manager (the server checks it is one of theirs)
  const shopArg = mgr ? { shop } : {};
  const shopName = (id) => (Data.parties.get(id) || {}).name || id;
  // the cashier ("My order") and distribution (approving) read and type quantities in the unit the storekeeper set
  // for the item (its store unit: BOX = 12 PC); the server keeps the base unit.
  const su = (itOrId) => {
    const it = typeof itOrId === 'string' ? Data.items.get(itOrId) : itOrId;
    const f = it && it.store_unit ? Data.factorOf(it, it.store_unit) : null;
    return f && f !== 1 ? { f, u: String(it.store_unit).toUpperCase() } : { f: 1, u: (it && it.unit) || '' };
  };
  // a line of an order: the unit distribution picked for it (show_unit) when it is still one of the item's units
  const suL = (l, it) => {
    const item = it || (l.item_id ? Data.items.get(l.item_id) : null);
    const f = l.show_unit && item ? Data.factorOf(item, l.show_unit) : null;
    return f ? { f, u: String(l.show_unit).toUpperCase() } : su(item || l.item_id);
  };
  const r6 = (n) => Math.round(n * 1e6) / 1e6;
  const inSu = (it, q) => { const x = su(it); return fmtNum(r6(Number(q) / x.f)) + ' ' + x.u; };
  // a quantity typed in the store unit, back in the base unit (ref: the base quantity it should match when unchanged)
  const toBase = (it, v, ref) => { const b = r6(Number(v) * su(it).f); return ref !== undefined && Math.abs(b - ref) < 1e-3 ? ref : b; };
  // the same for a line of an order, typed in the line's unit
  const lineBase = (l, v, ref) => { const b = r6(Number(v) * (l.item_id ? suL(l).f : 1)); return ref !== undefined && Math.abs(b - ref) < 1e-3 ? ref : b; };

  // ---------- the cashier's shift: the shop they work in now
  const asst = (Data.user || {}).role === 'shop_assistant';
  if (mgr && !shop) {
    const pick = (id) => { try { localStorage.setItem(MGR_SHOP, id); } catch { /* storage blocked */ } render(root, name); };
    root.replaceChildren(h('div.card.form-card', h('h2', t('shop_join')),
      myBranches.length ? h('div.form-actions', myBranches.map((id) => h('button.btn.secondary', { type: 'button', onclick: () => pick(id) }, shopName(id))))
        : h('p.muted', t('cashier_no_shop'))));
    return;
  }
  if (!approveMode && !shop) {
    const shops = [...Data.parties.values()].filter((p) => p.kind === 'shop' && p.active === true).sort((a, b) => a.name.localeCompare(b.name));
    const sel = h('select.input#o-shop', h('option', { value: '' }, '—'), shops.map((p) => h('option', { value: p.party_id }, p.name)));
    root.replaceChildren(h('div.card.form-card', h('h2', t(asst ? 'shop_join' : 'shift_open')), h('small.muted', t(asst ? 'shop_join_help' : 'shift_open_help')), field(t('shop'), sel),
      h('div.form-actions', h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
        if (!sel.value) return flash(sel);
        const btn = e.currentTarget; btn.disabled = true;
        try { await call('orders.shift', { shop: sel.value }); await Data.refresh(); window.dispatchEvent(new Event('moro-shift')); render(root, name); }
        catch (ex) {
          btn.disabled = false;
          if (ex.code !== 'shop_taken') return toast(errText(ex), 'err');
          // left open by a cashier who signed out: taken over, that shift closes without its amount
          if (!(await confirm(t('shift_takeover_confirm', { name: ex.detail || '' })))) return;
          try { await call('orders.shift', { shop: sel.value, takeover: true }); await Data.refresh(); window.dispatchEvent(new Event('moro-shift')); render(root, name); }
          catch (e2) { toast(errText(e2), 'err'); }
        }
      } }, t(asst ? 'shop_join' : 'shift_start')))));
    return;
  }
  const parts = [];
  if (!approveMode) {
    // the cashier's order screen is about the order only: on a phone the top and bottom bars give way to this
    // one bar (back home, the shop, end the shift)
    document.body.classList.add('pos-focus');
    parts.push(h('div.shift-bar', h('a.pos-home', { href: '#/home', title: t('home'), 'aria-label': t('home') }, icon('home'), h('span', t('home'))),
      h('span.shift-shop', h('b', h('bdi', shopName(shop)))),
      mgr && myBranches.length > 1 ? h('button.btn.secondary', { type: 'button', onclick: () => { try { localStorage.removeItem(MGR_SHOP); } catch { /* storage blocked */ } render(root, name); } }, t('shop_change'))
        : mgr ? null : Data.can('orders.shiftEnd') ? h('button.btn.secondary', { type: 'button', onclick: async () => { if (await endShift()) render(root, name); } }, t(asst ? 'shop_leave' : 'shift_end')) : null));
  }

  // ---------- tabs
  let tab = tabs[name];
  const tabBar = h('div.tabs');
  // the admin receives a delivered order in the cashier's place: a tab of the orders that arrived
  const standIn = Data.user && Data.user.role === 'admin' && Data.can('orders.receive');
  const keys = approveMode ? (standIn ? APPROVE_TABS.flatMap((k) => (k === 'diff' ? ['delivered', k] : [k])) : APPROVE_TABS) : Object.keys(CASHIER_TABS);
  if (!keys.includes(tab)) tab = keys[0];
  // distribution: how many orders wait in each tab (rejected: those rejected since the tab was last opened)
  const counts = {};
  keys.forEach((k) => {
    counts[k] = h('span.tab-count', { hidden: true });
    tabBar.append(h('button', { type: 'button', class: k === tab ? 'on' : '',
      onclick: (e) => { tab = tabs[name] = k; [...tabBar.children].forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); show(); } },
      t(approveMode ? 'order_st_' + (k || 'all') : 'otab_' + k), counts[k]));
  });
  const SEEN_REJECTED = 'moro.orders.rejectedSeen';
  const seenRejected = () => { try { return localStorage.getItem(SEEN_REJECTED) || ''; } catch { return ''; } };
  function drawCounts(all) {
    // the items this shop orders most (its recent orders): first in the catalogue
    if (!approveMode) {
      const f = {};
      all.forEach((o) => (o.lines || []).forEach((l) => { if (l.item_id) f[l.item_id] = (f[l.item_id] || 0) + 1; }));
      if (JSON.stringify(f) !== JSON.stringify(orderFreq)) { orderFreq = f; if (redrawCatalog) redrawCatalog(); }
    }
    // the cashier: orders delivered to the shop, waiting to be received
    if (!approveMode) {
      // what purchasing brought counts once per shop (one card), like an order
      const del = all.filter((o) => o.status === 'delivered');
      const d = del.filter((o) => !boughtByPurchasing(o)).length + new Set(del.filter(boughtByPurchasing).map((o) => o.shop_party_id)).size;
      if (counts.delivered) { counts.delivered.hidden = !d; counts.delivered.textContent = String(d); }
      return;
    }
    // the rejected tab opened: the latest rejection seen is kept (the server's own time, so the clocks never differ)
    if (tab === 'rejected') {
      const last = all.filter((o) => o.status === 'rejected').map((o) => String(o.decided_at || '')).sort().pop() || '';
      try { if (last > seenRejected()) localStorage.setItem(SEEN_REJECTED, last); } catch { /* storage blocked */ }
    }
    const seen = seenRejected();
    const n = { sent: 0, approved: 0, ready: 0, delivered: 0, diff: 0, rejected: 0 };
    all.forEach((o) => {
      if (o.status === 'received' && o.diff_status === 'pending') n.diff++;
      else if (o.status === 'rejected') { if (tab !== 'rejected' && String(o.decided_at || '') > seen) n.rejected++; }
      else if (o.status in n) n[o.status]++;
    });
    Object.keys(n).forEach((k) => { if (counts[k]) { counts[k].hidden = !n[k]; counts[k].textContent = String(n[k]); } });
    // late orders on their way (worked out by the server, with the data)
    const late = Number((Data.boot || {}).follow_late) || 0;
    if (counts.follow && tab !== 'follow') { counts.follow.hidden = !late; counts.follow.textContent = String(late); }
  }
  const editorBox = h('div');
  const listBox = h('div.req-list');
  parts.push(h('div.card', h('div.card-head', h('h2', t(approveMode ? 'orderapprove' : 'orders')), tabBar), editorBox, listBox));

  function show() {
    const isNew = !approveMode && tab === 'new';
    editorBox.hidden = !isNew;
    listBox.hidden = isNew;
    if (isNew) { drawEditor(); refreshCounts(); } else loadList();
  }

  // ---------- a new order (or a draft being changed)
  let editing = null;
  let lines = [];
  // a special order: the customer's date, time and place, and products described by the cashier
  let kind = 'normal';
  let sp = {};
  // the order being written is never lost: kept on the device at every change (and brought back when the screen
  // opens again), and saved as a draft on the server when the user leaves the screen or the app (the same draft
  // each time: one client id until it is saved or sent by hand)
  const WIP = 'moro.orders.wip.' + ((Data.user || {}).user_id || '');
  let wipClient = null, dirty = false, noteText = '';
  const wipKeep = () => {
    try {
      if (!lines.length) { localStorage.removeItem(WIP); return; }
      localStorage.setItem(WIP, JSON.stringify({ shop, order_id: editing ? editing.order_id : '', order_no: editing ? editing.order_no : '', client_id: wipClient,
        kind, sp, note: noteText, lines: lines.map((l) => Object.assign({}, l, { photos: [] })) }));
    } catch { /* storage blocked or full */ }
  };
  const wipClear = () => { try { localStorage.removeItem(WIP); } catch { /* storage blocked */ } wipClient = null; dirty = false; };
  const changed = () => { dirty = true; if (!wipClient && !editing) wipClient = newId(); wipKeep(); };
  if (!approveMode && shop) {
    try {
      const w = JSON.parse(localStorage.getItem(WIP) || 'null');
      if (w && w.shop === shop && Array.isArray(w.lines) && w.lines.length) {
        lines = w.lines; kind = w.kind === 'special' ? 'special' : 'normal'; sp = w.sp || {}; noteText = w.note || ''; wipClient = w.client_id || null;
        editing = w.order_id ? { order_id: w.order_id, order_no: w.order_no, note: w.note } : null;
        dirty = true;
      }
    } catch { /* nothing kept */ }
  }
  // a normal order only: a special one is saved by hand (its customer and photos)
  async function autoSave(direct) {
    if (approveMode || !dirty || !lines.length || kind === 'special') return;
    const payload = Object.assign({ order_id: editing ? editing.order_id : undefined, client_id: wipClient || newId(), note: noteText, lines, send: false }, shopArg);
    dirty = false;
    try { if (direct) await call('orders.save', payload); else await Outbox.add('orders.save', payload, t('orders')); }
    catch { dirty = true; }
  }
  openOrderSave = () => autoSave(true);
  let source = 'all';        // the item picker: all, a store, or a department
  let orderFreq = {};        // item → how many of this shop's recent orders had it
  let redrawCatalog = null;
  let srcOpen = '';          // which list of the picker is open: 'store', 'dept' or none
  let longT = null, longDone = false;   // the long press on a card
  function drawEditor() {
    // the stores (final products come by department) and the producing departments
    const depts = Data.producingDepts();
    const inSource = (i) => source === 'all' || (source.startsWith('s:') ? Data.storeOf(i) === source.slice(2) && Data.storeOf(i) !== 'FINAL'
      : Data.storeOf(i) === 'FINAL' && i.dept === source.slice(2));
    // the item chosen on a card (POS): its quantity is typed in the bar that stays at hand
    const item = { value: '', input: null, clear() { this.value = ''; drawCards(); } };
    // a department named "Section (عربي) English": only the part in the screen's language, so it fits one line
    const deptName = (n) => { const m = /^\s*section\s*\(([^)]+)\)\s*(.+)$/i.exec(String(n || '')); return m ? (getLang() === 'ar' ? m[1] : m[2]).trim() : String(n || ''); };
    const srcName = () => (source.startsWith('s:') ? t('store_' + source.slice(2)) : source.startsWith('d:') ? deptName((Data.parties.get(source.slice(2)) || {}).name) : '');
    const chip = (key, label) => h('button.chip' + (source === key ? '.on' : ''), { type: 'button', onclick: () => { source = source === key ? 'all' : key; srcOpen = ''; item.value = ''; drawSrc(); drawCards(); } }, label);
    const storeList = h('div.pos-chips'), deptList = h('div.pos-chips');
    const storeHead = h('button.pos-src-head', { type: 'button', onclick: () => { srcOpen = srcOpen === 'store' ? '' : 'store'; drawSrc(); } });
    const deptHead = h('button.pos-src-head', { type: 'button', onclick: () => { srcOpen = srcOpen === 'dept' ? '' : 'dept'; drawSrc(); } });
    const drawSrc = () => {
      const isStore = source.startsWith('s:'), isDept = source.startsWith('d:');
      // the choice takes the heading's place; the heading is marked while its list is open, or holds the choice
      // and the other list is not open
      storeHead.replaceChildren(h('span', srcOpen === 'store' ? '▾ ' : '▸ '), isStore ? h('b', srcName()) : t('store'));
      deptHead.replaceChildren(h('span', srcOpen === 'dept' ? '▾ ' : '▸ '), isDept ? h('b', srcName()) : t('department'));
      storeHead.classList.toggle('on', srcOpen === 'store' || (isStore && srcOpen !== 'dept'));
      deptHead.classList.toggle('on', srcOpen === 'dept' || (isDept && srcOpen !== 'store'));
      // one list open at a time: opening the store's folds the department's, and back
      storeList.hidden = srcOpen !== 'store'; deptList.hidden = srcOpen !== 'dept';
      storeList.replaceChildren(...STORES.filter((x) => x !== 'FINAL').map((x) => chip('s:' + x, t('store_' + x))));
      deptList.replaceChildren(...depts.map((d) => chip('d:' + d.party_id, deptName(d.name))));
    };
    const find = trackFilled(h('input.input#o-find', { type: 'search', placeholder: t('pos_search') }));
    const cards = h('div.pos-cards');
    const drawCards = () => {
      const q = find.value.trim().toLowerCase();
      const list = Data.activeItems().filter(inSource).filter((i) => !q || (Data.nameOf(i) + ' ' + i.name).toLowerCase().includes(q))
        // the most ordered first, then by name
        // the most-ordered items (starred in the items list) first, then this shop's usual ones
        .sort((a, b) => (b.featured === true) - (a.featured === true) || (orderFreq[b.item_id] || 0) - (orderFreq[a.item_id] || 0) || Data.nameOf(a).localeCompare(Data.nameOf(b)));
      const inOrder = new Set(lines.map((l) => l.item_id));
      const shown = list.slice(0, 120);
      // a press on a card chooses it: its quantity is typed in the card itself (－ / ＋ and ✓ adds it to the order)
      const otherName = (i) => { const o = getLang() === 'ar' ? i.name : String(i.name_ar || '').trim(); toast(o && o !== Data.nameOf(i) ? o : t('ig_other_name') + ': —'); };
      const choose = (id) => { item.value = item.value === id ? '' : id; if (item.value) qty.value = ''; drawCards(); drawBar(); if (item.value) { qty.focus(); qty.select(); } };
      cards.replaceChildren(...(list.length ? shown.map((i) => h('div.pos-card' + (item.value === i.item_id ? '.on' : '') + (inOrder.has(i.item_id) ? '.in' : '') + (i.online_photo ? '.has-pic' : ''),
        { role: 'button', tabindex: 0, 'data-pic': i.online_photo || '', onclick: (e) => { if (longDone) { longDone = false; e.preventDefault(); return; } choose(i.item_id); },
          // a long press shows the item's name in the other language for a moment (the card does not change)
          onpointerdown: (e) => { if (e.target.closest('.pos-qty')) return; clearTimeout(longT); longDone = false; longT = setTimeout(() => { longDone = true; otherName(i); }, 550); },
          onpointerup: () => clearTimeout(longT), onpointerleave: () => clearTimeout(longT), onpointercancel: () => clearTimeout(longT),
          oncontextmenu: (e) => e.preventDefault(),
          onkeydown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); choose(i.item_id); } } },
        h('bdi.pos-name', Data.nameOf(i)), h('small.pos-unit', su(i).u),
        Data.qty(i.item_id) > 0 ? h('span.pos-av.in', t('ord_available')) : '',
        i.featured === true ? h('span.pos-hot.featured', { title: t('item_featured') }, '★') : orderFreq[i.item_id] ? h('span.pos-hot', '★') : '',
        item.value === i.item_id ? qtyBox : '')) : [h('p.empty', t('no_rows'))]));
      paintPics(cards);
    };
    find.addEventListener('input', drawCards);
    redrawCatalog = () => { if (cards.isConnected) drawCards(); };
    const srcBar = h('div.pos-src', storeList, deptList, find);
    const qty = trackFilled(h('input.input.num#o-qty', { type: 'number', step: 'any', min: 0, inputmode: 'decimal', placeholder: t('qty') }));
    const step = (d) => { const v = Math.max(0, Math.round(((Number(qty.value) || 0) + d) * 1e6) / 1e6); qty.value = v ? String(v) : ''; qty.dispatchEvent(new Event('input')); qty.focus(); };
    // the quantity of the chosen card, in the card (a press inside it does not choose another card)
    const qtyBox = h('div.pos-qty', { onclick: (e) => e.stopPropagation() },
      h('button.btn.secondary.pos-step', { type: 'button', 'aria-label': '-', onclick: () => step(-1) }, '－'), qty,
      h('button.btn.secondary.pos-step', { type: 'button', 'aria-label': '+', onclick: () => step(1) }, '＋'));
    const note = trackFilled(h('input.input#o-note', { value: noteText }));
    note.addEventListener('input', () => { noteText = note.value; changed(); });
    const body = h('tbody');
    const draw = () => body.replaceChildren(...(lines.length ? lines.map((l, i) => {
      if (!l.item_id) {
        return h('tr', h('td.wrap', h('span.pill.soon', t('special')), ' ', h('bdi', l.description), ' ', photoButton(l.photo_ids, l.photos) || ''),
          h('td.num', fmtNum(l.qty) + ' ' + (l.unit || '')), h('td.num', money(l.price) + ' QR'),
          h('td', h('button.link', { type: 'button', onclick: () => { lines.splice(i, 1); changed(); draw(); } }, t('delete'))));
      }
      const it = Data.items.get(l.item_id) || { name: l.item_id, unit: '' };
      // the quantity is changed in its line (in the store unit); 0 or empty takes the line out
      const lq = h('input.input.num.line-qty', { type: 'number', step: 'any', min: 0, inputmode: 'decimal', value: String(r6(Number(l.qty) / su(it).f)),
        onchange: (e) => { const v = Number(e.target.value); if (!(v > 0)) lines.splice(i, 1); else l.qty = toBase(it, v, l.qty); changed(); draw(); drawCards(); },
        onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } });
      return h('tr', h('td.wrap', h('bdi', Data.nameOf(it))), h('td.num.nowrap', lq, ' ', h('small.muted', su(it).u)),
        h('td', Data.qty(l.item_id) > 0 ? h('span.pill.in', t('ord_available')) : ''),
        h('td', h('button.link', { type: 'button', onclick: () => { lines.splice(i, 1); changed(); draw(); drawCards(); } }, t('delete'))));
    }) : [h('tr', h('td.empty', { colspan: 4 }, t('no_lines')))])) || (typeof drawBar === 'function' && drawBar());
    const add = () => {
      if (!item.value) { flash(cards); toast(t('pos_pick'), 'err'); return; }
      if (!(Number(qty.value) > 0)) { flash(qty); qty.focus(); return; }
      const same = lines.find((l) => l.item_id === item.value);
      const base = toBase(item.value, qty.value);
      if (same) same.qty = r6(same.qty + base); else lines.push({ item_id: item.value, qty: base });
      changed();
      item.value = ''; qty.value = ''; qty.dispatchEvent(new Event('change')); draw(); drawCards(); drawBar();
    };
    qty.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    // ---- the special order: who, when, where, and the products described
    const special = kind === 'special';
    // normal / special: one button that says which it is, a press switches to the other
    const kindBtn = h('button.pos-src-head.pos-kind' + (kind === 'special' ? '.special' : ''), { type: 'button', title: t('order_kind_' + (kind === 'special' ? 'normal' : 'special')),
      onclick: () => { kind = kind === 'special' ? 'normal' : 'special'; if (kind === 'normal') lines = lines.filter((l) => l.item_id); changed(); drawEditor(); } }, '⇄ ' + t('order_kind_' + kind));
    const inp = (id, type, v) => trackFilled(h('input.input#' + id, { type, value: v || '' }));
    const cName = inp('o-cname', 'text', sp.customer_name), cPhone = inp('o-cphone', 'tel', sp.customer_phone);
    const dDate = inp('o-ddate', 'date', sp.delivery_date), dTime = inp('o-dtime', 'time', sp.delivery_time);
    const place = h('select.input#o-place', ['shop', 'customer'].map((p) => h('option', { value: p, selected: (sp.place || 'shop') === p }, t('place_' + p))));
    const addr = inp('o-addr', 'text', sp.address);
    const addrField = field(t('address_map'), addr, { wide: true });
    const syncPlace = () => { addrField.hidden = place.value !== 'customer'; };
    place.addEventListener('change', syncPlace); syncPlace();
    const keep = () => { sp = { customer_name: cName.value.trim(), customer_phone: cPhone.value.trim(), delivery_date: dDate.value, delivery_time: dTime.value,
      place: place.value, address: addr.value.trim() }; changed(); };
    [cName, cPhone, dDate, dTime, place, addr].forEach((x) => x.addEventListener('change', keep));
    const desc = inp('o-desc', 'text'), sQty = trackFilled(h('input.input.num#o-sqty', { type: 'number', step: 'any', min: 0 }));
    const sUnit = inp('o-sunit', 'text', 'PC'), price = trackFilled(h('input.input.num#o-price', { type: 'number', step: 'any', min: 0 }));
    const files = h('input#o-photos', { type: 'file', accept: 'image/*', multiple: true });
    const addSpecial = async (e) => {
      if (!desc.value.trim()) return flash(desc);
      if (!(Number(sQty.value) > 0)) return flash(sQty);
      if (price.value === '' || Number(price.value) < 0) return flash(price);
      const picked = [...files.files].slice(0, 3);
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const photos = await Promise.all(picked.map(shrink));
        lines.push({ description: desc.value.trim(), qty: Number(sQty.value), unit: sUnit.value.trim() || 'PC', price: Number(price.value), photos, photo_ids: [] });
        changed();
        desc.value = ''; sQty.value = ''; price.value = ''; files.value = ''; draw();
      } catch { toast(t('err.photo_invalid'), 'err'); }
      btn.disabled = false;
    };
    const addBtn = h('button.btn.pos-ok', { type: 'button', title: t('add_line'), 'aria-label': t('add_line'), onclick: () => { addBtn.classList.remove('attn'); add(); } }, '✓');
    qtyBox.append(addBtn);
    const addSpecialBtn = special ? h('button.btn', { type: 'button', onclick: (e) => { addSpecialBtn.classList.remove('attn'); addSpecial(e); } }, t('add_line')) : null;
    const specialBox = special ? h('div',
      h('div.form-grid', field(t('customer_name'), cName), field(t('customer_phone'), cPhone), field(t('delivery_date'), dDate), field(t('delivery_time'), dTime),
        field(t('place'), place), addrField),
      h('h4', t('special_product')), h('small.muted', t('special_product_help')),
      h('div.form-grid', field(t('description'), desc, { wide: true }), field(t('qty'), sQty), field(t('unit'), sUnit), field(t('price_unit'), price),
        field(t('photos'), files), h('div.field.end', addSpecialBtn))) : null;
    // something typed and not added to the order: it would be lost, so nothing is saved until it is added or cleared
    const pending = () => {
      if (item.value || qty.value !== '') return addBtn;
      if (special && (desc.value.trim() || sQty.value !== '' || price.value !== '' || files.files.length)) return addSpecialBtn;
      return null;
    };
    // the lines by where they are made or kept: each department, then each store, then the special products
    const sendGroups = () => {
      const by = new Map();
      lines.forEach((l) => {
        const it = l.item_id ? Data.items.get(l.item_id) || {} : null;
        const st = it ? Data.storeOf(it) : '';
        const key = !it ? '3|' + t('special') : st === 'FINAL' && it.dept ? '1|' + ((Data.parties.get(it.dept) || {}).name || it.dept) : '2|' + t('store_' + st);
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(l);
      });
      return [...by].sort((x, y) => x[0].localeCompare(y[0])).map(([k, ls]) => [k.slice(2),
        ls.slice().sort((a, b) => (a.item_id ? Data.nameOf(Data.items.get(a.item_id) || {}) : a.description).localeCompare(b.item_id ? Data.nameOf(Data.items.get(b.item_id) || {}) : b.description))]);
    };
    const save = async (send, btn) => {
      const left = pending();
      if (left) {
        left.classList.add('attn'); flash(left); left.scrollIntoView({ block: 'center', behavior: 'smooth' });
        toast(t('order_line_pending'), 'err');
        return;
      }
      if (!lines.length) { flash(special ? desc : cards); return; }
      if (special) {
        keep();
        if (!sp.customer_name) return flash(cName);
        if (!sp.delivery_date) return flash(dDate);
        if (!sp.delivery_time) return flash(dTime);
        if (sp.place === 'customer' && !sp.address) return flash(addr);
        if (sp.place === 'customer' && !sp.customer_phone) return flash(cPhone);
      }
      // what is about to be sent, line by line, to be read once more
      if (send && !(await dialog((close) => [h('h3', t(special ? 'order_send_special_confirm' : 'order_send_confirm')),
        h('p.muted', t('order_send_lines', { n: lines.length })),
        h('div.table-wrap', h('table', h('tbody', sendGroups().flatMap(([g, ls]) => [h('tr.send-group', h('th', { colspan: 2 }, g, ' ', h('small.muted', String(ls.length))))]
          .concat(ls.map((l) => h('tr',
            h('td.wrap', h('bdi', l.item_id ? Data.nameOf(Data.items.get(l.item_id) || { name: l.item_id }) : l.description)),
            h('td.num', l.item_id ? inSu(l.item_id, l.qty) : fmtNum(l.qty) + ' ' + (l.unit || ''))))))))),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
          h('button.btn', { type: 'button', onclick: () => close(true) }, t('order_send')))]))) return;
      btn.disabled = true;
      // queued on the device and sent in the background: the cashier does not wait for the server (a refusal
      // shows in the list of refused saves; the client id keeps a resend from making a second order)
      try {
        await Outbox.add('orders.save', Object.assign({ order_id: editing ? editing.order_id : undefined, client_id: wipClient || newId(), note: note.value, lines, send }, shopArg,
          special ? Object.assign({ kind: 'special' }, sp) : {}), t(special ? 'order_kind_special' : 'orders'));
        toast(t(send ? 'order_sent' : 'saved'), 'ok');
        wipClear(); noteText = '';
        editing = null; lines = []; sp = {}; drawEditor();
      } catch (e) { toast(errText(e), 'err'); btn.disabled = false; }
    };
    // the items of the list: always shown in a normal order; in a special order they open on demand
    const catalogBox = h('div', srcBar, cards);
    const barItem = h('div.pos-bar-item');
    const kept = h('small.muted.pos-kept');
    const drawBar = () => {
      kept.textContent = t('pos_lines', { n: lines.length }) + (lines.length && kind !== 'special' ? ' · ' + t('order_autosave') : '');
      const it = item.value ? Data.items.get(item.value) : null;
      barItem.replaceChildren(it ? h('bdi', Data.nameOf(it)) : h('span.muted', t('pos_pick_short')), it ? h('small.muted', ' ' + su(it).u) : '',
        h('small.pos-count', ' · ' + t('pos_lines', { n: lines.length })));
    };
    const hasCatalog = lines.some((l) => l.item_id);
    catalogBox.hidden = special && !hasCatalog;
    // one line: normal / special, the store and the department (these two only while the item cards show)
    const headsRow = h('div.pos-heads' + (editing ? '.two' : ''), editing ? null : kindBtn, storeHead, deptHead);
    const syncHeads = () => { storeHead.hidden = deptHead.hidden = catalogBox.hidden; };
    syncHeads();
    const catalogToggle = special ? h('button.btn.secondary', { type: 'button', onclick: (e) => {
      catalogBox.hidden = !catalogBox.hidden; syncHeads();
      e.currentTarget.textContent = (catalogBox.hidden ? '▸ ' : '▾ ') + t('special_catalog');
    } }, (catalogBox.hidden ? '▸ ' : '▾ ') + t('special_catalog')) : null;
    editorBox.replaceChildren(h('div.form-card', editing ? h('h3', t('order_edit_draft', { n: editing.order_no })) : null, headsRow,
      special ? h('small.muted', t('order_special_help')) : null, specialBox, catalogToggle, catalogBox,
      h('div.form-grid', field(t('note'), note, { wide: true })),
      h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('item')), h('th', t('qty')), h('th', ''), h('th', ''))), body)),
      h('div.form-actions.pos-actions',
        // always at hand at the bottom of the screen: how many lines, that they are kept, send and save as draft
        kept,
        Data.can('orders.send') ? h('button.btn.save-btn', { type: 'button', onclick: (e) => save(true, e.currentTarget) }, t('order_send')) : null,
        h(Data.can('orders.send') ? 'button.btn.secondary' : 'button.btn.save-btn', { type: 'button', onclick: (e) => save(false, e.currentTarget) }, t('save_draft')),
        editing ? h('button.btn.secondary', { type: 'button', onclick: async () => { await autoSave(false); wipClear(); noteText = ''; editing = null; lines = []; sp = {}; kind = 'normal'; drawEditor(); } }, t('close')) : null),
      null));
    drawSrc(); drawCards(); drawBar();
    draw();
  }

  // ---------- the orders of the tab
  // the numbers on the tabs while the list is not shown (the cashier writing a new order)
  function refreshCounts() { call('orders.list', approveMode ? { limit: 1000 } : shopArg).then(drawCounts).catch(() => {}); }

  let sentGroups = {};
  const mergeable = (o) => o.status === 'sent' && o.kind !== 'special' && !o.made_at;
  const groupKey = (o) => o.shop_party_id + '|' + o.delivery_date;
  /** Distribution: another order of this shop for the same day merged into this one (one preparation, one invoice). */
  async function mergeInto(o) {
    const others = (sentGroups[groupKey(o)] || []).filter((x) => x.order_id !== o.order_id);
    if (!others.length) return;
    let pick = others[0].order_id;
    const ok = await dialog((close) => [h('h3', t('order_merge'), ' · ', h('bdi', shopName(o.shop_party_id))),
      h('p', t('order_merge_help', { no: o.order_no, d: fmtDate(o.delivery_date) })),
      h('div', others.map((x) => {
        const r = h('input', { type: 'radio', name: 'merge-from', checked: x.order_id === pick, onchange: () => { pick = x.order_id; } });
        return h('label.check', r, ' ', h('b', x.order_no), ' · ', t('lines_n', { n: x.lines.length }), x.created_by_name ? ' · ' + x.created_by_name : '');
      })),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
        h('button.btn', { type: 'button', onclick: () => close(true) }, t('order_merge')))]);
    if (!ok) return;
    try { await call('orders.merge', { order_id: o.order_id, from_id: pick }); toast(t('order_merged'), 'ok'); loadList(true); }
    catch (e) { toast(errText(e), 'err'); }
  }

  async function loadList(quiet) {
    if (quiet !== true) listBox.replaceChildren(h('p.empty', '…'));
    try {
      let list;
      if (approveMode && tab === 'follow') { const f = await call('orders.follow', {}); drawFollow(f); call('orders.list', { limit: 1000 }).then(drawCounts).catch(() => {}); return; }
      if (approveMode) {
        const all = await call('orders.list', { limit: 1000 });
        drawCounts(all);
        // normal orders of one shop for the same day, sent and not approved yet: may be merged into one
        sentGroups = {};
        all.filter(mergeable).forEach((o) => { (sentGroups[groupKey(o)] = sentGroups[groupKey(o)] || []).push(o); });
        const inTab = (o) => (tab === 'diff' ? o.status === 'received' && o.diff_status === 'pending' : o.status === tab);
        list = (tab ? all.filter(inTab) : all).slice(0, 200);
      }
      else { const all = await call('orders.list', shopArg); drawCounts(all); const want = CASHIER_TABS[tab] || []; list = all.filter((o) => want.includes(o.status)); }
      // orders saved on this device and still on their way to the server
      const going = approveMode ? 0 : Outbox.queued('orders.save').length;
      // the «all» tab: the orders delivered today stay open, every other day is folded (opened by a tap, kept open on refresh)
      // «وصلت»: what purchasing bought and brought (one small order per item) on one card per shop, apart from distribution's orders
      const arrived = tab === 'delivered';
      const plain = arrived ? list.filter((o) => !boughtByPurchasing(o)) : list;
      const bought = arrived ? list.filter(boughtByPurchasing) : [];
      const shops = [...new Set(bought.map((o) => o.shop_party_id))];
      const body = !list.length ? [h('p.empty', t('no_rows'))] : approveMode && !tab ? byDay(list)
        : [...plain.map(card), ...shops.map((sp) => purchasesCard(sp, bought.filter((o) => o.shop_party_id === sp)))];
      listBox.replaceChildren(...(going ? [h('p.pill.soon', t('orders_sending', { n: going }))] : []), ...body);
    } catch (e) { listBox.replaceChildren(h('p.empty', errText(e))); }
  }

  /**
   * What purchasing bought for a shop's shortages and brought straight to it (the user, 2026-12-26): one card per shop,
   * one row per item; each item received on its own (its own small order «P-…» on the server).
   */
  function purchasesCard(shopId, list) {
    const mayReceive = Data.can('orders.receive') && (!approveMode ? shopId === shop : standIn);
    // packaging, cleaning and equipment need no temperature: the box only when something else is on the card
    const noTemp = (o) => ['PACK', 'CLEAN', 'EQUIP'].includes(Data.storeOf(Data.items.get(o.lines[0].item_id) || {}));
    const temp = mayReceive && list.some((o) => !noTemp(o)) ? trackFilled(h('input.input.num.arrival-temp', { type: 'number', step: '0.1', inputmode: 'decimal' })) : null;
    const rows = list.map((o) => {
      const l = o.lines[0];
      const it = Data.items.get(l.item_id) || { name: l.item_id, unit: l.unit };
      const su = suL(l, it), hq = r6(l.handed_qty / su.f);
      const going = sending(o.order_id);
      let cell = going ? h('span.pill.soon', t('sending')) : '';
      if (mayReceive && !going) {
        const q = trackFilled(h('input.input.num.small', { type: 'number', step: 'any', min: 0, max: hq, value: hq }));
        const why = h('select.input.small', h('option', { value: '' }, t('short_reason')), SHORT_REASONS.map((r) => h('option', { value: r }, t('short_' + r))));
        const extra = h('span.recv-short', { hidden: true }, why);
        q.addEventListener('input', () => { extra.hidden = !(lineBase(l, q.value, l.handed_qty) < l.handed_qty); });
        const btn = h('button.btn.small', { type: 'button', onclick: async () => {
          const needT = !noTemp(o);
          if (needT && (temp.value === '' || !isFinite(Number(temp.value)))) { flash(temp); toast(t('err.temp_invalid'), 'err'); return; }
          const v = q.value === '' ? -1 : lineBase(l, q.value, l.handed_qty);
          if (v < 0 || v > l.handed_qty) return flash(q);
          if (v < l.handed_qty && !why.value) return flash(why);
          btn.disabled = true;
          try { await act('orders.receive', { order_id: o.order_id, temp: needT ? Number(temp.value) : '', lines: [{ line_no: l.line_no, qty: v, reason: why.value, note: '' }] }); toast(t('order_received'), 'ok'); }
          catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
        } }, t('pb_receive'));
        cell = h('div.pb-recv', q, h('span', su.u), btn, extra);
      }
      const from = String(o.order_no).replace(/^P\d*-/, '');
      // one row per item (reads on a phone as on a computer)
      return h('div.sf-row', h('p', h('b', h('bdi', Data.nameOf(it))), ' · ', h('b', h('bdi', fmtNum(hq) + ' ' + su.u)),
        h('span.muted', ' · ' + t('pb_from') + ' ' + from + (o.delivered_at ? ' · ' + t('pb_at') + ' ' + String(o.delivered_at).slice(11, 16) : ''))), cell);
    });
    return h('div.req-card',
      h('div.card-head', h('b', h('bdi', shopName(shopId))), h('span.pill.soon', t('pb_title')), h('span.muted', t('pb_items', { n: list.length }))),
      h('small.muted', t('pb_help')),
      temp ? h('label.arrival', t('arrival_temp'), ' ', temp, h('small.muted', ' ' + t('pb_temp_help'))) : '',
      ...rows);
  }

  const openDays = new Set();
  function byDay(list) {
    const today = Data.todayIso(), groups = {};
    list.forEach((o) => { const d = String(o.delivery_date || '').slice(0, 10); (groups[d] = groups[d] || []).push(o); });
    // today first, then the coming days (nearest first), then the past days (latest first)
    const rank = (d) => (d === today ? [0, ''] : d > today ? [1, d] : [2, d]);
    const days = Object.keys(groups).sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || (x[0] === 2 ? y[1].localeCompare(x[1]) : x[1].localeCompare(y[1])); });
    return days.map((d) => {
      const head = [h('b', d === today ? t('today') + ' · ' : ''), h('span.num', d ? fmtDate(d) : '—'), h('span.tab-count', String(groups[d].length))];
      if (d === today) return h('section.day-group', h('h3.day-head', ...head), ...groups[d].map(card));
      const box = h('details.day-fold', { open: openDays.has(d) }, h('summary.day-head', ...head), ...groups[d].map(card));
      box.addEventListener('toggle', () => { if (box.open) openDays.add(d); else openDays.delete(d); });
      return box;
    });
  }

  // a decision on its way: the list is not refreshed under it (a fresh card would offer the button again)
  let busy = 0;
  // ---------- the follow-up: every order on its way, its stage, how long it has been there, late or not
  let followFilter = '';
  function drawFollow(f) {
    if (counts.follow) { const late = f.orders.filter((x) => x.level !== 'ok').length; counts.follow.hidden = !late; counts.follow.textContent = String(late); }
    const by = {};
    f.orders.forEach((x) => { by[x.stage] = (by[x.stage] || 0) + 1; });
    const lateN = f.orders.filter((x) => x.level !== 'ok').length;
    const shown = f.orders.filter((x) => !followFilter || (followFilter === 'late' ? x.level !== 'ok' : x.stage === followFilter));
    const dur = (hrs) => (hrs < 1 ? t('fu_min', { n: Math.round(hrs * 60) }) : hrs < 48 ? t('fu_h', { n: Math.round(hrs * 10) / 10 }) : t('fu_d', { n: Math.round(hrs / 24) }));
    const chip = (k, label, n, cls) => h('button', { type: 'button', class: 'fu-chip ' + (cls || '') + (followFilter === k ? ' on' : ''),
      onclick: () => { followFilter = followFilter === k ? '' : k; drawFollow(f); } }, h('b.num', String(n)), h('span', label));
    const row = (x) => {
      const at = STAGES.indexOf(x.stage);
      return h('div', { class: 'fu-row ' + x.level },
        h('div.fu-who', h('b', x.order_no), h('bdi', shopName(x.shop_party_id)), x.kind === 'special' ? h('span.pill.soon', t('special')) : null),
        h('div.fu-steps', STAGES.map((s, i) => h('span', { class: 'fu-step' + (i < at ? ' done' : i === at ? ' now' : ''), title: t('fu_st_' + s) }))),
        x.driver_id ? h('div.fu-driver', '🚚 ', h('bdi', (Data.userNames || {})[x.driver_id] || x.driver_id), x.vehicle ? h('span.muted', ' · ' + x.vehicle) : '') : null,
        h('div.fu-now', h('b', t('fu_st_' + x.stage)), x.diff_pending ? h('small.err-text', ' · ' + t('diff_pending')) : null, x.mgr_note ? h('small.mgr-note', ' · 📝 ' + x.mgr_note) : null,
          h('small', { class: 'fu-age' }, t('fu_since', { d: dur(x.hours) }), x.level !== 'ok' ? ' · ' + t('fu_usual', { d: dur(x.limit) }) : '')));
    };
    listBox.replaceChildren(
      h('div.fu-chips', chip('late', t('fu_late'), lateN, lateN ? 'bad' : ''), ...STAGES.filter((s) => by[s]).map((s) => chip(s, t('fu_st_' + s), by[s]))),
      h('small.muted', t('fu_help')),
      ...(shown.length ? shown.map(row) : [h('p.empty', t('fu_none'))]),
      Data.can('orders.setFollowHours') ? followHoursBox(f.hours) : '');
  }
  function followHoursBox(hours) {
    const inputs = {};
    const box = h('details.fold.home-group', h('summary', h('b', t('fu_hours_title'))), h('small.muted', t('fu_hours_help')),
      h('div.form-grid', Object.keys(hours).map((k) => { inputs[k] = h('input.input.num.small', { type: 'number', min: 0.5, step: 0.5, value: hours[k] }); return field(t('fu_st_' + k), inputs[k]); })),
      h('div.form-actions', h('button.btn', { type: 'button', onclick: async () => {
        const out = {}; Object.keys(inputs).forEach((k) => { out[k] = Number(inputs[k].value); });
        try { await call('orders.setFollowHours', { hours: out }); toast(t('saved'), 'ok'); loadList(true); } catch (e) { toast(errText(e), 'err'); }
      } }, t('save'))));
    return box;
  }

  // a decision on an order is queued on the device and sent in the background (the outbox): the screen does not
  // wait for the server. Until it is sent the card says so and offers no button (no second press); a refusal
  // (someone decided first…) shows in the list of refused saves.
  const ORDER_ACTIONS = ['orders.approve', 'orders.reject', 'orders.route', 'orders.closeShort', 'orders.acceptDiff', 'orders.receive', 'orders.cancel'];
  const sending = (id) => ORDER_ACTIONS.some((a) => Outbox.queued(a).some((j) => j.payload.order_id === id));
  const act = async (action, payload) => {
    const o = payload.order_id;
    await Outbox.add(action, payload, o);
    setTimeout(() => loadList(true), 0);
  };
  const onOutbox = () => { if (!listBox.hidden) loadList(true); };
  // lines distribution adds to a sent order before approving it (asked by phone…), kept until the approval is sent
  const pendingAdd = new Map();

  /** One line to add before approval: an item of MORO, or a new product (bought by purchasing). */
  async function addBefore(o) {
    const res = await dialog((close) => {
      let mode = 'item';
      const pick = combo({ id: 'ab-item', placeholder: t('lookup_hint'),
        options: () => Data.activeItems().filter((i) => !o.lines.some((l) => l.item_id === i.item_id) && !(pendingAdd.get(o.order_id) || []).some((a) => a.item_id === i.item_id))
          .map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: su(i).u })) });
      const desc = trackFilled(h('input.input#ab-desc', { placeholder: t('add_new_desc') }));
      const unit = trackFilled(h('input.input.small#ab-unit', { value: 'PC' }));
      const files = h('input#ab-photos', { type: 'file', accept: 'image/*', multiple: true });
      const q = trackFilled(h('input.input.num#ab-qty', { type: 'number', step: 'any', min: 0, inputmode: 'decimal' }));
      const uBox = h('span');
      let sw = null;
      pick.input.addEventListener('change', () => { const it = Data.items.get(pick.value); sw = it ? unitSwitch(it, q, su(it).u) : null; uBox.replaceChildren(sw && sw.el ? sw.el : it ? h('small', su(it).u) : ''); });
      const known = h('div', field(t('item'), pick, { wide: true }));
      const fresh = h('div', { hidden: true }, field(t('add_new_desc'), desc, { wide: true }), field(t('unit'), unit), field(t('add_new_photos'), files), h('small.muted', t('add_new_help')));
      const modes = h('div.tabs', ['item', 'new'].map((k) => h('button', { type: 'button', class: k === mode ? 'on' : '', onclick: (e) => {
        mode = k; [...modes.children].forEach((b) => b.classList.toggle('on', b === e.currentTarget)); known.hidden = k !== 'item'; fresh.hidden = k !== 'new';
      } }, t(k === 'item' ? 'add_known' : 'add_new'))));
      const ok = async () => {
        if (!(Number(q.value) > 0)) return flash(q);
        if (mode === 'item') {
          if (!pick.value) return flash(pick.input);
          const it = Data.items.get(pick.value);
          return close({ item_id: pick.value, qty: r6(Number(q.value) * (sw ? sw.factor() : su(it).f)), unit: sw && sw.el ? sw.el.value : '', show: Number(q.value) + ' ' + (sw && sw.el ? sw.el.value : su(it).u) });
        }
        if (!desc.value.trim()) return flash(desc);
        if (files.files.length > 3) { flash(files); return toast(t('err.photo_invalid'), 'err'); }
        let photos = [];
        try { photos = await Promise.all([...files.files].slice(0, 3).map(shrink)); } catch { flash(files); return toast(t('err.photo_invalid'), 'err'); }
        close({ description: desc.value.trim(), qty: Number(q.value), unit: unit.value.trim().toUpperCase() || 'PC', photos,
          show: Number(q.value) + ' ' + (unit.value.trim().toUpperCase() || 'PC') + (photos.length ? ' · 📷 ' + photos.length : '') });
      };
      return [h('h3', t('add_before'), ' · ', o.order_no, ' · ', h('bdi', shopName(o.shop_party_id))), modes, known, fresh,
        h('div.field', h('label', { for: 'ab-qty' }, t('qty')), h('span.qty-unit', q, uBox)),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, '+ ' + t('add_before')))];
    });
    if (!res) return false;
    pendingAdd.set(o.order_id, (pendingAdd.get(o.order_id) || []).concat([res]));
    return true;
  }
  window.addEventListener('moro:outbox', onOutbox);

  /** The change of an approved order (distribution): each item line's quantity in its store unit, and items to add. */
  async function amend(o) {
    const rows = o.lines.filter((l) => l.item_id).map((l) => {
      const it = Data.items.get(l.item_id) || { name: l.item_id, unit: l.unit };
      const was = l.target_qty !== '' && l.target_qty !== undefined ? l.target_qty : l.approved_qty === '' ? l.qty : l.approved_qty;
      const lu = suL(l, Data.items.get(l.item_id));
      const inp = trackFilled(h('input.input.num.small', { type: 'number', step: 'any', min: 0, inputmode: 'decimal', value: r6(Number(was) / lu.f) }));
      // another unit of the item may be picked (the box converts); the unit picked is kept for the line
      const sw = unitSwitch(Data.items.get(l.item_id), inp, lu.u);
      return { l, it, was: Number(was), inp, sw, u: lu.u };
    });
    const added = [];
    const addList = h('div.amend-added');
    const drawAdded = () => addList.replaceChildren(...added.map((a, i) => h('div.amend-row', h('bdi', Data.nameOf(Data.items.get(a.item_id))),
      h('span.num', fmtNum(a.qty) + ' ' + su(a.item_id).u), h('button.link', { type: 'button', onclick: () => { added.splice(i, 1); drawAdded(); } }, t('delete')))));
    const pick = combo({ id: 'am-item', placeholder: t('lookup_hint'),
      options: () => Data.activeItems().map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: su(i).u })) });
    const aq = trackFilled(h('input.input.num#am-qty', { type: 'number', step: 'any', min: 0, inputmode: 'decimal', placeholder: t('qty') }));
    // the unit of an added item: its units once it is picked (its store unit first)
    const aUnit = h('span');
    let aSw = null;
    pick.input.addEventListener('change', () => { const it = Data.items.get(pick.value); aSw = it ? unitSwitch(it, aq, su(it).u) : null; aUnit.replaceChildren(aSw && aSw.el ? aSw.el : it ? h('small', su(it).u) : ''); });
    const addBtn = h('button.btn.secondary', { type: 'button', onclick: () => {
      if (!pick.value) return flash(pick.input);
      if (!(Number(aq.value) > 0)) return flash(aq);
      // kept in the store unit (as the list shows it)
      added.push({ item_id: pick.value, qty: r6(Number(aq.value) * (aSw ? aSw.factor() : su(pick.value).f) / su(pick.value).f), unit: aSw && aSw.el ? aSw.el.value : '' });
      pick.set(''); aq.value = ''; aUnit.replaceChildren(); aSw = null; drawAdded();
    } }, '+ ' + t('order_amend_add'));
    const ok = await dialog((close) => [h('h3', t('order_amend'), ' · ', o.order_no, ' · ', h('bdi', shopName(o.shop_party_id))),
      h('small.muted', t('order_amend_help')),
      h('div.table-wrap', h('table', h('tbody', rows.map((r) => h('tr', h('td.wrap', h('bdi', Data.nameOf(r.it)), r.l.issued_qty > 0 ? h('small.muted', ' · ' + t('issued') + ' ' + fmtNum(r6(r.l.issued_qty / suL(r.l, r.it).f)) + ' ' + suL(r.l, r.it).u) : ''),
        h('td.nowrap', r.inp, ' ', r.sw.el || h('small', r.u))))))),
      h('h4', t('order_amend_add')), h('div.amend-add', pick.el, aq, aUnit, addBtn), addList,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
        h('button.btn', { type: 'button', onclick: () => {
          // below what was handed: a store's extra goes back to the store; a department's product is just lowered
          const bad = rows.find((r) => r.inp.value === '' || Number(r.inp.value) < 0);
          if (bad) { flash(bad.inp); return; }
          close(true);
        } }, t('save')))]);
    if (!ok) return;
    const inBase = (r) => { const b = r6(Number(r.inp.value) * r.sw.factor()); return Math.abs(b - r.was) < 1e-3 ? r.was : b; };
    const unitOf = (r) => (r.sw.el ? r.sw.el.value : '');
    const lines = rows.map((r) => ({ line_no: r.l.line_no, qty: inBase(r), unit: unitOf(r) }))
      .filter((x, i) => x.qty !== rows[i].was || (x.unit && x.unit !== rows[i].u));
    const add = added.map((a) => ({ item_id: a.item_id, qty: toBase(a.item_id, a.qty), unit: a.unit }));
    if (!lines.length && !add.length) { toast(t('nothing_changed')); return; }
    try { await call('orders.amend', { order_id: o.order_id, lines, add }); toast(t('saved'), 'ok'); loadList(true); }
    catch (e) { toast(errText(e), 'err'); }
  }

  function card(o) {
    const going = sending(o.order_id);
    const approving = !going && approveMode && Data.can('orders.approve') && o.status === 'sent' && o.kind !== 'special';
    // the production manager: each described line of a special order goes to the department that makes it
    const routing = !going && approveMode && Data.can('orders.route') && o.status === 'sent' && o.kind === 'special';
    const routes = [];
    // the cashier receives a delivered order: what came, per line; less than handed needs a reason
    const receiving = !going && Data.can('orders.receive') && o.status === 'delivered' && (!approveMode ? o.shop_party_id === shop : standIn);
    const got = [];
    const inputs = [];
    // distribution: an order received short – where the missing quantity went, per line
    const reviewing = !going && approveMode && Data.can('orders.acceptDiff') && o.status === 'received' && o.diff_status === 'pending';
    const decide = [];
    const rows = o.lines.map((l) => {
      const it = l.item_id ? Data.items.get(l.item_id) || { name: l.item_id, unit: l.unit } : { name: l.description, unit: l.unit };
      if (routing && !l.item_id) {
        const sel = h('select.input.small', h('option', { value: '' }, '—'), Data.producingDepts().map((p) => h('option', { value: p.party_id }, p.name)),
          h('option', { value: PURCHASE }, t('route_purchase')));
        routes.push({ line_no: l.line_no, sel });
      }
      const inp = approving ? trackFilled(h('input.input.num.small', { type: 'number', step: 'any', min: 0, value: r6(l.qty / (l.item_id ? suL(l, it).f : 1)) })) : null;
      // distribution may approve in another unit of the item (BOX or PC): the box converts, the server keeps the base unit
      const sw = inp ? unitSwitch(l.item_id ? Data.items.get(l.item_id) : null, inp, l.item_id ? suL(l, it).u : '') : null;
      if (inp) inputs.push({ line_no: l.line_no, inp, line: l, sw });
      let recv = null;
      if (receiving && l.status !== 'removed' && l.handed_qty > 0) {
        const hq = r6(l.handed_qty / (l.item_id ? suL(l, it).f : 1));   // in the line's unit
        const q = trackFilled(h('input.input.num.small', { type: 'number', step: 'any', min: 0, max: hq, value: hq }));
        const why = h('select.input.small', h('option', { value: '' }, t('short_reason')), SHORT_REASONS.map((r) => h('option', { value: r }, t('short_' + r))));
        const note = trackFilled(h('input.input.small', { placeholder: t('note') }));
        const extra = h('span.recv-short', { hidden: true }, why, note);
        q.addEventListener('input', () => { extra.hidden = !(lineBase(l, q.value, l.handed_qty) < l.handed_qty); });
        got.push({ line: l, q, why, note });
        recv = h('span', q, extra);
      }
      let pick = null;
      if (reviewing && l.short_reason) {
        // empty until distribution chooses: nothing is assumed from the cashier's reason
        pick = h('select.input.small', h('option', { value: '' }, '—'), ['returned', 'lost'].map((d) => h('option', { value: d }, t('diff_' + d))));
        decide.push({ line_no: l.line_no, pick });
      }
      const sq = (q) => fmtNum(r6(Number(q) / (l.item_id ? suL(l, it).f : 1)));   // a base quantity in the line's unit
      const received = l.received_qty !== '' && l.received_qty !== undefined
        ? h('span', sq(l.received_qty), l.short_reason ? h('small.err-text', ' −' + sq(l.handed_qty - l.received_qty) + ' ' + t('short_' + l.short_reason) + (l.short_note ? ': ' + l.short_note : '')) : '',
          l.short_decision ? h('small.muted', ' · ' + t('diff_' + l.short_decision)) : '', pick ? h('div', pick) : '') : '';
      const state = o.status === 'approved' || o.status === 'ready'
        ? h('span', { class: 'pill ' + ({ handed: 'in', unavailable: 'low', removed: 'out' }[l.status] || 'soon') }, t('line_' + l.status))
        : approving ? (Data.qty(l.item_id) > 0 ? h('span.pill.in', t('ord_available')) : h('span.pill.low', t('ord_not_available'))) : '';
      const route = routes.find((x) => x.line_no === l.line_no);
      const atShop = l.item_id && it.dept ? (Data.parties.get(it.dept) || {}).at_shop : '';
      const label = l.item_id ? h('span', h('bdi', Data.nameOf(it)), l.added_by ? h('small.pill.soon', ' ' + t('added_by_dist')) : '', atShop ? h('small.pickup', ' · 📍 ' + t('pickup_at', { p: (Data.parties.get(atShop) || {}).name || atShop })) : '') : h('span', h('span.pill.soon', t('special')), ' ', h('bdi', l.description), ' ',
        h('small.muted', money(l.price) + ' QR' + (l.purchase === 'buy' ? ' (' + t('price_final') + ')' : l.dept === PURCHASE && !l.purchase ? ' (' + t('price_estimate') + ')' : '')), l.dept ? h('small.muted', ' · ' + (l.dept === PURCHASE ? t('route_purchase') : (Data.parties.get(l.dept) || {}).name || l.dept)) : '',
        ' ', photoButton(l.photos) || '', l.direct ? h('small.muted', ' · ' + t('direct_to_shop')) : '');
      return h('tr', h('td.wrap', label), h('td.num', sq(l.qty) + ' ' + (l.item_id ? suL(l, it).u : it.unit || '')),
        // approved, issued (handed by the departments) and loaded (after distribution's change): against what was ordered,
        // less in red ▼, more in blue ▲
        mk(l, l.approved_qty, sq), mk(l, l.issued_qty || l.handed_qty ? (l.issued_qty || l.handed_qty) : '', sq),
        mk(l, (l.issued_qty || 0) !== (l.handed_qty || 0) ? l.handed_qty : '', sq),
        h('td', state, l.reason ? h('small.muted', ' ' + l.reason) : ''), h('td', inp ? h('span.qty-unit', inp, sw && sw.el ? sw.el : '') : recv || (route && route.sel) || received));
    });
    if (approving) (pendingAdd.get(o.order_id) || []).forEach((a, i) => rows.push(h('tr.added-before',
      h('td.wrap', a.item_id ? h('bdi', Data.nameOf(Data.items.get(a.item_id) || { name: a.item_id })) : h('span', h('span.pill.soon', t('route_purchase')), ' ', h('bdi', a.description)),
        h('small.pill.soon', ' ' + t('added_by_dist'))),
      h('td.num', a.show), h('td'), h('td'), h('td'), h('td'),
      h('td', h('button.link', { type: 'button', onclick: (e) => { const card0 = e.currentTarget.closest('.req-card'); const list = pendingAdd.get(o.order_id) || []; list.splice(i, 1); card0.replaceWith(card(o)); } }, t('delete'))))));
    const actions = h('div.form-actions');
    // distribution changes an approved order before its trip: quantities, and items added
    if (!going && approveMode && Data.can('orders.amend') && ['approved', 'ready'].includes(o.status) && o.kind !== 'special' && !o.made_at) {
      actions.append(h('button.btn.secondary', { type: 'button', onclick: () => amend(o) }, '✏️ ' + t('order_amend')));
    }
    if (reviewing) {
      actions.append(h('small.muted', t('diff_help')), h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        const empty = decide.filter((x) => !x.pick.value);
        if (empty.length) { empty.forEach((x) => flash(x.pick)); toast(t('err.decision_required'), 'err'); return; }
        btn.disabled = true;
        try { await act('orders.acceptDiff', { order_id: o.order_id, lines: decide.map((x) => ({ line_no: x.line_no, decision: x.pick.value })) }); toast(t('diff_accepted'), 'ok'); }
        catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
      } }, t('diff_accept')));
    }
    if (receiving && got.length) {
      // the temperature of the products on arrival (the driver wrote it when leaving)
      const temp = trackFilled(h('input.input.num.arrival-temp', { type: 'number', step: '0.1', inputmode: 'decimal' }));
      actions.append(h('label.arrival', t('arrival_temp'), ' ', temp), h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        if (temp.value === '' || !isFinite(Number(temp.value))) { flash(temp); toast(t('err.temp_invalid'), 'err'); return; }
        for (const x of got) {
          const v = x.q.value === '' ? -1 : lineBase(x.line, x.q.value, x.line.handed_qty);
          if (x.q.value === '' || v < 0 || v > x.line.handed_qty) return flash(x.q);
          if (v < x.line.handed_qty && !x.why.value) return flash(x.why);
        }
        btn.disabled = true;
        try {
          await act('orders.receive', { order_id: o.order_id, temp: Number(temp.value), lines: got.map((x) => ({ line_no: x.line.line_no, qty: lineBase(x.line, x.q.value, x.line.handed_qty), reason: x.why.value, note: x.note.value })) });
          toast(t('order_received'), 'ok'); loadList();
        } catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
      } }, t('order_receive')));
    }
    if (approving) {
      actions.append(
        h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
          const btn = e.currentTarget;
          const inBase = (x) => { const b = r6(Number(x.inp.value) * x.sw.factor()); return Math.abs(b - Number(x.line.qty)) < 1e-3 ? Number(x.line.qty) : b; };
          const ls = inputs.map((x) => ({ line_no: x.line_no, qty: (Number(x.inp.value) || 0) > 0 ? inBase(x) : 0, unit: x.sw && x.sw.el ? x.sw.el.value : '' }));
          if (!ls.some((x) => x.qty > 0)) { inputs.forEach((x) => flash(x.inp)); return; }
          // another normal order of this shop for the same day waits too: merging is proposed first
          if (mergeable(o) && (sentGroups[groupKey(o)] || []).length > 1) {
            const n = sentGroups[groupKey(o)].length - 1;
            const choice = await dialog((close) => [h('h3', t('order_merge_offer_title')), h('p', t('order_merge_offer', { n, shop: shopName(o.shop_party_id) })),
              h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close('') }, t('cancel')),
                h('button.btn.secondary', { type: 'button', onclick: () => close('alone') }, t('order_approve_alone')),
                h('button.btn', { type: 'button', onclick: () => close('merge') }, '🔗 ' + t('order_merge')))]);
            if (!choice) return;
            if (choice === 'merge') { mergeInto(o); return; }
          }
          btn.disabled = true;
          const add = (pendingAdd.get(o.order_id) || []).map((a) => (a.item_id ? { item_id: a.item_id, qty: a.qty, unit: a.unit } : { description: a.description, qty: a.qty, unit: a.unit, photos: a.photos || [] }));
          try { await act('orders.approve', Object.assign({ order_id: o.order_id, lines: ls }, add.length ? { add } : {})); pendingAdd.delete(o.order_id); toast(t('order_approved'), 'ok'); }
          catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
        } }, t('order_approve')),
        h('button.btn.secondary', { type: 'button', onclick: async (e) => { const c0 = e.currentTarget.closest('.req-card'); if (await addBefore(o)) c0.replaceWith(card(o)); } }, '+ ' + t('add_before')),
        rejectBtn());
      // another normal order of this shop for the same day waits too: one order, one invoice
      if (mergeable(o) && (sentGroups[groupKey(o)] || []).length > 1) {
        actions.append(h('button.btn.secondary', { type: 'button', onclick: () => mergeInto(o) }, '🔗 ' + t('order_merge')));
      }
    }
    if (routing) {
      actions.append(h('small.muted', t('route_help')), h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        const empty = routes.filter((x) => !x.sel.value);
        if (empty.length) { empty.forEach((x) => flash(x.sel)); toast(t('err.dept_required'), 'err'); return; }
        btn.disabled = true;
        try { await act('orders.route', { order_id: o.order_id, lines: routes.map((x) => ({ line_no: x.line_no, dept: x.sel.value })) }); toast(t('order_routed'), 'ok'); }
        catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
      } }, t('order_route')), rejectBtn());
    }
    function rejectBtn() {
      return h('button.btn.danger', { type: 'button', onclick: async () => {
          const why = await dialog((close) => {
            const r = trackFilled(h('textarea.input#o-why', { rows: 3 }));
            return [h('h3', t('order_reject'), ' ', o.order_no), field(t('reason'), r),
              h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
                h('button.btn.danger', { type: 'button', onclick: () => (r.value.trim() ? close(r.value.trim()) : flash(r)) }, t('order_reject')))];
          });
          if (!why) return;
          try { await act('orders.reject', { order_id: o.order_id, reason: why }); toast(t('order_rejected'), 'ok'); }
          catch (ex) { toast(errText(ex), 'err'); }
        } }, t('order_reject'));
    }
    // being prepared: distribution may take what was handed and close the rest (the order goes on to the trips)
    if (!going && approveMode && Data.can('orders.closeShort') && o.status === 'approved') {
      const handed = o.lines.some((l) => l.handed_qty > 0);
      actions.append(h('small.muted', t('close_short_help')), h('button.btn.secondary', { type: 'button', onclick: async (e) => {
        const why = await dialog((close) => {
          const r = trackFilled(h('input.input#o-short', { value: t('close_short_default') }));
          return [h('h3', t(handed ? 'close_short' : 'close_none'), ' ', o.order_no), h('p', t(handed ? 'close_short_confirm' : 'close_none_confirm')), field(t('reason'), r),
            h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
              h('button.btn', { type: 'button', onclick: () => (r.value.trim() ? close(r.value.trim()) : flash(r)) }, t(handed ? 'close_short' : 'close_none')))];
        });
        if (!why) return;
        const btn = e.target; btn.disabled = true;
        try { await act('orders.closeShort', { order_id: o.order_id, reason: why }); toast(t(handed ? 'close_short_done' : 'close_none_done'), 'ok'); }
        catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
      } }, t(handed ? 'close_short' : 'close_none')));
    }
    // a draft of the shop, whoever wrote it (an assistant's: the cashier or the manager reviews it, changes it and sends it)
    if (!going && !approveMode && o.status === 'draft' && o.shop_party_id === shop) {
      actions.append(
        h('button.btn', { type: 'button', onclick: async () => {
          await autoSave(false); wipClear();
          editing = o; noteText = o.note || '';
          lines = o.lines.map((l) => (l.item_id ? { item_id: l.item_id, qty: l.qty }
            : { description: l.description, qty: l.qty, unit: l.unit, price: l.price, photo_ids: l.photos, photos: [] }));
          kind = o.kind === 'special' ? 'special' : 'normal';
          sp = { customer_name: o.customer_name, customer_phone: o.customer_phone, delivery_date: o.delivery_date, delivery_time: o.delivery_time, place: o.place, address: o.address };
          tab = tabs[name] = 'new'; [...tabBar.children].forEach((b, i) => b.classList.toggle('on', keys[i] === 'new')); show(); window.scrollTo(0, 0);
        } }, t(Data.can('orders.send') ? 'draft_review_send' : 'draft_edit')),
        h('button.btn.secondary', { type: 'button', onclick: async () => {
          if (!(await confirm(t('order_cancel_confirm')))) return;
          try { await act('orders.cancel', Object.assign({ order_id: o.order_id }, shopArg)); toast(t('order_cancelled'), 'ok'); } catch (e) { toast(errText(e), 'err'); }
        } }, t('order_cancel')));
    }
    return h('div.req-card',
      h('div.card-head', h('b', o.order_no), h('span', h('bdi', shopName(o.shop_party_id))),
        o.created_by_name ? h('span.muted', '👤 ', h('bdi', o.created_by_name)) : null,
        h('span.muted', t('order_for'), ' ', h('span.num', fmtDate(o.delivery_date) + (o.delivery_time ? ' ' + o.delivery_time : ''))),
        o.kind === 'special' ? h('span.pill.soon', t('order_kind_special')) : null,
        o.made_at ? h('span.pill.st-final', '📍 ', t('made_at', { p: shopName(o.made_at) })) : null,
        h('span', { class: 'pill ' + (PILL[o.status] || '') }, t('order_st_' + o.status)),
        o.diff_status === 'pending' ? h('span.pill.low', t('diff_pending')) : null,
        going ? h('span.pill.soon', t('sending')) : null),
      o.kind === 'special' ? h('p.muted', '👤 ', h('bdi', o.customer_name), o.customer_phone ? ' · ' + o.customer_phone : '', ' · ',
        o.place === 'customer' ? h('span', t('place_customer'), ': ', linkify(o.address)) : t('place_shop')) : null,
      (o.merged_from || []).length ? h('p.merged-from', '🔗 ', t('order_merged_from'), ' ', ...o.merged_from.flatMap((m, i) => [i ? ' · ' : '',
        h('b', m.order_no), m.by ? h('span.muted', ' 👤 ', h('bdi', m.by)) : ''])) : null,
      o.note ? h('p.muted', o.note) : null,
      o.mgr_note ? h('p.mgr-note', '📝 ', t('mgr_note'), ': ', o.mgr_note) : null,
      o.status === 'rejected' && o.reason ? h('p.err-text', t('order_rejected_why', { why: o.reason })) : null,
      o.status === 'merged' && o.reason ? h('p.muted', t('order_merged_into', { no: o.reason })) : null,
      // only the columns that have something in this order (a phone has no room for empty ones)
      h('div.table-wrap', h('table.ord-lines' + (o.lines.some((l) => l.approved_qty !== '') ? '' : '.no-c3') + (o.lines.some((l) => l.issued_qty > 0 || l.handed_qty > 0) ? '' : '.no-c4')
        + (o.lines.some((l) => (l.issued_qty || 0) !== (l.handed_qty || 0)) ? '' : '.no-c5')
        + (approving || ['approved', 'ready'].includes(o.status) || o.lines.some((l) => l.reason) ? '' : '.no-c6')
        + (approving || receiving || routing || reviewing || o.lines.some((l) => l.received_qty !== '' && l.received_qty !== undefined) ? '' : '.no-c7'),
        h('thead', h('tr', h('th', t('item')), h('th', t('requested')), h('th', t('approved_qty')), h('th', t('issued')), h('th', t('loaded_qty')),
        h('th', ''), h('th', approving ? t('approved_qty') : receiving || o.status === 'received' || o.status === 'invoiced' ? t('received') : ''))), h('tbody', rows))),
      actions);
  }

  // an address with a map link: the link opens the map
  function linkify(text) {
    const m = String(text || '').match(/https?:\/\/\S+/);
    if (!m) return h('bdi', text || '');
    return h('span', h('bdi', text.replace(m[0], '').trim()), ' ', h('a', { href: m[0], target: '_blank', rel: 'noopener' }, t('map_open')));
  }

  function confirm(text) {
    return dialog((close) => [h('p', text), h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
      h('button.btn', { type: 'button', onclick: () => close(true) }, t('ok')))]);
  }

  root.replaceChildren(...parts);
  show();
  const onData = () => {
    if (busy) return;
    if (listBox.hidden) { refreshCounts(); return; }
    if (!(document.activeElement && document.activeElement.tagName === 'INPUT' && listBox.contains(document.activeElement))) loadList(true);
  };
  const timer = setInterval(() => { if (awake()) onData(); }, 20000);
  window.addEventListener('moro:data', onData);
  // leaving the screen (cleanup, when another screen opens) or the app: the order being written becomes a draft on the server
  const onHide = () => { if (document.visibilityState === 'hidden') autoSave(false); };
  document.addEventListener('visibilitychange', onHide);
  cleanup = () => { autoSave(false); clearInterval(timer); window.removeEventListener('moro:data', onData); window.removeEventListener('moro:outbox', onOutbox);
    document.removeEventListener('visibilitychange', onHide); openOrderSave = null; cleanup = null; };
}

export function dispose() { if (cleanup) cleanup(); }

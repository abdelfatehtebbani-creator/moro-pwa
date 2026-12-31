// The LPOs awaiting approval as ONE summary (server/LpoReview.gs): how much in all, then what is worth a stop, each item ONCE
// with everything noticed about it (two remarks on one item must not read as two orders); the items and the suppliers of all
// the orders together; and a box that says what will become of each order when the decision is sent. An order's lines and the
// comments exchanged with purchasing show only when it is opened (the user wanted no summary per order).
// Any item is decided on its own («قرار»): another quantity, taken off its order, or a question; and a whole order is refused
// with a reason. Purchasing is told when the manager sends the decision, except of a question, which goes at once.
import { call } from '../api.js';
import { Data } from '../data.js';
import { t, errText, fmtDateTime } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, daysBetween, dialog, trackFilled } from '../ui.js';
import { field } from '../components.js';

const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qr = (n) => h('bdi.num', money(n) + ' QR');
const partyName = (id) => (Data.parties.get(id) || {}).name || id || '';
const userName = (id) => (Data.userNames || {})[id] || '';
/** «3 أيام», «45 يومًا» / «3 days». */
export const daysText = (n) => {
  if (!ar()) return n < 1 ? 'Under a day' : fmtNum(n) + (n === 1 ? ' day' : ' days');
  const m = n % 100;
  return n < 1 ? 'أقل من يوم' : n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : fmtNum(n) + (m >= 3 && m <= 10 ? ' أيام' : m >= 11 ? ' يومًا' : ' يوم');
};
const TOP = 5;       // rows of the items and the suppliers before «N others»
const STOPS = 12;    // items worth a stop shown before «N others»
const PLAIN = 6;     // orders approved as they are, before «N others»
// what is worth a stop, and the flags of server/LpoReview.gs it stands for
const KINDS = { urgent: ['urgent'], twice: ['twice'], price: ['price'], cheaper: ['cheaper'], stock: ['stock', 'idle'], newname: ['unlinked'], nocmp: ['first', 'unit'] };
const ar = () => document.documentElement.lang === 'ar';
const txt0 = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
const num0 = (n) => h('bdi.num', txt0(n));
const qr0 = (n) => h('bdi.num', txt0(n) + ' QR');
// written but not sent yet, kept while the screen is drawn again: {lpo_id: text}
const drafts = {};
let pressOutside = null;      // the page's one listener that folds what is open (below)

/** An item MORO does not have, as purchasing wrote it: the item box, then the description when it says something else. */
export function writtenName(x) {
  const a = String(x.item_text || '').trim(), b = String(x.description || '').trim();
  return a && a.toLowerCase() !== b.toLowerCase() ? [h('bdi', a), ' · ', h('bdi', b)] : [h('bdi', b)];
}

/** «أمر واحد», «أمران», «3 أوامر», «11 أمرًا» / «3 LPOs». */
export const ordersText = (n) => {
  if (!ar()) return fmtNum(n) + (n === 1 ? ' LPO' : ' LPOs');
  const m = n % 100;
  return n === 1 ? 'أمر واحد' : n === 2 ? 'أمران' : fmtNum(n) + (m >= 3 && m <= 10 ? ' أوامر' : m >= 11 ? ' أمرًا' : ' أمر');
};

/** A comment, or what was done to an order or an item of it: by the manager (refused, quantity changed) or by purchasing correcting it. */
export function noteWords(n) {
  if (n.kind === 'refuse' || n.kind === 'unrefuse') return h('div', h('b', t('rv_n_' + n.kind)), n.note ? [': ', h('bdi', n.note)] : null);
  if (!n.item) return n.kind ? h('div', h('b', t('rv_n_' + n.kind)), n.note ? [' ', h('bdi', 'LPO ' + n.note)] : null) : h('bdi', n.note);
  if (n.kind === 'moved') return h('div', h('b', t('rv_n_moved') + ' '), h('bdi', 'LPO ' + n.note), ': ', h('bdi.rv-nm', n.item));
  if (n.kind === 'edited' || n.kind === 'supplier') return h('div', h('b', t('rv_n_' + n.kind) + ' '), h('bdi.rv-nm', n.item), ' ', t('rv_n_was') + ' ', h('bdi', n.note));
  return h('div', n.kind ? h('b', t('rv_n_' + n.kind) + ' ') : null, h('bdi.rv-nm', n.item),
    n.kind === 'qty' || n.kind === 'price' ? ': ' + t('rv_n_fromto', { a: fmtNum(n.qty_was), b: fmtNum(n.qty_now) }) : n.kind === 'added' ? [': ', h('bdi', fmtNum(n.qty_now) + ' ' + n.unit)] : '', n.note ? [n.kind === 'qty' ? ' · ' : ': ', h('bdi', n.note)] : null);
}

/** The comments under an LPO, and a line to write one (while it waits for the decision). */
export function notesBox(l, notes, canWrite, onSent) {
  const list = h('div.rv-notes');
  const draw = (ns) => list.replaceChildren(...ns.map((n) => h('div', { class: 'rv-note' + (n.user_id === Data.user.user_id ? ' me' : '') },
    h('small', h('bdi', userName(n.user_id)), ' · ', h('bdi', fmtDateTime(new Date(n.created_at + '+03:00')))), noteWords(n))));
  draw(notes);
  if (!canWrite) return notes.length ? h('div', h('h4', t('rv_notes')), list) : null;
  const input = trackFilled(h('input.input', { maxlength: 500, placeholder: t('rv_note_ph'), 'aria-label': t('rv_note_ph'), value: drafts[l.lpo_id] || '' }));
  input.addEventListener('input', () => { drafts[l.lpo_id] = input.value; });
  const btn = h('button.btn.secondary', { type: 'button' }, t('rv_note_send'));
  let cid = '';
  const send = async () => {
    if (btn.disabled) return;
    const note = input.value.trim();
    if (!note) { flash(input); return; }
    btn.disabled = true;
    cid = cid || Date.now() + '-' + Math.random().toString(16).slice(2);       // the same one when a lost answer is sent again
    try {
      const r = await call('lpo.comment', { lpo_id: l.lpo_id, note, client_id: cid });
      cid = ''; input.value = ''; input.classList.remove('filled');
      delete drafts[l.lpo_id];
      draw(r.notes);
      toast(t('rv_note_sent'), 'ok');
      if (onSent) onSent(r.notes);
      Data.refresh().catch(() => { /* the badge follows at the next check */ });
    } catch (e) { toast(errText(e), 'err'); }
    btn.disabled = false;
  };
  btn.addEventListener('click', send);
  input.addEventListener('input', () => { cid = ''; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  return h('div.rv-notes', list, h('div.rv-write', input, btn));
}

/** preview(lpo, lines) shows an order as printed; openLog(lpo_id or '') opens «سجل الأوامر» (none for whoever has no access to it). */
export async function renderReview(root, { preview, openLog }) {
  if (!root.childNodes.length) root.replaceChildren(h('p.muted', '…'));
  let d;
  const open = new Set(), picked = new Set(), more = new Set(), held = new Set();
  let one = '';      // the supplier whose items are shown (one at a time)
  let sent = null;   // what became of the decision just sent, until the next one is taken

  async function load(first) {
    try { d = await call('lpo.review'); } catch (e) {
      toast(errText(e), 'err');
      if (!d) root.replaceChildren(h('p.empty', errText(e)));
      return;
    }
    const ids = new Set(d.orders.map((o) => o.lpo.lpo_id));
    [...picked].forEach((id) => { if (!ids.has(id)) picked.delete(id); });
    // all of them are ticked, until the manager unticks one; not an order back with purchasing (ticked again once it returns)
    d.orders.forEach((o) => {
      const id = o.lpo.lpo_id;
      if (isHeld(o)) { picked.delete(id); held.add(id); } else if (first || held.delete(id)) picked.add(id);
    });
    draw();
  }

  const lineName = (x) => { const it = Data.items.get(x.item_id); return h('span.rv-nm', h('bdi', it ? Data.nameOf(it) : writtenName(x))); };
  const plainName = (x) => { const it = Data.items.get(x.item_id); return it ? Data.nameOf(it) : x.item_text || x.description; };
  const lpoNo = (o) => h('bdi', 'LPO ' + o.lpo.lpo_no);
  const stockOf = (x) => fmtNum(Math.round(x.free * 100) / 100) + ' ' + (x.stock_unit || '');
  const kindsOf = (flags) => Object.keys(KINDS).filter((k) => KINDS[k].some((f) => flags.includes(f)));
  const link = (text, fn, attrs) => h('button.link', { type: 'button', ...attrs, onclick: fn }, text);
  const btn = (key, fn, attrs) => h('button.btn.small.secondary.rv-act', { type: 'button', ...attrs, onclick: fn }, t(key));
  const arrow = (on) => (on ? '▾ ' : ar() ? '◂ ' : '▸ ');
  /** A press that opens or folds a part of the page. */
  const folder = (key, text, attrs) => link(text, () => { more.has(key) ? more.delete(key) : more.add(key); draw(); }, { 'aria-expanded': String(more.has(key)), ...attrs });
  /** A folded part: its title, a few words on what is in it, and the body once opened. */
  const section = (key, title, hint, body) => h('div', { 'data-fold': 'sec-' + key }, h('h3.rv-sec', folder('sec-' + key, [arrow(more.has('sec-' + key)), t(title)], { class: 'rv-fold' }), ' ', h('small.muted', hint)), more.has('sec-' + key) ? body() : null);
  const bar = (v, max) => h('div.rv-meter', h('i', { style: 'width:' + Math.max(2, (v / (max || 1)) * 100).toFixed(1) + '%' }));

  // ---------- what the manager decided so far
  const itemKey = (x) => x.item_id || '=' + (x.item_text + '|' + x.description).trim().toLowerCase();
  const isAsked = (o, x) => o.questions.some((n) => n.item && n.line === x.line);
  const isHeld = (o) => o.questions.length > 0 && !o.refusal;
  const noneLeft = (o) => o.lines.every((x) => x.rejected);
  /** What sending the decision makes of an order: held (with purchasing), no (refused), ok. */
  const outcome = (o) => (isHeld(o) ? 'held' : o.refusal || noneLeft(o) ? 'no' : 'ok');
  const askedQty = (x) => x.asked_qty || x.qty;
  const askedTotal = (o) => o.lines.reduce((s, x) => s + (x.asked_qty ? x.asked_qty * x.price : x.total), 0);
  /** What would be paid for an order as decided now. */
  const payable = (o) => (o.refusal || noneLeft(o) ? 0 : Number(o.lpo.total || 0));
  const sum = (os) => os.reduce((s, o) => s + payable(o), 0);
  /** The reason given with what was decided on a line. */
  const whyOf = (o, x) => (x.rejected || x.asked_qty ? o.notes.filter((n) => n.line === x.line && n.kind === (x.rejected ? 'reject' : 'qty') && n.created_at >= o.lpo.submitted_at).map((n) => n.note).pop() || '' : '');
  /** What was already decided on a line, in a few words. */
  const marks = (o, x) => [
    o.refusal ? h('span.pill.low', t('rv_order_off', { n: 'LPO ' + o.lpo.lpo_no })) : x.rejected ? h('span.pill.low', t(noneLeft(o) ? 'rv_order_off' : 'rv_line_off', { n: 'LPO ' + o.lpo.lpo_no }))
      : x.asked_qty ? h('span.pill.soon', t('rv_changed', { a: fmtNum(x.asked_qty), b: fmtNum(x.qty) })) : null,
    isAsked(o, x) ? h('span.pill.soon', '💬 ' + t('rv_asked_pill')) : null].filter(Boolean);
  const gone = (o, x) => x.rejected || !!o.refusal;
  const act = (o, x) => (o.refusal ? null : btn('rv_act', () => decideItem(x)));

  /** The few words said about a line under a kind. */
  const wordsOf = (kind, o, x) => (kind === 'urgent' ? (x.free > 0 ? t('rv_w_stock', { d: daysText(x.cover) }) : t('rv_w_out')) : kind === 'twice' ? twiceWords(o, x)
    : kind === 'price' ? t('rv_w_price', { a: money(x.price), b: money(x.last.price), v: money(x.extra) + ' QR' })
    : kind === 'cheaper' ? t('rv_w_cheaper', { s: partyName(x.best.party_id), a: money(x.best.price), b: money(x.price) })
    : kind === 'stock' ? (x.flags.includes('idle') ? t('rv_w_idle', { d: d.use_days, v: stockOf(x) }) : t('rv_w_stock', { d: daysText(x.cover) }))
    : kind === 'newname' ? t('rv_new_help')
    : t('rv_w_' + KINDS.nocmp.find((f) => x.flags.includes(f))));
  function twiceWords(o, x) {
    const wait = [...new Set([String(o.lpo.lpo_no), ...(x.others || []).filter((y) => !y.approved).map((y) => y.lpo_no)])].sort((a, b) => a - b);
    const okd = [...new Set((x.others || []).filter((o) => o.approved).map((o) => o.lpo_no))];
    return [wait.length > 1 ? t('rv_w_twice', { n: 'LPO ' + wait.join(', ') }) : '', okd.length ? t('rv_w_twice_ok', { n: 'LPO ' + okd.join(', ') }) : ''].filter(Boolean).join(' · ');
  }

  // ---------- the items, each one once: its orders under its name, everything noticed beside it, its amount, the decision
  /** [{list: [{o, x}], kinds, total}], what is urgent first, then the dearest (as asked, so that nothing moves once decided on). */
  function groups() {
    const by = new Map();
    d.orders.forEach((o) => o.lines.forEach((x) => {
      const g = by.get(itemKey(x)) || { list: [], kinds: [], total: 0 };
      g.list.push({ o, x });
      g.total += askedQty(x) * x.price;
      by.set(itemKey(x), g);
    }));
    by.forEach((g) => { g.kinds = kindsOf(g.list.flatMap(({ x }) => x.flags)); });
    const hot = (g) => (g.kinds.includes('urgent') ? 0 : 1);
    return [...by.values()].sort((a, b) => hot(a) - hot(b) || b.total - a.total);
  }
  function itemRow(g) {
    const { list } = g, x0 = list[0].x, off = list.every(({ o, x }) => gone(o, x));
    // one remark of several orders is said once; when it differs, with the order it is about
    const words = (k) => {
      const by = new Map();
      list.filter(({ x }) => kindsOf(x.flags).includes(k)).forEach(({ o, x }) => { const w = wordsOf(k, o, x); if (w) by.set(w, (by.get(w) || []).concat(o.lpo.lpo_no)); });
      return [...by].map(([w, nos], i) => [i ? ' · ' : '', h('bdi', w), by.size > 1 ? [' (', h('bdi', 'LPO ' + [...new Set(nos)].join(', ')), ')'] : null]);
    };
    const why = [...new Set(list.map(({ o, x }) => (o.refusal ? o.refusal.note : whyOf(o, x))).filter(Boolean))];
    const back = list.filter(({ o, x }) => x.rejected && !o.refusal);
    const pay = list.reduce((s, { o, x }) => s + (gone(o, x) ? 0 : x.total), 0);
    return h('div', { class: 'rv-it' + (off ? ' rv-gone' : '') + (g.kinds.includes('newname') ? ' rv-new' : '') },
      h('div.rv-it-nm', lineName(x0), list.slice(0, 4).map(({ o, x }) => h('small.muted', lpoNo(o), ' · ', h('bdi.num', fmtNum(x.qty) + ' ' + x.unit + ' × ' + money(x.price)))), list.length > 4 ? h('small.muted', t('rv_and_more', { n: list.length - 4 })) : null),
      h('div.rv-it-why', g.kinds.map((k) => h('div', h('b', { class: 'rv-k-' + k }, t('rv_k_' + k) + ': '), words(k)))),
      h('div.rv-m', qr0(off ? g.total : pay)),
      h('div.rv-it-do', list.flatMap(({ o, x }) => marks(o, x)), why.map((w) => h('small.muted', '«', h('bdi', w), '»')),
        off ? (back.length === list.length ? btn('rv_undo', (e) => restore(back, e.target)) : null) : btn('rv_act', () => decideItem(x0))));
  }

  /** The orders purchasing corrected and sent back: what was asked, answered and changed. */
  function leads() {
    const list = d.orders.filter((o) => o.round.length && outcome(o) !== 'held');
    return list.length ? h('div.rv-back', h('b.rv-kind.ok', t('rv_k_back')), list.map((o) => h('div.rv-stop',
      h('div', h('b', lpoNo(o)), ' · ', h('bdi', partyName(o.lpo.party_id)), o.round.map((n) => h('div', { class: n.user_id === o.lpo.created_by ? '' : 'muted' }, noteWords(n)))),
      btn('rv_open_one', () => goTo(o))))) : null;
  }

  /** The first TOP rows, the rest summed in one line that opens them. */
  function top(key, rows, draw1, drawRest) {
    const all = more.has(key) || rows.length <= TOP + 1;
    const rest = all ? [] : rows.slice(TOP);
    return [...rows.slice(0, all ? undefined : TOP).map(draw1), rest.length ? drawRest(rest, () => { more.add(key); draw(); }) : null];
  }
  const total = (xs) => xs.reduce((s, x) => s + x.total, 0);

  function itemsTable() {
    if (!d.items.length) return h('p.muted', t('rv_all_refused'));
    const max = d.items[0].total;
    const days = (n) => (n === undefined ? '' : daysText(n));
    return h('table.rv-t', h('thead', h('tr', h('th', t('rv_item')), h('th', t('qty')), h('th', t('rv_amount')), h('th.rv-wide', ''), h('th', t('rv_now')), h('th', t('rv_after')))),
      h('tbody', top('items', d.items, (x) => h('tr', h('td', lineName(x)), h('td', x.qty === '' ? '' : h('bdi.num', fmtNum(x.qty) + ' ' + x.unit)), h('td.rv-m', num0(x.total)),
        h('td.rv-wide', bar(x.total, max)), h('td', { class: x.cover === undefined ? '' : x.cover > d.limits.cover ? 'warn' : x.cover < d.urgent_days ? 'bad' : '' }, days(x.cover)), h('td', days(x.after))),
      (rest, more1) => h('tr', h('td', { colspan: 2 }, link(t('rv_other_items', { n: rest.length }), more1)), h('td.rv-m', num0(total(rest))), h('td.rv-wide', bar(total(rest), max)), h('td', ''), h('td', '')))));
  }

  /** Shows the items asked from a supplier, folding the one shown before; the supplier pressed stays where it was. */
  function showSupplier(id, row) {
    const was = row.getBoundingClientRect().top;
    one = one === id ? '' : id;
    draw();
    const now = [...root.querySelectorAll('tr[data-sup]')].find((r) => r.dataset.sup === id);
    if (now) { window.scrollBy(0, now.getBoundingClientRect().top - was); now.querySelector('button').focus({ preventScroll: true }); }
  }
  /** The items asked from a supplier on the waiting orders, the dearest first: what was noticed about each, and its decision. */
  function supplierItems(id) {
    const list = d.orders.filter((o) => o.lpo.party_id === id).flatMap((o) => o.lines.map((x) => ({ o, x }))).sort((a, b) => b.x.total - a.x.total);
    return h('tr.rv-supitems', { 'data-sup': id }, h('td', { colspan: 4 }, list.map(({ o, x }) => h('div.rv-stop',
      h('div', { class: 'rv-said' + (gone(o, x) ? ' rv-off' : '') }, lineName(x),
        h('div.rv-det', h('span', t('rv_sup_line', { q: fmtNum(x.qty) + ' ' + x.unit, p: money(x.price), n: 'LPO ' + o.lpo.lpo_no })), ' ', marks(o, x),
          gone(o, x) ? null : kindsOf(x.flags).map((k) => h('div', { class: 'rv-hint' + (k === 'urgent' ? ' bad' : '') }, h('b', t('rv_k_' + k)), k === 'newname' ? null : [': ', h('bdi', wordsOf(k, o, x))])))),
      h('b', { class: 'rv-amt' + (gone(o, x) ? ' rv-off' : '') }, h('bdi.num', money(x.total))), act(o, x)))));
  }

  function suppliersTable() {
    const by = {};
    d.orders.forEach((o) => { by[o.lpo.party_id] = (by[o.lpo.party_id] || 0) + payable(o); });
    const rows = Object.keys(by).map((id) => ({ id, total: by[id], owed: (d.suppliers[id] || {}).owed || 0 })).sort((a, b) => b.total - a.total);
    return h('table.rv-t', h('thead', h('tr', h('th', t('supplier')), h('th', t('rv_these')), h('th.rv-wide', ''), h('th', t('rv_owed_now')))),
      h('tbody', top('suppliers', rows, (x) => [h('tr', { class: 'rv-sup' + (one === x.id ? ' rv-on' : ''), 'data-sup': x.id, onclick: (e) => showSupplier(x.id, e.currentTarget) },
        h('td', h('button.link.rv-fold', { type: 'button', 'aria-expanded': String(one === x.id) }, arrow(one === x.id), h('bdi', partyName(x.id)))), h('td.rv-m', num0(x.total)), h('td.rv-wide', bar(x.total, rows[0].total)), h('td', num0(x.owed))),
      one === x.id ? supplierItems(x.id) : null],
        (rest, more1) => h('tr', h('td', link(t('rv_other_sup', { n: rest.length }), more1)), h('td.rv-m', num0(total(rest))), h('td.rv-wide', bar(total(rest), rows[0].total)), h('td', num0(rest.reduce((s, x) => s + x.owed, 0)))))));
  }

  /** A line of an opened order, compared. */
  function lineRow(o, x) {
    const has = (k) => x.flags.includes(k);
    const cell = (label, ...kids) => h('td', { 'data-l': label }, kids);
    const none = ['unlinked', 'first', 'unit', 'noprice'].find(has);
    const days = (n) => (n === undefined ? h('span.muted', t('rv_no_use')) : daysText(n));
    return h('tr', { class: gone(o, x) ? 'rv-off' : '' },
      h('td.rv-name', lineName(x), ' ', marks(o, x), has('twice') && !gone(o, x) ? h('small.warn', twiceWords(o, x)) : null, h('div', act(o, x))),
      cell(t('qty'), h('bdi.num', fmtNum(x.qty) + ' ' + x.unit)),
      cell(t('rv_price'), h('bdi.num', money(x.price))),
      cell(t('rv_last'), x.last ? [h('bdi', { class: 'num' + (has('price') ? ' bad' : '') }, money(x.last.price)), ' ', h('small', h('bdi', partyName(x.last.party_id)), ' · ', h('bdi', fmtDate(x.last.date))),
        Math.abs(x.extra) >= 0.01 ? h('small', { class: has('price') ? 'bad' : '' }, t(x.extra > 0 ? 'rv_extra' : 'rv_less', { v: money(Math.abs(x.extra)) + ' QR' })) : null] : h('span.muted', none ? t('rv_w_' + none) : '')),
      cell(t('rv_best'), !x.item_id ? '' : x.best ? [h('bdi', { class: 'num' + (has('cheaper') ? ' warn' : '') }, money(x.best.price)), h('small', h('bdi', partyName(x.best.party_id)), ' · ', h('bdi', fmtDate(x.best.date)))] : h('span.muted', t('rv_no_best'))),
      cell(t('rv_cover'), !x.item_id ? '' : [h('span', { class: has('urgent') ? 'bad' : has('stock') ? 'warn' : '' }, days(x.cover)), h('small', h('bdi.num', stockOf(x)))]),
      cell(t('rv_after'), !x.item_id ? '' : days(x.after)));
  }

  // ---------- the box: what will become of each order, and the sending
  /** Opens an order in the box, and shows it. */
  function goTo(o) {
    open.add(o.lpo.lpo_id); draw();
    const el = root.querySelector('[data-lpo="' + o.lpo.lpo_id + '"]');
    if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  /** Can the items asked about go back alone, and the others be approved? */
  const canPass = (o) => o.questions.every((n) => n.item) && o.lines.some((x) => !x.rejected && !isAsked(o, x));
  const heldButtons = (o) => [
    canPass(o) ? btn('rv_pass', (e) => run(e.target, 'lpo.pass', { lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at }, (r) => t('rv_passed', { n: 'LPO ' + r.lpo_no })), { title: t('rv_pass_help') }) : null,
    btn('rv_withdraw', (e) => run(e.target, 'lpo.comment', { lpo_id: o.lpo.lpo_id, withdraw: true, client_id: newId() }, () => t('rv_withdrawn')), { title: t('rv_withdraw_help') })];
  const newId = () => Date.now() + '-' + Math.random().toString(16).slice(2);
  const stampOf = (o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at, updated_at: o.lpo.updated_at });
  async function run(b, action, p, words) {
    b.disabled = true;
    try { toast(words(await call(action, p)), 'ok'); } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { b.disabled = false; return; }
    }
    after();
  }
  /** Items taken off their orders are back on them. */
  const restore = (list, b) => run(b, 'lpo.amend', { client_id: newId(), changes: list.map(({ o, x }) => ({ ...stampOf(o), line: x.line, rejected: false })) }, () => t('rv_undone'));
  const undoOrder = (o, b) => (o.refusal ? run(b, 'lpo.refuse', { ...stampOf(o), undo: true }, () => t('rv_undone')) : restore(o.lines.filter((x) => x.rejected).map((x) => ({ o, x })), b));

  /** Marks a whole order to be refused; the reason is needed. */
  async function refuseOrder(o) {
    const done = await dialog((close) => {
      const why = trackFilled(h('textarea.input#lpo-why', { rows: 3, maxlength: 500 }));
      const go = h('button.btn.danger', { type: 'button', onclick: async () => {
        if (!why.value.trim()) { flash(why); return; }
        go.disabled = true;
        try { await call('lpo.refuse', { ...stampOf(o), note: why.value.trim() }); close(true); toast(t('rv_saved'), 'ok'); } catch (e) {
          toast(errText(e), 'err'); go.disabled = false;
          if (e.code === 'lpo_changed' || e.code === 'lpo_not_submitted') close(true);
        }
      } }, t('rv_refuse_all'));
      return [h('h3', t('rv_refuse_all') + ': ', lpoNo(o)), h('p', h('bdi', partyName(o.lpo.party_id)), ' · ', qr(askedTotal(o))), field(t('lpo_reject_why'), why), h('p.muted', t('rv_not_told')),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')), go)];
    });
    if (done) after();
  }

  /** What becomes of an order when the decision is sent, in words. */
  function becomes(o) {
    const id = o.lpo.lpo_id, what = outcome(o);
    if (what === 'held') return [h('b.warn', t('rv_talk_asked')), o.questions.map((n) => h('small', noteWords(n))), h('div.rv-acts', heldButtons(o))];
    if (!picked.has(id)) return h('span.muted', t('rv_stays'));
    if (what === 'no') return [h('b.bad', t('rv_will_no')), h('small.muted', o.refusal ? ['«', h('bdi', o.refusal.note), '»'] : t(o.lines.length > 1 ? 'rv_none_left' : 'rv_only_off'))];
    const off = o.lines.filter((x) => x.rejected), changed = o.lines.filter((x) => !x.rejected && x.asked_qty);
    const names = (xs) => [xs.slice(0, 3).map((x, i) => [i ? '، ' : '', h('bdi', plainName(x))]), xs.length > 3 ? ' ' + t('rv_and_more', { n: xs.length - 3 }) : null];
    return [h('b.okk', t('rv_will_ok')), off.length || changed.length ? null : ' ' + t('rv_as_is'),
      off.length ? h('small', t('rv_without') + ' ', names(off)) : null, changed.length ? h('small', t('rv_new_qty') + ' ', names(changed)) : null];
  }

  function order(o) {
    const l = o.lpo, id = l.lpo_id, isOpen = open.has(id), what = outcome(o), was = askedTotal(o), now = payable(o);
    return h('div', { class: 'rv-o' + (isOpen ? ' open' : ''), 'data-lpo': id },
      h('div.rv-o-row',
        h('div.rv-o-nm', h('input', { type: 'checkbox', checked: picked.has(id), disabled: what === 'held', title: t(what === 'held' ? 'rv_talk_asked' : 'rv_tick_help'), 'aria-label': 'LPO ' + l.lpo_no,
          onchange: (e) => { e.target.checked ? picked.add(id) : picked.delete(id); draw(); } }),
        h('div', link([arrow(isOpen), h('b', lpoNo(o))], () => { isOpen ? open.delete(id) : open.add(id); draw(); }, { 'aria-expanded': String(isOpen), class: 'rv-fold', title: t('rv_open_one') }), h('small.muted', h('bdi', partyName(l.party_id))))),
        h('div.rv-o-to', becomes(o)),
        h('div.rv-m', qr0(now), Math.abs(was - now) >= 0.5 ? h('small.muted', t('rv_was', { v: txt0(was) })) : null),
        h('div.rv-o-do', what === 'no' ? link(t('rv_undo'), (e) => undoOrder(o, e.target)) : link(t('rv_refuse_all'), () => refuseOrder(o), { class: 'rv-no-all' }))),
      isOpen ? h('div.rv-o-in', details(o)) : null);
  }

  function details(o) {
    const l = o.lpo, s = d.suppliers[l.party_id] || {};
    return [
      h('p.muted', t('lpo_written_by') + ' ', h('bdi', userName(l.created_by)), ' · ', h('bdi', fmtDateTime(new Date(l.submitted_at + '+03:00'))), l.note ? [' · ' + t('note') + ': ', h('bdi', l.note)] : null),
      h('div.rv-lines', h('table', h('thead', h('tr', ['rv_item', 'qty', 'rv_price', 'rv_last', 'rv_best', 'rv_cover', 'rv_after'].map((k) => h('th', t(k))))), h('tbody', o.lines.map((x) => lineRow(o, x))))),
      h('div.rv-supfacts',
        h('span', t('rv_owed') + ': ', h('b', qr(s.owed)), d.accounts_start ? h('small', ' (' + t('rv_owed_since', { d: fmtDate(d.accounts_start) }) + ')') : null),
        h('span', t('rv_month') + ': ', h('b', qr(s.month))), h('span', t('rv_open') + ': ', h('b.num', String(s.open || 0)))),
      notesBox(l, o.notes, true, () => { sent = null; load(); }), isHeld(o) ? h('p.muted', t('rv_held_note')) : null,
      h('div.rv-acts', h('button.btn.secondary', { type: 'button', onclick: () => preview(l, o.lines) }, t('lpo_preview')),
        openLog ? h('button.btn.secondary', { type: 'button', onclick: () => openLog(l.lpo_id) }, t('lh_of_order')) : null)];
  }

  /** «يُعتمد 3 أوامر بمبلغ … ويُرفض أمر واحد». */
  const summary = (ok, no) => [ok.length ? [t('rv_sum_ok', { n: ordersText(ok.length) }) + ' ', h('b', qr(sum(ok)))] : null, ok.length && no.length ? ' ' + t('rv_and') : null, no.length ? t('rv_sum_no', { n: ordersText(no.length) }) : null, '.'];

  function box() {
    const plain = d.orders.filter((o) => outcome(o) === 'ok' && !o.lines.some((x) => x.rejected || x.asked_qty) && !open.has(o.lpo.lpo_id) && picked.has(o.lpo.lpo_id));
    const hide = more.has('plain') || plain.length <= PLAIN + 1 ? [] : plain.slice(PLAIN);
    const sel = d.orders.filter((o) => picked.has(o.lpo.lpo_id) && !isHeld(o)), ok = sel.filter((o) => outcome(o) === 'ok'), no = sel.filter((o) => outcome(o) === 'no');
    // Head Office signs for some: here they only agree
    const hoSign = !!(Data.user && Data.user.ho_sign);
    const go = (key, sign, cls) => h('button', { type: 'button', class: 'btn' + cls, disabled: !sel.length, onclick: (e) => send(ok, no, sign, e.target) }, t(key));
    return h('div.rv-box',
      h('div.rv-box-hd', h('b', t('rv_box')), h('span.pill.soon', t('rv_not_sent'))),
      d.orders.filter((o) => !hide.includes(o)).map(order),
      hide.length ? h('div.rv-o', link(t('rv_plain_more', { n: ordersText(hide.length), v: txt0(sum(hide)) + ' QR' }), () => { more.add('plain'); draw(); })) : null,
      h('div.rv-foot', h('span', sel.length ? [t('rv_on_send') + ' ', summary(ok, no)] : t('rv_pick'), h('small.muted', t('rv_not_told')), hoSign && ok.length ? h('small.muted', t('ho_sign_hint')) : null),
        !ok.length && no.length ? go('rv_send_no', false, ' danger') : [hoSign ? null : go('rv_sign_send', true, ''), go('rv_ok_send', false, hoSign ? '' : ' secondary')]));
  }

  function sentBox() {
    if (!sent) return null;
    const list = (ns) => h('bdi', 'LPO ' + ns.join(', '));
    return h('div.rv-box.ok', h('div.rv-box-hd', h('b', '✓ ' + t('rv_sent')), h('small.muted', h('bdi', fmtDateTime(sent.at)))),
      h('div.rv-foot', h('div',
        sent.done.length ? h('div', t('rv_did_ok', { n: ordersText(sent.done.length) }) + ' ', list(sent.done), ' · ', h('b', qr(sent.total))) : null,
        sent.refused.length ? h('div', t('rv_did_no', { n: ordersText(sent.refused.length) }) + ' ', list(sent.refused)) : null,
        sent.asked.length ? h('div.warn', t('rv_many_asked', { n: 'LPO ' + sent.asked.join(', ') })) : null,
        sent.skipped.length ? h('div.bad', t('rv_many_skipped', { n: 'LPO ' + sent.skipped.join(', ') })) : null),
      openLog ? h('button.btn.secondary', { type: 'button', onclick: () => openLog('') }, t('lh_show')) : null));
  }

  function draw() {
    if (!d.orders.length) { root.replaceChildren(h('div.card.rv', sentBox(), h('p.empty', t('rv_none')))); return; }
    const was = d.orders.reduce((s, o) => s + askedTotal(o), 0), pay = sum(d.orders), then = d.month + pay;
    const pct = d.last_month > 0 ? Math.round((then / d.last_month - 1) * 100) : null;
    const oldest = Math.max(...d.orders.map((o) => daysBetween(String(o.lpo.submitted_at).slice(0, 10), Data.todayIso())));
    const all = groups(), stops = all.filter((g) => g.kinds.length), rest = all.filter((g) => !g.kinds.length), shown = more.has('stops') || stops.length <= STOPS + 1 ? stops : stops.slice(0, STOPS);
    root.replaceChildren(h('div.card.rv', sentBox(),
      h('div.rv-top', h('div.rv-big', qr0(was)), h('p',
        t('rv_head', { n: d.orders.length, s: new Set(d.orders.map((o) => o.lpo.party_id)).size }), oldest > 0 ? ' ' + t('rv_oldest', { d: daysText(oldest) }) : '', h('br'),
        Math.abs(was - pay) >= 0.5 ? [h('b.warn', t('rv_left_pay', { v: txt0(pay) + ' QR' })), h('br')] : null,
        pay ? h('span.muted', t('rv_month_then', { v: txt0(then) + ' QR' }), pct === null ? '.' : t(pct > 0 ? 'rv_month_up' : pct < 0 ? 'rv_month_down' : 'rv_month_same', { p: Math.abs(pct), v: txt0(d.last_month) })) : null)),
      leads(),
      stops.length ? [h('h3', t('rv_stops')), h('p.muted.rv-silent', t('rv_silent')), h('div', shown.map(itemRow)),
        shown.length < stops.length ? link(t('rv_more_items', { n: stops.length - shown.length }), () => { more.add('stops'); draw(); }) : null] : null,
      rest.length ? section('rest', stops.length ? 'rv_rest' : 'rv_all_normal', t('rv_n_lines', { n: rest.length }) + ' · ' + t('rv_rest_help'), () => h('div', rest.map(itemRow))) : null,
      pay ? section('items', 'rv_what', t('rv_n_items', { n: d.items.length }), itemsTable) : null,
      pay ? section('suppliers', 'rv_whom', t('rv_n_sup', { n: new Set(d.orders.map((o) => o.lpo.party_id)).size }), suppliersTable) : null,
      box(),
      h('details.rv-how', h('summary', t('rv_how')), h('p.muted', t('rv_help', { u: d.use_days, p: d.limits.price, d: d.limits.days, c: d.limits.cover }),
        d.accounts_start ? ' ' + t('rv_help_owed', { d: fmtDate(d.accounts_start) }) : ''))));
  }

  // after a decision: the list again, and the counts in the menu
  const after = async (keep) => { if (keep !== true) sent = null; await load(); Data.refresh().catch(() => { /* the badge follows at the next check */ }); };

  /**
   * One item, on every waiting order that has it: another quantity, off the order, or a question to purchasing. Nothing chosen =
   * agreed; a second press on what is chosen clears it. A reason that ends with a question mark is not lost as a mere reason
   * (nobody would answer it): the manager is asked whether to wait for an answer.
   */
  async function decideItem(it) {
    const key = itemKey(it), rows = d.orders.filter((o) => !o.refusal).flatMap((o) => o.lines.filter((x) => itemKey(x) === key).map((x) => rowOf(o, x)));
    let refuse = null, all1 = null, cid = null;      // refuse(order) leaves the dialog for the refusal of a whole order
    const save = h('button.btn', { type: 'button' }, t('save'));

    function rowOf(o, x) {
      const asked = askedQty(x), first = x.rejected ? 'off' : x.asked_qty ? 'qty' : '', why0 = whyOf(o, x), rest = o.lines.some((y) => !y.rejected && y.line !== x.line);
      const r = { o, x, asked, first, pick: first, sure: false };
      r.qty = trackFilled(h('input.input.num', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: x.asked_qty && !x.rejected ? x.qty : '', placeholder: fmtNum(asked), 'aria-label': t('rv_c_qty') }));
      r.why = trackFilled(h('input.input', { maxlength: 500, placeholder: t('rv_why_ph'), 'aria-label': t('rv_why_ph') }));
      // about a cheaper supplier the question is ready, and may be changed (plain text, no direction marks)
      const ready = x.flags.includes('cheaper') && !o.notes.some((n) => n.item && !n.kind && n.line === x.line) ? t('rv_ask_cheaper', { s: partyName(x.best.party_id) }).replace(/[\u2066-\u2069]/g, '') : '';
      r.ask = trackFilled(h('input.input', { maxlength: 500, value: ready, placeholder: t('rv_ask_ph'), 'aria-label': t('rv_ask_ph') }));
      const way = (v, on) => h('label', h('input', { type: 'radio', name: 'way-' + o.lpo.lpo_id + '-' + x.line, value: v, checked: on }), h('span', h('b', t('rv_way_' + v)), ' ', h('small.muted', t('rv_way_' + v + '_help'))));
      const ways = h('div.rv-ways', rest ? [way('hold', true), way('pass', false)] : h('small.muted', t('rv_way_only')));
      r.pass = () => { const c = ways.querySelector('input:checked'); return !!c && c.value === 'pass'; };
      const total = h('b'), cards = {}, more1 = h('div.rv-c-in'), best = x.flags.includes('cheaper') ? h('div.rv-best') : null;
      const wait = h('div.rv-qbox', { hidden: true }, h('b', t('rv_wait_answer')), h('div.rv-acts',
        h('button.btn.small', { type: 'button', onclick: () => { r.ask.value = r.why.value; r.why.value = ''; choose('ask'); } }, t('rv_wait_yes')),
        h('button.btn.small.secondary', { type: 'button', onclick: () => { r.sure = true; wait.hidden = true; } }, t('rv_wait_no'))));
      /** Is the reason a question that was not settled yet? Shows the choice. */
      r.unsure = () => {
        const on = (r.pick === 'off' || r.pick === 'qty') && !r.sure && /[?؟]\s*$/.test(r.why.value);
        wait.hidden = !on;
        return on;
      };
      r.why.addEventListener('input', () => { r.sure = false; wait.hidden = true; });
      r.why.addEventListener('change', () => r.unsure());
      const now = () => (r.pick === 'qty' && Number(r.qty.value) > 0 ? Number(r.qty.value) : asked);
      const show = () => {
        Object.keys(cards).forEach((k) => { cards[k].classList.toggle('on', r.pick === k); cards[k].setAttribute('aria-pressed', String(r.pick === k)); });
        total.replaceChildren(r.pick === 'off' ? t('rv_line_off', { n: 'LPO ' + o.lpo.lpo_no }) : qr(now() * x.price));
        total.className = r.pick === 'off' ? 'bad' : '';
        if (best) best.replaceChildren(h('b.warn', t('rv_k_cheaper') + ': '), h('b', h('bdi', partyName(x.best.party_id))), ' ', t('rv_best_at', { a: money(x.best.price), b: money(x.price) }),
          h('div.muted', t('rv_best_date', { d: fmtDate(x.best.date) }), (x.price - x.best.price) * now() > 0 ? ' · ' + t('rv_best_save', { v: money((x.price - x.best.price) * now()) + ' QR' }) : ''));
        save.textContent = t(rows && rows.length && rows.every((y) => !y.pick || y.pick === 'ask') && rows.some((y) => y.pick === 'ask') ? 'rv_send_question' : 'save');
      };
      const choose = (k) => {
        r.pick = r.pick === k ? '' : k;
        const kept = r.pick && r.pick === first && why0 ? h('small.muted', '«', h('bdi', why0), '»') : null;
        more1.replaceChildren(...[r.pick === 'qty' ? h('div.rv-item-qty', h('label', t('rv_c_qty'), r.qty), h('bdi', x.unit)) : null,
          r.pick === 'ask' ? r.ask : r.pick === 'qty' || (r.pick === 'off' && first !== 'off') ? r.why : null, kept, r.pick === 'ask' ? ways : wait].filter(Boolean));
        wait.hidden = true;
        show();
        const box1 = r.pick === 'qty' ? r.qty : r.pick === 'ask' ? r.ask : null;
        if (box1 && r.el && r.el.isConnected) box1.focus();
      };
      r.qty.addEventListener('input', show);
      ['qty', 'off', 'ask'].forEach((k) => { cards[k] = h('button.rv-c', { type: 'button', onclick: () => choose(k) }, h('b', t('rv_c_' + k)), h('small', t(k === 'off' && !rest ? 'rv_c_off_all' : 'rv_c_' + k + '_help'))); });
      r.el = h('div.rv-item',
        h('div', h('b', lpoNo(o)), ' · ', h('bdi', partyName(o.lpo.party_id)), isAsked(o, x) ? [' ', h('span.pill.soon', '💬 ' + t('rv_asked_pill'))] : null),
        h('div.rv-item-qty', h('bdi.num', fmtNum(asked) + ' ' + x.unit + ' × ' + money(x.price)), total), best,
        h('div.rv-cs', cards.qty, cards.off, cards.ask), more1,
        h('div.rv-item-all', h('small.muted', t('rv_all_of', { n: o.lines.length, v: txt0(askedTotal(o)) + ' QR' })), link(t('rv_refuse_all'), () => refuse(o), { class: 'rv-no-all' })));
      r.pick = ''; r.start = () => (first ? choose(first) : show());
      return r;
    }
    rows.forEach((r) => r.start());

    /** What a row asks the server for; null: nothing, false: something is missing (shown). */
    function changeOf(r) {
      const { x, o } = r, c = { ...stampOf(o), line: x.line }, n = Object.keys(c).length;
      const bare = () => { if (x.rejected) c.rejected = false; if (x.qty !== r.asked) c.qty = r.asked; };       // as purchasing sent it
      if (r.pick === '') bare();
      else if (r.pick === 'off') { if (!x.rejected) { c.rejected = true; if (r.why.value.trim()) c.note = r.why.value.trim(); } }
      else if (r.pick === 'qty') {
        const q = Number(r.qty.value);
        if (!(q > 0) || q === r.asked) { flash(r.qty); r.qty.focus(); return false; }
        if (x.rejected) c.rejected = false;
        if (q !== x.qty) c.qty = q;
        if (Object.keys(c).length > n && r.why.value.trim()) c.note = r.why.value.trim();
      } else {
        if (!r.ask.value.trim()) { flash(r.ask); r.ask.focus(); return false; }
        bare(); c.ask = true; c.note = r.ask.value.trim();
        if (r.pass()) c.pass = true;
      }
      return Object.keys(c).length > n ? c : null;
    }

    const done = await dialog((close) => {
      refuse = (o) => { all1 = o; close(false); };
      save.addEventListener('click', async () => {
        if (rows.filter((r) => r.unsure()).length) return;
        const all = rows.map(changeOf);
        if (all.includes(false)) return;
        const changes = all.filter(Boolean);
        if (!changes.length) { close(false); return; }
        save.disabled = true;
        const body = JSON.stringify(changes);
        if (!cid || cid.body !== body) cid = { id: newId(), body };      // the same one when a lost answer is sent again
        try { await call('lpo.amend', { changes, client_id: cid.id }); close(true); } catch (e) {
          toast(errText(e), 'err');
          save.disabled = false;
          if (e.code === 'lpo_changed' || e.code === 'lpo_not_submitted') close(true);
          return;
        }
        const asks = changes.filter((c) => c.ask).length;
        toast([asks ? t('rv_asked_msg') : '', asks < changes.length ? t('rv_saved') : ''].filter(Boolean).join(' · '), 'ok');
      });
      return [h('h3', lineName(it)), h('p.muted', t('rv_item_help')), rows.map((r) => r.el),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')), save)];
    });
    if (all1) refuseOrder(all1); else if (done) after();
  }

  /** The decision goes to purchasing: the orders approved, and those refused. */
  async function send(ok, no, sign, b) {
    const key = !ok.length ? 'rv_send_no' : sign ? 'rv_sign_send' : 'rv_ok_send';
    const go = await dialog((close) => [h('h3', t(key)), h('p', summary(ok, no)),
      no.length ? h('p', t('rv_refused_list') + ' ', h('bdi', 'LPO ' + no.map((o) => o.lpo.lpo_no).join(', '))) : null,
      ok.length ? h('p.muted', t(sign ? 'rv_many_sign' : 'rv_many_nosign')) : null, ok.some((o) => o.attention) ? h('p.muted', t('rv_agreed')) : null,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
        h('button', { type: 'button', class: 'btn' + (ok.length ? '' : ' danger'), onclick: () => close(true) }, t(key)))]);
    if (!go) return;
    b.disabled = true;
    try {
      const r = await call('lpo.approveMany', { sign, orders: ok.concat(no).map(stampOf) });
      const is = (o) => r.done.some((n) => String(n) === String(o.lpo.lpo_no));
      if (r.done.length || r.refused.length) sent = { at: new Date(), done: r.done, refused: r.refused, asked: r.asked, skipped: r.skipped, total: sum(ok.filter(is)) };
      else { sent = null; toast(t('rv_many_skipped', { n: 'LPO ' + r.skipped.concat(r.asked).join(', ') }), 'err'); }
    } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { b.disabled = false; return; }
    }
    await after(true);
    if (sent) root.scrollIntoView({ block: 'start' });
  }

  // A press outside an opened part folds it. Not from a dialog, a «Decide» button or the box of the decision: they are used with
  // a part open. What is outside is seen before the press acts, and folded after it (a tick must still count).
  if (pressOutside) document.removeEventListener('click', pressOutside, true);
  pressOutside = (e) => {
    if (!root.isConnected) { document.removeEventListener('click', pressOutside, true); pressOutside = null; return; }
    if (!d || root.hidden || !(e.target instanceof Element) || e.target.closest('.dialog-back, .rv-act, .rv-box, .toast')) return;
    const part = e.target.closest('[data-fold]'), here = part && root.contains(part) ? part.dataset.fold : '';
    const shut = [...root.querySelectorAll('[data-fold]')].map((x) => x.dataset.fold).filter((k) => k !== here && more.has(k));
    const leave = !!one && !e.target.closest('[data-sup]');
    if (!shut.length && !leave) return;
    const top = here ? part.getBoundingClientRect().top : 0;
    setTimeout(() => {
      if (!root.isConnected) return;
      shut.forEach((k) => more.delete(k));
      if (leave) one = '';
      draw();
      // what was pressed stays under the finger though a part above it closed
      const now = here && root.querySelector('[data-fold="' + here + '"]');
      if (now) window.scrollBy(0, now.getBoundingClientRect().top - top);
    }, 0);
  };
  document.addEventListener('click', pressOutside, true);

  await load(true);
}

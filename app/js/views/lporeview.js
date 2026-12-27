// The LPOs awaiting approval as ONE summary (server/LpoReview.gs): how much in all, what is worth a stop, the items and
// the suppliers of all the orders together; then one row per order to decide. An order's lines, the comments exchanged
// with purchasing and its own buttons show only when it is opened (the user wanted no summary per order).
// Any item is decided on its own («قرار»): refused, its quantity changed, or a question about it, on every order that has it.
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

/** A comment, or what was done to an order or an item of it: by the manager (refused, quantity changed) or by purchasing correcting it. */
export function noteWords(n) {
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

export async function renderReview(root, { preview }) {
  if (!root.childNodes.length) root.replaceChildren(h('p.muted', '…'));
  let d;
  const open = new Set(), picked = new Set(), more = new Set(), held = new Set();
  let one = '';      // the supplier whose items are shown (one at a time)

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
      if (o.questions.length) { picked.delete(id); held.add(id); } else if (first || held.delete(id)) picked.add(id);
    });
    draw();
  }

  const lineName = (x) => { const it = Data.items.get(x.item_id); return h('span.rv-nm', h('bdi', it ? Data.nameOf(it) : writtenName(x))); };
  const stockOf = (x) => fmtNum(Math.round(x.free * 100) / 100) + ' ' + (x.stock_unit || '');
  const kindsOf = (flags) => Object.keys(KINDS).filter((k) => KINDS[k].some((f) => flags.includes(f)));
  const link = (text, fn, attrs) => h('button.link', { type: 'button', ...attrs, onclick: fn }, text);
  const arrow = (on) => (on ? '▾ ' : ar() ? '◂ ' : '▸ ');
  /** A press that opens or folds a part of the page. */
  const folder = (key, text, attrs) => link(text, () => { more.has(key) ? more.delete(key) : more.add(key); draw(); }, { 'aria-expanded': String(more.has(key)), ...attrs });
  /** A folded part: its title, a few words on what is in it, and the body once opened. */
  const section = (key, title, hint, body) => h('div', { 'data-fold': 'sec-' + key }, h('h3.rv-sec', folder('sec-' + key, [arrow(more.has('sec-' + key)), t(title)], { class: 'rv-fold' }), ' ', h('small.muted', hint)), more.has('sec-' + key) ? body() : null);
  const bar = (v, max) => h('div.rv-meter', h('i', { style: 'width:' + Math.max(2, (v / (max || 1)) * 100).toFixed(1) + '%' }));

  /** The few words said about a line under a kind. */
  const wordsOf = (kind, o, x) => (kind === 'urgent' ? (x.free > 0 ? t('rv_w_stock', { d: daysText(x.cover) }) : t('rv_w_out')) : kind === 'twice' ? twiceWords(o, x)
    : kind === 'price' ? t('rv_w_price', { a: money(x.price), b: money(x.last.price), v: money(x.extra) + ' QR' })
    : kind === 'cheaper' ? t('rv_w_cheaper', { s: partyName(x.best.party_id), a: money(x.best.price), b: money(x.price) })
    : kind === 'stock' ? (x.flags.includes('idle') ? t('rv_w_idle', { d: d.use_days, v: stockOf(x) }) : t('rv_w_stock', { d: daysText(x.cover) }))
    : kind === 'newname' || kind === 'rest' ? t('rv_w_newname', { q: fmtNum(x.qty) + ' ' + x.unit, p: money(x.price), s: partyName(o.lpo.party_id) })
    : t('rv_w_' + KINDS.nocmp.find((f) => x.flags.includes(f))));

  // ---------- what is worth a stop: one row per kind, the items under it with a few words each
  /** [[item, words]] of a kind ('rest': nothing to notice), the dearest first; an item said once though it is on several orders. */
  function points(kind) {
    const by = new Map();
    let amount = 0;
    d.orders.forEach((o) => o.lines.forEach((x) => {
      if (kind === 'rest' ? x.flags.some((f) => f !== 'noprice') : !KINDS[kind].some((f) => x.flags.includes(f))) return;
      if (!x.rejected) amount += x.total;
      const words = wordsOf(kind, o, x);
      const key = [itemKey(x), words, x.rejected, x.asked_qty || '', isAsked(o, x)].join('|');
      const g = by.get(key) || { o, x, words, total: 0 };
      g.total += x.total;
      by.set(key, g);
    }));
    return { amount, list: [...by.values()].sort((a, b) => b.total - a.total) };
  }
  const itemKey = (x) => x.item_id || '=' + (x.item_text + '|' + x.description).trim().toLowerCase();
  const isAsked = (o, x) => o.questions.some((n) => n.item && n.line === x.line);
  const isHeld = (o) => o.questions.length > 0;
  /** What was already decided on a line: refused, another quantity, a question sent. */
  const marks = (o, x) => [x.rejected ? h('span.pill.low', t('rv_refused')) : x.asked_qty ? h('span.pill.soon', t('rv_changed', { a: fmtNum(x.asked_qty), b: fmtNum(x.qty) })) : null,
    isAsked(o, x) ? h('span', { title: t('rv_notes') }, '💬') : null].filter(Boolean).flatMap((m) => [' ', m]);
  const act = (x) => h('button.btn.small.secondary.rv-act', { type: 'button', onclick: () => decideItem(x) }, t('rv_act'));

  function twiceWords(o, x) {
    const wait = [...new Set([String(o.lpo.lpo_no), ...(x.others || []).filter((y) => !y.approved).map((y) => y.lpo_no)])].sort((a, b) => a - b);
    const okd = [...new Set((x.others || []).filter((o) => o.approved).map((o) => o.lpo_no))];
    return [wait.length > 1 ? t('rv_w_twice', { n: 'LPO ' + wait.join(', ') }) : '', okd.length ? t('rv_w_twice_ok', { n: 'LPO ' + okd.join(', ') }) : ''].filter(Boolean).join(' · ');
  }
  const stop = (g) => h('div.rv-stop', h('div', { class: 'rv-said' + (g.x.rejected ? ' rv-off' : '') }, lineName(g.x), h('span.rv-det', h('bdi', g.words), marks(g.o, g.x))), act(g.x));
  function stops() {
    const rows = Object.keys(KINDS).map((k) => [k, points(k)]).filter(([, p]) => p.list.length).map(([k, p]) => {
      const all = more.has(k) || p.list.length <= 3;
      return h('tr', { class: k === 'newname' ? 'rv-new' : '', 'data-fold': k }, h('td', { class: 'rv-kind' + (k === 'urgent' ? ' bad' : '') }, t('rv_k_' + k), k === 'newname' ? h('small', t('rv_new_help')) : k === 'urgent' ? h('small', t('rv_urgent_help')) : null),
        h('td', p.list.slice(0, all ? undefined : 2).map(stop),
          all ? null : link(t('rv_more_items', { n: p.list.length - 2 }), () => { more.add(k); draw(); })),
        h('td.rv-m', qr0(p.amount)));
    });
    const lead = (kind, cls, os, row) => (os.length ? h('tr', { class: 'rv-lead' }, h('td', { class: 'rv-kind ' + cls }, t('rv_k_' + kind), h('small', t('rv_' + kind + '_help'))), h('td', os.map(row)), h('td.rv-m', qr0(sum(os)))) : null);
    const name = (o) => h('div', h('b', h('bdi', 'LPO ' + o.lpo.lpo_no)), ' · ', h('bdi', partyName(o.lpo.party_id)));
    // the orders purchasing corrected and sent back, then those still with it
    const back = lead('back', 'ok', d.orders.filter((o) => o.round.length && !isHeld(o)), (o) => h('div.rv-stop', h('div', name(o), o.round.map((n) => h('div', { class: n.user_id === o.lpo.created_by ? '' : 'muted' }, noteWords(n)))),
      h('button.btn.small.secondary.rv-act', { type: 'button', onclick: () => goTo(o) }, t('rv_open_one'))));
    // changed by purchasing while they waited, without being asked
    const edited = lead('late', 'warn', d.orders.filter((o) => o.edited.length && !o.round.length), (o) => h('div.rv-stop', h('div', name(o), o.edited.map((n) => h('div', noteWords(n)))),
      h('button.btn.small.secondary.rv-act', { type: 'button', onclick: () => goTo(o) }, t('rv_open_one'))));
    const asked = lead('asked', 'muted', d.orders.filter(isHeld), (o) => h('div.rv-stop', h('div', name(o), o.questions.map((n) => h('div', noteWords(n)))), h('div.rv-held', heldButtons(o))));
    // the rest stays folded; opened, its items are decided on like the others
    const rest = points('rest'), on = more.has('rest'), fold = (text, attrs) => folder('rest', text, attrs);
    return h('table.rv-t.rv-stops', h('tbody', back, edited, asked, rows, rest.list.length ? h('tr', { 'data-fold': 'rest' }, h('td.rv-kind.ok', fold([arrow(on), t(rows.length ? 'rv_rest' : 'rv_all_normal')], { class: 'link rv-fold' })),
      h('td', h('div.muted', t('rv_rest_help')), on ? rest.list.map(stop) : null, fold(on ? t('rv_hide') : t('rv_show_items', { n: rest.list.length }))),
      h('td.rv-m', qr0(rest.amount))) : null));
  }

  /** Opens an order in the list of decisions, and shows it. */
  function goTo(o) {
    more.add('sec-orders'); open.add(o.lpo.lpo_id); draw();
    const el = root.querySelector('.rv-on');
    if (el) el.scrollIntoView({ block: 'center' });
  }
  /** Can the items asked about go back alone, and the others be approved? */
  const canPass = (o) => o.questions.every((n) => n.item) && o.lines.some((x) => !x.rejected && !isAsked(o, x));
  const heldButtons = (o) => [
    canPass(o) ? h('button.btn.small.secondary.rv-act', { type: 'button', title: t('rv_pass_help'), onclick: (e) => heldDo(e.target, 'lpo.pass', { lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at }) }, t('rv_pass')) : null,
    h('button.btn.small.secondary.rv-act', { type: 'button', title: t('rv_withdraw_help'), onclick: (e) => heldDo(e.target, 'lpo.comment', { lpo_id: o.lpo.lpo_id, withdraw: true, client_id: Date.now() + '-' + Math.random().toString(16).slice(2) }) }, t('rv_withdraw'))];
  async function heldDo(btn, action, p) {
    btn.disabled = true;
    try {
      const r = await call(action, p);
      toast(r.lpo_no ? t('rv_passed', { n: 'LPO ' + r.lpo_no }) : t('rv_withdrawn'), 'ok');
    } catch (e) { toast(errText(e), 'err'); }
    after();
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
      h('div', { class: 'rv-said' + (x.rejected ? ' rv-off' : '') }, lineName(x),
        h('div.rv-det', h('span', t('rv_sup_line', { q: fmtNum(x.qty) + ' ' + x.unit, p: money(x.price), n: 'LPO ' + o.lpo.lpo_no })), marks(o, x),
          x.rejected ? null : kindsOf(x.flags).map((k) => h('div', { class: 'rv-hint' + (k === 'urgent' ? ' bad' : '') }, h('b', t('rv_k_' + k)), k === 'newname' ? null : [': ', h('bdi', wordsOf(k, o, x))])))),
      h('b', { class: 'rv-amt' + (x.rejected ? ' rv-off' : '') }, h('bdi.num', money(x.total))), act(x)))));
  }

  function suppliersTable() {
    const by = {};
    d.orders.forEach((o) => { by[o.lpo.party_id] = (by[o.lpo.party_id] || 0) + Number(o.lpo.total || 0); });
    const rows = Object.keys(by).map((id) => ({ id, total: by[id], owed: (d.suppliers[id] || {}).owed || 0 })).sort((a, b) => b.total - a.total);
    return h('table.rv-t', h('thead', h('tr', h('th', t('supplier')), h('th', t('rv_these')), h('th.rv-wide', ''), h('th', t('rv_owed_now')))),
      h('tbody', top('suppliers', rows, (x) => [h('tr', { class: 'rv-sup' + (one === x.id ? ' rv-on' : ''), 'data-sup': x.id, onclick: (e) => showSupplier(x.id, e.currentTarget) },
        h('td', h('button.link.rv-fold', { type: 'button', 'aria-expanded': String(one === x.id) }, arrow(one === x.id), h('bdi', partyName(x.id)))), h('td.rv-m', num0(x.total)), h('td.rv-wide', bar(x.total, rows[0].total)), h('td', num0(x.owed))),
      one === x.id ? supplierItems(x.id) : null],
        (rest, more1) => h('tr', h('td', link(t('rv_other_sup', { n: rest.length }), more1)), h('td.rv-m', num0(total(rest))), h('td.rv-wide', bar(total(rest), rows[0].total)), h('td', num0(rest.reduce((s, x) => s + x.owed, 0)))))));
  }

  // ---------- the decision: one row per order; its lines, the comments and its own buttons only when opened
  function lineRow(o, x) {
    const has = (k) => x.flags.includes(k);
    const cell = (label, ...kids) => h('td', { 'data-l': label }, kids);
    const none = ['unlinked', 'first', 'unit', 'noprice'].find(has);
    const days = (n) => (n === undefined ? h('span.muted', t('rv_no_use')) : daysText(n));
    return h('tr', { class: x.rejected ? 'rv-off' : '' },
      h('td.rv-name', lineName(x), marks(o, x), has('twice') && !x.rejected ? h('small.warn', twiceWords(o, x)) : null, h('div', act(x))),
      cell(t('qty'), h('bdi.num', fmtNum(x.qty) + ' ' + x.unit)),
      cell(t('rv_price'), h('bdi.num', money(x.price))),
      cell(t('rv_last'), x.last ? [h('bdi', { class: 'num' + (has('price') ? ' bad' : '') }, money(x.last.price)), ' ', h('small', h('bdi', partyName(x.last.party_id)), ' · ', fmtDate(x.last.date)),
        Math.abs(x.extra) >= 0.01 ? h('small', { class: has('price') ? 'bad' : '' }, t(x.extra > 0 ? 'rv_extra' : 'rv_less', { v: money(Math.abs(x.extra)) + ' QR' })) : null] : h('span.muted', none ? t('rv_w_' + none) : '')),
      cell(t('rv_best'), !x.item_id ? '' : x.best ? [h('bdi', { class: 'num' + (has('cheaper') ? ' warn' : '') }, money(x.best.price)), h('small', h('bdi', partyName(x.best.party_id)), ' · ', fmtDate(x.best.date))] : h('span.muted', t('rv_no_best'))),
      cell(t('rv_cover'), !x.item_id ? '' : [h('span', { class: has('urgent') ? 'bad' : has('stock') ? 'warn' : '' }, days(x.cover)), h('small', h('bdi.num', stockOf(x)))]),
      cell(t('rv_after'), !x.item_id ? '' : days(x.after)));
  }

  function order(o) {
    const l = o.lpo, id = l.lpo_id, isOpen = open.has(id);
    const kinds = kindsOf(o.flags).map((k) => t('rv_k_' + k)).join('، ');
    const off = o.lines.filter((x) => x.rejected).length;
    const state = () => [o.talk ? h('div', '💬 ' + t('rv_talk_' + o.talk)) : null, o.edited.length ? h('div.warn', t('rv_k_late')) : null, off ? h('div.bad', noneLeft(o) ? t('rv_all_refused') : t('rv_some_refused', { n: off })) : null, noneLeft(o) ? null : kinds ? h('div.warn', ar() ? kinds : kinds.replaceAll('، ', ', ')) : o.talk ? null : h('span.muted', t('rv_normal'))];
    return [h('tr', { class: isOpen ? 'rv-on' : '' },
      h('td.rv-check', h('input', { type: 'checkbox', checked: picked.has(id), disabled: isHeld(o), title: isHeld(o) ? t('rv_talk_asked') : null, 'aria-label': 'LPO ' + l.lpo_no, onchange: (e) => { e.target.checked ? picked.add(id) : picked.delete(id); drawFoot(); } })),
      h('td.rv-no', h('b', h('bdi', 'LPO ' + l.lpo_no))),
      h('td', h('bdi', partyName(l.party_id)), h('div.rv-narrow', state())), h('td.rv-m', num0(l.total)), h('td.rv-wide', state()),
      h('td', link(t(isOpen ? 'rv_hide' : 'rv_open_one'), () => { isOpen ? open.delete(id) : open.add(id); draw(); }, { 'aria-expanded': String(isOpen) }))),
    isOpen ? h('tr.rv-detail', h('td', { colspan: 6 }, details(o))) : null];
  }

  const noneLeft = (o) => o.lines.every((x) => x.rejected);

  function details(o) {
    const none = noneLeft(o) || isHeld(o), l = o.lpo, s = d.suppliers[l.party_id] || {};
    return [
      h('p.muted', t('lpo_written_by') + ' ', h('bdi', userName(l.created_by)), ' · ', h('bdi', fmtDateTime(new Date(l.submitted_at + '+03:00'))), l.note ? [' · ' + t('note') + ': ', h('bdi', l.note)] : null),
      h('div.rv-lines', h('table', h('thead', h('tr', ['rv_item', 'qty', 'rv_price', 'rv_last', 'rv_best', 'rv_cover', 'rv_after'].map((k) => h('th', t(k))))), h('tbody', o.lines.map((x) => lineRow(o, x))))),
      h('div.rv-supfacts',
        h('span', t('rv_owed') + ': ', h('b', qr(s.owed)), d.accounts_start ? h('small', ' (' + t('rv_owed_since', { d: fmtDate(d.accounts_start) }) + ')') : null),
        h('span', t('rv_month') + ': ', h('b', qr(s.month))), h('span', t('rv_open') + ': ', h('b.num', String(s.open || 0)))),
      notesBox(l, o.notes, true, () => load()), isHeld(o) ? h('p.muted', t('rv_held_note')) : null,
      h('div.rv-acts', isHeld(o) ? heldButtons(o) : null,
        none ? null : h('button.btn', { type: 'button', title: t('lpo_approve_sign_help'), onclick: (e) => decide(o, true, true, e.target) }, t('lpo_approve_sign')),
        none ? null : h('button.btn.secondary', { type: 'button', title: t('lpo_ok_nosign_help'), onclick: (e) => decide(o, true, false, e.target) }, t('lpo_ok_nosign')),
        h('button.btn.danger', { type: 'button', onclick: (e) => decide(o, false, false, e.target) }, t('lpo_reject')),
        h('button.btn.secondary', { type: 'button', onclick: () => preview(l, o.lines) }, t('lpo_preview')))];
  }

  const foot = h('div.rv-foot');
  function drawFoot() {
    const sel = d.orders.filter((o) => picked.has(o.lpo.lpo_id) && !isHeld(o));
    foot.replaceChildren(h('span', sel.length ? t('rv_selected', { n: sel.length, of: d.orders.length, total: money(sum(sel)) + ' QR' }) : t('rv_pick'), d.orders.some(isHeld) ? h('small.muted', ' · ' + t('rv_n_held', { n: d.orders.filter(isHeld).length })) : null),
      h('button.btn', { type: 'button', disabled: !sel.length, onclick: (e) => many(sel, true, e.target) }, t('rv_sign_many')),
      h('button.btn.secondary', { type: 'button', disabled: !sel.length, onclick: (e) => many(sel, false, e.target) }, t('rv_ok_many')));
  }
  const sum = (os) => os.reduce((s, o) => s + Number(o.lpo.total || 0), 0);

  function draw() {
    if (!d.orders.length) { root.replaceChildren(h('div.card', h('p.empty', t('rv_none')))); return; }
    const all = sum(d.orders), then = d.month + all;
    const pct = d.last_month > 0 ? Math.round((then / d.last_month - 1) * 100) : null;
    const oldest = Math.max(...d.orders.map((o) => daysBetween(String(o.lpo.submitted_at).slice(0, 10), Data.todayIso())));
    root.replaceChildren(h('div.card.rv',
      h('div.rv-top', h('div.rv-big', qr0(all)), h('p',
        t('rv_head', { n: d.orders.length, s: new Set(d.orders.map((o) => o.lpo.party_id)).size }), oldest > 0 ? ' ' + t('rv_oldest', { d: daysText(oldest) }) : '', h('br'),
        h('span.muted', t('rv_month_then', { v: txt0(then) + ' QR' }), pct === null ? '.' : t(pct > 0 ? 'rv_month_up' : pct < 0 ? 'rv_month_down' : 'rv_month_same', { p: Math.abs(pct), v: txt0(d.last_month) })))),
      h('h3', t('rv_stops')), h('p.muted.rv-silent', t('rv_silent')), stops(),
      section('items', 'rv_what', t('rv_n_items', { n: d.items.length }), itemsTable),
      section('suppliers', 'rv_whom', t('rv_n_sup', { n: new Set(d.orders.map((o) => o.lpo.party_id)).size }), suppliersTable),
      section('orders', 'rv_decide', t('rv_n_orders', { n: d.orders.length }), () => h('table.rv-t.rv-dec', h('tbody', d.orders.map(order)))), foot,
      h('details.rv-how', h('summary', t('rv_how')), h('p.muted', t('rv_help', { u: d.use_days, p: d.limits.price, d: d.limits.days, c: d.limits.cover }),
        d.accounts_start ? ' ' + t('rv_help_owed', { d: fmtDate(d.accounts_start) }) : ''))));
    drawFoot();
  }

  // after a decision: the list again, and the counts in the menu
  const after = async () => { await load(); Data.refresh().catch(() => { /* the badge follows at the next check */ }); };

  async function decide(o, approve, sign, btn) {
    let note = '';
    if (!approve) {
      note = await dialog((close) => {
        const why = trackFilled(h('textarea.input#lpo-why', { rows: 3 }));
        return [h('h3', t('lpo_reject') + ' LPO ' + o.lpo.lpo_no), field(t('lpo_reject_why'), why),
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
            h('button.btn.danger', { type: 'button', onclick: () => (why.value.trim() ? close(why.value.trim()) : flash(why)) }, t('lpo_reject')))];
      });
      if (!note) return;
    }
    btn.disabled = true;
    try {
      await call('lpo.decide', { lpo_id: o.lpo.lpo_id, approve, note, sign, submitted_at: o.lpo.submitted_at, updated_at: o.lpo.updated_at });
      toast(t(approve ? 'lpo_approved_msg' : 'lpo_rejected_msg'), 'ok');
    } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { btn.disabled = false; return; }
    }
    after();
  }

  /** One item, on every waiting order that has it: another quantity, refused (or taken back), a word to the writer. */
  async function decideItem(it) {
    const key = itemKey(it), save = h('button.btn', { type: 'button' });
    // the question proposed about a cheaper supplier, unless one was asked already; plain text (no direction marks) to be changed
    const askFor = (o, x) => (x.flags.includes('cheaper') && !x.rejected && !o.notes.some((n) => n.item && !n.kind && n.line === x.line)
      ? t('rv_ask_cheaper', { s: partyName(x.best.party_id) }).replace(/[\u2066-\u2069]/g, '') : '');
    const decided = (r) => r.no.checked !== r.x.rejected || (!r.no.checked && Number(r.qty.value) !== r.x.qty);
    // refusing the item or changing a quantity, on any of its orders, takes the proposed questions out: they are not sent unmeant
    const settle = () => {
      const some = rows.some(decided);
      rows.forEach((r) => {
        if (!r.ask) return;
        if (some && r.note.value === r.ask) { r.note.value = ''; r.out = true; } else if (!some && r.out && !r.note.value) { r.note.value = r.ask; r.out = false; }
        r.note.classList.toggle('filled', !!r.note.value);
      });
      rows.forEach((r) => r.show());
      save.textContent = t(!some && rows.some((r) => r.note.value.trim()) ? 'rv_send_question' : 'save');
    };
    const rows = d.orders.flatMap((o) => o.lines.filter((x) => itemKey(x) === key).map((x) => {
      const qty = trackFilled(h('input.input.num', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: x.qty, disabled: x.rejected, 'aria-label': t('qty') }));
      const no = h('input', { type: 'checkbox', checked: x.rejected });
      const ask = askFor(o, x);
      const note = trackFilled(h('input.input', { maxlength: 500, value: ask, placeholder: t('rv_item_note'), 'aria-label': t('rv_item_note') }));
      // a comment alone is a question: the whole order goes back with it, or this item only
      const rest = o.lines.some((y) => !y.rejected && y.line !== x.line);
      const way = (v, on) => h('label', h('input', { type: 'radio', name: 'way-' + o.lpo.lpo_id + '-' + x.line, value: v, checked: on }), h('span', h('b', t('rv_way_' + v)), ' ', h('small.muted', t('rv_way_' + v + '_help'))));
      const ways = h('div.rv-ways', { hidden: true }, rest ? [way('hold', true), way('pass', false)] : h('small.muted', t('rv_way_only')));
      const total = h('b'), best = x.flags.includes('cheaper') ? h('div.rv-best') : null;
      const show = () => {
        const save = best ? (x.price - x.best.price) * (Number(qty.value) || 0) : 0;
        if (best) best.replaceChildren(h('b.warn', t('rv_k_cheaper') + ': '), h('b', h('bdi', partyName(x.best.party_id))), ' ', t('rv_best_at', { a: money(x.best.price), b: money(x.price) }),
          h('div.muted', t('rv_best_date', { d: fmtDate(x.best.date) }), save > 0 ? ' · ' + t('rv_best_save', { v: money(save) + ' QR' }) : ''));
        total.replaceChildren(no.checked ? t('rv_refused') : qr((Number(qty.value) || 0) * x.price)); qty.disabled = no.checked;
        ways.hidden = !note.value.trim() || no.checked !== x.rejected || (!no.checked && Number(qty.value) !== x.qty);
      };
      qty.addEventListener('input', settle);
      no.addEventListener('change', settle);
      note.addEventListener('input', settle);
      return { o, x, qty, no, note, ask, show, pass: () => { const c = ways.querySelector('input:checked'); return !ways.hidden && !!c && c.value === 'pass'; }, el: h('div.rv-item',
        h('div', h('b', h('bdi', 'LPO ' + o.lpo.lpo_no)), ' · ', h('bdi', partyName(o.lpo.party_id)), marks(o, x)),
        h('div.rv-item-qty', h('label', t('qty'), qty), h('bdi', x.unit), h('span.muted', '× ', h('bdi.num', money(x.price))), total),
        best, h('label.rv-refuse', no, ' ' + t('rv_refuse_item')), note, ways) };
    }));
    settle();
    let cid = '';
    const done = await dialog((close) => {
      save.addEventListener('click', async () => {
        const changes = [];
        for (const r of rows) {
          const c = { lpo_id: r.o.lpo.lpo_id, submitted_at: r.o.lpo.submitted_at, updated_at: r.o.lpo.updated_at, line: r.x.line }, q = Number(r.qty.value);
          if (!r.no.checked && !(q > 0)) { flash(r.qty); return; }
          if (r.no.checked !== r.x.rejected) c.rejected = r.no.checked;
          if (!r.no.checked && q !== r.x.qty) c.qty = q;
          if (r.note.value.trim()) c.note = r.note.value.trim();
          if (r.pass()) c.pass = true;
          if (Object.keys(c).length > 4) changes.push(c);
        }
        if (!changes.length) { close(false); return; }
        save.disabled = true;
        const body = JSON.stringify(changes);
        if (!cid || cid.body !== body) cid = { id: Date.now() + '-' + Math.random().toString(16).slice(2), body };      // the same one when a lost answer is sent again
        try { await call('lpo.amend', { changes, client_id: cid.id });
          close(true);
        } catch (e) {
          toast(errText(e), 'err');
          save.disabled = false;
          if (e.code === 'lpo_changed' || e.code === 'lpo_not_submitted') close(true);
          return;
        }
        toast(t('rv_item_saved'), 'ok');
      });
      return [h('h3', lineName(it)), h('p.muted', t('rv_item_help')), rows.map((r) => r.el),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')), save)];
    });
    if (done) after();
  }

  async function many(sel, sign, btn) {
    const ok = sel.filter((o) => !noneLeft(o)), none = sel.length - ok.length;
    const warned = ok.filter((o) => o.attention).length, off = ok.reduce((s, o) => s + o.lines.filter((x) => x.rejected).length, 0);
    const go = await dialog((close) => [
      h('h3', t(sign ? 'rv_sign_many' : 'rv_ok_many')),
      ok.length ? h('p', t('rv_many_confirm', { n: ok.length, total: money(sum(ok)) + ' QR' })) : null,
      off ? h('p', t('rv_many_off', { n: off })) : null,
      none ? h('p', t('rv_many_none', { n: none })) : null,
      h('p.muted', t(sign ? 'rv_many_sign' : 'rv_many_nosign')),
      warned ? h('p', t('rv_many_warn', { n: warned })) : null,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
        h('button.btn', { type: 'button', onclick: () => close(true) }, t(sign ? 'lpo_approve_sign' : 'lpo_ok_nosign')))]);
    if (!go) return;
    btn.disabled = true;
    try {
      const r = await call('lpo.approveMany', { sign, orders: sel.map((o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at, updated_at: o.lpo.updated_at })) });
      toast([t('rv_many_done', { n: r.done.length }), r.refused.length ? t('rv_many_refused', { n: 'LPO ' + r.refused.join(', ') }) : '', r.asked.length ? t('rv_many_asked', { n: 'LPO ' + r.asked.join(', ') }) : '', r.skipped.length ? t('rv_many_skipped', { n: 'LPO ' + r.skipped.join(', ') }) : ''].filter(Boolean).join(' · '), r.skipped.length ? 'err' : 'ok');
    } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { btn.disabled = false; return; }
    }
    after();
  }

  // A press outside an opened part folds it. Not from a dialog, a «Decide» button or the «Selected» line: they are used with a
  // part open. What is outside is seen before the press acts, and folded after it (a tick must still count).
  if (pressOutside) document.removeEventListener('click', pressOutside, true);
  pressOutside = (e) => {
    if (!root.isConnected) { document.removeEventListener('click', pressOutside, true); pressOutside = null; return; }
    if (!d || root.hidden || !(e.target instanceof Element) || e.target.closest('.dialog-back, .rv-act, .rv-foot, .toast')) return;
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

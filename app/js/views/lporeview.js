// The LPOs awaiting approval as ONE summary (server/LpoReview.gs): how much in all, what is worth a stop, the items and
// the suppliers of all the orders together; then one row per order to decide. An order's lines, the comments exchanged
// with purchasing and its own buttons show only when it is opened (the user wanted no summary per order).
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
const daysText = (n) => {
  if (!ar()) return n < 1 ? 'Under a day' : fmtNum(n) + (n === 1 ? ' day' : ' days');
  const m = n % 100;
  return n < 1 ? 'أقل من يوم' : n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : fmtNum(n) + (m >= 3 && m <= 10 ? ' أيام' : m >= 11 ? ' يومًا' : ' يوم');
};
const TOP = 5;       // rows of the items and the suppliers before «N others»
// what is worth a stop, and the flags of server/LpoReview.gs it stands for
const KINDS = { twice: ['twice'], price: ['price'], cheaper: ['cheaper'], stock: ['stock', 'idle'], nocmp: ['unlinked', 'first', 'unit'] };
const ar = () => document.documentElement.lang === 'ar';
const txt0 = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
const num0 = (n) => h('bdi.num', txt0(n));
const qr0 = (n) => h('bdi.num', txt0(n) + ' QR');
// written but not sent yet, kept while the screen is drawn again: {lpo_id: text}
const drafts = {};

/** The comments under an LPO, and a line to write one (while it waits for the decision). */
export function notesBox(l, notes, canWrite, onSent) {
  const list = h('div.rv-notes');
  const draw = (ns) => list.replaceChildren(...ns.map((n) => h('div', { class: 'rv-note' + (n.user_id === Data.user.user_id ? ' me' : '') },
    h('small', h('bdi', userName(n.user_id)), ' · ', h('bdi', fmtDateTime(new Date(n.created_at + '+03:00')))), h('bdi', n.note))));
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
  const open = new Set(), picked = new Set(), more = new Set();

  async function load(first) {
    try { d = await call('lpo.review'); } catch (e) {
      toast(errText(e), 'err');
      if (!d) root.replaceChildren(h('p.empty', errText(e)));
      return;
    }
    const ids = new Set(d.orders.map((o) => o.lpo.lpo_id));
    [...picked].forEach((id) => { if (!ids.has(id)) picked.delete(id); });
    if (first) d.orders.filter((o) => !o.attention).forEach((o) => picked.add(o.lpo.lpo_id));
    draw();
  }

  const lineName = (x) => { const it = Data.items.get(x.item_id); return h('bdi', it ? Data.nameOf(it) : x.description); };
  const stockOf = (x) => fmtNum(Math.round(x.free * 100) / 100) + ' ' + (x.stock_unit || '');
  const kindsOf = (flags) => Object.keys(KINDS).filter((k) => KINDS[k].some((f) => flags.includes(f)));
  const link = (text, fn, attrs) => h('button.link', { type: 'button', ...attrs, onclick: fn }, text);
  const bar = (v, max) => h('div.rv-meter', h('i', { style: 'width:' + Math.max(2, (v / (max || 1)) * 100).toFixed(1) + '%' }));

  // ---------- what is worth a stop: one row per kind, the items under it with a few words each
  /** [[item, words]] of a kind, the dearest first; an item said once though it is on several orders. */
  function points(kind) {
    const by = new Map();
    let amount = 0;
    d.orders.forEach((o) => o.lines.forEach((x) => {
      if (!KINDS[kind].some((f) => x.flags.includes(f))) return;
      amount += x.total;
      const words = kind === 'twice' ? twiceWords(x)
        : kind === 'price' ? t('rv_w_price', { a: money(x.price), b: money(x.last.price), v: money(x.extra) + ' QR' })
        : kind === 'cheaper' ? t('rv_w_cheaper', { s: partyName(x.best.party_id), a: money(x.best.price), b: money(x.price) })
        : kind === 'stock' ? (x.flags.includes('idle') ? t('rv_w_idle', { d: d.use_days, v: stockOf(x) }) : t('rv_w_stock', { d: daysText(x.cover) }))
        : t('rv_w_' + KINDS.nocmp.find((f) => x.flags.includes(f)));
      const key = (x.item_id || x.description) + '|' + words;
      const g = by.get(key) || { x, words, total: 0 };
      g.total += x.total;
      by.set(key, g);
    }));
    return { amount, list: [...by.values()].sort((a, b) => b.total - a.total) };
  }
  function twiceWords(x) {
    const wait = (d.items.find((i) => i.item_id === x.item_id) || { lpos: [] }).lpos;
    const okd = [...new Set((x.others || []).filter((o) => o.approved).map((o) => o.lpo_no))];
    return [wait.length > 1 ? t('rv_w_twice', { n: 'LPO ' + wait.join(', ') }) : '', okd.length ? t('rv_w_twice_ok', { n: 'LPO ' + okd.join(', ') }) : ''].filter(Boolean).join(' · ');
  }
  function stops() {
    const rows = Object.keys(KINDS).map((k) => [k, points(k)]).filter(([, p]) => p.list.length).map(([k, p]) => {
      const all = more.has(k) || p.list.length <= 3;
      return h('tr', h('td.rv-kind', t('rv_k_' + k)),
        h('td', p.list.slice(0, all ? undefined : 2).map((g) => h('div', h('b', lineName(g.x)), ': ', h('bdi', g.words))),
          all ? null : link(t('rv_more_items', { n: p.list.length - 2 }), () => { more.add(k); draw(); })),
        h('td.rv-m', qr0(p.amount)));
    });
    return h('table.rv-t.rv-stops', h('tbody', rows, d.normal > 0 ? h('tr', h('td.rv-kind.ok', t(rows.length ? 'rv_rest' : 'rv_all_normal')), h('td.muted', t('rv_rest_help')), h('td.rv-m', qr0(d.normal))) : null));
  }

  /** The first TOP rows, the rest summed in one line that opens them. */
  function top(key, rows, draw1, drawRest) {
    const all = more.has(key) || rows.length <= TOP + 1;
    const rest = all ? [] : rows.slice(TOP);
    return [...rows.slice(0, all ? undefined : TOP).map(draw1), rest.length ? drawRest(rest, () => { more.add(key); draw(); }) : null];
  }
  const total = (xs) => xs.reduce((s, x) => s + x.total, 0);

  function itemsTable() {
    const max = d.items[0].total;
    const days = (n) => (n === undefined ? '' : daysText(n));
    return h('table.rv-t', h('thead', h('tr', h('th', t('rv_item')), h('th', t('qty')), h('th', t('rv_amount')), h('th.rv-wide', ''), h('th', t('rv_now')), h('th', t('rv_after')))),
      h('tbody', top('items', d.items, (x) => h('tr', h('td', lineName(x)), h('td', x.qty === '' ? '' : h('bdi.num', fmtNum(x.qty) + ' ' + x.unit)), h('td.rv-m', num0(x.total)),
        h('td.rv-wide', bar(x.total, max)), h('td', { class: x.cover === undefined ? '' : x.cover > d.limits.cover ? 'warn' : x.cover <= d.urgent_days ? 'bad' : '' }, days(x.cover)), h('td', days(x.after))),
      (rest, more1) => h('tr', h('td', { colspan: 2 }, link(t('rv_other_items', { n: rest.length }), more1)), h('td.rv-m', num0(total(rest))), h('td.rv-wide', bar(total(rest), max)), h('td', ''), h('td', '')))));
  }

  function suppliersTable() {
    const by = {};
    d.orders.forEach((o) => { by[o.lpo.party_id] = (by[o.lpo.party_id] || 0) + Number(o.lpo.total || 0); });
    const rows = Object.keys(by).map((id) => ({ id, total: by[id], owed: (d.suppliers[id] || {}).owed || 0 })).sort((a, b) => b.total - a.total);
    return h('table.rv-t', h('thead', h('tr', h('th', t('supplier')), h('th', t('rv_these')), h('th.rv-wide', ''), h('th', t('rv_owed_now')))),
      h('tbody', top('suppliers', rows, (x) => h('tr', h('td', h('bdi', partyName(x.id))), h('td.rv-m', num0(x.total)), h('td.rv-wide', bar(x.total, rows[0].total)), h('td', num0(x.owed))),
        (rest, more1) => h('tr', h('td', link(t('rv_other_sup', { n: rest.length }), more1)), h('td.rv-m', num0(total(rest))), h('td.rv-wide', bar(total(rest), rows[0].total)), h('td', num0(rest.reduce((s, x) => s + x.owed, 0)))))));
  }

  // ---------- the decision: one row per order; its lines, the comments and its own buttons only when opened
  function lineRow(x) {
    const has = (k) => x.flags.includes(k);
    const cell = (label, ...kids) => h('td', { 'data-l': label }, kids);
    const none = ['unlinked', 'first', 'unit'].find(has);
    const days = (n) => (n === undefined ? h('span.muted', t('rv_no_use')) : daysText(n));
    return h('tr',
      h('td.rv-name', lineName(x), has('twice') ? h('small.warn', twiceWords(x)) : null),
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
    const state = () => [o.talk ? h('div', '💬 ' + t('rv_talk_' + o.talk)) : null, kinds ? h('div.warn', ar() ? kinds : kinds.replaceAll('، ', ', ')) : o.talk ? null : h('span.muted', t('rv_normal'))];
    return [h('tr', { class: isOpen ? 'rv-on' : '' },
      h('td.rv-check', h('input', { type: 'checkbox', checked: picked.has(id), 'aria-label': 'LPO ' + l.lpo_no, onchange: (e) => { e.target.checked ? picked.add(id) : picked.delete(id); drawFoot(); } })),
      h('td.rv-no', h('b', h('bdi', 'LPO ' + l.lpo_no))),
      h('td', h('bdi', partyName(l.party_id)), h('div.rv-narrow', state())), h('td.rv-m', num0(l.total)), h('td.rv-wide', state()),
      h('td', link(t(isOpen ? 'rv_hide' : 'rv_open_one'), () => { isOpen ? open.delete(id) : open.add(id); draw(); }, { 'aria-expanded': String(isOpen) }))),
    isOpen ? h('tr.rv-detail', h('td', { colspan: 6 }, details(o))) : null];
  }

  function details(o) {
    const l = o.lpo, s = d.suppliers[l.party_id] || {};
    return [
      h('p.muted', t('lpo_written_by') + ' ', h('bdi', userName(l.created_by)), ' · ', h('bdi', fmtDateTime(new Date(l.submitted_at + '+03:00'))), l.note ? [' · ' + t('note') + ': ', h('bdi', l.note)] : null),
      h('div.rv-lines', h('table', h('thead', h('tr', ['rv_item', 'qty', 'rv_price', 'rv_last', 'rv_best', 'rv_cover', 'rv_after'].map((k) => h('th', t(k))))), h('tbody', o.lines.map(lineRow)))),
      h('div.rv-supfacts',
        h('span', t('rv_owed') + ': ', h('b', qr(s.owed)), d.accounts_start ? h('small', ' (' + t('rv_owed_since', { d: fmtDate(d.accounts_start) }) + ')') : null),
        h('span', t('rv_month') + ': ', h('b', qr(s.month))), h('span', t('rv_open') + ': ', h('b.num', String(s.open || 0)))),
      notesBox(l, o.notes, true, () => { picked.delete(l.lpo_id); load(); }),
      h('div.rv-acts',
        h('button.btn', { type: 'button', title: t('lpo_approve_sign_help'), onclick: (e) => decide(o, true, true, e.target) }, t('lpo_approve_sign')),
        h('button.btn.secondary', { type: 'button', title: t('lpo_ok_nosign_help'), onclick: (e) => decide(o, true, false, e.target) }, t('lpo_ok_nosign')),
        h('button.btn.danger', { type: 'button', onclick: (e) => decide(o, false, false, e.target) }, t('lpo_reject')),
        h('button.btn.secondary', { type: 'button', onclick: () => preview(l, o.lines) }, t('lpo_preview')))];
  }

  const foot = h('div.rv-foot');
  function drawFoot() {
    const sel = d.orders.filter((o) => picked.has(o.lpo.lpo_id));
    foot.replaceChildren(h('span', sel.length ? t('rv_selected', { n: sel.length, total: money(sum(sel)) + ' QR' }) : t('rv_pick')),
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
      h('h3', t('rv_stops')), stops(),
      h('h3', t('rv_what')), itemsTable(),
      h('h3', t('rv_whom')), suppliersTable(),
      h('h3', t('rv_decide')), h('table.rv-t.rv-dec', h('tbody', d.orders.map(order))), foot,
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
      await call('lpo.decide', { lpo_id: o.lpo.lpo_id, approve, note, sign, submitted_at: o.lpo.submitted_at });
      toast(t(approve ? 'lpo_approved_msg' : 'lpo_rejected_msg'), 'ok');
    } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { btn.disabled = false; return; }
    }
    after();
  }

  async function many(sel, sign, btn) {
    const warned = sel.filter((o) => o.attention).length;
    const go = await dialog((close) => [
      h('h3', t(sign ? 'rv_sign_many' : 'rv_ok_many')),
      h('p', t('rv_many_confirm', { n: sel.length, total: money(sum(sel)) + ' QR' })),
      h('p.muted', t(sign ? 'rv_many_sign' : 'rv_many_nosign')),
      warned ? h('p.err-text', t('rv_many_warn', { n: warned })) : null,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
        h('button.btn', { type: 'button', onclick: () => close(true) }, t(sign ? 'lpo_approve_sign' : 'lpo_ok_nosign')))]);
    if (!go) return;
    btn.disabled = true;
    try {
      const r = await call('lpo.approveMany', { sign, orders: sel.map((o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at })) });
      toast([t('rv_many_done', { n: r.done.length }), r.skipped.length ? t('rv_many_skipped', { n: 'LPO ' + r.skipped.join(', ') }) : ''].filter(Boolean).join(' · '), r.skipped.length ? 'err' : 'ok');
    } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { btn.disabled = false; return; }
    }
    after();
  }

  await load(true);
}

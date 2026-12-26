// «متابعة الأوامر» (server/LpoTrack.gs): every LPO sent, with what came of it, what did not and what was refused. One row per
// order; its items show when it is pressed. Purchasing puts another state by hand, on one order or several: a mark only,
// the stock does not change.
import { call } from '../api.js';
import { Data } from '../data.js';
import { t, errText, fmtDateTime } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog } from '../ui.js';
import { field } from '../components.js';
import { writtenName, daysText } from './lporeview.js';

const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const partyName = (id) => (Data.parties.get(id) || {}).name || id || '';
const userName = (id) => (Data.userNames || {})[id] || '';
const when = (at) => fmtDateTime(new Date(at + '+03:00'));
const PILL = { submitted: 'soon', none: 'soon', partial: 'st-chilled', received: 'in', closed: 'out', cancelled: 'out', refused: 'low', rejected: 'low' };
// the tabs, and the states each one holds; an approved order with an item the manager refused is also under «refused»
const TABS = {
  all: () => true,
  late: (o) => o.late > 0,
  none: (o) => o.state === 'none',
  partial: (o) => o.state === 'partial',
  received: (o) => o.state === 'received',
  off: (o) => o.state === 'closed' || o.state === 'cancelled',
  refused: (o) => o.state === 'rejected' || o.state === 'refused' || o.refused.length > 0,
  submitted: (o) => o.state === 'submitted',
};
const STATES = ['received', 'refused', 'cancelled', 'open'];
/** Received in full by its receipts: there is nothing to put by hand. */
const full = (o) => o.lines.length > 0 && o.lines.every((x) => x.left === 0);
const done = (o) => o.lines.filter((x) => x.left === 0).length;

let tab = 'all';

export function renderTrack(root, isOpen) {
  const canSet = Data.can('lpo.setTrack');
  const can = (o) => canSet && o.status === 'approved' && !full(o);
  let orders = null;
  const open = new Set(), picked = new Set();
  const tabs = h('div.tabs'), body = h('tbody'), foot = h('div.rv-foot');
  const find = trackFilled(h('input.input#lt-find', { type: 'search', placeholder: t('lt_find'), 'aria-label': t('lt_find') }));
  find.addEventListener('input', () => draw());

  async function load() {
    try { orders = (await call('lpo.track')).orders; }
    catch (e) { if (isOpen()) { toast(errText(e), 'err'); if (!orders) body.replaceChildren(h('tr', h('td.empty', { colspan: 5 }, errText(e)))); } return; }
    if (!isOpen()) return;
    [...picked].forEach((id) => { const o = orders.find((x) => x.lpo_id === id); if (!o || !can(o)) picked.delete(id); });
    draw();
  }

  const matches = (o, q) => !q || [o.lpo_no, partyName(o.party_id), ...o.lines.map((x) => x.description + ' ' + x.item_text + ' ' + ((Data.items.get(x.item_id) || {}).name_ar || ''))]
    .some((s) => String(s || '').toLowerCase().includes(q));

  function draw() {
    if (!orders) return;
    const q = find.value.trim().toLowerCase();
    const found = orders.filter((o) => matches(o, q)), rows = found.filter(TABS[tab]);
    tabs.replaceChildren(...Object.keys(TABS).map((k) => h('button', { type: 'button', class: tab === k ? 'on' : '', onclick: () => { tab = k; picked.clear(); draw(); } },
      t('lt_t_' + k) + ' ', h('bdi.num', String(found.filter(TABS[k]).length)))));
    body.replaceChildren(...(rows.length ? rows.flatMap(rowOf) : [h('tr', h('td.empty', { colspan: 5 }, t('lpo_none')))]));
    drawFoot();
  }

  function rowOf(o) {
    const on = open.has(o.lpo_id);
    const flip = () => { if (on) open.delete(o.lpo_id); else open.add(o.lpo_id); draw(); };
    const tick = can(o) ? h('input', { type: 'checkbox', checked: picked.has(o.lpo_id), 'aria-label': 'LPO ' + o.lpo_no,
      onclick: (e) => e.stopPropagation(), onchange: (e) => { if (e.target.checked) picked.add(o.lpo_id); else picked.delete(o.lpo_id); drawFoot(); } }) : null;
    const row = h('tr.click', { class: on ? 'rv-on' : '', onclick: flip },
      canSet ? h('td.rv-check', { onclick: (e) => e.stopPropagation() }, tick) : null,
      h('td.rv-no', h('button.link', { type: 'button', 'aria-expanded': String(on) }, (on ? '▾ ' : '◂ ') + o.lpo_no), h('small.muted.lt-sub', fmtDate(o.date))),
      h('td', h('bdi', partyName(o.party_id)), h('small.muted.lt-sub', h('bdi.num', money(o.total) + ' QR'))),
      h('td', pill(o),
        o.late ? h('small.lt-sub.err-text', t('lt_late_for', { d: daysText(o.late) })) : null,
        o.status === 'approved' && o.state !== 'received' && done(o) ? h('small.muted.lt-sub', t('lt_items', { a: done(o), b: o.lines.length })) : null,
        o.refused.length ? h('small.lt-sub.err-text', t('lt_refused_n', { n: o.refused.length })) : null,
        o.track ? h('small.muted.lt-sub', t('lt_by_hand')) : null));
    return on ? [row, h('tr.rv-detail', h('td', { colspan: canSet ? 4 : 3 }, detailOf(o)))] : [row];
  }

  const pill = (o) => h('span', { class: 'pill ' + PILL[o.state] }, t('lt_s_' + o.state));

  function detailOf(o) {
    const app = o.status === 'approved';
    const said = (label, by, at, note) => h('div', h('b', label), by ? [' · ', h('bdi', userName(by))] : null, at ? [' · ', h('bdi', when(at))] : null, note ? [' · ', h('bdi', note)] : null);
    return h('div',
      h('div.lt-facts',
        o.delivery_date ? h('div', t('lpo_delivery') + ': ', h('bdi', fmtDate(o.delivery_date))) : null,
        o.status !== 'submitted' && o.decided_by ? said(t(app ? 'lpo_approved_by' : 'lpo_rejected_by'), o.decided_by, o.decided_at, app ? '' : o.decision_note) : null,
        app && o.closed_at ? said(t('lt_closed_by'), o.closed_by, o.closed_at) : null,
        app && o.track_at ? said(t('lt_set_by', { s: t(o.track ? 'lt_s_' + o.track : 'lt_opened') }), o.track_by, o.track_at, o.track_note) : null),
      h('table.rv-lines.lt-lines', h('thead', h('tr', h('th', t('item')), h('th', t('lpo_ordered')), app ? [h('th', t('lt_got')), h('th', t('lt_left'))] : null)),
        h('tbody', o.lines.map((x) => h('tr',
          h('td.rv-name', x.item_id ? h('bdi', x.description) : writtenName(x),
            app && x.got === '' ? h('small', t(x.item_id ? 'lt_no_unit' : 'lt_no_item')) : null,
            x.loose ? h('small.warn', t('lt_loose', { q: fmtNum(x.loose.qty) + ' ' + x.unit, d: fmtDate(x.loose.date) }), x.loose.doc_no ? [' · ', h('bdi', x.loose.doc_no)] : null) : null),
          h('td', { 'data-l': t('lpo_ordered') }, h('bdi.num', fmtNum(x.qty) + ' ' + x.unit)),
          app ? [h('td', { 'data-l': t('lt_got') }, x.got === '' ? '—' : h('bdi.num', fmtNum(x.got))),
            h('td', { 'data-l': t('lt_left') }, x.left === '' ? '—' : x.left > 0 ? h('b.num', fmtNum(x.left)) : h('span.lt-ok', '✓'))] : null)),
        o.refused.map((x) => h('tr.rv-off', h('td.rv-name', { colspan: 4 }, h('bdi', x.item), ' ', h('span.pill.low', t('lt_mgr_refused')), x.note ? h('small', h('bdi', x.note)) : null))))),
      can(o) ? h('div.rv-acts', h('button.btn.secondary', { type: 'button', onclick: () => change([o]) }, t('lt_change'))) : null);
  }

  function drawFoot() {
    const sel = orders.filter((o) => picked.has(o.lpo_id));
    foot.hidden = !sel.length;
    foot.replaceChildren(h('span', t('lt_picked', { n: sel.length })),
      h('button.btn.secondary', { type: 'button', onclick: () => { picked.clear(); draw(); } }, t('lt_unpick')),
      h('button.btn', { type: 'button', onclick: () => change(sel) }, t('lt_change')));
  }

  /** Another state for one order or several, with a word (needed when the goods were refused or will not come). */
  async function change(sel) {
    const ok = await dialog((close) => {
      const pick = h('div.rv-ways', STATES.map((s) => h('label', h('input', { type: 'radio', name: 'lt-state', value: s }), h('span', h('b', t('lt_c_' + s)), ' ', h('small.muted', t('lt_c_' + s + '_help'))))));
      const note = trackFilled(h('input.input#lt-note', { maxlength: 300 }));
      const btn = h('button.btn', { type: 'button' }, t('save'));
      btn.addEventListener('click', async () => {
        const on = pick.querySelector('input:checked'), text = note.value.trim();
        if (!on) { flash(pick); return; }
        if (!text && (on.value === 'refused' || on.value === 'cancelled')) { flash(note); note.focus(); toast(t('err.reason_required'), 'err'); return; }
        btn.disabled = true;
        try { await call('lpo.setTrack', { orders: sel.map((o) => ({ lpo_id: o.lpo_id, stamp: o.stamp })), state: on.value, note: text }); close(true); }
        catch (e) { toast(errText(e), 'err'); btn.disabled = false; if (e && e.code === 'lpo_changed') close(false); }
      });
      return [h('h3', t('lt_change')), h('p', h('bdi', sel.map((o) => 'LPO ' + o.lpo_no).join('، '))), pick, field(t('note'), note), h('small.muted', t('lt_no_stock')),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), btn)];
    });
    if (ok === undefined || ok === null) return;
    if (ok) { toast(t('saved'), 'ok'); picked.clear(); Data.refresh().catch(() => { /* the receiving list follows at the next check */ }); }
    await load();
  }

  body.replaceChildren(h('tr', h('td.empty', { colspan: 5 }, '…')));
  foot.hidden = true;
  root.replaceChildren(h('div.card.lt', h('h2', t('lt_title')), h('div.lt-top', tabs, find),
    h('table.rv-t', h('thead', h('tr', canSet ? h('th.rv-check') : null, h('th', 'LPO'), h('th', t('supplier')), h('th', t('lt_state')))), body), foot));
  load();
}

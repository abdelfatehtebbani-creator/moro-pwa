// «سجل الأوامر» (server/LpoLog.gs): where every purchase order is now and since when; pressed, every step of it: when, who,
// what, and the state after it.
import { call } from '../api.js';
import { Data } from '../data.js';
import { t, errText } from '../i18n.js';
import { h, toast, fmtNum, fmtDate, trackFilled } from '../ui.js';
import { daysText } from './lporeview.js';

const ar = () => document.documentElement.lang === 'ar';
const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const userName = (id) => (Data.userNames || {})[id] || id || '';
const PILL = { draft: 'out', submitted: 'soon', asked: 'low', rejected: 'low', deleted: 'out', approved: 'in', none: 'in', partial: 'st-chilled', received: 'in', closed: 'out', cancelled: 'out', refused: 'low' };
const OWN = ['draft', 'asked', 'deleted', 'approved', 'none'];      // the others are named as in «متابعة الأوامر»
const pill = (s) => h('span', { class: 'pill ' + (PILL[s] || 'out') }, t((OWN.includes(s) ? 'lh_s_' : 'lt_s_') + s));
const TABS = { all: () => true, manager: (o) => o.at === 'manager', purchasing: (o) => o.at === 'purchasing', store: (o) => o.at === 'store', done: (o) => !o.at };
const timeOf = (at) => new Date((at.length === 10 ? at + 'T00:00:00' : at) + '+03:00');

/** How long ago or how long it took: «ساعتين», «3 أيام» / «2 hours». */
function spanText(from, to) {
  const hours = Math.floor((to - from) / 36e5), days = Math.floor(hours / 24);
  if (!ar()) return hours < 1 ? 'under an hour' : hours < 24 ? hours + (hours === 1 ? ' hour' : ' hours') : daysText(days);
  const m = hours % 100;
  return hours < 1 ? 'أقل من ساعة' : hours >= 24 ? (days === 2 ? 'يومين' : daysText(days)) : hours === 1 ? 'ساعة واحدة' : hours === 2 ? 'ساعتين' : hours + (m >= 3 && m <= 10 ? ' ساعات' : ' ساعة');
}

let tab = 'all';

/** first: the order opened at once ('' for none). */
export function renderHistory(root, { isOpen, first }) {
  let orders = null, names = {};
  let open = first || '';
  if (first) tab = 'all';
  const steps = {};      // {lpo_id: its steps, read when it is opened}
  const tabs = h('div.tabs'), body = h('tbody', h('tr', h('td.empty', { colspan: 5 }, '…')));
  const find = trackFilled(h('input.input#lh-find', { type: 'search', placeholder: t('lt_find'), 'aria-label': t('lt_find') }));
  find.addEventListener('input', () => draw());
  const party = (id) => (Data.parties.get(id) || {}).name || names[id] || id || '';
  const matches = (o, q) => !q || [o.lpo_no, party(o.party_id), o.items].some((s) => String(s || '').toLowerCase().includes(q));

  async function load() {
    try { const r = await call('lpo.history'); orders = r.orders; names = r.party_names || {}; } catch (e) {
      if (isOpen()) { toast(errText(e), 'err'); body.replaceChildren(h('tr', h('td.empty', { colspan: 5 }, errText(e)))); }
      return;
    }
    if (!isOpen()) return;
    draw();
    if (open) read(open).then(() => { const el = body.querySelector('.rv-on'); if (el) el.scrollIntoView({ block: 'center' }); });
  }
  async function read(id) {
    try { steps[id] = (await call('lpo.history', { lpo_id: id })).steps; } catch (e) { toast(errText(e), 'err'); if (open === id) open = ''; }
    if (isOpen()) draw();
  }

  function draw() {
    if (!orders) return;
    const q = find.value.trim().toLowerCase(), found = orders.filter((o) => matches(o, q)), rows = found.filter(TABS[tab]);
    tabs.replaceChildren(...Object.keys(TABS).map((k) => h('button', { type: 'button', class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(); } },
      t('lh_t_' + k) + ' ', h('bdi.num', String(found.filter(TABS[k]).length)))));
    body.replaceChildren(...(rows.length ? rows.flatMap(rowOf) : [h('tr', h('td.empty', { colspan: 5 }, t('lpo_none')))]));
  }

  function rowOf(o) {
    const on = open === o.lpo_id, since = o.since ? spanText(timeOf(o.since), new Date()) : '';
    const flip = () => { open = on ? '' : o.lpo_id; draw(); if (open) read(open); };
    const who = o.at ? t('lh_at_' + o.at) : '';
    return [h('tr.click', { class: on ? 'rv-on' : '', onclick: flip },
      h('td.rv-no', h('button.link', { type: 'button', 'aria-expanded': String(on) }, (on ? '▾ ' : ar() ? '◂ ' : '▸ ') + (o.lpo_no || t('lh_s_draft'))), h('small.muted.lt-sub', h('bdi', fmtDate(o.date)))),
      h('td', h('bdi', party(o.party_id)), h('small.muted.lt-sub', h('bdi.num', money(o.total) + ' QR'))),
      h('td', pill(o.state), h('small.muted.rv-narrow', [who, since].filter(Boolean).join(' · '))),
      h('td.rv-wide', who), h('td.rv-wide.muted', since)),
    on ? h('tr.rv-detail', h('td', { colspan: 5 }, steps[o.lpo_id] ? timeline(steps[o.lpo_id]) : h('p.muted', '…'))) : null].filter(Boolean);
  }

  function timeline(list) {
    if (!list.length) return h('p.muted', t('lh_none'));
    return h('div', h('div.lh-ev.head', ['lh_when', 'lh_by', 'lh_did', 'lh_after'].map((k) => h('div', t(k)))), list.map((e) => {
      const at = timeOf(e.at), said = words(e);
      return h('div.lh-ev', h('div', h('bdi', fmtDate(e.at)), e.at.length > 10 ? h('small', h('bdi', e.at.slice(11, 16))) : null), h('div', h('bdi', userName(e.by))),
        h('div.lh-did', said[0], said[1].filter(Boolean).map((x) => h('small', x)), e.since && e.since < e.at ? h('small', t('lh_took', { d: spanText(timeOf(e.since), at) })) : null), h('div.lh-state', pill(e.state)));
    }));
  }

  const quote = (s) => (s ? ['«', h('bdi', s), '»'] : null);
  const item = (e) => h('bdi.rv-nm', e.item);
  const fromTo = (a, b, unit) => h('bdi', t('lh_from_to', { a: fmtNum(a), b: fmtNum(b) }) + (unit ? ' ' + unit : ''));
  /** What the writer changed, one line each. */
  const change = (c) => (c.kind === 'qty' || c.kind === 'price' ? [t('lh_' + c.kind) + ' ', item(c), ': ', fromTo(c.a, c.b, c.kind === 'qty' ? c.unit : '')]
    : c.kind === 'added' || c.kind === 'removed' ? [t('lh_f_' + c.kind) + ' ', item(c), ' ', h('bdi', fmtNum(c.kind === 'added' ? c.b : c.a) + ' ' + c.unit)]
    : c.kind === 'edited' || c.kind === 'supplier' ? [t('lh_f_' + c.kind) + ' ', item(c), ' ', t('rv_n_was') + ' ', h('bdi', c.note)] : null);
  function changes(list) {
    const out = (list || []).map(change).filter(Boolean);
    return (list || []).length > out.length ? out.concat([t('lh_f_head')]) : out;
  }
  const size = (e) => (e.items || e.total ? [e.items ? t('lh_n_items', { n: e.items }) : '', e.items && e.total ? ' · ' : '', e.total ? h('bdi', money(e.total) + ' QR') : ''] : null);

  /** [what was done, [more about it, one line each]] */
  function words(e) {
    const b = (k, ...more) => h('div', h('b', t('lh_w_' + (k || e.what))), more.length ? [' ', more] : null);
    switch (e.what) {
      case 'answered': case 'edited': return [b(), [...changes(e.changes), quote(e.note), size(e)]];
      case 'asked': return [e.item ? b('asked_item', item(e)) : b(), [quote(e.note)]];
      case 'item_off': case 'item_back': return [b('', item(e)), [quote(e.note)]];
      case 'item_qty': return [b('', item(e)), [fromTo(e.a, e.b, e.unit), quote(e.note)]];
      case 'split': case 'moved': return [b('', h('bdi', 'LPO ' + e.note)), [e.item ? item(e) : null]];
      case 'approved': return [b(e.signed ? 'approved_sign' : 'approved'), [size(e)]];
      case 'to_supplier': return [b('', e.how ? t('lh_how_' + e.how) : ''), []];
      case 'received': return [b('', e.got.map((x, i) => [i ? '، ' : '', h('bdi', x.item + ' ' + fmtNum(x.qty) + ' ' + x.unit)])), [e.doc_no ? t('lh_doc', { n: e.doc_no }) : null, e.left && e.left.length ? [t('lh_left') + ' ', h('bdi', e.left.join('، '))] : null]];
      case 'marked': return [b('', '«' + t(e.mark === 'open' ? 'lt_opened' : 'lt_s_' + e.mark) + '»'), [quote(e.note)]];
      case 'item_new': case 'item_linked': return [b('', item(e)), []];
      default: return [b(), [quote(e.note), size(e)]];
    }
  }

  root.replaceChildren(h('div.card.lt', h('h2', t('lh_title')), h('div.lt-top', tabs, find),
    h('table.rv-t', h('thead', h('tr', h('th', t('lh_order')), h('th', t('supplier')), h('th', t('lh_now')), h('th.rv-wide', t('lh_who')), h('th.rv-wide', t('lh_since')))), body)));
  load();
}

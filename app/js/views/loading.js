// The loading list (route loading): the distribution helpers load the shops' orders for the drivers.
// The approved orders of a delivery day, read only: in total by item (opened for its shops) and in detail
// by shop. A helper notes an item or a shop (the distribution manager answers or closes the note) and
// marks a shop "loaded". Both lists print.
import { call } from '../api.js';
import { Data } from '../data.js';
import { t, errText, getLang } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog } from '../ui.js';
import { newId } from '../components.js';

let view = 'item';      // 'item' | 'shop'
let day = '';
let timer = null;

// the store or the department a line comes from: a final product by the department that makes it, any
// other item by its store; the shop's own descriptions (special orders) on their own
const deptShort = (n) => { const m = /^\s*section\s*\(([^)]+)\)\s*(.+)$/i.exec(String(n || '')); return m ? (getLang() === 'ar' ? m[1] : m[2]).trim() : String(n || ''); };
function groupOf(l) {
  if (!l.item_id) return { k: '9', label: t('special') };
  const it = Data.items.get(l.item_id) || {};
  const st = Data.storeOf(it);
  if (st === 'FINAL' && it.dept) { const p = Data.parties.get(it.dept); const n = deptShort(p ? p.name : it.dept); return { k: '1|' + n, label: n }; }
  return { k: '2|' + st, label: t('store_' + st) };
}
/** Rows of a table split by store / department: a heading row before each group. */
function grouped(list, cols, row) {
  const out = [];
  let last = null;
  list.forEach((x) => { if (x.group.k !== last) { last = x.group.k; out.push(h('tr.ld-group', h('td', { colspan: cols }, x.group.label))); } out.push(...[].concat(row(x))); });
  return out;
}
const byGroup = (a, b) => a.group.k.localeCompare(b.group.k);

export async function render(root) {
  root.replaceChildren(h('div.card', h('p.muted', t('loading'))));
  let res;
  try { res = await call('loading.list', { day }); } catch (e) { root.replaceChildren(h('div.card', h('p.empty', errText(e)))); return; }
  day = res.day;
  // the quantities in the unit the storekeeper set for each item (BOX = 12 PC); the server sends the base unit
  res.shops.forEach((s) => s.lines.forEach((l) => { if (l.item_id) { const it = Data.items.get(l.item_id); if (it) [l.qty, l.unit] = Data.inStoreUnit(it, l.qty); } }));
  const can = res.can || {};
  const itemName = (l) => (l.item_id ? Data.nameOf(Data.items.get(l.item_id) || { name: l.item_id }) : l.description);
  const key = (l) => l.item_id || 'D:' + l.description + '|' + l.unit;
  const notesOf = (kind, ref) => res.notes.filter((n) => n.kind === kind && n.ref === ref);
  const openNotes = res.notes.filter((n) => n.status === 'open');

  // the items in total: each item's quantity over the shops, and how it is shared between them
  const items = {};
  res.shops.forEach((s) => s.lines.forEach((l) => {
    const k = key(l);
    const it = items[k] || (items[k] = { key: k, item_id: l.item_id, name: itemName(l), unit: l.unit, qty: 0, shops: [], group: groupOf(l) });
    it.qty += l.qty;
    const sh = it.shops.find((x) => x.shop === s.shop_party_id);
    if (sh) sh.qty += l.qty; else it.shops.push({ shop: s.shop_party_id, name: s.shop_name, qty: l.qty });
  }));
  const itemList = Object.values(items).sort((a, b) => byGroup(a, b) || a.name.localeCompare(b.name));
  res.shops.forEach((s) => { s.lines.forEach((l) => { l.group = groupOf(l); l.name = itemName(l); }); s.lines.sort((a, b) => byGroup(a, b) || a.name.localeCompare(b.name)); });

  const reload = () => render(root);
  const write = async (kind, ref, label) => {
    const text = trackFilled(h('textarea.input', { rows: 3, maxlength: 500 }));
    const v = await dialog((close) => [h('h3', t('ld_note_on', { x: label })), text,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
        h('button.btn', { type: 'button', onclick: () => (text.value.trim() ? close(text.value.trim()) : flash(text)) }, t('save')))]);
    if (!v) return;
    try { await call('loading.note', { day, kind, ref, text: v, client_id: newId() }); toast(t('saved'), 'ok'); reload(); } catch (e) { toast(errText(e), 'err'); }
  };
  const noteBtn = (kind, ref, label) => (can.note ? h('button.link.small.ld-nbtn', { type: 'button', title: t('ld_note'), 'aria-label': t('ld_note'), onclick: (e) => { e.stopPropagation(); write(kind, ref, label); } }, '✎') : null);
  const noteLine = (n) => h('div.ld-note' + (n.status === 'open' ? '.open' : ''),
    h('div', h('b', h('bdi', n.by)), ' ', h('small.muted', String(n.at).replace('T', ' ').slice(11, 16)), ' · ', h('span', n.text)),
    n.reply ? h('div.ld-reply', '↳ ', h('b', h('bdi', n.reply_by)), ': ', n.reply) : null,
    n.status === 'closed' ? h('small.pill.in', t('ld_closed')) : null,
    can.reply && n.status === 'open' ? replyBox(n) : null);
  function replyBox(n) {
    const r = h('input.input.small', { placeholder: t('ld_reply') });
    const send = async (close) => {
      if (!close && !r.value.trim()) return flash(r);
      try { await call('loading.reply', { note_id: n.note_id, reply: r.value.trim(), close }); toast(t('saved'), 'ok'); reload(); } catch (e) { toast(errText(e), 'err'); }
    };
    return h('div.ld-reply-box', r, h('button.btn.small', { type: 'button', onclick: () => send(false) }, t('ld_send')),
      h('button.btn.secondary.small', { type: 'button', onclick: () => send(true) }, t('ld_close')));
  }
  const notesBlock = (kind, ref) => { const list = notesOf(kind, ref); return list.length ? h('div.ld-notes', list.map(noteLine)) : null; };

  // the day and the view
  const daySel = h('select.input.ld-day', (res.days.length ? res.days : [day]).map((d) => h('option', { value: d, selected: d === day }, fmtDate(d))));
  daySel.addEventListener('change', () => { day = daySel.value; reload(); });
  const tabs = h('div.tabs', ['item', 'shop'].map((k) => h('button', { type: 'button', class: k === view ? 'on' : '', onclick: () => { view = k; reload(); } }, t('ld_by_' + k))));
  const loadedCount = res.shops.filter((s) => s.mark).length;
  const head = h('div.ld-head', daySel, tabs,
    h('span.muted', t('ld_count', { s: res.shops.length, o: res.shops.reduce((n, s) => n + s.orders.length, 0), l: loadedCount })),
    h('button.btn.secondary.small', { type: 'button', onclick: () => print(res, itemList) }, '🖨 ' + t('print')));

  // the open notes at the top, for the distribution manager
  const openBox = can.reply && openNotes.length ? h('details.fold.home-group', { open: true },
    h('summary', h('b', t('ld_open_notes')), ' ', h('span.badge', String(openNotes.length))),
    ...openNotes.map((n) => h('div', h('small.muted', n.kind === 'shop' ? ((Data.parties.get(n.ref) || {}).name || n.ref) : itemName({ item_id: n.ref, description: n.ref })), noteLine(n)))) : null;

  let body;
  if (!res.shops.length) body = h('p.empty', t('ld_none'));
  else if (view === 'item') {
    body = h('div.table-wrap', h('table.ld-items', h('thead', h('tr', h('th', t('item')), h('th.num', t('qty')), h('th.num', t('ld_shops')), h('th', ''))),
      h('tbody', ...grouped(itemList, 4, (it) => {
        const detail = h('tr.ld-detail', { hidden: true }, h('td', { colspan: 4 },
          h('table.ld-sub', h('tbody', it.shops.map((s) => h('tr', h('td', h('bdi', s.name)), h('td.num', fmtNum(s.qty) + ' ' + it.unit))))), notesBlock('item', it.item_id || it.key)));
        const hasNotes = notesOf('item', it.item_id || it.key).length;
        const row = h('tr.click', { onclick: () => { detail.hidden = !detail.hidden; } },
          h('td.wrap', h('bdi', it.name), hasNotes ? h('span.badge.ld-nb', '✎ ' + hasNotes) : null), h('td.num.nowrap', h('b', fmtNum(it.qty)), ' ', h('small', it.unit)),
          h('td.num', String(it.shops.length)), h('td', noteBtn('item', it.item_id || it.key, it.name)));
        return [row, detail];
      }))));
  } else {
    body = h('div.ld-shops', res.shops.map((s) => {
      const mark = can.mark ? h('label.check.ld-mark', h('input', { type: 'checkbox', checked: !!s.mark, onchange: async (e) => {
        const on = e.currentTarget.checked;
        try { await call('loading.mark', { day, shop: s.shop_party_id, on }); toast(t('saved'), 'ok'); reload(); } catch (err) { e.currentTarget.checked = !on; toast(errText(err), 'err'); }
      } }), ' ', t('ld_loaded')) : null;
      return h('div.req-card.ld-shop' + (s.mark ? '.done' : ''),
        h('div.card-head', h('b', h('bdi', s.shop_name)), h('small.muted', s.orders.map((o) => o.order_no).join(' · ')),
          s.mark ? h('span.pill.in', '✓ ' + t('ld_loaded_by', { n: s.mark.by, at: String(s.mark.at).replace('T', ' ').slice(11, 16) })) : null,
          h('span.spacer'), mark, noteBtn('shop', s.shop_party_id, s.shop_name)),
        h('div.table-wrap', h('table', h('tbody', grouped(s.lines, 3, (l) => h('tr', h('td.wrap', h('bdi', l.name)), h('td.num.nowrap', h('b', fmtNum(l.qty)), ' ', h('small', l.unit)),
          h('td', l.prepared ? '' : h('small.pill.soon', t('ld_preparing')))))))),
        notesBlock('shop', s.shop_party_id));
    }));
  }
  root.replaceChildren(h('div.card', h('div.card-head', h('h2', t('loading_list'))), head, openBox, body));
  // the list follows the orders as they are approved and the notes as they come
  clearTimeout(timer);
  timer = setTimeout(() => { if (document.body.contains(root) && !document.querySelector('.dialog-back') && !root.querySelector('.ld-reply-box input:focus')) reload(); }, 60000);
}

function print(res, itemList) {
  const nm = (l) => (l.item_id ? Data.nameOf(Data.items.get(l.item_id) || { name: l.item_id }) : l.description);
  const title = t('loading_list') + ' – ' + fmtDate(res.day);
  const parts = view === 'item'
    ? [h('table.pr-table', h('thead', h('tr', h('th', t('item')), h('th', t('qty')), h('th', t('unit')), h('th', t('ld_shops')))),
      h('tbody', grouped(itemList, 4, (it) => h('tr', h('td', it.name, h('div', { style: 'font-size:8pt;color:#555' }, it.shops.map((s) => s.name + ': ' + fmtNum(s.qty)).join(' · '))),
        h('td.num', fmtNum(it.qty)), h('td', it.unit), h('td.num', String(it.shops.length))))))]
    : res.shops.map((s) => h('div', { style: 'break-inside: avoid; margin-bottom: 10pt' }, h('h4', { style: 'margin: 6pt 0 3pt' }, s.shop_name, ' ', h('small', s.orders.map((o) => o.order_no).join(' · '))),
      h('table.pr-table', h('thead', h('tr', h('th', t('item')), h('th', t('qty')), h('th', t('unit')), h('th', '✓'))),
        h('tbody', grouped(s.lines, 4, (l) => h('tr', h('td', nm(l)), h('td.num', fmtNum(l.qty)), h('td', l.unit), h('td', '')))))));
  const area = h('div#print-area', { dir: document.documentElement.dir || 'rtl' }, h('div.pr-company', 'ALAKER SWEETS'), h('div.pr-title', title),
    h('div.pr-meta', h('b', t('ld_by_' + view)), h('span', new Date().toLocaleString('en-GB'))), ...parts);
  document.body.append(area);
  const done = () => { area.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

export function dispose() { clearTimeout(timer); }

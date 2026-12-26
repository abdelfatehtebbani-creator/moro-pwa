// Shop orders (from the cashiers' system, Masar): each storekeeper sees the lines of their own
// stores, prepares them and hands them to distribution, or marks what cannot be supplied.
// The purchasing officer also sees the shortages of every store and the special purchase requests.
import { call } from '../api.js';
import { Data, STORES } from '../data.js';
import { Outbox } from '../outbox.js';
import { t, errText } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog } from '../ui.js';
import { combo, field, storePill, newId, unitSwitch } from '../components.js';
import { photoButton } from '../photos.js';
import { awake } from '../activity.js';

let tab = 'open';
let sfView = 'open';       // the shortfalls followed by purchasing: open or closed
let sfGroup = 'order';     // … one card per shortage, or one per item with its total (the user's request 2026-12-20)
let sfWho = '';            // … only this shop or dept
let opened = false;        // the first time: purchasing with only shortfalls waiting opens on them
let group = '';            // the department or store tab
let cleanup = null;
// the last lines of each tab: shown at once when the screen opens, then checked against the server
const last = {};

export async function render(root) {
  if (cleanup) cleanup();
  const tabs = h('div.tabs');
  const body = h('div');
  const names = { open: t('shop_open'), shortage: t('shop_shortage'), special: t('special_requests'), done: t('shop_done') };
  const may = { shortage: 'shop.shortage', special: 'special.list' };
  if (may[tab] && !Data.can(may[tab])) tab = 'open';
  if (!opened) {
    opened = true;
    const b = Data.boot || {};
    if (tab === 'open' && Data.can('shortfall.buy') && Number(b.shortfalls_open) > 0 && !(Number(b.shop_todo) > 0)) tab = 'shortage';
  }
  Object.keys(names).filter((k) => !may[k] || Data.can(may[k])).forEach((k) =>
    tabs.append(h('button', { type: 'button', class: k === tab ? 'on' : '', onclick: () => { tab = k; render(root); } }, names[k])));
  root.replaceChildren(h('div.card', h('div.card-head', h('h2', t('shoporders')), tabs), body));

  // quantities typed and not yet sent stay as they were through a refresh; the screen is drawn again only when
  // the lines changed, and where it was scrolled to stays
  const toBuy = (l) => l.special && l.dept === 'PURCHASE';
  const draw = (got) => {
    const typed = new Map([...body.querySelectorAll('input[data-key]')].filter((x) => x.value !== x.defaultValue).map((x) => [x.dataset.key, x.value]));
    // the unit picked beside a quantity stays too (put back first: it converts the box, then the typed value)
    const units = new Map([...body.querySelectorAll('select[data-key]')].map((x) => [x.dataset.key, x.value]));
    const y = window.scrollY;
    if (tab === 'special') drawSpecial(got.reqs, got.open.filter(toBuy));
    else if (tab === 'shortage') drawShortage(got);
    else drawLines(got.lines.filter((l) => tab !== 'open' || !toBuy(l)));
    body.querySelectorAll('select[data-key]').forEach((x) => { if (units.has(x.dataset.key) && x.value !== units.get(x.dataset.key)) { x.value = units.get(x.dataset.key); x.dispatchEvent(new Event('change')); } });
    body.querySelectorAll('input[data-key]').forEach((x) => { if (typed.has(x.dataset.key)) { x.value = typed.get(x.dataset.key); x.dispatchEvent(new Event('input')); } });
    window.scrollTo(0, y);
  };
  let shown = '';
  const keyOf = () => (tab === 'shortage' ? 'shortage:' + sfView : tab);
  const load = async (quiet) => {
    const key = keyOf();
    // what was there last time, at once (the server is asked meanwhile)
    if (quiet !== true) { if (last[key]) { shown = JSON.stringify(last[key]); draw(last[key]); } else body.replaceChildren(h('p.empty', '…')); }
    try {
      const got = tab === 'special'
        ? await Promise.all([call('special.list', { status: 'pending' }), call('shop.list', { status: 'open', native: true })]).then(([reqs, open]) => ({ reqs, open }))
        : tab === 'shortage' && Data.can('shortfall.list')
          ? await Promise.all([call('shortfall.list', { status: sfView }), call('shortfall.suggest', {})]).then(([sf, sug]) => ({ sf, sug }))
          : { lines: await call('shop.list', { status: tab, native: true }) };
      if (key !== keyOf()) return;
      last[key] = got;
      const now = JSON.stringify(got);
      if (now === shown) return;                 // nothing changed: the screen stays as it is
      shown = now;
      draw(got);
    } catch (e) { if (!last[key]) body.replaceChildren(h('p.empty', errText(e))); }
  };
  // a save sent and the data refreshed after it come one after the other: one reload for both
  let soon = null;
  const reloadSoon = () => { clearTimeout(soon); soon = setTimeout(() => load(true), 800); };

  const shopName = (id) => (Data.parties.get(id) || {}).name || id;
  const itemOf = (id) => Data.items.get(id) || { name: id, unit: '' };
  // the quantities in the unit the storekeeper set for the item (its store unit: BOX = 12 PC); the server keeps the base unit
  const r6 = (n) => Math.round(n * 1e6) / 1e6;
  const suOf = (l) => {
    const it = !l.special && l.item_id ? Data.items.get(l.item_id) : null;
    // the unit distribution picked for the order's line, else the item's store unit
    const fs = it && l.show_unit ? Data.factorOf(it, l.show_unit) : null;
    if (fs) return { f: fs, u: String(l.show_unit).toUpperCase() };
    const f = it && it.store_unit ? Data.factorOf(it, it.store_unit) : null;
    return f && f !== 1 ? { f, u: String(it.store_unit).toUpperCase() } : { f: 1, u: l.unit || '' };
  };
  const sq = (l, q) => fmtNum(r6((Number(q) || 0) / suOf(l).f));
  // typed in the store unit, back in the base unit (ref: the base quantity it should match when unchanged)
  const toBase = (l, v, ref) => { const b = r6((Number(v) || 0) * suOf(l).f); return ref !== undefined && Math.abs(b - ref) < 1e-3 ? ref : b; };

  // a shortfall's quantities in the item's store unit (BAG = 25 KG); the server keeps the base unit
  const itemSu = (s) => { const it = Data.items.get(s.item_id); const f = it && it.store_unit ? Data.factorOf(it, it.store_unit) : null;
    return f && f !== 1 ? { f, u: String(it.store_unit).toUpperCase() } : { f: 1, u: s.unit || '' }; };

  // purchasing: what the stores could not supply (to buy and bring to the shop, or not found), then what may still run short
  function drawShortage(got) {
    const parts = [];
    if (got.sf) {
      const sub = h('div.tabs.shop-groups', ['open', 'closed'].map((k) => h('button', { type: 'button', class: k === sfView ? 'on' : '',
        onclick: () => { sfView = k; shown = ''; load(); } }, t('sf_' + k), k === 'open' && sfView === 'open' ? h('small', ' ' + got.sf.length) : '')));
      const q = (s, n) => h('bdi', fmtNum(r6((Number(n) || 0) / itemSu(s).f)) + ' ' + itemSu(s).u);
      // filter by shop/dept; group by item so the total to buy of an item asked by several shops/depts shows at once
      const whos = [...new Set(got.sf.map((s) => s.shop_party_id))].sort((a, b) => shopName(a).localeCompare(shopName(b)));
      if (sfWho && !whos.includes(sfWho)) sfWho = '';
      const who = h('select.input#sf-who', { onchange: () => { sfWho = who.value; drawShortage(got); } },
        h('option', { value: '' }, t('sf_all_who')), whos.map((id) => h('option', { value: id, selected: id === sfWho }, shopName(id))));
      const grp = h('div.tabs', ['order', 'item'].map((k) => h('button', { type: 'button', class: k === sfGroup ? 'on' : '',
        onclick: () => { sfGroup = k; drawShortage(got); } }, t('sf_by_' + k))));
      const tools = got.sf.length ? h('div.sf-tools', who, grp) : '';
      const list = got.sf.filter((s) => !sfWho || s.shop_party_id === sfWho);
      // the buttons only for who may use them (permission «أزرار النقص»); the tab alone shows the list
      const btns = (s) => (Data.can('shortfall.buy') || Data.can('shortfall.toStore') || Data.can('shortfall.fail')
        ? h('div.form-actions', Data.can('shortfall.buy') ? h('button.btn', { type: 'button', onclick: () => sfBuy(s) }, t('sf_buy')) : '',
          Data.can('shortfall.toStore') ? h('button.btn.secondary', { type: 'button', onclick: () => sfStore(s) }, t('sf_to_store')) : '',
          Data.can('shortfall.fail') ? h('button.btn.secondary', { type: 'button', onclick: () => sfFail(s) }, t('sf_fail')) : '') : '');
      const byItem = () => {
        const groups = new Map();
        list.forEach((s) => { if (!groups.has(s.item_id)) groups.set(s.item_id, []); groups.get(s.item_id).push(s); });
        return [...groups.values()].map((g0) => {
          const s0 = g0[0];
          // asked again by the same shop/dept: counted once (its newest order)
          const newestBy = {};
          g0.forEach((s) => { const k = s.shop_party_id, n = newestBy[k]; if (!n || String(s.created_at) > String(n.created_at)) newestBy[k] = s; });
          const tot = sfView === 'open' ? Object.values(newestBy).reduce((a, s) => a + s.qty, 0) : g0.reduce((a, s) => a + (Number(s.bought_qty) || 0), 0);
          return h('div.req-card',
            h('div.card-head.sf-head', h('b', h('bdi', Data.nameOf(itemOf(s0.item_id)))), storePill(s0.store),
              h('span', t(sfView === 'open' ? 'sf_total_buy' : 'sf_bought'), ': ', h('b.qty-neg', q(s0, tot))), h('span.muted', t('sf_requests') + ': ' + g0.length)),
            ...g0.map((s) => h('div.sf-row',
              h('p', h('b', h('bdi', shopName(s.shop_party_id))), ' · ', h('span.muted.num', s.order_no + ' · ' + fmtDate(String(s.created_at).slice(0, 10))), ' · ',
                t('sf_to_buy'), ' ', h('b', q(s, s.qty)), ' ', twinNote(s),
                sfView === 'open' ? '' : [' ', h('span', { class: 'pill ' + (s.status === 'done' ? 'in' : s.status === 'to_store' ? 'soon' : 'low') }, t('sf_st_' + s.status))]),
              sfView === 'open' ? btns(s) : '')));
        });
      };
      // one card per shortage (reads on a phone as on a computer)
      // by request (the user, 2026-12-20): one card per shop order / dept request, who asked shown once at the top, its items below
      const byOrder = () => {
        const groups = new Map();
        list.forEach((s) => { const k = s.order_no + '|' + s.shop_party_id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
        return [...groups.values()].map((g0) => {
          const s0 = g0[0];
          return h('div.req-card',
            h('div.card-head.sf-head', h('b', h('bdi', shopName(s0.shop_party_id))), h('span.pill', t(s0.kind === 'dept' ? 'sf_kind_dept' : 'sf_kind_shop')),
              h('span.muted.num', s0.order_no + ' · ' + fmtDate(String(s0.created_at).slice(0, 10))), h('span.muted', t('sf_items') + ': ' + g0.length)),
            ...g0.map((s) => h('div.sf-row',
              // the shop ordered 5, the store had 3: buy 2
              h('p', h('b', h('bdi', Data.nameOf(itemOf(s.item_id)))), ' ', storePill(s.store), ' · ',
                s.ordered_qty != null ? [t(s.kind === 'dept' ? 'sf_dept_asked' : 'sf_ordered'), ' ', h('b', q(s, s.ordered_qty)), ' · ', t('sf_store_had'), ' ', h('b', q(s, s.store_qty)), ' · '] : '',
                t('sf_to_buy'), ' ', h('b.qty-neg', q(s, s.qty)), ' ', twinNote(s),
                sfView === 'open' ? '' : [' ', h('span', { class: 'pill ' + (s.status === 'done' ? 'in' : s.status === 'to_store' ? 'soon' : 'low') }, t('sf_st_' + s.status))]),
              sfView === 'closed' && s.status === 'done' ? h('p', t('sf_bought'), ' ', h('b', q(s, s.bought_qty)),
                s.buys.length ? h('span.muted', ' (' + s.buys.map((b) => b.order_no).join(' · ') + ')') : '') : '',
              s.reason && s.kind === 'dept' ? h('small.muted', t('reason'), ': ', s.reason) : '',
              sfView === 'open' ? btns(s)
                : h('small.muted', s.note ? s.note + ' · ' : '', fmtDate(String(s.closed_at).slice(0, 10)), s.closed_by_name ? ' · ' + s.closed_by_name : ''))));
        });
      };
      const cards = sfGroup === 'item' ? byItem() : byOrder();
      parts.push(h('h3', t('sf_title')), h('small.muted', t('sf_help')), sub, tools,
        ...(cards.length ? cards : [h('p.empty', sfView === 'open' ? t('sf_none') : t('no_rows'))]),
        h('h3', t('sf_suggest_title')));
    }
    // purchasing: the store items that move and will soon run out (not every item at zero: nobody may need it)
    if (got.sug) {
      const rows = got.sug.rows || [];
      const qs = (x, n) => { const s0 = itemSu(x); return fmtNum(r6((Number(n) || 0) / s0.f)) + ' ' + s0.u; };
      body.replaceChildren(...parts, h('small.muted', t('sf_watch_help', { d: got.sug.days, c: got.sug.cover, a: got.sug.ahead })),
        rows.length ? h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('item')), h('th', t('balance')), h('th', t('sf_used', { d: got.sug.days })),
          h('th', t('sf_cover')), h('th', t('sf_orders')), h('th', t('sf_dept_reqs')), h('th', t('sf_suggest')))),
          h('tbody', rows.map((x) => h('tr', h('td.wrap', h('bdi', Data.nameOf(itemOf(x.item_id))), ' ', storePill(x.store)),
            h('td.num', { class: x.free <= 0 ? 'qty-neg' : '' }, qs(x, x.free)), h('td.num', qs(x, x.used)),
            h('td.num', { class: x.cover < 3 ? 'qty-neg' : '' }, String(x.cover)), h('td.num', x.orders ? String(x.orders) : '—'), h('td.num', x.dept_reqs ? String(x.dept_reqs) : '—'),
            h('td.num', h('b', qs(x, x.suggest)), x.waiting ? h('small.muted', ' (' + t('sf_waiting') + ' ' + qs(x, x.waiting) + ')') : ''))))))
          : h('p.empty', t('no_rows')));
      return;
    }
    const lines = got.lines || [];
    if (!lines.length) { body.replaceChildren(...parts, h('p.empty', t('no_rows'))); return; }
    body.replaceChildren(...parts, h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('item')), h('th', t('store')), h('th', t('shop')),
        h('th', t('order_no')), h('th', t('missing')), h('th', t('balance')))),
        h('tbody', lines.map((l) => h('tr', h('td.wrap', h('bdi', Data.nameOf(itemOf(l.item_id)))), h('td', storePill(l.store)),
          h('td.wrap', h('bdi', shopName(l.shop_party_id))), h('td.num', l.order_no || l.order_id),
          h('td.num.qty-neg', sq(l, l.shortage) + ' ' + suOf(l).u), h('td.num', sq(l, Data.qty(l.item_id)) + ' ' + suOf(l).u)))))));
  }

  function drawLines(lines) {
    if (!lines.length) { body.replaceChildren(h('p.empty', t('no_rows'))); return; }
    // a tab per department (final products) and per store, when the lines belong to more than one
    const groupOf = (l) => (l.special ? (l.dept === 'PURCHASE' ? 'p:' : 'd:' + l.dept) : l.store === 'FINAL' && l.dept ? 'd:' + l.dept : 's:' + l.store);
    const groupName = (g) => (g === 'p:' ? t('route_purchase') : g.startsWith('d:') ? ((Data.parties.get(g.slice(2)) || {}).name || g.slice(2)) : t('store_' + g.slice(2)));
    const groups = [...new Set(lines.map(groupOf))].sort((a, b) => (a[0] === b[0] ? groupName(a).localeCompare(groupName(b)) : a < b ? -1 : 1));
    if (!groups.includes(group)) group = groups.length > 1 ? '' : groups[0];
    const groupBar = groups.length > 1 ? h('div.tabs.shop-groups', h('button', { type: 'button', class: group === '' ? 'on' : '', onclick: () => { group = ''; drawLines(lines); } }, t('order_st_all')),
      groups.map((g) => h('button', { type: 'button', class: group === g ? 'on' : '', onclick: () => { group = g; drawLines(lines); } },
        h('bdi', groupName(g)), ' ', h('small', String(lines.filter((l) => groupOf(l) === g).length))))) : null;
    const shown = group ? lines.filter((l) => groupOf(l) === group) : lines;
    // one card per order
    const orders = new Map();
    shown.forEach((l) => { if (!orders.has(l.order_id)) orders.set(l.order_id, []); orders.get(l.order_id).push(l); });
    body.replaceChildren(groupBar || '', ...[...orders.values()].map((ls) => orderCard(ls)));
  }

  function orderCard(ls) {
    const first = ls[0];
    const inputs = [];
    const rows = ls.map((l) => {
      const it = itemOf(l.item_id);
      const left = Math.max(0, Math.round((l.qty - l.handed_qty) * 1e6) / 1e6);
      // a line already sent for handing and not yet answered by the server: shown as sending, no second press
      const sending = Outbox.queued('shop.hand').some((j) => (j.payload.lines || []).some((x) => x.line_id === l.line_id));
      const open = (tab === 'open' || tab === 'special') && left > 0 && l.approved !== false && l.can && !sending;
      // a department's product made for this order: the whole quantity is offered; what the stock lacks is recorded as made
      const makes = !l.special && l.store === 'FINAL' && !!l.dept && Data.can('production.post');
      const start = l.special || makes ? left : Math.min(left, l.reserved_qty);   // base unit
      // keyed with what was handed: a value typed before a handing is not put back after it (the rest is offered)
      const inp = open ? trackFilled(h('input.input.num.small', { type: 'number', step: 'any', min: 0, 'data-key': l.line_id + '|' + l.handed_qty, value: start ? r6(start / suOf(l).f) : '' })) : null;
      // distribution may prepare in another unit of the item (BOX or PC): the box converts, the server keeps the base unit
      const sw = inp && !l.special && l.item_id && Data.can('orders.approve') ? unitSwitch(Data.items.get(l.item_id), inp, suOf(l).u) : null;
      if (sw && sw.el) sw.el.dataset.key = 'u:' + l.line_id;
      const inBase = (v, ref) => { if (!sw) return toBase(l, v, ref); const b = r6((Number(v) || 0) * sw.factor()); return ref !== undefined && Math.abs(b - ref) < 1e-3 ? ref : b; };
      const makeHint = inp && makes ? h('small.make-hint') : null;
      if (makeHint) {
        const upd = () => { const n = Math.round(Math.max(0, inBase(inp.value, start) - (Number(l.reserved_qty) || 0)) * 1000) / 1000; makeHint.textContent = n > 0 ? t('auto_made', { n: sq(l, n) + ' ' + suOf(l).u }) : ''; };
        inp.addEventListener('input', upd); upd();
      }
      // bought by purchasing: to distribution, or straight to the shop
      const dest = inp && l.special && l.dept === 'PURCHASE' ? h('select.input.small', h('option', { value: '' }, '—'), h('option', { value: 'dist' }, t('hand_to_dist_short')), h('option', { value: 'shop' }, t('hand_to_shop'))) : null;
      // the quantity typed, in the base unit
      if (inp) inputs.push({ line: l, inp, left, dest, base: () => (inp.value === '' ? 0 : inBase(inp.value, start)) });
      // "not sent" only while the goods are still with distribution (not loaded, not a branch's order)
      const canBack = !l.special && !l.made_at && (!l.order_status || ['approved', 'in_trip'].includes(l.order_status)) && l.handed_qty - (l.returned_qty || 0) > 0;
      const no = h('span', open ? h('button.link', { type: 'button', onclick: () => cannot(l) }, t('cannot_supply')) : '',
        canBack && l.can ? h('button.link', { type: 'button', onclick: () => notSent(l) }, ' ' + t('not_sent')) : '');
      const state = tab === 'done' ? h('span', { class: 'pill ' + ({ handed: 'in', unavailable: 'low', cancelled: 'out' }[l.status] || 'soon') },
        t('line_' + l.status)) : l.approved === false ? h('span.pill.soon', t('awaiting_approval'))
        : (l.shortage > 0 ? h('span.pill.low', t('missing') + ' ' + sq(l, l.shortage)) : '');
      const where = l.special ? h('span.pill.st-final', h('bdi', l.dept === 'PURCHASE' ? t('route_purchase') : (Data.parties.get(l.dept) || {}).name || l.dept))
        : l.store === 'FINAL' && l.dept ? h('span.pill.st-final', h('bdi', (Data.parties.get(l.dept) || {}).name || l.dept)) : storePill(l.store);
      const label = l.special ? h('span', h('span.pill.soon', t('special')), ' ', h('bdi', l.description), ' ', h('small.err-text', '⏰ ' + l.deadline), ' ', photoButton(l.photos) || '')
        : h('bdi', Data.nameOf(it));
      return h('tr', h('td.wrap', label), h('td', where), h('td.num', sq(l, l.qty) + ' ' + suOf(l).u),
        h('td.num', sq(l, l.handed_qty), l.returned_qty ? h('small.qty-neg', ' −' + sq(l, l.returned_qty)) : ''), h('td.num', sq(l, l.reserved_qty)), h('td', state, l.reason ? h('small.muted', ' ' + l.reason) : ''),
        h('td', inp || '', sw && sw.el ? sw.el : '', ' ', dest || '', ' ', no || '', makeHint ? h('div', makeHint) : ''));
    });
    const actions = h('div.form-actions');
    // lines still awaiting Masar's distribution approval: the button shows, greyed out, until approval
    if (!inputs.length && tab === 'open' && ls.some((l) => l.approved === false)) {
      actions.append(h('button.btn.save-btn', { type: 'button', disabled: true, title: t('awaiting_approval') }, t('hand_to_distribution')),
        h('small.muted', ' ' + t('awaiting_approval')));
    }
    // a branch's order (made in Salwa): the branch gives it to the driver who is there – no trip from distribution
    const mayDirect = first.made_at && ['cashier', 'branch_manager', 'admin'].includes((Data.user || {}).role) && tab === 'open';
    if (mayDirect) {
      actions.append(h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        const bad = inputs.filter((x) => x.base() > x.left);
        if (bad.length) { bad.forEach((x) => flash(x.inp)); return; }
        const give = inputs.map((x) => ({ line_id: x.line.line_id, qty: x.base() })).filter((x) => x.qty > 0);
        if (!give.length && !ls.some((l) => l.handed_qty > 0)) { inputs.forEach((x) => flash(x.inp)); return; }
        let drivers = [];
        try { drivers = await call('trips.drivers', {}); } catch (ex) { toast(errText(ex), 'err'); return; }
        const sel = h('select.input', h('option', { value: '' }, '—'), drivers.map((d) => h('option', { value: d.user_id }, d.name)));
        const left = inputs.some((x) => x.base() < x.left);
        const driver = await dialog((close) => [h('h3', t('direct_title'), ': ', first.order_no), h('p.muted', t('direct_help')),
          left ? h('p.err-text', t('direct_short')) : null, field(t('driver'), sel),
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
            h('button.btn', { type: 'button', onclick: () => (sel.value ? close(sel.value) : flash(sel)) }, t('direct_go')))]);
        if (!driver) return;
        btn.disabled = true; btn.textContent = t('sending');
        try {
          await call('trips.direct', { order_id: first.order_id, driver_id: driver, lines: give, client_id: newId() });
          toast(t('direct_done'), 'ok');
          load();
        } catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; btn.textContent = t('direct_btn'); }
      } }, t('direct_btn')));
    } else if (inputs.length) {
      actions.append(h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        const bad = inputs.filter((x) => x.base() > x.left || (x.dest && x.base() > 0 && !x.dest.value));
        if (bad.length) { bad.forEach((x) => flash(x.dest && !x.dest.value && x.base() <= x.left ? x.dest : x.inp)); return; }
        const give = inputs.map((x) => Object.assign({ line_id: x.line.line_id, qty: x.base() }, x.dest && x.dest.value === 'shop' ? { direct: true } : {})).filter((x) => x.qty > 0);
        if (!give.length) { inputs.forEach((x) => flash(x.inp)); return; }
        btn.disabled = true; btn.textContent = t('sending');
        inputs.forEach((x) => { x.inp.disabled = true; });
        await Outbox.add('shop.hand', { date: Data.todayIso(), client_id: newId(), lines: give }, shopName(first.shop_party_id));
        toast(t('handed_to_distribution'), 'ok');
      } }, t('hand_to_distribution')));
    }
    return h('div.req-card',
      h('div.card-head', h('b', first.order_no || first.order_id), h('span', h('bdi', shopName(first.shop_party_id))),
        h('span.muted.num', fmtDate(String(first.created_at).slice(0, 10))),
        first.made_at ? h('span.pill.st-final', '📍 ', h('bdi', shopName(first.made_at))) : null),
      first.note ? h('p.muted', first.note) : null,
      h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('item')), h('th', t('store')), h('th', t('requested')), h('th', t('issued')),
        h('th', t('reserved')), h('th', ''), h('th', tab === 'open' || tab === 'special' ? t('to_issue') : ''))), h('tbody', rows))),
      actions);
  }

  async function cannot(l) {
    const reason = await dialog((close) => {
      const r = trackFilled(h('input.input#sl-reason', { placeholder: t('reason') }));
      const ok = () => { if (!r.value.trim()) return flash(r); close(r.value.trim()); };
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      return [h('h3', t('cannot_supply'), ': ', h('bdi', Data.nameOf(itemOf(l.item_id)))), field(t('reason'), r),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!reason) return;
    try { await call('shop.unavailable', { line_id: l.line_id, reason }); toast(t('saved'), 'ok'); load(); }
    catch (e) { toast(errText(e), 'err'); }
  }

  // purchasing bought (part of) a shortfall and brought it to the shop: supplier, quantity, price, the supplier's invoice
  // the same item asked again by the same shop/dept from another order: closed together
  const twinNote = (s) => ((s.twins || []).length ? h('small.pill.soon', t('sf_twins', { nos: s.twins.map((x) => x.order_no).join('، ') })) : '');

  async function sfBuy(s) {
    const it = Data.items.get(s.item_id) || { name: s.item_id, unit: s.unit };
    const food = it.category === 'Food';
    const su0 = itemSu(s);
    const res = await dialog((close) => {
      const supplierOpts = () => [...Data.parties.values()].filter((p) => p.kind === 'supplier' && p.active === true)
        .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.party_id, label: p.name }));
      const sup = combo({ id: 'sf-supplier', options: supplierOpts });
      const su = itemSu(s);
      // asked again by the same shop/dept: delivered once, the newest order's quantity first
      const newest = (s.twins || []).concat([{ qty: s.left, created_at: s.created_at }]).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      const qty = trackFilled(h('input.input.num#sf-qty', { type: 'number', step: 'any', min: 0, value: r6(newest.qty / su.f) }));
      const sw = unitSwitch(it, qty, su.u);
      const price = trackFilled(h('input.input.num#sf-price', { type: 'number', step: 'any', min: 0 }));
      const inv = trackFilled(h('input.input#sf-inv'));
      const exp = food ? trackFilled(h('input.input#sf-exp', { type: 'date' })) : null;
      const date = h('input.input#sf-date', { type: 'date', value: Data.todayIso(), max: Data.todayIso() });
      const unitNow = () => (sw.el ? sw.el.value : String(it.unit || '').toUpperCase());
      const total = h('b.num', '');
      const upd = () => { total.textContent = qty.value !== '' && price.value !== '' ? fmtNum(Math.round(Number(qty.value) * Number(price.value) * 100) / 100) + ' QR' : ''; };
      [qty, price].forEach((x) => x.addEventListener('input', upd));
      const ok = () => {
        if (!sup.value) return flash(sup.input);
        const base = r6((Number(qty.value) || 0) * sw.factor());
        if (!(base > 0)) return flash(qty);
        if (price.value === '' || Number(price.value) < 0) return flash(price);
        if (exp && !exp.value) return flash(exp);
        close({ party_id: sup.value, qty: Number(qty.value), unit: unitNow(), price: Number(price.value), doc_no: inv.value.trim(),
          expiry: exp ? exp.value : '', date: date.value || Data.todayIso() });
      };
      const childNo = 'P-' + s.order_no;
      return [h('h3', t('sf_buy'), ': ', h('bdi', Data.nameOf(it))),
        h('p', h('bdi', shopName(s.shop_party_id)), ' · ', t('sf_from'), ' ', s.order_no, ' · ', t('sf_to_buy'), ': ', h('b', fmtNum(r6(s.left / su0.f)) + ' ' + su0.u)),
        h('small.muted', s.kind === 'dept' ? t('sf_buy_help_dept') : t('sf_buy_help', { n: childNo })),
        twinNote(s),
        field(t('supplier'), sup, { wide: true }), field(t('qty'), qty), sw.el ? field(t('unit'), sw.el) : '',
        field(t('price') + ' / ' + t('unit'), price), h('p', t('amount'), ': ', total),
        exp ? field(t('expiry'), exp) : '', field(t('sf_invoice_opt'), inv), field(t('date'), date),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!res) return;
    try {
      await call('shortfall.buy', Object.assign({ shortfall_id: s.shortfall_id, client_id: newId() }, res));
      toast(t('sf_bought_ok'), 'ok');
    } catch (e) { toast(errText(e), 'err'); }
    shown = ''; load(true);
  }

  // bought into the store as usual: the storekeeper hands it with the order; here it is only closed
  async function sfStore(s) {
    const ok = await dialog((close) => [h('h3', t('sf_to_store'), ': ', h('bdi', Data.nameOf(itemOf(s.item_id)))),
      h('p', h('bdi', shopName(s.shop_party_id)), ' · ', s.order_no, ' · ', t('sf_to_buy'), ': ', fmtNum(r6(s.left / itemSu(s).f)) + ' ' + itemSu(s).u),
      h('small.muted', t('sf_to_store_help')),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')), h('button.btn', { type: 'button', onclick: () => close(true) }, t('save')))]);
    if (!ok) return;
    try { await call('shortfall.toStore', { shortfall_id: s.shortfall_id }); toast(t('saved'), 'ok'); }
    catch (e) { toast(errText(e), 'err'); }
    shown = ''; load(true);
  }

  async function sfFail(s) {
    const reason = await dialog((close) => {
      const r = trackFilled(h('input.input#sf-why', { placeholder: t('sf_why') }));
      const ok = () => (r.value.trim() ? close(r.value.trim()) : flash(r));
      r.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      return [h('h3', t('sf_fail'), ': ', h('bdi', Data.nameOf(itemOf(s.item_id)))),
        h('p', h('bdi', shopName(s.shop_party_id)), ' · ', s.order_no, ' · ', t('sf_to_buy'), ': ', fmtNum(r6(s.left / itemSu(s).f)) + ' ' + itemSu(s).u), field(t('sf_why'), r),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!reason) return;
    try { await call('shortfall.fail', { shortfall_id: s.shortfall_id, reason }); toast(t('saved'), 'ok'); }
    catch (e) { toast(errText(e), 'err'); }
    shown = ''; load(true);
  }

  async function notSent(l) {
    const can = Math.round((l.handed_qty - (l.returned_qty || 0)) * 1e6) / 1e6;
    const res = await dialog((close) => {
      const canSu = r6(can / suOf(l).f);   // in the store unit
      const q = trackFilled(h('input.input.num#sl-back', { type: 'number', step: 'any', min: 0, value: canSu }));
      const r = trackFilled(h('input.input#sl-back-why', { placeholder: t('reason') }));
      const ok = () => {
        const b = toBase(l, q.value, can);
        if (!(b > 0) || b > can) return flash(q);
        if (!r.value.trim()) return flash(r);
        close({ qty: b, reason: r.value.trim() });
      };
      return [h('h3', t('not_sent'), ': ', h('bdi', Data.nameOf(itemOf(l.item_id)))), h('small.muted', t('not_sent_help')),
        field(t('qty'), q), field(t('reason'), r),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!res) return;
    await Outbox.add('shop.return', { line_id: l.line_id, date: Data.todayIso(), client_id: newId(), ...res }, itemOf(l.item_id).name);
    toast(t('saved'), 'ok');
    setTimeout(load, 2000);
  }

  function drawSpecial(list, toBuy) {
    if (!list.length && !(toBuy || []).length) { body.replaceChildren(h('p.empty', t('no_rows'))); return; }
    // special orders' products to buy ready-made (routed to purchasing): bought, then handed to distribution
    // decided "buy": handed like any line; not decided yet: from the store, buy, or not available
    const orders = new Map();
    (toBuy || []).filter((l) => l.purchase === 'buy').forEach((l) => { if (!orders.has(l.order_id)) orders.set(l.order_id, []); orders.get(l.order_id).push(l); });
    body.replaceChildren(...(toBuy || []).filter((l) => !l.purchase).map(decideCard), ...[...orders.values()].map((ls) => orderCard(ls)), ...list.map((r) => h('div.req-card',
      h('div.card-head', h('b', h('bdi', r.description)), h('span', h('bdi', shopName(r.shop_party_id))),
        h('span.muted.num', fmtDate(String(r.created_at).slice(0, 10)))),
      h('p', (r.qty ? fmtNum(r.qty) + ' ' + (r.unit || '') : ''), r.order_no ? h('span.muted', ' · ' + r.order_no) : '',
        r.image ? h('a.link', { href: r.image, target: '_blank', rel: 'noopener' }, ' ' + t('picture')) : ''),
      h('div.form-actions',
        h('button.btn', { type: 'button', onclick: () => approve(r) }, t('approve_buy')),
        h('button.btn.secondary', { type: 'button', onclick: () => reject(r) }, t('reject'))))));
  }

  function decideCard(l) {
    const done = async (payload, okText) => {
      try { await call('shop.purchase', Object.assign({ line_id: l.line_id }, payload)); toast(t(okText), 'ok'); load(); }
      catch (e) { toast(errText(e), 'err'); if (e.code === 'purchase_decided') load(); }
    };
    const fromStore = async () => {
      const res = await dialog((close) => {
        const opts = () => Data.activeItems().filter((i) => Data.storeOf(i) !== 'FINAL').sort((a, b) => Data.nameOf(a).localeCompare(Data.nameOf(b)))
          .map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: fmtNum(Data.qty(i.item_id)) + ' ' + i.unit }));
        const it = combo({ id: 'sp-item', options: opts, placeholder: t('lookup_hint') });
        const q = trackFilled(h('input.input.num#sp-qty', { type: 'number', step: 'any', min: 0, value: l.qty }));
        const ok = () => { if (!it.value) return flash(it.input); if (!(Number(q.value) > 0)) return flash(q); close({ item_id: it.value, qty: Number(q.value) }); };
        return [h('h3', t('buy_from_store'), ': ', h('bdi', l.description)), h('small.muted', t('buy_from_store_help')), field(t('item'), it), field(t('qty'), q),
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
      });
      if (res) done(Object.assign({ choice: 'store' }, res), 'buy_sent_store');
    };
    const buy = async () => {
      const price = await dialog((close) => {
        const pr = trackFilled(h('input.input.num#sp-price', { type: 'number', step: 'any', min: 0, value: l.price }));
        const ok = () => (pr.value === '' || Number(pr.value) < 0 ? flash(pr) : close(Number(pr.value)));
        return [h('h3', t('buy_it'), ': ', h('bdi', l.description)), h('small.muted', t('buy_it_help', { p: fmtNum(l.price) })), field(t('price_final'), pr),
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
      });
      if (price !== undefined && price !== null) done({ choice: 'buy', price }, 'buy_priced');
    };
    const none = async () => {
      const reason = await dialog((close) => {
        const r = trackFilled(h('input.input#sp-why', { placeholder: t('reason') }));
        return [h('h3', t('cannot_supply'), ': ', h('bdi', l.description)), field(t('reason'), r),
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
            h('button.btn', { type: 'button', onclick: () => (r.value.trim() ? close(r.value.trim()) : flash(r)) }, t('save')))];
      });
      if (reason) done({ choice: 'unavailable', reason }, 'saved');
    };
    return h('div.req-card',
      h('div.card-head', h('b', h('span.pill.soon', t('special')), ' ', h('bdi', l.description)), h('span', h('bdi', shopName(l.shop_party_id))),
        h('span.muted', l.order_no)),
      h('p', fmtNum(l.qty) + ' ' + (l.unit || ''), l.price ? [' · ', t('price_estimate'), ': ', h('b', fmtNum(l.price) + ' QR')] : '', l.deadline ? [' · ', h('span.err-text', '⏰ ' + l.deadline)] : '', ' ', photoButton(l.photos) || ''),
      h('div.form-actions', h('button.btn', { type: 'button', onclick: fromStore }, t('buy_from_store')),
        h('button.btn', { type: 'button', onclick: buy }, t('buy_it')),
        h('button.btn.secondary', { type: 'button', onclick: none }, t('cannot_supply'))));
  }

  async function approve(r) {
    const res = await dialog((close) => {
      const existing = combo({ id: 'sp-item', options: () => Data.activeItems().map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: i.unit })) });
      const name = trackFilled(h('input.input#sp-name', { value: r.description }));
      const store = h('select.input#sp-store', STORES.filter((s) => s !== 'FINAL').map((s) => h('option', { value: s }, t('store_' + s))));
      const unit = combo({ id: 'sp-unit', options: () => Data.unitOptions(r.unit) });
      if (r.unit) unit.set(r.unit);
      const err = h('p.err-text', '');
      const ok = () => {
        if (existing.value) return close({ item_id: existing.value });
        if (!name.value.trim()) return flash(name);
        if (!unit.input.value.trim()) return flash(unit.input);
        close({ name: name.value.trim(), store: store.value, unit: unit.input.value.trim().toUpperCase() });
      };
      return [h('h3', t('approve_buy'), ': ', h('bdi', r.description)), h('small.muted', t('approve_buy_help')),
        field(t('existing_item'), existing, { wide: true }), field(t('name'), name), field(t('store'), store), field(t('unit'), unit), err,
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!res) return;
    try { await call('special.decide', { request_id: r.request_id, decision: 'approved', ...res }); await Data.refresh(); toast(t('saved'), 'ok'); load(); }
    catch (e) { toast(errText(e), 'err'); }
  }

  async function reject(r) {
    const comment = await dialog((close) => {
      const c = trackFilled(h('input.input#sp-why', { placeholder: t('reason') }));
      const ok = () => { if (!c.value.trim()) return flash(c); close(c.value.trim()); };
      return [h('h3', t('reject'), ': ', h('bdi', r.description)), field(t('reason'), c),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!comment) return;
    try { await call('special.decide', { request_id: r.request_id, decision: 'rejected', comment }); toast(t('saved'), 'ok'); load(); }
    catch (e) { toast(errText(e), 'err'); }
  }

  const onData = () => { if (!(document.activeElement && document.activeElement.tagName === 'INPUT' && body.contains(document.activeElement))) reloadSoon(); };
  const timer = setInterval(() => { if (awake()) onData(); }, 15000);
  // the server answered: the list shows the new state; a refusal (e.g. not enough final products) is said
  const onSent = (e) => { if (e.detail && (e.detail.action === 'shop.hand' || e.detail.action === 'shop.return')) reloadSoon(); };
  const onRejected = (e) => {
    if (!e.detail || (e.detail.action !== 'shop.hand' && e.detail.action !== 'shop.return')) return;
    toast(errText({ code: e.detail.error, detail: e.detail.detail }), 'err');
    shown = '';                                   // drawn again: the line is no longer sending
    load(true);
  };
  window.addEventListener('moro:data', onData);
  window.addEventListener('moro:sent', onSent);
  window.addEventListener('moro:rejected', onRejected);
  cleanup = () => { clearInterval(timer); clearTimeout(soon); window.removeEventListener('moro:data', onData); window.removeEventListener('moro:sent', onSent);
    window.removeEventListener('moro:rejected', onRejected); cleanup = null; };
  load();
}

export function dispose() { if (cleanup) cleanup(); }

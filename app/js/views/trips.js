// Trips (server/Trips.gs): distribution sends the orders ready for distribution with a driver, in the
// order of the stops; the driver confirms each stop: loaded, then delivered. From "loaded" an order is
// no longer changed. The cashier then receives it (the shop orders screen).
import { call } from '../api.js';
import { Outbox } from '../outbox.js';
import { Data } from '../data.js';
import { t, errText, fmtDateTime, getLang } from '../i18n.js';
import { h, toast, flash, fmtDate, fmtNum, trackFilled, dialog } from '../ui.js';
import { field, newId, combo, shiftBanner } from '../components.js';
import { Gps } from '../gps.js';
import { driverMap } from '../drivermap.js';
import { awake } from '../activity.js';

const PILL = { preparing: 'soon', loaded: 'soon', in_transit: 'soon', completed: 'in', cancelled: 'out' };

// ---- the distribution invoice: one page per shop of the trip, printed by distribution for the driver
// (the company's form: the store's items, then each department's, signed by distribution, the driver and the shop)
const secParts = (n) => { const m = /^\s*section\s*\(([^)]+)\)\s*(.+)$/i.exec(String(n || '')); return m ? { en: m[2].trim(), ar: m[1].trim() } : { en: String(n || ''), ar: String(n || '') }; };
function invGroup(l) {
  if (!l.item_id) return { k: '9', en: 'SPECIAL', ar: 'طلبات خاصة' };
  const it = Data.items.get(l.item_id) || {};
  if (Data.storeOf(it) === 'FINAL' && it.dept) { const p = Data.parties.get(it.dept); const n = secParts(p ? p.name : it.dept); return { k: '1|' + n.en, en: n.en.toUpperCase(), ar: n.ar }; }
  return { k: '0', en: 'STORE', ar: 'المستودع' };
}
export async function printDistInvoice(trip, driverName, shopName) {
  const stops = trip.stops.filter((s) => (s.load || []).length);
  if (!stops.length) { toast(t('dinv_empty'), 'err'); return; }
  // the unit price and the amount, only on the invoices of the shops set to show them (Parties)
  // an item without a price stops the invoice: its price is set first (Items & suppliers – Items)
  let prices = {};
  try {
    const r = await call('trips.prices', { trip_id: trip.trip_id }) || {};
    const missing = [...new Set(Object.values(r.missing || {}).flat())];
    if (missing.length) { await dialog((close) => [h('h3', t('dinv_price_missing')), h('p', t('dinv_price_missing_help')), h('ul', missing.map((n) => h('li', h('bdi', n)))),
      h('div.actions', Data.can('nav.masters') ? h('a.btn.secondary', { href: '#/masters', onclick: () => close() }, t('dinv_go_items')) : null, h('button.btn', { type: 'button', onclick: () => close() }, t('close')))]); return; }
    prices = r.prices || {};
  } catch (e) { toast(errText(e), 'err'); return; }
  const r2 = (n) => Math.round(n * 100) / 100;
  const pages = stops.map((s, si) => {
    const priced = !!prices[s.order_id];
    let total = 0;
    const lines = s.load.map((l) => {
      const it = l.item_id ? Data.items.get(l.item_id) || {} : {};
      // in the unit the storekeeper set for the item (BOX = 12 PC)
      const [q, u] = l.item_id && it.item_id ? Data.inStoreUnit(it, l.qty) : [l.qty, l.unit || it.unit || ''];
      const p = priced && l.item_id ? prices[s.order_id][l.item_id] : undefined;
      const f = l.item_id && it.item_id ? Data.storeUnit(it).f : 1;
      const amount = p === undefined ? '' : r2(p * l.qty);
      if (amount !== '') total = r2(total + amount);
      return { code: l.item_id || '', en: it.name || l.name, ar: it.name_ar || l.name_ar || '', unit: u, qty: q, group: invGroup(l),
        price: p === undefined ? '' : r2(p * f), amount };
    }).sort((a, b) => a.group.k.localeCompare(b.group.k) || a.en.localeCompare(b.en));
    const rows = [];
    let last = null;
    lines.forEach((l) => {
      if (l.group.k !== last) { last = l.group.k; rows.push(h('tr.di-group', h('td', { colspan: 2 }, l.group.en), h('td', { colspan: priced ? 5 : 3, dir: 'rtl' }, l.group.ar))); }
      rows.push(h('tr', h('td.di-code', l.code), h('td', l.en), h('td', { dir: 'rtl' }, l.ar), h('td.di-c', l.unit), h('td.di-c', fmtNum(l.qty)),
        priced ? h('td.di-c', l.price === '' ? '' : fmtNum(l.price)) : null, priced ? h('td.di-c', l.amount === '' ? '' : fmtNum(l.amount)) : null));
    });
    const date = s.delivery_date || String(trip.created_at || '').slice(0, 10);
    return h('div.di-page',
      h('div.di-head', h('img.di-logo', { src: 'icons/logo.png', alt: '' }),
        h('div.di-title', h('div', 'Branches Orders'), h('div.di-shop', shopName(s.shop_party_id))),
        h('div.di-page-no', 'Page ' + (si + 1) + ' of ' + stops.length, h('br'), new Date().toLocaleString('en-GB'))),
      h('div.di-meta', h('div', h('b', 'Date : '), fmtDate(date)), h('div', h('b', 'No. : '), s.order_no),
        h('div', h('b', 'Trip : '), trip.trip_id), h('div', h('b', 'Driver : '), driverName, trip.vehicle ? ' · ' + trip.vehicle : '')),
      h('table.di-table', h('thead', h('tr', h('th', 'CODE'), h('th', 'ENGLISH'), h('th', { dir: 'rtl' }, 'العربية'), h('th', 'UNIT'), h('th', 'QTY'),
        priced ? h('th', 'UNIT PRICE') : null, priced ? h('th', 'TOTAL AMOUNT') : null)), h('tbody', rows)),
      priced ? h('table.di-total', h('tr', h('th', 'TOTAL'), h('td', fmtNum(total)))) : null,
      h('div.di-signs', h('div', "Distribution Manager's Signature", h('br'), 'توقيع مسؤول التوزيع'), h('div', "Driver's sign", h('br'), 'توقيع السائق'),
        h('div', "Receiver's sign", h('br'), 'توقيع المستلم')));
  });
  const area = h('div#print-area.dist-inv', { dir: 'ltr' }, ...pages);
  document.body.append(area);
  const done = () => { area.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}
let tab = 'open';
// opened from another screen (not redrawn by a refresh): distribution lands on "new trip" when orders wait for one
let away = true;
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/trips')) away = true; });
let cleanup = null;
let lastNew = null;            // the ready orders and drivers seen last time (the new-trip form opens at once)
let watchDriver = '', watchOpen = true;   // «My trips» looked at for a driver: who, and running trips only

export async function render(root) {
  if (cleanup) cleanup();
  const manage = Data.can('trips.save');
  const drive = Data.can('trips.load');
  // the admin may load, leave and deliver any trip in the driver's place (recorded as done by the admin)
  const stand = Data.user.role === 'admin';
  const mayDrive = (trip) => drive && shiftOk && trip.status !== 'cancelled' && (trip.driver_id === Data.user.user_id || stand);
  const watch = Data.can('trips.watch');
  const shopName = (id) => (Data.parties.get(id) || {}).name || id;
  const time = (iso) => (iso ? fmtDateTime(new Date(iso.length === 19 ? iso + '+03:00' : iso)) : '');
  const parts = [];

  // ---------- a new trip (distribution)
  const newBox = h('div');
  // orders put in a trip on this device and not sent yet are not offered again
  const inTrip = () => new Set(Outbox.queued('trips.save').flatMap((j) => j.payload.order_ids));
  async function drawNew(quiet) {
    // what was there last time, at once; then the server
    const cached = quiet !== true && !!lastNew;
    if (cached) build(lastNew.ready, lastNew.drivers);
    else if (quiet !== true) newBox.replaceChildren(h('p.empty', '…'));
    try {
      const [ready, drivers] = await Promise.all([call('orders.list', { status: 'ready' }), call('trips.drivers', {})]);
      const changed = !lastNew || JSON.stringify(lastNew) !== JSON.stringify({ ready, drivers });
      lastNew = { ready, drivers };
      // drawn again only when something changed (what was ticked meanwhile stays)
      if (changed || (!cached && quiet !== true)) build(ready, drivers);
    } catch (e) { if (!lastNew) newBox.replaceChildren(h('div.card', h('p.empty', errText(e)))); }
  }
  // an order seen before it goes in a trip: its lines by department, ordered / approved / issued / loaded;
  // a quantity other than the one ordered is marked (less red ▼, more blue ▲)
  const orderView = (o) => {
    const su = (l, q) => { if (q === '' || q === null || q === undefined) return '—'; const it = l.item_id ? Data.items.get(l.item_id) : null; const [v, u] = it ? Data.inStoreUnit(it, q) : [q, l.unit || '']; return fmtNum(v) + ' ' + u; };
    const cell = (l, q) => { const c = q === '' || q === null || q === undefined || Number(q) === Number(l.qty) ? '' : Number(q) < Number(l.qty) ? 'lt' : 'gt';
      return h('td', { class: 'num' + (c ? ' br-' + c : '') }, su(l, q), c ? h('span', c === 'lt' ? ' ▼' : ' ▲') : null); };
    const body = [];
    let last = null;
    o.lines.map((l) => ({ l, g: loadGroup(l), n: l.item_id ? itemName(l) : l.description || '' }))
      .sort((a, b) => a.g.k.localeCompare(b.g.k) || a.n.localeCompare(b.n)).forEach(({ l, g, n }) => {
        if (g.k !== last) { last = g.k; body.push(h('tr.ld-group', h('td', { colspan: 5 }, g.label))); }
        body.push(h('tr', { class: l.status === 'removed' ? 'muted' : '' }, h('td.wrap', h('bdi', n), l.added_by ? h('small.muted', ' · ' + t('added_by_dist')) : null),
          h('td.num', su(l, l.qty)), cell(l, l.approved_qty), cell(l, l.issued_qty), cell(l, l.handed_qty)));
      });
    dialog((close) => [h('h3', o.order_no, ' · ', h('bdi', shopName(o.shop_party_id))),
      o.created_by_name ? h('small.muted', t('br_ordered_by') + ': ', h('bdi', o.created_by_name)) : null,
      h('div.table-wrap', h('table.table.br-lines', h('thead', h('tr', h('th', t('item')), h('th.num', t('br_ordered')), h('th.num', t('approved_qty')), h('th.num', t('issued')), h('th.num', t('loaded_qty')))),
        h('tbody', body))),
      h('div.actions', h('button.btn', { type: 'button', onclick: () => close() }, t('close')))]);
  };
  function build(readyAll, drivers) {
    const going = inTrip();
    // a branch's order (made in Salwa) is sent by the branch itself
    const ready = readyAll.filter((o) => !going.has(o.order_id) && !o.made_at);
    const chosen = [];           // order ids, in the order of the stops
    const list = h('div.trip-pick');
    const drawPick = () => list.replaceChildren(...(ready.length ? ready.map((o) => {
      const i = chosen.indexOf(o.order_id);
      const cb = h('input', { type: 'checkbox', checked: i >= 0 });
      cb.addEventListener('change', () => { const k = chosen.indexOf(o.order_id); if (cb.checked && k < 0) chosen.push(o.order_id); if (!cb.checked && k >= 0) chosen.splice(k, 1); drawPick(); });
      const atCustomer = o.kind === 'special' && o.place === 'customer';
      return h('label.check.trip-row', { class: o.kind === 'special' ? 'trip-special' : '' }, cb, h('b.num', i >= 0 ? String(i + 1) : ''),
        h('div.trip-row-main',
          h('div', o.kind === 'special' ? h('span.pill.low', t(atCustomer ? 'special_at_customer' : 'special_at_shop')) : null, ' ', h('bdi', shopName(o.shop_party_id)),
            h('small.muted', ' ' + o.order_no + ' · ' + t('lines_n', { n: o.lines.filter((l) => l.status !== 'removed').length })),
            ' ', h('button.btn.secondary.small.trip-view', { type: 'button', onclick: (e) => { e.preventDefault(); e.stopPropagation(); orderView(o); } }, t('order_show'))),
          o.kind === 'special'
            ? h('small', '⏰ ', h('b.num', fmtDate(o.delivery_date) + ' ' + (o.delivery_time || '')),
              atCustomer ? h('span', ' · 👤 ', h('bdi', o.customer_name), ' · 📍 ', h('bdi', String(o.address || '').replace(/https?:\/\/\S+/, '').trim() || t('map_open'))) : '')
            : h('small.muted', t('order_for') + ' ' + fmtDate(o.delivery_date))));
    }) : [h('p.empty', t('no_ready_orders'))]));
    const driver = h('select.input#t-driver', h('option', { value: '' }, '—'), drivers.map((d) => h('option', { value: d.user_id }, d.name)));
    const note = trackFilled(h('input.input#t-note'));
    // the vehicle: the driver's own, changed here when the trip goes in another one
    // the company's vehicles, the driver's last one at the top (and chosen)
    const lastOf = () => String((drivers.find((d) => d.user_id === driver.value) || {}).vehicle || '');
    const vehicle = combo({ id: 't-vehicle', placeholder: t('vehicle_pick'), options: () => {
      const last = lastOf();
      const list = Data.vehicles.filter((v) => v.active === true).sort((a, b) => a.plate.localeCompare(b.plate, undefined, { numeric: true }))
        .map((v) => ({ value: v.plate, label: v.plate + (v.model ? ' · ' + v.model : ''), hint: v.plate === last ? t('vehicle_last') : '' }));
      if (!last) return list;
      const top = list.find((o) => o.value === last) || { value: last, label: last, hint: t('vehicle_last') };
      return [top].concat(list.filter((o) => o.value !== last));
    } });
    driver.addEventListener('change', () => { const last = lastOf(); if (last) vehicle.set(last); else vehicle.clear(); });
    const create = async (e) => {
      if (!chosen.length) { flash(list); return; }
      if (!driver.value) { flash(driver); return; }
      const btn = e.currentTarget; btn.disabled = true;
      // queued and sent in the background (the client id makes a resend the same trip)
      try { await Outbox.add('trips.save', { driver_id: driver.value, order_ids: chosen.slice(), note: note.value, vehicle: vehicle.value, client_id: newId() }, t('trip_new')); toast(t('trip_created'), 'ok');
        build(lastNew ? lastNew.ready : readyAll, drivers); }
      catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
    };
    drawPick();
    newBox.replaceChildren(h('div.form-card', h('h3', t('trip_new')), h('small.muted', t('trip_new_help')),
      ready.some((o) => o.kind === 'special' && o.place === 'customer') ? h('small.muted', t('trip_special_help')) : null, list,
      h('div.form-grid', field(t('driver'), driver), field(t('vehicle_no'), vehicle), field(t('note'), note, { wide: true })),
      drivers.length ? null : h('p.err-text', t('no_drivers')),
      going.size ? h('p.pill.soon', t('trips_sending', { n: Outbox.queued('trips.save').length })) : null,
      h('div.form-actions', h('button.btn.save-btn', { type: 'button', onclick: create }, t('trip_create')))));
  }
  // ---------- the trips
  const listBox = h('div.req-list');
  const tabs = h('div.tabs');
  const keys = (manage ? ['new'] : []).concat(manage || drive ? ['open', 'all'] : [], manage && Data.can('trips.map') ? ['map'] : [], watch ? ['watch'] : []);
  if (away && manage && Number(((Data.boot || {}).order_todo || {}).trips) > 0) tab = 'new';
  away = false;
  if (!keys.includes(tab)) tab = keys[0];
  keys.forEach((s) => tabs.append(h('button', { type: 'button', class: s === tab ? 'on' : '',
    onclick: (e) => { tab = s; [...tabs.children].forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); show(); } }, t('trips_' + s))));
  const mapBox = h('div.dm-box');
  // a driver not on shift: the trips are shown, not worked on
  const shiftOk = !drive || manage || !!(Data.boot || {}).on_shift;
  // «My trips» of a driver, as the driver sees them (following only: no step is done from here)
  const watchSel = h('select.input', { onchange: () => { watchDriver = watchSel.value; loadList(); } }, h('option', { value: '' }, t('choose_driver')));
  const watchWhich = h('select.input', { onchange: () => { watchOpen = watchWhich.value === 'open'; loadList(); } },
    h('option', { value: 'open', selected: watchOpen }, t('trips_open')), h('option', { value: 'all', selected: !watchOpen }, t('trips_all')));
  const watchBar = h('div.form-grid.trip-watch', field(t('driver'), watchSel), field(t('trips_which'), watchWhich));
  let watchLoaded = false;
  async function fillDrivers() {
    if (watchLoaded) return;
    watchLoaded = true;
    try {
      const ds = await call('trips.drivers', {});
      ds.sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach((d) => watchSel.append(h('option', { value: d.user_id, selected: d.user_id === watchDriver }, d.name)));
    } catch (e) { watchLoaded = false; toast(errText(e), 'err'); }
  }
  parts.push(h('div.card', h('div.card-head', h('h2', t(manage ? 'trips' : 'my_trips')), tabs), shiftOk ? '' : shiftBanner(), newBox, watchBar, listBox, mapBox));
  function show() {
    newBox.hidden = tab !== 'new'; listBox.hidden = tab === 'new' || tab === 'map'; mapBox.hidden = tab !== 'map';
    watchBar.hidden = tab !== 'watch';
    if (tab === 'watch') fillDrivers();
    if (tab === 'new') drawNew(); else if (tab === 'map') driverMap(mapBox); else loadList();
  }

  async function loadList(quiet) {
    if (tab === 'new') return;
    if (quiet !== true) listBox.replaceChildren(h('p.empty', '…'));
    try {
      if (tab === 'watch' && !watchDriver) { listBox.replaceChildren(h('p.empty', t('choose_driver'))); return; }
      const trips = await call('trips.list', tab === 'watch' ? { driver_id: watchDriver, open: watchOpen } : tab === 'open' ? { open: true } : {});
      listBox.replaceChildren(...(trips.length ? trips.map(card) : [h('p.empty', t('no_rows'))]));
    } catch (e) { listBox.replaceChildren(h('p.empty', errText(e))); }
  }

  // the load: what was handed for these orders, item by item, for the driver to check against the car
  const itemName = (x) => Data.nameOf(Data.items.get(x.item_id) || { name: x.name, name_ar: x.name_ar });
  // sorted by department (the products), then the material stores, then the special orders: a heading row for each
  const loadGroup = (x) => {
    const it = x.item_id ? Data.items.get(x.item_id) : null;
    if (!it) return { k: '9', label: t('ld_special') };
    const st = Data.storeOf(it);
    if (st === 'FINAL') { const p = it.dept ? Data.parties.get(it.dept) : null; const n = secParts(p ? p.name : it.dept || ''); return { k: '1|' + n.en, label: (getLang() === 'ar' ? n.ar : n.en) || t('store_FINAL') }; }
    return { k: '5|' + st, label: t('store_' + st) };
  };
  const oneTable = (rows) => {
    const body = [];
    let last = null;
    rows.map((x) => ({ x, g: loadGroup(x) })).sort((a, b) => a.g.k.localeCompare(b.g.k) || itemName(a.x).localeCompare(itemName(b.x))).forEach(({ x, g }) => {
      if (g.k !== last) { last = g.k; body.push(h('tr.ld-group', h('td', { colspan: 2 }, g.label))); }
      body.push(h('tr', h('td.wrap', h('bdi', itemName(x))), h('td.num', (() => { const it = x.item_id ? Data.items.get(x.item_id) : null; const [q, u] = it ? Data.inStoreUnit(it, x.qty) : [x.qty, x.unit || '']; return fmtNum(q) + ' ' + u; })())));
    });
    return h('table.table.trip-load', h('thead', h('tr', h('th', t('item')), h('th.num', t('qty')))),
      h('tbody', body.length ? body : [h('tr', h('td', { colspan: 2 }, h('p.empty', t('load_empty'))))]));
  };
  // what is picked up in a shop (a department working there) is listed apart, under the shop's name
  const loadTable = (rows) => {
    const places = [...new Set(rows.map((x) => x.pickup || ''))];
    if (places.length < 2 && !places[0]) return oneTable(rows);
    return h('div', places.sort().map((p) => [h('p.pickup', '📍 ', p ? t('pickup_at', { p: (Data.parties.get(p) || {}).name || p }) : t('pickup_factory')),
      oneTable(rows.filter((x) => (x.pickup || '') === p))]));
  };
  const toggle = (label, make) => {
    const box = h('div', { hidden: true });
    const btn = h('button.btn.secondary.small', { type: 'button', onclick: () => {
      box.hidden = !box.hidden;
      if (!box.hidden && !box.firstChild) box.append(make());
      btn.textContent = box.hidden ? label : t('load_hide');
    } }, label);
    return [btn, box];
  };
  const tripLoad = (trip) => {
    const sum = new Map();
    trip.stops.forEach((s) => (s.load || []).forEach((x) => {
      const k = x.item_id + '|' + x.unit + '|' + (x.pickup || '');
      const cur = sum.get(k) || Object.assign({}, x, { qty: 0 });
      cur.qty += x.qty; sum.set(k, cur);
    }));
    return loadTable([...sum.values()].sort((a, b) => itemName(a).localeCompare(itemName(b))));
  };

  // a step (loaded, delivered, trip cancelled) is queued and sent in the background; until then the stop says so
  let busy = 0;
  const act = async (action, payload) => { await Outbox.add(action, payload, payload.trip_id); setTimeout(() => loadList(true), 0); };
  const stepGoing = (tripId, orderId) => ['trips.load', 'trips.depart', 'trips.deliver', 'trips.cancel'].some((a) => Outbox.queued(a).some((j) => j.payload.trip_id === tripId && (!orderId || !j.payload.order_id || j.payload.order_id === orderId)));

  // the customer's address: a map link in it opens the map
  function mapText(text) {
    const m = String(text || '').match(/https?:\/\/\S+/);
    if (!m) return h('bdi', text || '');
    return h('span', h('bdi', text.replace(m[0], '').trim()), ' ', h('a', { href: m[0], target: '_blank', rel: 'noopener' }, t('map_open')));
  }

  function card(trip) {
    const driverName = (Data.userNames || {})[trip.driver_id] || trip.driver_id;
    // the trip left: the driver said so (a trip already on its way before this step existed: one stop delivered)
    const left = !!trip.departed_at || trip.stops.some((x) => x.delivered_at);
    const stops = trip.stops.map((s) => {
      const doStep = (step) => async (e) => {
        const btn = e.currentTarget;
        // a shop delivered before one earlier in the order of the stops: asked once more
        const before = step === 'deliver' ? trip.stops.find((x) => x.seq < s.seq && !x.delivered_at) : null;
        if (before) {
          const ok = await dialog((close) => [h('p', t('deliver_out_of_order', { n: before.seq, shop: shopName(before.shop_party_id) })),
            h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
              h('button.btn', { type: 'button', onclick: () => close(true) }, t('stop_deliver')))]);
          if (!ok) return;
        }
        btn.disabled = true;
        try { await act('trips.' + step, { trip_id: trip.trip_id, order_id: s.order_id }); toast(t(step === 'load' ? 'stop_loaded' : 'stop_delivered'), 'ok'); loadList(true); }
        catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
      };
      const button = stepGoing(trip.trip_id, s.order_id) ? h('span.pill.soon', t('sending')) : mayDrive(trip)
        ? (!s.loaded_at ? h('button.btn', { type: 'button', onclick: doStep('load') }, t('stop_load'))
          : !s.delivered_at ? (!trip.stops.every((x) => x.loaded_at) ? h('small.muted', t('deliver_after_all_loaded'))
            : !left ? h('small.muted', t('deliver_after_depart'))
            : h('button.btn.save-btn', { type: 'button', onclick: doStep('deliver') }, t('stop_deliver'))) : null) : null;
      const [showBtn, loadBox] = toggle(t('load_show'), () => loadTable(s.load || []));
      return h('div', h('div.trip-stop', h('b.num', String(s.seq)), h('div.trip-stop-main', h('b', h('bdi', shopName(s.shop_party_id))),
        h('small.muted', s.order_no + ' · ' + t('lines_n', { n: s.lines })),
        s.kind === 'special' ? h('small', h('span.pill.soon', t('order_kind_special')), ' ⏰ ', h('span.num', fmtDate(s.delivery_date) + ' ' + (s.delivery_time || ''))) : null,
        s.place === 'customer' ? h('small', '👤 ', h('bdi', s.customer_name), ' · ', h('a', { href: 'tel:' + s.customer_phone }, s.customer_phone)) : null,
        s.place === 'customer' ? h('small', '📍 ', mapText(s.address)) : null,
        s.loaded_at ? h('small', '✓ ' + t('stop_loaded') + ' ' + time(s.loaded_at)) : null,
        s.delivered_at ? h('small', '✓ ' + t('stop_delivered') + ' ' + time(s.delivered_at)) : null), showBtn, button), loadBox);
    });
    // leaving: the whole trip loaded, the driver writes the vehicle and the temperature of the products (the dispatching record)
    let departBox = null;
    const mine = mayDrive(trip);
    if (mine && !left && trip.stops.length && trip.stops.every((x) => x.loaded_at)) {
      if (stepGoing(trip.trip_id)) departBox = h('p', h('span.pill.soon', t('sending')));
      else {
        const vehicle = trackFilled(h('input.input', { type: 'text', maxlength: 30, value: trip.vehicle || trip.vehicle_hint || '', autocapitalize: 'characters' }));
        const temp = trackFilled(h('input.input.num', { type: 'number', step: '0.1', inputmode: 'decimal' }));
        departBox = h('div.form-card.trip-depart', h('div', h('b', t('trip_depart_title'))), h('small.muted', t('trip_depart_help')),
          h('div.form-grid', field(t('vehicle_no'), vehicle), field(t('temp_c'), temp)),
          h('div.form-actions', h('button.btn.save-btn', { type: 'button', onclick: async (e) => {
            if (!vehicle.value.trim()) { flash(vehicle); return; }
            if (temp.value === '' || !isFinite(Number(temp.value))) { flash(temp); return; }
            const btn = e.currentTarget; btn.disabled = true;
            try { await act('trips.depart', { trip_id: trip.trip_id, vehicle: vehicle.value.trim(), temp: Number(temp.value) }); toast(t('trip_departed'), 'ok'); loadList(true); if (trip.driver_id === Data.user.user_id) setTimeout(() => Gps.start(), 4000); }
            catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
          } }, t('trip_depart'))));
      }
    }
    const leftLine = trip.departed_at ? h('small.trip-left', '🚚 ' + t('trip_departed_at', { t: time(trip.departed_at) }),
      trip.vehicle ? ' · ' + t('vehicle_no') + ': ' : '', trip.vehicle ? h('bdi', trip.vehicle) : '', trip.temp !== '' && trip.temp !== undefined ? ' · 🌡 ' + fmtNum(trip.temp) + '°' : '') : null;
    const actions = h('div.form-actions');
    const [allBtn, allBox] = toggle(t('load_all'), () => tripLoad(trip));
    if (trip.stops.length > 1) actions.append(allBtn);
    // distribution prints the invoice of each shop of the trip for the driver
    const watching = tab === 'watch';
    if (manage && !watching && trip.status !== 'cancelled' && trip.stops.some((s) => (s.load || []).length)) {
      actions.append(h('button.btn.secondary', { type: 'button', onclick: () => printDistInvoice(trip, driverName, shopName) }, '🖨 ' + t('dinv_print')));
    }
    if (manage && !watching && trip.status === 'preparing' && !trip.stops.some((s) => s.loaded_at)) {
      actions.append(h('button.btn.secondary', { type: 'button', onclick: async () => {
        try { await act('trips.cancel', { trip_id: trip.trip_id }); toast(t('trip_cancelled'), 'ok'); } catch (e) { toast(errText(e), 'err'); }
      } }, t('trip_cancel')));
    }
    return h('div.req-card', h('div.card-head', h('b', trip.trip_id), h('span', '🚚 ', h('bdi', driverName)), h('span.muted.num', fmtDate(String(trip.created_at).slice(0, 10))),
      h('span', { class: 'pill ' + (PILL[trip.status] || '') }, t('trip_st_' + trip.status))), trip.note ? h('p.muted', trip.note) : null, leftLine, ...stops, departBox, actions, allBox);
  }

  root.replaceChildren(...parts);
  show();
  const timer = setInterval(() => { if (!busy && awake()) loadList(true); }, 20000);
  // a step or a trip sent (or refused): the lists follow
  const onOutbox = () => { if (tab === 'new') drawNew(true); else loadList(true); };
  window.addEventListener('moro:outbox', onOutbox);
  cleanup = () => { clearInterval(timer); window.removeEventListener('moro:outbox', onOutbox); cleanup = null; };
}

export function dispose() { if (cleanup) cleanup(); }

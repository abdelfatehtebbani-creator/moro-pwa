'use strict';
// Shop orders made in MORO: the cashier sends, distribution approves, each line goes to its department or store.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env() {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'FLOUR', category: 'Food', unit: 'BAG', min_stock: 0, active: true, store: 'DRY' },
                   { item_id: 'I0002', name: 'BAKLAVA BOX', category: 'Food', unit: 'BOX', min_stock: 0, active: true, store: 'FINAL', dept: 'P001' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Baklava section', kind: 'section', active: true },
                     { party_id: 'P002', name: 'Shop A', kind: 'shop', active: true },
                     { party_id: 'P003', name: 'Shop B', kind: 'shop', active: true }]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 10, unit: 'BAG' }, { item_id: 'I0002', qty: 3, unit: 'BOX' }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = { admin: g.api('auth.login', { username: 'admin', pin: '1234' }).data.token };
  // these tests follow the departments handing their products themselves (the switch off); the auto handing has its own test
  assert.equal(g.api('settings.deptHandAuto', { auto: false }, tok.admin).ok, true);
  const user = (username, role, extra) => {
    g.api('users.save', { username, display_name: username, role, pin: '5678' }, tok.admin);
    const id = g.rows('Users').find((u) => u.username === username).user_id;
    if (extra) { const r = g.api('users.save', Object.assign({ user_id: id }, extra), tok.admin); assert.equal(r.ok, true, JSON.stringify(r)); }
    tok[username] = g.api('auth.login', { username, pin: '5678' }).data.token;
    // a driver works on shift (loads, leaves, delivers)
    if (role === 'driver') g.api('fleet.add', { client_id: 'shift-' + username, kind: 'start', plate: '931287' }, tok[username]);
    return id;
  };
  user('cashier', 'cashier', { shop: 'P002' });
  user('dist', 'distribution');
  user('baklava', 'section_head', { depts: ['P001'] });   // every store ticked (the default): still only their department
  user('store', 'storekeeper', { stores: ['DRY'] });
  user('prod', 'production', { stores: [] });
  const bal = (id) => Number(g.rows('Balances').find((b) => b.item_id === id).qty);
  return { g, tok, user, bal };
}

test('orders: one cashier per shop; a draft is sent for the next day; distribution approves; lines go to their department or store', () => {
  const { g, tok, user, bal } = env();
  g.api('users.save', { username: 'cashier2', display_name: 'c2', role: 'cashier', pin: '5678' }, tok.admin);
  const c2 = g.rows('Users').find((u) => u.username === 'cashier2').user_id;
  assert.equal(g.api('users.save', { user_id: c2, shop: 'P002' }, tok.admin).error.code, 'shop_taken');
  assert.equal(g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }] }, tok.dist).error.code, 'forbidden');

  const d = g.api('orders.save', { client_id: 'c1', lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 5 }] }, tok.cashier).data.order;
  assert.equal(d.status, 'draft');
  assert.equal(g.api('orders.list', {}, tok.dist).data.length, 0, 'a draft is only the cashier’s');
  const s = g.api('orders.save', { order_id: d.order_id, lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 5 }], send: true }, tok.cashier).data.order;
  assert.equal(s.status, 'sent');
  assert.equal(s.delivery_date > s.order_date, true);
  assert.equal(g.api('data.bootstrap', {}, tok.dist).data.orders_pending, 1);
  // nothing to prepare before approval
  assert.equal(g.api('shop.list', {}, tok.baklava).data.length, 0);
  assert.equal(g.api('orders.approve', { order_id: d.order_id }, tok.cashier).error.code, 'forbidden');

  const a = g.api('orders.approve', { order_id: d.order_id, lines: [{ line_no: 2, qty: 2 }] }, tok.dist);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(a.data.order.lines.map((l) => l.approved_qty), [4, 2]);
  // a number on "Prepare orders" for those who prepare its lines
  const todo = (who) => g.api('data.bootstrap', {}, tok[who]).data.shop_todo;
  assert.deepEqual([todo('baklava'), todo('store'), todo('dist')], [1, 1, 0]);
  // the department head sees the baklava line, the storekeeper the flour line, the production manager both
  const view = (who) => g.api('shop.list', {}, tok[who]).data.map((l) => [l.item_id, l.can]);
  assert.deepEqual(view('baklava'), [['I0002', true]]);
  assert.deepEqual(view('store'), [['I0001', true]]);
  assert.deepEqual(view('prod'), [['I0001', false], ['I0002', true]]);   // the production manager: departments only
  const lines = g.api('shop.list', {}, tok.prod).data;
  const flour = lines.find((l) => l.item_id === 'I0001'), box = lines.find((l) => l.item_id === 'I0002');
  assert.equal(g.api('shop.hand', { date: '2026-11-01', client_id: 'h0', lines: [{ line_id: flour.line_id, qty: 1 }] }, tok.prod).error.code, 'store_forbidden');
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h1', lines: [{ line_id: box.line_id, qty: 2 }] }, tok.baklava);
  assert.equal(bal('I0002'), 1);
  // more than the final products stock: the department hands it at once and what is short is recorded as made
  // (decided 2026-11-18: no production step when the product is made for an order)
  const o2 = g.api('orders.save', { lines: [{ item_id: 'I0002', qty: 5 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o2.order_id }, tok.dist);
  const big = g.api('shop.list', {}, tok.baklava).data.find((l) => l.order_id === o2.order_id);
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h2', lines: [{ line_id: big.line_id, qty: 5 }] }, tok.baklava);
  assert.equal(bal('I0002'), 0, '1 from the stock and 4 made: all handed');
  const made = g.rows('Movements').filter((m) => m.kind === 'PROD_OUTPUT' && m.item_id === 'I0002');
  assert.deepEqual(made.map((m) => Number(m.qty)), [4]);
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h2', lines: [{ line_id: big.line_id, qty: 5 }] }, tok.baklava);
  assert.equal(g.rows('Movements').filter((m) => m.kind === 'PROD_OUTPUT' && m.item_id === 'I0002').length, 1, 'pressed twice: made once');
  g.api('shop.unavailable', { line_id: flour.line_id, reason: 'Not today' }, tok.store);
  const o = g.api('orders.list', {}, tok.cashier).data.find((x) => x.order_id === d.order_id);
  assert.equal(o.status, 'ready');
  assert.deepEqual(o.lines.map((l) => [l.status, l.handed_qty]), [['unavailable', 0], ['handed', 2]]);
});

test('orders: distribution rejects with a reason; the cashier cancels only a draft; another shop does not see it', () => {
  const { g, tok, user } = env();
  user('cashierb', 'cashier', { shop: 'P003' });
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.cancel', { order_id: o.order_id }, tok.cashier).error.code, 'not_found');
  assert.equal(g.api('orders.list', {}, tok.cashierb).data.length, 0);
  assert.equal(g.api('orders.reject', { order_id: o.order_id }, tok.dist).error.code, 'reason_required');
  assert.equal(g.api('orders.reject', { order_id: o.order_id, reason: 'Duplicate' }, tok.dist).ok, true);
  assert.equal(g.api('orders.list', {}, tok.cashier).data[0].reason, 'Duplicate');
  const d = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }] }, tok.cashier).data.order;
  assert.equal(g.api('orders.cancel', { order_id: d.order_id }, tok.cashier).ok, true);
});

test('a final product’s shelf life: set with its price, its expiry worked out at each production', () => {
  const { g, tok } = env();
  assert.equal(g.api('items.save', { item_id: 'I0002', name: 'BAKLAVA BOX', store: 'FINAL', unit: 'BOX', shelf_days: 2.5 }, tok.admin).error.code, 'shelf_invalid');
  assert.equal(g.api('items.save', { item_id: 'I0002', name: 'BAKLAVA BOX', store: 'FINAL', unit: 'BOX', shelf_days: 3 }, tok.cashier).error.code, 'forbidden');
  assert.equal(g.api('items.save', { item_id: 'I0002', name: 'BAKLAVA BOX', store: 'FINAL', unit: 'BOX', shelf_days: 3 }, tok.admin).ok, true);
  const r = g.api('production.post', { product: 'BAKLAVA BOX', qty: 4, date: '2026-11-30', client_id: 'p1' }, tok.baklava);
  assert.equal(r.ok, true, JSON.stringify(r));
  const out = g.rows('Movements').find((m) => m.kind === 'PROD_OUTPUT');
  assert.equal(String(out.expiry), '2026-12-03');
  assert.equal(String(g.rows('Balances').find((b) => b.item_id === 'I0002').last_expiry), '2026-12-03');
  // no shelf life: no expiry
  g.api('items.save', { item_id: 'I0002', name: 'BAKLAVA BOX', store: 'FINAL', unit: 'BOX', shelf_days: '' }, tok.admin);
  g.api('production.post', { product: 'BAKLAVA BOX', qty: 1, date: '2026-11-30', client_id: 'p2' }, tok.baklava);
  assert.equal(String(g.rows('Movements').filter((m) => m.kind === 'PROD_OUTPUT')[1].expiry || ''), '');
});

test('production without a recipe: a final product’s stock goes up, nothing is taken', () => {
  const { g, tok, bal } = env();
  const r = g.api('production.post', { product: 'BAKLAVA BOX', qty: 4, date: '2026-11-01', client_id: 'p1' }, tok.baklava);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(bal('I0002'), 7);
  assert.equal(bal('I0001'), 10);
  assert.equal(g.api('production.post', { product: 'NO SUCH THING', qty: 1, date: '2026-11-01' }, tok.baklava).error.code, 'recipe_missing');
});

test('the admin loads, leaves, delivers and receives in the driver’s and the cashier’s place; recorded as done by the admin', () => {
  const { g, tok, user } = env();
  user('driver', 'driver');
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }], send: true }, tok.cashier).data.order;
  const driverId = g.rows('Users').find((u) => u.username === 'driver').user_id;
  const adminId = g.rows('Users').find((u) => u.role === 'admin').user_id;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const line = g.api('shop.list', {}, tok.store).data[0];
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h', lines: [{ line_id: line.line_id, qty: 4 }] }, tok.store);
  const trip = g.api('trips.save', { driver_id: driverId, order_ids: [o.order_id] }, tok.dist).data.trip;
  // another user who is not the trip's driver may not
  user('driver2', 'driver');
  assert.equal(g.api('trips.load', { trip_id: trip.trip_id, order_id: o.order_id }, tok.driver2).error.code, 'not_found');
  const ld = g.api('trips.load', { trip_id: trip.trip_id, order_id: o.order_id }, tok.admin);
  assert.equal(ld.ok, true, JSON.stringify(ld));
  assert.equal(g.rows('TripStops').find((x) => x.trip_id === trip.trip_id).loaded_by, adminId);
  assert.equal(g.api('trips.depart', { trip_id: trip.trip_id, vehicle: 'Q 7', temp: 4 }, tok.admin).ok, true);
  assert.equal(g.rows('Trips').find((x) => x.trip_id === trip.trip_id).departed_by, adminId);
  assert.equal(String(g.rows('Users').find((u) => u.user_id === adminId).vehicle || ''), '', 'the vehicle stays the driver’s');
  assert.equal(g.api('trips.deliver', { trip_id: trip.trip_id, order_id: o.order_id }, tok.admin).ok, true);
  assert.equal(g.rows('TripStops').find((x) => x.trip_id === trip.trip_id).delivered_by, adminId);
  // the cashier of another shop may not receive it; the admin may
  const r = g.api('orders.receive', { order_id: o.order_id, temp: 5, lines: [{ line_no: 1, qty: 4 }] }, tok.admin);
  assert.equal(r.ok, true, JSON.stringify(r));
  const ord = g.rows('Orders').find((x) => x.order_id === o.order_id);
  assert.deepEqual([ord.status, ord.received_by], ['received', adminId]);
  assert.ok(g.rows('Audit').some((a) => a.action === 'trip_loaded' && a.user_id === adminId));
});

test('trips: distribution sends ready orders with a driver; loaded then delivered; the cashier receives, less needs a reason', () => {
  const { g, tok, user } = env();
  user('driver', 'driver');
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }], send: true }, tok.cashier).data.order;
  const driverId = g.rows('Users').find((u) => u.username === 'driver').user_id;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  assert.equal(g.api('trips.save', { driver_id: driverId, order_ids: [o.order_id] }, tok.dist).error.code, 'order_not_ready');
  const line = g.api('shop.list', {}, tok.store).data[0];
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h', lines: [{ line_id: line.line_id, qty: 4 }] }, tok.store);
  assert.deepEqual(g.api('orders.list', { status: 'ready' }, tok.dist).data.map((x) => x.order_id), [o.order_id]);
  assert.equal(g.api('trips.save', { driver_id: driverId, order_ids: [o.order_id] }, tok.cashier).error.code, 'forbidden');
  const trip = g.api('trips.save', { driver_id: driverId, order_ids: [o.order_id], vehicle: 'Q 999' }, tok.dist).data.trip;
  assert.equal(trip.stops.length, 1);
  assert.equal(trip.vehicle, 'Q 999', 'distribution chose the vehicle');
  assert.equal(g.api('trips.list', {}, tok.driver).data.length, 1);
  // «My trips» of a driver as the driver sees them: whoever follows the drivers (trips.watch) or distribution; nobody else
  user('watcher', 'cashier');
  const wid = g.rows('Users').find((u) => u.username === 'watcher').user_id;
  assert.equal(g.api('trips.list', { driver_id: driverId }, tok.watcher).error.code, 'forbidden');
  assert.equal(g.api('trips.drivers', {}, tok.watcher).error.code, 'forbidden');
  assert.equal(g.api('users.save', { user_id: wid, username: 'watcher', display_name: 'watcher', role: 'cashier', caps: ['trips.watch'] }, tok.admin).ok, true);
  tok.watcher = g.api('auth.login', { username: 'watcher', pin: '5678' }).data.token;
  assert.deepEqual(g.api('trips.list', { driver_id: driverId }, tok.watcher).data.map((x) => x.trip_id), [trip.trip_id]);
  assert.equal(g.api('trips.list', {}, tok.watcher).data.length, 0);
  assert.equal(g.api('trips.load', { trip_id: trip.trip_id, order_id: o.order_id }, tok.watcher).error.code, 'forbidden', 'following only');
  assert.deepEqual(g.api('trips.list', { driver_id: driverId, open: true }, tok.dist).data.map((x) => x.trip_id), [trip.trip_id]);
  assert.equal(g.api('trips.deliver', { trip_id: trip.trip_id, order_id: o.order_id }, tok.driver).error.code, 'stop_not_loaded');
  assert.equal(g.api('trips.load', { trip_id: trip.trip_id, order_id: o.order_id }, tok.driver).ok, true);
  assert.equal(g.api('trips.cancel', { trip_id: trip.trip_id }, tok.dist).error.code, 'trip_loaded');
  assert.equal(g.api('orders.receive', { order_id: o.order_id }, tok.cashier).error.code, 'not_found', 'not delivered yet');
  // no delivery before the driver leaves; leaving needs the vehicle and the temperature
  assert.equal(g.api('trips.deliver', { trip_id: trip.trip_id, order_id: o.order_id }, tok.driver).error.code, 'trip_not_departed');
  assert.equal(g.api('trips.depart', { trip_id: trip.trip_id, vehicle: 'Q 123', temp: '' }, tok.driver).error.code, 'temp_invalid');
  assert.equal(g.api('trips.depart', { trip_id: trip.trip_id, vehicle: '', temp: 4 }, tok.driver).error.code, 'vehicle_required');
  const dep = g.api('trips.depart', { trip_id: trip.trip_id, vehicle: 'Q 123', temp: '4.5' }, tok.driver).data.trip;
  assert.deepEqual([dep.vehicle, Number(dep.temp), !!dep.departed_at], ['Q 123', 4.5, true]);
  // on the road: the driver's phone shares its position; distribution sees the driver on the map, the cashier does not
  assert.ok(g.api('online.where', { lat: 25.3, lng: 51.5 }, tok.driver).data.sharing >= 1, 'the trip on its way (and the shift)');
  const dm = g.api('trips.map', {}, tok.dist).data.drivers;
  assert.deepEqual([dm.length, dm[0].pos.lat, dm[0].trips[0].trip_id], [1, 25.3, trip.trip_id]);
  assert.equal(g.api('trips.map', {}, tok.cashier).error.code, 'forbidden');
  // the next trip offers the driver's last vehicle; the company's vehicles are loaded once
  assert.equal(g.api('trips.drivers', {}, tok.dist).data.find((d) => d.user_id === driverId).vehicle, 'Q 123');
  assert.ok(g.rows('Vehicles').some((v) => String(v.plate) === '931287'));
  assert.equal(g.api('trips.deliver', { trip_id: trip.trip_id, order_id: o.order_id }, tok.driver).data.trip.status, 'completed');
  assert.equal(g.api('orders.receive', { order_id: o.order_id, temp: 5, lines: [{ line_no: 1, qty: 3 }] }, tok.cashier).error.code, 'reason_required');
  assert.equal(g.api('orders.receive', { order_id: o.order_id, temp: 5, lines: [{ line_no: 1, qty: 5, reason: 'other' }] }, tok.cashier).error.code, 'qty_too_much');
  assert.equal(g.api('orders.receive', { order_id: o.order_id, lines: [{ line_no: 1, qty: 4 }] }, tok.cashier).error.code, 'temp_invalid', 'the arrival temperature is needed');
  const r = g.api('orders.receive', { order_id: o.order_id, temp: 5, lines: [{ line_no: 1, qty: 3, reason: 'damaged', note: 'one bag torn' }] }, tok.cashier).data.order;
  assert.equal(r.status, 'received');
  assert.deepEqual([r.lines[0].received_qty, r.lines[0].short_reason], [3, 'damaged']);
  // the dispatching record (food safety): one row per product loaded, with the trip's vehicle, temperature and times
  user('fsafe', 'food_safety');
  const disp = g.api('report.dispatch', { from: '2000-01-01', to: '2099-12-31' }, tok.fsafe).data;
  assert.equal(disp.rows.length, 1);
  const row = disp.rows[0];
  assert.deepEqual([row.item_id, row.qty, row.shop_party_id, row.vehicle, row.temp, row.driver, row.received_by, row.handed_by],
    ['I0001', 4, 'P002', 'Q 123', 4.5, 'driver', 'cashier', 'dist']);
  assert.equal(row.arrival_temp, 5);
  assert.ok(row.loaded && row.departed && Array.isArray(row.batches));
  assert.equal(g.api('report.dispatch', {}, tok.cashier).error.code, 'forbidden');
  // the quality officer's review of the day
  assert.equal(g.api('dispatch.review', { date: row.date, ok: 'yes' }, tok.fsafe).error.code, 'nothing_to_save');
  assert.equal(g.api('dispatch.review', { date: row.date, ok: false, note: 'temp missing' }, tok.fsafe).ok, true);
  assert.equal(g.api('dispatch.review', { date: row.date, ok: true, note: 'ok' }, tok.fsafe).ok, true);
  assert.deepEqual(g.api('report.dispatch', { from: row.date, to: row.date }, tok.fsafe).data.reviews.map((v) => [v.ok, v.note, v.by]), [[true, 'ok', 'fsafe']]);
  assert.equal(g.api('dispatch.review', { date: row.date, ok: true }, tok.dist).error.code, 'forbidden');
  // an officer with their own ticks, from before the record: the upgrade adds it
  const id = user('fsold', 'food_safety', { caps: ['batches.view', 'report.trace'] });
  assert.equal(g.api('report.dispatch', {}, tok.fsold).error.code, 'forbidden');
  g.run('Perm.addRoleLeaves({ food_safety: ["report.dispatch", "dispatch.review"] }); Repo.reset();');
  assert.deepEqual(String(g.rows('Users').find((u) => u.user_id === id).caps).split(',').sort(), ['batches.view', 'dispatch.review', 'report.dispatch', 'report.trace']);
  // the invoice: from what was received, at the item's price, frozen; an item without a price stops it
  assert.equal(g.api('invoices.create', { order_id: o.order_id }, tok.cashier).error.code, 'forbidden');
  assert.equal(g.api('invoices.create', { order_id: o.order_id }, tok.dist).error.code, 'diff_not_accepted');
  g.api('orders.acceptDiff', { order_id: o.order_id, lines: [{ line_no: 1, decision: 'lost' }] }, tok.dist);
  assert.equal(g.api('invoices.create', { order_id: o.order_id }, tok.dist).error.code, 'price_missing');
  g.seed('Movements', [{ movement_id: 'M900001', date: '2026-10-01', kind: 'RECEIPT', item_id: 'I0001', qty: 10, unit: 'BAG', amount: 130, final_amount: 125, status: 'active' }]);
  const inv = g.api('invoices.create', { order_id: o.order_id }, tok.dist).data.invoice;
  assert.deepEqual([inv.total_store, inv.total_final, inv.total, inv.items[0].qty, inv.items[0].price], [37.5, 0, 37.5, 3, 12.5]);
  assert.equal(g.api('invoices.create', { order_id: o.order_id }, tok.dist).error.code, 'order_not_received');
  g.seed('Movements', [{ movement_id: 'M900002', date: '2026-10-30', kind: 'RECEIPT', item_id: 'I0001', qty: 1, unit: 'BAG', amount: 99, final_amount: 99, status: 'active' }]);
  assert.equal(g.api('invoices.get', { invoice_id: inv.invoice_id }, tok.dist).data.total, 37.5, 'the price stays as it was');
  const rep = g.api('orders.report', {}, tok.dist).data;
  assert.equal(rep.invoices[0].total, 37.5);
  assert.equal(rep.orders.find((x) => x.order_id === o.order_id).lines[0].short_reason, 'damaged');
  assert.equal(g.api('orders.list', {}, tok.cashier).data.find((x) => x.order_id === o.order_id).status, 'invoiced');
});

test('cashier shift: the cashier chooses the shop they work in; another cashier cannot take it until the shift ends', () => {
  const { g, tok, user } = env();
  user('cash2', 'cashier');
  assert.equal(g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }] }, tok.cash2).error.code, 'cashier_no_shop');
  assert.equal(g.api('orders.shift', { shop: 'P002' }, tok.cash2).error.code, 'shop_taken');
  assert.equal(g.api('orders.shiftEnd', { amount: 0 }, tok.cashier).ok, true);
  assert.equal(g.api('orders.shift', { shop: 'P002' }, tok.cash2).ok, true);
  assert.equal(g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cash2).data.order.shop_party_id, 'P002');
});

test('a shift left open is closed when the working day starts (05:00), whenever it was opened; one opened after stays', () => {
  const { g, tok, user } = env();
  user('cash2', 'cashier');
  assert.equal(g.api('orders.shift', { shop: 'P003' }, tok.cash2).ok, true);
  const c2 = g.rows('Users').find((u) => u.username === 'cash2').user_id;
  const at = g.run('Orders.lastDayStart()');
  assert.match(at, /T05:00:00$/);
  // the shift was opened a minute before the day started: closed by the next request
  g.run("var s = Repo.all('Shifts').filter(function (x) { return !x.closed_at; }).pop(); Repo.update('Shifts', 'shift_id', s.shift_id, { opened_at: '" + at.slice(0, 10) + "T04:59:00' }); Settings.set('shift_autoclose_at', ''); Repo.flush(); Repo.reset();");
  assert.equal(g.api('orders.list', {}, tok.dist).ok, true);
  const s = g.rows('Shifts').filter((x) => x.user_id === c2).pop();
  assert.equal(String(s.closed_at).slice(0, 19), at);
  assert.equal(s.amount, '');
  assert.equal(g.rows('Users').find((u) => u.user_id === c2).shop, '');
  assert.ok(g.rows('Audit').some((a) => a.action === 'shift_autoclose' && a.entity_id === s.shift_id));
  // a shift opened after the day started stays open (the next 05:00 closes it), and it is done once a day
  assert.equal(g.api('orders.shift', { shop: 'P003' }, tok.cash2).ok, true);
  assert.equal(g.api('orders.list', {}, tok.dist).ok, true);
  assert.equal(g.rows('Shifts').filter((x) => x.user_id === c2 && !x.closed_at).length, 1);
});

test('a cashier opening a shift in another shop: the old one closes and the accountants are told', () => {
  const { g, tok, user } = env();
  user('cash2', 'cashier');
  user('acc', 'accountant');
  assert.equal(g.api('orders.shift', { shop: 'P003' }, tok.cash2).ok, true);
  g.api('orders.shiftEnd', { amount: 0 }, tok.cashier);
  assert.equal(g.api('orders.shift', { shop: 'P002' }, tok.cash2).ok, true);
  assert.ok(g.rows('Audit').some((a) => a.action === 'shift_close_moved'));
});

test('one open shift per cashier: a double press keeps one shift; ending it leaves none open', () => {
  const { g, tok, user } = env();
  user('cash2', 'cashier');
  g.api('orders.shiftEnd', { amount: 0 }, tok.cashier);
  assert.equal(g.api('orders.shift', { shop: 'P002' }, tok.cash2).ok, true);
  assert.equal(g.api('orders.shift', { shop: 'P002' }, tok.cash2).ok, true);
  const mine = () => g.rows('Shifts').filter((s) => s.user_id === g.rows('Users').find((u) => u.username === 'cash2').user_id);
  assert.equal(mine().length, 1);
  assert.equal(g.api('orders.shiftEnd', { amount: 50 }, tok.cash2).ok, true);
  assert.deepEqual(mine().map((s) => [Boolean(s.closed_at), s.amount]), [[true, 50]]);
});

test('distribution accepts what was handed and closes the rest: the order goes on to the trips; nothing handed: closed', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const flour = g.api('shop.list', {}, tok.store).data[0];
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h', lines: [{ line_id: flour.line_id, qty: 1 }] }, tok.store);
  assert.equal(g.api('orders.closeShort', { order_id: o.order_id }, tok.cashier).error.code, 'forbidden');
  const r = g.api('orders.closeShort', { order_id: o.order_id, reason: 'No more' }, tok.dist).data.order;
  assert.equal(r.status, 'ready');
  assert.deepEqual(r.lines.map((l) => [l.status, l.handed_qty]), [['handed', 1], ['unavailable', 0]]);
  const o2 = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o2.order_id }, tok.dist);
  assert.equal(g.api('orders.closeShort', { order_id: o2.order_id }, tok.dist).data.order.status, 'cancelled');
});

test('notifications: each step of an order tells whoever acts next, and the menu numbers follow', () => {
  const { g, tok, user } = env();
  const driver = user('drv', 'driver');
  user('acc', 'accountant', { caps: ['invoices.manage'] });
  g.run('__sent = []; Push.toUsers = function (ids, m) { __sent.push({ to: ids.map(function (i) { return Repo.find("Users", "user_id", i).username; }).sort(), title: m.ar.title, page: m.page }); return ids.length; }');
  const sent = () => { const x = JSON.parse(g.run('JSON.stringify(__sent)')); g.run('__sent = []'); return x; };
  const todo = (who) => g.api('data.bootstrap', {}, tok[who]).data;
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  assert.deepEqual(sent().map((x) => [x.page, x.to.includes('dist')]), [['orderapprove', true]]);
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const s1 = sent();
  assert.ok(s1.some((x) => x.page === 'orders' && x.to.join() === 'cashier'), JSON.stringify(s1));
  assert.ok(s1.some((x) => x.page === 'shoporders'));
  const lines = g.api('shop.list', {}, tok.prod).data;
  const flour = lines.find((l) => l.item_id === 'I0001'), box = lines.find((l) => l.item_id === 'I0002');
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h1', lines: [{ line_id: flour.line_id, qty: 1 }] }, tok.store);
  assert.deepEqual(sent().map((x) => [x.page, x.title]), [['orderapprove', 'نقص في الطلبية ' + o.order_no]]);
  assert.equal(todo('dist').orders_pending, 1, 'an order short: distribution decides');
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h2', lines: [{ line_id: box.line_id, qty: 2 }] }, tok.baklava);
  assert.deepEqual(sent().map((x) => x.page), [], 'still short of flour: told once already');
  g.api('orders.closeShort', { order_id: o.order_id, reason: 'No more' }, tok.dist);
  const s2 = sent();
  assert.deepEqual(s2.map((x) => [x.page, x.to.join()]), [['orders', 'cashier'], ['trips', 'admin']]);
  assert.deepEqual([todo('dist').order_todo.trips, todo('dist').orders_pending], [1, 0]);
  const trip = g.api('trips.save', { driver_id: driver, order_ids: [o.order_id] }, tok.dist).data.trip;
  assert.deepEqual(sent().map((x) => [x.page, x.to.join()]), [['trips', 'drv']]);
  assert.equal(todo('drv').order_todo.trips, 1);
  // the driver sees the load of each stop: what was handed
  const mine = g.api('trips.list', { open: true }, tok.drv).data[0];
  assert.deepEqual(mine.stops[0].load.map((x) => [x.item_id, x.qty]), [['I0001', 1], ['I0002', 2]]);
  g.api('trips.load', { trip_id: trip.trip_id, order_id: o.order_id }, tok.drv);
  assert.deepEqual(sent().map((x) => [x.page, x.to.join()]), [['orders', 'cashier']]);
  g.api('trips.depart', { trip_id: trip.trip_id, vehicle: 'V1', temp: 5 }, tok.drv);
  g.api('trips.deliver', { trip_id: trip.trip_id, order_id: o.order_id }, tok.drv);
  assert.deepEqual(sent().map((x) => [x.page, x.to.join()]), [['orders', 'cashier']]);
  assert.deepEqual([todo('cashier').order_todo.orders, todo('drv').order_todo.trips], [1, 0]);
  g.api('orders.receive', { order_id: o.order_id, temp: 5, lines: [{ line_no: 1, qty: 0, reason: 'damaged' }] }, tok.cashier);
  // received short: distribution reviews the difference first, then the invoicing is told
  assert.deepEqual(sent().map((x) => [x.page, x.to.includes('dist')]), [['orderapprove', true]]);
  assert.equal(todo('acc').order_todo.invoices, 0);
  g.api('orders.acceptDiff', { order_id: o.order_id, lines: [{ line_no: 1, decision: 'lost' }] }, tok.dist);
  const s3 = sent();
  assert.deepEqual(s3.map((x) => x.page), ['invoices']);
  assert.ok(s3[0].to.includes('acc'));
  assert.deepEqual([todo('acc').order_todo.invoices, todo('cashier').order_todo.orders], [1, 0]);
});

test('an order decided already says so (a second press, or two people at once)', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id }, tok.dist).ok, true);
  const again = g.api('orders.approve', { order_id: o.order_id }, tok.dist).error;
  assert.deepEqual([again.code, again.detail], ['order_decided', 'approved']);
  assert.equal(g.api('orders.reject', { order_id: o.order_id, reason: 'x' }, tok.dist).error.code, 'order_decided');
  assert.equal(g.api('orders.approve', { order_id: 'NOPE' }, tok.dist).error.code, 'not_found');
});

test('trips: no delivery before every order of the trip is loaded', () => {
  const { g, tok, user } = env();
  const driver = user('drv', 'driver');
  const ready = () => {
    const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
    g.api('orders.approve', { order_id: o.order_id }, tok.dist);
    const l = g.api('shop.list', {}, tok.store).data.find((x) => x.order_id === o.order_id);
    g.api('shop.hand', { date: '2026-11-01', client_id: 'h' + o.order_id, lines: [{ line_id: l.line_id, qty: 1 }] }, tok.store);
    return o.order_id;
  };
  const a = ready(), b = ready();
  const trip = g.api('trips.save', { driver_id: driver, order_ids: [a, b] }, tok.dist).data.trip;
  g.api('trips.load', { trip_id: trip.trip_id, order_id: a }, tok.drv);
  assert.equal(g.api('trips.deliver', { trip_id: trip.trip_id, order_id: a }, tok.drv).error.code, 'trip_not_all_loaded');
  g.api('trips.load', { trip_id: trip.trip_id, order_id: b }, tok.drv);
  g.api('trips.depart', { trip_id: trip.trip_id, vehicle: 'V1', temp: 5 }, tok.drv);
  assert.equal(g.api('trips.deliver', { trip_id: trip.trip_id, order_id: a }, tok.drv).ok, true);
});

test('a receipt short waits for distribution: back to the store or lost, then the invoice', () => {
  const { g, tok, user, bal } = env();
  const driver = user('drv', 'driver');
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 5 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const ls = g.api('shop.list', {}, tok.prod).data;
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h1', lines: [{ line_id: ls.find((l) => l.item_id === 'I0001').line_id, qty: 5 }] }, tok.store);
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h2', lines: [{ line_id: ls.find((l) => l.item_id === 'I0002').line_id, qty: 2 }] }, tok.baklava);
  const trip = g.api('trips.save', { driver_id: driver, order_ids: [o.order_id] }, tok.dist).data.trip;
  g.api('trips.load', { trip_id: trip.trip_id, order_id: o.order_id }, tok.drv);
  g.api('trips.depart', { trip_id: trip.trip_id, vehicle: 'V1', temp: 5 }, tok.drv);
  g.api('trips.deliver', { trip_id: trip.trip_id, order_id: o.order_id }, tok.drv);
  g.api('orders.receive', { order_id: o.order_id, temp: 5, lines: [{ line_no: 1, qty: 3, reason: 'loading_error' }, { line_no: 2, qty: 1, reason: 'damaged' }] }, tok.cashier);
  assert.equal(bal('I0001'), 5);
  assert.equal(g.api('data.bootstrap', {}, tok.dist).data.orders_pending, 1, 'a difference to review');
  assert.equal(g.api('invoices.create', { order_id: o.order_id }, tok.dist).error.code, 'diff_not_accepted');
  assert.equal(g.api('orders.acceptDiff', { order_id: o.order_id, lines: [{ line_no: 1, decision: 'returned' }] }, tok.dist).error.code, 'decision_required');
  assert.equal(g.api('orders.acceptDiff', { order_id: o.order_id, lines: [] }, tok.cashier).error.code, 'forbidden');
  const res = g.api('orders.acceptDiff', { order_id: o.order_id, lines: [{ line_no: 1, decision: 'returned' }, { line_no: 2, decision: 'lost' }] }, tok.dist);
  assert.equal(res.ok, true, JSON.stringify(res));
  const r = res.data.order;
  assert.equal(r.diff_status, 'accepted');
  assert.deepEqual(r.lines.map((l) => l.short_decision), ['returned', 'lost']);
  assert.equal(bal('I0001'), 5, 'the 2 bags wait in quarantine, not in the stock');
  const q = g.api('returns.list', { status: 'quarantine' }, tok.prod).data;
  assert.deepEqual(q.map((x) => [x.item_id, x.qty, x.source, x.reason]), [['I0001', 2, 'diff', 'loading_error']]);
  g.api('returns.decide', { lines: [{ return_id: q[0].return_id, decision: 'available' }] }, tok.prod);
  assert.equal(bal('I0001'), 5, 'fit: waits for the store to confirm');
  const w = g.api('returns.list', { status: 'to_store' }, tok.store).data;
  assert.deepEqual(w.map((x) => x.return_id), [q[0].return_id]);
  assert.equal(g.api('returns.receive', { return_id: q[0].return_id, qty: 2 }, tok.store).ok, true);
  assert.equal(bal('I0001'), 7, 'confirmed: back in the stock');
  assert.equal(bal('I0002'), 1, 'the damaged box does not');
  assert.equal(g.api('orders.acceptDiff', { order_id: o.order_id, lines: [] }, tok.dist).error.code, 'order_decided');
  assert.equal(g.api('data.bootstrap', {}, tok.dist).data.orders_pending, 0);
});

test('the sheet menu lists numbers used twice and changes nothing', () => {
  const { g, tok } = env();
  assert.deepEqual(JSON.parse(g.run('JSON.stringify(Recovery.duplicates())')), []);
  g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier);
  g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 2 }], send: true }, tok.cashier);
  const o = g.rows('Orders');
  const sh = g.spreadsheet.sheets.Orders.data;                       // two orders, one number (the old bug)
  sh[2][sh[0].indexOf('order_no')] = o[0].order_no;
  g.run('Repo.reset()');
  const before = JSON.stringify(g.rows('Orders'));
  const d = JSON.parse(g.run('JSON.stringify(Recovery.duplicates())'));
  assert.deepEqual(d.map((x) => [x.sheet, x.key, x.value, x.rows]), [['Orders', 'order_no', o[0].order_no, [2, 3]]]);
  assert.equal(JSON.stringify(g.rows('Orders')), before);
});

test('returns: the cashier sends goods back, they wait in quarantine, the production manager decides each item', () => {
  const { g, tok, bal } = env();
  assert.equal(g.api('returns.create', { client_id: 'r1', lines: [{ item_id: 'I0002', qty: 2 }] }, tok.cashier).error.code, 'return_reason_required');
  assert.equal(g.api('returns.create', { client_id: 'r1', lines: [{ item_id: 'I0002', qty: 2, reason: 'other' }] }, tok.cashier).error.code, 'return_note_required');
  assert.equal(g.api('returns.create', { client_id: 'r1', lines: [{ item_id: 'I0002', qty: 1, reason: 'unsold' }] }, tok.dist).error.code, 'forbidden');
  const lines = [{ item_id: 'I0002', qty: 2, reason: 'unsold' }, { item_id: 'I0002', qty: 1, reason: 'expired' }];
  const made = g.api('returns.create', { client_id: 'r1', lines }, tok.cashier).data.returns;
  assert.equal(g.api('returns.create', { client_id: 'r1', lines }, tok.cashier).data.duplicate, true, 'sent twice: kept once');
  assert.equal(bal('I0002'), 3, 'nothing in the stock yet');
  assert.equal(g.api('data.bootstrap', {}, tok.prod).data.order_todo.returns, 2);
  assert.equal(g.api('returns.decide', { lines: [{ return_id: made[0].return_id, decision: 'available' }] }, tok.cashier).error.code, 'forbidden');
  assert.equal(g.api('returns.decide', { lines: [{ return_id: made[0].return_id }] }, tok.prod).error.code, 'decision_required');
  g.api('returns.decide', { lines: [{ return_id: made[0].return_id, decision: 'available' }, { return_id: made[1].return_id, decision: 'expired', note: 'old' }] }, tok.prod);
  assert.equal(bal('I0002'), 3, 'the fit 2 wait for the store');
  assert.equal(g.api('returns.receive', { return_id: made[0].return_id, qty: 1 }, tok.admin).error.code, 'reason_required');
  assert.equal(g.api('returns.receive', { return_id: made[0].return_id, qty: 1, note: 'one box missing' }, tok.admin).ok, true);
  assert.equal(bal('I0002'), 4, 'one came in, the expired one is not back');
  assert.equal(g.api('returns.decide', { lines: [{ return_id: made[0].return_id, decision: 'damaged' }] }, tok.prod).error.code, 'return_decided');
  const mine = g.api('returns.list', {}, tok.cashier).data;
  assert.deepEqual(mine.map((r) => r.decision).sort(), ['available', 'expired']);
  assert.equal(g.api('data.bootstrap', {}, tok.prod).data.order_todo.returns, 0);
});

test('a special order: described by the cashier, routed by the production manager, made by its department, delivered to the customer, invoiced at the agreed price', () => {
  const { g, tok, user, bal } = env();
  const driver = user('drv', 'driver');
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(100000);
  const base = { kind: 'special', customer_name: 'Sara', customer_phone: '5555', delivery_date: '2099-01-02', delivery_time: '16:30', place: 'customer', address: 'Villa 3, map link' };
  const cake = { description: 'Birthday cake, blue, name Sara', qty: 1, unit: 'pc', price: 250, photos: [photo] };
  assert.equal(g.api('orders.save', Object.assign({}, base, { address: '', lines: [cake], send: true }), tok.cashier).error.code, 'address_required');
  assert.equal(g.api('orders.save', Object.assign({}, base, { lines: [Object.assign({}, cake, { price: '' })], send: true }), tok.cashier).error.code, 'price_required');
  assert.equal(g.api('orders.save', { lines: [{ description: 'x', qty: 1, price: 1 }], send: true }, tok.cashier).error.code, 'item_unknown', 'a normal order: catalogue only');
  const o = g.api('orders.save', Object.assign({}, base, { lines: [cake, { item_id: 'I0002', qty: 1 }], send: true }), tok.cashier).data.order;
  assert.deepEqual([o.kind, o.delivery_date, o.lines[0].item_id, o.lines[0].photos.length], ['special', '2099-01-02', '', 1]);
  assert.equal(g.api('photos.get', { photo_id: o.lines[0].photos[0] }, tok.prod).data.data, photo, 'the photo comes back whole');
  // distribution does not approve it; the production manager sees it and routes the cake
  assert.equal(g.api('orders.approve', { order_id: o.order_id }, tok.dist).error.code, 'special_needs_route');
  assert.equal(g.api('data.bootstrap', {}, tok.prod).data.orders_pending, 1);
  assert.deepEqual(g.api('orders.list', {}, tok.prod).data.map((x) => x.order_id), [o.order_id]);
  assert.equal(g.api('orders.route', { order_id: o.order_id, lines: [] }, tok.prod).error.code, 'dept_required');
  assert.equal(g.api('orders.route', { order_id: o.order_id, lines: [{ line_no: 1, dept: 'P001' }] }, tok.prod).ok, true);
  // the baklava department makes it: handed without any stock movement
  const lines = g.api('shop.list', {}, tok.baklava).data;
  const sp = lines.find((l) => l.special);
  assert.deepEqual([sp.description, sp.deadline], ['Birthday cake, blue, name Sara', '2099-01-02 16:30']);
  const moves = g.rows('Movements').length;
  g.api('shop.hand', { date: '2026-11-01', client_id: 'hs', lines: [{ line_id: sp.line_id, qty: 1 }] }, tok.baklava);
  g.api('shop.hand', { date: '2026-11-01', client_id: 'hs', lines: [{ line_id: sp.line_id, qty: 1 }] }, tok.baklava);
  assert.equal(g.rows('Movements').length, moves);
  g.api('shop.hand', { date: '2026-11-01', client_id: 'hb', lines: [{ line_id: lines.find((l) => !l.special).line_id, qty: 1 }] }, tok.baklava);
  assert.equal(bal('I0002'), 2);
  // the driver sees where and when, and delivering to the customer receives it
  const trip = g.api('trips.save', { driver_id: driver, order_ids: [o.order_id] }, tok.dist).data.trip;
  const stop = g.api('trips.list', { open: true }, tok.drv).data[0].stops[0];
  assert.deepEqual([stop.place, stop.address, stop.customer_phone, stop.delivery_time], ['customer', 'Villa 3, map link', '5555', '16:30']);
  g.api('trips.load', { trip_id: trip.trip_id, order_id: o.order_id }, tok.drv);
  g.api('trips.depart', { trip_id: trip.trip_id, vehicle: 'V1', temp: 5 }, tok.drv);
  g.api('trips.deliver', { trip_id: trip.trip_id, order_id: o.order_id }, tok.drv);
  const got = g.api('orders.list', {}, tok.cashier).data.find((x) => x.order_id === o.order_id);
  assert.equal(got.status, 'received');
  g.run("Repo.update('Items', 'item_id', 'I0002', { final_price: 10 }); Repo.flush()");
  const inv = g.api('invoices.create', { order_id: o.order_id }, tok.dist).data.invoice;
  assert.deepEqual(inv.items.map((x) => [x.description || x.item_id, x.amount]), [['Birthday cake, blue, name Sara', 250], ['I0002', 10]]);
  assert.equal(inv.shop_party_id, 'P002', 'invoiced to the shop that took it');
});

test('shortages: a storekeeper sees their own store only, purchasing sees all', () => {
  const { g, tok, user } = env();
  user('buyer', 'purchasing');
  g.api('users.save', { user_id: g.rows('Users').find((u) => u.username === 'store').user_id, caps: ['shop.view', 'shop.hand', 'shop.shortage'] }, tok.admin);
  tok.store = g.api('auth.login', { username: 'store', pin: '5678' }).data.token;
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 50 }, { item_id: 'I0002', qty: 50 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  assert.deepEqual(g.api('shop.list', { status: 'shortage' }, tok.store).data.map((l) => l.item_id), ['I0001']);
  assert.deepEqual(g.api('shop.list', { status: 'shortage' }, tok.buyer).data.map((l) => l.item_id).sort(), ['I0001', 'I0002']);
});

test('a special product sent to purchasing: from the store, bought at a final price, or not available', () => {
  const { g, tok, user, bal } = env();
  user('buyer', 'purchasing');
  const base = { kind: 'special', customer_name: 'Ali', delivery_date: '2099-01-02', delivery_time: '10:00', place: 'shop' };
  const o = g.api('orders.save', Object.assign({}, base, { send: true, lines: [{ description: 'Gold candles', qty: 2, unit: 'pc', price: 5 },
    { description: 'Flour for the cake', qty: 1, unit: 'bag', price: 1 }, { description: 'Rare toy', qty: 1, price: 9 }] }), tok.cashier).data.order;
  g.api('orders.route', { order_id: o.order_id, lines: [1, 2, 3].map((n) => ({ line_no: n, dept: 'PURCHASE' })) }, tok.prod);
  const mine = g.api('shop.list', { status: 'open', native: true }, tok.buyer).data;
  assert.equal(mine.length, 3);
  const [candles, flour, toy] = ['Gold candles', 'Flour for the cake', 'Rare toy'].map((d) => mine.find((l) => l.description === d));
  assert.equal(g.api('shop.hand', { client_id: 'x', lines: [{ line_id: candles.line_id, qty: 2 }] }, tok.buyer).error.code, 'purchase_not_decided');
  assert.equal(g.api('shop.purchase', { line_id: candles.line_id, choice: 'buy', price: 7.5 }, tok.buyer).ok, true);
  assert.equal(g.api('shop.purchase', { line_id: candles.line_id, choice: 'buy', price: 8 }, tok.buyer).error.code, 'purchase_decided');
  g.api('shop.purchase', { line_id: flour.line_id, choice: 'store', item_id: 'I0001', qty: 1 }, tok.buyer);
  g.api('shop.purchase', { line_id: toy.line_id, choice: 'unavailable', reason: 'none in town' }, tok.buyer);
  // bought: purchasing hands it; from the store: the storekeeper hands it from the stock
  g.api('shop.hand', { client_id: 'c', lines: [{ line_id: candles.line_id, qty: 2 }] }, tok.buyer);
  const fl = g.api('shop.list', { status: 'open', native: true }, tok.store).data.find((l) => l.line_id === flour.line_id);
  assert.deepEqual([fl.item_id, fl.reserved_qty], ['I0001', 1]);
  g.api('shop.hand', { client_id: 'f', lines: [{ line_id: flour.line_id, qty: 1 }] }, tok.store);
  assert.equal(bal('I0001'), 9);
  const v = g.api('orders.list', {}, tok.cashier).data.find((x) => x.order_id === o.order_id);
  assert.equal(v.status, 'ready');
  assert.deepEqual(v.lines.map((l) => [l.item_id, l.price, l.purchase]), [['', 7.5, 'buy'], ['I0001', 1, 'store'], ['', 9, 'unavailable']]);
});

test('a bought special product can go straight to the shop: an order of only that skips the trip', () => {
  const { g, tok, user } = env();
  user('buyer', 'purchasing');
  const base = { kind: 'special', customer_name: 'Ali', delivery_date: '2099-01-02', delivery_time: '10:00', place: 'shop', send: true };
  const only = g.api('orders.save', Object.assign({}, base, { lines: [{ description: 'Candles', qty: 2, price: 5 }] }), tok.cashier).data.order;
  const mixed = g.api('orders.save', Object.assign({}, base, { lines: [{ description: 'Balloons', qty: 1, price: 5 }, { item_id: 'I0001', qty: 1 }] }), tok.cashier).data.order;
  g.api('orders.route', { order_id: only.order_id, lines: [{ line_no: 1, dept: 'PURCHASE' }] }, tok.prod);
  g.api('orders.route', { order_id: mixed.order_id, lines: [{ line_no: 1, dept: 'PURCHASE' }] }, tok.prod);
  const mine = g.api('shop.list', { status: 'open', native: true }, tok.buyer).data;
  mine.forEach((l) => g.api('shop.purchase', { line_id: l.line_id, choice: 'buy', price: 6 }, tok.buyer));
  mine.forEach((l) => g.api('shop.hand', { client_id: 'd' + l.line_id, lines: [{ line_id: l.line_id, qty: l.qty, direct: true }] }, tok.buyer));
  const st = (id) => g.api('orders.list', {}, tok.cashier).data.find((x) => x.order_id === id);
  assert.equal(st(only.order_id).status, 'delivered', 'at the shop already: the cashier receives it');
  assert.equal(st(only.order_id).lines[0].direct, true);
  const fl = g.api('shop.list', { status: 'open', native: true }, tok.store).data.find((l) => l.order_id === mixed.order_id);
  g.api('shop.hand', { client_id: 'm', lines: [{ line_id: fl.line_id, qty: 1 }] }, tok.store);
  assert.equal(st(mixed.order_id).status, 'ready', 'the flour still goes by trip');
  const driver = user('drv', 'driver');
  g.api('trips.save', { driver_id: driver, order_ids: [mixed.order_id] }, tok.dist);
  const load = g.api('trips.list', { open: true }, tok.drv).data[0].stops[0].load;
  assert.deepEqual(load.map((x) => x.item_id), ['I0001'], 'the driver does not load the balloons');
  assert.equal(g.api('orders.receive', { order_id: only.order_id, temp: 5, lines: [] }, tok.cashier).ok, true);
});

test('the period closed: no movement saved, changed or deleted on or before it; returns and lost goods in the losses data', () => {
  const { g, tok } = env();
  g.seed('Parties', [{ party_id: 'P009', name: 'Supplier X', kind: 'supplier', active: true }]);
  const mv = (date, cid) => g.api('movements.save', { movements: [{ client_id: cid, kind: 'RECEIPT', date, party_id: 'P009', item_id: 'I0001', qty: 1, unit: 'BAG', doc_no: 'INV-' + cid, price: 10, per: 'BAG', amount: 10, location: 'Shelves F 01', expiry: '2027-01-31' }] }, tok.admin);
  const first = mv('2026-01-10', 'a');
  assert.equal(first.ok, true, JSON.stringify(first));
  const old = first.data.saved[0].movement_id;
  assert.equal(g.api('settings.close', { date: '2026-01-31' }, tok.cashier).error.code, 'forbidden');
  assert.equal(g.api('settings.close', { date: '2999-01-01' }, tok.admin).error.code, 'close_date_invalid');
  assert.equal(g.api('settings.close', { date: '2026-01-31' }, tok.admin).ok, true);
  assert.equal(mv('2026-01-20', 'b').error.code, 'period_closed');
  assert.equal(g.api('movements.update', { movement_id: old, changes: { qty: 2 } }, tok.admin).error.code, 'period_closed');
  assert.equal(g.api('movements.delete', { movement_id: old }, tok.admin).error.code, 'period_closed');
  assert.equal(mv('2026-02-01', 'c').ok, true, 'after it: as usual');
  // losses kept outside the movements
  const r = g.api('returns.create', { client_id: 'r', lines: [{ item_id: 'I0002', qty: 1, reason: 'expired' }] }, tok.cashier).data.returns[0];
  g.api('returns.decide', { lines: [{ return_id: r.return_id, decision: 'expired' }] }, tok.prod);
  const l = g.api('report.losses', {}, tok.admin).data;
  assert.deepEqual(l.returns.map((x) => [x.item_id, x.qty, x.decision]), [['I0002', -1, 'expired']]);
});

test('accounts: a supplier statement from receipts and payments, a shop statement from invoices and payments; a payment is voided, never deleted', () => {
  const { g, tok, user } = env();
  user('acc', 'accountant');
  g.seed('Parties', [{ party_id: 'P009', name: 'Supplier X', kind: 'supplier', active: true }]);
  const rec = (date, cid, amount) => g.api('movements.save', { movements: [{ client_id: cid, kind: 'RECEIPT', date, party_id: 'P009', item_id: 'I0001', qty: 1, unit: 'BAG',
    doc_no: 'INV-' + cid, price: amount, per: 'BAG', amount, location: 'Shelves F 01', expiry: '2027-01-31' }] }, tok.admin);
  g.api('accounts.setStart', { date: '2026-01-01' }, tok.admin);   // these accounts start before the receipts
  rec('2026-01-05', 'a', 100); rec('2026-02-05', 'b', 50);
  assert.equal(g.api('accounts.pay', { client_id: 'p1', party_id: 'P009', date: '2026-02-10', amount: 120, method: 'bank' }, tok.cashier).error.code, 'forbidden');
  const p1 = g.api('accounts.pay', { client_id: 'p1', party_id: 'P009', date: '2026-02-10', amount: 120, method: 'bank', ref: 'TR-1' }, tok.acc).data.payment;
  assert.equal(g.api('accounts.pay', { client_id: 'p1', party_id: 'P009', date: '2026-02-10', amount: 120, method: 'bank' }, tok.acc).data.duplicate, true);
  const s = g.api('accounts.statement', { party_id: 'P009', from: '2026-02-01', to: '2026-02-28' }, tok.acc).data;
  assert.deepEqual([s.opening, s.lines.map((e) => [e.kind, e.debit, e.credit, e.balance]), s.closing],
    [-100, [['receipt', 0, 50, -150], ['payment', 120, 0, -30]], -30], 'we owe the supplier 30');
  g.api('accounts.void', { payment_id: p1.payment_id }, tok.acc);
  assert.equal(g.api('accounts.statement', { party_id: 'P009' }, tok.acc).data.closing, -150);
  assert.equal(g.rows('Payments').length, 1, 'kept, as void');
  assert.deepEqual(g.api('accounts.balances', {}, tok.acc).data.map((x) => [x.party_id, x.balance]), [['P009', -150]]);
});

test('a receipt names its purchase order: an approved LPO of the same supplier only', () => {
  const { g, tok } = env();
  g.seed('Parties', [{ party_id: 'P009', name: 'Supplier X', kind: 'supplier', active: true }, { party_id: 'P010', name: 'Supplier Y', kind: 'supplier', active: true }]);
  g.seed('LPOs', [{ lpo_id: 'L1', lpo_no: 7, date: '2026-10-01', party_id: 'P009', total: 100, status: 'approved' }]);
  g.seed('LPOLines', [{ lpo_id: 'L1', line: 1, item_id: 'I0001', qty: 1, unit: 'BAG', price: 100, total: 100 }]);
  const rec = (party, lpo, cid) => g.api('movements.save', { movements: [{ client_id: cid, kind: 'RECEIPT', date: '2026-10-05', party_id: party, item_id: 'I0001', qty: 1, unit: 'BAG',
    doc_no: 'INV-' + cid, price: 100, per: 'BAG', amount: 100, location: 'Shelves F 01', expiry: '2027-01-31', lpo_no: lpo }] }, tok.admin);
  assert.equal(rec('P010', '7', 'a').error.code, 'lpo_unknown');
  assert.equal(rec('P009', '7', 'b').ok, true);
  const m = g.api('accounts.lpo', {}, tok.admin).data[0];
  assert.deepEqual([m.ordered, m.received, m.exact], [100, 100, true]);
});

test('the admin decisions: by the approval itself; the developer account decides nothing and gets no role messages', () => {
  const { g, tok, user } = env();
  user('boss', 'admin');
  const o = g.api('orders.save', { kind: 'special', customer_name: 'A', delivery_date: '2099-01-02', delivery_time: '10:00', place: 'shop', send: true,
    lines: [{ description: 'Cake', qty: 1, price: 10 }] }, tok.cashier).data.order;
  assert.ok(o);
  // the production manager routes special orders: the team's work, not the admin's decision
  assert.deepEqual(g.api('data.bootstrap', {}, tok.boss).data.decisions, []);
  g.seed('LPOs', [{ lpo_id: 'L1', lpo_no: 1, date: '2026-10-01', party_id: 'P001', total: 1, status: 'submitted' }]);
  g.run('Repo.reset()');
  assert.deepEqual(g.api('data.bootstrap', {}, tok.boss).data.decisions.map((d) => [d.key, d.count]), [['lpo', 1]], 'only an admin approves LPOs');
  // the developer: nothing to decide, no role messages
  const me = g.rows('Users').find((u) => u.username === 'admin').user_id;
  g.api('users.save', { user_id: me, developer: true }, tok.admin);
  assert.deepEqual(g.api('data.bootstrap', {}, tok.admin).data.decisions, []);
  assert.ok(!JSON.parse(g.run("JSON.stringify(Push.usersWith('lpo.decide'))")).includes(me));
});

test('the cashier ends a shift with the amount collected in it', () => {
  const { g, tok } = env();
  g.api('users.save', { user_id: g.rows('Users').find((u) => u.username === 'cashier').user_id, shop: '' }, tok.admin);
  g.api('orders.shift', { shop: 'P003' }, tok.cashier);
  assert.equal(g.api('orders.shiftEnd', {}, tok.cashier).error.code, 'shift_amount_required');
  assert.equal(g.api('orders.shiftEnd', { amount: 1250.5, note: 'card 300' }, tok.cashier).ok, true);
  const s = g.rows('Shifts');
  assert.deepEqual(s.map((x) => [x.shop_party_id, Number(x.amount), x.note, !!x.opened_at, !!x.closed_at]), [['P003', 1250.5, 'card 300', true, true]]);
  assert.equal(g.rows('Users').find((u) => u.username === 'cashier').shop, '', 'the shop is free');
});

test('takings: the accountant receives the cash of a closed shift; the difference stays with it', () => {
  const { g, tok, user } = env();
  user('acc', 'accountant');
  g.api('orders.shiftEnd', { amount: 1000 }, tok.cashier);
  const w = g.api('shifts.list', { waiting: true }, tok.acc).data;
  assert.equal(w.length, 1);
  assert.equal(g.api('shifts.receive', { shift_id: w[0].shift_id, amount: 990 }, tok.cashier).error.code, 'forbidden');
  assert.equal(g.api('shifts.receive', { shift_id: w[0].shift_id, amount: 990 }, tok.acc).error.code, 'action_required');
  const r = g.api('shifts.receive', { shift_id: w[0].shift_id, amount: 990, note: 'short 10', action: 'asked the cashier' }, tok.acc).data.shift;
  assert.equal(r.received_action, 'asked the cashier');
  assert.equal(g.api('data.bootstrap', {}, tok.admin).data.takings_diffs.length, 1, 'the admin is told');
  assert.deepEqual([r.amount, r.received_amount, r.diff], [1000, 990, -10]);
  assert.equal(g.api('shifts.receive', { shift_id: w[0].shift_id, amount: 1000 }, tok.acc).error.code, 'shift_received');
  assert.equal(g.api('shifts.list', { waiting: true }, tok.acc).data.length, 0);
});

test('takings in the margin data and on the dashboard', () => {
  const { g, tok } = env();
  g.api('orders.shiftEnd', { amount: 300 }, tok.cashier);
  assert.equal(g.api('report.margin', {}, tok.admin).data.takings.P002, 300);
  const d = g.api('data.bootstrap', {}, tok.admin).data.takings_today;
  assert.deepEqual(d.map((x) => [x.shop_party_id, x.amount, x.shifts]), [['P002', 300, 1]]);
  assert.deepEqual(g.api('data.bootstrap', {}, tok.cashier).data.takings_today, []);
  assert.deepEqual(g.api('data.bootstrap', {}, tok.store).data.takings_today, [], 'not the storekeeper, who sees prices');
});

test('daily sales: cash from the shifts, other channels by the accountant, sent and approved by the admin', () => {
  const { g, tok, user } = env();
  user('acc', 'accountant');
  g.api('orders.shiftEnd', { amount: 500 }, tok.cashier);
  const today = JSON.parse(g.run('JSON.stringify(Util.today())'));
  const day = g.api('sales.list', { date: today }, tok.acc).data.find((x) => x.shop_party_id === 'P002');
  assert.deepEqual([day.cash, day.not_received], [500, 1]);
  assert.equal(g.api('sales.save', { date: today, shop_party_id: 'P002', channels: { qlub: 10 } }, tok.acc).error.code, 'channel_invalid', 'qlub is not this shop\'s');
  // sending needs every channel of the shop written (0 when nothing came through it)
  const miss = g.api('sales.save', { date: today, shop_party_id: 'P002', channels: { card: 300, talabat: 120 }, submit: true }, tok.acc).error;
  assert.equal(miss.code, 'sales_channel_missing');
  assert.equal(g.rows('DailySales').length, 0, 'nothing sent');
  const sent = g.api('sales.save', { date: today, shop_party_id: 'P002', channels: { card: 300, talabat: 120, snoonu: 0, keeta: 0 }, submit: true }, tok.acc).data.day;
  assert.deepEqual([sent.status, sent.total], ['submitted', 920]);
  assert.equal(g.api('sales.save', { date: today, shop_party_id: 'P002', channels: { card: 1 } }, tok.acc).error.code, 'sales_locked');
  assert.deepEqual(g.api('data.bootstrap', {}, tok.admin).data.decisions.map((d) => d.key), ['sales']);
  assert.equal(g.api('sales.decide', { day_id: sent.day_id, ok: true }, tok.acc).error.code, 'forbidden');
  g.api('sales.decide', { day_id: sent.day_id, ok: true }, tok.admin);
  assert.equal(g.api('report.margin', {}, tok.admin).data.takings.P002, 920, 'the margin reads the approved sheet');
});

test('accounts: one permission per tab; a list saved with the old one keeps its tabs', () => {
  const { g, tok, user } = env();
  const id = user('acc2', 'accountant');
  const sh = g.spreadsheet.sheets.Users.data;                     // a list saved before the split
  sh.find((r) => r[sh[0].indexOf('user_id')] === id)[sh[0].indexOf('caps')] = 'accounts.view';
  g.run('Repo.reset()');
  const perms = g.api('data.bootstrap', {}, tok.acc2).data.permissions;
  ['accounts.balances', 'accounts.statement', 'accounts.lpo'].forEach((p) => assert.ok(perms.includes(p), p));
  assert.ok(!perms.includes('accounts.pay'));
  g.api('users.save', { user_id: id, caps: ['accounts.balances'] }, tok.admin);
  const tok2 = g.api('auth.login', { username: 'acc2', pin: '5678' }).data.token;
  assert.equal(g.api('accounts.statement', { party_id: 'P002' }, tok2).error.code, 'forbidden');
  assert.equal(g.api('accounts.balances', {}, tok2).ok, true);
});

test('a shop account: invoices against its approved daily sales; payments are the suppliers only', () => {
  const { g, tok, user } = env();
  user('acc', 'accountant');
  assert.equal(g.api('accounts.pay', { client_id: 'x', party_id: 'P002', date: '2026-11-01', amount: 10, method: 'cash' }, tok.acc).error.code, 'party_invalid');
  g.api('orders.shiftEnd', { amount: 400 }, tok.cashier);
  const today = JSON.parse(g.run('JSON.stringify(Util.today())'));
  const d = g.api('sales.save', { date: today, shop_party_id: 'P002', channels: { card: 100, snoonu: 0, keeta: 0, talabat: 0 }, submit: true }, tok.acc).data.day;
  g.api('sales.decide', { day_id: d.day_id, ok: true }, tok.admin);
  const s = g.api('accounts.statement', { party_id: 'P002' }, tok.acc).data;
  assert.deepEqual(s.lines.map((e) => [e.kind, e.credit]), [['daily_sales', 500]]);
});

test('a trip sent twice (a resend after a lost reply) is made once', () => {
  const { g, tok, user } = env();
  const driver = user('drv', 'driver');
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const l = g.api('shop.list', {}, tok.store).data.find((x) => x.order_id === o.order_id);
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h', lines: [{ line_id: l.line_id, qty: 1 }] }, tok.store);
  const a = g.api('trips.save', { driver_id: driver, order_ids: [o.order_id], client_id: 'trip-1' }, tok.dist).data;
  const b = g.api('trips.save', { driver_id: driver, order_ids: [o.order_id], client_id: 'trip-1' }, tok.dist).data;
  assert.equal(b.duplicate, true);
  assert.equal(a.trip.trip_id, b.trip.trip_id);
  assert.equal(g.rows('Trips').length, 1);
});

test('a department product not in stock counts on Prepare orders: handing it records what is made', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0002', qty: 5 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const b = () => g.api('data.bootstrap', {}, tok.baklava).data;
  assert.deepEqual([b().prod_todo, b().shop_todo], [0, 1], 'stock 3 of 5: on Prepare orders only (decided 2026-11-18)');
  const l = g.api('shop.list', {}, tok.baklava).data.find((x) => x.order_id === o.order_id);
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h', lines: [{ line_id: l.line_id, qty: 3 }] }, tok.baklava);
  assert.deepEqual([b().prod_todo, b().shop_todo], [0, 1], 'no stock left: still on Prepare orders, the rest made when handed');
  g.api('shop.hand', { date: '2026-11-01', client_id: 'h2', lines: [{ line_id: l.line_id, qty: 2 }] }, tok.baklava);
  assert.deepEqual([b().prod_todo, b().shop_todo], [0, 0]);
});

test('the general manager screen: one read-only summary of the period against the one before', () => {
  const { g, tok, user } = env();
  user('boss', 'pdg');
  g.api('orders.shiftEnd', { amount: 700 }, tok.cashier);
  assert.equal(g.api('exec.summary', {}, tok.cashier).error.code, 'forbidden');
  const d = g.api('exec.summary', {}, tok.boss).data;
  assert.equal(d.sales.total, 700, 'the shift cash, no daily sheet yet');
  assert.equal(d.sales.byShop.P002, 700);
  assert.ok(d.stock.value > 0 || d.stock.value === 0);
  assert.ok('fill' in d.service && 'owed' in d.suppliers && 'byType' in d.losses);
  assert.equal(g.api('movements.save', { movements: [] }, tok.boss).error.code, 'forbidden', 'reads only');
});

test('accounts start at zero: what came before the start day is replaced by the opening balance the accountant writes', () => {
  const { g, tok, user } = env();
  user('acc', 'accountant');
  g.seed('Parties', [{ party_id: 'P009', name: 'Supplier X', kind: 'supplier', active: true }]);
  g.api('movements.save', { movements: [{ client_id: 'old', kind: 'RECEIPT', date: '2026-01-05', party_id: 'P009', item_id: 'I0001', qty: 1, unit: 'BAG',
    doc_no: 'INV-old', price: 100, per: 'BAG', amount: 100, location: 'Shelves F 01', expiry: '2027-01-31' }] }, tok.admin);
  g.api('accounts.setStart', { date: '2026-06-01' }, tok.admin);
  assert.equal(g.api('accounts.statement', { party_id: 'P009' }, tok.acc).data.closing, 0, 'nothing written: zero');
  g.api('accounts.setOpening', { party_id: 'P009', amount: 40, note: 'as on 1 June' }, tok.acc);
  const s = g.api('accounts.statement', { party_id: 'P009' }, tok.acc).data;
  assert.deepEqual([s.lines[0].kind, s.closing], ['opening', -40], 'we owe 40');
  assert.equal(g.api('accounts.setStart', { date: '2026-06-01' }, tok.acc).error.code, 'forbidden', 'the start day is the admin\'s');
});

test('a shop left open: the next cashier takes it over; the shift closes without its amount, the accountant completes it', () => {
  const { g, tok, user } = env();
  user('acc', 'accountant');
  user('cashtwo', 'cashier');
  g.api('orders.shift', { shop: 'P003' }, tok.cashtwo);   // forgets to end it
  g.api('users.save', { user_id: g.rows('Users').find((u) => u.username === 'cashier').user_id, shop: '' }, tok.admin);
  const tokC = g.api('auth.login', { username: 'cashier', pin: '5678' }).data.token;
  assert.equal(g.api('orders.shift', { shop: 'P003' }, tokC).error.code, 'shop_taken');
  assert.equal(g.api('orders.shift', { shop: 'P003', takeover: true }, tokC).ok, true);
  const w = g.api('shifts.list', { waiting: true }, tok.acc).data;
  assert.deepEqual(w.map((s) => [s.shop_party_id, s.undeclared]), [['P003', true]]);
  assert.equal(g.api('shifts.receive', { shift_id: w[0].shift_id, amount: 0 }, tok.acc).error.code, 'action_required');
  assert.equal(g.api('shifts.receive', { shift_id: w[0].shift_id, amount: 350, action: 'counted with the cashier' }, tok.acc).ok, true);
});

test('follow-up: every order on its way with its stage; late past the usual time', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  let f = g.api('orders.follow', {}, tok.dist).data;
  assert.deepEqual(f.orders.map((x) => [x.order_no, x.stage, x.level]), [[o.order_no, 'sent', 'ok']]);
  // sent three hours ago (usual 2): late
  const sh = g.spreadsheet.sheets.Orders.data;
  sh[1][sh[0].indexOf('sent_at')] = new Date(Date.now() - 3 * 36e5).toISOString();
  g.run('Repo.reset()');
  f = g.api('orders.follow', {}, tok.dist).data;
  assert.equal(f.orders[0].level, 'late');
  assert.equal(g.api('data.bootstrap', {}, tok.dist).data.follow_late, 1);
});

test('a branch manager: sees only their shops, adds a note to an order (distribution and the cashier see it), approves nothing', () => {
  const { g, tok, user } = env();
  user('mgr', 'branch_manager', { branches: ['P002', 'P001'] });   // a department is not a branch
  assert.deepEqual(g.rows('Users').find((u) => u.username === 'mgr').branches, 'P002');
  const a = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  user('cashb', 'cashier', { shop: 'P003' });
  const b = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 2 }], send: true }, tok.cashb).data.order;
  const s = g.api('branches.summary', {}, tok.mgr);
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.deepEqual(s.data.orders.map((o) => o.order_no), [a.order_no]);
  assert.deepEqual(s.data.per.map((x) => [x.shop_party_id, x.orders]), [['P002', 1]]);
  assert.equal(g.api('branches.note', { kind: 'order', id: b.order_id, note: 'x' }, tok.mgr).error.code, 'forbidden');
  assert.equal(g.api('branches.note', { kind: 'order', id: a.order_id, note: 'Please send it early' }, tok.mgr).ok, true);
  assert.equal(g.api('orders.list', {}, tok.dist).data.find((o) => o.order_id === a.order_id).mgr_note, 'Please send it early');
  assert.equal(g.api('orders.list', {}, tok.cashier).data.find((o) => o.order_id === a.order_id).mgr_note, 'Please send it early');
  assert.equal(g.api('orders.approve', { order_id: a.order_id }, tok.mgr).error.code, 'forbidden');
  assert.equal(g.api('branches.summary', {}, tok.cashier).error.code, 'forbidden');
  // an order's lines: ordered, sent, received, and who ordered it; another shop's order is refused
  const d = g.api('branches.order', { order_id: a.order_id }, tok.mgr);
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.equal(d.data.lines.length, 1);
  assert.equal(d.data.lines[0].qty, 1);
  assert.ok(d.data.cashier);
  assert.equal(d.data.received_at, '');
  assert.equal(g.api('branches.order', { order_id: b.order_id }, tok.mgr).error.code, 'forbidden');
  assert.equal(g.api('branches.order', { order_id: a.order_id }, tok.cashier).error.code, 'forbidden');
});

test('a department that works in a shop (Salwa): set by the admin; never a department, a supplier or a missing shop', () => {
  const { g, tok } = env();
  assert.equal(g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: 'P003' }, tok.admin).ok, true);
  assert.equal(g.rows('Parties').find((x) => x.party_id === 'P001').at_shop, 'P003');
  assert.equal(g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: 'P001' }, tok.admin).error.code, 'shop_invalid');
  const n = g.api('parties.save', { name: 'Salwa kitchen', kind: 'section', producing: true, at_shop: 'P003' }, tok.admin).data.party;
  assert.equal(n.at_shop, 'P003');
  assert.equal(g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: '' }, tok.admin).ok, true);
  assert.equal(g.rows('Parties').find((x) => x.party_id === 'P001').at_shop, '');
});

test('Salwa ordering its own products: no order of its own, the lines go through distribution like any other', () => {
  const { g, tok, user } = env();
  g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: 'P002' }, tok.admin);
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  assert.equal(o.shop_party_id, 'P002');
  assert.deepEqual([o.lines.map((l) => l.item_id), o.made_at || '', o.status], [['I0001', 'I0002'], '', 'sent']);
  assert.equal(g.rows('Orders').filter((x) => x.parent_id === o.order_id).length, 0);
});

test('the Salwa branch manager also heads its production: records and hands its products only, never the stores lines', () => {
  const { g, tok, user } = env();
  g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: 'P003' }, tok.admin);
  user('najeeb', 'branch_manager', { branches: ['P003'], depts: ['P001'],
    caps: ['branches.view', 'branches.note', 'shop.view', 'shop.hand', 'shop.unavailable', 'production.view', 'production.post'] });
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id }, tok.dist).ok, true);
  const todo = g.api('shop.list', {}, tok.najeeb);
  assert.equal(todo.ok, true, JSON.stringify(todo));
  const items = JSON.stringify(todo.data);
  assert.equal(items.includes('I0002'), true);
  assert.equal(items.includes('I0001'), false, 'the stores line is not theirs');
});

test('the cashier of the shop where a department works (Salwa) hands its lines; another cashier does not', () => {
  const { g, tok, user } = env();
  g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: 'P003' }, tok.admin);
  user('salwa', 'cashier', { shop: 'P003' });
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const mine = JSON.stringify(g.api('shop.list', {}, tok.salwa).data);
  assert.equal(mine.includes('I0002'), true);
  assert.equal(mine.includes('I0001'), false);
  assert.equal(g.api('shop.list', {}, tok.cashier).error.code, 'forbidden');
});

test('Salwa: its lines leave the order at once, approved, for Salwa; it hands them to a driver there; the shop receives them', () => {
  const { g, tok, user, bal } = env();
  g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: 'P003' }, tok.admin);
  user('salwa', 'cashier', { shop: 'P003' });
  user('drv', 'driver');
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  assert.deepEqual(o.lines.map((l) => l.item_id), ['I0001'], 'the factory part stays');
  assert.equal(o.status, 'sent');
  const b = g.rows('Orders').find((x) => x.parent_id === o.order_id);
  assert.deepEqual([b.order_no, b.made_at, b.status], ['S-' + o.order_no, 'P003', 'approved']);
  // an order of Salwa products only is Salwa's own, numbered -S too
  const only = g.api('orders.save', { lines: [{ item_id: 'I0002', qty: 1 }], send: true }, tok.cashier).data.order;
  assert.deepEqual([only.order_no.startsWith('S-'), only.made_at, only.status], [true, 'P003', 'approved']);
  assert.equal(g.api('data.bootstrap', {}, tok.dist).data.orders_pending, 1, 'only the factory part waits for distribution');
  // distribution may not put it in a trip; Salwa sends it with the driver who is there
  const line = g.api('shop.list', {}, tok.salwa).data.find((l) => l.order_id === b.order_id);
  assert.equal(line.made_at, 'P003');
  const drv = g.rows('Users').find((u) => u.username === 'drv').user_id;
  assert.equal(g.api('trips.direct', { order_id: b.order_id, driver_id: drv, lines: [{ line_id: line.line_id, qty: 1 }] }, tok.cashier).error.code, 'forbidden');
  const r = g.api('trips.direct', { order_id: b.order_id, driver_id: drv, client_id: 'd1', lines: [{ line_id: line.line_id, qty: 1 }] }, tok.salwa);
  assert.equal(r.ok, true, JSON.stringify(r));
  const after = g.rows('Orders').find((x) => x.order_id === b.order_id);
  assert.equal(after.status, 'loaded');
  assert.equal(bal('I0002'), 2, 'one of the three given');
  // the driver leaves and delivers, the shop receives what was sent
  const drvTok = g.api('auth.login', { username: 'drv', pin: '5678' }).data.token;
  assert.equal(g.api('trips.depart', { trip_id: r.data.trip.trip_id, vehicle: 'V1', temp: 5 }, drvTok).ok, true);
  assert.equal(g.api('trips.deliver', { trip_id: r.data.trip.trip_id, order_id: b.order_id }, drvTok).ok, true);
  const rec = g.api('orders.receive', { order_id: b.order_id, temp: 5, lines: [{ line_no: 1, qty: 1 }] }, tok.cashier);
  assert.equal(rec.ok, true, JSON.stringify(rec));
  // sent twice (no network): one trip
  assert.equal(g.api('trips.direct', { order_id: b.order_id, driver_id: drv, client_id: 'd1', lines: [] }, tok.salwa).data.duplicate, true);
});

test('a return to Salwa: the shop chooses it, the Salwa manager decides, what is fit is back at once', () => {
  const { g, tok, user, bal } = env();
  g.api('parties.save', { party_id: 'P001', name: 'Baklava section', at_shop: 'P003' }, tok.admin);
  user('najeeb', 'branch_manager', { branches: ['P003'] });
  assert.equal(g.api('returns.create', { client_id: 'x1', dest: 'P002', lines: [{ item_id: 'I0002', qty: 1, reason: 'unsold' }] }, tok.cashier).error.code, 'return_dest_invalid');
  const made = g.api('returns.create', { client_id: 'x2', dest: 'P003', lines: [{ item_id: 'I0002', qty: 1, reason: 'unsold' }] }, tok.cashier).data.returns;
  assert.equal(made[0].dest, 'P003');
  assert.deepEqual(g.api('returns.list', { status: 'quarantine' }, tok.prod).data, [], 'not the factory return');
  assert.equal(g.api('returns.decide', { lines: [{ return_id: made[0].return_id, decision: 'available' }] }, tok.prod).error.code, 'forbidden');
  assert.equal(g.api('returns.list', { status: 'quarantine' }, tok.najeeb).data.length, 1);
  assert.equal(g.api('returns.decide', { lines: [{ return_id: made[0].return_id, decision: 'available' }] }, tok.najeeb).ok, true);
  assert.equal(bal('I0002'), 4);
});

test('company vehicles: changed in place, the plate too; a plate already there is refused', () => {
  const g = createGas();
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  assert.equal(g.api('vehicles.save', { old_plate: '931287', plate: '931088', model: 'X' }, admin).error.code, 'vehicle_exists');
  g.api('vehicles.save', { old_plate: '931287', plate: '931999', model: 'hyundai i-20' }, admin);
  const v = g.rows('Vehicles').find((x) => String(x.plate) === '931999');
  assert.equal(v.model, 'HYUNDAI I-20');
  assert.ok(!g.rows('Vehicles').some((x) => String(x.plate) === '931287'));
});

test('a normal order is for the day after the cashier’s shift began, even when sent after midnight', () => {
  const { g, tok } = env();
  g.api('orders.shift', { shop: 'P002' }, tok.cashier);
  const day = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const today = JSON.parse(g.run('JSON.stringify(Util.today())'));
  // the shift began yesterday evening: the order sent now (after midnight) is for today
  g.run("Repo.updateWhere('Shifts', function (s) { return !s.closed_at; }, { opened_at: '" + day(today, -1) + "T18:00:00' }); Repo.flush()");
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true, client_id: 'late' }, tok.cashier).data.order;
  assert.equal(o.delivery_date, today);
  // a shift opened after midnight (before the day starts, 05:00) is the night of the day before: the order is for this morning
  g.run("Repo.updateWhere('Shifts', function (s) { return !s.closed_at; }, { opened_at: '" + today + "T02:00:00' }); Repo.flush()");
  assert.equal(g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true, client_id: 'night' }, tok.cashier).data.order.delivery_date, today);
  // the day starting at 00:00 (the admin's setting): the same shift is today's, the order for tomorrow
  assert.equal(g.api('settings.dayStart', { hour: 0 }, tok.admin).ok, true);
  assert.equal(g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true, client_id: 'night0' }, tok.cashier).data.order.delivery_date, day(today, 1));
  assert.equal(g.api('settings.dayStart', { hour: 13 }, tok.admin).error.code, 'day_start_invalid');
  // a shift left open for days is not used: the next day after today
  g.run("Repo.updateWhere('Shifts', function (s) { return !s.closed_at; }, { opened_at: '" + day(today, -3) + "T18:00:00' }); Repo.flush()");
  const o2 = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true, client_id: 'old' }, tok.cashier).data.order;
  assert.equal(o2.delivery_date, day(today, 1));
});

test('distribution changes an approved order before the trip: a quantity, an added item; never below what was handed', () => {
  const { g, tok } = env();
  g.seed('Items', [{ item_id: 'I0003', name: 'SUGAR', category: 'Food', unit: 'BAG', min_stock: 0, active: true, store: 'DRY' }]);
  const o = g.api('orders.save', { client_id: 'am1', lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 3 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  // the cashier may not change it
  assert.equal(g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 6 }] }, tok.cashier).error.code, 'forbidden');
  // two bags of flour handed: the line may not go below 2
  const flour = g.api('shop.list', {}, tok.store).data.find((l) => l.item_id === 'I0001');
  g.api('shop.hand', { date: '2026-11-01', client_id: 'amh', lines: [{ line_id: flour.line_id, qty: 2 }] }, tok.store);
  // a department's product: lowered below what the department handed, nothing goes back to a stock
  g.run("Repo.updateWhere('ShopOrderLines', function (l) { return l.item_id === 'I0002'; }, { handed_qty: 2, status: 'partial' }); Repo.flush()");
  const dl = g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 2, qty: 1 }] }, tok.dist);
  assert.equal(dl.ok, true, JSON.stringify(dl));
  assert.equal(dl.data.order.lines[1].handed_qty, 1);
  assert.equal(g.rows('Movements').filter((m) => m.kind === 'DEPT_RETURN' && m.item_id === 'I0002').length, 0);
  g.run("Repo.updateWhere('ShopOrderLines', function (l) { return l.item_id === 'I0002'; }, { handed_qty: 0, returned_qty: 0, status: 'open' }); Repo.updateWhere('OrderItems', function (l) { return l.item_id === 'I0002'; }, { approved_qty: 3 }); Repo.flush()");
  // a store's item lowered below what was handed: the extra (1 bag) goes back to the store as "not sent"
  const low = g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 1 }] }, tok.dist);
  assert.equal(low.ok, true, JSON.stringify(low));
  const fl = g.rows('ShopOrderLines').find((l) => l.item_id === 'I0001' && l.order_id === o.order_id);
  assert.equal(Number(fl.returned_qty), 1);
  assert.equal(fl.status, 'handed');
  assert.equal(low.data.order.lines[0].handed_qty, 1);
  assert.equal(g.rows('Movements').filter((m) => m.kind === 'DEPT_RETURN' && m.item_id === 'I0001').length, 1);
  // flour up to 6, the baklava line removed, sugar added (to the dry store, marked as added by distribution)
  const r = g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 6 }, { line_no: 2, qty: 0 }], add: [{ item_id: 'I0003', qty: 5 }] }, tok.dist);
  assert.equal(r.ok, true, JSON.stringify(r));
  const ls = r.data.order.lines;
  // flour was already handed: "approved" stays as distribution approved it (4), the new quantity is the line's target
  assert.deepEqual(ls.map((l) => [l.item_id, l.approved_qty]), [['I0001', 4], ['I0002', 0], ['I0003', 5]]);
  assert.equal(ls[0].target_qty, 6);
  // raised after it was handed: distribution hands the extra (5) at once, issued from the store; the line does not reopen
  assert.equal(ls[0].handed_qty, 6);
  assert.ok(ls[2].added_by);
  const sl = g.rows('ShopOrderLines').filter((l) => l.order_id === o.order_id);
  assert.equal(Number(sl.find((l) => l.item_id === 'I0001').qty), 6);
  assert.equal(sl.find((l) => l.item_id === 'I0001').status, 'handed');
  assert.equal(g.rows('Movements').filter((m) => m.kind === 'ISSUE' && m.item_id === 'I0001').reduce((a, m) => a + Math.abs(Number(m.qty)), 0), 7);
  assert.equal(sl.find((l) => l.item_id === 'I0002').status, 'cancelled');
  assert.equal(Number(sl.find((l) => l.item_id === 'I0003').qty), 5);
  // an item already in the order adds to its line
  const r2 = g.api('orders.amend', { order_id: o.order_id, add: [{ item_id: 'I0003', qty: 1 }] }, tok.dist);
  assert.equal(r2.data.order.lines.find((l) => l.item_id === 'I0003').approved_qty, 6);
  // a department's product raised after it was handed: handed at once, no stock touched
  g.run("Repo.updateWhere('ShopOrderLines', function (l) { return l.item_id === 'I0002'; }, { qty: 3, handed_qty: 3, returned_qty: 0, status: 'handed' }); Repo.updateWhere('OrderItems', function (l) { return l.item_id === 'I0002'; }, { status: 'open' }); Repo.flush()");
  const issues = g.rows('Movements').filter((m) => m.item_id === 'I0002').length;
  const r3 = g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 2, qty: 5 }] }, tok.dist);
  assert.equal(r3.ok, true, JSON.stringify(r3));
  const bk = g.rows('ShopOrderLines').find((l) => l.item_id === 'I0002' && l.order_id === o.order_id);
  assert.deepEqual([Number(bk.qty), Number(bk.handed_qty), bk.status], [5, 5, 'handed']);
  assert.equal(g.rows('Movements').filter((m) => m.item_id === 'I0002').length, issues);
  // the driver's load (and invoice) is the raised quantity
  g.seed('Trips', [{ trip_id: 'TR', driver_id: 'x', status: 'open' }]);
  g.seed('TripStops', [{ trip_id: 'TR', order_id: o.order_id, seq: 1 }]);
  const tv = JSON.parse(g.run("JSON.stringify(Trips.view(Repo.find('Trips', 'trip_id', 'TR')))"));
  assert.deepEqual(tv.stops[0].load.filter((l) => l.item_id !== 'I0003').map((l) => [l.item_id, l.qty]).sort(), [['I0001', 6], ['I0002', 5]]);
});

test('loading invoice prices: only for the shops set to show them; the admin sets it on the shop', () => {
  const { g, tok } = env();
  g.run("Repo.updateWhere('Items', function (i) { return i.item_id === 'I0002'; }, { final_price: 25 }); Repo.flush()");
  assert.equal(g.api('parties.save', { party_id: 'P002', name: 'Shop A', kind: 'shop', inv_prices: true }, tok.admin).ok, true);
  assert.equal(g.rows('Parties').find((p) => p.party_id === 'P002').inv_prices, true);
  g.seed('Orders', [{ order_id: 'OA', order_no: 'O1', shop_party_id: 'P002', status: 'in_trip' }, { order_id: 'OB', order_no: 'O2', shop_party_id: 'P003', status: 'in_trip' }]);
  g.seed('ShopOrderLines', [{ line_id: 'SL1', order_id: 'OA', item_id: 'I0002', qty: 2, handed_qty: 2 }, { line_id: 'SL2', order_id: 'OB', item_id: 'I0002', qty: 1, handed_qty: 1 }]);
  g.seed('Trips', [{ trip_id: 'T1', driver_id: 'x', status: 'open' }]);
  g.seed('TripStops', [{ trip_id: 'T1', order_id: 'OA', seq: 1 }, { trip_id: 'T1', order_id: 'OB', seq: 2 }]);
  const r = g.api('trips.prices', { trip_id: 'T1' }, tok.dist);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data, { prices: { OA: { I0002: 25 } }, missing: {} });
  // a store item with no purchase and no price: named, so its price is set before the invoice
  g.seed('ShopOrderLines', [{ line_id: 'SL3', order_id: 'OA', item_id: 'I0001', qty: 1, handed_qty: 1 }]);
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data.missing, { OA: ['FLOUR'] });
  g.run("Repo.updateWhere('Items', function (i) { return i.item_id === 'I0001'; }, { final_price: 4 }); Repo.flush()");
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data, { prices: { OA: { I0002: 25, I0001: 4 } }, missing: {} });
  assert.equal(g.api('trips.prices', { trip_id: 'T1' }, tok.cashier).error.code, 'forbidden');
  // the shop billed at 60% of the price of its final products (store items unchanged); an item with its own % uses it
  assert.equal(g.api('parties.save', { party_id: 'P002', name: 'Shop A', kind: 'shop', inv_pct: 1200 }, tok.admin).error.code, 'pct_invalid');
  assert.equal(g.api('parties.save', { party_id: 'P002', name: 'Shop A', kind: 'shop', inv_pct: 60 }, tok.admin).ok, true);
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data.prices, { OA: { I0002: 15, I0001: 4 } });
  const it = g.rows('Items').find((i) => i.item_id === 'I0002');
  const sv = g.api('items.save', { item_id: 'I0002', name: it.name, unit: it.unit, inv_pct: 80 }, tok.admin);
  assert.equal(sv.ok, true, JSON.stringify(sv));
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data.prices, { OA: { I0002: 20, I0001: 4 } });
  g.api('items.save', { item_id: 'I0002', name: it.name, unit: it.unit, inv_pct: 100 }, tok.admin);
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data.prices, { OA: { I0002: 25, I0001: 4 } });
  g.api('items.save', { item_id: 'I0002', name: it.name, unit: it.unit, inv_pct: '' }, tok.admin);
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data.prices, { OA: { I0002: 15, I0001: 4 } });
  // the raw materials (store items) at the shop's own % for them
  assert.equal(g.api('parties.save', { party_id: 'P002', name: 'Shop A', kind: 'shop', inv_pct_store: 50 }, tok.admin).ok, true);
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data.prices, { OA: { I0002: 15, I0001: 2 } });
  // a % above 100 bills more than the price
  g.api('items.save', { item_id: 'I0002', name: it.name, unit: it.unit, inv_pct: 120 }, tok.admin);
  assert.deepEqual(g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data.prices, { OA: { I0002: 30, I0001: 2 } });
});

test('orders: two normal orders of one shop for the same day are merged by distribution into one (same item adds up)', () => {
  const { g, tok } = env();
  const a = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }], note: 'first', send: true }, tok.cashier).data.order;
  const b = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 2 }, { item_id: 'I0002', qty: 3 }], note: 'second', send: true }, tok.cashier).data.order;
  assert.equal(a.delivery_date, b.delivery_date);
  assert.equal(g.api('orders.merge', { order_id: a.order_id, from_id: b.order_id }, tok.cashier).error.code, 'forbidden');
  const m = g.api('orders.merge', { order_id: a.order_id, from_id: b.order_id }, tok.dist).data.order;
  assert.deepEqual(m.lines.map((l) => [l.item_id, l.qty]), [['I0001', 6], ['I0002', 3]]);
  assert.equal(m.note, 'first | second');
  assert.deepEqual(m.merged_from.map((x) => [x.order_no, x.by]), [[b.order_no, 'cashier']], 'the merged order and its sender stay shown');
  const gone = g.rows('Orders').find((o) => o.order_id === b.order_id);
  assert.deepEqual([gone.status, gone.reason], ['merged', a.order_no]);
  // the merged one cannot be merged or approved again; the kept one is approved as one order
  assert.equal(g.api('orders.merge', { order_id: a.order_id, from_id: b.order_id }, tok.dist).error.code, 'order_decided');
  assert.equal(g.api('orders.approve', { order_id: b.order_id }, tok.dist).error.code, 'order_decided');
  // merged again into a third order: both earlier orders stay shown on it
  const c0 = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  const m2 = g.api('orders.merge', { order_id: c0.order_id, from_id: a.order_id }, tok.dist).data.order;
  assert.deepEqual(m2.merged_from.map((x) => x.order_no).sort(), [a.order_no, b.order_no].sort());
  const a2 = c0;
  assert.equal(g.api('orders.approve', { order_id: a2.order_id }, tok.dist).ok, true);
  // an approved order is no longer merged
  const c = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.merge', { order_id: c.order_id, from_id: a2.order_id }, tok.dist).error.code, 'order_decided');
  assert.ok(g.rows('Audit').some((x) => x.action === 'order_merge' && x.entity_id === a.order_id));
});

test('orders: the day\'s orders of every shop added up item by item (dashboard), per shop too', () => {
  const { g, tok, user } = env();
  const a = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 2 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: a.order_id, lines: [{ line_no: 1, qty: 3 }] }, tok.dist);
  const b = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.cashier).data.order;
  g.api('orders.reject', { order_id: b.order_id, reason: 'x' }, tok.dist);
  const s = g.api('orders.daySum', { date: a.delivery_date }, tok.dist).data;
  assert.deepEqual([s.orders, s.shops], [1, 1], 'a rejected order is left out');
  const flour = s.rows.find((r) => r.item_id === 'I0001');
  assert.deepEqual([flour.qty, flour.approved, flour.issued, flour.loaded, flour.received], [4, 3, 0, 0, 0]);
  assert.deepEqual(flour.shops.map((x) => [x.shop, x.qty, x.orders]), [['P002', 4, [a.order_no]]]);
  assert.equal(g.api('orders.daySum', { date: a.delivery_date }, tok.cashier).error.code, 'forbidden');
  assert.equal(g.api('orders.daySum', { date: '2000-01-01' }, tok.dist).data.rows.length, 0);
});

test('a shop assistant: chooses the shop they work in (beside its cashier), sees its orders and saves drafts; sending needs the send tick', () => {
  const { g, tok, user } = env();
  const id = user('helper', 'shop_assistant');
  const perms = g.api('data.bootstrap', {}, tok.helper).data.user.perms || g.api('data.bootstrap', {}, tok.helper).data.perms;
  assert.ok(perms.includes('orders.save') && perms.includes('orders.receive') && perms.includes('orders.shift'));
  assert.ok(!perms.includes('orders.send'));
  assert.equal(g.api('orders.save', { client_id: 'h0', lines: [{ item_id: 'I0001', qty: 1 }] }, tok.helper).error.code, 'cashier_no_shop');
  // the cashier is in P002: an assistant joins it all the same, no shift is opened, the cashier keeps the shop
  const shifts = g.rows('Shifts').length;
  assert.equal(g.api('orders.shift', { shop: 'P002' }, tok.helper).ok, true);
  assert.equal(g.rows('Shifts').length, shifts);
  assert.equal(g.rows('Users').find((u) => u.username === 'cashier').shop, 'P002');
  assert.equal(g.api('orders.save', { client_id: 'h0', lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.helper).error.code, 'forbidden');
  const d = g.api('orders.save', { client_id: 'h1', lines: [{ item_id: 'I0001', qty: 2 }] }, tok.helper).data.order;
  assert.equal(d.status, 'draft');
  // the cashier of the shop sends it; the assistant still sees it
  const s = g.api('orders.save', { order_id: d.order_id, lines: [{ item_id: 'I0001', qty: 2 }], send: true }, tok.cashier).data.order;
  assert.equal(s.status, 'sent');
  assert.ok(g.api('orders.list', {}, tok.helper).data.some((o) => o.order_id === d.order_id));
  // the assistant leaves (no amount) and moves to another shop: that shop's orders, not the first one's
  assert.equal(g.api('orders.shiftEnd', {}, tok.helper).ok, true);
  assert.equal(g.rows('Users').find((u) => u.user_id === id).shop, '');
  assert.equal(g.api('orders.shift', { shop: 'P003' }, tok.helper).ok, true);
  assert.ok(!g.api('orders.list', {}, tok.helper).data.some((o) => o.order_id === d.order_id));
  // a cashier may still open a shift in the shop where the assistant is
  g.api('orders.shiftEnd', { amount: 0 }, tok.cashier);
  assert.equal(g.api('orders.shift', { shop: 'P003' }, tok.cashier).ok, true);
  // the admin gives the send tick: the assistant sends
  const r = g.api('users.save', { user_id: id, caps: ['orders.create', 'orders.send', 'orders.receive'] }, tok.admin);
  assert.equal(r.ok, true, JSON.stringify(r));
  tok.helper = g.api('auth.login', { username: 'helper', pin: '5678' }).data.token;
  assert.equal(g.api('orders.save', { client_id: 'h2', lines: [{ item_id: 'I0001', qty: 1 }], send: true }, tok.helper).data.order.status, 'sent');
});

test('a draft is the shop’s: the cashier and the branch manager review, change and send the assistant’s draft; distribution never sees it', () => {
  const { g, tok, user } = env();
  user('helper', 'shop_assistant');
  g.api('orders.shift', { shop: 'P002' }, tok.helper);
  user('mgr', 'branch_manager', { branches: ['P002'] });
  user('mgr2', 'branch_manager', { branches: ['P003'] });
  const d = g.api('orders.save', { client_id: 'd1', lines: [{ item_id: 'I0001', qty: 2 }] }, tok.helper).data.order;
  const drafts = (t, p) => g.api('orders.list', p || {}, t).data.filter((o) => o.status === 'draft').map((o) => o.order_id);
  assert.deepEqual(drafts(tok.cashier), [d.order_id]);
  assert.deepEqual(drafts(tok.mgr, { shop: 'P002' }), [d.order_id]);
  assert.deepEqual(drafts(tok.mgr2, { shop: 'P002' }), [], 'not their branch');
  assert.deepEqual(drafts(tok.dist), []);
  // the cashier changes it; the manager sends it (still written by the assistant)
  g.api('orders.save', { order_id: d.order_id, lines: [{ item_id: 'I0001', qty: 3 }] }, tok.cashier);
  assert.equal(g.api('orders.save', { order_id: d.order_id, lines: [{ item_id: 'I0001', qty: 3 }], send: true, shop: 'P002' }, tok.mgr2).error.code, 'cashier_no_shop');
  const s = g.api('orders.save', { order_id: d.order_id, lines: [{ item_id: 'I0001', qty: 4 }], send: true, shop: 'P002' }, tok.mgr).data.order;
  assert.equal(s.status, 'sent');
  assert.equal(Number(s.lines[0].qty), 4);
  assert.equal(g.rows('Orders').find((o) => o.order_id === d.order_id).created_by, g.rows('Users').find((u) => u.username === 'helper').user_id);
  // a manager never opens a shift (nor takes the shop's cash)
  assert.equal(g.api('orders.shift', { shop: 'P002' }, tok.mgr).error.code, 'forbidden');
  // a manager cancels a draft of their branch
  const d2 = g.api('orders.save', { client_id: 'd2', lines: [{ item_id: 'I0001', qty: 1 }] }, tok.helper).data.order;
  assert.equal(g.api('orders.cancel', { order_id: d2.order_id, shop: 'P002' }, tok.mgr).ok, true);
});

test('migration 82: who writes orders with their own ticks keeps sending them', () => {
  const g = createGas();
  g.seed('Users', [{ user_id: 'U1', username: 'c1', role: 'cashier', caps: 'orders.create,orders.receive', active: true },
                   { user_id: 'U2', username: 'c2', role: 'cashier', caps: '', active: true },
                   { user_id: 'U3', username: 'b1', role: 'branch_manager', caps: 'branches.view', active: true }]);
  g.run('withLock(function () { Perm.addLeafWith("orders.create", "orders.send"); })');
  const caps = Object.fromEntries(g.rows('Users').map((u) => [u.user_id, u.caps]));
  assert.deepEqual(caps, { U1: 'orders.create,orders.receive,orders.send', U2: '', U3: 'branches.view' });
  assert.ok(JSON.parse(g.run("JSON.stringify(Perm.permsOf(Repo.find('Users', 'user_id', 'U2')))")).includes('orders.send'));
});

test('distribution picks the unit a line is shown in: kept on approval and on amend; the quantity stays in the base unit', () => {
  const { g, tok } = env();
  g.seed('Items', [{ item_id: 'I0003', name: 'SUGAR', category: 'Food', unit: 'PC', pack_units: '1 BOX = 12 PC', min_stock: 0, active: true, store: 'DRY' }]);
  const o = g.api('orders.save', { lines: [{ item_id: 'I0003', qty: 24 }], send: true }, tok.cashier).data.order;
  const a = g.api('orders.approve', { order_id: o.order_id, lines: [{ line_no: 1, qty: 36, unit: 'BOX' }] }, tok.dist);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual([a.data.order.lines[0].approved_qty, a.data.order.lines[0].show_unit], [36, 'BOX']);
  assert.equal(g.api('shop.list', {}, tok.store).data[0].show_unit, 'BOX');
  // the unit changed alone: saved, the quantity untouched; a unit that is not the item's is ignored
  const m = g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 36, unit: 'PC' }] }, tok.dist);
  assert.equal(m.ok, true, JSON.stringify(m));
  assert.deepEqual([m.data.order.lines[0].target_qty, m.data.order.lines[0].show_unit], [36, 'PC']);
  const n = g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 36, unit: 'KG' }] }, tok.dist);
  assert.equal(n.error.code, 'nothing_changed');
});

test('a line handed already: a second handover says so (line_handed), not "not found"', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 2 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const l = g.api('shop.list', {}, tok.store).data[0];
  assert.equal(g.api('shop.hand', { date: '2026-11-01', client_id: 'a1', lines: [{ line_id: l.line_id, qty: 2 }] }, tok.store).ok, true);
  assert.equal(g.api('shop.hand', { date: '2026-11-01', client_id: 'a2', lines: [{ line_id: l.line_id, qty: 2 }] }, tok.store).error.code, 'line_handed');
  assert.equal(g.api('shop.hand', { date: '2026-11-01', client_id: 'a3', lines: [{ line_id: 'SL999999', qty: 1 }] }, tok.store).error.code, 'not_found');
});

test('the producing departments\' handing switched off: their products count as handed at approval (made when short), the stores hand as before', () => {
  const { g, tok, bal } = env();
  g.api('settings.deptHandAuto', { auto: true }, tok.admin);
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 5 }], send: true }, tok.cashier).data.order;
  const a = g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  assert.equal(a.ok, true, JSON.stringify(a));
  // the baklava box: handed at once (3 from the stock, 2 made); the flour waits for its storekeeper
  const lines = g.rows('ShopOrderLines').filter((l) => l.order_id === o.order_id);
  const box = lines.find((l) => l.item_id === 'I0002'), flour = lines.find((l) => l.item_id === 'I0001');
  assert.deepEqual([box.status, Number(box.handed_qty)], ['handed', 5]);
  assert.deepEqual([flour.status, Number(flour.handed_qty)], ['open', 0]);
  assert.equal(bal('I0002'), 0);
  assert.deepEqual(g.rows('Movements').filter((m) => m.kind === 'PROD_OUTPUT' && m.item_id === 'I0002').map((m) => Number(m.qty)), [2]);
  // nothing waits for the department
  assert.equal(g.api('data.bootstrap', {}, tok.baklava).data.shop_todo, 0);
  // raised by distribution after approval: the extra is handed at once too
  const m = g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 2, qty: 7 }] }, tok.dist);
  assert.equal(m.ok, true, JSON.stringify(m));
  assert.equal(Number(g.rows('ShopOrderLines').find((l) => l.line_id === box.line_id).handed_qty), 7);
  // switched back on: the department hands as before
  g.api('settings.deptHandAuto', { auto: false }, tok.admin);
  const o2 = g.api('orders.save', { lines: [{ item_id: 'I0002', qty: 1 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o2.order_id }, tok.dist);
  assert.equal(g.rows('ShopOrderLines').find((l) => l.order_id === o2.order_id).status, 'open');
});

test('items: the last purchase price of the store items, for those who see prices', () => {
  const { g, tok } = env();
  g.seed('Movements', [{ movement_id: 'M9001', kind: 'RECEIPT', date: '2026-10-27', party_id: 'P001', item_id: 'I0001', qty: 10, unit: 'KG', amount: 30, status: 'active' }]);
  const r = g.api('items.lastCosts', {}, tok.admin);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.costs.I0001, 3);
  assert.equal(g.api('items.lastCosts', {}, tok.cashier).error.code, 'forbidden');
});

test('loading invoice: a final product with no price set is billed at its cost (recipe at the latest prices), then the shop %', () => {
  const { g, tok } = env();
  g.seed('Movements', [{ movement_id: 'M9002', kind: 'RECEIPT', date: '2026-10-27', party_id: 'P001', item_id: 'I0001', qty: 10, unit: 'BAG', amount: 40, status: 'active' }]);
  g.seed('Recipes', [{ product: 'BAKLAVA BOX', item_id: 'I0001', qty_per_unit: 2 }]);
  g.api('parties.save', { party_id: 'P002', name: 'Shop A', kind: 'shop', inv_prices: true, inv_pct: 110 }, tok.admin);
  g.seed('Orders', [{ order_id: 'OA', order_no: 'O1', shop_party_id: 'P002', status: 'in_trip' }]);
  g.seed('ShopOrderLines', [{ line_id: 'SL1', order_id: 'OA', item_id: 'I0002', qty: 2, handed_qty: 2 }]);
  g.seed('Trips', [{ trip_id: 'T1', driver_id: 'x', status: 'open' }]);
  g.seed('TripStops', [{ trip_id: 'T1', order_id: 'OA', seq: 1 }]);
  const cost = JSON.parse(g.run("JSON.stringify(Masters.costPrice(Repo.find('Items', 'item_id', 'I0002')))"));
  assert.ok(cost >= 8, String(cost));
  const r = g.api('trips.prices', { trip_id: 'T1' }, tok.dist).data;
  assert.deepEqual(r.missing, {});
  assert.equal(r.prices.OA.I0002, Math.round(cost * 1.1 * 1e6) / 1e6);
  assert.equal(g.api('items.lastCosts', {}, tok.admin).data.final_costs.I0002, cost);
});

test('auto handing: one product with expired stock stays open for its department; the other products of the order are handed', () => {
  const { g, tok } = env();
  g.seed('Items', [{ item_id: 'I0005', name: 'KUNAFA TRAY', category: 'Food', unit: 'PC', min_stock: 0, active: true, store: 'FINAL', dept: 'P001' }]);
  g.seed('Balances', [{ item_id: 'I0005', qty: 2, unit: 'PC' }]);
  g.seed('Movements', [{ movement_id: 'MX1', date: '2020-01-01', kind: 'PROD_OUTPUT', item_id: 'I0005', qty: 2, unit: 'PC', expiry: '2020-01-02', status: 'active' }]);
  g.api('settings.deptHandAuto', { auto: true }, tok.admin);
  const o = g.api('orders.save', { lines: [{ item_id: 'I0002', qty: 2 }, { item_id: 'I0005', qty: 1 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id }, tok.dist).ok, true);
  const lines = g.rows('ShopOrderLines').filter((l) => l.order_id === o.order_id);
  assert.equal(lines.find((l) => l.item_id === 'I0002').status, 'handed');
  assert.equal(lines.find((l) => l.item_id === 'I0005').status, 'open', 'expired stock: left to its department');
  const fail = g.rows('Audit').find((a) => a.action === 'shop_auto_hand_failed' && a.entity_id === o.order_id);
  assert.match(String(fail.after), /stock_expired/);
});

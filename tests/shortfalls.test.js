'use strict';
// What the raw-material stores could not supply stays with purchasing until bought and brought to the shop, or not found.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env() {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'FLOUR', category: 'Food', unit: 'KG', min_stock: 0, active: true, store: 'DRY', pack_units: 'BAG=25' },
                   { item_id: 'I0002', name: 'BAKLAVA BOX', category: 'Food', unit: 'BOX', min_stock: 0, active: true, store: 'FINAL', dept: 'P001' },
                   { item_id: 'I0003', name: 'NAPKINS', category: 'Packaging', unit: 'PC', min_stock: 0, active: true, store: 'PACK' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Baklava section', kind: 'section', active: true },
                     { party_id: 'P002', name: 'Shop A', kind: 'shop', active: true },
                     { party_id: 'P009', name: 'Supplier X', kind: 'supplier', active: true }]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 10, unit: 'KG' }, { item_id: 'I0002', qty: 0, unit: 'BOX' }, { item_id: 'I0003', qty: 0, unit: 'PC' }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = { admin: g.api('auth.login', { username: 'admin', pin: '1234' }).data.token };
  assert.equal(g.api('settings.deptHandAuto', { auto: false }, tok.admin).ok, true);
  const user = (username, role, extra) => {
    g.api('users.save', { username, display_name: username, role, pin: '5678' }, tok.admin);
    const id = g.rows('Users').find((u) => u.username === username).user_id;
    if (extra) { const r = g.api('users.save', Object.assign({ user_id: id }, extra), tok.admin); assert.equal(r.ok, true, JSON.stringify(r)); }
    tok[username] = g.api('auth.login', { username, pin: '5678' }).data.token;
    return id;
  };
  user('cashier', 'cashier', { shop: 'P002' });
  user('dist', 'distribution');
  user('store', 'storekeeper', { stores: ['DRY', 'PACK'] });
  user('buyer', 'purchasing');
  const bal = (id) => Number(g.rows('Balances').find((b) => b.item_id === id).qty);
  return { g, tok, user, bal };
}

test('shortfalls: what the stock lacks is copied to purchasing at approval; bought (less than missing) and brought to the shop closes it, another not found', () => {
  const { g, tok, bal } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 60 }, { item_id: 'I0002', qty: 2 }, { item_id: 'I0003', qty: 100 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id }, tok.dist).ok, true);
  // at once, before the storekeeper does anything: 50 kg of flour (10 in stock) and the napkins (none); not the final product
  assert.equal(g.api('shortfall.list', {}, tok.store).error.code, 'forbidden');
  let open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => [s.item_id, s.qty, s.left, s.order_no]).sort(), [['I0001', 50, 50, o.order_no], ['I0003', 100, 100, o.order_no]]);
  assert.deepEqual(open.map((s) => [s.item_id, s.ordered_qty, s.store_qty, s.qty]).sort(), [['I0001', 60, 10, 50], ['I0003', 100, 0, 100]], 'the shop ordered 60, the store has 10: buy 50');
  assert.equal(g.api('data.bootstrap', {}, tok.buyer).data.shortfalls_open, 2);
  // the storekeeper's screen is as before: the whole lines, with their shortage
  const lines = g.api('shop.list', {}, tok.store).data;
  assert.deepEqual(lines.map((l) => [l.item_id, l.qty, l.shortage]).sort(), [['I0001', 60, 50], ['I0003', 100, 100]]);
  // nothing the storekeeper or distribution does afterwards changes what purchasing was given
  g.api('shop.hand', { client_id: 'h1', lines: [{ line_id: lines.find((l) => l.item_id === 'I0001').line_id, qty: 10 }] }, tok.store);
  g.api('shop.unavailable', { line_id: lines.find((l) => l.item_id === 'I0001').line_id, reason: 'none' }, tok.store);
  g.api('orders.closeShort', { order_id: o.order_id, reason: 'No more' }, tok.dist);
  open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => [s.item_id, s.qty]).sort(), [['I0001', 50], ['I0003', 100]]);
  const sf = open.find((s) => s.item_id === 'I0001');

  // the checks
  const buy = (extra) => g.api('shortfall.buy', Object.assign({ shortfall_id: sf.shortfall_id, client_id: 'b1', qty: 1, unit: 'BAG', party_id: 'P009', price: 40, expiry: '2099-01-01' }, extra), tok.buyer);
  assert.equal(buy({ party_id: 'P002' }).error.code, 'party_not_supplier');
  assert.equal(buy({ price: '' }).error.code, 'price_invalid');
  assert.equal(buy({ expiry: '' }).error.code, 'expiry_required', 'food needs its expiry');
  assert.equal(g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'x', qty: 1, party_id: 'P009', price: 1, expiry: '2099-01-01' }, tok.cashier).error.code, 'forbidden');

  // one bag (25 kg of the 50 missing) bought and brought: closed all the same; the stock does not move, a small order is at the shop
  const r = buy({});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(bal('I0001'), 0, 'the 10 kg handed went out; the bought bag came in and went out');
  assert.deepEqual([r.data.shortfall.bought_qty, r.data.shortfall.left, r.data.shortfall.status], [25, 25, 'done']);
  assert.equal(r.data.order.order_no, 'P-' + o.order_no);
  assert.equal(r.data.order.status, 'delivered');
  assert.equal(buy({}).data.duplicate, true, 'the same press twice: once');
  const movs = g.rows('Movements').filter((m) => String(m.client_id).startsWith('b1-'));
  assert.deepEqual(movs.map((m) => [m.kind, m.party_id, Number(m.qty), Number(m.final_amount) || '']), [['RECEIPT', 'P009', 25, 40], ['ISSUE', 'P002', -25, '']]);

  // the cashier receives it like any delivered order; distribution invoices it at the price paid
  const child = g.api('orders.list', {}, tok.cashier).data.find((x) => x.order_no === 'P-' + o.order_no);
  assert.equal(child.lines[0].handed_qty, 25);
  assert.equal(g.api('orders.receive', { order_id: child.order_id }, tok.cashier).error.code, 'temp_invalid', 'food needs its temperature');
  assert.equal(g.api('orders.receive', { order_id: child.order_id, temp: 20 }, tok.cashier).ok, true);
  const inv = g.api('invoices.create', { order_id: child.order_id }, tok.dist);
  assert.equal(inv.ok, true, JSON.stringify(inv));
  assert.equal(Number(inv.data.invoice.items[0].amount), 40);

  // closed: nothing more to buy on it (the shop got less than it lacked, nothing follows)
  assert.equal(g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'b3', qty: 1, party_id: 'P009', price: 2, expiry: '2099-01-01' }, tok.buyer).error.code, 'shortfall_closed');

  // the napkins cannot be found: closed with a reason
  const nap = open.find((s) => s.item_id === 'I0003');
  assert.equal(g.api('shortfall.fail', { shortfall_id: nap.shortfall_id }, tok.buyer).error.code, 'reason_required');
  assert.equal(g.api('shortfall.fail', { shortfall_id: nap.shortfall_id, reason: 'None in the market' }, tok.buyer).ok, true);
  assert.equal(g.api('shortfall.list', {}, tok.buyer).data.length, 0);
  const closed = g.api('shortfall.list', { status: 'closed' }, tok.buyer).data;
  assert.deepEqual(closed.map((s) => s.status).sort(), ['done', 'failed']);
  assert.equal(closed.find((s) => s.status === 'done').buys.length, 1);
});

test('shortfalls: «the store receives it today» closes it and changes nothing else; in stock at approval: nothing to purchasing', () => {
  const { g, tok, bal } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 8 }, { item_id: 'I0003', qty: 5 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => s.item_id), ['I0003'], 'the flour was in stock');
  const r = g.api('shortfall.toStore', { shortfall_id: open[0].shortfall_id }, tok.buyer);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.shortfall.status, 'to_store');
  assert.equal(g.api('shortfall.list', {}, tok.buyer).data.length, 0);
  assert.equal(bal('I0003'), 0);
  assert.equal(g.api('shop.list', {}, tok.store).data.find((l) => l.item_id === 'I0003').qty, 5, 'the storekeeper still has the line');
  assert.equal(g.api('shortfall.toStore', { shortfall_id: open[0].shortfall_id }, tok.buyer).error.code, 'shortfall_closed');
});

test('distribution adds lines before approving: an item of MORO, or a new product with photos, bought by purchasing', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 2 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id, add: [{ item_id: 'I0001', qty: 1 }] }, tok.dist).error.code, 'item_in_order');
  assert.equal(g.api('orders.approve', { order_id: o.order_id, add: [{ description: '', qty: 1 }] }, tok.dist).error.code, 'description_required');
  const pic = 'data:image/jpeg;base64,' + 'A'.repeat(100);
  const r = g.api('orders.approve', { order_id: o.order_id, add: [{ item_id: 'I0003', qty: 20 }, { description: 'Birthday candles', qty: 3, unit: 'pack', photos: [pic] }] }, tok.dist);
  assert.equal(r.ok, true, JSON.stringify(r));
  const ls = r.data.order.lines;
  assert.deepEqual(ls.map((l) => [l.item_id || l.description, l.approved_qty, !!l.added_by]), [['I0001', 2, false], ['I0003', 20, true], ['Birthday candles', 3, true]]);
  assert.deepEqual([ls[2].dept, ls[2].photos.length, ls[2].price], ['PURCHASE', 1, '']);
  // the napkins (none in stock) to purchasing's shortfalls; the candles to purchasing's special purchases
  assert.deepEqual(g.api('shortfall.list', {}, tok.buyer).data.map((s) => [s.item_id, s.qty]), [['I0003', 20]]);
  const mine = g.api('shop.list', { status: 'open', native: true }, tok.buyer).data.filter((l) => l.special);
  assert.deepEqual(mine.map((l) => [l.description, l.qty, l.photos.length]), [['Birthday candles', 3, 1]]);
});

test('worth buying early: only items that move and whose free stock covers less than a week', () => {
  const { g, tok } = env();
  const today = g.run('Util.today()');
  const d = (n) => { const x = new Date(today + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
  g.seed('Balances', [{ item_id: 'I0004', qty: 100, unit: 'KG' }]);
  g.seed('Items', [{ item_id: 'I0004', name: 'SUGAR', category: 'Food', unit: 'KG', min_stock: 0, active: true, store: 'DRY' },
                   { item_id: 'I0005', name: 'OLD THING', category: 'Packaging', unit: 'PC', min_stock: 0, active: true, store: 'PACK' }]);
  // flour: 30 kg used in 30 days (1 a day), 10 in stock → 10 days: not short; sugar: 300 used (10 a day), 100 → 10 days;
  // napkins: 60 used, none left → 0 days; the old thing: nothing used, none in stock → left out
  g.seed('Movements', [{ movement_id: 'M1', kind: 'ISSUE', date: d(3), party_id: 'P002', item_id: 'I0001', qty: -30, unit: 'KG', status: 'active' },
                       { movement_id: 'M2', kind: 'ISSUE', date: d(5), party_id: 'P002', item_id: 'I0004', qty: -300, unit: 'KG', status: 'active' },
                       { movement_id: 'M3', kind: 'ISSUE', date: d(2), party_id: 'P002', item_id: 'I0003', qty: -60, unit: 'PC', status: 'active' },
                       { movement_id: 'M4', kind: 'ISSUE', date: d(60), party_id: 'P002', item_id: 'I0005', qty: -60, unit: 'PC', status: 'active' }]);
  // dept requests: two got napkins, one asked but got none, one too old
  g.seed('Requests', [{ request_id: 'R1', date: d(2), party_id: 'P002', status: 'fulfilled' }, { request_id: 'R2', date: d(4), party_id: 'P002', status: 'partial' },
                      { request_id: 'R3', date: d(4), party_id: 'P002', status: 'rejected' }, { request_id: 'R4', date: d(40), party_id: 'P002', status: 'fulfilled' }]);
  g.seed('RequestLines', [{ request_id: 'R1', line_no: 1, item_id: 'I0003', qty: 30, issued_qty: 30 }, { request_id: 'R2', line_no: 1, item_id: 'I0003', qty: 30, issued_qty: 10 },
                          { request_id: 'R2', line_no: 2, item_id: 'I0003', qty: 5, issued_qty: 5 }, { request_id: 'R3', line_no: 1, item_id: 'I0003', qty: 9, issued_qty: 0 },
                          { request_id: 'R4', line_no: 1, item_id: 'I0003', qty: 9, issued_qty: 9 }]);
  const r = g.api('shortfall.suggest', {}, tok.buyer);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data.rows.map((x) => [x.item_id, x.cover, x.suggest, x.dept_reqs]), [['I0003', 0, 28, 2]]);
  assert.deepEqual(g.api('shortfall.suggest', { cover: 14 }, tok.buyer).data.rows.map((x) => x.item_id), ['I0003', 'I0004', 'I0001']);
});

test('shortfalls: a dept request the storekeeper gives in part or refuses, and the stock cannot cover, goes to purchasing', () => {
  const { g, tok, bal } = env();
  const today = g.run('Util.today()');
  const ask = (qty) => g.api('requests.create', { date: today, party_id: 'P001', lines: [{ item_id: 'I0001', qty }] }, tok.admin).data.request_id;
  const r1 = ask(10), r2 = ask(8);
  // part given while the stock still covers the rest: nothing to purchasing
  assert.equal(g.api('requests.fulfil', { request_id: r2, lines: [{ line_no: 1, qty: 3 }] }, tok.store).ok, true);
  assert.equal(g.api('shortfall.list', {}, tok.buyer).data.length, 0);
  // 7 of 10 given, the stock is empty: 3 to buy
  assert.equal(g.api('requests.fulfil', { request_id: r1, lines: [{ line_no: 1, qty: 7 }] }, tok.store).ok, true);
  assert.equal(bal('I0001'), 0);
  let open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => [s.kind, s.order_no, s.shop_party_id, s.ordered_qty, s.store_qty, s.qty]), [['dept', r1, 'P001', 10, 7, 3]]);
  // the requester keeps asking for the rest of r2, the storekeeper refuses it: 5 to buy, once
  g.api('requests.followup', { request_id: r2, lines: [{ line_no: 1, qty: 0 }] }, tok.admin);
  open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.equal(open.length, 1, 'r2 was not refused: the requester kept what was given');
  const r4 = g.api('requests.create', { date: today, party_id: 'P001', lines: [{ item_id: 'I0001', qty: 2 }] }, tok.admin);
  assert.equal(r4.error.code, 'request_over_stock');
  // buy r1's 3 kg: in from the supplier and out to the dept, no order, the request unchanged
  const sf = open[0];
  const b = g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'd1', qty: 3, party_id: 'P009', price: 2, expiry: '2099-01-01' }, tok.buyer);
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.equal(b.data.shortfall.status, 'done');
  assert.equal(b.data.order, undefined);
  const movs = g.rows('Movements').filter((m) => String(m.client_id).startsWith('d1-'));
  assert.deepEqual(movs.map((m) => [m.kind, m.party_id, Number(m.qty)]), [['RECEIPT', 'P009', 3], ['ISSUE', 'P001', -3]]);
  assert.equal(bal('I0001'), 0);
  assert.equal(g.rows('RequestLines').find((l) => l.request_id === r1).issued_qty, 7, 'the request itself does not change');
  assert.equal(g.rows('Orders').filter((o) => String(o.order_no).startsWith('P-')).length, 0);
});

test('shortfalls: a dept line refused when the stock is gone goes to purchasing with the reason', () => {
  const { g, tok } = env();
  const today = g.run('Util.today()');
  const ask = (qty) => g.api('requests.create', { date: today, party_id: 'P001', lines: [{ item_id: 'I0001', qty }] }, tok.admin).data.request_id;
  const r1 = ask(10), r2 = ask(6);
  g.api('requests.fulfil', { request_id: r1 }, tok.store);
  assert.equal(g.api('shortfall.list', {}, tok.buyer).data.length, 0, 'r1 given in full');
  assert.equal(g.api('requests.reject', { request_id: r2, reason: 'No stock' }, tok.store).ok, true);
  const open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => [s.order_no, s.qty, s.store_qty]), [[r2, 6, 0]]);
  assert.match(open[0].reason, /No stock/);
  assert.equal(g.api('shortfall.fail', { shortfall_id: open[0].shortfall_id, reason: 'None in the market' }, tok.buyer).ok, true);
});

test('shortfalls: the shortages tab, its buttons and the special requests are separate permissions; who had «special» keeps the buttons', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0003', qty: 5 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const id = g.rows('Users').find((u) => u.username === 'buyer').user_id;
  const set = (caps) => { g.run("Repo.update('Users', 'user_id', '" + id + "', { caps: '" + caps + "' }); Repo.flush(); Repo.reset();"); tok.p2 = g.api('auth.login', { username: 'buyer', pin: '5678' }).data.token; };
  const sf = () => g.api('shortfall.list', {}, tok.p2);
  const store = () => g.api('shortfall.toStore', { shortfall_id: 'SF000001' }, tok.p2);
  // the tab only: sees the list, no buttons
  set('shop.shortage');
  assert.equal(sf().data.length, 1);
  assert.equal(store().error.code, 'forbidden');
  // the special requests only: no shortages
  set('shop.special_req');
  assert.equal(sf().error.code, 'forbidden');
  assert.equal(g.api('special.list', {}, tok.p2).ok, true);
  // the buttons alone work with the tab they need
  set('shop.shortage_act');
  assert.equal(sf().data.length, 1);
  // a list saved before the split («special» held both): keeps the buttons and the special requests
  set('shop.special');
  assert.equal(g.api('special.list', {}, tok.p2).ok, true);
  assert.equal(store().ok, true);
});

test('shortfalls: packaging bought and brought is received without a temperature', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0003', qty: 5 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const sf = g.api('shortfall.list', {}, tok.buyer).data[0];
  const b = g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'n1', qty: 5, party_id: 'P009', price: 1 }, tok.buyer);
  assert.equal(b.ok, true, JSON.stringify(b));
  const r = g.api('orders.receive', { order_id: b.data.order.order_id }, tok.cashier);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(g.rows('Orders').find((x) => x.order_id === b.data.order.order_id).arrival_temp, '');
});

test('shortfalls: the same item left open from a day before and asked again by the same shop is delivered once, closing both', () => {
  const { g, tok } = env();
  const o1 = g.api('orders.save', { lines: [{ item_id: 'I0003', qty: 5 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o1.order_id }, tok.dist);
  const o2 = g.api('orders.save', { lines: [{ item_id: 'I0003', qty: 8 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o2.order_id }, tok.dist);
  let open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.equal(open.length, 2);
  const old = open.find((s) => s.order_no === o1.order_no);
  assert.deepEqual(old.twins.map((x) => [x.order_no, x.qty]), [[o2.order_no, 8]]);
  const b = g.api('shortfall.buy', { shortfall_id: old.shortfall_id, client_id: 't1', qty: 8, party_id: 'P009', price: 1 }, tok.buyer);
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.equal(g.api('shortfall.list', {}, tok.buyer).data.length, 0, 'both closed');
  assert.equal(g.rows('Orders').filter((x) => x.parent_id).length, 1, 'one delivery');
  const closed = g.api('shortfall.list', { status: 'closed' }, tok.buyer).data;
  assert.match(closed.find((s) => s.order_no === o2.order_no).note, new RegExp(o1.order_no));
});

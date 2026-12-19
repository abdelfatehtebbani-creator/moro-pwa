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

test('shortfalls: what the stock lacks goes to purchasing at approval; bought in part and brought to the shop, the rest not found', () => {
  const { g, tok, bal } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 60 }, { item_id: 'I0002', qty: 2 }, { item_id: 'I0003', qty: 100 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id }, tok.dist).ok, true);
  // at once, before the storekeeper does anything: 50 kg of flour (10 in stock) and the napkins (none); not the final product
  assert.equal(g.api('shortfall.list', {}, tok.store).error.code, 'forbidden');
  let open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => [s.item_id, s.qty, s.left, s.order_no]).sort(), [['I0001', 50, 50, o.order_no], ['I0003', 100, 100, o.order_no]]);
  assert.equal(g.api('data.bootstrap', {}, tok.buyer).data.shortfalls_open, 2);
  // the storekeeper prepares only what the stock has: 10 kg of flour; the napkins line is closed (with purchasing)
  const lines = g.api('shop.list', {}, tok.store).data;
  assert.deepEqual(lines.map((l) => [l.item_id, l.qty]), [['I0001', 10]]);
  assert.equal(g.api('shop.hand', { client_id: 'h1', lines: [{ line_id: lines[0].line_id, qty: 10 }] }, tok.store).ok, true);
  const v = g.api('orders.list', {}, tok.dist).data.find((x) => x.order_id === o.order_id);
  assert.deepEqual(v.lines.map((l) => [l.item_id, l.approved_qty, l.purchase_qty]), [['I0001', 60, 50], ['I0002', 2, 0], ['I0003', 100, 100]]);
  const sf = open.find((s) => s.item_id === 'I0001');

  // the checks
  const buy = (extra) => g.api('shortfall.buy', Object.assign({ shortfall_id: sf.shortfall_id, client_id: 'b1', qty: 1, unit: 'BAG', party_id: 'P009', price: 40, expiry: '2099-01-01' }, extra), tok.buyer);
  assert.equal(buy({ qty: 3 }).error.code, 'qty_too_much', '3 bags = 75 kg, only 50 missing');
  assert.equal(buy({ party_id: 'P002' }).error.code, 'party_not_supplier');
  assert.equal(buy({ price: '' }).error.code, 'price_invalid');
  assert.equal(buy({ expiry: '' }).error.code, 'expiry_required', 'food needs its expiry');
  assert.equal(buy({ source: 'stock' }).error.code, 'stock_short', 'nothing free in the store');
  assert.equal(g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'x', qty: 1, party_id: 'P009', price: 1, expiry: '2099-01-01' }, tok.cashier).error.code, 'forbidden');

  // one bag (25 kg) bought and brought: the stock does not move, a small order is at the shop
  const r = buy({});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(bal('I0001'), 0, 'the 10 kg handed went out; the bought bag came in and went out');
  assert.deepEqual([r.data.shortfall.bought_qty, r.data.shortfall.left, r.data.shortfall.status], [25, 25, 'open']);
  assert.equal(r.data.order.order_no, 'P-' + o.order_no);
  assert.equal(r.data.order.status, 'delivered');
  assert.equal(buy({}).data.duplicate, true, 'the same press twice: once');
  const movs = g.rows('Movements').filter((m) => String(m.client_id).startsWith('b1-'));
  assert.deepEqual(movs.map((m) => [m.kind, m.party_id, Number(m.qty), Number(m.final_amount) || '']), [['RECEIPT', 'P009', 25, 40], ['ISSUE', 'P002', -25, '']]);

  // the cashier receives it like any delivered order; distribution invoices it at the price paid
  const child = g.api('orders.list', {}, tok.cashier).data.find((x) => x.order_no === 'P-' + o.order_no);
  assert.equal(child.lines[0].handed_qty, 25);
  assert.equal(g.api('orders.receive', { order_id: child.order_id, temp: 20 }, tok.cashier).ok, true);
  const inv = g.api('invoices.create', { order_id: child.order_id }, tok.dist);
  assert.equal(inv.ok, true, JSON.stringify(inv));
  assert.equal(Number(inv.data.invoice.items[0].amount), 40);

  // the rest of the flour bought into the store (a receipt), then handed from the stock: closed; its own number
  g.api('movements.save', { movements: [{ client_id: 'rc', kind: 'RECEIPT', date: '2026-12-01', party_id: 'P009', item_id: 'I0001', qty: 30, unit: 'KG', price: 2, per: 'KG', amount: 60, doc_no: 'INV-9', location: 'A', expiry: '2099-01-01' }] }, tok.admin);
  const r2 = g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'b2', qty: 25, unit: 'KG', source: 'stock' }, tok.buyer);
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual([r2.data.shortfall.status, r2.data.order.order_no], ['done', 'P2-' + o.order_no]);
  assert.equal(bal('I0001'), 5);
  assert.equal(g.rows('Movements').filter((m) => String(m.client_id).startsWith('b2-')).length, 1, 'an issue only');
  assert.equal(g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'b3', qty: 1, party_id: 'P009', price: 2, expiry: '2099-01-01' }, tok.buyer).error.code, 'shortfall_closed');

  // the napkins cannot be found: closed with a reason
  const nap = open.find((s) => s.item_id === 'I0003');
  assert.equal(g.api('shortfall.fail', { shortfall_id: nap.shortfall_id }, tok.buyer).error.code, 'reason_required');
  assert.equal(g.api('shortfall.fail', { shortfall_id: nap.shortfall_id, reason: 'None in the market' }, tok.buyer).ok, true);
  open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.equal(open.length, 0);
  const closed = g.api('shortfall.list', { status: 'closed' }, tok.buyer).data;
  assert.deepEqual(closed.map((s) => s.status).sort(), ['done', 'failed']);
  assert.equal(closed.find((s) => s.status === 'done').buys.length, 2);
});

test('shortfalls: stock the books had but the store did not: the storekeeper\'s «cannot supply» sends the rest on', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 8 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  assert.equal(g.api('shortfall.list', {}, tok.buyer).data.length, 0, 'in stock at approval');
  const fl = g.api('shop.list', {}, tok.store).data[0];
  g.api('shop.hand', { client_id: 'h', lines: [{ line_id: fl.line_id, qty: 3 }] }, tok.store);
  g.api('shop.unavailable', { line_id: fl.line_id, reason: 'Wet bags' }, tok.store);
  assert.deepEqual(g.api('shortfall.list', {}, tok.buyer).data.map((s) => [s.item_id, s.qty, s.reason]), [['I0001', 5, 'Wet bags']]);
  const v = g.api('orders.list', {}, tok.dist).data.find((x) => x.order_id === o.order_id);
  assert.equal(v.status, 'ready', 'the order goes on with what was handed');
});

test('shortfalls: distribution lowering a line takes from what purchasing has not bought yet; raising beyond the stock adds to it', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 30 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const sf = () => g.api('shortfall.list', { status: 'all' }, tok.buyer).data;
  assert.deepEqual(sf().map((s) => s.qty), [20]);
  // 30 → 15: purchasing's part goes down to 5, the storekeeper still prepares 10
  assert.equal(g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 15 }] }, tok.dist).ok, true);
  assert.deepEqual(sf().map((s) => s.qty), [5]);
  const line = () => g.rows('ShopOrderLines').find((l) => l.order_id === o.order_id);
  assert.deepEqual([Number(line().qty), Number(line().purchase_qty)], [10, 5]);
  // 15 → 8: purchasing's part closed (nothing bought), the storekeeper's down to 8
  g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 8 }] }, tok.dist);
  assert.deepEqual([Number(line().qty), Number(line().purchase_qty)], [8, 0]);
  assert.equal(g.api('shortfall.list', {}, tok.buyer).data.length, 0);
  // 8 → 14: 10 in stock, 4 to purchasing (a new shortfall: the first was closed)
  g.api('orders.amend', { order_id: o.order_id, lines: [{ line_no: 1, qty: 14 }] }, tok.dist);
  assert.deepEqual([Number(line().qty), Number(line().purchase_qty)], [10, 4]);
  assert.deepEqual(g.api('shortfall.list', {}, tok.buyer).data.map((s) => s.qty), [4]);
});

test('distribution adds lines before approving: an item of MORO, or a new product bought by purchasing', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 2 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id, add: [{ item_id: 'I0001', qty: 1 }] }, tok.dist).error.code, 'item_in_order');
  assert.equal(g.api('orders.approve', { order_id: o.order_id, add: [{ description: '', qty: 1 }] }, tok.dist).error.code, 'description_required');
  const r = g.api('orders.approve', { order_id: o.order_id, add: [{ item_id: 'I0003', qty: 20 }, { description: 'Birthday candles', qty: 3, unit: 'pack', price: 5 }] }, tok.dist);
  assert.equal(r.ok, true, JSON.stringify(r));
  const ls = r.data.order.lines;
  assert.deepEqual(ls.map((l) => [l.item_id || l.description, l.approved_qty, !!l.added_by]), [['I0001', 2, false], ['I0003', 20, true], ['Birthday candles', 3, true]]);
  assert.equal(ls[2].dept, 'PURCHASE');
  // the napkins (none in stock) to purchasing; the candles to purchasing's special purchases
  assert.deepEqual(g.api('shortfall.list', {}, tok.buyer).data.map((s) => [s.item_id, s.qty]), [['I0003', 20]]);
  const mine = g.api('shop.list', { status: 'open', native: true }, tok.buyer).data.filter((l) => l.special);
  assert.deepEqual(mine.map((l) => [l.description, l.qty]), [['Birthday candles', 3]]);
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
  const r = g.api('shortfall.suggest', {}, tok.buyer);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data.rows.map((x) => [x.item_id, x.cover, x.suggest]), [['I0003', 0, 28]]);
  assert.deepEqual(g.api('shortfall.suggest', { cover: 14 }, tok.buyer).data.rows.map((x) => x.item_id), ['I0003', 'I0004', 'I0001']);
});

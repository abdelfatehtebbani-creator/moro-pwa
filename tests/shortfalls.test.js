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

test('shortfalls: a store line closed short goes to purchasing, bought in part and brought to the shop, the rest not found', () => {
  const { g, tok, bal } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 60 }, { item_id: 'I0002', qty: 2 }, { item_id: 'I0003', qty: 100 }], send: true }, tok.cashier).data.order;
  assert.equal(g.api('orders.approve', { order_id: o.order_id }, tok.dist).ok, true);
  const lines = g.api('shop.list', {}, tok.store).data;
  const flour = lines.find((l) => l.item_id === 'I0001'), napkins = lines.find((l) => l.item_id === 'I0003');
  // 10 kg of flour handed, the rest not available; no napkins at all
  assert.equal(g.api('shop.hand', { client_id: 'h1', lines: [{ line_id: flour.line_id, qty: 10 }] }, tok.store).ok, true);
  assert.equal(g.api('shop.unavailable', { line_id: flour.line_id, reason: 'Out of stock' }, tok.store).ok, true);
  assert.equal(g.api('shop.unavailable', { line_id: napkins.line_id, reason: 'Out of stock' }, tok.store).ok, true);
  assert.equal(g.api('shortfall.list', {}, tok.store).error.code, 'forbidden');
  let open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => [s.item_id, s.qty, s.left, s.order_no]).sort(), [['I0001', 50, 50, o.order_no], ['I0003', 100, 100, o.order_no]]);
  assert.equal(g.api('data.bootstrap', {}, tok.buyer).data.shortfalls_open, 2);
  const sf = open.find((s) => s.item_id === 'I0001');

  // the checks
  const buy = (extra) => g.api('shortfall.buy', Object.assign({ shortfall_id: sf.shortfall_id, client_id: 'b1', qty: 1, unit: 'BAG', party_id: 'P009', price: 40, expiry: '2099-01-01' }, extra), tok.buyer);
  assert.equal(buy({ qty: 3 }).error.code, 'qty_too_much', '3 bags = 75 kg, only 50 missing');
  assert.equal(buy({ party_id: 'P002' }).error.code, 'party_not_supplier');
  assert.equal(buy({ price: '' }).error.code, 'price_invalid');
  assert.equal(buy({ expiry: '' }).error.code, 'expiry_required', 'food needs its expiry');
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

  // the rest of the flour bought: closed; the second purchase gets its own number
  const r2 = g.api('shortfall.buy', { shortfall_id: sf.shortfall_id, client_id: 'b2', qty: 25, unit: 'KG', party_id: 'P009', price: 2, expiry: '2099-01-01', doc_no: 'INV-7' }, tok.buyer);
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual([r2.data.shortfall.status, r2.data.order.order_no], ['done', 'P2-' + o.order_no]);
  assert.equal(g.rows('Movements').find((m) => m.client_id === 'b2-in').doc_no, 'INV-7');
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

test('shortfalls: distribution closing an order short sends the missing store items to purchasing, not the final products', () => {
  const { g, tok } = env();
  const o = g.api('orders.save', { lines: [{ item_id: 'I0001', qty: 4 }, { item_id: 'I0002', qty: 2 }, { item_id: 'I0003', qty: 5 }], send: true }, tok.cashier).data.order;
  g.api('orders.approve', { order_id: o.order_id }, tok.dist);
  const flour = g.api('shop.list', {}, tok.store).data.find((l) => l.item_id === 'I0001');
  g.api('shop.hand', { client_id: 'h', lines: [{ line_id: flour.line_id, qty: 4 }] }, tok.store);
  assert.equal(g.api('orders.closeShort', { order_id: o.order_id, reason: 'No more' }, tok.dist).ok, true);
  const open = g.api('shortfall.list', {}, tok.buyer).data;
  assert.deepEqual(open.map((s) => [s.item_id, s.qty]), [['I0003', 5]], 'flour was handed in full; the baklava is a final product');
});

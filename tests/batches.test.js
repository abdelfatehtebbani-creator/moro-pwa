'use strict';
// Expiry by batch: the stock on hand is the latest receipts (covered from the newest back), each with its expiry.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env(balance) {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'MILK', category: 'Food', unit: 'TIN', min_stock: 0, active: true, store: 'CHILLED' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }, { party_id: 'P002', name: 'Kitchen', kind: 'section', active: true }]);
  g.seed('Movements', [
    { movement_id: 'M000001', date: '2026-10-01', kind: 'RECEIPT', party_id: 'P001', item_id: 'I0001', qty: 100, unit: 'TIN', expiry: '2026-10-24', status: 'active' },
    { movement_id: 'M000002', date: '2026-10-23', kind: 'RECEIPT', party_id: 'P001', item_id: 'I0001', qty: 1, unit: 'TIN', expiry: '2026-11-23', status: 'active' }]);
  g.seed('Balances', [{ item_id: 'I0001', qty: balance, unit: 'TIN', last_expiry: '2026-11-23' }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  const boot = () => g.api('data.bootstrap', {}, tok).data;
  return { g, tok, boot };
}
const lastExpiry = (d) => d.balances.rows[0][d.balances.columns.indexOf('last_expiry')];

test('101 tins: 100 expire tomorrow, 1 next month; the nearest expiry is tomorrow, not the last receipt', () => {
  const d = env(101).boot();
  assert.deepEqual(d.batches.I0001, [['2026-10-24', 100], ['2026-11-23', 1]]);
  assert.equal(lastExpiry(d), '2026-10-24');
});

test('90 tins: 89 tomorrow and 1 next month; 1 tin: only next month', () => {
  assert.deepEqual(env(90).boot().batches.I0001, [['2026-10-24', 89], ['2026-11-23', 1]]);
  const d = env(1).boot();
  assert.deepEqual(d.batches.I0001, [['2026-11-23', 1]]);
  assert.equal(lastExpiry(d), '2026-11-23');
});

test('a count that corrects the expiry replaces the batches up to the count date', () => {
  const { g, tok, boot } = env(101);
  const id = g.api('counts.open', { store: 'CHILLED', date: '2026-10-23', period: 'monthly' }, tok).data.count.count_id;
  g.api('counts.save', { count_id: id, lines: [{ item_id: 'I0001', counted_qty: 101, unit: 'TIN', counted_expiry: '2026-12-31' }] }, tok);
  assert.equal(g.api('counts.approve', { count_id: id }, tok).ok, true);
  assert.deepEqual(boot().batches.I0001, [['2026-12-31', 101]]);
});

test('a batch used up long ago does not hide new stock: replayed in date order', () => {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'MILK', category: 'Food', unit: 'TIN', min_stock: 0, active: true, store: 'CHILLED' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }, { party_id: 'P002', name: 'Kitchen', kind: 'section', active: true }]);
  g.seed('Movements', [
    { movement_id: 'M000001', date: '2026-01-01', kind: 'RECEIPT', party_id: 'P001', item_id: 'I0001', qty: 10, unit: 'TIN', expiry: '2027-12-31', status: 'active' },
    { movement_id: 'M000002', date: '2026-02-01', kind: 'ISSUE', party_id: 'P002', item_id: 'I0001', qty: -10, unit: 'TIN', status: 'active' },
    { movement_id: 'M000003', date: '2026-10-01', kind: 'RECEIPT', party_id: 'P001', item_id: 'I0001', qty: 5, unit: 'TIN', expiry: '2026-10-10', status: 'active' }]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 5, unit: 'TIN', last_expiry: '2026-10-10' }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  assert.deepEqual(g.api('data.bootstrap', {}, tok).data.batches.I0001, [['2026-10-10', 5]]);
});

test('the stock is the latest receipts: an older receipt with a later expiry and a return without a date do not show', () => {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'SUGAR', category: 'Food', unit: 'BAG', min_stock: 0, active: true, store: 'DRY' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Classic', kind: 'supplier', active: true }, { party_id: 'P002', name: 'Kitchen', kind: 'section', active: true }]);
  const r = (id, date, qty, expiry) => ({ movement_id: id, date, kind: 'RECEIPT', party_id: 'P001', item_id: 'I0001', qty, unit: 'BAG', expiry, status: 'active' });
  g.seed('Movements', [
    r('M000001', '2026-09-01', 4, '2028-11-22'),
    { movement_id: 'M000002', date: '2026-10-02', kind: 'DEPT_RETURN', party_id: 'P002', item_id: 'I0001', qty: 2, unit: 'BAG', status: 'active' },
    r('M000003', '2026-10-25', 5, '2028-03-31'),
    { movement_id: 'M000004', date: '2026-10-26', kind: 'ISSUE', party_id: 'P002', item_id: 'I0001', qty: -3, unit: 'BAG', status: 'active' },
    r('M000005', '2026-10-29', 4, '2028-03-31'),
    r('M000006', '2026-10-31', 5, '2028-03-31')]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 17, unit: 'BAG' }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  // 14 bags from the three latest receipts, the 3 left from the receipt before them
  assert.deepEqual(g.api('data.bootstrap', {}, tok).data.batches.I0001, [['2028-03-31', 14], ['2028-11-22', 3]]);
});

test('the final products store keeps a record only of the products received into it (Receive goods)', () => {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'CAKE BOUGHT', unit: 'PC', active: true, store: 'FINAL' },
                   { item_id: 'I0002', name: 'BAKLAVA MADE', unit: 'PC', active: true, store: 'FINAL' },
                   { item_id: 'I0003', name: 'MILK', unit: 'TIN', active: true, store: 'CHILLED' },
                   { item_id: 'I0004', name: 'CAKE DELETED', unit: 'PC', active: true, store: 'FINAL' }]);
  g.seed('Movements', [
    { movement_id: 'M1', date: '2026-12-01', kind: 'RECEIPT', item_id: 'I0001', qty: 5, status: 'active' },
    { movement_id: 'M2', date: '2026-12-01', kind: 'PROD_OUTPUT', item_id: 'I0002', qty: 9, status: 'active' },
    { movement_id: 'M3', date: '2026-12-01', kind: 'RECEIPT', item_id: 'I0003', qty: 2, status: 'active' },
    { movement_id: 'M4', date: '2026-12-01', kind: 'RECEIPT', item_id: 'I0004', qty: 1, status: 'deleted' }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  assert.deepEqual(g.api('data.bootstrap', {}, tok).data.received_final, ['I0001']);
});

test('expired stock is not issued: the date is corrected, or what expired is disposed of; then it goes out', () => {
  const issue = (g, tok, cid) => g.api('movements.save', { movements: [{ client_id: cid, kind: 'ISSUE', date: g.run('Util.today()'), party_id: 'P002', item_id: 'I0001', qty: 1, unit: 'TIN' }] }, tok);
  // 100 tins past 24-Oct-26 (as old as the oldest batch), 1 tin to 23-Nov-26: all of it is past today's date in these tests
  const a = env(101);
  a.g.run("Repo.update('Movements', 'movement_id', 'M000002', { expiry: '2099-01-01' }); Repo.reset();");
  const r = issue(a.g, a.tok, 'x1');
  assert.equal(r.error.code, 'stock_expired');
  assert.match(r.error.detail, /MILK \(100 TIN, 2026-10-24\)/);
  // the date was typed wrong: corrected on every receipt with that date, and the item goes out
  assert.equal(a.g.api('stock.fixExpiry', { item_id: 'I0001', from: '2026-10-24', to: '2099-02-01' }, a.tok).ok, true);
  assert.deepEqual(a.boot().batches.I0001, [['2099-01-01', 1], ['2099-02-01', 100]]);
  assert.equal(issue(a.g, a.tok, 'x2').ok, true);
  // or it is thrown away: the storekeeper asks, distribution approves; then one disposal of what expired, the rest goes out
  const b = env(101);
  b.g.run("Repo.update('Movements', 'movement_id', 'M000002', { expiry: '2099-01-01' }); Repo.reset();");
  const req = b.g.api('stock.disposeExpired', { item_id: 'I0001', expiry: '2026-10-24', client_id: 'd1', note: 'swollen tins' }, b.tok);
  assert.equal(req.ok, true, JSON.stringify(req));
  assert.equal(req.data.disposal.status, 'pending');
  assert.equal(b.g.api('stock.disposeExpired', { item_id: 'I0001', expiry: '2026-10-24', client_id: 'd2' }, b.tok).data.duplicate, true);
  assert.equal(b.g.rows('Movements').filter((m) => m.kind === 'DISPOSAL').length, 0);
  assert.equal(issue(b.g, b.tok, 'x3').error.code, 'stock_expired');
  assert.deepEqual(b.boot().disposals.map((d) => [d.qty, d.expiry]), [[100, '2026-10-24']]);
  // a refusal needs its reason
  assert.equal(b.g.api('stock.disposalDecide', { disposal_id: req.data.disposal.disposal_id, approve: false }, b.tok).error.code, 'reason_required');
  const ok = b.g.api('stock.disposalDecide', { disposal_id: req.data.disposal.disposal_id, approve: true }, b.tok);
  assert.equal(ok.data.disposal.status, 'approved');
  assert.equal(b.g.api('stock.disposalDecide', { disposal_id: req.data.disposal.disposal_id, approve: true }, b.tok).error.code, 'disposal_decided');
  const disp = b.g.rows('Movements').filter((m) => m.kind === 'DISPOSAL');
  assert.deepEqual(disp.map((m) => [m.qty, m.purpose]), [[-100, 'Expired 2026-10-24 (' + req.data.disposal.disposal_id + ')']]);
  assert.deepEqual(b.boot().batches.I0001, [['2099-01-01', 1]]);
  assert.equal(b.boot().disposals.length, 0);
  assert.equal(issue(b.g, b.tok, 'x4').ok, true);
});

test('the disposal request: only distribution (or the admin) approves it; a corrected date cancels it', () => {
  const { g, tok } = env(101);
  g.run("Repo.update('Movements', 'movement_id', 'M000002', { expiry: '2099-01-01' }); Repo.reset();");
  const caps = g.run("Perm.capsOf({ role: 'storekeeper' }).indexOf('issue.disposal') >= 0 && Perm.capsOf({ role: 'storekeeper' }).indexOf('issue.disposal_approve') < 0 && Perm.capsOf({ role: 'distribution' }).indexOf('issue.disposal_approve') >= 0");
  assert.equal(caps, true);
  const id = g.api('stock.disposeExpired', { item_id: 'I0001', client_id: 'd1' }, tok).data.disposal.disposal_id;
  g.api('stock.fixExpiry', { item_id: 'I0001', from: '2026-10-24', to: '2099-02-01' }, tok);
  assert.equal(g.rows('Disposals').find((d) => d.disposal_id === id).status, 'cancelled');
});

'use strict';
// The accountant's reports built on the server (for MyFiles): each needs its report tick; stock value, takings, sales by channel, losses.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

test('server reports: the tick decides; stock value at the last purchase price; Arabic words', () => {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'SUGAR', name_ar: 'سكر', category: 'Food', unit: 'KG', min_stock: 0, active: true, store: 'DRY' },
    { item_id: 'I0002', name: 'SALT', category: 'Food', unit: 'KG', min_stock: 0, active: true, store: 'DRY' },
    { item_id: 'I0003', name: 'OLD', category: 'Food', unit: 'KG', min_stock: 0, active: false, store: 'DRY' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Supplier A', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  g.seed('Movements', [{ movement_id: 'M000001', date: '2026-11-01', kind: 'RECEIPT', party_id: 'P001', item_id: 'I0001', qty: 10, unit: 'KG', amount: 50, status: 'active' }]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 10, unit: 'KG' }]);
  g.api('users.save', { username: 'cash1', display_name: 'C', role: 'cashier', pin: '5555' }, admin);
  const cashier = g.api('auth.login', { username: 'cash1', pin: '5555' }).data.token;
  assert.equal(g.api('report.build', { id: 'valuation' }, cashier).error.code, 'forbidden');
  const v = g.api('report.build', { id: 'valuation' }, admin).data;
  const row = v.rows.find((r) => r[2] === 'SUGAR');
  assert.ok(row, JSON.stringify(v.rows));
  assert.deepEqual([row[1], row[3], row[5], row[6]], ['I0001', 10, 5, 50]);
  // zero balances: left out, unless asked for (every active item)
  const ids = (d) => d.rows.map((r) => r[1]).filter(Boolean);
  const nz = ids(v), all = ids(g.api('report.build', { id: 'valuation', zero: true }, admin).data);
  assert.deepEqual([nz, all.sort()], [['I0001'], ['I0001', 'I0002']], 'an inactive item with nothing left stays out');
  const ar = g.api('report.build', { id: 'valuation', lang: 'ar' }, admin).data;
  assert.ok(ar.title.startsWith('قيمة المخزون في'));
  assert.ok(ar.rows.some((r) => r[2] === 'سكر'));
  assert.ok(JSON.stringify(ar.columns).includes('رقم الصنف'));
  assert.equal(g.api('report.build', { id: 'takings', from: '2026-11-10', to: '2026-11-01' }, admin).error.code, 'dates_invalid');
  for (const id of ['takings', 'salesChannels', 'losses', 'margin']) assert.equal(g.api('report.build', { id, from: '2026-11-01', to: '2026-11-30' }, admin).ok, true, id);
});

test('purchase orders: a reader only (the accountant) sees every order once sent, never a draft; the writer sees their own', () => {
  const g = createGas();
  g.seed('Parties', [{ party_id: 'P001', name: 'Supplier A', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  for (const [u, role] of [['buyer', 'purchasing'], ['acc', 'accountant']]) g.api('users.save', { username: u, display_name: u, role, pin: '5555' }, admin);
  const buyer = g.api('auth.login', { username: 'buyer', pin: '5555' }).data.token, acc = g.api('auth.login', { username: 'acc', pin: '5555' }).data.token;
  const line = [{ description: 'Sugar', qty: 2, unit: 'BAG', price: 50 }];
  g.api('lpo.save', { date: '2026-11-20', party_id: 'P001', lines: line }, buyer);
  g.api('lpo.save', { date: '2026-11-21', party_id: 'P001', lines: line, submit: true }, buyer);
  const seen = g.api('lpo.list', {}, acc).data.lpos;
  assert.deepEqual(seen.map((l) => l.status), ['submitted']);
  const one = g.api('lpo.get', { lpo_id: seen[0].lpo_id }, acc).data;
  assert.deepEqual([one.party_name, one.lines.length], ['Supplier A', 1]);
  assert.equal(g.api('lpo.list', {}, buyer).data.lpos.length, 2);
});

test('a write is applied to the sheets before the lock is released (two requests one second apart never share a number)', () => {
  const g = createGas();
  g.seed('Parties', [{ party_id: 'P011', name: 'Kunafa', kind: 'section', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  g.run(`var __order = []; SpreadsheetApp.flush = function () { __order.push('flush'); };
    var __lock = LockService.getScriptLock; LockService.getScriptLock = function () { var l = __lock(); var r = l.releaseLock; l.releaseLock = function () { __order.push('release'); r(); }; return l; };`);
  g.api('settings.idle', { minutes: 7 }, admin);
  const order = JSON.parse(g.run('JSON.stringify(__order)'));
  assert.ok(order.indexOf('flush') >= 0 && order.indexOf('flush') < order.lastIndexOf('release'), order.join(','));
});

test('the menu applied to final products: names, prices and a picture; a name another item has is refused; the cards read the picture', () => {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'BAKLAWA GREEN', category: 'Food', unit: 'KG', active: true, store: 'FINAL', final_price: 50 },
    { item_id: 'I0002', name: 'SUGAR', category: 'Food', unit: 'KG', active: true, store: 'DRY' }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  assert.equal(g.api('items.menuApply', { rows: [{ item_id: 'I0002', name: 'X' }] }, admin).error.code, 'item_unknown', 'final products only');
  assert.equal(g.api('items.menuApply', { rows: [{ item_id: 'I0001', name: 'sugar' }] }, admin).error.code, 'name_taken');
  const r = g.api('items.menuApply', { rows: [{ item_id: 'I0001', name: 'Turkish Green Baklava Extra', name_ar: 'بقلاوة تركية خضراء', final_price: 95, photo: 'data:image/jpeg;base64,AAAA' }] }, admin);
  assert.deepEqual(r.data.done, ['I0001']);
  const it = g.rows('Items').find((i) => i.item_id === 'I0001');
  assert.deepEqual([it.name, it.name_ar, Number(it.final_price), !!it.online_photo], ['Turkish Green Baklava Extra', 'بقلاوة تركية خضراء', 95, true]);
  const pics = g.api('items.photos', { ids: [it.online_photo] }, admin).data;
  assert.ok(String(pics[it.online_photo]).startsWith('data:image/jpeg'));
});

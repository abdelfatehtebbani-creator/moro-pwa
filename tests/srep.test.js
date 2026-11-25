'use strict';
// The accountant's reports built on the server (for MyFiles): each needs its report tick; stock value, takings, sales by channel, losses.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

test('server reports: the tick decides; stock value at the last purchase price; Arabic words', () => {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'SUGAR', name_ar: 'سكر', category: 'Food', unit: 'KG', min_stock: 0, active: true, store: 'DRY' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Supplier A', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  g.seed('Movements', [{ movement_id: 'M000001', date: '2026-11-01', kind: 'RECEIPT', party_id: 'P001', item_id: 'I0001', qty: 10, unit: 'KG', amount: 50, status: 'active' }]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 10, unit: 'KG' }]);
  g.api('users.save', { username: 'cash1', display_name: 'C', role: 'cashier', pin: '5555' }, admin);
  const cashier = g.api('auth.login', { username: 'cash1', pin: '5555' }).data.token;
  assert.equal(g.api('report.build', { id: 'valuation' }, cashier).error.code, 'forbidden');
  const v = g.api('report.build', { id: 'valuation' }, admin).data;
  const row = v.rows.find((r) => r[1] === 'SUGAR');
  assert.ok(row, JSON.stringify(v.rows));
  assert.deepEqual([row[2], row[4], row[5]], [10, 5, 50]);
  const ar = g.api('report.build', { id: 'valuation', lang: 'ar' }, admin).data;
  assert.ok(ar.title.startsWith('قيمة المخزون في'));
  assert.ok(ar.rows.some((r) => r[1] === 'سكر'));
  assert.equal(g.api('report.build', { id: 'takings', from: '2026-11-10', to: '2026-11-01' }, admin).error.code, 'dates_invalid');
  for (const id of ['takings', 'salesChannels', 'losses', 'margin']) assert.equal(g.api('report.build', { id, from: '2026-11-01', to: '2026-11-30' }, admin).ok, true, id);
});

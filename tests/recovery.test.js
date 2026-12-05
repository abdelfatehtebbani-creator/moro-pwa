'use strict';
// Movements that shared a number: renumbered, nothing else changes; a balance set again from its movements.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

test('movements that share a number: the later ones get new numbers, request lines follow their own item; quantities unchanged', (t) => {
  const g = createGas();
  if (g.pg) return t.skip('PostgreSQL keeps one row per number: two movements with one number cannot exist there');
  g.run("withLock(function () { Settings.set('seq_movement', 12); })");
  g.seed('Movements', [
    { movement_id: 'M000010', kind: 'ISSUE', item_id: 'IA', qty: -1, status: 'active', created_at: '2026-11-02T09:06:10' },
    { movement_id: 'M000011', kind: 'ISSUE', item_id: 'IA', qty: -2, status: 'active', created_at: '2026-11-02T09:06:10' },
    { movement_id: 'M000011', kind: 'ISSUE', item_id: 'IB', qty: -3, status: 'active', created_at: '2026-11-02T09:06:13' },
    { movement_id: 'M000012', kind: 'RECEIPT', item_id: 'IB', qty: 5, status: 'active', created_at: '2026-11-02T09:07:00' },
    { movement_id: 'M000012', kind: 'RECEIPT', item_id: 'IB', qty: 5, status: 'active', created_at: '2026-11-02T09:07:00' },
  ]);
  g.seed('RequestLines', [{ request_id: 'R1', line_no: 1, item_id: 'IA', movement_id: 'M000011' }, { request_id: 'R2', line_no: 1, item_id: 'IB', movement_id: 'M000011' }]);
  const moved = JSON.parse(g.run('JSON.stringify(withLock(function () { return Recovery.renumberMovements(); }))'));
  assert.deepEqual(moved, [{ from: 'M000011', to: 'M000013', item_id: 'IB' }, { from: 'M000012', to: 'M000014', item_id: 'IB' }]);
  const ms = g.rows('Movements');
  assert.deepEqual(ms.map((m) => m.movement_id), ['M000010', 'M000011', 'M000013', 'M000012', 'M000014']);
  assert.deepEqual(ms.map((m) => Number(m.qty)), [-1, -2, -3, 5, 5]);
  assert.deepEqual(g.rows('RequestLines').map((l) => l.movement_id), ['M000011', 'M000013']);
  assert.equal(g.rows('Audit').filter((a) => a.action === 'movement_renumber').length, 2);
  // a second run finds nothing
  assert.equal(g.run('withLock(function () { return Recovery.renumberMovements().length; })'), 0);
});

test('a balance that differs from its movements is set again from them; one that agrees is left', () => {
  const g = createGas();
  g.seed('Movements', [
    { movement_id: 'M1', kind: 'RECEIPT', item_id: 'IA', qty: 20, status: 'active' }, { movement_id: 'M2', kind: 'RECEIPT', item_id: 'IA', qty: 5, status: 'cancelled' },
    { movement_id: 'M3', kind: 'RECEIPT', item_id: 'IB', qty: 7, status: 'active' }]);
  g.seed('Balances', [{ item_id: 'IA', qty: 0 }, { item_id: 'IB', qty: 7 }]);
  const r = JSON.parse(g.run("JSON.stringify(withLock(function () { return Recovery.rebalance(['IA', 'IB']); }))"));
  assert.deepEqual(r, [{ item_id: 'IA', changed: true, from: 0, to: 20 }, { item_id: 'IB', changed: false }]);
  assert.deepEqual(g.rows('Balances').map((b) => Number(b.qty)), [20, 7]);
});

test('audit numbers: many logs in the same moment never share a number', () => {
  const g = createGas();
  const n = g.run("withLock(function () { for (var i = 0; i < 300; i++) Audit.log('system', 'x', 'T', String(i)); return 300; })");
  assert.equal(n, 300);
  const ids = g.rows('Audit').filter((a) => a.action === 'x').map((a) => a.audit_id);
  assert.equal(new Set(ids).size, 300);
});

test('read-only (the move to the new server): writes stop with read_only, reading goes on; the admin switches it', () => {
  const g = createGas();
  g.props.MORO_READONLY = '1';
  assert.throws(() => g.run("withLock(function () { Settings.set('x', 1); })"), /read_only/);
  assert.equal(g.run("Settings.get('x', 'none')"), 'none');
  delete g.props.MORO_READONLY;
  g.run("withLock(function () { Settings.set('x', 1); })");
  assert.equal(String(g.run("Settings.get('x', '')")), '1');
});

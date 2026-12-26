'use strict';
// New names on an approved LPO become items when their goods are received, in the store of whoever receives them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env() {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'CREAM', category: 'Food', unit: 'PC', min_stock: 0, active: true, store: 'CHILLED' },
    { item_id: 'I0002', name: 'FOIL ROLL', category: 'Packaging', unit: 'PC', min_stock: 0, active: true, store: 'PACK' }]);
  g.seed('Families', [{ family_id: 'F001', name: 'Sugar', unit: 'KG', active: true }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = { admin: g.api('auth.login', { username: 'admin', pin: '1234' }).data.token };
  // the storekeeper receives only: no permission to add items or set packaging units
  g.api('users.save', { username: 'store', display_name: 'Store', role: 'storekeeper', pin: '4321' }, tok.admin);
  const id = g.rows('Users').find((u) => u.username === 'store').user_id;
  g.api('users.save', { user_id: id, stores: ['PACK', 'DRY'], caps: ['receive.view', 'receive.save'] }, tok.admin);
  tok.store = g.api('auth.login', { username: 'store', pin: '4321' }).data.token;
  const order = (lines, no) => {
    const a = g.api('lpo.save', { lpo_no: no || 700, date: '2026-10-26', party_id: 'P001', submit: true, lines }, tok.admin).data;
    g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin);
    return a;
  };
  const open = () => g.api('data.bootstrap', {}, tok.store).data.lpo_open;
  const move = (over) => Object.assign({ client_id: 'c' + JSON.stringify(over), date: '2026-10-27', qty: 3, unit: 'BOX', price: 60, per: 'BOX', amount: 180, discount: 0, doc_no: 'INV1',
    location: 'Shelf', expiry: '' }, over);
  return { g, tok, order, open, move };
}
const CUPS = { item_text: 'PAPER CUP 8OZ', description: 'Paper cup 8oz white', qty: 3, unit: 'BOX', price: 60 };
const NEW = { line: 2, description: CUPS.description, name: 'PAPER CUP 8OZ', name_ar: '', store: 'PACK', unit: 'PC', pack_factor: 1000 };

test('a new name of an approved LPO is made an item with its first receipt, and the LPO line holds it', () => {
  const { g, tok, order, open, move } = env();
  order([{ item_id: 'I0002', qty: 5, unit: 'PC', price: 2 }, CUPS]);
  assert.deepEqual(open()[0].slice(3), [[['I0002', 5, 'PC', 5, 2]], [[2, 'PAPER CUP 8OZ', 'Paper cup 8oz white', 3, 'BOX', 60]], []]);
  const p = { lpo_no: '700', items: [NEW], movements: [move({ item_id: 'I0002', qty: 5, unit: 'PC', price: 2, per: 'PC', amount: 10 }), move({ line: 2, qty: 2, amount: 120 })] };
  const r = g.api('lpo.receive', p, tok.store);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data.created, [{ item_id: 'I0003', name: 'PAPER CUP 8OZ' }]);
  const it = g.rows('Items').find((i) => i.item_id === 'I0003');
  assert.deepEqual([it.store, it.unit, it.pack_units, it.report_unit, it.active], ['PACK', 'PC', 'BOX=1000', 'BOX', true]);
  assert.equal(g.rows('Balances').find((b) => b.item_id === 'I0003').qty, 2000);
  assert.equal(g.rows('LPOLines').find((x) => Number(x.line) === 2).item_id, 'I0003');
  // one box is still to come, now under the item
  assert.deepEqual(open()[0].slice(3), [[['I0002', 5, 'PC', 0, 2], ['I0003', 3, 'BOX', 1, 60]], [], []]);
  // the same save sent again (its answer was lost) adds nothing
  const again = g.api('lpo.receive', p, tok.store);
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.ok(again.data.saved.every((s) => s.duplicate));
  assert.deepEqual([g.rows('Items').length, g.rows('Movements').length], [3, 2]);
});

test('nothing is saved when any part is refused', () => {
  const { g, tok, order, move } = env();
  order([{ item_id: 'I0002', qty: 5, unit: 'PC', price: 2 }, CUPS]);
  const send = (item, mv, who) => g.api('lpo.receive', { lpo_no: '700', items: [Object.assign({}, NEW, item)], movements: [move(Object.assign({ line: 2 }, mv))] }, who || tok.store);
  assert.equal(send({}, { location: '' }).error.code, 'location_required');
  assert.equal(send({ name: 'foil roll' }).error.code, 'name_taken');
  assert.equal(send({ store: 'CHILLED' }).error.code, 'store_forbidden');
  assert.equal(send({ store: 'FINAL' }).error.code, 'store_invalid');
  assert.equal(send({ store: 'DRY' }, { expiry: '2027-01-01' }).error.code, 'family_required');
  assert.equal(send({ pack_factor: 0.5 }).error.code, 'factor_invalid');
  assert.equal(send({ unit: '' }).error.code, 'unit_required');
  assert.equal(send({ description: 'Something else' }).error.code, 'lpo_line_changed');
  assert.equal(send({ line: 1, description: 'FOIL ROLL' }).error.code, 'lpo_line_changed');
  assert.deepEqual([g.rows('Items').length, g.rows('Movements').length, g.rows('LPOLines').filter((x) => x.item_id).length], [2, 0, 1]);
  // an order not approved makes no item, and items.save stays closed to the storekeeper
  const w = g.api('lpo.save', { lpo_no: 701, date: '2026-10-26', party_id: 'P001', submit: true, lines: [CUPS] }, tok.admin).data;
  assert.equal(g.api('lpo.receive', { lpo_no: String(w.lpo_no), items: [Object.assign({}, NEW, { line: 1 })], movements: [move({ line: 1 })] }, tok.store).error.code, 'lpo_unknown');
  assert.equal(g.api('items.save', { name: 'X', store: 'PACK', unit: 'PC' }, tok.store).error.code, 'forbidden');
});

test('raw materials: two new items of one new generic material', () => {
  const { g, tok, order, move } = env();
  order([{ description: 'BROWN SUGAR A', qty: 3, unit: 'BAG', price: 60 }, { description: 'BROWN SUGAR B', qty: 3, unit: 'BAG', price: 60 }]);
  const item = (line, name) => ({ line, description: name, name, store: 'DRY', unit: 'KG', pack_factor: 25, new_family: { name: 'Brown sugar', name_ar: 'سكر بني', unit: 'KG' }, family_factor: 1 });
  const m = (line) => move({ line, unit: 'BAG', per: 'BAG', expiry: '2027-01-01' });
  const r = g.api('lpo.receive', { lpo_no: '700', items: [item(1, 'BROWN SUGAR A'), item(2, 'BROWN SUGAR B')], movements: [m(1), m(2)] }, tok.store);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(g.rows('Items').slice(2).map((i) => [i.family_id, i.family_factor, i.pack_units]), [['F002', 1, 'BAG=25'], ['F002', 1, 'BAG=25']]);
});

test('a name written another way is linked to the item that exists', () => {
  const { g, tok, order, open, move } = env();
  order([{ description: 'Foil rol', qty: 3, unit: 'BOX', price: 60 }]);
  const p = (over) => ({ lpo_no: '700', items: [Object.assign({ line: 1, description: 'Foil rol', item_id: 'I0002' }, over)], movements: [move({ line: 1 })] });
  // the LPO's unit is not known to the item: only who may set packaging units says what it holds
  assert.equal(g.api('lpo.receive', p({ pack_factor: 12 }), tok.store).error.code, 'unit_not_defined');
  assert.equal(g.api('lpo.receive', p({}), tok.admin).error.code, 'unit_not_defined');
  const r = g.api('lpo.receive', p({ pack_factor: 12 }), tok.admin);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.data.linked, g.rows('Items').length, g.rows('Items')[1].pack_units], [['I0002'], 2, 'BOX=12']);
  assert.equal(g.rows('Balances').find((b) => b.item_id === 'I0002').qty, 36);
  assert.deepEqual(open(), []);
});

test('goods received before under the LPO outside its lines are told, so they are not received twice', () => {
  const { g, tok, order, open, move } = env();
  order([CUPS]);
  assert.equal(g.api('movements.save', { movements: [move({ kind: 'RECEIPT', party_id: 'P001', item_id: 'I0002', unit: 'PC', per: 'PC', lpo_no: '700' })] }, tok.store).ok, true);
  assert.deepEqual(open()[0][5], [['I0002', 3]]);
});

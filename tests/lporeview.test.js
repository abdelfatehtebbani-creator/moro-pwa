'use strict';
// The review screen of the LPOs awaiting approval: prices and stock compared, notes under an order, several approved at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

const day = (back) => new Date(Date.now() + 3 * 3600000 - back * 86400000).toISOString().slice(0, 10);
let seq = 0;
const receipt = (party_id, item_id, qty, amount, back, over) => Object.assign({ movement_id: 'M9' + String(++seq).padStart(5, '0'), date: day(back), kind: 'RECEIPT',
  party_id, item_id, qty, unit: 'PC', price: amount / qty, amount, final_amount: amount, status: 'active', created_by: 'U001' }, over);
const issue = (item_id, qty, back) => ({ movement_id: 'M9' + String(++seq).padStart(5, '0'), date: day(back), kind: 'ISSUE', party_id: 'P003', item_id, qty: -qty, unit: 'PC',
  status: 'active', created_by: 'U001' });

function env() {
  const g = createGas();
  const it = (item_id, name, over) => Object.assign({ item_id, name, category: 'Packaging', unit: 'PC', min_stock: 0, active: true, store: 'PACK' }, over);
  g.seed('Items', [it('I0001', 'OIL', { pack_units: 'BOX=12' }), it('I0002', 'SUGAR'), it('I0003', 'NEW'), it('I0004', 'IDLE')]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }, { party_id: 'P002', name: 'Other', kind: 'supplier', active: true },
    { party_id: 'P003', name: 'Kitchen', kind: 'section', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = { admin: g.api('auth.login', { username: 'admin', pin: '1234' }).data.token };
  g.api('users.save', { username: 'buyer', display_name: 'Buyer', role: 'purchasing', pin: '5678' }, tok.admin);
  g.api('users.save', { username: 'acc', display_name: 'Acc', role: 'accountant', pin: '4321' }, tok.admin);
  tok.buyer = g.api('auth.login', { username: 'buyer', pin: '5678' }).data.token;
  tok.acc = g.api('auth.login', { username: 'acc', pin: '4321' }).data.token;
  const send = (lines, over) => {
    const r = g.api('lpo.save', Object.assign({ date: day(0), party_id: 'P001', submit: true, lines }, over), tok.buyer);
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.data;
  };
  const review = () => { const r = g.api('lpo.review', {}, tok.admin); assert.equal(r.ok, true, JSON.stringify(r)); return r.data; };
  return { g, tok, send, review };
}
const line = (item_id, qty, price, unit) => ({ item_id, qty, price, unit: unit || 'PC' });

test('review: a line against the last price (in its own unit), the cheapest other supplier, and how long the stock lasts', () => {
  const { g, send, review, tok } = env();
  // OIL: last paid 10 a piece to Farm (100 QR for 10 after a discount), Other sold it at 9 twenty days ago and at 5 long ago
  g.seed('Movements', [receipt('P002', 'I0001', 10, 50, 200), receipt('P002', 'I0001', 10, 90, 20), receipt('P001', 'I0001', 10, 100, 5, { amount: 120 }), issue('I0001', 60, 3)]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 12, unit: 'PC' }]);
  send([line('I0001', 5, 132, 'BOX')]);
  const o = review().orders[0], x = o.lines[0];
  assert.equal(x.last.price, 120);
  assert.equal(x.pct, 10);
  assert.equal(x.extra, 60);
  assert.deepEqual([x.best.party_id, x.best.price], ['P002', 108]);
  assert.deepEqual([x.cover, x.after], [6, 36]);        // 2 a day: 12 now, 72 after
  assert.deepEqual(x.flags, ['price', 'cheaper']);
  assert.equal(o.attention, true);
  // only who approves reads it
  assert.equal(g.api('lpo.review', {}, tok.buyer).error.code, 'forbidden');
  assert.equal(g.api('lpo.review', {}, tok.acc).error.code, 'forbidden');
});

test('review: a rise of exactly the limit is not flagged; the limits are changed in the settings', () => {
  const { g, send, review, tok } = env();
  g.seed('Movements', [receipt('P001', 'I0002', 10, 100, 5), issue('I0002', 30, 3)]);
  g.seed('Balances', [{ item_id: 'I0002', qty: 20, unit: 'PC' }]);
  send([line('I0002', 5, 10.5)]);
  assert.deepEqual(review().orders[0].flags, []);
  assert.equal(review().orders[0].attention, false);
  assert.equal(g.api('lpo.settings', { limits: { price: 4 } }, tok.buyer).error.code, 'forbidden');
  assert.equal(g.api('lpo.settings', { limits: { cover: 0 } }, tok.admin).error.code, 'lpo_limit_invalid');
  assert.equal(g.api('lpo.settings', { limits: { price: 4, cover: 15 } }, tok.admin).ok, true);
  assert.deepEqual(review().limits, { price: 4, days: 90, cover: 15 });
  assert.deepEqual(review().orders[0].flags, ['stock', 'price']);
});

test('review: nothing to compare with, not used, nearly finished', () => {
  const { g, send, review } = env();
  g.seed('Movements', [receipt('P001', 'I0002', 10, 100, 5), issue('I0002', 30, 3), receipt('P001', 'I0004', 10, 100, 60)]);
  g.seed('Balances', [{ item_id: 'I0002', qty: 2, unit: 'PC' }, { item_id: 'I0004', qty: 7, unit: 'PC' }]);
  send([{ description: 'Gloves', qty: 1, unit: 'PC', price: 4 }, line('I0003', 1, 5), line('I0004', 1, 10), line('I0002', 1, 10), line('I0002', 1, 10, 'SACK')]);
  const o = review().orders[0];
  assert.deepEqual(o.lines.map((x) => x.flags), [['unlinked'], ['first'], ['idle'], ['urgent'], ['urgent', 'unit']]);
  // urgent alone does not hold an order back
  send([line('I0002', 1, 10)], { party_id: 'P002' });
});

test('review: the same item on another waiting order or on an approved one not received; what came in without naming the order counts', () => {
  const { g, send, review, tok } = env();
  g.seed('Movements', [receipt('P001', 'I0002', 10, 100, 40), issue('I0002', 30, 3), receipt('P001', 'I0001', 10, 100, 40), issue('I0001', 30, 3)]);
  g.seed('Balances', [{ item_id: 'I0002', qty: 10, unit: 'PC' }, { item_id: 'I0001', qty: 10, unit: 'PC' }]);
  const a = send([line('I0002', 5, 10)], { date: day(2) });
  g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin);
  const b = send([line('I0002', 5, 10)]);
  assert.deepEqual(review().orders[0].lines[0].others, [{ lpo_no: String(a.lpo_no), approved: true }]);
  assert.equal(review().suppliers.P001.open, 1);
  g.seed('Movements', [receipt('P001', 'I0002', 5, 50, 1)]);
  assert.deepEqual(review().orders[0].flags, []);
  assert.equal(review().suppliers.P001.open, 0);
  const c = send([line('I0002', 1, 10)]);
  assert.deepEqual(review().orders.map((o) => o.lines[0].others), [[{ lpo_no: String(c.lpo_no), approved: false }], [{ lpo_no: String(b.lpo_no), approved: false }]]);
  // what we owe the supplier: its receipts since the accounts started (today here), nothing paid yet
  g.seed('Movements', [receipt('P001', 'I0002', 5, 55, 0)]);
  assert.equal(review().suppliers.P001.owed, 55);
  assert.equal(review().accounts_start, day(0));
});

test('all together: the same item of two orders is one row, in the stock unit when the units differ; the month against the one before', () => {
  const { g, send, review } = env();
  g.seed('Movements', [receipt('P001', 'I0001', 10, 100, 0), receipt('P002', 'I0002', 10, 70, Number(day(0).slice(8, 10))), issue('I0001', 30, 3)]);
  g.seed('Balances', [{ item_id: 'I0001', qty: 6, unit: 'PC' }]);
  send([line('I0001', 5, 120, 'BOX'), { description: 'Gloves', qty: 1, unit: 'PC', price: 4 }]);
  send([line('I0001', 4, 10), { description: 'gloves', qty: 2, unit: 'PC', price: 4 }, line('I0002', 1, 7)]);
  const r = review();
  assert.deepEqual(r.items.map((x) => [x.item_id, x.qty, x.unit, x.total, x.cover, x.after, x.lpos.length]),
    [['I0001', 64, 'PC', 640, 6, 70, 2], ['', 3, 'PC', 12, undefined, undefined, 2], ['I0002', 1, 'PC', 7, undefined, undefined, 1]]);
  assert.equal(r.normal, 7);
  assert.deepEqual([r.month, r.last_month], [100, 70]);
});

test('notes: the manager asks, the writer answers, the order stays waiting; nobody else writes', () => {
  const { g, send, review, tok } = env();
  const a = send([line('I0003', 1, 5)]);
  const note = (t, text, cid) => g.api('lpo.comment', { lpo_id: a.lpo_id, note: text, client_id: cid }, t);
  assert.equal(note(tok.acc, 'x', 'c0').error.code, 'forbidden');
  assert.equal(note(tok.admin, '  ', 'c0').error.code, 'lpo_note_empty');
  assert.equal(note(tok.admin, 'Why Farm?', 'c1').ok, true);
  assert.equal(note(tok.admin, 'Why Farm?', 'c1').data.notes.length, 1);        // the same press twice
  assert.equal(review().orders[0].talk, 'asked');
  assert.equal(g.api('data.bootstrap', {}, tok.buyer).data.lpo_asked, 1);
  assert.equal(note(tok.buyer, 'Fastest delivery', 'c2').ok, true);
  assert.equal(g.api('data.bootstrap', {}, tok.buyer).data.lpo_asked, 0);
  const o = review().orders[0];
  assert.deepEqual([o.talk, o.lpo.status, o.notes.map((n) => n.note)], ['answered', 'submitted', ['Why Farm?', 'Fastest delivery']]);
  assert.equal(g.api('lpo.get', { lpo_id: a.lpo_id }, tok.buyer).data.notes.length, 2);
  assert.equal(g.api('lpo.list', {}, tok.buyer).data.talk[a.lpo_id][0], 2);
  g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin);
  assert.equal(note(tok.admin, 'late', 'c3').error.code, 'lpo_not_submitted');
});

test('several approved at once: an order decided meanwhile or changed since is left alone', () => {
  const { g, send, review, tok } = env();
  const [a, b, c] = [1, 2, 3].map(() => send([line('I0003', 1, 5)]));
  const pick = review().orders.map((o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at }));
  g.api('lpo.decide', { lpo_id: b.lpo_id, approve: false, note: 'no' }, tok.admin);
  pick.find((x) => x.lpo_id === c.lpo_id).submitted_at = '2020-01-01T00:00:00';
  assert.equal(g.api('lpo.approveMany', { orders: pick }, tok.buyer).error.code, 'forbidden');
  const r = g.api('lpo.approveMany', { orders: pick, sign: true }, tok.admin);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.data.done.map(Number), r.data.skipped.map(Number)], [[a.lpo_no], [b.lpo_no, c.lpo_no]]);
  assert.deepEqual(g.rows('LPOs').map((l) => l.status), ['approved', 'rejected', 'submitted']);
  assert.equal(g.rows('LPOs')[0].signed, true);
  assert.equal(g.api('lpo.decide', { lpo_id: c.lpo_id, approve: true, submitted_at: 'old' }, tok.admin).error.code, 'lpo_changed');
});

test('one item: its quantity changes on the order at once, a refused one can be taken back and leaves the order at approval', () => {
  const { g, send, review, tok } = env();
  const a = send([line('I0003', 10, 5), line('I0002', 4, 10), { description: 'Gloves', qty: 1, unit: 'PC', price: 4 }]);
  const at = review().orders[0].lpo.submitted_at;
  const amend = (t, cid, ...changes) => g.api('lpo.amend', { client_id: cid, changes: changes.map((c) => ({ lpo_id: a.lpo_id, submitted_at: at, ...c })) }, t);
  assert.equal(amend(tok.buyer, 'x', { line: 1, qty: 6 }).error.code, 'forbidden');
  assert.equal(amend(tok.admin, 'x', { line: 1, qty: 0 }).error.code, 'qty_invalid');
  assert.equal(amend(tok.admin, 'x', { line: 1, qty: 10 }).error.code, 'nothing_to_save');
  assert.equal(amend(tok.admin, 'x', { line: 1, qty: 6 }, { line: 9, rejected: true }).error.code, 'not_found');      // all or none
  assert.equal(amend(tok.admin, 'x', { line: 1, qty: 6, submitted_at: 'old' }).error.code, 'lpo_changed');
  assert.equal(review().orders[0].lpo.total, 94);

  for (let i = 0; i < 2; i++) assert.equal(amend(tok.admin, 'c1', { line: 1, qty: 6 }, { line: 2, rejected: true, note: 'enough' }).ok, true);   // the same press twice
  let o = review().orders[0];
  assert.deepEqual([o.lpo.total, o.lines[0].qty, o.lines[0].total, o.lines[0].asked_qty, o.lines[1].rejected], [34, 6, 30, 10, true]);
  assert.deepEqual(o.notes.map((n) => [n.kind, n.item, n.qty_was, n.qty_now, n.note]), [['qty', 'NEW', 10, 6, ''], ['reject', 'SUGAR', '', '', 'enough']]);
  assert.equal(o.talk, '');                                      // nothing for the writer to answer
  assert.equal(g.api('data.bootstrap', {}, tok.buyer).data.lpo_asked, 0);
  assert.deepEqual(review().items.map((x) => x.description), ['NEW', 'Gloves']);
  assert.equal(amend(tok.admin, 'c2', { line: 2, rejected: false }, { line: 3, note: 'Which size?' }).ok, true);
  o = review().orders[0];
  assert.deepEqual([o.lpo.total, o.lines[1].rejected, o.talk], [74, false, 'asked']);
  assert.equal(g.api('data.bootstrap', {}, tok.buyer).data.lpo_asked, 1);

  amend(tok.admin, 'c3', { line: 2, rejected: true });
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).ok, true);
  const got = g.api('lpo.get', { lpo_id: a.lpo_id }, tok.buyer).data;
  assert.deepEqual([got.lpo.total, got.lines.map((x) => [x.description, x.qty]), got.notes.length], [34, [['NEW', 6], ['Gloves', 1]], 5]);
  assert.equal(amend(tok.admin, 'c4', { line: 1, qty: 3 }).error.code, 'lpo_not_submitted');
});

test('refused on one of two orders: no longer ordered twice; several approved: refused items leave, an order with nothing left is rejected', () => {
  const { g, send, review, tok } = env();
  const a = send([line('I0003', 1, 5), line('I0002', 1, 3)]), b = send([line('I0003', 1, 5)]), c = send([line('I0002', 2, 3)]);
  const by = (id) => review().orders.find((o) => o.lpo.lpo_id === id);
  assert.ok(by(b.lpo_id).lines[0].flags.includes('twice'));
  const old = review().orders.map((o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at, updated_at: '2020-01-01T00:00:00' }));
  const no = (id, ln, cid) => assert.equal(g.api('lpo.amend', { client_id: cid, changes: [{ lpo_id: id, submitted_at: by(id).lpo.submitted_at, line: ln, rejected: true }] }, tok.admin).ok, true);
  no(a.lpo_id, 1, 'c1');
  assert.ok(!by(b.lpo_id).lines[0].flags.includes('twice'));
  no(c.lpo_id, 1, 'c2');
  assert.equal(by(c.lpo_id).attention, true);
  assert.equal(g.api('lpo.decide', { lpo_id: c.lpo_id, approve: true }, tok.admin).error.code, 'lpo_all_refused');
  assert.equal(g.api('lpo.approveMany', { orders: old }, tok.admin).data.skipped.length, 3);       // changed since the screen was read
  const r = g.api('lpo.approveMany', { orders: review().orders.map((o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at, updated_at: o.lpo.updated_at })) }, tok.admin).data;
  assert.deepEqual([r.done.length, r.refused.map(Number), r.skipped], [2, [c.lpo_no], []]);
  assert.deepEqual(g.rows('LPOs').map((l) => [l.status, l.total]), [['approved', 3], ['approved', 5], ['rejected', 0]]);
  assert.deepEqual(g.rows('LPOLines').map((x) => [x.lpo_id, x.item_id]), [[a.lpo_id, 'I0002'], [b.lpo_id, 'I0003'], [c.lpo_id, 'I0002']]);
});

test('a line with no item in MORO keeps what was typed in the item box, shown with its description', () => {
  const { g, send, review, tok } = env();
  const a = send([{ item_text: 'Gloves L', description: 'Nitrile, powder free', qty: 2, unit: 'BOX', price: 4 }, { item_id: 'I0003', item_text: 'x', qty: 1, price: 5 }]);
  send([{ item_text: 'gloves l', description: 'nitrile, powder free', qty: 1, unit: 'BOX', price: 4 }, { description: 'Nitrile, powder free', qty: 1, unit: 'BOX', price: 4 }]);
  const r = review(), o = r.orders.find((x) => x.lpo.lpo_id === a.lpo_id);
  assert.deepEqual(o.lines.map((x) => x.item_text), ['Gloves L', '']);
  assert.deepEqual(r.items.filter((x) => !x.item_id).map((x) => [x.item_text, x.qty]), [['Gloves L', 3], ['', 1]]);
  g.api('lpo.amend', { client_id: 'c', changes: [{ lpo_id: a.lpo_id, submitted_at: o.lpo.submitted_at, line: 1, rejected: true }] }, tok.admin);
  const got = g.api('lpo.get', { lpo_id: a.lpo_id }, tok.buyer).data;
  assert.equal(got.notes[0].item, 'Gloves L · Nitrile, powder free');
  assert.equal(got.lines[0].item_text, 'Gloves L');
});

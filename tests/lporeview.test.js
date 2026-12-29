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

test('review: a purchase without a price is compared with nothing; the older one with a price is', () => {
  const { g, send, review } = env();
  const none = (party_id, item_id, back, v) => receipt(party_id, item_id, 10, 0, back, { price: v, amount: v, final_amount: v });
  g.seed('Movements', [receipt('P001', 'I0002', 10, 100, 9), none('P002', 'I0002', 3, ''), none('P002', 'I0002', 2, 0), none('P001', 'I0003', 4, ''), none('P001', 'I0003', 3, 0),
    issue('I0002', 30, 3), issue('I0003', 30, 3)]);
  g.seed('Balances', [{ item_id: 'I0002', qty: 5, unit: 'PC' }, { item_id: 'I0003', qty: 5, unit: 'PC' }]);
  send([line('I0002', 5, 10), line('I0003', 2, 7), line('I0002', 1, 0)]);
  const d = review(), [a, b, c] = d.orders[0].lines;
  assert.deepEqual([a.last.price, a.last.party_id, a.best, a.flags.includes('cheaper')], [10, 'P001', undefined, false]);
  // bought before, never with a price: said on the line, not something to stop at
  assert.deepEqual([b.flags.includes('noprice'), b.flags.includes('first'), b.last], [true, false, undefined]);
  assert.equal(d.orders[0].attention, false);
  assert.equal(d.normal, 64);
  // the order's own line without a price
  assert.deepEqual([c.last.price, c.pct, c.extra], [10, undefined, undefined]);
});

test('review: nothing to compare with, not used, nearly finished', () => {
  const { g, send, review } = env();
  g.seed('Movements', [receipt('P001', 'I0002', 10, 100, 5), issue('I0002', 30, 3), receipt('P001', 'I0004', 10, 100, 60)]);
  g.seed('Balances', [{ item_id: 'I0002', qty: 1.9, unit: 'PC' }, { item_id: 'I0004', qty: 7, unit: 'PC' }]);
  send([{ description: 'Gloves', qty: 1, unit: 'PC', price: 4 }, line('I0003', 1, 5), line('I0004', 1, 10), line('I0002', 1, 10), line('I0002', 1, 10, 'SACK')]);
  const o = review().orders[0];
  assert.deepEqual(o.lines.map((x) => x.flags), [['unlinked'], ['first'], ['idle'], ['urgent'], ['urgent', 'unit']]);
});

test('review: a stock of under two days is worth a stop by itself, exactly two days is not', () => {
  const { g, send, review } = env();
  g.seed('Movements', [receipt('P001', 'I0002', 10, 100, 5), issue('I0002', 30, 3), receipt('P002', 'I0004', 10, 100, 5), issue('I0004', 30, 3)]);
  g.seed('Balances', [{ item_id: 'I0002', qty: 1.9, unit: 'PC' }, { item_id: 'I0004', qty: 2, unit: 'PC' }]);
  send([line('I0004', 1, 10)], { party_id: 'P002' });
  const a = send([line('I0002', 1, 10)]);
  const d = review();
  assert.deepEqual(d.orders.map((o) => [o.lines[0].flags, o.attention, o.lines[0].cover]), [[['urgent'], true, 1], [[], false, 2]]);
  assert.equal(d.orders[0].lpo.lpo_id, a.lpo_id);      // first in the list, though sent last
  assert.equal(d.normal, 10);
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

test('review: the names of who wrote the orders and the notes, nobody else', () => {
  const { g, tok, send, review } = env();
  assert.deepEqual(review().user_names, {});
  const l = send([line('I0002', 5, 10)]);
  const id = (l.lpo || l).lpo_id;
  assert.deepEqual(review().user_names, { U002: 'Buyer' });
  assert.equal(g.api('lpo.comment', { lpo_id: id, note: 'why?', client_id: 'c1' }, tok.admin).ok, true);
  assert.deepEqual(review().user_names, { U001: 'Admin', U002: 'Buyer' });
});

test('the names of the suppliers: those on the orders only, also for who has no right to the accounts', () => {
  const { g, tok, send, review } = env();
  g.seed('Parties', [{ party_id: 'P004', name: 'Hidden', kind: 'supplier', active: true }]);
  g.api('users.save', { username: 'boss', display_name: 'Boss', role: 'pdg', pin: '7777' }, tok.admin);
  const boss = g.api('users.list', {}, tok.admin).data;
  const id = (boss.users || boss).find((u) => u.username === 'boss').user_id;
  const as = (caps) => { const r = g.api('users.save', { user_id: id, username: 'boss', display_name: 'Boss', role: 'pdg', caps }, tok.admin); assert.equal(r.ok, true, JSON.stringify(r));
    return g.api('auth.login', { username: 'boss', pin: '7777' }).data.token; };
  assert.deepEqual(review().party_names, {});
  // P002 is on the screen as the cheaper supplier; P004 sold the item too, but is not shown
  g.seed('Movements', [receipt('P004', 'I0002', 10, 95, 9), receipt('P002', 'I0002', 10, 80, 8), receipt('P001', 'I0002', 10, 100, 5)]);
  send([line('I0002', 5, 10)]);
  const approver = as(['lpo.approve']);
  assert.equal(g.api('accounts.parties', {}, approver).error.code, 'forbidden');
  assert.deepEqual(g.api('lpo.review', {}, approver).data.party_names, { P001: 'Farm', P002: 'Other' });
  assert.deepEqual(g.api('lpo.list', {}, approver).data.party_names, { P001: 'Farm' });
  // who only reads the orders has no review, but the list names its suppliers
  const reader = as(['lpo.view']);
  assert.equal(g.api('accounts.parties', {}, reader).error.code, 'forbidden');
  assert.equal(g.api('lpo.review', {}, reader).error.code, 'forbidden');
  assert.deepEqual(g.api('lpo.list', {}, reader).data.party_names, { P001: 'Farm' });
  // a buyer sees their own orders, so no supplier of someone else's
  g.api('users.save', { username: 'buyer2', display_name: 'Buyer 2', role: 'purchasing', pin: '8888' }, tok.admin);
  assert.deepEqual(g.api('lpo.list', {}, g.api('auth.login', { username: 'buyer2', pin: '8888' }).data.token).data.party_names, {});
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

  g.api('lpo.comment', { lpo_id: a.lpo_id, withdraw: true, client_id: 'w' }, tok.admin);
  amend(tok.admin, 'c3', { line: 2, rejected: true });
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).ok, true);
  const got = g.api('lpo.get', { lpo_id: a.lpo_id }, tok.buyer).data;
  assert.deepEqual([got.lpo.total, got.lines.map((x) => [x.description, x.qty]), got.notes.length], [34, [['NEW', 6], ['Gloves', 1]], 6]);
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

test('a question sends the order back to purchasing: not approved until corrected, answered and sent again under the same number', () => {
  const { g, send, review, tok } = env();
  const a = send([line('I0003', 10, 5), line('I0002', 4, 10), line('I0004', 1, 7)]), b = send([line('I0001', 1, 5)]);
  const by = (id) => review().orders.find((o) => o.lpo.lpo_id === id);
  const ask = (id, ln, note) => g.api('lpo.amend', { client_id: 'q' + ++seq, changes: [{ lpo_id: id, submitted_at: by(id).lpo.submitted_at, line: ln, note }] }, tok.admin);
  const back = (over, ls) => { const r = g.api('lpo.get', { lpo_id: a.lpo_id }, tok.buyer).data;
    return g.api('lpo.save', { lpo_id: a.lpo_id, lpo_no: 999, date: r.lpo.date, party_id: 'P001', submit: true, submitted_at: r.lpo.submitted_at, updated_at: r.lpo.updated_at,
      last_note: r.notes[r.notes.length - 1].note_id, lines: ls || r.lines.map((x) => ({ ...x, from: x.line })), ...over }, tok.buyer); };
  assert.equal(g.api('data.bootstrap', {}, tok.admin).data.lpo_pending, 2);
  ask(a.lpo_id, 1, 'Why 10?'); ask(a.lpo_id, 2, 'Remove it');
  assert.equal(by(a.lpo_id).questions.length, 2);
  assert.equal(g.api('data.bootstrap', {}, tok.admin).data.lpo_pending, 1);          // that one waits for purchasing, not for the manager
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).error.code, 'lpo_question_open');
  const all = () => review().orders.map((o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at, updated_at: o.lpo.updated_at }));
  const many = g.api('lpo.approveMany', { orders: all() }, tok.admin).data;
  assert.deepEqual([many.done.map(Number), many.asked.map(Number), many.skipped], [[b.lpo_no], [a.lpo_no], []]);

  assert.equal(back({ answer: '' }).error.code, 'lpo_answer_required');
  assert.equal(back({ answer: 'x', submit: false }).error.code, 'lpo_locked');
  assert.equal(back({ answer: 'x', last_note: 'LN000001' }).error.code, 'lpo_changed');   // the manager asked more meanwhile
  const r = back({ answer: 'Six are enough' }, [{ item_id: 'I0003', description: 'NEW', qty: 6, unit: 'PC', price: 4, from: 1 }, { item_id: 'I0004', description: 'IDLE', qty: 1, unit: 'PC', price: 7, from: 3 }, { description: 'Box', qty: 2, unit: 'PC', price: 1 }]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(Number(r.data.lpo_no), a.lpo_no);
  const o = by(a.lpo_id);
  assert.deepEqual([o.talk, o.questions.length, o.lpo.total, o.lines[0].asked_qty, o.lines.length], ['answered', 0, 33, 10, 3]);
  assert.deepEqual(o.round.map((n) => [n.kind || '', n.item || '', n.qty_was === undefined ? '' : n.qty_was, n.qty_now === undefined ? '' : n.qty_now, n.note]), [
    ['', 'NEW', '', '', 'Why 10?'], ['', 'SUGAR', '', '', 'Remove it'],
    ['qty', 'NEW', 10, 6, ''], ['price', 'NEW', 5, 4, ''], ['removed', 'SUGAR', 4, '', ''], ['added', 'Box', '', 2, ''], ['', '', '', '', 'Six are enough']]);
  assert.equal(back({ answer: 'x' }).error.code, 'lpo_locked');
  assert.equal(g.api('data.bootstrap', {}, tok.admin).data.lpo_pending, 1);

  // the item asked about removed: that is the answer. A question may be taken back by the manager
  ask(a.lpo_id, 3, 'What is it?');
  const two = g.api('lpo.get', { lpo_id: a.lpo_id }, tok.buyer).data.lines.slice(0, 2).map((x) => ({ ...x, from: x.line }));
  assert.equal(back({}, two).ok, true);
  assert.equal(by(a.lpo_id).talk, 'answered');
  ask(a.lpo_id, 1, 'Sure?');
  assert.equal(g.api('lpo.comment', { lpo_id: a.lpo_id, withdraw: true, client_id: 'w1' }, tok.buyer).error.code, 'forbidden');
  assert.equal(g.api('lpo.comment', { lpo_id: a.lpo_id, withdraw: true, client_id: 'w2' }, tok.admin).ok, true);
  ask(a.lpo_id, 1, 'Which one?');
  back({ answer: 'This' });
  assert.deepEqual(by(a.lpo_id).round.map((n) => n.note), ['Which one?', 'This']);        // not the question taken back
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).ok, true);
});

test('an order rejected with a question on it and sent again has no question left open', () => {
  const { g, send, review, tok } = env();
  const a = send([line('I0003', 1, 5)]);
  g.api('lpo.comment', { lpo_id: a.lpo_id, note: 'Why?', client_id: 'c1' }, tok.admin);
  g.api('lpo.decide', { lpo_id: a.lpo_id, approve: false, note: 'no' }, tok.admin);
  assert.equal(g.api('lpo.save', { lpo_id: a.lpo_id, date: day(0), party_id: 'P001', submit: true, lines: [line('I0003', 2, 5)] }, tok.buyer).ok, true);
  assert.equal(review().orders[0].questions.length, 0);
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).ok, true);
});

test('the rest passes: only the item asked about goes back to purchasing, on an order with the next number', () => {
  const { g, send, review, tok } = env();
  const a = send([line('I0003', 10, 5), line('I0002', 4, 10), line('I0004', 1, 7)], { pr_no: 'PR9' }), b = send([line('I0001', 1, 5)]);
  const by = (no) => review().orders.find((o) => Number(o.lpo.lpo_no) === Number(no));
  const ask = (no, ln, over) => g.api('lpo.amend', { client_id: 'q' + ++seq, changes: [{ lpo_id: by(no).lpo.lpo_id, submitted_at: by(no).lpo.submitted_at, line: ln, note: 'Why?', ...over }] }, tok.admin);
  g.api('lpo.amend', { client_id: 'c0', changes: [{ lpo_id: a.lpo_id, submitted_at: by(a.lpo_no).lpo.submitted_at, line: 2, qty: 3 }] }, tok.admin);
  assert.equal(ask(a.lpo_no, 2, { pass: true }).ok, true);
  const no = b.lpo_no + 1, n = by(no), o = by(a.lpo_no);
  assert.deepEqual([o.lpo.total, o.talk, o.lines.map((x) => x.line)], [57, '', [1, 3]]);
  assert.deepEqual([n.lpo.total, n.talk, n.lpo.pr_no, n.lines.map((x) => [x.line, x.description, x.qty, x.asked_qty]), n.questions.map((q) => q.line)], [30, 'asked', 'PR9', [[1, 'SUGAR', 3, 4]], [1]]);
  // a second item of the same order joins the first
  assert.equal(ask(a.lpo_no, 3, { pass: true }).ok, true);
  assert.deepEqual([by(no).lines.map((x) => x.line), by(no).lpo.total, by(a.lpo_no).lpo.total, review().orders.length], [[1, 2], 37, 50, 3]);
  // the last item left: nothing to pass, the whole order waits; letting the rest pass later is refused too
  assert.equal(ask(a.lpo_no, 1, { pass: true }).ok, true);
  assert.deepEqual([by(a.lpo_no).talk, review().orders.length], ['asked', 3]);
  const pass = (x, t) => g.api('lpo.pass', { lpo_id: x.lpo.lpo_id, submitted_at: x.lpo.submitted_at }, t);
  assert.equal(pass(by(a.lpo_no), tok.admin).error.code, 'lpo_no_rest');
  // an order held whole, let pass afterwards
  const c = send([line('I0003', 1, 5), line('I0002', 1, 10)]);
  ask(c.lpo_no, 1);
  assert.equal(pass(by(c.lpo_no), tok.buyer).error.code, 'forbidden');
  assert.equal(pass(by(c.lpo_no), tok.admin).ok, true);
  assert.equal(g.api('lpo.decide', { lpo_id: c.lpo_id, approve: true }, tok.admin).ok, true);
  assert.deepEqual(by(c.lpo_no + 1).lines.map((x) => x.description), ['NEW']);
  // purchasing removes the item: the order made for it is deleted, not one that waits without a question
  assert.equal(g.api('lpo.delete', { lpo_id: by(c.lpo_no + 1).lpo.lpo_id }, tok.buyer).ok, true);
  assert.equal(by(c.lpo_no + 1), undefined);
});

test('its writer changes an order that waits: it keeps waiting, what the manager decided stays, and nobody approves the version they did not see', () => {
  const { g, send, review, tok } = env();
  g.api('users.save', { username: 'other', display_name: 'Other', role: 'purchasing', pin: '9876' }, tok.admin);
  const other = g.api('auth.login', { username: 'other', pin: '9876' }).data.token;
  const a = send([line('I0003', 10, 5), line('I0002', 4, 10), line('I0004', 1, 7), line('I0001', 2, 3)]), first = review().orders[0];
  const get = () => g.api('lpo.get', { lpo_id: a.lpo_id }, tok.buyer).data;
  const amend = (o, ln, over) => g.api('lpo.amend', { client_id: 'm' + ++seq, changes: [{ lpo_id: a.lpo_id, submitted_at: o.lpo.submitted_at, updated_at: o.lpo.updated_at, line: ln, ...over }] }, tok.admin);
  // the manager refuses SUGAR and lowers NEW
  assert.equal(amend(first, 2, { rejected: true }).ok, true);
  assert.equal(amend(review().orders[0], 1, { qty: 8 }).ok, true);
  const edit = (r, ls, over, t) => g.api('lpo.save', { lpo_id: a.lpo_id, lpo_no: 999, date: r.lpo.date, party_id: 'P001', submit: true, edit: true, submitted_at: r.lpo.submitted_at, updated_at: r.lpo.updated_at, lines: ls, ...over }, t || tok.buyer);
  const of = (r) => r.lines.filter((x) => !r.locked.includes(x.line)).map((x) => ({ ...x, from: x.line }));
  // as the writer had it open before the manager's decisions; by someone else; without saying it is an edit
  assert.equal(edit(first, of(get())).error.code, 'lpo_changed');
  assert.equal(edit(get(), of(get()), {}, other).error.code, 'forbidden');
  assert.equal(edit(get(), of(get()), { edit: undefined }).error.code, 'lpo_locked');
  assert.deepEqual(get().locked, [1, 2]);
  // nothing changed: nothing written
  assert.equal(edit(get(), of(get())).ok, true);
  assert.equal(get().lpo.updated_at, review().orders[0].lpo.updated_at);
  assert.equal(g.rows('Audit').some((x) => x.action === 'lpo_edit_sent'), false);

  // what the manager refused, or set the quantity of, is not added again beside it, nor put in place of another line
  const box = { description: 'Box', qty: 2, unit: 'PC', price: 1 }, seen = review().orders[0], [z, w] = of(get());
  const again = edit(get(), [z, { item_id: 'I0002', description: 'SUGAR', qty: 4, unit: 'PC', price: 10 }]);
  assert.deepEqual([again.error.code, again.error.detail], ['lpo_item_decided', 'SUGAR']);
  assert.equal(edit(get(), [z, { ...w, item_id: 'I0003', description: 'NEW' }]).error.code, 'lpo_item_decided');

  g.fetches.length = 0;
  const r = edit(get(), [{ ...w, qty: 3 }, box], { note: 'soon' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([Number(r.data.lpo_no), r.data.status, z.line, w.line], [a.lpo_no, 'submitted', 3, 4]);
  const o = review().orders[0];
  assert.deepEqual([o.lpo.submitted_at, o.lpo.total, o.talk], [seen.lpo.submitted_at, 51, '']);
  assert.deepEqual(o.lines.map((y) => [y.line, y.description, y.qty, y.rejected, y.asked_qty]), [[1, 'NEW', 8, false, 10], [2, 'SUGAR', 4, true, undefined], [4, 'OIL', 3, false, undefined], [5, 'Box', 2, false, undefined]]);
  // the manager is not told; the audit log keeps what changed
  assert.deepEqual([o.notes.map((n) => n.kind), g.fetches.length], [['reject', 'qty'], 0]);
  const log = JSON.parse(g.rows('Audit').filter((x) => x.action === 'lpo_edit_sent').pop().after);
  assert.deepEqual(log.changes.map((n) => [n.kind, n.item || n.to]), [['removed', 'IDLE'], ['qty', 'OIL'], ['added', 'Box'], ['note', 'soon']]);
  assert.equal(g.api('data.bootstrap', {}, tok.admin).data.lpo_pending, 1);

  // the manager still looks at the old version
  const old = { lpo_id: a.lpo_id, submitted_at: seen.lpo.submitted_at, updated_at: seen.lpo.updated_at };
  assert.equal(g.api('lpo.decide', { ...old, approve: true }, tok.admin).error.code, 'lpo_changed');
  assert.deepEqual(g.api('lpo.approveMany', { orders: [old] }, tok.admin).data.skipped.map(Number), [a.lpo_no]);
  assert.equal(amend(seen, 1, { qty: 1 }).error.code, 'lpo_changed');
  // a question: the writer answers it as before, not by a plain change; then the approval of what was seen
  const open = get();
  assert.equal(amend(review().orders[0], 5, { note: 'What box?' }).ok, true);
  assert.equal(edit(open, of(open)).error.code, 'lpo_changed');
  assert.equal(g.api('lpo.comment', { lpo_id: a.lpo_id, withdraw: true, client_id: 'w9' }, tok.admin).ok, true);
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true, submitted_at: open.lpo.submitted_at, updated_at: open.lpo.updated_at }, tok.admin).ok, true);
  assert.equal(edit(open, of(open)).error.code, 'lpo_decided');
  assert.equal(g.api('lpo.delete', { lpo_id: a.lpo_id }, tok.buyer).error.code, 'lpo_decided');
  assert.deepEqual(get().lines.map((y) => y.description), ['NEW', 'OIL', 'Box']);
});

test('its writer deletes an order that waits: the manager no longer sees it, nobody else may', () => {
  const { g, send, review, tok } = env();
  g.api('users.save', { username: 'other', display_name: 'Other', role: 'purchasing', pin: '9876' }, tok.admin);
  const a = send([line('I0003', 1, 5)]), o = review().orders[0].lpo;
  assert.equal(g.api('lpo.delete', { lpo_id: a.lpo_id }, g.api('auth.login', { username: 'other', pin: '9876' }).data.token).error.code, 'forbidden');
  assert.equal(g.api('lpo.delete', { lpo_id: a.lpo_id }, tok.buyer).ok, true);
  assert.deepEqual([review().orders.length, g.api('data.bootstrap', {}, tok.admin).data.lpo_pending], [0, 0]);
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true, submitted_at: o.submitted_at }, tok.admin).error.code, 'lpo_not_submitted');
  assert.equal(g.rows('Audit').some((r) => r.action === 'lpo_cancel' && r.entity_id === a.lpo_id), true);
});

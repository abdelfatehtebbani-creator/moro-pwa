'use strict';
// «متابعة الأوامر»: the state of each LPO from its receipts, and the state purchasing puts by hand, which never touches the stock.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env() {
  const g = createGas();
  const it = (item_id, name, over) => Object.assign({ item_id, name, category: 'Packaging', unit: 'PC', min_stock: 0, active: true, store: 'PACK' }, over);
  g.seed('Items', [it('I0001', 'CUP', { pack_units: 'BOX=12' }), it('I0002', 'LID')]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = { admin: g.api('auth.login', { username: 'admin', pin: '1234' }).data.token };
  const user = (username, role, caps) => {
    const r = g.api('users.save', { username, display_name: username, role, pin: '5678' }, tok.admin);
    assert.equal(r.ok, true, JSON.stringify(r));
    if (caps) assert.equal(g.api('users.save', { user_id: g.rows('Users').find((u) => u.username === username).user_id, username, display_name: username, role, caps }, tok.admin).ok, true);
    tok[username] = g.api('auth.login', { username, pin: '5678' }).data.token;
  };
  user('buyer', 'purchasing'); user('buyer2', 'purchasing'); user('store', 'storekeeper'); user('looker', 'accountant', ['lpo.track']);
  const send = (lines, who) => g.api('lpo.save', { date: '2026-12-01', party_id: 'P001', submit: true, lines }, tok[who || 'buyer']).data;
  const approved = (lines, who) => { const a = send(lines, who); assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).ok, true); return a; };
  const receive = (lpo_no, item_id, qty, unit) => {
    const r = g.api('movements.save', { movements: [{ kind: 'RECEIPT', date: '2026-12-02', party_id: 'P001', item_id, qty, unit: unit || 'PC', price: 1, per: unit || 'PC',
      amount: qty, discount: 0, doc_no: 'INV1', location: 'Shelf', lpo_no: lpo_no ? String(lpo_no) : '' }] }, tok.admin);
    assert.equal(r.ok, true, JSON.stringify(r));
  };
  const list = (who) => { const r = g.api('lpo.track', {}, tok[who || 'buyer']); assert.equal(r.ok, true, JSON.stringify(r)); return r.data.orders; };
  const one = (a) => list().find((o) => o.lpo_id === a.lpo_id);
  const set = (a, state, note, who) => g.api('lpo.setTrack', { orders: [{ lpo_id: a.lpo_id, stamp: one(a).stamp }], state, note }, tok[who || 'buyer']);
  const offered = () => g.api('data.bootstrap', {}, tok.admin).data.lpo_open.map((x) => x[0]);
  return { g, tok, send, approved, receive, list, one, set, offered };
}
const line = (item_id, qty, unit) => ({ item_id, qty, unit: unit || 'PC', price: 1 });

test('track: waiting, rejected, not received, in part, in full', () => {
  const { g, tok, send, approved, receive, one, list } = env();
  const w = send([line('I0001', 5)]), r = send([line('I0001', 5)]);
  g.api('lpo.decide', { lpo_id: r.lpo_id, approve: false, note: 'dear' }, tok.admin);
  g.api('lpo.save', { date: '2026-12-01', party_id: 'P001', lines: [line('I0001', 1)] }, tok.buyer);       // a draft is not followed
  const a = approved([line('I0001', 2, 'BOX'), line('I0002', 10)]);
  assert.deepEqual([one(w).state, one(r).state, one(r).decision_note, one(a).state, list().length], ['submitted', 'rejected', 'dear', 'none', 3]);
  receive(a.lpo_no, 'I0001', 18);
  assert.equal(one(a).state, 'partial');
  assert.deepEqual(one(a).lines.map((x) => [x.got, x.left]), [[1.5, 0.5], [0, 10]]);
  receive(a.lpo_no, 'I0001', 6); receive(a.lpo_no, 'I0002', 11);
  assert.equal(one(a).state, 'received');
  assert.deepEqual(one(a).lines.map((x) => [x.got, x.left]), [[2, 0], [11, 0]]);
});

test('track: a state put by hand changes neither the stock nor the movements; it leaves receiving and comes back', () => {
  const { g, approved, receive, one, set, offered } = env();
  const a = approved([line('I0001', 10)]);
  receive('', 'I0001', 10);                 // came without naming the order: a hint, not counted
  assert.equal(one(a).state, 'none');
  assert.deepEqual(one(a).lines[0].loose, { date: '2026-12-02', qty: 10, doc_no: 'INV1' });
  const stock = () => JSON.stringify([g.rows('Movements'), g.rows('Balances')]), before = stock();
  assert.deepEqual(offered(), [String(a.lpo_no)]);
  assert.equal(set(a, 'received').ok, true);
  assert.deepEqual([one(a).state, one(a).track_by !== '', offered().length], ['received', true, 0]);
  assert.equal(set(a, 'open').ok, true);
  assert.deepEqual([one(a).state, offered().length], ['none', 1]);
  for (const s of ['cancelled', 'refused']) {
    assert.equal(set(a, s).error.code, 'reason_required');
    assert.equal(set(a, s, 'late').ok, true);
    assert.deepEqual([one(a).state, one(a).track_note], [s, 'late']);
  }
  assert.equal(stock(), before);
});

test('track: what the store closed is opened again; what really came wins over a mark', () => {
  const { g, tok, approved, receive, one, set, offered } = env();
  const a = approved([line('I0001', 10)]);
  receive(a.lpo_no, 'I0001', 4);
  assert.equal(g.api('lpo.closeReceipt', { lpo_no: String(a.lpo_no) }, tok.store).ok, true);
  assert.equal(one(a).state, 'closed');
  assert.equal(set(a, 'open').ok, true);
  assert.deepEqual([one(a).state, offered().length], ['partial', 1]);
  set(a, 'cancelled', 'no more');
  receive(a.lpo_no, 'I0001', 6);            // sent from a device that had not heard of it
  assert.equal(one(a).state, 'received');
});

test('track: only approved orders, only what the user may see, only with the permission, not over a newer change', () => {
  const { g, tok, send, approved, one, set, list } = env();
  const w = send([line('I0001', 5)]), a = approved([line('I0001', 5)]), b = approved([line('I0001', 5)], 'buyer2');
  assert.equal(set(w, 'received').error.code, 'lpo_not_approved');
  assert.equal(list().some((o) => o.lpo_id === b.lpo_id), false);
  assert.equal(g.api('lpo.setTrack', { orders: [{ lpo_id: b.lpo_id, stamp: '||' }], state: 'received' }, tok.buyer).error.code, 'forbidden');
  assert.equal(list('looker').length, 3);
  assert.equal(set(a, 'received', '', 'looker').error.code, 'forbidden');
  assert.equal(g.api('lpo.track', {}, tok.store).error.code, 'forbidden');
  const old = one(a).stamp;
  assert.equal(set(a, 'nonsense').error.code, 'lpo_track_invalid');
  set(a, 'received');
  // together: all or none
  const c = approved([line('I0001', 5)]);
  assert.equal(g.api('lpo.setTrack', { orders: [{ lpo_id: c.lpo_id, stamp: one(c).stamp }, { lpo_id: a.lpo_id, stamp: old }], state: 'received' }, tok.buyer).error.code, 'lpo_changed');
  assert.equal(one(c).state, 'none');
});

test('track: an item the manager refused shows on the approved order, not when taken back', () => {
  const { g, tok, send, one } = env();
  const a = send([line('I0001', 5), line('I0002', 5)]);
  const amend = (n, rejected) => { const l = g.rows('LPOs').find((x) => x.lpo_id === a.lpo_id);
    const r = g.api('lpo.amend', { changes: [{ lpo_id: a.lpo_id, submitted_at: l.submitted_at, line: n, rejected, note: rejected ? 'dear' : '' }], client_id: 'c' + n + rejected }, tok.admin);
    assert.equal(r.ok, true, JSON.stringify(r)); };
  amend(1, true); amend(1, false); amend(2, true);
  g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin);
  assert.deepEqual(one(a).refused.map((x) => [x.item, x.note]), [['LID', 'dear']]);
  assert.equal(one(a).lines.length, 1);
});

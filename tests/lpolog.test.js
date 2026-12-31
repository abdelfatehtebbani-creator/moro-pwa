'use strict';
// The manager's decision told only when it is sent (LpoReview.refuse, amend, approveMany), and «سجل الأوامر» (LpoLog.gs).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env() {
  const g = createGas();
  const it = (item_id, name) => ({ item_id, name, category: 'Packaging', unit: 'PC', min_stock: 0, active: true, store: 'PACK' });
  g.seed('Items', [it('I0001', 'CUP'), it('I0002', 'LID')]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = { admin: g.api('auth.login', { username: 'admin', pin: '1234' }).data.token };
  [['buyer', 'purchasing'], ['buyer2', 'purchasing'], ['store', 'storekeeper']].forEach(([username, role]) => {
    assert.equal(g.api('users.save', { username, display_name: username, role, pin: '5678' }, tok.admin).ok, true);
    tok[username] = g.api('auth.login', { username, pin: '5678' }).data.token;
  });
  const send = (lines, who) => { const r = g.api('lpo.save', { date: '2026-12-01', party_id: 'P001', submit: true, lines }, tok[who || 'buyer']); assert.equal(r.ok, true, JSON.stringify(r)); return r.data; };
  const review = () => g.api('lpo.review', {}, tok.admin).data;
  const one = (a) => review().orders.find((o) => o.lpo.lpo_id === a.lpo_id);
  const stamp = (a) => { const l = one(a).lpo; return { lpo_id: l.lpo_id, submitted_at: l.submitted_at, updated_at: l.updated_at }; };
  let n = 0;
  const amend = (a, line, over) => g.api('lpo.amend', { client_id: 'c' + ++n, changes: [{ ...stamp(a), line, ...over }] }, tok.admin);
  const refuse = (a, over) => g.api('lpo.refuse', { ...stamp(a), ...over }, tok.admin);
  const decide = (...as) => g.api('lpo.approveMany', { sign: false, orders: as.map(stamp) }, tok.admin);
  const steps = (a, who) => { const r = g.api('lpo.history', { lpo_id: a.lpo_id }, tok[who || 'admin']); assert.equal(r.ok, true, JSON.stringify(r)); return r.data.steps; };
  const list = (who) => g.api('lpo.history', {}, tok[who || 'admin']).data.orders;
  const lpo = (a) => g.rows('LPOs').find((l) => l.lpo_id === a.lpo_id);
  return { g, tok, send, review, one, stamp, amend, refuse, decide, steps, list, lpo };
}
const line = (item_id, qty) => ({ item_id, qty, unit: 'PC', price: 2 });

test('refuse: marks the whole order with its reason, undone or sent with the decision', () => {
  const { g, tok, send, review, one, refuse, decide, lpo } = env();
  const a = send([line('I0001', 5)]), b = send([line('I0002', 5)]);
  assert.equal(refuse(a, { note: ' ' }).error.code, 'reason_required');
  assert.equal(refuse(a, { note: 'too much' }).ok, true);
  assert.equal(lpo(a).status, 'submitted');
  assert.equal(one(a).refusal.note, 'too much');
  assert.equal(review().items.length, 1, 'what will be paid leaves it out');
  assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).error.code, 'lpo_refuse_open');
  assert.equal(refuse(a, { undo: true }).ok, true);
  assert.equal(one(a).refusal, null);
  refuse(a, { note: 'dear' });
  const r = decide(a, b).data;
  assert.deepEqual([r.done.length, r.refused.length], [1, 1]);
  assert.equal(lpo(a).status, 'rejected');
  assert.equal(lpo(a).decision_note, 'dear');
  assert.equal(lpo(b).status, 'approved');
  assert.equal(g.api('lpo.refuse', { lpo_id: b.lpo_id, note: 'x' }, tok.buyer).error.code, 'forbidden');
});

test('the only item taken off: the order goes back refused with the reason given for the item', () => {
  const { send, one, amend, decide, lpo } = env();
  const a = send([line('I0001', 40000)]);
  amend(a, 1, { rejected: true, note: 'Why full quantities ?' });
  assert.equal(one(a).questions.length, 0);
  assert.equal(lpo(a).status, 'submitted');
  assert.equal(decide(a).data.refused.length, 1);
  assert.match(lpo(a).decision_note, /Why full quantities/);
});

test('a question sent on an item already taken off puts it back and waits for the answer', () => {
  const { send, one, amend, decide } = env();
  const a = send([line('I0001', 5), line('I0002', 5)]);
  amend(a, 1, { rejected: true, note: 'enough' });
  assert.equal(amend(a, 1, { rejected: false, ask: true, note: 'why?' }).ok, true);
  const o = one(a);
  assert.equal(o.lines[0].rejected, false);
  assert.deepEqual(o.questions.map((q) => q.note), ['why?']);
  assert.deepEqual(decide(a).data.asked.length, 1);
});

test('log: every step with who and the state after it, up to the receipts', () => {
  const { g, tok, send, one, stamp, amend, decide, steps, list, lpo } = env();
  const a = send([line('I0001', 5), line('I0002', 5)]);
  assert.deepEqual([list()[0].state, list()[0].at], ['submitted', 'manager']);
  amend(a, 1, { ask: true, note: 'why?' });
  assert.deepEqual([list()[0].state, list()[0].at], ['asked', 'purchasing']);
  const back = g.api('lpo.save', { ...stamp(a), date: '2026-12-01', party_id: 'P001', submit: true, answer: 'needed', last_note: one(a).questions[0].note_id, lines: [{ ...line('I0001', 3), from: 1 }, { ...line('I0002', 5), from: 2 }] }, tok.buyer);
  assert.equal(back.ok, true, JSON.stringify(back));
  amend(a, 2, { qty: 4, note: 'less' });
  decide(a);
  assert.deepEqual([list()[0].state, list()[0].at], ['none', 'store']);
  assert.equal(g.api('lpo.sent', { lpo_id: a.lpo_id, how: 'wa' }, tok.buyer).ok, true);
  const get = (item_id, qty) => assert.equal(g.api('movements.save', { movements: [{ kind: 'RECEIPT', date: '2026-12-02', party_id: 'P001', item_id, qty, unit: 'PC', price: 2, per: 'PC', amount: qty * 2, discount: 0, doc_no: 'INV1', location: 'Shelf', lpo_no: String(lpo(a).lpo_no) }] }, tok.admin).ok, true);
  get('I0001', 3);
  assert.deepEqual([list()[0].state, list()[0].at], ['partial', 'store']);
  get('I0002', 4);
  const s = steps(a);
  // (all in the same second here: the order of the steps between is not told apart)
  const by = (w) => s.find((e) => e.what === w);
  assert.deepEqual(s.map((e) => e.what).filter((w) => w !== 'received').sort(), ['answered', 'approved', 'asked', 'item_qty', 'sent', 'to_supplier']);
  assert.deepEqual(['sent', 'asked', 'answered', 'approved'].map((w) => by(w).state), ['submitted', 'asked', 'submitted', 'approved']);
  assert.deepEqual([by('item_qty').a, by('item_qty').b, by('item_qty').note], [5, 4, 'less']);
  assert.equal(s[s.length - 1].state, 'received');
  assert.equal(by('answered').note, 'needed');
  assert.deepEqual(by('answered').changes.map((c) => [c.kind, c.a, c.b]), [['qty', 5, 3]]);
  assert.deepEqual([list()[0].state, list()[0].at], ['received', '']);
});

test('log: a writer sees their own orders; one with no access to the LPOs sees none', () => {
  const { g, tok, send, list } = env();
  const a = send([line('I0001', 5)]), d = g.api('lpo.save', { date: '2026-12-01', party_id: 'P001', lines: [line('I0001', 1)] }, tok.buyer).data;
  assert.equal(list().some((o) => o.lpo_id === d.lpo_id), false, 'a draft is its writer\'s');
  assert.equal(list('buyer').length, 2);
  assert.equal(g.api('lpo.history', { lpo_id: d.lpo_id }, tok.admin).error.code, 'forbidden');
  assert.equal(g.api('lpo.history', {}, tok.store).error.code, 'forbidden');
  assert.equal(g.api('lpo.sent', { lpo_id: a.lpo_id, how: 'wa' }, tok.buyer).error.code, 'lpo_not_approved');
});

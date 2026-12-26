'use strict';
// An approved LPO not received in full three days after its approval: told once, to its writer and to whoever approves.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env() {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'CUP', category: 'Packaging', unit: 'PC', min_stock: 0, active: true, store: 'PACK' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const tok = { admin: g.api('auth.login', { username: 'admin', pin: '1234' }).data.token };
  for (const u of ['buyer', 'buyer2']) {
    g.api('users.save', { username: u, display_name: u, role: 'purchasing', pin: '5678' }, tok.admin);
    tok[u] = g.api('auth.login', { username: u, pin: '5678' }).data.token;
  }
  g.props.FCM_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'moro-test', client_email: 'x@moro-test.iam.gserviceaccount.com', private_key: 'KEY' });
  Object.keys(tok).forEach((u) => g.api('push.register', { token: 'tok-' + u, device: 'Android' }, tok[u]));
  /** An order approved on that day. */
  const order = (day, who) => {
    const a = g.api('lpo.save', { date: '2027-03-01', party_id: 'P001', submit: true, lines: [{ item_id: 'I0001', qty: 10, unit: 'PC', price: 1 }] }, tok[who || 'buyer']).data;
    assert.equal(g.api('lpo.decide', { lpo_id: a.lpo_id, approve: true }, tok.admin).ok, true);
    g.run("Repo.update('LPOs', 'lpo_id', '" + a.lpo_id + "', { decided_at: '" + day + "T10:00:00' }); Repo.flush(); Repo.reset();");
    return a;
  };
  const receive = (a, qty) => assert.equal(g.api('movements.save', { movements: [{ kind: 'RECEIPT', date: '2026-12-02', party_id: 'P001', item_id: 'I0001', qty, unit: 'PC', price: 1, per: 'PC',
    amount: qty, discount: 0, doc_no: 'INV1', location: 'Shelf', lpo_no: String(a.lpo_no) }] }, tok.admin).ok, true);
  /** The reminder run at that time: [[device, title]] */
  const remind = (at) => {
    g.fetches.length = 0;
    g.run("LpoTrack.remindLate('" + at + "'); Repo.flush(); Repo.reset();");
    return g.fetches.filter((f) => f.url.includes('fcm.googleapis.com')).map((f) => JSON.parse(f.o.payload).message).map((m) => [m.token, m.data.title]).sort();
  };
  const last = (day) => g.run("Settings.set('lpo_late_day', '" + day + "'); Repo.flush(); Repo.reset();");
  return { g, tok, order, receive, remind, last };
}

test('late: the first run is silent about the old orders; then an order is told once, on its third day, from 08:00', () => {
  const { order, remind, last } = env();
  order('2027-03-01');
  last('');
  assert.deepEqual(remind('2027-03-10T09:00:00'), []);
  const a = order('2027-03-09');
  assert.deepEqual(remind('2027-03-11T09:00:00'), []);
  assert.deepEqual(remind('2027-03-12T07:59:00'), []);
  const title = 'LPO ' + a.lpo_no + ' لم يُستلم';
  assert.deepEqual(remind('2027-03-12T08:00:00'), [['tok-admin', title], ['tok-buyer', title]]);
  assert.deepEqual(remind('2027-03-12T09:00:00'), []);
  assert.deepEqual(remind('2027-03-13T09:00:00'), []);
});

test('late: received, ended by hand or closed is not told; days without anyone are caught up; one message for all the orders', () => {
  const { g, tok, order, receive, remind, last } = env();
  const full = order('2027-03-08'), part = order('2027-03-08'), hand = order('2027-03-08'), shut = order('2027-03-08'), other = order('2027-03-09', 'buyer2');
  receive(full, 10); receive(part, 4);
  const stamp = g.api('lpo.track', {}, tok.buyer).data.orders.find((o) => o.lpo_id === hand.lpo_id).stamp;
  assert.equal(g.api('lpo.setTrack', { orders: [{ lpo_id: hand.lpo_id, stamp }], state: 'cancelled', note: 'no' }, tok.buyer).ok, true);
  assert.equal(g.api('lpo.closeReceipt', { lpo_no: String(shut.lpo_no) }, tok.admin).ok, true);
  last('2027-03-10');
  assert.deepEqual(remind('2027-03-15T10:00:00'), [['tok-admin', 'أوامر شراء لم تُستلم كاملة: 2'], ['tok-buyer', 'LPO ' + part.lpo_no + ' استُلم جزء منه فقط'],
    ['tok-buyer2', 'LPO ' + other.lpo_no + ' لم يُستلم']]);
});

test('late: any request runs it, and the screen counts the days of the orders still expected', () => {
  const { g, tok, order, receive } = env();
  const day = (back) => new Date(Date.now() + 3 * 3600000 - back * 86400000).toISOString().slice(0, 10);
  const a = order(day(5)), b = order(day(2)), c = order(day(5));
  receive(c, 10);
  const late = Object.fromEntries(g.api('lpo.track', {}, tok.buyer).data.orders.map((o) => [o.lpo_id, o.late]));
  assert.deepEqual([late[a.lpo_id], late[b.lpo_id], late[c.lpo_id]], [5, 0, 0]);
  if (Number(new Date(Date.now() + 3 * 3600000).toISOString().slice(11, 13)) >= 8) assert.equal(g.run("Settings.get('lpo_late_day', '')"), day(0));
});

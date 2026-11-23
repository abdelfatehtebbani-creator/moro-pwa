'use strict';
// Maintenance: a cashier reports a fault in their shop; the maintenance team receives it, answers, fixes it;
// the cashier confirms or says it is still broken; money asked from the accountant and expenses recorded.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

function env() {
  const g = createGas();
  g.seed('Parties', [{ party_id: 'P126', name: 'Salwa Branch', kind: 'shop', active: true }, { party_id: 'P127', name: 'Lulua Branch', kind: 'shop', active: true },
    { party_id: 'P011', name: 'Kunafa', kind: 'section', active: true }]);
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  const user = (username, role, extra) => {
    g.api('users.save', { username, display_name: username, role, pin: '5555' }, admin);
    const id = g.rows('Users').find((u) => u.username === username).user_id;
    if (extra) g.api('users.save', Object.assign({ user_id: id }, extra), admin);
    return g.api('auth.login', { username, pin: '5555' }).data.token;
  };
  return { g, admin, cashier: user('cash1', 'cashier', { shop: 'P126' }), mnt: user('mnt', 'maintenance'), acc: user('acc', 'accountant'), store: user('store', 'storekeeper', { stores: ['DRY'] }) };
}

test('maintenance: report, receive, answer, fix, confirm; still broken opens it again', () => {
  const { g, cashier, mnt, store } = env();
  const pl = g.api('maint.places', {}, cashier).data;
  assert.deepEqual(pl.places.map((p) => p.id), ['P126'], 'a cashier reports for their shop only');
  assert.deepEqual(g.api('maint.places', {}, store).data.places.map((p) => p.id), ['ST:DRY']);
  const fault = pl.faults[0];
  assert.equal(g.api('maint.create', { place: 'P127', fault, description: 'x' }, cashier).error.code, 'maint_place');
  assert.equal(g.api('maint.create', { place: 'P126', fault, description: '' }, cashier).error.code, 'maint_description');
  // maintenance adds the shop's equipment; the cashier picks it
  const a = g.api('maint.saveAsset', { place: 'P126', name: 'Display fridge 2' }, mnt).data.asset_id;
  assert.equal(g.api('maint.saveAsset', { place: 'P126', name: 'x' }, cashier).error.code, 'forbidden');
  const t = g.api('maint.create', { place: 'P126', asset_id: a, fault, description: 'Not cooling', stops_work: true, photos: ['data:image/jpeg;base64,AAAA'], client_id: 'c1' }, cashier).data.ticket;
  assert.deepEqual([t.status, t.asset_name, t.photos.length], ['new', 'Display fridge 2', 1]);
  assert.equal(g.api('maint.create', { place: 'P126', fault, description: 'Not cooling', client_id: 'c1' }, cashier).data.duplicate, true);
  assert.equal(g.api('data.bootstrap', {}, mnt).data.maint_todo, 1);
  assert.equal(g.api('maint.act', { ticket_id: t.ticket_id, act: 'receive', urgency: 'urgent' }, cashier).error.code, 'forbidden');
  g.api('maint.act', { ticket_id: t.ticket_id, act: 'receive', urgency: 'urgent' }, mnt);
  g.api('maint.act', { ticket_id: t.ticket_id, act: 'reply', kind: 'visit', visit_date: '2026-12-01', text: 'tomorrow morning' }, mnt);
  // partly fixed: stays open, needs a note
  assert.equal(g.api('maint.act', { ticket_id: t.ticket_id, act: 'done', result: 'partial' }, mnt).error.code, 'maint_text');
  assert.equal(g.api('maint.act', { ticket_id: t.ticket_id, act: 'done', result: 'partial', note: 'gas refilled, fan to change' }, mnt).data.ticket.status, 'open');
  assert.equal(g.api('maint.act', { ticket_id: t.ticket_id, act: 'done', result: 'full' }, mnt).data.ticket.status, 'done');
  assert.equal(g.api('data.bootstrap', {}, cashier).data.maint_todo, 1, 'the cashier has a fix to confirm');
  // still broken: open again
  assert.equal(g.api('maint.confirm', { ticket_id: t.ticket_id, ok: false }, cashier).error.code, 'maint_text');
  const re = g.api('maint.confirm', { ticket_id: t.ticket_id, ok: false, note: 'warm again' }, cashier).data.ticket;
  assert.deepEqual([re.status, Number(re.reopened)], ['open', 1]);
  g.api('maint.act', { ticket_id: t.ticket_id, act: 'done', result: 'full' }, mnt);
  assert.equal(g.api('maint.confirm', { ticket_id: t.ticket_id, ok: true }, cashier).data.ticket.status, 'closed');
  assert.equal(g.api('maint.list', { mine: true }, cashier).data.length, 1);
});

test('maintenance money: asked from the accountant (approve, pay or refuse); expenses with their invoice', () => {
  const { g, cashier, mnt, acc } = env();
  const fault = g.api('maint.places', {}, cashier).data.faults[0];
  const t = g.api('maint.create', { place: 'P126', fault, description: 'Leak' }, cashier).data.ticket;
  assert.equal(g.api('maint.askMoney', { ticket_id: t.ticket_id, amount: 200, reason: 'pipe' }, cashier).error.code, 'forbidden');
  g.api('maint.askMoney', { ticket_id: t.ticket_id, amount: 200, reason: 'pipe and fittings' }, mnt);
  assert.equal(g.api('data.bootstrap', {}, acc).data.maint_todo, 1);
  const req = g.rows('MaintMoney')[0].req_id;
  assert.equal(g.api('maint.money', { req_id: req, act: 'approve' }, mnt).error.code, 'forbidden');
  g.api('maint.money', { req_id: req, act: 'approve' }, acc);
  g.api('maint.money', { req_id: req, act: 'paid' }, acc);
  g.api('maint.expense', { ticket_id: t.ticket_id, item: 'PVC pipe', amount: 75, supplier: 'Hardware shop', photo: 'data:image/jpeg;base64,AAAA' }, mnt);
  const one = g.api('maint.list', {}, acc).data.find((x) => x.ticket_id === t.ticket_id);
  assert.deepEqual([one.money[0].status, one.expenses[0].amount, one.expenses[0].photos.length], ['paid', 75, 1]);
  const r2 = g.api('maint.askMoney', { ticket_id: t.ticket_id, amount: 50, reason: 'more' }, mnt);
  const req2 = g.rows('MaintMoney')[1].req_id;
  assert.equal(g.api('maint.money', { req_id: req2, act: 'reject' }, acc).error.code, 'hr_note_required');
  assert.equal(r2.ok, true);
});

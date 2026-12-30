'use strict';
// Who signs in Head Office only (MYFILES_SIGN_USERS): «موافق» alone in MORO; an approval with Head Office's proof keeps its
// record's number (sign_ref) and never MORO's own signature. The proof itself is checked by the server (moro-next, tests/next/sign.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

const today = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
const REF = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

function env() {
  const g = createGas();
  g.seed('Items', [{ item_id: 'I0001', name: 'OIL', unit: 'PC', active: true, store: 'CHILLED' }, { item_id: 'I0002', name: 'SUGAR', unit: 'PC', active: true, store: 'CHILLED' }]);
  g.seed('Parties', [{ party_id: 'P001', name: 'Farm', kind: 'supplier', active: true }]);
  g.api('auth.setup', { username: 'boss', display_name: 'Boss', pin: '1234' });
  const tok = { boss: g.api('auth.login', { username: 'boss', pin: '1234' }).data.token };
  g.api('users.save', { username: 'other', display_name: 'Other', role: 'admin', pin: '2345' }, tok.boss);
  g.api('users.save', { username: 'buyer', display_name: 'Buyer', role: 'purchasing', pin: '5678' }, tok.boss);
  g.api('users.save', { username: 'buyer2', display_name: 'Buyer 2', role: 'purchasing', pin: '6789' }, tok.boss);
  for (const [u, pin] of [['other', '2345'], ['buyer', '5678'], ['buyer2', '6789']]) tok[u] = g.api('auth.login', { username: u, pin }).data.token;
  g.run("Repo.update('Users', 'user_id', 'U001', { myfiles_email: 'Boss@Example.com' }); Repo.flush(); __signUsers = ['U001']");
  const lpo = (lines) => { const r = g.api('lpo.save', { date: today(), party_id: 'P001', submit: true, lines: lines || [{ item_id: 'I0001', qty: 2, price: 5, unit: 'PC' }] }, tok.buyer); assert.equal(r.ok, true, JSON.stringify(r)); return r.data.lpo_id; };
  const row = (id) => g.rows('LPOs').find((l) => l.lpo_id === id);
  const seen = (id, n) => { const l = row(id); return { lpo_id: id, sign_ref: REF(n), submitted_at: l.submitted_at, updated_at: l.updated_at }; };
  /** A call the server found a good proof on. */
  const fromHo = (email, action, p, token) => { g.run('__signBy = ' + JSON.stringify(email)); try { return g.api(action, p, token || tok.boss); } finally { g.run("__signBy = ''"); } };
  return { g, tok, lpo, row, seen, fromHo };
}
const code = (r) => (r.ok ? 'ok' : r.error.code);

test('in MORO: «إعتماد» is refused for who signs in Head Office, for orders, cash and counts; «موافق» works, unsigned', () => {
  const { g, tok, lpo, row } = env();
  const a = lpo(), b = lpo();
  assert.equal(code(g.api('lpo.decide', { lpo_id: a, approve: true, sign: true }, tok.boss)), 'sign_from_ho');
  assert.equal(code(g.api('lpo.approveMany', { sign: true, orders: [a, b].map((id) => ({ lpo_id: id, submitted_at: row(id).submitted_at })) }, tok.boss)), 'sign_from_ho');
  assert.deepEqual([row(a).status, row(b).status], ['submitted', 'submitted']);
  assert.equal(code(g.api('lpo.decide', { lpo_id: a, approve: true }, tok.boss)), 'ok');
  assert.deepEqual([row(a).status, row(a).signed, row(a).sign_ref], ['approved', false, '']);
  assert.equal(code(g.api('lpo.decide', { lpo_id: b, approve: false, sign: true, note: 'no' }, tok.boss)), 'ok', 'a rejection is never signed');

  const sheet = g.api('cash.save', { date: today(), submit: true, lines: [{ kind: 'other', payee: 'X', description: 'Tape', amount: 5 }] }, tok.buyer);
  assert.equal(sheet.ok, true, JSON.stringify(sheet));
  assert.equal(code(g.api('cash.decide', { sheet_id: sheet.data.sheet_id, approve: true, sign: true }, tok.boss)), 'sign_from_ho');
  assert.equal(code(g.api('cash.decide', { sheet_id: sheet.data.sheet_id, approve: true }, tok.boss)), 'ok');
  assert.equal(g.rows('CashSheets')[0].signed, false);

  const id = g.api('counts.open', { store: 'CHILLED', date: today(), period: 'monthly' }, tok.boss).data.count.count_id;
  g.api('counts.save', { count_id: id, lines: [{ item_id: 'I0001', counted_qty: 3, unit: 'PC' }] }, tok.boss);
  assert.equal(code(g.api('counts.approve', { count_id: id, sign: true }, tok.boss)), 'sign_from_ho');
  assert.equal(g.rows('Movements').length, 0, 'nothing was posted');
  assert.equal(code(g.api('counts.approve', { count_id: id }, tok.boss)), 'ok');
  assert.equal(g.rows('Counts')[0].signed, false);
});

test('everyone else approves and signs as before; the app is told who signs in Head Office', () => {
  const { g, tok, lpo, row } = env();
  const a = lpo();
  assert.equal(code(g.api('lpo.decide', { lpo_id: a, approve: true, sign: true }, tok.other)), 'ok');
  assert.deepEqual([row(a).signed, row(a).sign_ref], [true, '']);
  assert.deepEqual(['boss', 'other'].map((u) => g.api('data.bootstrap', {}, tok[u]).data.user.ho_sign), [true, false]);
  // the signature that prints on the earlier orders cannot be changed or removed; another user's can
  const png = 'data:image/png;base64,AAAA';
  assert.equal(code(g.api('lpo.settings', { signature: { user_id: 'U001', data: '' } }, tok.other)), 'sign_locked');
  assert.equal(code(g.api('lpo.settings', { signature: { user_id: 'U001', data: png } }, tok.boss)), 'sign_locked');
  assert.equal(code(g.api('lpo.settings', { signature: { user_id: 'U002', data: png } }, tok.boss)), 'ok');
});

test('from Head Office: approved under its record, unsigned in MORO; the same request again changes nothing', () => {
  const { g, tok, lpo, row, seen, fromHo } = env();
  const id = lpo(), p = { ...seen(id, 1), approve: true };
  // no proof, another person's, no number, no stamps
  assert.equal(code(g.api('lpo.decide', p, tok.boss)), 'sign_proof');
  assert.equal(code(fromHo('other@example.com', 'lpo.decide', p)), 'sign_proof');
  assert.equal(code(fromHo('boss@example.com', 'lpo.decide', p, tok.other)), 'sign_proof', "another account's session");
  assert.equal(code(fromHo('boss@example.com', 'lpo.decide', { ...p, sign_ref: undefined })), 'sign_proof');
  assert.equal(code(fromHo('boss@example.com', 'lpo.decide', { ...p, sign_ref: 'abc' })), 'sign_proof');
  assert.equal(code(fromHo('boss@example.com', 'lpo.decide', { ...p, updated_at: undefined })), 'lpo_changed');
  assert.equal(code(fromHo('boss@example.com', 'lpo.decide', { ...p, updated_at: '2020-01-01T00:00:00' })), 'lpo_changed');
  assert.equal(row(id).status, 'submitted');

  const r = fromHo('boss@example.com', 'lpo.decide', p);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.data.digest, /^[0-9a-f]{64}$/);
  assert.deepEqual([r.data.status, r.data.sign_ref, row(id).signed, row(id).sign_ref, row(id).decided_by], ['approved', REF(1), false, REF(1), 'U001']);
  const again = fromHo('boss@example.com', 'lpo.decide', p);
  assert.deepEqual([again.data.status, again.data.digest], ['approved', r.data.digest]);
  assert.equal(code(fromHo('boss@example.com', 'lpo.decide', { ...p, sign_ref: REF(2) })), 'lpo_not_submitted');
  assert.equal(g.rows('Audit').filter((x) => x.action === 'lpo_approve').length, 1);

  // printing: who may open the order gets the question to ask; who may not does not
  assert.deepEqual(g.api('lpo.sheetSigs', { lpo_id: id }, tok.buyer).data, { sign_ref: REF(1), kind: 'lpo', id, digest: r.data.digest });
  assert.equal(code(g.api('lpo.sheetSigs', { lpo_id: id }, tok.buyer2)), 'forbidden');
  // cash has no way to sign from Head Office yet: a proof is not taken as a plain approval
  const sheet = g.api('cash.save', { date: today(), submit: true, lines: [{ kind: 'other', payee: 'X', description: 'Tape', amount: 5 }] }, tok.buyer).data.sheet_id;
  assert.equal(code(fromHo('boss@example.com', 'cash.decide', { sheet_id: sheet, approve: true })), 'sign_proof');
});

test('the digest: the items, prices and total as approved; not the receipt', () => {
  const { g, tok, lpo, seen, fromHo } = env();
  const id = lpo([{ item_id: 'I0001', qty: 2, price: 5, unit: 'PC' }, { description: 'Gloves', item_text: 'Gloves', qty: 1, price: 3, unit: 'PC' }]);
  const was = fromHo('boss@example.com', 'lpo.decide', { ...seen(id, 1), approve: true }).data.digest;
  const now = () => g.api('lpo.sheetSigs', { lpo_id: id }, tok.buyer).data.digest;
  const set = (sheet, key, val, ch) => g.run(`Repo.updateWhere('${sheet}', function (r) { return String(r.${key}) === '${val}'; }, ${JSON.stringify(ch)}); Repo.flush(); Repo.discard()`);
  set('LPOLines', 'line', 2, { item_id: 'I0002' });                       // a new name made an item when it is received
  set('LPOs', 'lpo_id', id, { closed_by: 'U003', closed_at: '2026-12-30T10:00:00', track: 'cancelled' });
  assert.equal(now(), was);
  set('LPOLines', 'line', 1, { price: 6 });
  assert.notEqual(now(), was);
  set('LPOLines', 'line', 1, { price: 5 });
  assert.equal(now(), was);
  set('LPOs', 'lpo_id', id, { party_id: 'P009' });
  assert.notEqual(now(), was);
});

test('several from Head Office: each order answers by its id, with its record and digest', () => {
  const { g, tok, lpo, row, seen, fromHo } = env();
  const [a, b, c, d] = [lpo([{ item_id: 'I0001', qty: 2, price: 5, unit: 'PC' }, { item_id: 'I0002', qty: 1, price: 3, unit: 'PC' }]), lpo(), lpo(), lpo()];
  const refuse = (id, line, cid) => assert.equal(code(g.api('lpo.amend', { client_id: cid, changes: [{ lpo_id: id, submitted_at: row(id).submitted_at, line, rejected: true }] }, tok.boss)), 'ok');
  refuse(a, 2, 'x1'); refuse(c, 1, 'x2');
  assert.equal(code(g.api('lpo.comment', { lpo_id: d, note: 'Why?', client_id: 'x3' }, tok.boss)), 'ok');
  const orders = [seen(a, 1), { ...seen(b, 2), updated_at: 'old' }, seen(c, 3), seen(d, 4)];
  const many = (o) => fromHo('boss@example.com', 'lpo.approveMany', { orders: o });
  assert.equal(code(g.api('lpo.approveMany', { orders }, tok.boss)), 'sign_proof');
  assert.equal(code(many([orders[0], { ...orders[1], sign_ref: undefined }])), 'sign_proof', 'every order has its record');
  assert.equal(code(many([orders[0], { ...orders[1], sign_ref: REF(1) }])), 'sign_proof', 'and its own');
  const r = many(orders);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.data.results.map((x) => [x.lpo_id, x.result, x.sign_ref]), [[a, 'approved', REF(1)], [b, 'skipped', undefined], [c, 'refused', undefined], [d, 'asked', undefined]]);
  assert.deepEqual([a, b, c, d].map((id) => [row(id).status, row(id).signed, row(id).sign_ref]),
    [['approved', false, REF(1)], ['submitted', '', ''], ['rejected', false, ''], ['submitted', '', '']]);
  assert.equal(g.api('lpo.sheetSigs', { lpo_id: a }, tok.buyer).data.digest, r.data.results[0].digest, 'without the refused item');
  // the answer was lost and the same request comes again
  const again = many([orders[0]]);
  assert.deepEqual(again.data.results, [r.data.results[0]]);
  assert.deepEqual(again.data.done, []);
});

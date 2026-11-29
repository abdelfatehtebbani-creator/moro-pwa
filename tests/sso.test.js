'use strict';
// Signing in from MyFiles (a one-time ticket read by the PostgreSQL server; the account linked by its MyFiles email).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

test('opened from MyFiles: the linked account signs in; the email is unique; no link or inactive: refused', () => {
  const g = createGas();
  g.api('auth.setup', { username: 'admin', display_name: 'Admin', pin: '1234' });
  const admin = g.api('auth.login', { username: 'admin', pin: '1234' }).data.token;
  g.api('users.save', { username: 'sara', display_name: 'Sara', role: 'accountant', pin: '5555' }, admin);
  const sara = g.rows('Users').find((u) => u.username === 'sara').user_id;
  assert.equal(g.api('users.save', { user_id: sara, myfiles_email: 'not-an-email' }, admin).error.code, 'email_invalid');
  assert.equal(g.api('users.save', { user_id: sara, myfiles_email: ' Sara@Example.com ' }, admin).data.myfiles_email, 'sara@example.com');
  assert.equal(g.api('users.save', { user_id: 'U001', myfiles_email: 'sara@example.com' }, admin).error.code, 'myfiles_email_taken');
  const r = g.run("Auth.ssoLogin('SARA@example.com')");
  assert.equal(r.user.user_id, sara);
  assert.equal(g.api('data.bootstrap', {}, r.token).ok, true, 'the token works');
  assert.throws(() => g.run("Auth.ssoLogin('nobody@example.com')"), /sso_no_user|AppError/);
  g.api('users.save', { user_id: sara, active: false }, admin);
  assert.throws(() => g.run("Auth.ssoLogin('sara@example.com')"));
  // the Apps Script server never reads tickets
  assert.equal(g.api('auth.sso', { ticket: 'x'.repeat(30) }).error.code, 'sso_unavailable');
});

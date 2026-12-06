'use strict';
// The department assistant (2026-12-06): helpers' accounts made as department heads become department assistants.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGas } = require('./helpers/gas');

test('a helper with a department head account becomes a department assistant; a chef and other accounts stay', () => {
  const g = createGas();
  g.seed('Users', [
    { user_id: 'U1', username: 'helper1', role: 'section_head', caps: 'requests.view,requests.create', depts: 'P9', active: true },
    { user_id: 'U2', username: 'chef1', role: 'section_head', caps: '', depts: 'P9', active: true },
    { user_id: 'U3', username: 'head1', role: 'section_head', caps: '', depts: 'P9', active: true },
    { user_id: 'U4', username: 'helper2', role: 'assistant', caps: '', depts: 'P9', active: true },
  ]);
  g.seed('Workers', [
    { qid_hash: 'a', name: 'H1', kind: 'assistant', active: true, user_id: 'U1' },
    { qid_hash: 'b', name: 'C1', kind: 'chef', active: true, user_id: 'U2' },
    { qid_hash: 'c', name: 'H2', kind: 'assistant', active: true, user_id: 'U4' },
  ]);
  g.run('withLock(function () { Workers.helpersToSectionAssistant(); })');
  const role = Object.fromEntries(g.rows('Users').map((u) => [u.user_id, u.role]));
  assert.deepEqual(role, { U1: 'section_assistant', U2: 'section_head', U3: 'section_head', U4: 'assistant' });
  const u1 = g.rows('Users').find((u) => u.user_id === 'U1');
  assert.equal(u1.caps, 'requests.view,requests.create');
  assert.equal(u1.depts, 'P9');
  assert.equal(g.rows('Audit').filter((a) => a.action === 'user_role_migrated').length, 1);
  // its ticks: the department's requests
  const caps = JSON.parse(g.run("JSON.stringify(Perm.capsOf(Repo.find('Users', 'user_id', 'U1')))"));
  assert.deepEqual(caps.sort(), ['requests.create', 'requests.view']);
});

'use strict';
// The printed shop invoice: how its lines are laid on the pages of the company's form.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
// the app's modules read the page address when loaded
globalThis.location = globalThis.location || { search: '', hash: '', href: 'http://localhost/', origin: 'http://localhost' };
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'app', 'js', 'shopinvoice.js')).href);
const rows = (...n) => n.map((k) => ({ desc: Array(k).fill('x') }));

test('24 lines a page; the total never lies over the last line', async () => {
  const { paginate } = await load();
  const sizes = (r) => paginate(r).map((p) => p.length);
  assert.deepEqual(sizes(rows(...Array(23).fill(1))), [23]);
  assert.deepEqual(sizes(rows(...Array(24).fill(1))), [24, 0], 'a full page: the total goes on the next one');
  assert.deepEqual(sizes(rows(...Array(25).fill(1))), [24, 1]);
  assert.deepEqual(sizes(rows(...Array(23).fill(1), 2)), [23, 1], 'an item of two lines is not split');
});

test('the item code: the invoice code of the item card, else the MORO id', async () => {
  const { itemCode } = await load();
  assert.equal(itemCode({ item_id: 'I0565' }, { inv_code: '11860' }), '11860');
  assert.equal(itemCode({ item_id: 'I0565' }, { inv_code: '' }), 'I0565');
  assert.equal(itemCode({ item_id: 'I0565' }, null), 'I0565');
  assert.equal(itemCode({ description: 'Special cake' }, null), '');
});

test('a long description goes on to the next line', async () => {
  const { wrap, addDays } = await load();
  const w = (s) => s.length;
  assert.deepEqual(wrap('Baklawa Turkish Kol Wishkor Pistachio', 28, w), ['Baklawa Turkish Kol Wishkor', 'Pistachio']);
  assert.deepEqual(wrap('ABCDEFGH', 5, w), ['ABCDE', 'FGH']);
  assert.deepEqual(wrap('', 5, w), ['']);
  assert.equal(addDays('2026-12-29', 120), '2027-04-28');
});

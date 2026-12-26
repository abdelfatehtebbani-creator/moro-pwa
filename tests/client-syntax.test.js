'use strict';
// Every file of the app parses: a broken one stops the whole app on the phone before anything shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const APP = path.join(__dirname, '..', 'app');

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : e.name.endsWith('.js') ? [p] : [];
  });
}

test('every app script parses', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moro-syntax-'));
  const bad = [];
  for (const f of files(APP)) {
    const copy = path.join(tmp, 'x.mjs');
    fs.copyFileSync(f, copy);
    try { execFileSync(process.execPath, ['--check', copy], { stdio: 'pipe' }); }
    catch (e) { bad.push(path.relative(APP, f) + ': ' + String(e.stderr).split('\n').find((l) => /Error/.test(l))); }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  assert.deepEqual(bad, []);
});

test('reports: the number of records leaves out the total rows (English and Arabic)', async () => {
  const { recordCount } = await import(require('node:url').pathToFileURL(path.join(APP, 'js', 'xlsx.js')).href);
  const rows = [['FINAL', 'I0001', 'A', 1], ['FINAL', 'I0002', 'Total Cheese', 2], ['FINAL', '', 'Total FINAL', 3], ['', '', 'Total', 4],
    ['مخزن', 'I0003', 'ب', 1], ['مخزن', '', 'إجمالي مخزن', 1], ['', 'الإجمالي', '', 2]];
  assert.equal(recordCount(rows), 3, 'an item merely named Total… is still counted');
});

test('similar names: spelling, word order and Arabic letters', async () => {
  const { similarItems } = await import(require('node:url').pathToFileURL(path.join(APP, 'js', 'similar.js')).href);
  const items = [{ item_id: 'I1', name: 'PAPER CUP 8OZ', name_ar: 'كوب ورقي', aliases: '' }, { item_id: 'I2', name: 'MOZZARELLA CHEESE', name_ar: 'جبنة موزاريلا', aliases: '' },
    { item_id: 'I3', name: 'SUGAR', name_ar: 'سكر', aliases: 'WHITE SUGAR' }, { item_id: 'I4', name: 'CHOCOLATE SAUCE', name_ar: '', aliases: '' }];
  const ids = (...q) => similarItems(q, items).map((x) => x.item_id);
  assert.deepEqual(ids('Cups paper 8 oz'), ['I1']);
  assert.deepEqual(ids('mozarela chese'), ['I2']);
  assert.deepEqual(ids('جبنه موزاريلا'), ['I2']);
  assert.deepEqual(ids('White Sugar'), ['I3']);
  assert.deepEqual(ids('GLOVES', ''), []);
});

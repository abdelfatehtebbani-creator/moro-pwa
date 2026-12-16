import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordCount } from '../app/js/xlsx.js';

test('reports: the number of records leaves out the total rows (English and Arabic)', () => {
  const rows = [['FINAL', 'I0001', 'A', 1], ['FINAL', 'I0002', 'Total Cheese', 2], ['FINAL', '', 'Total FINAL', 3], ['', '', 'Total', 4],
    ['مخزن', 'I0003', 'ب', 1], ['مخزن', '', 'إجمالي مخزن', 1], ['', 'الإجمالي', '', 2]];
  assert.equal(recordCount(rows), 2 + 1);
});

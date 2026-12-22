import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewReader } from '../src/processing/preview.js';

test('CSV pagination preserves quoted records and skips the header and blank lines', () => {
  const rows = Array.from({ length: 22 }, (_, index) =>
    (index + 1) + (index === 10 ? ',"quoted,\r\nline"' : ',item' + (index + 1)));
  const readPage = createPreviewReader('csv', 'id,note\r\n' + rows.join('\r\n\r\n'), ['id', 'note']);
  assert.equal(readPage(0).length, 10);
  assert.deepEqual(readPage(10)[0], ['11', 'quoted,\r\nline']);
  assert.deepEqual(readPage(20), [['21', 'item21'], ['22', 'item22']]);
  assert.deepEqual(readPage(30), []);
});

test('JSON pagination preserves sparse fields and columns beyond the operation preview', () => {
  const columns = ['id', ...Array.from({ length: 12 }, (_, index) => 'field_' + index)];
  const rows = Array.from({ length: 11 }, (_, index) => ({ id: index + 1 }));
  rows[10].field_11 = 'last column';
  const readPage = createPreviewReader('json', JSON.stringify(rows), columns);
  assert.equal(readPage(0).length, 10);
  assert.deepEqual(readPage(10), [[11, ...Array(11).fill(null), 'last column']]);
  assert.deepEqual(createPreviewReader('json', '{"id":1}', ['id'])(0), [[1]]);
});

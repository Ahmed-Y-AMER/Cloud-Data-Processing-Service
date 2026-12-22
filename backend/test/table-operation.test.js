import assert from 'node:assert/strict';
import test from 'node:test';
import { csvRecords } from '../src/processing/csv.js';
import { serializeOperationRows, statisticsTable } from '../src/processing/operation-output.js';
import { postTableOperation } from '../src/routes/table-operation.js';

async function run(contents, operation, name = 'rows.csv'){
  const form = new FormData();
  form.append('file', new File([contents], name));
  form.append('operation', JSON.stringify(operation));
  const response = await postTableOperation(new Request('http://localhost/api/operations/run', {
    method: 'POST', body: form,
  }));
  return { status: response.status, ...await response.json() };
}

test('filters beyond the preview and exports every match', async () => {
  const contents = 'id,amount\n' + Array.from({length: 16}, (_, i) => (i + 1) + ',' + (i + 1)).join('\n');
  const result = await run(contents, { kind: 'filter', column: 'amount', operator: 'gt', value: 3 });
  assert.equal(result.status, 200);
  assert.equal(result.resultCount, 13);
  assert.equal(result.rows.length, 13);
  assert.equal(result.rows[10][0], '14');
  assert.match(serializeOperationRows(result.format, result.fields, result.rows), /\r\n16,16\r\n$/);
});

test('sort merges partition results in order and keeps ties stable and blanks last', async () => {
  const contents = 'name,units\nA,2\nB,\nC,9\nD,2\nE,1\nF,9\nG,\nH,3';
  const result = await run(contents, {kind:'sort',column:'units',direction:'desc'});
  assert.equal(result.status, 200);
  assert.deepEqual(result.rows.map(row => row[0]), ['C','F','H','A','D','E','B','G']);
});

test('cleaning checks sparse fields across workers and recognizes reordered JSON keys', async () => {
  const contents = '[{"a":1,"b":2},{"a":1},{"b":2,"a":1},{"a":2,"b":1},{"a":4,"b":" "}]';
  const result = await run(contents, {kind:'clean',deduplicate:true,dropMissing:true}, 'rows.json');
  assert.equal(result.status, 200);
  assert.deepEqual(result.rows, [{a:1,b:2},{a:2,b:1}]);
  const duplicatesOnly = await run(contents, {kind:'clean',deduplicate:true,dropMissing:false}, 'rows.json');
  assert.equal(duplicatesOnly.resultCount, 4);
  const missingOnly = await run(contents, {kind:'clean',deduplicate:false,dropMissing:true}, 'rows.json');
  assert.equal(missingOnly.resultCount, 3);
});

test('statistics counts missing values and puts every numeric value in a bin', async () => {
  const result = await run('key,units\na,0\nb,\nc,5\nd,10', {kind:'stats',column:'units'});
  assert.equal(result.status, 200);
  const {count, missing, min, max, mean, bins} = result.statistics;
  assert.deepEqual([count, missing, min, max, mean], [3, 1, 0, 10, 5]);
  assert.equal(bins.reduce((sum, bin) => sum + bin.count, 0), count);
  assert.equal(bins.at(-1).count, 1);
  const { fields, rows } = statisticsTable(result);
  const csv = [...csvRecords(serializeOperationRows('csv', fields, rows))];
  assert.equal(csv.length, bins.length + 1);
  assert.deepEqual(csv.at(-1).slice(0, 7), ['units', '4', '3', '1', '0', '10', '5']);
  assert.deepEqual(csv.at(-1).slice(7), [String(bins.at(-1).lower), '10', '1']);
});

test('the removed calculated-column operation is rejected', async () => {
  const operation = { kind: 'transform', left: 'units', right: 'price', output: 'total' };
  assert.equal((await run('units,price\n2,3', operation)).status, 400);
});

test('CSV exports keep sparse and nested JSON result rows aligned', () => {
  const csv = serializeOperationRows('json', ['id', 'note', 'metadata'], [
    { id: 1, note: 'text, with commas', metadata: { labels: ['one'] } },
    { id: 2, note: '=1+2' },
    { id: 3, metadata: [true, 4] },
  ]);
  assert.deepEqual([...csvRecords(csv)], [
    ['id', 'note', 'metadata'],
    ['1', 'text, with commas', '{"labels":["one"]}'],
    ['2', "'=1+2", ''],
    ['3', '', '[true,4]'],
  ]);
  assert.deepEqual([...csvRecords(serializeOperationRows('json', ['value'], [null]))], [['value'], ['']]);
});

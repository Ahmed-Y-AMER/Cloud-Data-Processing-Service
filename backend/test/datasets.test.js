import assert from 'node:assert/strict';
import test from 'node:test';
import { postDataset } from '../src/routes/datasets.js';

async function upload(contents, name = 'sample.csv'){
  const form = new FormData();
  form.append('file', new File([contents], name));
  const request = new Request('http://localhost/api/datasets', { method: 'POST', body: form });
  const response = await postDataset(request);
  return { status: response.status, ...await response.json() };
}

test('CSV chunks preserve embedded commas, newlines and escaped quotes', async () => {
  const contents = '\ufeffid,notes,price,active\r\n001,"one,\r\ntwo",2,true\r\n002,"""Hi""",,false\r\n\r\n003,,4,true\r\n004,e,6,true\r\n005,f,8,false\r\n';
  const { status, profile } = await upload(contents);
  assert.equal(status, 201);
  assert.equal(profile.rowCount, 5);
  assert.equal(profile.columnCount, 4);
  assert.equal(profile.missingValueCount, 2);
  assert.deepEqual(Object.keys(profile).sort(), ['columnCount', 'columns', 'missingValueCount', 'rowCount']);
  assert.deepEqual(profile.columns.map(c => c.type), ['text', 'text', 'number', 'boolean']);
  assert.equal(profile.columns[1].missing, 1);
  assert.deepEqual(profile.columns[2], {
    name: 'price', type: 'number', missing: 1, min: 2, max: 8, mean: 5,
  });
});

test('merge is weighted by present values and preserves sparse keys across partitions', async () => {
  const { profile } = await upload(JSON.stringify([
    { x: 1, optional: '   ' }, { x: 1 }, {}, { x: null },
    { x: 7, extra: [1] }, { x: 1 }, { x: 5 }, { x: 3, late: { nested: true } },
  ]), 'sample.json');
  assert.equal(profile.rowCount, 8);
  assert.equal(profile.columns[0].mean, 3);
  assert.deepEqual(profile.columns.map(c => [c.name, c.type, c.missing]), [
    ['x', 'number', 2], ['optional', 'empty', 8], ['extra', 'array', 7], ['late', 'object', 7],
  ]);
});

test('one object is one row and keys are treated as data', async () => {
  const { profile } = await upload('{"__proto__":false,"a":"123","b":null}', 'paste.json');
  assert.equal(profile.rowCount, 1);
  assert.equal(profile.columns[0].name, '__proto__');
  assert.deepEqual(profile.columns.map(c => c.type), ['boolean', 'text', 'empty']);
});

test('primitive array items share one value column, mixed types clear numeric stats', async () => {
  const { profile } = await upload('[0,null,"hello"]', 'paste.json');
  assert.deepEqual(profile.columns, [
    { name: 'value', type: 'mixed', missing: 1, mean: null, min: null, max: null },
  ]);
});

test('empty inputs retain CSV field names and have zero missing values', async () => {
  const csv = await upload('x,,z\n');
  const json = await upload('[]', 'sample.json');
  for (const { profile } of [csv, json]){
    assert.equal(profile.rowCount, 0);
    assert.equal(profile.missingValueCount, 0);
  }
  assert.deepEqual(csv.profile.columns.map(c => c.name), ['x', 'column_2', 'z']);
  assert.deepEqual(json.profile.columns, []);
});

test('malformed input returns an actionable client error, without a profile', async () => {
  for (const [text, name] of [
    ['a,a\n1,2'], ['a,b\n1,2,3'], ['x\n"unclosed'], ['x\n"wrong"end'], ['x\nbad"quote'],
    ['42', 'scalar.json'], ['[oops', 'broken.json'], ['  '],
  ]){
    const result = await upload(text, name);
    assert.equal(result.status, 400);
    assert.ok(result.error);
    assert.equal(result.profile, undefined);
  }
  assert.equal((await upload('hello', 'bad.txt')).status, 415);
});

test('imports a CSV larger than 5 MB', async () => {
  const rows = 820_000;
  const result = await upload('label,units\n' + 'north,7\n'.repeat(rows), 'large.csv');
  assert.equal(result.status, 201);
  assert.equal(result.profile.rowCount, rows);
  assert.equal(result.profile.columns[1].mean, 7);
});

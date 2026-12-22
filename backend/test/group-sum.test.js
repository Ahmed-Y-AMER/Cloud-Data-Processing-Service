import assert from 'node:assert/strict';
import test from 'node:test';
import { postGroupSum } from '../src/routes/group-sum.js';

async function groupSum(contents, filename, groupBy, sumColumn){
  const form = new FormData();
  form.append('file', new File([contents], filename));
  form.append('operation', JSON.stringify({ groupBy, sumColumn }));
  const response = await postGroupSum(new Request('http://localhost/api/operations/group-sum', {
    method: 'POST',
    body: form,
  }));
  return { status: response.status, ...await response.json() };
}

test('CSV group sums include rows beyond the preview and merge partitions', async () => {
  const csv = ['region,units', 'North,2', 'South,5', 'West,1', 'East,3', 'North,7', 'West,2',
    'South,4', 'East,6', 'West,1', 'North,3', 'East,8', 'South,2'].join('\n');
  const result = await groupSum(csv, 'sales.csv', 'region', 'units');
  assert.equal(result.status, 200);
  assert.equal(result.rowCount, 12);
  assert.deepEqual(result.workers.map(worker => worker.rowCount), [3, 3, 3, 3]);
  assert.deepEqual(result.groups.map(({ key, total }) => [key, total]), [
    ['East', 17], ['North', 12], ['South', 11], ['West', 4],
  ]);
});

test('sparse JSON keeps missing groups distinct and counts zero as a value', async () => {
  const json = JSON.stringify([
    { region: 'East', units: 0 }, { region: 'East' }, { region: 'West', units: null },
    { units: 4 }, { region: '(Missing)', units: 8 }, { region: ' ', units: 2 },
  ]);
  const result = await groupSum(json, 'sales.json', 'region', 'units');
  assert.equal(result.status, 200);
  assert.deepEqual(result.groups.find(group => group.key === 'East'), { key: 'East', rows: 2, values: 1, total: 0 });
  assert.deepEqual(result.groups.find(group => group.key === 'West'), { key: 'West', rows: 1, values: 0, total: null });
  assert.equal(result.groups.find(group => group.key === '(Missing)').total, 8);
  assert.deepEqual(result.groups.at(-1), { key: null, rows: 2, values: 2, total: 6 });
});

test('invalid columns or types are rejected by the operation endpoint', async () => {
  const input = 'region,units\nEast,no\nWest,2';
  assert.equal((await groupSum(input, 'sales.csv', 'region', 'units')).status, 400);
  assert.equal((await groupSum(input, 'sales.csv', 'location', 'units')).status, 400);
  assert.equal((await groupSum('[{"group":[],"value":3}]', 'rows.json', 'group', 'value')).status, 400);
});

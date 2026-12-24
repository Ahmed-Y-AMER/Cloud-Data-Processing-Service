import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prepareDataset } from './src/processing/operation-output.js';
import { closeSpark } from './src/processing/spark-client.js';
import { runSparkOperation } from './src/processing/spark-operation.js';

const group = { groupBy: 'region', sumColumn: 'units' };

async function prepareSample() {
  const csv = await readFile(new URL('../sample-datasets/large/orders-300k.csv', import.meta.url), 'utf8');
  const result = await runSparkOperation('csv', csv, { kind: 'clean', dropMissing: true, deduplicate: true });
  const { file, profile } = prepareDataset(result, 'orders.csv');
  assert.equal(profile.missingValueCount, 0);
  assert.ok(profile.rowCount > 0 && profile.rowCount < result.rowCount);
  console.log('Prepared %d of %d rows', profile.rowCount, result.rowCount);
  return file.text();
}

async function measure(csv, expected, threads, expectedWorkers) {
  const times = [];
  for (let i = 0; i < 4; i++) {
    const start = performance.now();
    const result = await runSparkOperation('csv', csv, group);
    const elapsed = performance.now() - start;
    assert.ok(result.partitions.length >= threads);
    if (expectedWorkers !== undefined) {
      assert.equal(result.cluster?.workerCount, expectedWorkers, 'Wait for the requested workers to register before running the benchmark.');
    }
    assert.equal(result.partitions.reduce((n, part) => n + part.rowCount, 0), result.rowCount);
    assert.deepEqual(result.groups, expected);
    // Exclude a warm-up run for each separate Spark session.
    if (i > 0) times.push(elapsed);
  }
  return times.sort((a, b) => a - b)[1];
}

// Independently checked totals for the bundled orders after applying both rules.
const expected = [
  { key: 'East', rows: 73759, values: 73759, total: 958861 },
  { key: 'North', rows: 73759, values: 73759, total: 811323 },
  { key: 'South', rows: 73758, values: 73758, total: 885084 },
  { key: 'West', rows: 73760, values: 73760, total: 1032652 },
];
if (process.argv[2] === '--cluster') {
  const workers = Number(process.argv[3]);
  if (!Number.isInteger(workers) || workers < 1) throw new Error('Provide the expected registered worker count.');
  const csv = await prepareSample();
  const medianMs = await measure(csv, expected, workers, workers);
  console.table([{ workers, medianMs: Math.round(medianMs) }]);
  process.exitCode = 0;
} else {
  let csv, baseline;
  const results = [];
  for (const threads of [1, 2, 4]) {
    process.env.DATA_SPARK_THREADS = String(threads);
    try {
      console.log('Starting Spark on %d local thread(s)', threads);
      csv ??= await prepareSample();
      const median = await measure(csv, expected, threads);
      baseline ??= median;
      const speedup = baseline / median;
      results.push({
        threads,
        medianMs: Math.round(median),
        speedup: speedup.toFixed(2) + 'x',
        efficiency: (100 * speedup / threads).toFixed(1) + '%',
      });
    } finally {
      closeSpark();
    }
  }
  console.table(results);
}

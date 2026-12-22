import { Worker } from 'node:worker_threads';
import { UploadError } from '../validation/dataset.js';
import { csvHeader, csvRecords } from './csv.js';

const MAX_WORKERS = 4;

// Share the concurrency limit across simultaneous uploads on this server.
let active_workers = 0;
const waiting_for_worker = [];

async function process_partition(worker_data) {
  if (active_workers < MAX_WORKERS) {
    active_workers++;
  } else {
    await new Promise(resolve => waiting_for_worker.push(resolve));
  }

  try {
    return await run_worker(worker_data);
  } finally {
    // Hand the worker slot to the next partition without reopening it to later arrivals.
    const resume_next = waiting_for_worker.shift();
    if (resume_next != null) {
      resume_next();
    } else {
      active_workers--;
    }
  }
}

function run_worker(worker_data) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { workerData: worker_data, execArgv: [] });
    worker.once('message', ({ upload_error, result }) => {
      if (upload_error) {
        reject(new UploadError(upload_error.status_code, upload_error.message));
      } else {
        resolve(result);
      }
    });
    worker.once('error', reject);
    // An early exit can leave the partition without a result, even with exit code 0.
    worker.once('exit', code => reject(new Error(`Dataset worker exited before replying (code ${code}).`)));
  });
}

export async function runDatasetPartitions(format, value, operation) {
  const is_csv = format === 'csv';
  const header = is_csv ? csvHeader(value) : null;
  const record_offsets = is_csv ? Array.from(csvRecords(value, true)) : null;
  const records = Array.isArray(value) ? value : [value];
  const row_count = is_csv ? record_offsets.length - 1 : records.length;
  const partition_count = Math.min(MAX_WORKERS, row_count);
  const workers = [];
  const tasks = [];
  let first_row = 0;

  for (let index = 0; index < partition_count; index++) {
    const past_last_row = Math.floor((index + 1) * row_count / partition_count);
    // CSV offsets include the header. Partition indexes count data rows only.
    const rows = is_csv
      ? value.slice(record_offsets[first_row + 1], record_offsets[past_last_row + 1])
      : records.slice(first_row, past_last_row);
    workers.push({ id: index + 1, rowCount: past_last_row - first_row });
    tasks.push(process_partition({ header, rows, operation }));
    first_row = past_last_row;
  }

  const partials = await Promise.all(tasks);
  return { header, rowCount: row_count, workers, partials };
}

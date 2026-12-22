import { parentPort, workerData } from 'node:worker_threads';
import { UploadError } from '../validation/dataset.js';
import { sumPartition } from './group-sum.js';
import { summarize } from './summary.js';
import { operateOnPartition } from './table-operation.js';

try {
  const { operation } = workerData;
  let result;
  if (operation == null) {
    result = summarize(workerData);
  } else if (operation.kind) {
    result = operateOnPartition(workerData);
  } else {
    result = sumPartition(workerData);
  }

  parentPort.postMessage({ result });
} catch (error) {
  if (!(error instanceof UploadError)) {
    throw error;
  }
  // Send just the validation details the API needs to report an upload error.
  parentPort.postMessage({
    upload_error: { status_code: error.statusCode, message: error.message },
  });
}

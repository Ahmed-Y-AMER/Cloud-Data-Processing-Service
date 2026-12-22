import { parentPort, workerData } from 'node:worker_threads';
import { UploadError } from '../validation/dataset.js';
import { summarize } from './summary.js';

try {
  parentPort.postMessage({ result: summarize(workerData) });
} catch (error) {
  if (!(error instanceof UploadError)) {
    throw error;
  }
  // Send just the validation details the API needs to report an upload error.
  parentPort.postMessage({
    upload_error: { status_code: error.statusCode, message: error.message },
  });
}

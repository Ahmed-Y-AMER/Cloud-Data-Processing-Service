export const job_activity_event = 'spark-job-activity';
let pending_jobs = 0;

export function hasPendingJobs() {
  return pending_jobs > 0;
}

export async function postDatasetFile(path, file, { operation, signal, failure_message = 'The request failed. Try again.' } = {}) {
  const upload = new FormData();
  upload.append(typeof file === 'string' ? 'datasetId' : 'file', file);
  if (operation !== undefined) {
    upload.append('operation', JSON.stringify(operation));
  }

  pending_jobs++;
  window.dispatchEvent(new Event(job_activity_event));
  return fetch(path, { method: 'POST', body: upload, signal })
    .then(async response => {
      const body = await response.json().catch(() => null);
      signal?.throwIfAborted();
      if (!response.ok) throw new Error(body?.error || failure_message);
      return body;
    })
    .finally(() => {
      pending_jobs--;
      window.dispatchEvent(new Event(job_activity_event));
    });
}

export async function sendDataset(file) {
  const body = await postDatasetFile('/api/datasets', file, {
    failure_message: 'The service could not process this dataset.',
  });
  if (!Array.isArray(body?.profile?.columns)) {
    throw new Error('The service did not return a data profile. Try importing the file again.');
  }
  return body;
}

async function read_saved_dataset(dataset_id, signal) {
  const path = '/api/datasets/' + encodeURIComponent(dataset_id);
  const response = await fetch(path, { signal });
  const metadata = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(metadata?.profile?.columns)) {
    throw new Error(metadata?.error ?? 'The saved dataset could not be opened.');
  }
  const content = await fetch(path + '?part=file', { signal });
  if (!content.ok) {
    throw new Error('Could not read the saved rows. Try opening the link again.');
  }
  const blob = await content.blob();
  const { filename, profile, originalDatasetId } = metadata;
  return { datasetId: dataset_id, filename, profile, originalDatasetId, file: new File([blob], filename, { type: blob.type }) };
}

export async function openSavedDataset(dataset_id, signal) {
  const saved = await read_saved_dataset(dataset_id, signal);
  if (!saved.originalDatasetId) return { original: saved };
  const original = await read_saved_dataset(saved.originalDatasetId, signal);
  return { original, prepared: saved };
}

export async function requestGroupSum(file, groupBy, sumColumn, signal) {
  const totals = await postDatasetFile('/api/operations/group-sum', file, {
    operation: { groupBy, sumColumn },
    signal,
    failure_message: 'The totals could not be calculated. Try again.',
  });
  if (!Array.isArray(totals?.groups)) {
    throw new Error('The service did not return group totals. Try calculating them again.');
  }
  return totals;
}

export async function requestOperation(file, operation, signal) {
  const result = await postDatasetFile('/api/operations/run', file, {
    operation,
    signal,
    failure_message: 'This operation could not be completed. Try again.',
  });
  const has_expected_output = operation.kind === 'stats'
    ? Array.isArray(result?.statistics?.bins)
    : operation.kind === 'regression'
      ? Array.isArray(result?.features) && Array.isArray(result?.predictions)
      : operation.kind === 'clustering'
        ? result?.k === operation.k
          && Array.isArray(result?.clusters)
          && result.clusters.length === operation.k
          && Array.isArray(result?.assignments)
      : Array.isArray(result?.rows) && Array.isArray(result?.fields);
  if (result?.kind !== operation.kind || !has_expected_output
    || (operation.kind === 'clean' && !Array.isArray(result.profile?.columns))) {
    throw new Error('The service returned an incomplete result. Try running the operation again.');
  }
  return result;
}

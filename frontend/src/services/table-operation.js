import { serializeOperationRows, statisticsTable } from '@backend/processing/operation-output.js';
import { downloadCsv } from './csv-download';
import { postDatasetFile } from './datasets';

export async function requestOperation(file, operation, signal) {
  const result = await postDatasetFile('/api/operations/run', file, {
    operation,
    signal,
    failure_message: 'This operation could not be completed. Try again.',
  });
  const has_expected_output = operation.kind === 'stats'
    ? Array.isArray(result?.statistics?.bins)
    : Array.isArray(result?.rows) && Array.isArray(result?.fields);
  if (result?.kind !== operation.kind || !has_expected_output) {
    throw new Error('The service returned an incomplete result. Try running the operation again.');
  }
  return result;
}

export function downloadOperation(result, filename) {
  const table = result.statistics ? statisticsTable(result) : result;
  const { fields, rows } = table;
  const content = serializeOperationRows(result.format ?? 'csv', fields, rows);
  downloadCsv(content, filename, result.kind);
}

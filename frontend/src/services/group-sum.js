import { groupTable } from '@backend/processing/operation-output.js';
import { downloadCsv } from './csv-download';
import { postDatasetFile } from './datasets';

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

function csv_cell(value) {
  if (value == null) {
    return '';
  }
  let text = String(value);
  // Keep user-supplied group labels from being evaluated as spreadsheet formulas.
  if (typeof value === 'string' && /^(?:[\s\uFEFF]*[=+\-@]|[\t\r\n])/.test(text)) {
    text = "'" + text;
  }
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

export function downloadGroupSum(result, filename) {
  const { fields: headings, rows } = groupTable(result);
  const csv = [headings, ...rows].map(row => row.map(csv_cell).join(',')).join('\r\n') + '\r\n';
  downloadCsv(csv, filename, 'group-sum');
}

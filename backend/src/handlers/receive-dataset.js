import { UploadError, validateDataset } from '../validation/dataset.js';
import { csvHeader, csvRecords } from '../processing/csv.js';
import { readUploadForm } from './upload-form.js';

export async function receiveDataset(request) {
  const form = await readUploadForm(request);
  const files = form.getAll('file');
  if (files.length !== 1 || [...form.keys()].length !== 1) {
    throw new UploadError(400, 'Send one file in the file field.');
  }
  const file = files[0];
  const { format, value } = await validateDataset(file);
  if (format === 'csv') {
    const column_count = csvHeader(value).length;
    const rows = csvRecords(value);
    rows.next(); // The header is already validated.
    for (const row of rows) {
      if (row.length !== column_count) {
        throw new UploadError(400, 'Each CSV row must have the same number of fields as the header.');
      }
    }
  }
  return { filename: file.name, format };
}

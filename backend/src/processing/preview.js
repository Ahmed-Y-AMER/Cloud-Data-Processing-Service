import { csvRecords } from './csv.js';
import { isMissing, jsonRecord } from './summary.js';

export const ROW_PREVIEW_LIMIT = 10;
export const COLUMN_PREVIEW_LIMIT = 12;
const TEXT_LIMIT = 160;

function preview_cell(value) {
  if (isMissing(value)) {
    return null;
  }
  if (Array.isArray(value)) {
    return `Array (${value.length})`;
  }
  if (typeof value === 'object') {
    return 'Object';
  }
  if (typeof value === 'string' && value.length > TEXT_LIMIT) {
    // A string slice can leave half of a surrogate pair at the boundary.
    return value.slice(0, TEXT_LIMIT - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
  }
  return value;
}

export function formatPreviewRows(format, rows, names) {
  if (format === 'csv') {
    return rows.map(row => row.slice(0, names.length).map(preview_cell));
  }
  return rows.map(row => {
    const record = jsonRecord(row);
    return names.map(name => Object.hasOwn(record, name) ? preview_cell(record[name]) : null);
  });
}

export function createPreviewReader(format, text, names) {
  if (format === 'csv') {
    const records = csvRecords(text, true);
    records.next(); // Skip the header.
    // Cache record starts so paging can parse just the visible CSV rows.
    const record_offsets = Array.from(records);
    return start => {
      if (record_offsets[start] === undefined) {
        return [];
      }
      const page = text.slice(record_offsets[start], record_offsets[start + ROW_PREVIEW_LIMIT]);
      return formatPreviewRows(format, Array.from(csvRecords(page)), names);
    };
  }
  const parsed = JSON.parse(text);
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  return start => formatPreviewRows(format, rows.slice(start, start + ROW_PREVIEW_LIMIT), names);
}

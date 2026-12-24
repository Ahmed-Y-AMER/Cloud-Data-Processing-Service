import { UploadError } from '../validation.js';

// Index complete records before splitting. A quoted field can span several
// lines. The indexing pass skips allocating strings and arrays for the cells.
export function* csvRecords(text, offsets_only = false) {
  let index = 0;
  while (index < text.length) {
    if (text[index] === '\r' || text[index] === '\n') {
      index++;
      continue;
    }
    const record_start = index;
    const row = offsets_only ? null : [];
    while (true) {
      const field = index;
      if (text[index] === '"') {
        index++;
        while (true) {
          const quote = text.indexOf('"', index);
          if (quote === -1) {
            throw new UploadError(400, 'Close each quoted field in the CSV file.');
          }
          // A doubled quote belongs to the field, so keep looking for its closing quote.
          index = quote + 1;
          if (text[index] !== '"') {
            break;
          }
          index++;
        }
        if (index < text.length && !',\r\n'.includes(text[index])) {
          throw new UploadError(400, 'A closing CSV quote must be followed by a comma or the end of the row.');
        }
        row?.push(text.slice(field + 1, index - 1).replaceAll('""', '"'));
      } else {
        while (index < text.length && !',\r\n'.includes(text[index])) {
          if (text[index] === '"') {
            throw new UploadError(400, 'Enclose CSV fields containing quotes in double quotes.');
          }
          index++;
        }
        row?.push(text.slice(field, index));
      }
      if (text[index] !== ',') {
        break;
      }
      index++;
    }
    yield offsets_only ? record_start : row;
  }
}

export function csvHeader(text) {
  const header = csvRecords(text).next().value;
  const names = new Set();
  return header.map((field, index) => {
    const name = field.trim() || `column_${index + 1}`;
    if (names.has(name)) {
      throw new UploadError(400, 'Use a unique name for each CSV column.');
    }
    names.add(name);
    return name;
  });
}

export function csvValue(raw) {
  const value = raw.trim();
  if (value === 'true' || value === 'false') {
    return value === 'true';
  }
  // Preserve identifiers such as 00123 as text.
  if (/^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value)) {
    const number = Number(value);
    if (Number.isFinite(number)) {
      return number;
    }
  }
  return value;
}

export function isMissing(value) {
  return value == null || (typeof value === 'string' && !value.trim());
}

export function jsonRecord(row) {
  return row !== null && typeof row === 'object' && !Array.isArray(row) ? row : { value: row };
}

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

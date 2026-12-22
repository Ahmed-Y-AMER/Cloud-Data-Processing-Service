import { csvValue, jsonRecord } from './summary.js';

function quote_cell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function encode_csv_cell(value) {
  let text;
  if (value != null && typeof value === 'object') {
    text = JSON.stringify(value);
  } else {
    text = String(value ?? '');
  }

  // Spreadsheet programs can interpret these prefixes as formulas in text cells.
  if (typeof value === 'string' && typeof csvValue(text) === 'string'
    && /^(?:[\s\uFEFF]*[=+\-@]|[\t\r\n])/.test(text)) {
    text = "'" + text;
  }
  return quote_cell(text);
}

export function groupTable({ groupBy, sumColumn, groups }) {
  return {
    fields: ['group_' + groupBy, 'sum_' + sumColumn, 'rows', 'values_summed'],
    rows: groups.map(({ key, total, rows, values }) => [key, total, rows, values]),
  };
}

export function statisticsTable({ column, rowCount, statistics }) {
  const { count, missing, min, max, mean, bins } = statistics;
  const fields = ['column', 'rows_analyzed', 'values', 'missing', 'min', 'max', 'mean', 'range_lower', 'range_upper', 'range_count'];
  const summary = [column, rowCount, count, missing, min, max, mean];
  const rows = [];
  for (const bin of bins) {
    rows.push([...summary, bin.lower, bin.upper, bin.count]);
  }
  // Keep the summary available for a column with no numeric values or bins.
  if (rows.length === 0) {
    rows.push([...summary, null, null, null]);
  }

  return { fields, rows };
}

export function serializeOperationRows(format, fields, rows) {
  const lines = [fields.map(encode_csv_cell).join(',')];
  for (const row of rows) {
    let values = row;
    if (format === 'json') {
      const record = jsonRecord(row);
      values = fields.map(name => Object.hasOwn(record, name) ? record[name] : null);
    }
    // A quoted empty cell preserves a one-column row with a missing value.
    lines.push(values.map(encode_csv_cell).join(',') || '""');
  }
  return lines.join('\r\n') + '\r\n';
}

export function operationOutput(format, fields, rows) {
  return { format, fields, rows, resultCount: rows.length };
}

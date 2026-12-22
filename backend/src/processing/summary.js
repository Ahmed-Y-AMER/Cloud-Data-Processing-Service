import { UploadError } from '../validation/dataset.js';
import { csvRecords } from './csv.js';

function empty_column(name) {
  return { name, type: 'empty', present: 0, min: null, max: null, mean: null };
}

function get_or_create_column(columns, name) {
  if (!columns.has(name)) {
    columns.set(name, empty_column(name));
  }
  return columns.get(name);
}

// Both individual cells and whole partitions contribute a weighted mean.
// Missing values never contribute to the denominator.
function merge_column_stats(column, type, count, min, max, mean) {
  if (count === 0) {
    return;
  }
  if (column.present === 0) {
    column.type = type;
  }
  if (column.type !== type) {
    column.type = 'mixed';
  }
  if (column.type === 'number') {
    if (column.present === 0) {
      column.min = min;
      column.max = max;
      column.mean = mean;
    } else {
      column.min = Math.min(column.min, min);
      column.max = Math.max(column.max, max);
      const weight = count / (column.present + count);
      const delta = mean - column.mean;
      // Opposite extreme values can overflow their difference even when the mean is finite.
      column.mean = Number.isFinite(delta)
        ? column.mean + delta * weight
        : column.mean * (1 - weight) + mean * weight;
    }
  } else if (column.type === 'mixed') {
    column.min = column.max = column.mean = null;
  }
  column.present += count;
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

function observe(column, value) {
  if (isMissing(value)) {
    return;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new UploadError(400, 'Use finite numeric values in the JSON dataset.');
  }
  let type = typeof value;
  if (Array.isArray(value)) {
    type = 'array';
  } else if (type === 'string') {
    type = 'text';
  }

  merge_column_stats(column, type, 1, value, value, value);
}

export function summarize({ header, rows }) {
  const columns = new Map();
  if (header != null) {
    const fields = header.map(name => get_or_create_column(columns, name));
    for (const row of csvRecords(rows)) {
      if (row.length !== fields.length) {
        throw new UploadError(400, 'Each CSV row must have the same number of fields as the header.');
      }
      for (let index = 0; index < fields.length; index++) {
        const value = csvValue(row[index]);
        observe(fields[index], value);
      }
    }
  } else {
    for (const row of rows) {
      const record = jsonRecord(row);
      for (const name of Object.keys(record)) {
        const column = get_or_create_column(columns, name);
        observe(column, record[name]);
      }
    }
  }
  return [...columns.values()];
}

export function mergeSummaries(header, partitions, rowCount) {
  const columns = new Map();
  for (const name of header ?? []) {
    get_or_create_column(columns, name);
  }
  for (const partition of partitions) {
    for (const { name, type, present, min, max, mean } of partition) {
      merge_column_stats(get_or_create_column(columns, name), type, present, min, max, mean);
    }
  }
  const summaries = [];
  // Counting from all rows also accounts for keys absent in an entire JSON partition.
  for (const { present, ...column } of columns.values()) {
    summaries.push({ ...column, missing: rowCount - present });
  }
  return summaries;
}

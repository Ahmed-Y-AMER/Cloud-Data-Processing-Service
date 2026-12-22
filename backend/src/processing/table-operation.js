import { UploadError } from '../validation/dataset.js';
import { csvRecords } from './csv.js';
import { csvValue, isMissing, jsonRecord } from './summary.js';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function compareSortKeys(left, right, direction) {
  if (left === null) {
    return right === null ? 0 : 1;
  }
  if (right === null) {
    return -1;
  }
  let order;
  if (typeof left === 'number' && typeof right === 'number') {
    order = 0;
    if (left > right) {
      order = 1;
    }
    if (left < right) {
      order = -1;
    }
  } else {
    order = collator.compare(String(left), String(right));
  }

  return direction === 'desc' ? -order : order;
}

function matches_filter(value, { operator, value: target }) {
  if (operator === 'missing') {
    return isMissing(value);
  }
  if (isMissing(value) || typeof value !== typeof target) {
    return false;
  }
  if (operator === 'gt') {
    return value > target;
  }
  if (operator === 'lt') {
    return value < target;
  }
  if (typeof value === 'string') {
    const actual = value.toLowerCase();
    const wanted = target.toLowerCase();
    return operator === 'contains' ? actual.includes(wanted) : actual === wanted;
  }
  return value === target;
}

function read_numeric_value(value) {
  if (isMissing(value)) {
    return null;
  }
  if (!Number.isFinite(value)) {
    throw new UploadError(400, 'Select a numeric column.');
  }
  return value;
}

export function operationColumns(operation) {
  if (operation.kind === 'clean') {
    return [];
  }
  return [operation.column];
}

export function operateOnPartition({ header, rows, operation }) {
  const fields = new Set(header);
  const selected_column = operation.column;
  const csv_column_index = header?.indexOf(selected_column) ?? -1;
  const entries = [];
  const source = header ? csvRecords(rows) : rows;

  for (const row of source) {
    if (header != null && row.length !== header.length) {
      throw new UploadError(400, 'Each CSV row must have the same number of fields as the header.');
    }
    const record = header ? row : jsonRecord(row);
    if (header == null) {
      for (const name of Object.keys(record)) {
        fields.add(name);
      }
    }

    let selected_value = null;
    if (csv_column_index >= 0) {
      selected_value = csvValue(row[csv_column_index]);
    } else if (header == null && selected_column !== undefined && Object.hasOwn(record, selected_column)) {
      selected_value = record[selected_column];
    }

    switch (operation.kind) {
      case 'filter':
        if (matches_filter(selected_value, operation)) {
          entries.push(row);
        }
        break;
      case 'sort': {
        const key = isMissing(selected_value) ? null : selected_value;
        if (key !== null && typeof key !== 'string' && typeof key !== 'boolean' && !Number.isFinite(key)) {
          throw new UploadError(400, 'Choose a column containing text, numbers, or true/false values.');
        }
        entries.push({ row, key });
        break;
      }
      case 'clean': {
        let present = 0;
        if (operation.dropMissing) {
          const values = header ? row : Object.values(record);
          for (const value of values) {
            if (!isMissing(value)) {
              present++;
            }
          }
        }
        entries.push({ row, present });
        break;
      }
      case 'stats': {
        const value = read_numeric_value(selected_value);
        if (value !== null) {
          entries.push(value);
        }
        break;
      }
    }
  }

  if (operation.kind === 'sort') {
    entries.sort((a, b) => compareSortKeys(a.key, b.key, operation.direction));
  }
  return { fields: [...fields], entries };
}

function merge_sorted_partitions(partitions, direction) {
  const positions = partitions.map(() => 0);
  const rows = [];
  while (true) {
    let next_entry = null;
    let next_partition = -1;
    for (let index = 0; index < partitions.length; index++) {
      const entry = partitions[index].entries[positions[index]];
      if (!entry) continue;

      // Keep the earlier partition on ties to preserve the original row order.
      if (!next_entry || compareSortKeys(entry.key, next_entry.key, direction) < 0) {
        next_entry = entry;
        next_partition = index;
      }
    }
    if (!next_entry) return rows;

    rows.push(next_entry.row);
    positions[next_partition]++;
  }
}

function duplicate_key(value) {
  if (Array.isArray(value)) {
    return '[' + value.map(duplicate_key).join(',') + ']';
  }
  if (value !== null && typeof value === 'object') {
    // JSON records with the same fields can list them in a different order.
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + duplicate_key(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function mergeOperationRows(partitions, fields, operation) {
  if (operation.kind === 'sort') {
    return merge_sorted_partitions(partitions, operation.direction);
  }
  if (operation.kind !== 'clean') {
    return partitions.flatMap(partition => partition.entries);
  }

  const seen = new Set();
  const rows = [];
  for (const { entries } of partitions) {
    for (const { row, present } of entries) {
      if (operation.dropMissing && present < fields.length) {
        continue;
      }
      if (operation.deduplicate) {
        const key = duplicate_key(row);
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
      }
      rows.push(row);
    }
  }
  return rows;
}

import { UploadError } from '../validation.js';
import { csvHeader, csvRecords, csvValue, isMissing, jsonRecord } from './records.js';
import { operationOutput } from './operation-output.js';
import { runSpark } from './spark-client.js';

function groupKey(group_value) {
  const key = isMissing(group_value) ? null : group_value;
  if (key !== null && typeof key !== 'string' && typeof key !== 'boolean' && !Number.isFinite(key)) {
    throw new UploadError(400, 'Choose a group column containing text, numbers, or true/false values.');
  }
  return key;
}

function groupAmount(amount) {
  const missing = isMissing(amount);
  if (!missing && !Number.isFinite(amount)) {
    throw new UploadError(400, 'Choose a numeric column to sum.');
  }
  return missing ? null : amount;
}

const groupCollator = new Intl.Collator('en', { numeric: true });

function compareGroups(a, b) {
  if (a.key === null) {
    return b.key === null ? 0 : 1;
  }
  if (b.key === null) {
    return -1;
  }
  return groupCollator.compare(String(a.key), String(b.key));
}

const sortCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function compareSortKeys(left, right) {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return sortCollator.compare(String(left), String(right));
}

function sortKey(value) {
  if (isMissing(value)) return null;
  if (typeof value !== 'string' && typeof value !== 'boolean' && !Number.isFinite(value)) {
    throw new UploadError(400, 'Choose a column containing text, numbers, or true/false values.');
  }
  return value;
}

function numericValue(value) {
  if (isMissing(value)) {
    return null;
  }
  if (!Number.isFinite(value)) {
    throw new UploadError(400, 'Select a numeric column.');
  }
  return value;
}

function duplicateKey(value) {
  if (Array.isArray(value)) {
    return '[' + value.map(duplicateKey).join(',') + ']';
  }
  if (value !== null && typeof value === 'object') {
    // JSON records with the same fields can list them in a different order.
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + duplicateKey(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

// Keep numeric cells for Spark aggregates. Other cells need only their type.
// Missing JSON keys leave holes, serialized as null in the column arrays.
function profileValue(value) {
  if (isMissing(value)) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new UploadError(400, 'Use finite numeric values in the JSON dataset.');
    return value;
  }
  if (Array.isArray(value)) return 'array';
  return typeof value === 'string' ? 'text' : typeof value;
}

async function profileRows(format, rows, fields) {
  const columns = new Map(fields.map(name => [name, []]));
  const csvColumns = [...columns.values()];
  let rowCount = 0;
  for (const row of rows) {
    if (format === 'csv') {
      if (row.length !== fields.length) {
        throw new UploadError(400, 'Each CSV row must have the same number of fields as the header.');
      }
      for (let i = 0; i < row.length; i++) {
        csvColumns[i].push(profileValue(csvValue(row[i])));
      }
    } else {
      const record = jsonRecord(row);
      for (const name of Object.keys(record)) {
        if (!columns.has(name)) columns.set(name, []);
        columns.get(name)[rowCount] = profileValue(record[name]);
      }
    }
    rowCount++;
  }

  for (const column of columns.values()) column.length = rowCount;
  const options = { kind: 'profile', names: [...columns.keys()], rowCount };
  return runSpark({ options, records: [...columns.values()] });
}

export function profileDataset(format, value) {
  if (format === 'csv') {
    const header = csvHeader(value);
    const rows = csvRecords(value);
    rows.next();
    return profileRows(format, rows, header);
  }
  return profileRows(format, Array.isArray(value) ? value : [value], []);
}

// Spark sorts numeric keys directly. Natural text ranks keep "A2" before "A10".
function rank_labels(records) {
  if (records.every(([, key]) => key === null || typeof key === 'number')) return;
  const labels = new Set();
  for (const [, key] of records) {
    if (key !== null) labels.add(key);
  }
  const ordered = [...labels].sort((a, b) => compareSortKeys(a, b));
  const ranks = new Map();
  let rank = 0;
  for (let i = 0; i < ordered.length; i++) {
    if (i && compareSortKeys(ordered[i - 1], ordered[i]) !== 0) rank++;
    ranks.set(ordered[i], rank);
  }
  for (const entry of records) {
    if (entry[1] !== null) entry[1] = ranks.get(entry[1]);
  }
}

function filter_key(value, operation) {
  if (isMissing(value)) return null;
  if (operation.operator === 'missing') return true;
  if (typeof value !== typeof operation.value) return null;
  return typeof value === 'string' ? value.toLowerCase() : value;
}

// Send only the needed columns. Row indices preserve original strings, nested JSON
// and field order when Spark returns a subset or a new ordering.
export async function runSparkOperation(format, value, operation) {
  const header = format === 'csv' ? csvHeader(value) : null;
  const source = header ? csvRecords(value) : Array.isArray(value) ? value : [value];
  if (header) source.next();
  const fields = new Set(header);
  const kind = operation.kind ?? 'group';
  const columns = kind === 'group' ? [operation.groupBy, operation.sumColumn]
    : kind === 'clean' ? []
    : kind === 'regression' ? [operation.target, ...operation.features]
    : kind === 'clustering' ? operation.features
    : [operation.column];
  const indexes = columns.map(name => header?.indexOf(name));
  const rows = [];
  const records = [];
  for (const row of source) {
    if (header && row.length !== header.length) {
      throw new UploadError(400, 'Each CSV row must have the same number of fields as the header.');
    }
    const record = header ? row : jsonRecord(row);
    if (!header) {
      for (const name of Object.keys(record)) fields.add(name);
    }
    function cell(i) {
      if (header) return indexes[i] < 0 ? null : csvValue(row[indexes[i]]);
      return Object.hasOwn(record, columns[i]) ? record[columns[i]] : null;
    }

    const id = records.length;
    switch (kind) {
      case 'clean': {
        const present = operation.dropMissing ? Object.values(record).filter(v => !isMissing(v)).length : 0;
        records.push([id, present, operation.deduplicate ? duplicateKey(row) : null]);
        break;
      }
      case 'regression': {
        const values = [numericValue(cell(0)), ...operation.features.map((_, i) => numericValue(cell(i + 1)))];
        records.push([id, ...values]);
        break;
      }
      case 'clustering': {
        records.push([id, ...operation.features.map((_, i) => numericValue(cell(i)))]);
        break;
      }
      case 'filter':
        records.push([id, filter_key(cell(0), operation)]);
        break;
      case 'sort':
        records.push([id, sortKey(cell(0))]);
        break;
      case 'stats':
        records.push([numericValue(cell(0))]);
        continue;
      case 'group':
        records.push([id, JSON.stringify(groupKey(cell(0))), groupAmount(cell(1))]);
        continue;
    }
    rows.push(row);
  }
  if (!records.length) throw new UploadError(400, 'Choose a dataset with at least one data row.');
  if (!columns.every(name => fields.has(name))) {
    throw new UploadError(400, 'The selected columns are missing from the file.');
  }

  if (kind === 'sort') rank_labels(records);
  const options = { ...operation, kind, fieldCount: fields.size };
  if (typeof options.value === 'string') options.value = options.value.toLowerCase();
  const result = await runSpark({ options, records });
  if (result.overflow) throw new UploadError(400, 'A group total is too large to sum with this dataset.');
  const source_info = { rowCount: records.length, partitions: result.partitions, cluster: result.cluster };
  if (kind === 'regression') {
    return { ...source_info, kind, resultCount: result.testCount, ...result };
  }
  if (kind === 'clustering') {
    return { ...source_info, kind, resultCount: result.validCount, ...result };
  }
  if (kind === 'group') {
    const groups = result.groups.map(([key, rows, values, total]) => ({ key: JSON.parse(key), rows, values, total }));
    return { ...source_info, ...operation, groups: groups.sort(compareGroups) };
  }
  if (kind === 'stats') {
    return { ...source_info, kind, column: operation.column, statistics: result.statistics };
  }
  const output = result.indices.map(index => rows[index]);
  const table = operationOutput(format, [...fields], output);
  if (kind === 'clean') table.profile = await profileRows(format, output, table.fields);
  return { ...source_info, kind, ...table };
}

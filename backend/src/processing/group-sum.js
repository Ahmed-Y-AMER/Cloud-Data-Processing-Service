import { UploadError } from '../validation/dataset.js';
import { csvRecords } from './csv.js';
import { csvValue, isMissing, jsonRecord } from './summary.js';

function accumulate_group_totals(groups, key, rows, values, total) {
  let group = groups.get(key);
  if (group == null) {
    group = { key, rows: 0, values: 0, total: 0 };
    groups.set(key, group);
  }

  group.rows += rows;
  group.values += values;
  group.total += total;
  if (!Number.isFinite(group.total)) {
    throw new UploadError(400, 'A group total is too large to sum with this dataset.');
  }
}

function count_group_row(groups, group_value, amount) {
  const key = isMissing(group_value) ? null : group_value;
  if (key !== null && typeof key !== 'string' && typeof key !== 'boolean' && !Number.isFinite(key)) {
    throw new UploadError(400, 'Choose a group column containing text, numbers, or true/false values.');
  }
  const missing = isMissing(amount);
  if (!missing && !Number.isFinite(amount)) {
    throw new UploadError(400, 'Choose a numeric column to sum.');
  }
  accumulate_group_totals(groups, key, 1, missing ? 0 : 1, missing ? 0 : amount);
}

export function sumPartition({ header, rows, operation }) {
  const { groupBy: group_by, sumColumn: sum_column } = operation;
  const groups = new Map();
  let has_group = false;
  let has_sum = false;

  if (header != null) {
    const group_index = header.indexOf(group_by);
    const sum_index = header.indexOf(sum_column);
    has_group = group_index >= 0;
    has_sum = sum_index >= 0;
    if (has_group && has_sum) {
      for (const row of csvRecords(rows)) {
        if (row.length !== header.length) {
          throw new UploadError(400, 'Each CSV row must have the same number of fields as the header.');
        }
        const group_value = csvValue(row[group_index]);
        const amount = csvValue(row[sum_index]);
        count_group_row(groups, group_value, amount);
      }
    }
  } else {
    for (const row of rows) {
      const record = jsonRecord(row);
      const matches_group = Object.hasOwn(record, group_by);
      const matches_sum = Object.hasOwn(record, sum_column);
      has_group ||= matches_group;
      has_sum ||= matches_sum;
      const group_value = matches_group ? record[group_by] : null;
      const amount = matches_sum ? record[sum_column] : null;
      count_group_row(groups, group_value, amount);
    }
  }

  return { groups: [...groups.values()], hasGroup: has_group, hasSum: has_sum };
}

const collator = new Intl.Collator('en', { numeric: true });

function compare_groups(a, b) {
  if (a.key === null) {
    return b.key === null ? 0 : 1;
  }
  if (b.key === null) {
    return -1;
  }
  return collator.compare(String(a.key), String(b.key));
}

export function mergeGroupSums(partitions) {
  const totals = new Map();
  for (const { groups } of partitions) {
    for (const { key, rows, values, total } of groups) {
      accumulate_group_totals(totals, key, rows, values, total);
    }
  }
  const groups = [...totals.values()];
  groups.sort(compare_groups);

  for (const group of groups) {
    // A group without numeric values has no total. A real sum of zero is valid.
    if (group.values === 0) {
      group.total = null;
    }
  }
  return groups;
}

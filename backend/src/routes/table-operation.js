import { readDatasetOperation } from '../handlers/upload-form.js';
import { distribution } from '../processing/distribution.js';
import { operationOutput } from '../processing/operation-output.js';
import { runDatasetPartitions } from '../processing/partitions.js';
import { mergeOperationRows, operationColumns } from '../processing/table-operation.js';
import { UploadError, validateDataset } from '../validation/dataset.js';

function is_valid_filter(operator, value) {
  if (operator === 'missing') {
    return true;
  }
  if (operator === 'contains') {
    return typeof value === 'string' && value.length > 0;
  }
  if (operator === 'gt' || operator === 'lt') {
    return Number.isFinite(value);
  }
  return operator === 'eq' && (typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value));
}

function validate_operation_options(operation) {
  const { kind, column, value, operator, direction, dropMissing: drop_missing, deduplicate } = operation;
  if (kind === 'filter' && typeof column === 'string' && is_valid_filter(operator, value)) {
    return { kind, column, operator, value };
  }
  if (kind === 'sort' && typeof column === 'string' && ['asc', 'desc'].includes(direction)) {
    return { kind, column, direction };
  }
  if (kind === 'clean' && typeof drop_missing === 'boolean' && typeof deduplicate === 'boolean' && (drop_missing || deduplicate)) {
    return { kind, dropMissing: drop_missing, deduplicate };
  }
  if (kind === 'stats' && typeof column === 'string') {
    return { kind, column };
  }
  throw new UploadError(400, 'Choose a supported operation and fill in its options.');
}

export async function postTableOperation(request) {
  try {
    const { file, operation: options } = await readDatasetOperation(request);
    const operation = validate_operation_options(options);
    const { format, value } = await validateDataset(file);
    const { header, rowCount: row_count, workers, partials } = await runDatasetPartitions(format, value, operation);
    if (row_count === 0) {
      throw new UploadError(400, 'Choose a dataset with at least one data row.');
    }
    const fields = new Set(header ?? partials.flatMap(partition => partition.fields));
    if (!operationColumns(operation).every(name => fields.has(name))) {
      throw new UploadError(400, 'The selected columns are missing from the file.');
    }
    const source = { rowCount: row_count, workers, kind: operation.kind };
    if (operation.kind === 'stats') {
      const statistics = distribution(partials, row_count);
      return Response.json({ ...source, column: operation.column, statistics });
    }

    const field_names = [...fields];
    const rows = mergeOperationRows(partials, field_names, operation);
    return Response.json({ ...source, ...operationOutput(format, field_names, rows) });
  } catch (error) {
    if (error instanceof UploadError) {
      return Response.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Table operation failed', error);
    return Response.json({ error: 'The local service could not complete the operation.' }, { status: 500 });
  }
}

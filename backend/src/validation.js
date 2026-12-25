export class UploadError extends Error {
  constructor(status_code, message) {
    super(message);
    this.statusCode = status_code;
  }
}

export async function validateDataset(file) {
  if (!(file instanceof File)) {
    throw new UploadError(400, 'Choose a CSV or JSON file to submit.');
  }

  const format = /\.(csv|json)$/i.exec(file.name)?.[1].toLowerCase();
  if (format == null) {
    throw new UploadError(415, 'Use a .csv or .json file.');
  }
  if (file.name.length > 255 || /[\x00-\x1f\x7f/\\]/.test(file.name)) {
    throw new UploadError(400, 'Use a file name of up to 255 characters without slashes or control characters.');
  }

  const bytes = await file.arrayBuffer();
  const file_text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

  if (file_text.trim() === '' || file_text.includes('\0')) {
    throw new UploadError(400, 'Submit a file containing text data.');
  }

  if (format === 'csv') return { format, value: file_text };

  const value = JSON.parse(file_text);
  if (value === null || typeof value !== 'object') {
    throw new UploadError(400, 'Use a JSON object or array.');
  }

  return { format, value };
}

export async function readUploadForm(request) {
  const content_type = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data(?:\s*;|$)/i.test(content_type)) {
    throw new UploadError(415, 'Send the file as multipart form data.');
  }
  if (request.body == null) {
    throw new UploadError(400, 'Choose a file to submit.');
  }

  return request.formData().catch(() => {
    throw new UploadError(400, 'The upload could not be read. Choose the file and try again.');
  });
}

export async function readDatasetOperation(request) {
  const form = await readUploadForm(request);
  const files = form.getAll('file');
  const dataset_ids = form.getAll('datasetId');
  const operations = form.getAll('operation');
  if (files.length + dataset_ids.length !== 1 || operations.length !== 1 || [...form.keys()].length !== 2) {
    throw new UploadError(400, 'Send one file or saved dataset ID and one operation.');
  }
  const [dataset_id] = dataset_ids;
  if (dataset_ids.length && (typeof dataset_id !== 'string' || !dataset_id)) {
    throw new UploadError(400, 'Use a valid saved dataset ID.');
  }

  const operation_text = operations[0];
  if (typeof operation_text !== 'string') {
    throw new UploadError(400, 'Send the operation options as JSON text.');
  }
  const operation = JSON.parse(operation_text);
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    throw new UploadError(400, 'Send a JSON object for the operation options.');
  }
  if (operation.engine !== undefined && operation.engine !== 'spark') {
    throw new UploadError(400, 'Only Apache Spark is supported.');
  }
  return { file: files[0], datasetId: dataset_id, operation };
}

export const operation_names = {
  filter: 'Filter rows',
  sort: 'Sort rows',
  clean: 'Clean rows',
  stats: 'Statistics and distribution',
  regression: 'Linear regression',
  clustering: 'K-means clustering',
};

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

export function validate_operation_options(operation) {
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
  if (kind === 'regression'
    && typeof operation.target === 'string'
    && Array.isArray(operation.features)
    && operation.features.length > 0
    && operation.features.every(name => typeof name === 'string')
    && operation.features.includes(operation.target) === false
    && new Set(operation.features).size === operation.features.length) {
    return { kind: 'regression', target: operation.target, features: operation.features };
  }
  if (kind === 'clustering'
    && Array.isArray(operation.features)
    && operation.features.length > 0
    && operation.features.every(name => typeof name === 'string')
    && new Set(operation.features).size === operation.features.length
    && Number.isInteger(operation.k)
    && operation.k >= 2
    && operation.k <= 10) {
    return { kind: 'clustering', features: operation.features, k: operation.k };
  }
  throw new UploadError(400, 'Choose a supported operation and fill in its options.');
}

export function select_group_columns(operation) {
  if (typeof operation.groupBy !== 'string' || typeof operation.sumColumn !== 'string') {
    throw new UploadError(400, 'Choose a group column and a column to sum.');
  }
  return { groupBy: operation.groupBy, sumColumn: operation.sumColumn };
}

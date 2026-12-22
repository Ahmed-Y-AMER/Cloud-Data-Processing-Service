import { UploadError } from '../validation/dataset.js';

export async function readUploadForm(request) {
  const content_type = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data(?:\s*;|$)/i.test(content_type)) {
    throw new UploadError(415, 'Send the file as multipart form data.');
  }
  if (request.body == null) {
    throw new UploadError(400, 'Choose a file to submit.');
  }

  try {
    return await request.formData();
  } catch {
    throw new UploadError(400, 'The upload could not be read. Choose the file and try again.');
  }
}

export async function readDatasetOperation(request) {
  const form = await readUploadForm(request);
  const files = form.getAll('file');
  const operations = form.getAll('operation');
  if (files.length !== 1 || operations.length !== 1 || [...form.keys()].length !== 2) {
    throw new UploadError(400, 'Send one dataset and one operation.');
  }

  const operation_text = operations[0];
  if (typeof operation_text !== 'string') {
    throw new UploadError(400, 'Send the operation options as JSON text.');
  }
  let operation;
  try {
    operation = JSON.parse(operation_text);
  } catch {
    throw new UploadError(400, 'Send valid JSON for the operation options.');
  }
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    throw new UploadError(400, 'Send a JSON object for the operation options.');
  }
  return { file: files[0], operation };
}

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

  // Reject invalid UTF-8 before parsing so bad bytes cannot silently change a field.
  let file_text;
  try {
    const bytes = await file.arrayBuffer();
    file_text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new UploadError(400, 'Save the file with UTF-8 encoding and try again.');
  }

  if (file_text.trim() === '' || file_text.includes('\0')) {
    throw new UploadError(400, 'Submit a file containing text data.');
  }

  if (format === 'csv') return { format, value: file_text };

  let value;
  try {
    value = JSON.parse(file_text);
  } catch {
    throw new UploadError(400, 'Enter valid JSON and try again.');
  }
  if (value === null || typeof value !== 'object') {
    throw new UploadError(400, 'Use a JSON object or array.');
  }

  return { format, value };
}

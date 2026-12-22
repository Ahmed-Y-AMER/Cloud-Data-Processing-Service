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

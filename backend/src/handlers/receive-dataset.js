import { UploadError, validateDataset } from '../validation/dataset.js';
import { profileDataset } from '../processing/profile.js';
import { readUploadForm } from './upload-form.js';

export async function receiveDataset(request) {
  const form = await readUploadForm(request);
  const files = form.getAll('file');
  if (files.length !== 1 || [...form.keys()].length !== 1) {
    throw new UploadError(400, 'Send one file in the file field.');
  }
  const { format, value } = await validateDataset(files[0]);
  const profile = await profileDataset(format, value);
  return { profile };
}

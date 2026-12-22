import { receiveDataset } from '../handlers/receive-dataset.js';
import { UploadError } from '../validation/dataset.js';

export async function postDataset(request) {
  try {
    return Response.json(await receiveDataset(request), { status: 201 });
  } catch (error) {
    if (error instanceof UploadError) {
      return Response.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Dataset import failed', error);
    return Response.json({ error: 'The intake service could not complete the request.' }, { status: 500 });
  }
}

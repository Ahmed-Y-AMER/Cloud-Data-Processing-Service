export async function postDatasetFile(path, file, { operation, signal, failure_message = 'The request failed. Try again.' } = {}) {
  const upload = new FormData();
  upload.append('file', file);
  if (operation !== undefined) {
    upload.append('operation', JSON.stringify(operation));
  }

  let response;
  try {
    response = await fetch(path, { method: 'POST', body: upload, signal });
  } catch {
    signal?.throwIfAborted();
    throw new Error('The processing service did not respond. Try again.');
  }

  const body = await response.json().catch(() => null);
  signal?.throwIfAborted();
  if (!response.ok) {
    const server_message = body?.error;
    throw new Error(typeof server_message === 'string' && server_message.trim()
      ? server_message
      : failure_message);
  }
  return body;
}

export async function sendDataset(file) {
  const body = await postDatasetFile('/api/datasets', file, {
    failure_message: 'The service could not process this dataset.',
  });
  if (!Array.isArray(body?.profile?.columns)) {
    throw new Error('The service did not return a data profile. Try importing the file again.');
  }
  return body.profile;
}

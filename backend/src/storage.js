import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { AzureCliCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';
import { UploadError } from './validation.js';

const dataset_id_pattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
let container;

export function storageEnabled() {
  return Boolean(process.env.DATA_AZURE_STORAGE_ACCOUNT
    || process.env.DATA_AZURE_CONTAINER
    || process.env.DATA_AZURE_CONNECTION_STRING);
}

function dataset_key(dataset_id, part) {
  if (!dataset_id_pattern.test(dataset_id)) {
    throw new UploadError(400, 'Use a valid saved dataset ID.');
  }
  return 'datasets/' + dataset_id + '/' + part;
}

function storage_container() {
  if (container) return container;

  const name = process.env.DATA_AZURE_CONTAINER;
  const account = process.env.DATA_AZURE_STORAGE_ACCOUNT;
  const connection = process.env.DATA_AZURE_CONNECTION_STRING;
  if (!name || (!connection && !/^[a-z0-9]{3,24}$/.test(account ?? ''))) {
    throw new UploadError(503, 'Set the Azure storage account and container before using saved datasets.');
  }

  const service = connection
    ? BlobServiceClient.fromConnectionString(connection)
    : new BlobServiceClient('https://' + account + '.blob.core.windows.net', new AzureCliCredential());
  container = service.getContainerClient(name);
  return container;
}

function storage_error(error) {
  if (error instanceof UploadError) return error;
  const code = error.response?.headers.get('x-ms-error-code') ?? error.code;
  if (code === 'ContainerNotFound') {
    return new UploadError(502, 'The configured Azure Blob container could not be found.');
  }
  if (code === 'BlobNotFound' || error.statusCode === 404) {
    return new UploadError(404, 'The saved dataset could not be found.');
  }
  if (error.statusCode === 401 || error.statusCode === 403 || error.name === 'CredentialUnavailableError') {
    return new UploadError(502, 'Azure denied storage access. Check your Azure CLI sign-in and container permissions.');
  }
  console.error('Azure dataset storage request failed', error.code ?? error.name);
  return new UploadError(502, 'Could not reach Azure Blob Storage. Check the storage configuration and try again.');
}

function fail_storage(error) {
  throw storage_error(error);
}

async function upload_blob(key, bytes, type) {
  const blob = storage_container().getBlockBlobClient(key);
  await blob.uploadData(bytes, { blobHTTPHeaders: { blobContentType: type } }).catch(fail_storage);
}

async function download_blob(key) {
  const blob = storage_container().getBlobClient(key);
  const response = await blob.download().catch(fail_storage);
  return buffer(response.readableStreamBody).catch(fail_storage);
}

function dataset_type(format) {
  return format === 'csv' ? 'text/csv' : 'application/json';
}

export async function saveDataset(file, format, profile, original_dataset_id) {
  const dataset_id = randomUUID();
  const metadata = { filename: file.name, format, profile, originalDatasetId: original_dataset_id };
  const bytes = Buffer.from(await file.arrayBuffer());
  await upload_blob(dataset_key(dataset_id, 'data'), bytes, dataset_type(format));

  // Publish the profile after the data is stored so saved links point to a complete dataset.
  await upload_blob(dataset_key(dataset_id, 'profile.json'), Buffer.from(JSON.stringify(metadata)), 'application/json');
  return dataset_id;
}

export async function saveOperationOutput(job_id, operation, filename, result) {
  if (!storageEnabled()) return;
  if (!/^[a-f0-9-]{36}$/i.test(job_id)) {
    throw new UploadError(400, 'Use a valid job ID.');
  }
  const record = {
    jobId: job_id,
    operation,
    filename,
    createdAt: new Date().toISOString(),
    result,
  };
  await upload_blob('outputs/' + job_id + '.json', Buffer.from(JSON.stringify(record)), 'application/json');
}

export async function readSavedProfile(dataset_id) {
  const bytes = await download_blob(dataset_key(dataset_id, 'profile.json'));
  return JSON.parse(bytes.toString('utf8'));
}

export async function readSavedFile(dataset_id, metadata) {
  const { filename, format } = metadata ?? await readSavedProfile(dataset_id);
  const bytes = await download_blob(dataset_key(dataset_id, 'data'));
  return new File([bytes], filename, { type: dataset_type(format) });
}

import {
  UploadError, validateDataset, readUploadForm, readDatasetOperation,
  operation_names, select_group_columns, validate_operation_options,
} from './validation.js';
import { runJob, listJobs } from './jobs.js';
import { profileDataset, runSparkOperation } from './processing/spark-operation.js';
import { prepareDataset } from './processing/operation-output.js';
import { readSavedFile, readSavedProfile, saveDataset, saveOperationOutput, storageEnabled } from './storage.js';

const noCache = { 'Cache-Control': 'no-store' };
const importFailure = 'The intake service could not complete the request.';
const groupFailure = 'The processing service could not finish the group totals.';
const operationFailure = 'The service could not complete the operation.';

function respond(task, fallback) {
  return task.catch(error => {
    if (error instanceof UploadError) {
      return Response.json({ error: error.message }, { status: error.statusCode, headers: noCache });
    }
    return Response.json({ error: fallback }, { status: 500, headers: noCache });
  });
}

async function readSource(file) {
  return validateDataset(file).catch(error => {
    if (error instanceof SyntaxError) throw new UploadError(400, 'Enter valid JSON and try again.');
    if (error instanceof TypeError) throw new UploadError(400, 'Save the file with UTF-8 encoding and try again.');
    throw error;
  });
}

export function getJobs() {
  const result = listJobs().then(jobs => Response.json({ jobs }, { headers: noCache }));
  return respond(result, 'The app could not load job history.');
}

export function getSavedDataset(request, { params }) {
  return respond(openDataset(request, params), 'The saved dataset could not be opened.');
}

async function openDataset(request, params) {
  const { datasetId } = await params;
  const metadata = await readSavedProfile(datasetId);
  if (new URL(request.url).searchParams.get('part') === 'file') {
    const file = await readSavedFile(datasetId, metadata);
    return new Response(file, { headers: { ...noCache, 'Content-Disposition': 'attachment' } });
  }
  return Response.json(metadata, { headers: noCache });
}

export function postDataset(request) {
  return respond(importDataset(request), importFailure);
}

async function importDataset(request) {
  const form = await readUploadForm(request);
  if (!form.has('file') || [...form.keys()].length !== 1) {
    throw new UploadError(400, 'Send one file in the file field.');
  }
  const file = form.get('file');
  const { format, value } = await readSource(file);
  const output = await runJob('Profile dataset', file.name, importFailure, async () => {
    const start = performance.now();
    const profile = await profileDataset(format, value);
    const elapsedMs = Math.round(performance.now() - start);
    const datasetId = storageEnabled() ? await saveDataset(file, format, profile) : undefined;
    return { profile, engine: 'spark', elapsedMs, datasetId };
  }, async (jobId, result) => {
    await saveOperationOutput(jobId, 'Profile dataset', file.name, result);
  });
  return Response.json(output, { status: 201 });
}

export function postGroupSum(request) {
  return respond(runOperation(request, select_group_columns, groupFailure), groupFailure);
}

export function postTableOperation(request) {
  return respond(runOperation(request, validate_operation_options, operationFailure), operationFailure);
}

async function runOperation(request, checkOptions, failure) {
  const { file, datasetId, operation: options } = await readDatasetOperation(request).catch(error => {
    if (error instanceof SyntaxError) throw new UploadError(400, 'Send valid JSON for the operation options.');
    throw error;
  });
  const operation = checkOptions(options);
  const metadata = datasetId ? await readSavedProfile(datasetId) : undefined;
  const source = datasetId ? await readSavedFile(datasetId, metadata) : file;
  const { format, value } = await readSource(source);
  const name = operation_names[operation.kind] ?? 'Group and sum';
  const output = await runJob(name, source.name, failure, async () => {
    const start = performance.now();
    const result = await runSparkOperation(format, value, operation);
    const elapsedMs = Math.round(performance.now() - start);
    if (datasetId && operation.kind === 'clean') {
      const prepared = prepareDataset(result, source.name);
      result.datasetId = await saveDataset(prepared.file, format, result.profile, metadata.originalDatasetId ?? datasetId);
    }
    return { ...result, engine: 'spark', elapsedMs };
  }, async (jobId, result) => {
    await saveOperationOutput(jobId, name, source.name, result);
  });
  return Response.json(output);
}

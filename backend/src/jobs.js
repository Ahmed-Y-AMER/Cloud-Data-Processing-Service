import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { UploadError } from './validation.js';

const local_data = process.env.LOCALAPPDATA || join(homedir(), '.local', 'share');
const history_dir = process.env.DATA_JOB_HISTORY_DIR || join(local_data, 'cloud-data-processing', 'jobs');

async function save_job(job) {
  const path = join(history_dir, job.id + '.json');
  const temporary = path + '.' + randomUUID() + '.tmp';
  await mkdir(history_dir, { recursive: true });
  await writeFile(temporary, JSON.stringify(job));
  await rename(temporary, path).catch(async error => {
    await rm(temporary, { force: true });
    throw error;
  });
}

export async function runJob(operation, filename, failure_message, execute, saveOutput) {
  const job = {
    id: randomUUID(),
    operation,
    filename,
    pid: process.pid,
    status: 'running',
    startedAt: new Date().toISOString(),
    completedAt: null,
    error: null,
  };
  await save_job(job);

  const result = await execute().catch(async error => {
    await save_job({
      ...job,
      status: 'failed',
      completedAt: new Date().toISOString(),
      error: error instanceof UploadError ? error.message : failure_message,
    });
    throw error;
  });

  if (saveOutput) {
    await saveOutput(job.id, result).catch(async error => {
      await save_job({
        ...job,
        status: 'failed',
        completedAt: new Date().toISOString(),
        error: error instanceof UploadError ? error.message : 'The operation result could not be saved.',
      });
      throw error;
    });
  }
  await save_job({ ...job, status: 'completed', completedAt: new Date().toISOString() });
  return result;
}

async function check_process(pid) {
  process.kill(pid, 0);
}

async function read_job(path) {
  let job = JSON.parse(await readFile(path, 'utf8'));
  const stopped = job.status === 'running' && job.pid !== process.pid
    && await check_process(job.pid).then(() => false, error => error.code === 'ESRCH');
  if (stopped) {
    // The previous process may have saved its final status just before exiting.
    job = JSON.parse(await readFile(path, 'utf8'));
    if (job.status === 'running') {
      job.status = 'failed';
      job.error = 'The app stopped before this job finished.';
      await save_job(job);
    }
  }
  const { pid, ...record } = job;
  return record;
}

export async function listJobs() {
  const files = await readdir(/* turbopackIgnore: true */ history_dir).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const jobs = await Promise.all(files
    .filter(file => file.endsWith('.json'))
    .map(file => read_job(join(history_dir, file))));
  return jobs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

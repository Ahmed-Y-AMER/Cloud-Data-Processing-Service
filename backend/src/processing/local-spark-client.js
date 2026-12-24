import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { UploadError } from '../validation.js';

const local_data = process.env.LOCALAPPDATA || join(homedir(), '.local', 'share');
const python = process.env.DATA_SPARK_PYTHON || join(local_data, 'cloud-data-processing', 'spark-venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const root = basename(process.cwd()) === 'frontend' ? '..' : '.';
const script = join(root, 'backend', 'spark', 'engine.py');
const session = Symbol.for('cloud-data-processing.local-spark');

function unavailable() {
  return new UploadError(503, 'Local Spark is unavailable. Check the JDK, PySpark and Arrow setup, then retry.');
}

// Reuse a single local JVM across both routes. The Python driver runs jobs in submission order.
function start_session() {
  const child = spawn(/* turbopackIgnore: true */ python, ['-u', script], {
    windowsHide: true,
    env: { ...process.env, PYTHONUTF8: '1', SPARK_LOCAL_IP: '127.0.0.1' },
  });
  const pending = new Map();
  let sequence = 0;
  let idle_timer;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(idle_timer);
    delete globalThis[session];
    child.stdin.end();
    for (const { reject } of pending.values()) reject(unavailable());
    pending.clear();
  }

  child.once('error', close);
  child.stdin.on('error', close);
  child.once('close', close);
  child.stderr.on('data', bytes => {
    if (process.env.DATA_SPARK_DEBUG === '1') process.stderr.write(bytes);
  });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    // A launcher can also write diagnostics to stdout on Windows.
    if (!line.startsWith('RESULT ')) return;
    read_reply(line).catch(close);
  });

  async function read_reply(line) {
    const reply = JSON.parse(line.slice(7));
    const job = pending.get(reply.id);
    if (!job) return;
    pending.delete(reply.id);
    if (reply.error) job.reject(unavailable());
    else job.resolve(reply.result);
    if (pending.size === 0) {
      idle_timer = setTimeout(close, 120_000);
    }
  }

  function run(input) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const line = JSON.stringify({ id, ...input });
      clearTimeout(idle_timer);
      pending.set(id, { resolve, reject });
      child.stdin.write(line + '\n');
    });
  }
  return { run, close };
}

export function runSpark(input) {
  if (!existsSync(/* turbopackIgnore: true */ python) || !existsSync(script)) throw unavailable();
  const driver = globalThis[session] ??= start_session();
  return driver.run(input);
}

export function closeSpark() {
  globalThis[session]?.close();
}

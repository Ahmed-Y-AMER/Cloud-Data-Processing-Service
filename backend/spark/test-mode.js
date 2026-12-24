import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const history_dir = mkdtempSync(join(tmpdir(), 'cloud-spark-test-jobs-'));
process.env.DATA_JOB_HISTORY_DIR = history_dir;
process.on('exit', () => rmSync(history_dir, { recursive: true, force: true }));

process.env.NODE_ENV = 'test';
process.env.DATA_SPARK_TEST_LOCAL = '1';

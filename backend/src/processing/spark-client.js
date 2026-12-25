import { UploadError } from '../validation.js';

function use_local_test_engine() {
  return process.env.NODE_ENV === 'test' && process.env.DATA_SPARK_TEST_LOCAL === '1';
}

function service_url() {
  const url = URL.parse(process.env.DATA_SPARK_URL);
  if (!url) throw new UploadError(503, 'Set DATA_SPARK_URL to the HTTPS address of Spark on Azure.');
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new UploadError(503, 'Use an HTTPS address for Spark on Azure.');
  }
  return new URL('/jobs', url);
}

export async function runSpark(input) {
  if (use_local_test_engine()) {
    const local = await import('./local-spark-client.js');
    return local.runSpark(input);
  }

  const url = service_url();
  const token = process.env.DATA_SPARK_TOKEN;
  if (!token) throw new UploadError(503, 'Set DATA_SPARK_TOKEN for Spark on Azure.');

  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    redirect: 'error',
    signal: AbortSignal.timeout(225_000),
  }).catch(error => {
    if (error.name === 'TimeoutError') throw new UploadError(504, 'Spark on Azure did not respond in time.');
    throw new UploadError(502, 'Could not reach Spark on Azure. Check the service address and try again.');
  });

  const reply = await response.json().catch(() => null);
  if (response.status === 401 || response.status === 403) {
    throw new UploadError(502, 'Spark on Azure denied access. Check the service token.');
  }
  if (response.status === 413) throw new UploadError(413, 'This operation exceeds the Azure Spark request limit.');
  if (response.status === 503) throw new UploadError(503, 'Spark on Azure is starting or busy. Try again shortly.');
  if (!response.ok || !reply?.result || !['azure-container-app', 'azure-vm-cluster'].includes(reply.location)) {
    throw new UploadError(502, reply?.reason || 'Spark on Azure could not complete this operation.');
  }
  return reply.result;
}

export async function closeSpark() {
  if (use_local_test_engine()) {
    const local = await import('./local-spark-client.js');
    local.closeSpark();
  }
}

'use client';

import { useEffect, useState } from 'react';
import DatasetPreview from '../components/dataset-preview';
import IntakeForm from '../components/intake-form';
import { hasPendingJobs, job_activity_event, openSavedDataset } from '../services/datasets';

function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
        <path d="m1 23 17 8 17-8v5l-17 8-17-8Zm0-9 17 8 17-8v5l-17 8-17-8Z" fill="currentColor" />
        <path d="m1 9 17-8 17 8-17 8Z" fill="var(--lime)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      Parallel
    </div>
  );
}

function JobTime({ value }) {
  return value ? <time dateTime={value}>{new Date(value).toLocaleString()}</time> : '—';
}

function JobHistory() {
  const [jobs, set_jobs] = useState(null);
  const [error, set_error] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let request_number = 0;

    async function refresh_history() {
      clearTimeout(timer);
      const current = ++request_number;
      const jobs = await fetch('/api/jobs', { signal: controller.signal })
        .then(response => response.ok ? response.json() : null)
        .then(body => body?.jobs)
        .catch(() => null);
      if (controller.signal.aborted || current !== request_number) return;
      const running = jobs?.some(job => job.status === 'running');
      if (jobs) set_jobs(jobs);
      set_error(jobs ? '' : 'The app could not load job history.');
      if (running || hasPendingJobs()) timer = setTimeout(refresh_history, 1000);
    }

    window.addEventListener(job_activity_event, refresh_history);
    refresh_history();
    return () => {
      window.removeEventListener(job_activity_event, refresh_history);
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <section className="surface job-history" aria-labelledby="job-history-heading">
      <div className="preview-table-heading">
        <h2 id="job-history-heading">Job history</h2>
      </div>
      {error && <p className="form-error operation-message" role="alert">{error}</p>}
      {jobs?.length === 0 && !error && <p className="table-hint">No jobs submitted yet.</p>}
      {jobs?.length > 0 && (
        <div className="table-scroll" role="region" aria-label="Spark jobs" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Operation</th><th scope="col">Dataset</th><th scope="col">Status</th>
                <th scope="col">Started</th><th scope="col">Finished</th><th scope="col">Error</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map(job => (
                <tr key={job.id}>
                  <td>{job.operation}</td>
                  <td>{job.filename}</td>
                  <td className="job-status">{job.status}</td>
                  <td><JobTime value={job.startedAt} /></td>
                  <td><JobTime value={job.completedAt} /></td>
                  <td>{job.error || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function show_successful_import_url(dataset_id) {
  const url = new URL(window.location.href);
  
  url.searchParams.set('dataset', dataset_id);

  window.history.replaceState(null, '', url);
}


export default function ProcessingPage() {
  const [dataset, set_dataset] = useState(null);

  const [opening, set_opening] = useState(false);
  const [open_error, set_open_error] = useState('');

  useEffect(() => {
    const dataset_id = new URLSearchParams(window.location.search).get('dataset');

    if (!dataset_id) return;
    let ignore = false;
    set_opening(true);

    openSavedDataset(dataset_id).then(({ original, prepared }) => {
      if (!ignore) set_dataset({ ...original, id: 1, initialPrepared: prepared });
    }).catch(error => {
      if (!ignore) set_open_error(error.message);
    }).finally(() => {
      if (!ignore) set_opening(false);
    });
    return () => {
      ignore = true;
    };
  }, []);

  function show_imported_dataset(imported) {
    set_open_error('');
    const id = dataset ? dataset.id + 1 : 1;
    set_dataset({ ...imported, id });
    show_successful_import_url(imported.datasetId);
  }

  return (
    <>
      <header className="masthead">
        <div className="workspace topbar"><Brand /></div>
      </header>
      <main className="workspace">
        <div className="workspace-heading">
          <h1>Cloud-Based Parallel Data Processing</h1>
        </div>
        <IntakeForm onImport={show_imported_dataset} opening={opening} />
        {opening && <p className="spark-status" role="status">Opening saved dataset…</p>}
        {open_error && <p className="form-error" role="alert">{open_error}</p>}
        {dataset && <DatasetPreview key={dataset.id} dataset={dataset} onDatasetId={show_successful_import_url} />}
        <JobHistory />
      </main>
    </>
  );
}

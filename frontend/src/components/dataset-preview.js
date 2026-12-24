import { useEffect, useRef, useState } from 'react';
import { createPreviewReader } from '@backend/processing/records.js';
import DatasetOperations from './dataset-operations';
import RowPagination from './row-pagination';

const format_number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8 });
const format_count = new Intl.NumberFormat('en-US');

function download_profile(profile, filename, prepared) {
  const json = JSON.stringify(profile, null, 2) + '\n';
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const name = filename.replace(/\.(csv|json)$/i, '');
  link.href = url;
  link.download = name + (prepared ? '-prepared-profile.json' : '-profile.json');
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before releasing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function NumericMetricCell({ value }) {
  if (value == null) {
    return <td>–</td>;
  }
  return <td title={String(value)}>{format_number.format(value)}</td>;
}

function Profile({ profile, filename, prepared }) {
  const { rowCount: row_count, columnCount: column_count, missingValueCount: missing_value_count, columns } = profile;

  return (
    <section className="surface profile" aria-labelledby="profile-heading">
      <div className="profile-heading">
        <div>
          <h2 id="profile-heading">Data profile</h2>
          <p className="dataset-name">{filename}{prepared && ' · Prepared data'}</p>
        </div>
        <button className="quiet-button" type="button" onClick={() => download_profile(profile, filename, prepared)}>
          Download JSON
        </button>
      </div>
      <dl className="import-summary" aria-label="Dataset summary">
        <div><dt>Rows</dt><dd>{format_count.format(row_count)}</dd></div>
        <div><dt>Columns</dt><dd>{format_count.format(column_count)}</dd></div>
        <div><dt>Missing values</dt><dd>{format_count.format(missing_value_count)}</dd></div>
      </dl>
      {columns.length === 0 ? <p className="no-columns">There are no columns to summarize.</p> : (
        <div className="table-scroll" role="region" aria-label="Column statistics" tabIndex={0}>
          <table aria-labelledby="profile-heading">
            <thead>
              <tr>{['Column', 'Type', 'Missing', 'Min', 'Max', 'Mean'].map(label => (
                <th scope="col" key={label}>{label}</th>
              ))}</tr>
            </thead>
            <tbody>
              {columns.map(column => (
                <tr key={column.name}>
                  <th scope="row" title={column.name}>{column.name || '(unnamed)'}</th>
                  <td><span className="column-type">{column.type}</span></td>
                  <td>{format_count.format(column.missing)}</td>
                  <NumericMetricCell value={column.min} />
                  <NumericMetricCell value={column.max} />
                  <NumericMetricCell value={column.mean} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const preview_unavailable = 'The imported rows could not be read. Try importing the file again.';

function ImportedRows({ file, columns, rowCount: row_count, prepared }) {
  const page_reader = useRef(null);
  const [page, set_page] = useState(null);
  const [error, set_error] = useState('');
  const title = prepared ? 'Prepared rows' : 'Imported rows';

  useEffect(() => {
    let active = true;
    set_page(null);
    set_error('');
    if (row_count === 0) return;

    file.text().then(text => {
      if (!active) return;
      const format = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
      const read = createPreviewReader(format, text, columns.map(column => column.name));
      page_reader.current = read;
      set_page({ start: 0, rows: read(0) });
    }).catch(() => {
      if (active) set_error(preview_unavailable);
    });
    return () => {
      active = false;
      page_reader.current = null;
    };
  }, [file, columns, row_count]);

  function show_page(start) {
    if (!page_reader.current) return;
    set_page({ start, rows: page_reader.current(start) });
    set_error('');
  }

  return (
    <section className="surface imported-rows" aria-labelledby="imported-rows-heading">
      <div className="preview-table-heading"><h2 id="imported-rows-heading">{title}</h2></div>
      {row_count === 0 && <p className="no-columns">{prepared ? 'Cleaning removed every row. Change the cleaning rules or return to the original.' : 'This file contains no data rows.'}</p>}
      {!error && row_count > 0 && !page && <p className="no-columns" role="status">Reading rows…</p>}
      {error && <p className="form-error operation-message" role="alert">{error}</p>}
      {page && (
        <>
          <div className="table-scroll" role="region" aria-label={prepared ? 'Prepared row values' : 'Imported row values'} tabIndex={0}>
            <table aria-labelledby="imported-rows-heading">
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  {columns.map(({ name }) => <th key={name} scope="col" title={name}>{name || '(unnamed)'}</th>)}
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row, index) => {
                  const row_number = page.start + index + 1;
                  return (
                    <tr key={row_number}>
                      <th scope="row">{format_count.format(row_number)}</th>
                      {row.map((value, column) => (
                        <td key={columns[column].name} title={value === null ? undefined : String(value)}>
                          {value === null ? 'Missing' : String(value)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <RowPagination start={page.start} total={row_count} onPage={show_page}
            label={title + ' pagination'} />
        </>
      )}
    </section>
  );
}

export default function DatasetPreview({ dataset, onDatasetId }) {
  const [prepared, set_prepared] = useState(dataset.initialPrepared ?? null);
  const active = prepared ?? dataset;

  function update_prepared(next) {
    set_prepared(next);
    onDatasetId(next?.datasetId ?? dataset.datasetId);
  }

  return (
    <div className="dataset-preview">
      <Profile profile={active.profile} filename={active.filename} prepared={!!prepared} />
      {active.profile.cluster && (
        <p className="spark-status">
          Spark cluster: {active.profile.cluster.workerCount} registered workers · {active.profile.cluster.cores} cores
        </p>
      )}
      <ImportedRows key={prepared ? 'prepared' : 'original'} file={active.file} columns={active.profile.columns} rowCount={active.profile.rowCount}
        prepared={!!prepared} />
      <DatasetOperations dataset={active} original={dataset} onPrepared={update_prepared} />
    </div>
  );
}

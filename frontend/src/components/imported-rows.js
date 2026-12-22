import { useEffect, useRef, useState } from 'react';
import RowPagination from './row-pagination';

const count = new Intl.NumberFormat('en-US');
const preview_unavailable = 'The imported rows could not be read. Try importing the file again.';

export default function ImportedRows({ file, columns, rowCount: row_count }) {
  const page_reader = useRef(null);
  const [page, set_page] = useState(null);
  const [reader_status, set_reader_status] = useState('reading');
  const is_reading = reader_status === 'reading';
  const [error, set_error] = useState('');

  useEffect(() => {
    if (row_count === 0) {
      return;
    }

    let reader;

    function stop_reader() {
      reader?.terminate();
      page_reader.current = null;
    }

    function show_preview_error() {
      stop_reader();
      set_error(preview_unavailable);
      set_reader_status('unavailable');
    }

    try {
      reader = new Worker(new URL('../services/imported-rows.worker.js', import.meta.url), { type: 'module' });
      page_reader.current = reader;
      reader.onmessage = ({ data: { start, rows, error, opening_file } }) => {
        if (error && opening_file) {
          show_preview_error();
          return;
        }
        if (error) {
          // Keep the last successful page visible so Previous or Next can retry.
          set_error('This page could not be read. Try opening it again.');
        } else {
          set_page({ start, rows });
        }
        set_reader_status('ready');
      };
      reader.onerror = show_preview_error;
      reader.onmessageerror = show_preview_error;
      reader.postMessage({ file, names: columns.map(column => column.name), start: 0 });
    } catch {
      show_preview_error();
    }

    return stop_reader;
  }, [file, columns, row_count]);

  function show_page(start) {
    if (is_reading || page_reader.current == null) return;

    set_error('');
    try {
      set_reader_status('reading');
      page_reader.current.postMessage({ start });
    } catch {
      page_reader.current.terminate();
      page_reader.current = null;
      set_reader_status('unavailable');
      set_error(preview_unavailable);
    }
  }

  return (
    <section className="surface imported-rows" aria-labelledby="imported-rows-heading">
      <div className="preview-table-heading"><h2 id="imported-rows-heading">Imported rows</h2></div>
      {row_count === 0 && <p className="no-columns">This file contains no data rows.</p>}
      {is_reading && row_count > 0 && !page && <p className="no-columns" role="status">Reading rows…</p>}
      {error && <p className="form-error operation-message" role="alert">{error}</p>}
      {page && (
        <>
          <div className="table-scroll" role="region" aria-label="Imported row values" tabIndex={0} aria-busy={is_reading}>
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
                      <th scope="row">{count.format(row_number)}</th>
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
            label="Imported rows pagination" busy={reader_status !== 'ready'} />
        </>
      )}
    </section>
  );
}

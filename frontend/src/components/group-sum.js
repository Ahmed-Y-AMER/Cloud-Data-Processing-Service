import { useEffect, useRef, useState } from 'react';
import { downloadGroupSum, requestGroupSum } from '../services/group-sum';
import { Icon } from './icons';
import RowPagination from './row-pagination';
import { ROW_PREVIEW_LIMIT } from '@backend/processing/preview.js';

const group_types = new Set(['text', 'number', 'boolean']);
const format_count = new Intl.NumberFormat('en-US');
const format_total = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15 });

function ColumnSelect({ id, label, options, value, onChange: on_change, disabled }) {
  return (
    <div>
      <label className="input-label" htmlFor={id}>{label}</label>
      <select id={id} required value={value} onChange={event => on_change(event.target.value)} disabled={disabled}>
        <option value="">Choose a column</option>
        {options.map((name, index) => (
          <option key={name} value={index}>{name || '(unnamed)'}</option>
        ))}
      </select>
    </div>
  );
}

function GroupResults({ result, dataset }) {
  const [start, set_start] = useState(0);
  const { groups, groupBy: group_by, sumColumn: sum_column, rowCount: row_count } = result;

  return (
    <div className="operation-results" aria-labelledby="group-results-title">
      <div className="preview-table-heading">
        <div>
          <h3 id="group-results-title">Group totals</h3>
          <p>{format_count.format(groups.length)} {groups.length === 1 ? 'group' : 'groups'} · {format_count.format(row_count)} {row_count === 1 ? 'row' : 'rows'}</p>
        </div>
        <button type="button" className="quiet-button operation-export" onClick={() => downloadGroupSum(result, dataset.filename)}>
          <Icon name="download" size={15} />Download CSV
        </button>
      </div>
      <div className="table-scroll" role="region" aria-label="Group totals table" tabIndex={0}>
        <table aria-labelledby="group-results-title">
          <thead>
            <tr>
              <th scope="col">{group_by || 'Group'}</th>
              <th scope="col">Total {sum_column}</th>
              <th scope="col">Rows</th>
              <th scope="col">Values summed</th>
            </tr>
          </thead>
          <tbody>
            {groups.slice(start, start + ROW_PREVIEW_LIMIT).map(({ key, total, rows, values }) => (
              <tr key={JSON.stringify(key)}>
                <th scope="row" data-missing={key === null || undefined} title={key === null ? undefined : String(key)}>
                  {key === null ? '(Missing)' : String(key)}
                </th>
                <td title={total === null ? undefined : String(total)}>{total === null ? '–' : format_total.format(total)}</td>
                <td>{format_count.format(rows)}</td>
                <td>{format_count.format(values)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <RowPagination start={start} total={groups.length} onPage={set_start} label="Group totals pagination" />
    </div>
  );
}

export default function GroupSum({ dataset }) {
  const [group_index, set_group_index] = useState('');
  const [sum_index, set_sum_index] = useState('');
  const [pending, set_pending] = useState(false);
  const [error, set_error] = useState('');
  const [result, set_result] = useState(null);
  const request = useRef(null);
  const { columns, rowCount: row_count } = dataset.profile;
  const group_columns = [];
  const sum_columns = [];
  for (const column of columns) {
    if (group_types.has(column.type)) {
      group_columns.push(column.name);
    }
    if (column.type === 'number') {
      sum_columns.push(column.name);
    }
  }

  const columns_selected = group_index !== '' && sum_index !== '';

  useEffect(() => () => request.current?.abort(), []);

  function change_column(set_value, value) {
    set_value(value);
    set_error('');
    set_result(null);
  }

  async function calculate_totals(event) {
    event.preventDefault();
    if (request.current || !columns_selected) return;
    set_pending(true);
    set_error('');
    set_result(null);
    const controller = new AbortController();
    request.current = controller;

    try {
      const totals = await requestGroupSum(dataset.file, group_columns[group_index], sum_columns[sum_index], controller.signal);
      if (!controller.signal.aborted) {
        set_result(totals);
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        set_error(failure instanceof Error && failure.message ? failure.message : 'The totals could not be calculated. Try again.');
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        set_pending(false);
      }
    }
  }

  let status_message = '';
  if (pending) {
    status_message = 'Calculating group totals.';
  } else if (result != null) {
    status_message = 'Group totals are ready.';
  }

  return (
    <section id="group-sum" className="surface group-sum" aria-labelledby="group-sum-heading">
      <div className="preview-table-heading">
        <h2 id="group-sum-heading">Group and sum</h2>
        <p>Calculate totals using all {format_count.format(row_count)} {row_count === 1 ? 'row' : 'rows'} in the current input.</p>
      </div>
      {row_count > 0 && group_columns.length > 0 && sum_columns.length > 0 ? (
        <form className="operation-form" onSubmit={calculate_totals} aria-busy={pending}>
          <ColumnSelect id="group-column" label="Group by" options={group_columns} value={group_index}
            onChange={value => change_column(set_group_index, value)} disabled={pending} />
          <ColumnSelect id="sum-column" label="Column to sum" options={sum_columns} value={sum_index}
            onChange={value => change_column(set_sum_index, value)} disabled={pending} />
          <button type="submit" className="submit-button" disabled={pending || !columns_selected}>
            {pending ? 'Calculating…' : 'Calculate totals'}
          </button>
        </form>
      ) : <p className="no-columns">This operation needs at least one data row and one numeric column.</p>}
      {error && <p className="form-error operation-message" role="alert">{error}</p>}
      <p className="visually-hidden" role="status">
        {status_message}
      </p>
      {result && <GroupResults result={result} dataset={dataset} />}
    </section>
  );
}

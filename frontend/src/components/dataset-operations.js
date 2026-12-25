import { useEffect, useRef, useState } from 'react';
import GroupSum from './group-sum';
import OperationResults, { ExecutionDetails } from './operation-results';
import { prepareDataset } from '@backend/processing/operation-output.js';
import { requestOperation } from '../services/datasets';

const operations = [
  ['group', 'Group and sum'],
  ['filter', 'Filter rows'],
  ['sort', 'Sort rows'],
  ['stats', 'Statistics and distribution'],
  ['regression', 'Linear regression'],
  ['clustering', 'K-means clustering'],
];
const titles = new Map([['clean', 'Prepare data'], ...operations]);
const button_labels = {
  filter: 'Apply filter', sort: 'Sort rows', clean: 'Clean rows',
  stats: 'Calculate statistics', regression: 'Train linear regression',
  clustering: 'Run K-means clustering',
};
const scalar_types = new Set(['number', 'text', 'boolean']);
const operators = {
  number: [['eq', 'Equals'], ['gt', 'Greater than'], ['lt', 'Less than']],
  text: [['eq', 'Equals'], ['contains', 'Contains']],
  boolean: [['eq', 'Equals']],
};

function ColumnField({ name, label, columns, value, onChange }) {
  return (
    <div>
      <label className="input-label" htmlFor={'op-' + name}>{label}</label>
      <select id={'op-' + name} name={name} required value={value} defaultValue={value === undefined ? '' : undefined}
        onChange={onChange}>
        <option value="">Choose a column</option>
        {columns.map(({ name, index }) => <option key={index} value={index}>{name || '(unnamed)'}</option>)}
      </select>
    </div>
  );
}

function FilterFields({ columns, type, selected_column, operator, onColumn: on_column, onOperator: on_operator }) {
  return (
    <>
      <ColumnField name="column" label="Filter column" columns={columns} value={selected_column} onChange={on_column} />
      <div>
        <label className="input-label" htmlFor="op-condition">Condition</label>
        <select id="op-condition" name="condition" value={operator} onChange={on_operator}>
          {(operators[type] ?? operators.text).map(([name, label]) => <option key={name} value={name}>{label}</option>)}
          <option value="missing">Is missing</option>
        </select>
      </div>
      {operator !== 'missing' && (
        <div>
          <label className="input-label" htmlFor="op-value">Value</label>
          {type === 'boolean'
            ? <select id="op-value" name="value" defaultValue="true"><option value="true">True</option><option value="false">False</option></select>
            : <input key={type} className="operation-input" id="op-value" name="value" required
                type={type === 'number' ? 'number' : 'text'} step={type === 'number' ? 'any' : undefined} />}
        </div>
      )}
    </>
  );
}

function operation_from_form(kind, form, columns, operator, type) {
  // Use the original profile index so filtered lists can still select an unnamed column.
  const column_index = form.get('column');
  const column = column_index ? columns[Number(column_index)]?.name : undefined;
  switch (kind) {
    case 'filter': {
      let value = form.get('value');
      if (operator === 'missing') {
        value = null;
      } else if (type === 'number') {
        value = Number(value);
      } else if (type === 'boolean') {
        value = value === 'true';
      }

      return { kind, column, operator, value };
    }
    case 'sort': return { kind, column, direction: form.get('direction') };
    case 'clean': return { kind, dropMissing: form.has('dropMissing'), deduplicate: form.has('deduplicate') };
    case 'stats': return { kind, column };
    case 'regression': {
      return {
        kind,
        target: form.get('target'),
        features: form.getAll('feature'),
      };
    }
    case 'clustering':
      return {
        kind,
        k: Number(form.get('k')),
        features: form.getAll('feature'),
      };
  }
}

function TableOperation({ kind, dataset, onPrepared }) {
  const [selected_column, set_selected_column] = useState('');
  const [target_column, set_target_column] = useState('');
  const [operator, set_operator] = useState('eq');
  const [pending, set_pending] = useState(false);
  const [error, set_error] = useState('');
  const [result, set_result] = useState(null);
  const request = useRef(null);
  const { columns, rowCount: row_count } = dataset.profile;
  const scalar_columns = [];
  const numeric_columns = [];
  for (let index = 0; index < columns.length; index++) {
    const column = { ...columns[index], index };
    if (scalar_types.has(column.type)) {
      scalar_columns.push(column);
    }
    if (column.type === 'number') {
      numeric_columns.push(column);
    }
  }

  const type = selected_column === '' ? 'text' : columns[Number(selected_column)].type;
  const has_required_columns = kind === 'clean'
    ? true
    : kind === 'stats'
      ? numeric_columns.length > 0
      : kind === 'regression'
        ? numeric_columns.length >= 2
        : kind === 'clustering'
          ? numeric_columns.length >= 1
        : scalar_columns.length > 0;

  // Switching operations unmounts this form. Ignore responses from the old selection.
  useEffect(() => () => request.current?.abort(), []);

  async function run_operation(event) {
    event.preventDefault();
    if (request.current) return;
    const operation = operation_from_form(kind, new FormData(event.currentTarget), columns, operator, type);
    set_error('');
    set_result(null);
    if (kind === 'clean' && !operation.deduplicate && !operation.dropMissing) {
      set_error('Choose at least one cleaning rule.');
      return;
    }
    if (kind === 'regression' && (!operation.target || operation.features.length === 0)) {
      set_error('Choose a numeric target and at least one numeric feature.');
      return;
    }
    if (kind === 'clustering' && operation.features.length === 0) {
      set_error('Choose at least one numeric feature to cluster.');
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    set_pending(true);
    const result = await requestOperation(dataset.datasetId ?? dataset.file, operation, controller.signal).catch(error => {
      if (!controller.signal.aborted) set_error(error.message);
      return null;
    });
    request.current = null;
    if (controller.signal.aborted) return;
    set_pending(false);
    if (!result) return;
    if (kind === 'clean') {
      const prepared = prepareDataset(result, dataset.filename);
      onPrepared({ ...prepared, datasetId: result.datasetId, result });
    } else {
      set_result(result);
    }
  }

  let status_message = '';
  if (pending) {
    status_message = 'Running operation.';
  } else if (result != null) {
    status_message = 'Results are ready.';
  }

  return (
    <section className="surface table-operation" aria-labelledby="operation-form-heading">
      <div className="preview-table-heading">
        <h3 id="operation-form-heading">{titles.get(kind)}</h3>
        {kind === 'clean' && <p>Cleaning starts from the original file. The result becomes the input for every operation.</p>}
      </div>
      {row_count > 0 && has_required_columns ? (
        <form onSubmit={run_operation} aria-busy={pending} onChange={() => {
          set_result(null);
          set_error('');
        }}>
          <fieldset className="operation-form" disabled={pending}>
            {kind === 'filter' && (
              <FilterFields columns={scalar_columns} selected_column={selected_column} type={type} operator={operator}
                onColumn={event => {
                  set_selected_column(event.target.value);
                  set_operator('eq');
                }}
                onOperator={event => set_operator(event.target.value)} />
            )}
            {kind === 'sort' && (
              <>
                <ColumnField name="column" label="Sort by" columns={scalar_columns} />
                <div>
                  <label className="input-label" htmlFor="op-direction">Direction</label>
                  <select id="op-direction" name="direction"><option value="asc">Ascending</option><option value="desc">Descending</option></select>
                </div>
              </>
            )}
            {kind === 'regression' && (
              <>
                <div>
                  <label className="input-label" htmlFor="op-target">Target column</label>
                  <select id="op-target" name="target" required value={target_column}
                    onChange={event => set_target_column(event.target.value)}>
                    <option value="">Choose a numeric target</option>
                    {numeric_columns.map(({ name, index }) => (
                      <option key={index} value={name}>{name || '(unnamed)'}</option>
                    ))}
                  </select>
                </div>
                <fieldset className="operation-checks">
                  <legend className="input-label">Feature columns</legend>
                  {numeric_columns.filter(column => column.name !== target_column).map(({ name, index }) => (
                    <label key={index}>
                      <input type="checkbox" name="feature" value={name} /> {name || '(unnamed)'}
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            {kind === 'clustering' && (
              <>
                <div>
                  <label className="input-label" htmlFor="op-k">Number of clusters</label>
                  <input className="operation-input" id="op-k" name="k" type="number"
                    min="2" max="10" step="1" defaultValue="3" required />
                </div>
                <p>Numeric features are standardized before clustering so larger units do not dominate.</p>
                <fieldset className="operation-checks">
                  <legend className="input-label">Feature columns</legend>
                  {numeric_columns.map(({ name, index }) => (
                    <label key={index}>
                      <input type="checkbox" name="feature" value={name} /> {name || '(unnamed)'}
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            {kind === 'clean' && (
              <div className="operation-checks">
                <label><input type="checkbox" name="deduplicate" defaultChecked /> Remove duplicate rows</label>
                <label><input type="checkbox" name="dropMissing" /> Remove rows with missing values</label>
              </div>
            )}
            {kind === 'stats' && <ColumnField name="column" label="Numeric column" columns={numeric_columns} />}
            <button type="submit" className="submit-button">{button_labels[kind]}</button>
          </fieldset>
        </form>
      ) : <p className="no-columns">This operation needs data rows and suitable columns.</p>}
      {error && <p className="form-error operation-message" role="alert">{error}</p>}
      <p className={status_message ? 'spark-status operation-message' : 'visually-hidden'} role="status">{status_message}</p>
      {result && <OperationResults result={result} />}
    </section>
  );
}

const format_count = new Intl.NumberFormat('en-US');

export default function DatasetOperations({ dataset, original, onPrepared }) {
  const [operation_kind, select_operation] = useState('');
  const picker = useRef(null);
  const prepared = dataset !== original;

  function change_input(next) {
    onPrepared(next);
    select_operation('');
    picker.current?.focus({ preventScroll: true });
  }

  return (
    <div className="dataset-operations">
      {prepared && (
        <div className="prepared-input">
          <p role="status">
            <strong>Prepared data</strong>
            <span>{format_count.format(dataset.profile.rowCount)} of {format_count.format(original.profile.rowCount)} rows</span>
            {dataset.result && <ExecutionDetails result={dataset.result} />}
          </p>
          <button className="quiet-button" type="button" onClick={() => change_input(null)}>Return to original</button>
        </div>
      )}
      <div className="operation-picker">
        <label className="input-label" htmlFor="operation-type">Operation</label>
        <select id="operation-type" ref={picker} value={operation_kind} onChange={event => select_operation(event.currentTarget.value)}>
          <option value="">Choose a task</option>
          <optgroup label="Data preparation">
            <option value="clean">Prepare data</option>
          </optgroup>
          <optgroup label="Dataset operations">
            {operations.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </optgroup>
        </select>
      </div>
      {operation_kind === 'group'
        ? <GroupSum dataset={dataset} />
        : operation_kind && (
          <TableOperation key={operation_kind} kind={operation_kind}
            dataset={operation_kind === 'clean' ? original : dataset} onPrepared={change_input} />
        )}
    </div>
  );
}

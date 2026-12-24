import { useState } from 'react';
import { sendDataset } from '../services/datasets';

function check_selected_file(file) {
  if (!file) return '';

  if (!/\.(csv|json)$/i.test(file.name)) {
    return 'Choose a file ending in .csv or .json.';
  }
  if (file.size === 0) {
    return 'This file is empty. Choose a CSV or JSON file that contains data.';
  }
  return '';
}

export default function IntakeForm({ onImport, opening }) {
  const [selected_file, set_selected_file] = useState(null);
  const [is_importing, set_is_importing] = useState(false);
  const [upload_error, set_upload_error] = useState('');

  const selection_error = check_selected_file(selected_file);
  const error_message = selection_error || upload_error;
  const disabled = is_importing || opening;
  const can_import = selected_file !== null && !selection_error && !disabled;

  function select_dataset(event) {
    set_selected_file(event.currentTarget.files[0] ?? null);
    set_upload_error('');
  }

  async function import_dataset(event) {
    event.preventDefault();
    if (!can_import) return;

    set_is_importing(true);
    set_upload_error('');
    const result = await sendDataset(selected_file).catch(error => {
      set_upload_error(error.message || 'The import failed. Try again.');
      return null;
    });
    set_is_importing(false);
    if (result) {
      const { profile, datasetId } = result;
      onImport({ file: selected_file, filename: selected_file.name, profile, datasetId });
    }
  }

  return (
    <section className="surface submission" aria-labelledby="submission-heading">
      <div className="surface-heading">
        <h2 id="submission-heading">Upload dataset</h2>
      </div>
      <form onSubmit={import_dataset} aria-busy={disabled}>
        <label className="input-label" htmlFor="dataset-file">CSV or JSON file</label>
        <input
          id="dataset-file"
          type="file"
          accept=".csv,.json"
          required
          disabled={disabled}
          aria-invalid={selection_error ? true : undefined}
          aria-describedby={selection_error ? 'dataset-file-error' : undefined}
          onChange={select_dataset}
        />
        {error_message && <p id="dataset-file-error" className="form-error" role="alert">{error_message}</p>}
        <div className="form-footer">
          <button className="submit-button" type="submit" disabled={!can_import}>
            Import dataset
          </button>
        </div>
      </form>
      <p className="spark-status" role="status">
        {is_importing ? 'Spark on Azure is profiling your data.' : 'Processed with Apache Spark on Azure.'}
      </p>
    </section>
  );
}

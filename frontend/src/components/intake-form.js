import { useState } from 'react';
import { sendDataset } from '../services/datasets';

function check_selected_file(file) {
  if (!file) return '';

  // Check the filename and size here. The server validates the contents after upload.
  if (!/\.(csv|json)$/i.test(file.name)) {
    return 'Choose a file ending in .csv or .json.';
  }
  if (file.size === 0) {
    return 'This file is empty. Choose a CSV or JSON file that contains data.';
  }
  return '';
}

export default function IntakeForm({ onImport }) {
  const [selected_file, set_selected_file] = useState(null);
  const [is_importing, set_is_importing] = useState(false);
  const [upload_error, set_upload_error] = useState('');

  const selection_error = check_selected_file(selected_file);
  const error_message = selection_error || upload_error;
  const can_import = selected_file !== null && !selection_error && !is_importing;

  function select_dataset(event) {
    set_selected_file(event.currentTarget.files[0] ?? null);
    set_upload_error('');
  }

  async function import_dataset(event) {
    event.preventDefault();
    if (!can_import) return;

    set_is_importing(true);
    set_upload_error('');
    try {
      const profile = await sendDataset(selected_file);
      onImport(selected_file, profile);
    } catch (failure) {
      // Keep the selection so the user can retry a failed upload.
      set_upload_error(
        failure instanceof Error && failure.message.trim()
          ? failure.message
          : 'The import failed. Try again.'
      );
    } finally {
      set_is_importing(false);
    }
  }

  return (
    <section className="surface submission" aria-labelledby="submission-heading">
      <div className="surface-heading">
        <h2 id="submission-heading">Upload dataset</h2>
      </div>
      <form onSubmit={import_dataset} aria-busy={is_importing}>
        <label className="input-label" htmlFor="dataset-file">CSV or JSON file</label>
        <input
          id="dataset-file"
          type="file"
          accept=".csv,.json"
          required
          disabled={is_importing}
          aria-invalid={selection_error ? true : undefined}
          aria-describedby={selection_error ? 'dataset-file-error' : undefined}
          onChange={select_dataset}
        />
        {error_message && <p id="dataset-file-error" className="form-error" role="alert">{error_message}</p>}
        <div className="form-footer">
          <button className="submit-button" type="submit" disabled={!can_import}>
            {is_importing ? 'Importing…' : 'Import dataset'}
          </button>
        </div>
      </form>
      <p className="visually-hidden" role="status">{is_importing ? 'Importing dataset.' : ''}</p>
    </section>
  );
}

'use client';

import { useState } from 'react';
import DatasetPreview from '../components/dataset-preview';
import IntakeForm from '../components/intake-form';
import { Brand } from '../components/icons';

export default function ProcessingPage() {
  const [dataset, set_dataset] = useState(null);

  function show_imported_dataset(file, profile) {
    set_dataset(previous => {
      // Each import remounts the preview to reset its worker, pagination, and operation results.
      const dataset_id = (previous?.id ?? 0) + 1;
      return { id: dataset_id, file, filename: file.name, profile };
    });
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
        <IntakeForm onImport={show_imported_dataset} />
        {dataset && <DatasetPreview key={dataset.id} dataset={dataset} />}
      </main>
    </>
  );
}

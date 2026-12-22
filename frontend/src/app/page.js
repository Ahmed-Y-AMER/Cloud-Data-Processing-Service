'use client';

import { useState } from 'react';
import IntakeForm from '../components/intake-form';
import { Brand } from '../components/icons';

export default function ProcessingPage() {
  const [imported_filename, set_imported_filename] = useState('');

  function show_imported_dataset(file) {
    set_imported_filename(file.name);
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
        {imported_filename && <p className="dataset-name" role="status">Imported {imported_filename}.</p>}
      </main>
    </>
  );
}

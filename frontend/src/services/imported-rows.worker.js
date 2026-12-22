import { createPreviewReader } from '@backend/processing/preview.js';

// Keep the parsed JSON or CSV record index for subsequent page requests.
let read_page;

self.onmessage = async ({ data: { file, names, start } }) => {
  try {
    if (file != null) {
      const format = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
      const file_text = await file.text();
      read_page = createPreviewReader(format, file_text, names);
    }
    self.postMessage({ start, rows: read_page(start) });
  } catch {
    self.postMessage({ error: true, opening_file: file != null });
  }
};

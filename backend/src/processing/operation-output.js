function quote_cell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

// Preserve the original cell text when feeding cleaned rows into the next operation.
function prepared_csv_row(row) {
  return row.map(quote_cell).join(',') || '""';
}

export function prepareDataset({ format, fields, rows, profile }, filename) {
  const csv = format === 'csv';
  const contents = csv ? rows.map(prepared_csv_row).join('\n') : JSON.stringify(rows);
  const file = new File(csv ? [prepared_csv_row(fields), '\n', contents] : [contents], filename, {
    type: csv ? 'text/csv' : 'application/json',
  });

  return { file, filename, profile };
}

export function operationOutput(format, fields, rows) {
  return { format, fields, rows, resultCount: rows.length };
}

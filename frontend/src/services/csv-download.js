export function downloadCsv(contents, filename, suffix) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/\.(csv|json)$/i, '') + '-' + suffix + '.csv';
  link.click();

  // Give the browser time to start the download before releasing the blob URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

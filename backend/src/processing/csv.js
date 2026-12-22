import { UploadError } from '../validation/dataset.js';

// Index complete records before splitting. A quoted field can span several
// lines. The indexing pass skips allocating strings and arrays for the cells.
export function* csvRecords(text, offsets_only = false) {
  let index = 0;
  while (index < text.length) {
    if (text[index] === '\r' || text[index] === '\n') {
      index++;
      continue;
    }
    const record_start = index;
    const row = offsets_only ? null : [];
    while (true) {
      const field = index;
      if (text[index] === '"') {
        index++;
        while (true) {
          const quote = text.indexOf('"', index);
          if (quote === -1) {
            throw new UploadError(400, 'Close each quoted field in the CSV file.');
          }
          // A doubled quote belongs to the field, so keep looking for its closing quote.
          index = quote + 1;
          if (text[index] !== '"') {
            break;
          }
          index++;
        }
        if (index < text.length && !',\r\n'.includes(text[index])) {
          throw new UploadError(400, 'A closing CSV quote must be followed by a comma or the end of the row.');
        }
        row?.push(text.slice(field + 1, index - 1).replaceAll('""', '"'));
      } else {
        while (index < text.length && !',\r\n'.includes(text[index])) {
          if (text[index] === '"') {
            throw new UploadError(400, 'Enclose CSV fields containing quotes in double quotes.');
          }
          index++;
        }
        row?.push(text.slice(field, index));
      }
      if (text[index] !== ',') {
        break;
      }
      index++;
    }
    yield offsets_only ? record_start : row;
  }
}

export function csvHeader(text) {
  const header = csvRecords(text).next().value;
  const names = new Set();
  return header.map((field, index) => {
    const name = field.trim() || `column_${index + 1}`;
    if (names.has(name)) {
      throw new UploadError(400, 'Use a unique name for each CSV column.');
    }
    names.add(name);
    return name;
  });
}

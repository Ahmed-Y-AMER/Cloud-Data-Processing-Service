import { ROW_PREVIEW_LIMIT as PAGE_SIZE } from '@backend/processing/preview.js';

const count = new Intl.NumberFormat('en-US');

export default function RowPagination({ start, total, onPage, label, busy = false }) {
  if (total <= PAGE_SIZE) {
    return null;
  }
  // start is a zero-based offset. The announced range uses one-based row numbers.
  const end = Math.min(start + PAGE_SIZE, total);

  return (
    <div className="row-pagination" role="group" aria-label={label}>
      <span className="visually-hidden" role="status">{count.format(start + 1)}–{count.format(end)} of {count.format(total)}</span>
      <button type="button" className="quiet-button" disabled={busy || start === 0}
        onClick={() => onPage(start - PAGE_SIZE)}>Previous</button>
      <button type="button" className="quiet-button" disabled={busy || end === total}
        onClick={() => onPage(start + PAGE_SIZE)}>Next</button>
    </div>
  );
}

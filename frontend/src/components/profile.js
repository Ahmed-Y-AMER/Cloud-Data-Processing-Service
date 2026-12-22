const format_number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8 });
const format_count = new Intl.NumberFormat('en-US');

function NumericMetricCell({ value }) {
  if (value == null) {
    return <td>–</td>;
  }
  return <td title={String(value)}>{format_number.format(value)}</td>;
}

export default function Profile({ profile, filename }) {
  const { rowCount: row_count, columnCount: column_count, missingValueCount: missing_value_count, columns } = profile;

  return (
    <section className="surface profile" aria-labelledby="profile-heading">
      <div className="profile-heading">
        <h2 id="profile-heading">Data profile</h2>
        <p className="dataset-name">{filename}</p>
      </div>
      <dl className="import-summary" aria-label="Dataset summary">
        <div><dt>Rows</dt><dd>{format_count.format(row_count)}</dd></div>
        <div><dt>Columns</dt><dd>{format_count.format(column_count)}</dd></div>
        <div><dt>Missing values</dt><dd>{format_count.format(missing_value_count)}</dd></div>
      </dl>
      {columns.length === 0 ? <p className="no-columns">There are no columns to summarize.</p> : (
        <div className="table-scroll" role="region" aria-label="Column statistics" tabIndex={0}>
          <table aria-labelledby="profile-heading">
            <thead>
              <tr>{['Column', 'Type', 'Missing', 'Min', 'Max', 'Mean'].map(label => (
                <th scope="col" key={label}>{label}</th>
              ))}</tr>
            </thead>
            <tbody>
              {columns.map(column => (
                <tr key={column.name}>
                  <th scope="row" title={column.name}>{column.name || '(unnamed)'}</th>
                  <td><span className="column-type">{column.type}</span></td>
                  <td>{format_count.format(column.missing)}</td>
                  <NumericMetricCell value={column.min} />
                  <NumericMetricCell value={column.max} />
                  <NumericMetricCell value={column.mean} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import { useState } from 'react';
import { COLUMN_PREVIEW_LIMIT, formatPreviewRows, ROW_PREVIEW_LIMIT } from '@backend/processing/records.js';
import RowPagination from './row-pagination';

const count = new Intl.NumberFormat('en-US');
const decimal = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 9 });

export function ExecutionDetails({ result }) {
  const partitions = result.partitions.length;
  return (
    <span className="execution-details">
      Apache Spark · {partitions} {partitions === 1 ? 'partition' : 'partitions'} · {count.format(result.elapsedMs)} ms
      {result.cluster && <> · {result.cluster.workerCount} registered workers · {result.cluster.cores} cores</>}
    </span>
  );
}

function value_label(value) {
  if (value === null) {
    return '–';
  }
  if (typeof value !== 'number') {
    return String(value);
  }
  const magnitude = Math.abs(value);
  if (magnitude >= 1e9 || (magnitude > 0 && magnitude < 1e-5)) {
    return value.toExponential(5);
  }
  return decimal.format(value);
}

function StatsResults({ statistics }) {
  const { count: values, missing, min, max, mean, bins } = statistics;
  const summary_metrics = [['Values', values], ['Missing', missing], ['Minimum', min], ['Maximum', max], ['Mean', mean]];
  let largest_bin_count = 1;
  for (const bin of bins) {
    largest_bin_count = Math.max(largest_bin_count, bin.count);
  }

  return (
    <>
      <dl className="operation-metrics">
        {summary_metrics.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd title={value === null ? undefined : String(value)}>{value_label(value)}</dd></div>
        ))}
      </dl>
      {bins.length > 0 && (
        <div className="table-scroll" role="region" aria-label="Distribution" tabIndex={0}>
          <table className="distribution-table" aria-label="Distribution">
            <thead><tr><th scope="col">Range</th><th scope="col">Values</th><th scope="col">Distribution</th></tr></thead>
            <tbody>
              {bins.map(({ lower, upper, count: total }, index) => (
                <tr key={index}>
                  <th scope="row" title={lower + ' to ' + upper}>
                    {lower === upper ? value_label(lower) : value_label(lower) + ' to ' + value_label(upper)}
                  </th>
                  <td>{count.format(total)}</td>
                  <td><span className="meter" aria-hidden="true"><span style={{ width: total / largest_bin_count * 100 + '%' }} /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function RegressionResults({ result }) {
  const metrics = [
    ['RMSE', result.rmse],
    ['MAE', result.mae],
    ['R-squared', result.r2],
  ];
  return (
    <>
      <dl className="operation-metrics">
        {metrics.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value_label(value)}</dd></div>
        ))}
      </dl>
      {result.r2 === null && <p>R-squared is unavailable for this test split.</p>}
      <p>
        Target: <strong>{result.target}</strong>. Features: {result.features.join(', ') || 'None'}.
        {' '}Trained on {count.format(result.trainingCount)} rows and tested on {count.format(result.testCount)} rows.
        {' '}Intercept: {decimal.format(result.intercept)}.
      </p>
      <div className="table-scroll" role="region" aria-label="Regression coefficients" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Feature</th><th scope="col">Coefficient</th></tr></thead>
          <tbody>
            {result.features.map((name, index) => (
              <tr key={name}><th scope="row">{name}</th><td>{decimal.format(result.coefficients[index])}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.predictions.length > 0 && (
        <div className="table-scroll" role="region" aria-label="Regression predictions" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">Actual</th><th scope="col">Predicted</th></tr></thead>
            <tbody>
              {result.predictions.map((prediction, index) => (
                <tr key={index}>
                  <td>{decimal.format(prediction.actual)}</td>
                  <td>{decimal.format(prediction.predicted)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function ClusteringResults({ result }) {
  const metrics = [
    ['Clusters', result.k],
    ['Silhouette score', result.silhouette],
  ];
  return (
    <>
      <dl className="operation-metrics">
        {metrics.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value_label(value)}</dd></div>
        ))}
      </dl>
      {result.silhouette === null && <p>Silhouette score is unavailable for this result.</p>}
      <p>
        Clustered {count.format(result.validCount)} of {count.format(result.rowCount)} rows using {result.k} clusters.
        {' '}Features: {result.features.join(', ')}.
      </p>
      {result.validCount < result.rowCount && (
        <p>{count.format(result.rowCount - result.validCount)} rows with missing feature values were excluded.</p>
      )}
      <div className="table-scroll" role="region" aria-label="Cluster summaries" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Cluster</th>
              <th scope="col">Rows</th>
              {result.features.map(feature => <th scope="col" key={feature}>{feature} centroid</th>)}
            </tr>
          </thead>
          <tbody>
            {result.clusters.map(cluster => (
              <tr key={cluster.cluster}>
                <th scope="row">{cluster.cluster}</th>
                <td>{count.format(cluster.count)}</td>
                {cluster.centroid.map((value, index) => <td key={result.features[index]}>{value_label(value)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.assignments.length > 0 && (
        <div className="table-scroll" role="region" aria-label="Sample cluster assignments" tabIndex={0}>
          <table>
            <caption>First {result.assignments.length} row assignments</caption>
            <thead><tr><th scope="col">Dataset row</th><th scope="col">Cluster</th></tr></thead>
            <tbody>
              {result.assignments.map(({ rowNumber, cluster }) => (
                <tr key={rowNumber}><td>{count.format(rowNumber)}</td><td>{cluster}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function PreviewResultRows({ result }) {
  const [start, set_start] = useState(0);
  const columns = result.fields.slice(0, COLUMN_PREVIEW_LIMIT);
  if (result.resultCount === 0) {
    return <p className="no-columns">No rows in this result.</p>;
  }
  if (columns.length === 0) {
    return <p className="no-columns">These rows have no fields to display.</p>;
  }

  const page_rows = formatPreviewRows(result.format, result.rows.slice(start, start + ROW_PREVIEW_LIMIT), columns);
  return (
    <>
      <div className="table-scroll" role="region" aria-label="Result rows" tabIndex={0}>
        <table className="operation-data-table" aria-label="Result rows">
          <thead><tr>{columns.map(name => <th scope="col" key={name} title={name}>{name || '(unnamed)'}</th>)}</tr></thead>
          <tbody>
            {page_rows.map((row, index) => (
              <tr key={start + index}>
                {row.map((value, column) => (
                  <td key={column} title={value === null ? undefined : String(value)}>{value === null ? 'Missing' : String(value)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <RowPagination start={start} total={result.resultCount} onPage={set_start} label="Result rows pagination" />
    </>
  );
}

export default function OperationResults({ result }) {
  const stats = result.kind === 'stats';
  const regression = result.kind === 'regression';
  const clustering = result.kind === 'clustering';
  let title = 'Result preview';
  let overview;
  if (stats) {
    title = 'Statistics for ' + (result.column || '(unnamed)');
    overview = count.format(result.rowCount) + ' rows analyzed';
  } else if (regression) {
    title = 'Linear regression: ' + result.target;
    overview = count.format(result.rowCount) + ' rows analyzed';
  } else if (clustering) {
    title = 'K-means clustering';
    overview = count.format(result.validCount) + ' of ' + count.format(result.rowCount) + ' rows clustered';
  } else {
    overview = count.format(result.resultCount) + ' of ' + count.format(result.rowCount) + ' rows · ' + count.format(result.fields.length) + ' columns';
    if (result.fields.length > COLUMN_PREVIEW_LIMIT) {
      overview += ' · First ' + COLUMN_PREVIEW_LIMIT + ' columns';
    }
  }

  return (
    <div className="operation-results">
      <div className="preview-table-heading">
        <div>
          <h3>{title}</h3>
          <p>{overview} · <ExecutionDetails result={result} /></p>
        </div>
      </div>
      {stats
        ? <StatsResults statistics={result.statistics} />
        : regression
          ? <RegressionResults result={result} />
          : clustering
            ? <ClusteringResults result={result} />
          : <PreviewResultRows result={result} />}
    </div>
  );
}

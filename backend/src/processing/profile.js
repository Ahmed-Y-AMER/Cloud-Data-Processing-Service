import { runDatasetPartitions } from './partitions.js';
import { mergeSummaries } from './summary.js';

export async function profileDataset(format, value){
  const { header, rowCount: row_count, partials } = await runDatasetPartitions(format, value);
  const columns = mergeSummaries(header, partials, row_count);
  let missing_value_count = 0;
  for (const column of columns){
    missing_value_count += column.missing;
  }

  return {
    rowCount: row_count,
    columnCount: columns.length,
    missingValueCount: missing_value_count,
    columns,
  };
}

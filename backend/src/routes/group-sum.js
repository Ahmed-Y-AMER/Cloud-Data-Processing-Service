import { readDatasetOperation } from '../handlers/upload-form.js';
import { mergeGroupSums } from '../processing/group-sum.js';
import { runDatasetPartitions } from '../processing/partitions.js';
import { UploadError, validateDataset } from '../validation/dataset.js';

function select_group_columns(operation) {
  if (typeof operation.groupBy !== 'string' || typeof operation.sumColumn !== 'string') {
    throw new UploadError(400, 'Choose a group column and a column to sum.');
  }
  return { groupBy: operation.groupBy, sumColumn: operation.sumColumn };
}

export async function postGroupSum(request) {
  try {
    const { file, operation: options } = await readDatasetOperation(request);
    const operation = select_group_columns(options);
    const { format, value } = await validateDataset(file);
    const { header, rowCount: row_count, workers, partials } = await runDatasetPartitions(format, value, operation);
    if (row_count === 0) {
      throw new UploadError(400, 'Choose a dataset with at least one data row.');
    }

    // CSV fields are declared in the header. A JSON field may occur in just one partition.
    const has_group = header?.includes(operation.groupBy) ?? partials.some(partition => partition.hasGroup);
    const has_sum = header?.includes(operation.sumColumn) ?? partials.some(partition => partition.hasSum);
    if (!has_group || !has_sum) {
      throw new UploadError(400, 'The selected columns are missing from the file.');
    }

    const groups = mergeGroupSums(partials);
    return Response.json({ ...operation, rowCount: row_count, workers, groups });
  } catch (error) {
    if (error instanceof UploadError) {
      return Response.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Group and sum failed', error);
    return Response.json({ error: 'The processing service could not finish the group totals.' }, { status: 500 });
  }
}

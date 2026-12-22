import DatasetOperations from './dataset-operations';
import ImportedRows from './imported-rows';
import Profile from './profile';

export default function DatasetPreview({ dataset }) {
  const { file, filename, profile } = dataset;

  return (
    <div className="dataset-preview">
      <Profile profile={profile} filename={filename} />
      <ImportedRows file={file} columns={profile.columns} rowCount={profile.rowCount} />
      <DatasetOperations dataset={dataset} />
    </div>
  );
}

# Cloud-Based Parallel Data Processing Service

## Run locally

Install Node.js 22 or later, then run these commands from the project folder.

```sh
npm install
npm run dev
```

Open [the app](http://localhost:3000). Use `npm run build` and `npm start` to run a production build locally. Run the backend tests with `node --test`.

## Import and process data

Choose a UTF-8 CSV or JSON file and select **Import dataset**. The profile shows the row count, column count, and total missing-value count. For each column it shows its type, number of missing values, and minimum, maximum, and mean for numeric columns. The **Imported rows** table displays 10 rows per page. Use **Previous** and **Next** to browse longer files.

Under **Data preparation**, select **Prepare data** to remove duplicate rows, remove rows with missing values, or apply both rules. Missing values include absent fields, null values, and blank strings. The result shows the prepared row and column counts.

Under **Dataset operations**, choose **Group and sum**, **Filter rows**, **Sort rows**, or **Statistics and distribution**. Operations process the full uploaded file. Row and group results display 10 entries per page with **Previous** and **Next**. CSV downloads contain the full result, including all distribution ranges for statistics.

CSV needs a header and matching field counts on each row. JSON accepts an object or an array. An object counts as one row, and an array supplies one row per element.

## Local processing

The Next.js server splits records across up to four Node.js worker threads and merges their results. Uploaded files and results are processed in memory, so the practical dataset size depends on available memory and any limits imposed by the hosting environment. The app applies no fixed file-size or request-duration limit.

## API

| Endpoint | Input and output |
| --- | --- |
| `POST /api/datasets` | Accepts a multipart `file` and returns `201` with a `profile`. |
| `POST /api/operations/run` | Accepts a multipart `file` and JSON `operation` with kind `clean`, `filter`, `sort`, or `stats`. Returns result rows or numeric statistics and distribution. |
| `POST /api/operations/group-sum` | Accepts a multipart `file` and JSON `operation` with `groupBy` and `sumColumn`. Returns group totals. |

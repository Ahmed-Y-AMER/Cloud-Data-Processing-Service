# Cloud-Based Parallel Data Processing Service

## Run locally

Install Node.js 22 or later, then run these commands from the project folder.

```sh
npm install
npm run dev
```

Open [the app](http://localhost:3000). Use `npm run build` and `npm start` to run a production build locally. Run the backend tests with `node --test`.

## Import and profile data

Choose a UTF-8 CSV or JSON file and select **Import dataset**. The profile shows the row count, column count, and total missing-value count. For each column it shows its type, number of missing values, and minimum, maximum, and mean for numeric columns. The **Imported rows** table displays 10 rows per page. Use **Previous** and **Next** to browse longer files.

CSV needs a header and matching field counts on each row. JSON accepts an object or an array. An object counts as one row, and an array supplies one row per element.

## Local processing

The Next.js server splits records across up to four Node.js worker threads and merges their results. Uploaded files and results are processed in memory, so the practical dataset size depends on available memory and any limits imposed by the hosting environment. The app applies no fixed file-size or request-duration limit.

## API

| Endpoint | Input and output |
| --- | --- |
| `POST /api/datasets` | Accepts a multipart `file` and returns `201` with a `profile`. |

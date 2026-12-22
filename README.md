# Cloud-Based Parallel Data Processing Service

## Run locally

Install Node.js 22 or later, then run these commands from the project folder.

```sh
npm install
npm run dev
```

Open [the app](http://localhost:3000). Use `npm run build` and `npm start` to run a production build locally.

## Import a dataset

Choose a UTF-8 CSV or JSON file and select **Import dataset**. CSV needs a header and matching field counts on each row. JSON accepts an object or an array. Try the fixtures in [sample-datasets](sample-datasets/).

Send a multipart request with one `file` field to `POST /api/datasets`. A successful import returns HTTP 201 with the filename and format.

# Cloud Data Processing Service

Import a CSV or JSON file to inspect its data, clean rows, and run dataset operations from a web browser.

## Run the app locally

You need Node.js 22 or later, npm, and access to a configured Spark API. The web app runs on your computer; dataset processing is sent to the Spark service over HTTPS.

1. Open a terminal in the project folder (the folder containing `package.json`) and install the dependencies:

   ```sh
   npm ci
   ```

2. Create `frontend/.env.local` and add the Spark API address and token:

   ```dotenv
   DATA_SPARK_URL=https://spark-parallel-1e36ab65.eastus.cloudapp.azure.com
   DATA_SPARK_TOKEN=<your-spark-api-token>
   ```

   Use the API URL and token provided for your deployment. Keep the token private; do not add it to client-side variables or commit the file.

3. Start the app:

   ```sh
   npm run dev
   ```

4. Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

If you change `frontend/.env.local`, stop and restart the app for the changes to take effect.

## Import and work with a dataset

1. Choose a UTF-8 CSV or JSON file and select **Import dataset**. CSV files must have a header and the same number of fields in each row. A JSON object is treated as one row; a JSON array is treated as multiple rows.
2. Review the profile for row and column counts, missing values, inferred column types, and numeric summaries. Use **Download JSON** to save the profile.
3. To clean data, open **Prepare data** under **Data preparation**, choose whether to remove rows with missing values and/or duplicate rows, then select **Clean rows**. Cleaning starts from the original upload. Select **Return to original** to switch back.
4. Under **Dataset operations**, choose **Group and sum**, **Filter rows**, **Sort rows**, **Statistics and distribution**, **Linear regression**, or **K-means clustering**. For linear regression, select a numeric target and one or more numeric feature columns. For K-means, select numeric features and a cluster count from 2 to 10; features are standardized before clustering. Results include cluster sizes, centroids, a sample of row assignments, and a silhouette score. Results show the operation output, input partitions, and elapsed time.

The imported rows and tabular results are paginated. To try linear regression, import the synthetic [housing sample CSV](sample-datasets/small/housing-regression.csv), choose `price_kusd` as the target, and choose `area_sqft`, `bedrooms`, and `age_years` as features. To try clustering, use those same three numeric features and choose 3 clusters. For other operations, import the [sample orders CSV](sample-datasets/small/orders.csv).

## Saving datasets

Without Azure Blob Storage configured, the active dataset is kept in the current browser tab. To reopen saved datasets after a restart, the app needs an Azure Blob Storage connection configured by its administrator. The local job list is stored by the app on your computer.

## If something goes wrong

- **Spark service unavailable:** confirm `DATA_SPARK_URL` is the HTTPS base address of the Spark API and that its `/health` endpoint responds successfully.
- **Access denied:** confirm `DATA_SPARK_TOKEN` matches the token configured for that API.
- **Saved dataset won’t open:** saved-dataset links require Azure Blob Storage to be configured and available.

Keep API tokens private. If a token is exposed, replace it in both the Spark API configuration and `frontend/.env.local`.

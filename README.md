# Cloud-Based Parallel Data Processing Service

Import a CSV or JSON dataset to inspect its columns, clean rows, and run filters, sorts, group totals, and statistics. The Next.js backend validates uploads and sends the data needed for each operation to Apache Spark running on an Azure VM cluster. Azure Blob Storage is optional and lets you reopen saved datasets.

Clone or download this repository before starting. Run commands from the repository root, the directory containing `package.json`.

## Deploy distributed Spark through Azure Portal

The cluster consists of an Ubuntu master VM hosting the Spark master, processing API and HTTPS reverse proxy, and a Virtual Machine Scale Set hosting Spark workers. The web application sends processing requests to the master over HTTPS. Spark distributes tasks to the workers.

### Set up the Azure resources

1. Create a dedicated resource group, virtual network and subnet for the cluster. The example uses East US, `spark-vnet` (`10.40.0.0/16`) and `spark-subnet` (`10.40.0.0/24`).
2. Create an Ubuntu Server 24.04 LTS x64 master VM named `spark-master`. The example uses `Standard_D2_v4` (2 vCPUs, 8 GiB RAM), Standard SSD, a static private IP of `10.40.0.4`, a public IP with a DNS label, and SSH key authentication.
3. Create a Uniform Virtual Machine Scale Set named `spark-workers`, with the same Ubuntu image and VM size. Use manual scaling and start with one instance. Keep public inbound ports closed. Workers need outbound internet access for package installation; for a larger cluster, use a private worker subnet with a shared NAT Gateway instead of a public IP per worker.
4. Configure the master using Azure Portal **Run command**. Install Java 17, a Python virtual environment, PySpark 4.3.0 and PyArrow 27.0.0. Run the standalone Spark master as a system service at `spark://10.40.0.4:7077`, with its private status UI on port 8081.
5. Configure the worker scale set's **Custom data** to install the same Java/Python/Spark versions and start a persistent Spark worker service on boot. Each worker connects to `spark://10.40.0.4:7077` and advertises 2 cores and 4 GiB of Spark memory.
6. Install Flask 3.1.2 and Waitress 3.0.2 in the master's Python environment and deploy the project files `backend/spark/engine.py` and `backend/spark/cloud_service.py`. Run the API as a system service on the master, reachable through the HTTPS reverse proxy. Configure the service with these environment variables:

   ```dotenv
   DATA_SPARK_MASTER_URL=spark://10.40.0.4:7077
   DATA_SPARK_DRIVER_HOST=10.40.0.4
   DATA_SPARK_MASTER_STATUS_URL=http://10.40.0.4:8081/json/
   DATA_SPARK_WORKER_CORES=2
   DATA_SPARK_EXECUTOR_MEMORY=3g
   ```

   Generate a random service token and store it securely in a root-readable environment file as `DATA_SPARK_TOKEN`. Do not place credentials in VM custom data or Run Command logs. The API listens on port 8080; do not expose that port directly to the internet.
7. Configure Caddy from its official stable repository to serve the master's public DNS name over HTTPS and reverse proxy to the API on port 8080. Allow TCP ports 80 and 443 on the master's network security group. Keep Spark's RPC and status UI ports private. If SSH access is needed, restrict port 22 to the administrator's current public IP.
8. Verify that the worker is alive and the HTTPS `/health` endpoint returns `{"status":"ok"}`. Configure the same token and base HTTPS URL in the web application as described below.

The master, workers, disks, public IPs and optional NAT Gateway incur Azure charges. Make sure the regional and VM-family vCPU quotas can accommodate the requested worker count. Free Trial subscriptions cannot request quota increases.

### Change the actual worker count

Open **Virtual Machine Scale Sets → spark-workers → Scaling** in Azure Portal. Change the manual instance count and save. Scale only while no jobs are running, then allow the VMs to initialize and register with Spark.

From the master's **Run command → RunShellScript**, verify the live worker count:

```sh
curl -fsS http://10.40.0.4:8081/json/ | python3 -c 'import json,sys; print(sum(w["state"] == "ALIVE" for w in json.load(sys.stdin)["workers"]))'
```

The API checks the master before every job and recreates its Spark session when the registered worker IDs change. No web application code change is required when scaling. Worker counts describe registered worker VMs, not the number of partitions or proof that every node executed a task.

### Benchmark

After setting and verifying a worker count, run the cluster benchmark against the configured HTTPS endpoint, replacing 4 with the actual number of live workers:

```powershell
npm run benchmark:cluster -- 4
```

The benchmark checks the reported worker count and group totals, excludes an initial warm-up run and reports the median. Repeat with the same dataset and identical worker configurations to compare processing times. The local `npm run benchmark` command remains available for local Spark testing.

When the cluster is no longer needed, remove only its dedicated resources in Azure Portal to stop ongoing charges. Do not remove the dataset storage account or other application resources.

## Run the web app

Use Node.js 22 or later. Set the following variables in the Next.js server environment. For the included start command, you can put them in `frontend/.env.local`. Replace both example values with the settings for your Spark service.

```dotenv
DATA_SPARK_URL=https://your-spark-service.example.com
DATA_SPARK_TOKEN=replace-with-your-spark-service-token
```

Use the base HTTPS URL of the Spark service and the same token configured on the Spark master API. Keep the token on the server and leave the environment file out of version control.

From the repository root, install dependencies, build the app, and start the production build.

```sh
npm install
npm run build
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The included start command binds the web app to this address for single-user use. Before deploying the web app for multiple users, require sign-in and enforce access permissions for saved datasets, operations, and job history on the server.

The Next.js server stores job history as JSON files. Set `DATA_JOB_HISTORY_DIR` to a writable, persistent directory if the server's default data directory is temporary.

## Save datasets in Azure Blob Storage

With storage enabled, the backend saves each uploaded file and its profile in a blob container. The app adds the dataset ID to the URL so you can reopen the dataset after restarting the app. Cleaning saves a separate dataset and updates the URL. **Return to original** restores the original file and URL.

To connect using an Azure CLI sign-in, follow these steps.

1. Create an Azure storage account and a private blob container, such as `parallel-datasets`. Disable anonymous blob access for the storage account. [Create a storage account](https://learn.microsoft.com/en-us/azure/storage/common/storage-account-create) · [Manage anonymous access](https://learn.microsoft.com/en-us/azure/storage/blobs/storage-manage-access-to-resources)
2. In the container's **Access control (IAM)** settings, give the account that will run `az login` the **Storage Blob Data Contributor** role. Assign it at the container level. [Assign a blob data role](https://learn.microsoft.com/en-us/azure/storage/blobs/assign-azure-role-data-access)
3. Install the Azure CLI on the machine running the web app and sign in with that account. The backend uses the CLI sign-in to access the container when configured with a storage account name. [Install the Azure CLI](https://learn.microsoft.com/en-us/cli/azure/install-azure-cli)

   ```sh
   az login
   ```

4. Add the storage account and container names to the Next.js server environment and restart the app. Leave `DATA_AZURE_CONNECTION_STRING` unset to use the Azure CLI sign-in.

   ```dotenv
   DATA_AZURE_STORAGE_ACCOUNT=yourstorageaccount
   DATA_AZURE_CONTAINER=parallel-datasets
   ```

If your deployment uses a storage connection string, set `DATA_AZURE_CONNECTION_STRING` as a server-side secret and set `DATA_AZURE_CONTAINER` to the container name. The connection string takes precedence over the Azure CLI sign-in.

To use the app without saved datasets, leave `DATA_AZURE_STORAGE_ACCOUNT`, `DATA_AZURE_CONTAINER`, and `DATA_AZURE_CONNECTION_STRING` unset. The browser keeps the active file in the current tab and sends it with each operation. Spark on Azure still handles the processing.

## Import and process data

1. Choose a UTF-8 CSV or JSON file and select **Import dataset**. The profile shows row and column counts, missing values, column types, and the minimum, maximum, and mean of numeric columns. Select **Download JSON** to save the displayed profile.
2. To clean the data, open **Prepare data** under **Data preparation**, select one or both cleaning rules, and select **Clean rows**. Cleaning starts from the original upload and makes the cleaned dataset the active input. Absent fields, null values, and blank strings count as missing. Select **Return to original** to switch back.
3. Under **Dataset operations**, choose **Group and sum**, **Filter rows**, **Sort rows**, or **Statistics and distribution**. Each operation processes all rows in the active dataset. Results show the engine, input partitions, and elapsed processing time. The imported rows table and tabular results show 10 entries per page.

CSV files need a header and the same number of fields in every row. A JSON object counts as one row, and a JSON array provides one row per element. To try the workflow, import the bundled [small orders CSV](sample-datasets/small/orders.csv). The [sample dataset guide](sample-datasets/README.md) lists expected results.

## API

| Endpoint | Input and output |
| --- | --- |
| `POST /api/datasets` | Accepts one multipart `file`. Returns HTTP 201 with `profile`, `engine`, `elapsedMs`, and `datasetId` when storage is enabled. |
| `GET /api/datasets/{datasetId}` | Returns the saved profile and filename. Add `?part=file` to download the stored file. |
| `POST /api/operations/run` | Accepts a multipart `file` or `datasetId` and an `operation` field containing JSON with kind `clean`, `filter`, `sort`, or `stats`. Returns rows or numeric statistics and a distribution. |
| `POST /api/operations/group-sum` | Accepts a multipart `file` or `datasetId` and an `operation` field containing JSON with `groupBy` and `sumColumn`. Returns group totals. |
| `GET /api/jobs` | Returns job history from the Next.js server. |

Processing operations return `engine: "spark"`, input `partitions`, and `elapsedMs`. If you specify an `engine` in the operation, use `spark`. Import and processing requests return HTTP 503 if the Spark service is unconfigured.

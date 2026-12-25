"""Authenticated HTTP entry point for the local or standalone Spark service."""
import atexit
import hmac
import json
import os
from threading import Lock
from urllib.request import urlopen

from flask import Flask, Response, request
from waitress import serve

from engine import execute, make_session

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024
token = os.environ["DATA_SPARK_TOKEN"]
threads = int(os.environ.get("DATA_SPARK_THREADS", "2"))
job_lock = Lock()
spark = None
worker_ids = ()
master = os.environ.get("DATA_SPARK_MASTER_URL")


def cluster_workers():
    # The master UI is reachable only on the private network.
    status_url = os.environ.get("DATA_SPARK_MASTER_STATUS_URL", "http://127.0.0.1:8081/json/")
    with urlopen(status_url, timeout=5) as response:
        status = json.load(response)
    return [worker for worker in status["workers"] if worker["state"] == "ALIVE"]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/jobs")
def run_job():
    global spark, worker_ids
    authorization = request.headers.get("Authorization", "").encode("utf-8")
    if not hmac.compare_digest(authorization, ("Bearer " + token).encode("utf-8")):
        return {"error": "Unauthorized"}, 401

    job = request.get_json(silent=True)
    if not isinstance(job, dict) or not isinstance(job.get("records"), list) or not isinstance(job.get("options"), dict):
        return {"error": "Expected Spark job input"}, 400
    if not job_lock.acquire(blocking=False):
        return {"error": "Spark is busy"}, 503

    try:
        cluster = None
        if master:
            workers = cluster_workers()
            if not workers:
                return {"error": "No Spark workers have registered yet"}, 503
            ids = tuple(sorted(worker["id"] for worker in workers))
            cores = sum(worker["cores"] for worker in workers)
            cluster = {"workerCount": len(workers), "cores": cores}
            # Reconnect after scaling so the next job uses the new cluster capacity.
            if spark is not None and ids != worker_ids:
                atexit.unregister(spark.stop)
                spark.stop()
                spark = None
            worker_ids = ids
        if spark is None:
            spark = make_session(threads, cluster["cores"] if cluster else None)
            atexit.register(spark.stop)
        result = execute(spark, job["records"], job["options"])
        if cluster:
            result["cluster"] = cluster
        location = "azure-vm-cluster" if cluster else "azure-container-app"
        response = json.dumps({"result": result, "location": location}, allow_nan=False)
        return Response(response, mimetype="application/json")
    except Exception as error:
        # Keep uploaded data and tokens out of cloud logs.
        app.logger.error("Spark job failed (%s)", type(error).__name__)
        return {"error": "Spark job failed"}, 500
    finally:
        job_lock.release()


if __name__ == "__main__":
    if not token:
        raise RuntimeError("DATA_SPARK_TOKEN is required")
    serve(app, host="0.0.0.0", port=int(os.environ.get("PORT", "10000")),
      threads=3, max_request_body_size=app.config["MAX_CONTENT_LENGTH"])

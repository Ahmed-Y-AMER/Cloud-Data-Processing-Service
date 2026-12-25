"""Local Spark jobs for the dataset operation routes. One JSON request per line."""
import json
import math
import os
import shutil
import sys
import traceback
from pathlib import Path

import pyarrow as pa
from pyspark.sql import SparkSession, functions as F
from pyspark.ml.clustering import KMeans
from pyspark.ml.evaluation import ClusteringEvaluator, RegressionEvaluator
from pyspark.ml.feature import StandardScaler, VectorAssembler
from pyspark.ml.regression import LinearRegression


BATCH_ROWS = 8192


def make_session(threads=4, cluster_cores=None):
    # Some IDE runtimes set JAVA_HOME but omit the vector module required by Spark.
    java_home = os.environ.get("JAVA_HOME")
    javac = shutil.which("javac")
    if os.environ.get("DATA_SPARK_JAVA_HOME"):
        os.environ["JAVA_HOME"] = os.environ["DATA_SPARK_JAVA_HOME"]
    elif javac and (not java_home or not (Path(java_home) / "jmods/jdk.incubator.vector.jmod").exists()):
        os.environ["JAVA_HOME"] = str(Path(javac).resolve().parents[1])
    os.environ["PYSPARK_PYTHON"] = sys.executable
    master = os.environ.get("DATA_SPARK_MASTER_URL")
    host = os.environ["DATA_SPARK_DRIVER_HOST"] if master else "127.0.0.1"
    os.environ["SPARK_LOCAL_IP"] = host
    parallelism = cluster_cores if master else threads
    builder = (SparkSession.builder.master(master or f"local[{threads}]")
               .appName("Dataset operations")
               .config("spark.ui.enabled", "false")
               .config("spark.sql.execution.arrow.localRelationThreshold", "0")
               .config("spark.sql.execution.arrow.maxRecordsPerBatch", str(BATCH_ROWS))
               .config("spark.ui.showConsoleProgress", "false")
               .config("spark.driver.host", host)
               .config("spark.driver.bindAddress", host)
               .config("spark.sql.shuffle.partitions", str(parallelism)))

    if master:
        if not master.startswith("spark://") or not cluster_cores or cluster_cores < 1:
            raise ValueError("A standalone Spark master and registered worker cores are required")
        cores_per_worker = int(os.environ.get("DATA_SPARK_WORKER_CORES", "2"))
        builder = (builder.config("spark.executor.cores", str(cores_per_worker))
                   .config("spark.executor.memory", os.environ.get("DATA_SPARK_EXECUTOR_MEMORY", "3g"))
                   .config("spark.cores.max", str(cluster_cores))
                   .config("spark.default.parallelism", str(cluster_cores))
                   .config("spark.dynamicAllocation.enabled", "false")
                   .config("spark.scheduler.minRegisteredResourcesRatio", "1.0")
                   .config("spark.scheduler.maxRegisteredResourcesWaitingTime", "60s"))
    return builder.getOrCreate()


def frame_for(spark, records, options):
    kind = options["kind"]
    if kind == "clean":
        schema = {"idx": pa.int64(), "present": pa.int64(), "fingerprint": pa.string()}
    elif kind == "group":
        schema = {"idx": pa.int64(), "label": pa.string(), "amount": pa.float64()}
    elif kind == "stats":
        schema = {"amount": pa.float64()}
    elif kind == "regression":
        feature_count = len(options["features"])
        schema = {"idx": pa.int64(), "target": pa.float64()}
        for i in range(feature_count):
            schema[f"feature_{i}"] = pa.float64()
    elif kind == "clustering":
        schema = {"idx": pa.int64()}
        for i in range(len(options["features"])):
            schema[f"feature_{i}"] = pa.float64()
    else:
        target = options.get("value")
        data_type = pa.float64()
        if options.get("operator") == "missing" or isinstance(target, bool):
            data_type = pa.bool_()
        elif isinstance(target, str):
            data_type = pa.string()
        schema = {"idx": pa.int64(), "item": data_type}

    arrays = [pa.array((row[i] for row in records), type=dtype) for i, dtype in enumerate(schema.values())]
    table = pa.Table.from_arrays(arrays, names=list(schema))
    return partition_table(spark, table)


def partition_table(spark, table):
    # Keep each Arrow batch as a distinct Spark partition. Large inputs use
    # multiple tasks per thread, with extra batches for wide values.
    partitions = min(len(table), max(spark.sparkContext.defaultParallelism,
                                     math.ceil(len(table) / BATCH_ROWS),
                                     math.ceil(table.nbytes / (800 * 1024))))
    offsets = [i * len(table) // partitions for i in range(partitions + 1)]
    chunks = [table.slice(a, b - a) for a, b in zip(offsets, offsets[1:])]
    sizes = [{"id": i + 1, "rowCount": len(chunk)} for i, chunk in enumerate(chunks)]
    return spark.createDataFrame(pa.concat_tables(chunks)), sizes


def profile(spark, records, options):
    names = options["names"]
    columns = []
    count = options["rowCount"]
    if not count or not names:
        count = spark.range(count).count()
        columns = [dict(name=name, type="empty", missing=0, min=None, max=None, mean=None)
                   for name in names]
    # Limit the number of aggregate expressions in each query for wide uploads.
    for offset in range(0, len(names) if count else 0, 32):
        arrays = {}
        measures = [F.count("*")]
        for i, values in enumerate(records[offset:offset + 32]):
            # Use generated Spark names. File headers may contain dots or backticks.
            tag, number = f"t{i}", f"n{i}"
            types = (v if v is None or isinstance(v, str) else "number" for v in values)
            numbers = (None if isinstance(v, str) else v for v in values)
            arrays[tag] = pa.array(types, type=pa.string())
            arrays[number] = pa.array(numbers, type=pa.float64())
            measures.extend([F.count(tag), F.min(tag), F.max(tag),
                             F.min(number), F.max(number), F.avg(number)])

        frame, _ = partition_table(spark, pa.table(arrays))
        result = frame.agg(*measures).first()
        count = result[0]
        for i, name in enumerate(names[offset:offset + 32]):
            present, first, last, low, high, mean = result[1 + 6 * i:7 + 6 * i]
            kind = first or "empty"
            if first != last:
                kind = "mixed"
            if kind != "number":
                low = high = mean = None
            elif not math.isfinite(mean):
                scale = max(abs(low), abs(high))
                mean = frame.agg(F.avg(F.col(f"n{i}") / scale)).first()[0] * scale
            columns.append(dict(name=name, type=kind, missing=count - present,
                                min=low, max=high, mean=mean))

    return dict(rowCount=count, columnCount=len(columns), columns=columns,
                missingValueCount=sum(column["missing"] for column in columns))


def filter_rows(frame, options):
    item = F.col("item")
    operator = options["operator"]
    target = options.get("value")
    if operator == "missing":
        return frame.where(item.isNull())
    if operator == "contains":
        return frame.where(item.contains(target))
    if operator == "gt":
        return frame.where(item > target)
    if operator == "lt":
        return frame.where(item < target)
    return frame.where(item == target)


def statistics(frame, row_count):
    amount = F.col("amount")
    n, low, high = frame.agg(F.count(amount), F.min(amount), F.max(amount)).first()
    stats = dict(count=n, missing=row_count - n, min=low, max=high, mean=low, bins=[])
    if not n:
        return stats
    if low == high:
        stats["bins"] = [dict(lower=low, upper=low, count=n)]
        return stats

    # Scale before subtracting so opposite, very large numbers have a finite range.
    scale = max(abs(low), abs(high))
    start = low / scale
    width = (high / scale - start) / 8
    scaled = amount / scale
    bucket = F.floor((scaled - start) / width)
    bucket = F.greatest(F.lit(0), F.least(F.lit(7), bucket))
    totals = (frame.where(amount.isNotNull()).groupBy(bucket.alias("bucket"))
              .agg(F.count(amount), F.sum(scaled)).collect())
    counts = {b: count for b, count, _ in totals}
    mean = math.fsum(total for _, _, total in totals) / n
    stats["mean"] = min(1, max(-1, mean)) * scale
    for i in range(8):
        stats["bins"].append(dict(
            lower=low if i == 0 else (start + i * width) * scale,
            upper=high if i == 7 else (start + (i + 1) * width) * scale,
            count=counts.get(i, 0)))
    return stats


def finite_regression_value(value, name):
    value = float(value)
    if not math.isfinite(value):
        raise ValueError(f"Linear regression produced a non-finite {name}; check for extreme values.")
    return value


def finite_metric_or_none(value):
    value = float(value)
    return value if math.isfinite(value) else None


def finite_model_value(value, name):
    value = float(value)
    if not math.isfinite(value):
        raise ValueError(f"K-means produced a non-finite {name}; check for extreme values.")
    return value


def regression(spark, records, options):
    frame, partitions = frame_for(spark, records, options)
    feature_names = [f"feature_{i}" for i in range(len(options["features"]))]
    frame = frame.dropna(subset=["target"] + feature_names)

    training_count = frame.count()
    if training_count < 4:
        raise ValueError("Linear regression needs at least four rows with complete numeric values")

    assembler = VectorAssembler(
        inputCols=feature_names,
        outputCol="features",
        handleInvalid="skip",
    )
    assembled = assembler.transform(frame)
    training, test = assembled.randomSplit([0.8, 0.2], seed=42)
    training.persist()
    test.persist()
    try:
        training_count = training.count()
        test_count = test.count()
        if training_count == 0 or test_count == 0:
            raise ValueError("Linear regression needs both training and test rows")

        model = LinearRegression(
            featuresCol="features",
            labelCol="target",
            predictionCol="prediction",
            maxIter=50,
            regParam=0.0,
        ).fit(training)
        predictions = model.transform(test)

        rmse = RegressionEvaluator(
            labelCol="target", predictionCol="prediction", metricName="rmse"
        ).evaluate(predictions)
        mae = RegressionEvaluator(
            labelCol="target", predictionCol="prediction", metricName="mae"
        ).evaluate(predictions)
        r2 = RegressionEvaluator(
            labelCol="target", predictionCol="prediction", metricName="r2"
        ).evaluate(predictions)
        r2 = finite_metric_or_none(r2)

        preview = predictions.select("target", "prediction").limit(20).collect()
        return dict(
            partitions=partitions,
            target=options["target"],
            features=options["features"],
            trainingCount=training_count,
            testCount=test_count,
            rmse=finite_regression_value(rmse, "RMSE"),
            mae=finite_regression_value(mae, "MAE"),
            r2=r2,
            intercept=finite_regression_value(model.intercept, "intercept"),
            coefficients=[finite_regression_value(value, "coefficient")
                          for value in model.coefficients],
            predictions=[
                {
                    "actual": finite_regression_value(row.target, "actual value"),
                    "predicted": finite_regression_value(row.prediction, "prediction"),
                }
                for row in preview
            ],
        )
    finally:
        training.unpersist()
        test.unpersist()


def clustering(spark, records, options):
    frame, partitions = frame_for(spark, records, options)
    feature_names = [f"feature_{i}" for i in range(len(options["features"]))]
    frame = frame.dropna(subset=feature_names)

    k = options["k"]
    valid_count = frame.count()
    if valid_count < k:
        raise ValueError(f"K-means needs at least {k} complete numeric rows.")
    distinct_count = frame.select(*feature_names).distinct().count()
    if distinct_count < k:
        raise ValueError(f"K-means needs at least {k} distinct feature rows.")

    assembler = VectorAssembler(
        inputCols=feature_names,
        outputCol="features",
        handleInvalid="skip",
    )
    assembled = assembler.transform(frame)
    scaler = StandardScaler(
        inputCol="features",
        outputCol="scaledFeatures",
        withMean=True,
        withStd=True,
    ).fit(assembled)
    scaled = scaler.transform(assembled).persist()
    try:
        model = KMeans(
            k=k,
            seed=42,
            maxIter=50,
            featuresCol="scaledFeatures",
            predictionCol="prediction",
        ).fit(scaled)
        predictions = model.transform(scaled).persist()
        try:
            aggregates = [F.count("*").alias("count")]
            aggregates.extend(
                F.avg(F.col(name)).alias(f"center_{index}")
                for index, name in enumerate(feature_names)
            )
            summaries = (predictions.groupBy("prediction")
                         .agg(*aggregates)
                         .orderBy("prediction")
                         .collect())
            if len(summaries) != k:
                raise ValueError(
                    "K-means produced fewer non-empty clusters than requested; try a different k or feature set."
                )

            silhouette = ClusteringEvaluator(
                featuresCol="scaledFeatures",
                predictionCol="prediction",
                metricName="silhouette",
                distanceMeasure="squaredEuclidean",
            ).evaluate(predictions)
            silhouette = finite_metric_or_none(silhouette)

            clusters = [
                {
                    "cluster": int(row["prediction"]),
                    "count": int(row["count"]),
                    "centroid": [
                        finite_model_value(row[f"center_{index}"], "centroid")
                        for index in range(len(feature_names))
                    ],
                }
                for row in summaries
            ]
            assignments = [
                {"rowNumber": int(row["idx"]) + 1, "cluster": int(row["prediction"])}
                for row in (predictions.select("idx", "prediction")
                            .orderBy("idx")
                            .limit(20)
                            .collect())
            ]
            return dict(
                partitions=partitions,
                k=k,
                features=options["features"],
                validCount=valid_count,
                silhouette=silhouette,
                clusters=clusters,
                assignments=assignments,
            )
        finally:
            predictions.unpersist()
    finally:
        scaled.unpersist()


def execute(spark, records, options):
    kind = options["kind"]
    if kind == "profile":
        return profile(spark, records, options)
    if kind == "regression":
        return regression(spark, records, options)
    if kind == "clustering":
        return clustering(spark, records, options)
    frame, partitions = frame_for(spark, records, options)
    if kind == "group":
        groups = (frame.groupBy("label")
                  .agg(F.count("*"), F.count("amount"), F.sum("amount"), F.min("idx").alias("first_idx"))
                  .orderBy("first_idx").drop("first_idx").collect())
        if any(row[3] is not None and not math.isfinite(row[3]) for row in groups):
            return {"overflow": True}
        return dict(partitions=partitions, groups=groups)
    if kind == "stats":
        frame.persist()
        try:
            return dict(partitions=partitions, statistics=statistics(frame, len(records)))
        finally:
            frame.unpersist()
    if kind == "sort":
        item = F.col("item")
        key = item.desc_nulls_last() if options["direction"] == "desc" else item.asc_nulls_last()
        frame = frame.orderBy(key, "idx")
    elif kind == "filter":
        frame = filter_rows(frame, options)
    elif kind == "clean":
        if options["dropMissing"]:
            frame = frame.where(F.col("present") == options["fieldCount"])
        if options["deduplicate"]:
            frame = frame.groupBy("fingerprint").agg(F.min("idx").alias("idx")).orderBy("idx")
    else:
        raise ValueError("Unknown operation")
    return dict(partitions=partitions, indices=[row.idx for row in frame.select("idx").collect()])


def main():
    threads = int(os.environ.get("DATA_SPARK_THREADS", "4"))
    spark = make_session(threads)
    try:
        for line in sys.stdin:
            job = json.loads(line)
            try:
                result = execute(spark, job["records"], job["options"])
                reply = json.dumps(dict(id=job["id"], result=result), allow_nan=False)
                del result
            except Exception:
                traceback.print_exc(file=sys.stderr)
                reply = json.dumps(dict(id=job["id"], error=True))
            print("RESULT " + reply, flush=True)
            del job, line, reply
    finally:
        spark.stop()


if __name__ == "__main__":
    main()

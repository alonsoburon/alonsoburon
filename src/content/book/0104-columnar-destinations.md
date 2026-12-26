---
title: "Columnar Destinations"
part: "01-foundations-and-archetypes"
partTitle: "Part I - Foundations & Source Archetypes"
order: 6
number: "1.4"
description: "Append-optimized, partitioned, cost-per-query. The terrain when you're loading into an analytical engine."
---

> **One-liner:** Append-optimized, partitioned, cost-per-query. The terrain when you're loading into an analytical engine.

## What Makes a Destination Columnar

These engines store data by column. Every value in `event_date` is packed together, compressed alongside every other `event_date` in the table. Scanning one column across a billion rows is fast. Aggregation -- `SUM`, `COUNT`, `GROUP BY` -- is what they were built for. The consumers sitting on top of them are dashboards, reports, ML pipelines, analysts running ad-hoc queries.

Three properties define the landing zone:

**Append-cheap, mutate-expensive.** Inserting new rows is fast and the engines optimize for it. Updating or deleting existing rows is a different story. BigQuery rewrites an entire partition on UPDATE. ClickHouse runs mutations as async background jobs with no completion guarantee. Snowflake handles it better than most, but every MERGE still costs warehouse time. Your load strategy should minimize mutations. Append first, deduplicate or materialize downstream.

**Partitioned by default.** Almost every table worth its storage is partitioned, usually by date. Partition pruning controls both query performance and cost for everyone downstream. If you load data without aligning to the partition scheme, every consumer pays the price on every query. The load engineer decides the partition strategy. Get it wrong and you're taxing every analyst and dashboard for the lifetime of the table.

**Cost lives in the query.** A transactional database costs you connections and CPU. A columnar destination costs you bytes scanned (BigQuery) or seconds of compute time (Snowflake, Redshift). A poorly partitioned table or a missing cluster key means every `SELECT` is more expensive than it needs to be. Your loading decisions have a direct, ongoing cost impact on everyone who reads from your tables.

## The Engines

### BigQuery

Serverless, slot-based. No cluster to manage, no warehouse to size. You load data and Google handles the rest. The pricing model is per-byte-scanned on queries, which means your table design directly affects what consumers pay.

Loading mechanics: `bq load` from cloud storage, streaming inserts, or `LOAD DATA` SQL. Parquet and JSONL are the most common formats; however, Avro is preferred. Streaming inserts are fast but newly streamed rows may be briefly invisible to table copies -- typically minutes, in rare cases up to 90 minutes -- and rows streamed through the `insertAll` API can't be modified or deleted for 30 minutes.

DML concurrency is the constraint. BigQuery removed the daily per-table DML limit, but mutating statements (`UPDATE`, `DELETE`, `MERGE`) run at most 2 concurrently per table, with up to 20 queued. Stack too many rapid merges and the queue fills -- additional statements fail outright. Prefer append + deduplicate over in-place mutation.

Partitioning is mandatory for cost control. A table without a partition scheme forces a full scan on every query. `require_partition_filter = true` protects consumers from themselves -- it rejects any query that doesn't include the partition column in the `WHERE` clause.

```sql
-- engine: bigquery
-- table definition with partition, cluster, and cost protection
CREATE TABLE `project.dataset.events` (
  event_id STRING,
  event_type STRING,
  event_date DATE,
  payload JSON
)
PARTITION BY event_date
CLUSTER BY event_type
OPTIONS (require_partition_filter = true);
```

> [!WARNING]
> **JSON columns and Parquet don't mix**
>
> BigQuery **cannot** load JSON columns from Parquet files -- the job fails permanently. If your source data has JSON or semi-structured fields, load as JSONL or Avro. Or strip the JSON columns from the Parquet and load them separately. There's no workaround on the Parquet path.

### Snowflake

Warehouse-based compute. You pay for the time the warehouse runs, regardless of bytes scanned. More predictable for budgeting, harder to attribute per-query.

Loading goes through stages: internal (Snowflake-managed) or external (S3, GCS, Azure). `COPY INTO` is the bulk loader and it's fast. Snowpipe automates continuous loading from stage to table.

Snowflake's `VARIANT` type handles semi-structured data natively. JSON, Avro, nested Parquet -- it all lands in `VARIANT` and you query it with `:` path notation. But there's a catch: loading JSON from Parquet files converts `VARIANT` to a string. You need `PARSE_JSON` on the other side to get it back into a queryable structure.

Some loaders implement full replace via `CREATE TABLE ... CLONE` from staging -- a metadata-only operation, fast -- but permissions don't carry over on Snowflake unless `COPY GRANTS` is specified. Ensure `FUTURE GRANTS` are set or your consumers lose access after every replace.

`PRIMARY KEY` and `UNIQUE` constraints exist in Snowflake's DDL but they're **not enforced**. They're metadata hints. If your pipeline relies on the destination rejecting duplicates, Snowflake won't help you. Deduplication is your problem.

```sql
-- engine: snowflake
-- bulk load from stage
COPY INTO events
FROM @my_stage/events/
FILE_FORMAT = (TYPE = 'PARQUET')
MATCH_BY_COLUMN_NAME = CASE_INSENSITIVE;
```

### ClickHouse

Built for speed on append-only analytical workloads. The MergeTree engine family is the backbone -- data lands in parts, and background merges compact them over time.

Fastest engine for raw insert throughput, and the only major columnar engine that gives you an explicit choice on **when** to pay the deduplication cost. `ReplacingMergeTree` (RMT) accepts duplicate keys on insert and collapses them by `ORDER BY` key during merges -- with an optional version column to control which row wins. For incremental extract-and-load workloads this is a brilliant fit: every load is a pure `INSERT`, free of MERGE cost, and the dedup bill is either paid lazily by the background merge scheduler or shifted to read time. The trade-off is honest: until a merge runs, duplicates coexist in the parts, so reads that need single-version-per-key correctness have to ask for it -- either with `SELECT ... FINAL` (per-query, partition-selective and parallelized) or with an `argMax`/window-function dedup view, the same pattern [Append and Materialize](/book/0404-append-and-materialize) uses elsewhere. Avoid blanket `OPTIMIZE TABLE ... FINAL` -- ClickHouse's own docs warn against it on large tables (single-merge, CPU/IO-heavy); use partition-scoped `OPTIMIZE TABLE ... PARTITION ... FINAL` on a schedule if you need eager compaction.

Mutations (`ALTER TABLE ... UPDATE`, `ALTER TABLE ... DELETE`) are async. You fire the statement and it returns immediately. The actual work happens whenever the merge scheduler gets to it. Consumers querying between the mutation request and the merge see pre-mutation data. RMT sidesteps this entirely -- you don't issue updates or deletes, you insert the new version and let the engine collapse.

For this kind of workload, ClickHouse rewards leaning into the merge model. Append every batch into a `ReplacingMergeTree`, build materialized views for the latest state, and choose your dedup tactic per table -- scheduled `OPTIMIZE` on hot tables that get read often, `FINAL` on cold tables where read overhead is acceptable, or a mix. What's expensive on other engines (frequent incremental updates) becomes a sequence of cheap appends here. The pain only comes from fighting RMT with row-level `UPDATE`/`DELETE`, which the engine schedules async and offers no completion guarantee for.

```sql
-- engine: clickhouse
-- table definition with merge-based deduplication
CREATE TABLE events (
  event_id String,
  event_type String,
  event_date Date,
  payload String
)
ENGINE = ReplacingMergeTree()
PARTITION BY toYYYYMM(event_date)
ORDER BY (event_date, event_id);
```

### Redshift

PostgreSQL dialect, columnar storage underneath. Sort keys and dist keys determine how data is physically laid out and how queries perform. Get them right and range queries fly. Get them wrong and every query shuffles data across all nodes.

Loading goes through `COPY` from S3. This is the fast path. Row-by-row `INSERT` is painfully slow compared to `COPY` -- orders of magnitude slower on any meaningful volume. If your pipeline isn't using `COPY`, fix that first.

Redshift runs automatic VACUUM DELETE in the background, so routine cleanup is handled. But if your pipeline does heavy bulk deletes (hard delete detection, merge patterns with large DELETE+INSERT batches), automatic VACUUM may not keep up -- monitor `SVV_TABLE_INFO` for unsorted rows and dead-row bloat, and schedule manual VACUUM during off-peak if needed.

Sort keys and dist keys can be changed via `ALTER TABLE` without a full rebuild, but the operation rewrites data in the background and can take hours on large tables -- plan them carefully at creation rather than treating them as easily adjustable. Column additions are cheap. Widening a `VARCHAR` works in place; every other type change requires recreating the table. An `INT` that should have been `BIGINT` means a full table rebuild later. Plan your types carefully on initial load.

## Type Mapping: Where Syntactic Transformation Happens

When data crosses from a transactional source to a columnar destination, types don't translate cleanly. This is where most of the syntactic work lives, and every engine has its own version of the problem.

**Timestamps.** PostgreSQL's `TIMESTAMP WITHOUT TIME ZONE` landing in BigQuery becomes `TIMESTAMP`, which is always UTC. If the source stored local times without timezone info, BigQuery now treats them as UTC and every downstream consumer gets the wrong time. Snowflake distinguishes `TIMESTAMP_TZ` from `TIMESTAMP_NTZ`, so you have a choice -- but you have to make it explicitly. See [Timezone Handling](/book/0505-timezone-conforming).

| Source Type | BigQuery | Snowflake | ClickHouse | Redshift |
| --- | --- | --- | --- | --- |
| `TIMESTAMP` (naive) | `TIMESTAMP` (forced UTC) | `TIMESTAMP_NTZ` | `DateTime64(6)` | `TIMESTAMP` |
| `TIMESTAMPTZ` | `TIMESTAMP` | `TIMESTAMP_TZ` | `DateTime64` with tz | `TIMESTAMPTZ` |
| `DATETIME2(7)` (SQL Server) | Truncated to microseconds | `TIMESTAMP_NTZ(9)` | `DateTime64(7)` | Truncated to microseconds |

> [!WARNING]
> **BigQuery TIMESTAMP is always UTC**
>
> Every `TIMESTAMP` in BigQuery is timezone-aware and stored as UTC. If your source has naive timestamps, BigQuery treats them as UTC -- if they were actually in `America/Santiago` or `Europe/Berlin`, every value is wrong from the moment it lands. Use `DATETIME` for naive values that should remain timezone-unaware, or convert explicitly during load.

**Decimals.** `NUMERIC(18,6)` in PostgreSQL has fixed precision. BigQuery's `NUMERIC` supports up to `NUMERIC(38,9)`. Snowflake offers `NUMBER(p,s)` with configurable precision, or `DECFLOAT` for unbound decimals -- but DECFLOAT only works with JSONL and CSV loads. Parquet doesn't support it. If your loader converts to `FLOAT64` anywhere in the pipeline, you lose precision. Financial data loaded as floating point is a bug waiting to surface. See [Type Casting and Normalization](/book/0503-type-casting-normalization).

**JSON and nested data.** JSON columns from a transactional source need special handling at every destination:

| Destination | JSON Handling | Gotcha |
| --- | --- | --- |
| BigQuery | `JSON` type (native) | Cannot load from Parquet. Use JSONL or Avro. |
| Snowflake | `VARIANT` type | Parquet loads produce string, needs `PARSE_JSON` |
| ClickHouse | `JSON` (native since v25.3) or `String` | Native `JSON` type is recent -- legacy tables use `String` with `JSONExtract*` |
| Redshift | `SUPER` type | Semi-structured queries use PartiQL syntax |

See [Nested Data and JSON](/book/0507-nested-data-and-json) for detailed engine mappings.

## Load Formats

Parquet is the fastest and most type-safe bulk load format. But BigQuery's JSON column type is not supported when loading from Parquet -- use JSONL or Avro instead. Parquet also produces strings for Snowflake's VARIANT and doesn't support DECFLOAT (Snowflake). Avro is BigQuery's preferred format -- it handles JSON natively, preserves schema, and sidesteps the Parquet-JSON limitation entirely. Snowflake and ClickHouse also support Avro loads, though Snowflake still lands complex types into VARIANT. Redshift supports Avro through `COPY` but has a 4 MB max block size limit -- Avro blocks larger than that fail the job. JSONL is slower but handles everything on every engine. CSV loses type information entirely.

| Format | Speed | Type Safety | JSON Support | Gotcha |
| --- | --- | --- | --- | --- |
| Parquet | Fast | High (schema embedded) | BigQuery: JSON columns unsupported, use JSONL/Avro. Snowflake: string. | Decimal edge cases per engine |
| Avro | Fast | High (schema embedded) | BigQuery: native. Snowflake: VARIANT. | Redshift: 4 MB max block size. ClickHouse needs schema registry or embedded schema. |
| JSONL | Medium | Medium (inferred) | Full support everywhere | Slower on large volumes |
| CSV | Varies | Low (everything is string) | Must quote/escape | Type inference can surprise you. Compressed CSV can't be split for parallel load. |

> [!TIP]
> **Default format recommendation**
>
> BigQuery → Avro. Every other columnar destination with no JSON columns → Parquet (including Redshift, where `COPY` handles Parquet natively with automatic parallel splitting). When you hit edge cases (JSON columns on BigQuery, Snowflake DECFLOAT, Redshift Avro block size limit) → JSONL. **Avoid CSV like the plague** unless your destination gives you no other choice.

## Loading Strategies

Your write disposition -- replace, append, merge -- determines cost, complexity, and correctness. The full spectrum is in Part IV ([Full Replace Load](/book/0401-full-replace) through [Hybrid Append-Merge](/book/0405-hybrid-append-merge)). When in doubt, full replace: it resets state, eliminates drift, and makes every run idempotent by construction. Earn the complexity of incremental only when the table justifies it.

## Schema Evolution

New columns will appear in the source. Your loader needs a schema policy: `evolve` (add new columns automatically) or `freeze` (reject the load). Per-engine behavior for `ALTER TABLE ADD COLUMN`, type widening, and the gotchas of each engine are covered in [SQL Dialect Reference](/book/0901-sql-dialect-reference). Schema policies as enforceable contracts are in [Data Contracts](/book/0609-data-contracts).

> [!WARNING]
> **Naming convention lock-in**
>
> Identifier normalization at load time is a syntactic operation with permanent consequences. If your loader converts `OrderID` to `order_id` (snake_case), that's the column name forever. Changing the convention later re-normalizes already-normalized identifiers, causing failures. Choose your naming convention on day one and never look back.

## What Will Bite You

**DML concurrency (BigQuery).** BigQuery removed the daily per-table DML limit, but mutating statements run at most 2 concurrently per table with up to 20 queued. Flood it with rapid-fire merges and the queue fills -- additional statements fail outright. Batch your loads and buffer in a staging table to keep the queue clear.

**Partition misalignment.** On BigQuery, every DML statement (`MERGE`, `UPDATE`, `DELETE`) rewrites the entire partition it touches -- not just the affected rows. If your batch contains data spread across 30 dates, that's 30 full partition rewrites per load run. Costs multiply fast. Keep your load batches as aligned to partition boundaries as possible: one run = one partition. If you can't control the source data spread, stage everything first and then execute one DML statement per partition.

**Unique constraints that aren't.** Snowflake accepts `PRIMARY KEY` and `UNIQUE` in DDL and BigQuery accepts `PRIMARY KEY`, but neither enforces them -- they're optimizer hints, not guarantees. ClickHouse has no unique constraint mechanism outside of `ReplacingMergeTree` (which deduplicates eventually, during merges). If your pipeline assumes the destination rejects duplicates, it won't. Deduplication is your responsibility, always. See [Duplicate Detection](/book/0613-duplicate-detection).

**Partition limits.** BigQuery caps date-partitioned tables at 10,000 partitions -- and a single job (load or query) can only touch 4,000 of them. Partition by day on a table running for 27+ years and you hit the first wall. Try to MERGE or load a batch spanning more than 4,000 dates and BigQuery rejects the job outright. The fix is partitioning by month or year instead of day, but that's a table rebuild. ClickHouse has a different version of this: each INSERT creates a new part, and MergeTree can only merge so fast. Flood it with small inserts and you trigger "too many parts" errors, which throttle further writes until the merge scheduler catches up. Batch your inserts; never insert row by row.

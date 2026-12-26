---
title: "SQL Dialect Reference"
part: "09-appendix"
partTitle: "Part IX - Appendix"
order: 71
number: "9.1"
description: "The operations that differ between PostgreSQL, MySQL, SQL Server, BigQuery, Snowflake, ClickHouse, and Redshift, side by side."
---

The lookup table for every operation that differs between engines. When a pattern in the book says "syntax varies by engine," it points here. Seven engines are covered: PostgreSQL, MySQL, and SQL Server as sources and transactional destinations; BigQuery, Snowflake, ClickHouse, and Redshift as columnar destinations.

**Quick nav**

- [Identifier Quoting and Case Sensitivity](/book/0901-sql-dialect-reference#identifier-quoting-and-case-sensitivity)
- [Timestamp and Datetime Types](/book/0901-sql-dialect-reference#timestamp-and-datetime-types)
- [Date and Time Functions](/book/0901-sql-dialect-reference#date-and-time-functions)
- [Upsert / MERGE](/book/0901-sql-dialect-reference#upsert--merge)
- [Append and Materialize](/book/0901-sql-dialect-reference#append-and-materialize)
- [Table Swap](/book/0901-sql-dialect-reference#table-swap)
- [Partition Operations](/book/0901-sql-dialect-reference#partition-operations)
- [Partition and Clustering DDL](/book/0901-sql-dialect-reference#partition-and-clustering-ddl)
- [Deduplication (QUALIFY vs Subquery)](/book/0901-sql-dialect-reference#deduplication-qualify-vs-subquery)
- [Bulk Loading](/book/0901-sql-dialect-reference#bulk-loading)
- [JSON and Semi-Structured Data](/book/0901-sql-dialect-reference#json-and-semi-structured-data)
- [Schema Evolution](/book/0901-sql-dialect-reference#schema-evolution)
- [Source-Specific Traps](/book/0901-sql-dialect-reference#source-specific-traps)
- [Engine Quirks](/book/0901-sql-dialect-reference#engine-quirks)
- [Engine Cheat Sheet](/book/0901-sql-dialect-reference#engine-cheat-sheet)

## Identifier Quoting and Case Sensitivity

| Engine | Default case | Quote character | Example |
| --- | --- | --- | --- |
| PostgreSQL | Folds to lowercase | `"double quotes"` | `"OrderID"` preserves case |
| MySQL | Table names depend on OS (Linux: sensitive, Windows: insensitive). Column names are case-insensitive | `` `backticks` `` | `` `Order ID` `` |
| SQL Server | Case-insensitive (collation-dependent) | `[brackets]` or `"double quotes"` | `[Order ID]` |
| BigQuery | Datasets and tables case-sensitive, columns case-insensitive | `` `backticks` `` | `` `project.dataset.table` `` |
| Snowflake | Folds to uppercase | `"double quotes"` | `"order_id"` preserves lowercase |
| ClickHouse | Case-sensitive | `` `backticks` `` or `"double quotes"` | Names preserved exactly |
| Redshift | Folds to lowercase, even when quoted, unless `enable_case_sensitive_identifier` is on | `"double quotes"` | `"OrderID"` lands as `orderid` |

See [Schema Naming Conventions](/book/0707-schema-naming-conventions) for naming strategy.

## Timestamp and Datetime Types

| Engine | Naive (no TZ) | Aware (with TZ) | Max precision |
| --- | --- | --- | --- |
| PostgreSQL | `TIMESTAMP` | `TIMESTAMPTZ` | Microseconds |
| MySQL | `DATETIME` | `TIMESTAMP` (stored as UTC, returned in the session timezone) | Microseconds |
| SQL Server | `DATETIME2(n)` | `DATETIMEOFFSET` | 100 nanoseconds |
| BigQuery | `DATETIME` | `TIMESTAMP` | Microseconds |
| Snowflake | `TIMESTAMP_NTZ` | `TIMESTAMP_TZ` | Nanoseconds |
| ClickHouse | `DateTime` | `DateTime64` with tz | Nanoseconds |
| Redshift | `TIMESTAMP` | `TIMESTAMPTZ` | Microseconds |

> [!WARNING]
> **BigQuery TIMESTAMP is always UTC**
>
> Every `TIMESTAMP` in BigQuery is UTC. Naive timestamps from the source land as UTC -- if they were actually in `America/Santiago` or `Europe/Berlin`, every value is wrong from the moment it lands. Use `DATETIME` for naive values, or convert explicitly during load. See [Timezone Handling](/book/0505-timezone-conforming).

> [!WARNING]
> **DATETIME2 precision truncates on load**
>
> SQL Server DATETIME2(7) 100-nanosecond precision truncates to microseconds on BigQuery and Redshift. Snowflake's `TIMESTAMP_NTZ(9)` and ClickHouse's `DateTime64(7)` can preserve it.

See [Type Casting and Normalization](/book/0503-type-casting-normalization) for the full type mapping.

## Date and Time Functions

| Operation | PostgreSQL | MySQL | SQL Server |
| --- | --- | --- | --- |
| Subtract interval | `d - INTERVAL '1 day'` | `DATE_SUB(d, INTERVAL 1 DAY)` | `DATEADD(day, -1, d)` |
| Add interval | `d + INTERVAL '1 day'` | `DATE_ADD(d, INTERVAL 1 DAY)` | `DATEADD(day, 1, d)` |
| Truncate to month | `date_trunc('month', d)` | `DATE_FORMAT(d, '%Y-%m-01')` | `DATEFROMPARTS(YEAR(d), MONTH(d), 1)` |
| Difference (days) | `d2 - d1` (returns integer) | `DATEDIFF(d2, d1)` | `DATEDIFF(day, d1, d2)` |
| Extract part | `EXTRACT(YEAR FROM d)` | `EXTRACT(YEAR FROM d)` | `DATEPART(year, d)` or `YEAR(d)` |
| Current timestamp | `NOW()` or `CURRENT_TIMESTAMP` | `NOW()` or `CURRENT_TIMESTAMP` | `GETDATE()` or `SYSDATETIME()` |

| Operation | BigQuery | Snowflake | ClickHouse |
| --- | --- | --- | --- |
| Subtract interval | `DATE_SUB(d, INTERVAL 1 DAY)` | `DATEADD(day, -1, d)` | `d - INTERVAL 1 DAY` |
| Add interval | `DATE_ADD(d, INTERVAL 1 DAY)` | `DATEADD(day, 1, d)` | `d + INTERVAL 1 DAY` |
| Truncate to month | `DATE_TRUNC(d, MONTH)` | `DATE_TRUNC('month', d)` | `toStartOfMonth(d)` |
| Difference (days) | `DATE_DIFF(d2, d1, DAY)` | `DATEDIFF(day, d1, d2)` | `dateDiff('day', d1, d2)` |
| Extract part | `EXTRACT(YEAR FROM d)` | `EXTRACT(YEAR FROM d)` or `YEAR(d)` | `toYear(d)` |
| Current timestamp | `CURRENT_TIMESTAMP()` | `CURRENT_TIMESTAMP()` | `now()` |

> [!WARNING]
> **DATEDIFF argument order varies by engine**
>
> Getting the argument order wrong produces results with the wrong sign -- a silent bug that passes every test where the expected value is zero.
>
> | **Engine** | **Syntax** | **Reference** |
> | --- | --- | --- |
> | MySQL | `DATEDIFF(end, start)` | two-argument, returns days only |
> | BigQuery | `DATE_DIFF(end, start, DAY)` | unit is the third argument |
> | SQL Server | `DATEDIFF(day, start, end)` | unit first, then start, then end |
> | Snowflake | `DATEDIFF(day, start, end)` | same as SQL Server |
> | ClickHouse | `dateDiff('day', start, end)` | unit as string, then start, then end |
> | PostgreSQL | `end - start` | plain subtraction, no function |

## Upsert / MERGE

**BigQuery / Snowflake / SQL Server**

```sql
MERGE INTO orders AS tgt
USING _stg_orders AS src
ON tgt.order_id = src.order_id
WHEN MATCHED THEN
  UPDATE SET
    tgt.status = src.status,
    tgt.total = src.total,
    tgt.updated_at = src.updated_at
WHEN NOT MATCHED THEN
  INSERT (order_id, status, total, created_at, updated_at)
  VALUES (src.order_id, src.status, src.total, src.created_at, src.updated_at);
```

**PostgreSQL**

```sql
INSERT INTO orders (order_id, status, total, created_at, updated_at)
SELECT order_id, status, total, created_at, updated_at
FROM _stg_orders
ON CONFLICT (order_id)
DO UPDATE SET
  status = EXCLUDED.status,
  total = EXCLUDED.total,
  updated_at = EXCLUDED.updated_at;
```

**MySQL**

```sql
-- engine: mysql 8.0.19+
INSERT INTO orders (order_id, status, total, created_at, updated_at)
SELECT order_id, status, total, created_at, updated_at
FROM _stg_orders AS new
ON DUPLICATE KEY UPDATE
  status = new.status,
  total = new.total,
  updated_at = new.updated_at;
```

> [!WARNING]
> **MySQL VALUES() in ON DUPLICATE KEY is deprecated**
>
> The `VALUES(col)` syntax for referencing incoming values in `ON DUPLICATE KEY UPDATE` is deprecated since MySQL 8.0.20 and will be removed in a future release. Use an alias on the source (`AS new`) and reference columns through it (`new.status`). The examples above use the modern syntax.

**ClickHouse** -- no MERGE statement, by design. The idiomatic upsert is to insert into a `ReplacingMergeTree` and let the engine collapse duplicates on merge (paid lazily, or eagerly via partition-scoped `OPTIMIZE`), with reads going through `SELECT ... FINAL` or an `argMax` view. The load is a pure append -- no per-row cost, no partition rewrite. See [Append and Materialize](/book/0404-append-and-materialize) for the read-time dedup pattern this maps to.

```sql
-- engine: clickhouse
CREATE TABLE orders (
  order_id UInt64,
  status String,
  total Decimal(18,2),
  created_at DateTime,
  updated_at DateTime,
  _extracted_at DateTime DEFAULT now()
)
-- version column: latest _extracted_at wins
ENGINE = ReplacingMergeTree(_extracted_at)
PARTITION BY toYYYYMM(created_at)
ORDER BY order_id;

-- Every batch is a pure append:
INSERT INTO orders (order_id, status, total, created_at, updated_at)
SELECT order_id, status, total, created_at, updated_at
FROM _stg_orders;

-- Reads see latest-per-key:
SELECT * FROM orders FINAL WHERE order_id = 42;
```

> [!WARNING]
> **RMT gotchas**
>
> The version column must **not** be part of `ORDER BY` -- if it is, `SELECT ... FINAL` returns duplicates (ClickHouse issue #69552). Pass it as the engine parameter only. Also: if your `PARTITION BY` expression depends on a column that can change between versions (e.g. partitioning on `updated_at` when updates land in a later month), the old and new versions live in different partitions and dedup is partition-scoped -- the duplicates are permanent. Partition on something immutable for the key's lifetime.

**Redshift** -- `MERGE` went GA in April 2023, with a narrower syntax than Snowflake/BigQuery: the target can't take an alias, `SET` columns can't carry the table name, and it needs exactly one `WHEN MATCHED` and one `WHEN NOT MATCHED`. For performance-sensitive loads, the classic pattern is DELETE + INSERT in a transaction.

| Engine | Duplicate key in staging |
| --- | --- |
| BigQuery | Runtime error if multiple source rows match one destination row |
| Snowflake | Runtime error by default. With `ERROR_ON_NONDETERMINISTIC_MERGE = FALSE` one row wins, undefined which |
| PostgreSQL | Runtime error: `ON CONFLICT DO UPDATE command cannot affect row a second time` |
| SQL Server | Runtime error on multiple matches (same as BigQuery) |

See [Merge / Upsert](/book/0403-merge-upsert) for cost analysis and when to use MERGE vs alternatives.

### Dynamic MERGE Generation

Writing column-explicit MERGE statements by hand doesn't scale -- 80-column tables mean 80 entries in three places, and every schema change is a drift risk ([MERGE and Schema Evolution](/book/0403-merge-upsert#merge-and-schema-evolution)). In production, generate the statement from the staging table's schema at runtime.

The building blocks per engine:

| Engine | How to introspect staging columns |
| --- | --- |
| PostgreSQL | `SELECT column_name FROM information_schema.columns WHERE table_name = '_stg_orders'` -- then build the `INSERT ... ON CONFLICT DO UPDATE SET` string in your language of choice |
| MySQL | Same `information_schema.columns` query. `ON DUPLICATE KEY UPDATE` needs `col = new.col` per non-key column |
| SQL Server | `sys.columns` joined to `sys.tables` -- same approach, different catalog |
| BigQuery | `INFORMATION_SCHEMA.COLUMNS` per dataset, or the `bq show --schema` CLI. Build the MERGE string in Python/SQL |
| Snowflake | `INFORMATION_SCHEMA.COLUMNS` or `DESCRIBE TABLE _stg_orders` -- same pattern |

With SQLAlchemy, `inspect(engine).get_columns('_stg_orders')` returns the column list for any supported engine -- one function call, no engine-specific catalog queries. Build the MERGE template once, parameterize per table.

## Append and Materialize

The alternative to MERGE on columnar engines: append every extraction to a log table, deduplicate with a view. Load cost drops to near-zero (pure INSERT), and the dedup cost shifts to read time.

**Append to log (all engines)**

```sql
-- redshift: GETDATE(); clickhouse: now()
INSERT INTO orders_log
SELECT *, CURRENT_TIMESTAMP AS _extracted_at
FROM _stg_orders;
```

**Dedup view -- BigQuery / Snowflake / ClickHouse**

```sql
CREATE OR REPLACE VIEW orders AS
SELECT *
FROM orders_log
QUALIFY ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY _extracted_at DESC) = 1;
```

**Dedup view -- PostgreSQL / MySQL / SQL Server**

```sql
-- sql server: CREATE OR ALTER VIEW
CREATE OR REPLACE VIEW orders AS
SELECT * FROM (
  SELECT *,
    ROW_NUMBER() OVER (
      PARTITION BY order_id
      ORDER BY _extracted_at DESC
    ) AS rn
  FROM orders_log
) sub
WHERE rn = 1;
```

**Compaction -- collapse to latest-only (BigQuery / Snowflake / ClickHouse)**

```sql
-- bigquery: repeat PARTITION BY / CLUSTER BY, or the new table loses them
-- clickhouse: add ORDER BY after the table name
CREATE OR REPLACE TABLE orders_log AS
SELECT *
FROM orders_log
QUALIFY ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY _extracted_at DESC) = 1;
```

Keeps exactly one row per key regardless of age -- safe with any extraction strategy. All version history is gone, but every current row survives. On engines without `QUALIFY`, use the subquery wrapper inside the `CREATE TABLE ... AS SELECT`.

See [Append and Materialize](/book/0404-append-and-materialize) for the full pattern, cost tradeoffs, and retention sizing.

## Table Swap

**Snowflake**

```sql
ALTER TABLE stg_orders SWAP WITH orders;
```

Atomic, metadata-only. Grants follow the table object, not the name -- after the swap, consumers querying the name `orders` see the old staging table's (empty) grants. Re-grant after every swap, or use `FUTURE GRANTS` on the schema.

**BigQuery**

```bash
# Copy job: works across datasets, free for same-region
bq cp --force \
  project:dataset.stg_orders \
  project:dataset.orders
```

```sql
-- DDL rename: same dataset only, brief unavailability window
ALTER TABLE `project.dataset.orders` RENAME TO orders_old;
ALTER TABLE `project.dataset.stg_orders` RENAME TO orders;
DROP TABLE IF EXISTS `project.dataset.orders_old`;
```

`ALTER TABLE RENAME TO` does not cross dataset boundaries. Use the copy job for cross-dataset swaps or when consumers can't tolerate unavailability.

**PostgreSQL / Redshift**

```sql
BEGIN;
ALTER TABLE orders RENAME TO orders_old;
ALTER TABLE stg_orders RENAME TO orders;
DROP TABLE orders_old;
COMMIT;
```

Atomic within the transaction. If the transaction rolls back, `orders` is untouched.

**ClickHouse**

```sql
EXCHANGE TABLES stg_orders AND orders;
```

Atomic swap of both table names. The old production data moves to `stg_orders` after the swap.

See [Staging Swap](/book/0203-staging-swap) for the full pattern.

## Partition Operations

**BigQuery -- partition copy**

```bash
# Near-metadata operation, orders of magnitude faster than DML
bq cp --force \
  'project:dataset.stg_events$20260307' \
  'project:dataset.events$20260307'
```

Staging must be partitioned by the same column and type as the destination. One copy per partition, but each copy is near-free.

**Snowflake / Redshift -- DELETE + INSERT in transaction**

```sql
BEGIN;
DELETE FROM events
WHERE event_date BETWEEN :start_date AND :end_date;
INSERT INTO events SELECT * FROM stg_events;
COMMIT;
```

Delete by the declared range, not by what's in staging. If Saturday had rows last run and the source corrected them to Friday, a staging-driven delete would leave stale Saturday data in place.

**ClickHouse -- REPLACE PARTITION**

```sql
-- events and stg_events both PARTITION BY event_date
ALTER TABLE events REPLACE PARTITION '2026-03-07' FROM stg_events;
ALTER TABLE events REPLACE PARTITION '2026-03-08' FROM stg_events;
```

Atomic per partition, operates at the partition level without rewriting rows.

See [Partition Swap](/book/0202-partition-swap) for the full pattern.

## Partition and Clustering DDL

**BigQuery**

```sql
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

Up to 4 cluster columns. `require_partition_filter` rejects queries without a partition filter -- mandatory cost protection on large tables. Limit: 10,000 partitions per table, 4,000 per job.

**Snowflake**

```sql
CREATE TABLE events (
  event_id VARCHAR,
  event_type VARCHAR,
  event_date DATE,
  payload VARIANT
)
CLUSTER BY (event_date, event_type);
```

Snowflake has no traditional partitions -- micro-partitions are managed automatically. Clustering keys guide the physical layout. Snowflake auto-reclusters in the background (serverless compute credits, no user warehouse required).

**ClickHouse**

```sql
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

`ENGINE` defaults to `MergeTree` since 24.3; set it explicitly when you need `ReplacingMergeTree`. `ORDER BY` is the primary sort key and cannot be changed after creation. `PARTITION BY` supports expressions (`toYYYYMM`, `toDate`).

**Redshift**

```sql
CREATE TABLE events (
  event_id VARCHAR,
  event_type VARCHAR,
  event_date DATE,
  payload SUPER
)
SORTKEY (event_date)
DISTSTYLE KEY
DISTKEY (event_id);
```

Sort keys and dist keys are changeable via `ALTER TABLE`, but the rewrite runs in the background and can be slow on large tables -- choose well at creation. Sort key serves the role of a partition/cluster key for scan pruning. Dist key controls how data distributes across nodes for join performance.

See [Columnar Destinations](/book/0104-columnar-destinations) for storage mechanics and [Partitioning, Clustering, and Pruning](/book/0702-partitioning-for-consumers) for key selection.

## Deduplication (QUALIFY vs Subquery)

**BigQuery / Snowflake / ClickHouse -- QUALIFY**

```sql
SELECT *
FROM orders_log
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY order_id
  ORDER BY _extracted_at DESC
) = 1;
```

**PostgreSQL / MySQL / SQL Server -- subquery wrapper**

```sql
SELECT * FROM (
  SELECT *,
    ROW_NUMBER() OVER (
      PARTITION BY order_id
      ORDER BY _extracted_at DESC
    ) AS rn
  FROM orders_log
) sub
WHERE rn = 1;
```

Same result, different syntax. `QUALIFY` filters directly on window functions without a subquery. Engines that don't support it need the subquery wrapper. Redshift supports `QUALIFY` since July 2023, but the table needs an alias when `QUALIFY` comes right after `FROM`; the subquery wrapper works there too.

See [Append and Materialize](/book/0404-append-and-materialize) for dedup views and [Duplicate Detection](/book/0613-duplicate-detection) for detection patterns.

## Bulk Loading

| Engine | Primary method | Preferred format | Key constraint |
| --- | --- | --- | --- |
| BigQuery | `bq load` / `LOAD DATA` / streaming | Avro (handles JSON natively) | JSON columns can't load from Parquet |
| Snowflake | `COPY INTO` from stage | Parquet | `VARIANT` from Parquet lands as string, needs `PARSE_JSON` |
| ClickHouse | `INSERT INTO ... SELECT` (batch) | Parquet or native format | Small inserts cause too-many-parts; batch aggressively |
| Redshift | `COPY` from S3 | Parquet | Row-by-row INSERT is orders of magnitude slower than COPY |
| PostgreSQL | `COPY` / `\copy` | CSV or binary | Binary is faster but not human-readable |
| MySQL | `LOAD DATA INFILE` | CSV | `LOAD DATA LOCAL INFILE` has security restrictions |

See [Columnar Destinations](/book/0104-columnar-destinations) for format compatibility and gotchas.

## JSON and Semi-Structured Data

| Engine | Native type | Load from Parquet? | Query syntax |
| --- | --- | --- | --- |
| BigQuery | `JSON` | No -- use JSONL or Avro | `JSON_VALUE(col, '$.key')`, dot notation |
| Snowflake | `VARIANT` | Lands as string, needs `PARSE_JSON` | `col:key::type`, `:` path notation |
| ClickHouse | `JSON` (v25.3+) or `String` | Yes (as string) | `JSONExtractString(col, 'key')` or native path access on `JSON` type |
| Redshift | `SUPER` | Yes | PartiQL syntax: `col.key` |
| PostgreSQL | `JSONB` / `JSON` | N/A (not a bulk load format) | `col->>'key'`, `col @> '{}'` operators |
| MySQL | `JSON` | N/A | `JSON_EXTRACT(col, '$.key')`, `col->>'$.key'` |

See [Nested Data and JSON](/book/0507-nested-data-and-json) for the syntactic strategy.

## Schema Evolution

| Operation | BigQuery | Snowflake | ClickHouse | Redshift |
| --- | --- | --- | --- | --- |
| ADD COLUMN | Instant | Fast (metadata) | Metadata-only for MergeTree | Cheap if added at end |
| Type widening | Compatible pairs (`INT64` → `NUMERIC`) | VARCHAR width increase OK | Some widening via `MODIFY COLUMN` | VARCHAR width increase OK, the rest requires a rebuild |
| DROP COLUMN | Destructive (breaks `SELECT *` downstream) | Fast | Supported | Supported |
| Column limit | 10,000 | No hard limit | No hard limit | 1,600 |
| Key limitation | -- | Types can only widen in place | `ORDER BY` key fixed at creation | Sort/dist keys changeable via `ALTER TABLE` (background rewrite) |

See [Columnar Destinations](/book/0104-columnar-destinations) for full details and [Data Contracts](/book/0609-data-contracts) for schema policies.

## Source-Specific Traps

- **PostgreSQL**: `TIMESTAMP` vs `TIMESTAMPTZ` confusion -- both exist, applications mix them. TOAST compression on large columns can slow extraction on wide tables.
- **MySQL**: `utf8` is 3-byte UTF-8, not real UTF-8. `utf8mb4` is real UTF-8. If the source uses `utf8`, you might be getting truncated data. `DATETIME` has no timezone at all. `TINYINT(1)` is commonly used as a boolean but it's still an integer.
- **SQL Server**: `WITH (NOLOCK)` avoids blocking writers during extraction but reads dirty data (rows mid-transaction). `DATETIME2(7)` 100-nanosecond precision truncates on most destinations. Getting read access to a production SQL Server often involves procurement, security reviews, and a DBA who has 47 other priorities.
- **SAP HANA**: Proprietary SQL dialect. Legally restricted access to some tables (S/4HANA). Varies by SAP module -- extraction patterns that work for B1 may not apply to S/4. If you're extracting from SAP, you already know.

See [Transactional Sources](/book/0103-transactional-sources) for the full terrain.

## Engine Quirks

**BigQuery**

- DML concurrency: max 2 mutating statements per table concurrently, up to 20 queued. Flood it and statements fail outright
- Every DML rewrites entire partitions it touches -- 10K rows across 30 dates = 30 full partition rewrites
- Copy jobs are free for same-region operations
- Streaming inserts: rows may be briefly invisible to `EXPORT DATA` and table copies (typically minutes, up to 90)

**Snowflake**

- `PRIMARY KEY` and `UNIQUE` constraints are not enforced -- they're metadata hints only. Deduplication is your problem
- `VARIANT` from Parquet loads as string, not queryable JSON, until you `PARSE_JSON`
- Result cache: identical queries within 24h return cached results at no warehouse cost
- Grants follow the table object, not the name -- after `SWAP WITH` or `CLONE`, re-grant or use `FUTURE GRANTS`

**ClickHouse**

- `ALTER TABLE ... UPDATE` and `ALTER TABLE ... DELETE` are async -- they return immediately, actual work happens in a background mutation
- `ReplacingMergeTree` deduplicates on merge rather than on insert, so duplicates coexist until the merge scheduler runs; `SELECT ... FINAL` forces read-time dedup at a performance cost
- Small inserts cause a "too many parts" error. Batch inserts into blocks of at least tens of thousands of rows
- `ORDER BY` is required in every MergeTree `CREATE TABLE` and fixed at creation

**Redshift**

- `COPY` from S3 is the only performant bulk load. Row-by-row `INSERT` is orders of magnitude slower
- Automatic VACUUM DELETE runs in the background for most cases, but manual VACUUM may still be needed after heavy bulk deletes or to reclaim sort order
- Sort keys and dist keys are changeable via `ALTER TABLE`, but the background rewrite can be slow on large tables -- plan them at creation
- Hard limit of 1,600 columns per table

## Engine Cheat Sheet

| Engine | Load Method | Partition Mechanism | Mutation Cost | Key Gotcha |
| --- | --- | --- | --- | --- |
| BigQuery | `bq load` / `LOAD DATA` / streaming | Date/integer/ingestion-time | Entire partition rewrite | DML quotas; JSON + Parquet = failure |
| Snowflake | `COPY INTO` from stage | Micro-partitions + clustering keys | Warehouse time per merge | `VARIANT` from Parquet is a string; PK/unique not enforced |
| ClickHouse | `INSERT INTO` (batch) | Partition by expression | Async, no ACID | Duplicates until merge; `FINAL` is expensive |
| Redshift | `COPY` from S3 | Sort key + dist key | Delete + VACUUM cycle | Row-by-row INSERT is orders of magnitude slower |

---
title: "Destinations"
part: "09-appendix"
partTitle: "Part IX - Appendix"
order: 77
number: "9.7"
description: "BigQuery, Snowflake, ClickHouse, Redshift, and PostgreSQL compared as pipeline destinations."
---

[Columnar Destinations](/book/0104-columnar-destinations) covers how columnar engines store, partition, and price data. [Cost Optimization by Engine](/book/0705-cost-optimization-by-engine) covers the cost levers once data is loaded. This page is the decision: which engine for which workload, and what to watch out for when running pipelines against each one.

## Cost Model Comparison

| Engine | Billing model | What you optimize | Cost guardrails |
| --- | --- | --- | --- |
| BigQuery | Per TB scanned (on-demand) or slots (reservations) | Bytes scanned per query | Per-query and per-day byte limits, `require_partition_filter` |
| Snowflake | Per second of warehouse compute | Query runtime, warehouse idle time | Auto-suspend, resource monitors, warehouse sizing |
| ClickHouse | Self-hosted infrastructure, or compute units per minute plus storage (ClickHouse Cloud) | Query speed on fixed hardware | Infrastructure budget |
| Redshift | Per node per hour (provisioned) or RPU-second (Serverless) | Cluster utilization or query compute time | Query monitoring rules, WLM queues |
| PostgreSQL | Self-hosted or managed instance (RDS, Cloud SQL) | Instance size, connection count | Fixed monthly cost regardless of query volume |
| DuckDB / MotherDuck | Free locally; MotherDuck bills compute time by Duckling size, plus storage | Query runtime | Per-second billing, short cooldowns, Duckling size limits |

## BigQuery

**Best for:** serverless pay-per-query, many ad-hoc consumers, Google Cloud native stacks. This is my primary destination -- BigQuery's cost model rewards exactly what these pipelines produce: partition-scoped writes, partition-filtered reads, and bulk loads over row-by-row DML.

**Pipeline strengths:**

- The only engine with query-cost enforcement built into the table definition: with `require_partition_filter`, consumers literally cannot full-scan without a partition predicate
- Copy jobs are free for same-region operations, making partition swap and staging swap nearly zero-cost
- `QUALIFY` is native, so dedup views and compaction queries are clean single statements
- Per-day cost limits prevent runaway retry loops from burning through the budget overnight

**Pipeline weaknesses:**

- DML concurrency caps at 2 concurrent mutating statements per table, with up to 20 queued -- flood it and statements fail outright
- Every MERGE or UPDATE rewrites entire partitions it touches, so a 10-row update across 30 dates triggers 30 full partition rewrites
- JSON columns can't load from Parquet -- use Avro or JSONL for tables with JSON fields
- 10,000 partition limit per table (4,000 per single job), constraining daily-partitioned tables to ~27 years of history
- Rows inserted via the streaming buffer may be invisible to `EXPORT DATA` and table copy jobs for up to 90 minutes -- use batch load jobs instead of streaming inserts if your pipeline chains a load with an immediate copy

## Snowflake

**Best for:** predictable budgets, multi-workload isolation, data sharing, semi-structured data. Good for teams that need warehouse-level isolation between workloads: a small warehouse for extract-and-load, a medium one for analyst queries, a large one for dashboard refreshes, each with its own auto-suspend and budget ceiling.

**Pipeline strengths:**

- `VARIANT` handles arbitrary JSON natively with `:` path notation, no schema needed at load time
- `SWAP WITH` is atomic metadata-only swap -- staging swap completes in milliseconds regardless of table size
- Result cache returns identical queries within 24 hours at zero warehouse cost
- Micro-partition pruning is automatic without explicit partition DDL

**Pipeline weaknesses:**

- `PRIMARY KEY` and `UNIQUE` constraints are metadata hints only -- deduplication is entirely your responsibility
- Grants follow the table object, not the name -- after `SWAP WITH` or `CLONE`, consumers lose access unless you re-grant or use `FUTURE GRANTS`
- Reclustering consumes serverless compute credits in the background; heavily mutated tables accumulate significant charges
- No partition filter enforcement -- consumers can full-scan any table without warning

## ClickHouse

**Best for:** append-heavy analytical workloads, high-frequency incremental loads, real-time dashboards, self-hosted control. ClickHouse is the strongest fit for pipelines that need many cheap incremental loads per day: `ReplacingMergeTree` (RMT) turns every upsert into a pure append and gives you an explicit knob for when to pay the deduplication cost. On a per-incremental-load basis, RMT is more economical than BigQuery's MERGE (which rewrites every partition the batch touches) and Snowflake's MERGE (which burns warehouse time on every run).

**Pipeline strengths:**

- Fastest raw INSERT throughput of any engine on this list -- bulk inserts into `MergeTree` engines are limited by disk I/O, not the engine
- `ReplacingMergeTree` collapses duplicates by key on merge, turning upserts into pure appends -- no MERGE bytes-scanned bill, no partition rewrite. Read-time correctness via `SELECT ... FINAL` (partition-selective and parallel) or an `argMax`/window dedup view
- Self-hosted cost model has no per-query or per-insert charge (ClickHouse Cloud meters compute time) -- high load frequency doesn't increase the bill the way it does on BigQuery's bytes-scanned or Snowflake's warehouse-time models
- `REPLACE PARTITION` is atomic and operates at the partition level without rewriting other partitions
- Materialized views trigger on INSERT, enabling real-time pre-aggregation without a separate scheduling layer

**Pipeline weaknesses:**

- No ACID guarantees for mutations -- `ALTER TABLE ... UPDATE` and `DELETE` are async and run as background mutations. Stay in the RMT append model and avoid them
- Duplicates coexist in RMT until the merge scheduler runs -- correctness on reads requires `FINAL` or a dedup view. Avoid blanket `OPTIMIZE FINAL` on large tables; use partition-scoped optimize on a schedule
- RMT footguns: the version column must **not** be in `ORDER BY` (silently returns duplicates with `FINAL` if it is); partitioning on a column that mutates between versions creates permanent cross-partition duplicates
- `ORDER BY` is fixed at table creation -- changing it requires rebuilding the table
- Small frequent inserts cause "too many parts" errors -- batch aggressively (tens of thousands of rows minimum)

## Redshift

**Best for:** AWS-native shops with existing infrastructure, teams that want PostgreSQL-compatible SQL in a columnar engine. The legacy choice -- still viable for teams already invested in AWS, but BigQuery and Snowflake have moved ahead in pipeline ergonomics around DML flexibility, schema evolution, and operational overhead.

**Pipeline strengths:**

- `COPY` from S3 is fast bulk load with automatic compression, and S3 is the natural staging area for AWS pipelines
- PostgreSQL dialect means familiar SQL for teams coming from transactional databases
- `MERGE` since April 2023, with a narrower syntax than BigQuery/Snowflake ([Upsert / MERGE](/book/0901-sql-dialect-reference#upsert--merge))
- Spectrum queries S3 data directly without loading, useful for cold-tier data

**Pipeline weaknesses:**

- Sort keys and dist keys are changeable via `ALTER TABLE`, but the background rewrite can take hours on large tables -- plan them at creation
- Automatic VACUUM DELETE handles most cleanup, but manual VACUUM may still be needed after heavy bulk deletes or to restore sort order
- Row-by-row `INSERT` is orders of magnitude slower than `COPY` -- every load path must stage through S3
- Hard limit of 1,600 columns per table, and type changes other than widening a VARCHAR require table rebuilds

## DuckDB / MotherDuck

**Best for:** small-to-medium analytical workloads, local-first development, startups that want a warehouse without the bill.

DuckDB is an embedded columnar engine that runs in-process -- no server, no cluster, no infrastructure. MotherDuck adds a cloud layer on top: managed storage, sharing, and read scaling via "Ducklings" (isolated compute instances per user). The combination gives you BigQuery-class query performance on datasets up to a few TB.

**Pipeline strengths:**

- Reads and writes Parquet and CSV natively from S3/GCS/Azure -- no separate load job needed
- `INSERT ON CONFLICT` and `MERGE INTO` (DuckDB 1.4+) support the upsert and merge patterns from [Merge / Upsert](/book/0403-merge-upsert)
- `QUALIFY` is supported -- dedup queries work the same as BigQuery and Snowflake
- Develop locally with the exact same SQL that runs in MotherDuck cloud -- the dev-to-prod gap is zero
- Local DuckDB is free. MotherDuck bills compute time -- $0.60 per compute-unit-hour on Pulse, the smallest Duckling, metered per query, and $2.40 per hour on Standard -- plus $0.04/GB per month of storage. The total bill is often lower than BigQuery's because DuckDB's single-node engine has no distributed overhead, no shuffle

**Pipeline weaknesses:**

- Single-writer architecture by default -- concurrent pipeline runs writing to the same database need external coordination (one run at a time, or separate databases per table). DuckDB 2.0 (October 2026) added a client-server mode that accepts concurrent writers, but it's still very new
- No partitioning in the BigQuery/Snowflake sense. Hive-partitioned Parquet on object storage or min/max index pruning, but no `PARTITION BY` in DDL, no partition-level replace, no `require_partition_filter`
- At multi-TB scale with many concurrent dashboard users, MotherDuck costs converge toward Snowflake territory. The cost advantage is strongest for small teams with moderate data
- Self-hosting DuckDB on a dedicated server (Hetzner, bare metal) is zero-cost-per-query for a single client, but for multi-client pipelines the single-writer constraint means one database file per client with no shared users, roles, access control, or high availability -- at that point the engineering overhead of building isolation exceeds the hosting savings

For self-hosted columnar beyond ClickHouse, **StarRocks** and **Apache Doris** are worth evaluating -- both are FOSS MPP databases with MySQL wire protocol, real MERGE/upsert, ACID transactions, and better write concurrency than ClickHouse. Younger ecosystems, but they solve the concurrent-write limitations that make ClickHouse awkward for mutable extract-and-load workloads.

> [!TIP]
> **PostgreSQL as a destination**
>
> For pipelines with fewer than ~100 tables, PostgreSQL with real PK enforcement, transactional `TRUNCATE`, and cheap `INSERT ON CONFLICT` is simpler and more forgiving than any columnar engine. The complexity tax of columnar only pays off when you need partition pruning, bytes-scanned billing, or warehouse-scale analytics. See [Corridors](/book/0107-corridors).

## Load Pattern Compatibility

How each engine handles the load strategies from Part IV, and what each costs relative to the others. Cost is per-run relative cost for the same data volume -- not absolute pricing, which depends on your contract and usage tier.

| Engine | Full replace ([Full Replace Load](/book/0401-full-replace)) | Append-only ([Append-Only Load](/book/0402-append-only)) | Merge / upsert ([Merge / Upsert](/book/0403-merge-upsert)) | Append-and-materialize ([Append and Materialize](/book/0404-append-and-materialize)) |
| --- | --- | --- | --- | --- |
| **BigQuery** | Partition copy or `CREATE OR REPLACE`. Near-free (copy jobs cost nothing same-region) | `INSERT` via load jobs. Cheapest load operation -- no partition rewrite | `MERGE` rewrites every partition touched. Expensive at scale -- cost proportional to partitions, not rows | `QUALIFY` dedup view + `CREATE OR REPLACE` compaction. Load is cheap (append); read cost depends on log size |
| **Snowflake** | `SWAP WITH` (metadata-only, instant). Free beyond warehouse startup | `COPY INTO` from stage. Fast, warehouse time only | `MERGE` consumes warehouse time. Moderate -- more predictable than BigQuery's partition model | `QUALIFY` dedup view + `CREATE TABLE ... AS` compaction. Warehouse time on reads and compaction |
| **ClickHouse** | `EXCHANGE TABLES` (atomic). Minimal cost on self-hosted | Native strength -- fastest INSERT throughput of any engine | `ReplacingMergeTree` insert -- pure append, no MERGE statement. Cheapest per-load of any engine in this table; read-time correctness via `FINAL` or `argMax` view | `ReplacingMergeTree` is this pattern, natively. Write is free; dedup cost is configurable between background merges, scheduled partition-scoped `OPTIMIZE`, and read-time `FINAL` |
| **Redshift** | Rename swap in a transaction. `TRUNCATE` + `COPY` is fast, but `TRUNCATE` commits on its own and leaves the table empty until the `COPY` ends | `COPY` from S3. Row-by-row `INSERT` is orders of magnitude slower | `MERGE` or DELETE + INSERT in transaction. Moderate -- cluster compute | `QUALIFY` or subquery dedup view + `CREATE TABLE ... AS` compaction. Cluster compute on reads |
| **PostgreSQL** | `TRUNCATE` + `INSERT` in transaction. Atomic, transactional, cheap | Standard `INSERT`. Cheap at moderate volumes | `INSERT ON CONFLICT` with real PK enforcement. Cheapest upsert of any engine -- index lookup per row | Subquery dedup view or materialized view. Read overhead on view; `REFRESH MATERIALIZED VIEW CONCURRENTLY` for zero-downtime |
| **DuckDB** | `CREATE OR REPLACE` or `TRUNCATE` + `INSERT`. Free locally | `INSERT` or `COPY FROM` Parquet. Free locally | `MERGE INTO` (1.4+) or `INSERT ON CONFLICT`. Free locally; MotherDuck bills compute time | `QUALIFY` dedup view + `CREATE OR REPLACE` compaction. Free locally |

## Decision Matrix

| Workload | Recommended | Why |
| --- | --- | --- |
| Many ad-hoc analysts, pay-per-query | BigQuery | Cost scales with actual usage; partition filter enforcement protects the bill |
| Predictable budget, multi-team | Snowflake | Warehouse isolation, fixed compute costs, data sharing |
| Append-heavy, real-time dashboards | ClickHouse | Fastest inserts, materialized views on write |
| High-frequency incremental loads, many upserts per day | ClickHouse | `ReplacingMergeTree` turns upserts into pure appends -- no MERGE cost, no per-insert charge, dedup paid lazily or at read time |
| AWS-native, existing infrastructure | Redshift | Familiar PostgreSQL dialect, `COPY` from S3, Spectrum for cold data |
| Small team, PostgreSQL expertise | PostgreSQL | Cheapest, real constraint enforcement, transactional `TRUNCATE` |
| Startup, small team, moderate data | DuckDB / MotherDuck | Lowest cost, local-first dev, no infrastructure to manage |
| Mixed analytical + operational consumers | Snowflake or BigQuery<br> + PostgreSQL | Columnar for analytics, transactional for point queries ([Hybrid Append-Merge](/book/0405-hybrid-append-merge)) |

> [!TIP]
> **Start with load strategy, not engine**
>
> The decision matrix above is a starting point, but the more productive question is often: which load strategies does my pipeline need, and which engines support them cheaply? If every table can be fully replaced, all six engines work fine and the choice comes down to your cloud provider and team expertise. The engine choice starts to matter when you need high-concurrency MERGE, append-and-materialize with dedup views, or partition-level atomic swaps -- that's when the compatibility table above narrows the field.

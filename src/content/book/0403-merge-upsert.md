---
title: "Merge / Upsert"
part: "04-load-strategies"
partTitle: "Part IV - Load Strategies"
order: 33
number: "4.3"
description: "Match on a key, update if exists, insert if new. The workhorse of incremental loading -- and the most expensive operation in columnar engines."
---

> **One-liner:** Match on a key, update if exists, insert if new. The workhorse of incremental loading -- and the most expensive operation in columnar engines.

The extraction side ([Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction), [Stateless Window Extraction](/book/0303-stateless-window-extraction)) produces a batch of changed rows. The destination already has prior versions of some of those rows. The load needs to reconcile: insert the new ones, update the existing ones, and leave everything else untouched.

## MERGE Across Engines

The syntax varies, the semantics are the same -- match on a key, decide between INSERT and UPDATE:

```sql
-- destination: columnar (BigQuery / Snowflake)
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

```sql
-- destination: transactional (PostgreSQL)
INSERT INTO orders (order_id, status, total, created_at, updated_at)
SELECT order_id, status, total, created_at, updated_at
FROM _stg_orders
ON CONFLICT (order_id)
DO UPDATE SET
  status = EXCLUDED.status,
  total = EXCLUDED.total,
  updated_at = EXCLUDED.updated_at;
```

```sql
-- destination: transactional (MySQL 8.0.19+)
INSERT INTO orders (order_id, status, total, created_at, updated_at)
SELECT order_id, status, total, created_at, updated_at
FROM _stg_orders AS new
ON DUPLICATE KEY UPDATE
  status = new.status,
  total = new.total,
  updated_at = new.updated_at;
```

All three produce the same result: rows that existed get overwritten, rows that didn't get inserted.

![A 4-row staging batch is merged into orders on order_id: 1001 and 1003 already exist in the destination, so they are MATCHED and updated with the staging values. Orders 1005 and 1006 don't exist, so they are NOT MATCHED and inserted. Orders 1002 and 1004 are not in the batch and stay untouched.](/book/0403-merge-mechanics.svg)

The maintenance cost is in the column lists. A table with 5 columns is manageable; a table with 80 columns means 80 entries in the INSERT, 80 in the VALUES, and 79 in the UPDATE SET (everything except the key). Add a column to the source and you need to update three places in BigQuery/Snowflake, two in PostgreSQL. Multiply by however many tables you're loading this way and the MERGE statement itself becomes a schema-drift vector -- the exact failure mode covered in [MERGE and Schema Evolution](/book/0403-merge-upsert#merge-and-schema-evolution). Most production pipelines generate these statements dynamically from the staging table's schema at runtime, which eliminates the drift but requires a builder function per engine dialect. See [Upsert / MERGE](/book/0901-sql-dialect-reference#upsert--merge) for per-engine syntax helpers and [Dynamic MERGE Generation](/book/0901-sql-dialect-reference#dynamic-merge-generation) for help on that builder function.

## Cost Anatomy

In transactional engines, MERGE cost scales with the batch size -- the engine looks up each incoming row by primary key (index seek), decides INSERT or UPDATE, and writes the result. A 10K-row batch against a 50M-row table does 10K index lookups and 10K writes. Cheap.

In columnar engines, the cost structure is fundamentally different. BigQuery's MERGE reads the **entire destination table** (or at minimum every partition that the batch touches) to find matches, then rewrites those partitions with the merged result. A 10K-row batch that touches 30 date partitions rewrites all 30 partitions in full -- even if 9,990 of the 10K rows land in a single partition. The read + rewrite cost dominates, and it scales with table size and partition spread, not batch size.

> [!WARNING]
> **BigQuery MERGE partition cost**
>
> Every `UPDATE`, `DELETE`, or `MERGE` in BigQuery rewrites every partition it touches -- not just the affected rows within each partition. If your batch contains rows spread across 30 dates, that's 30 full partition rewrites. Keep load batches aligned to as few partitions as possible. See [Columnar Destinations](/book/0104-columnar-destinations) for per-engine DML behavior.

Snowflake rewrites affected micro-partitions, which is more granular than BigQuery's date-partition model but still means a MERGE touching scattered micro-partitions across the table is significantly more expensive than one touching a contiguous range.

![The same 3-row MERGE against a 50M-row orders table on two engines. In a transactional engine (PostgreSQL, MySQL) the primary key index finds each row, so the cost is 3 index seeks plus 3 row writes and scales with batch size. In a columnar engine (BigQuery, Snowflake) the MERGE scans all partitions to find matches and rewrites the 3 partitions it touches in full, so the cost scales with table size and partition spread, not batch size.](/book/0403-merge-cost.svg)

## Key Selection

The merge key determines how the destination identifies "the same row." Two options:

**Natural key** -- a column that uniquely identifies the entity at the source: `order_id`, `invoice_id`, `customer_id`. This is the default and the simplest choice when the source has a single-column primary key. Compound natural keys (`order_id + line_num`) work too but make the ON clause larger.

**Surrogate key** -- a hash or synthetic key generated during extraction (see [Synthetic Keys](/book/0502-synthetic-keys)). Necessary when the source has no stable primary key, when the natural key is compound and unwieldy, or when multiple sources feed the same destination table and keys can collide.

> [!CAUTION]
> **Non-unique keys compound duplicates**
>
> If the merge key matches more than one row in the destination, the behavior is engine-dependent and **always bad**. PostgreSQL's `ON CONFLICT` requires the conflict target to be a unique index -- non-unique columns can't be used. BigQuery and Snowflake silently update all matching rows, which means a single source row can overwrite multiple destination rows. Ensure the merge key is unique in the destination, or duplicates will compound on every run -- see [Duplicate Detection](/book/0613-duplicate-detection).

> [!WARNING]
> **Unenforced PKs cause silent data loss**
>
> If the source has no unique constraint on what you're using as the merge key, two rows can share the same key value. The merge collapses them into one -- the second overwrites the first, and the destination ends up with fewer rows than the source. **This is data loss** and it's invisible: the pipeline reports success, row counts look close enough, and the missing rows only surface when someone reconciles at the record level. **Verify uniqueness on the actual data** before committing to a merge key ([The Lies Sources Tell](/book/0105-the-lies-sources-tell)). If the source genuinely has duplicate PKs, you need a synthetic key ([Synthetic Keys](/book/0502-synthetic-keys)).

## Full Row Replace vs. Partial Update

Cloning the source exactly is the goal -- `DO UPDATE SET (all columns)` is the simplest approach and matches that goal. Every MERGE overwrites the entire row with the source's current state, which means the destination always reflects the source regardless of which columns changed.

```sql
-- destination: transactional (PostgreSQL)
INSERT INTO orders (order_id, status, total, created_at, updated_at)
SELECT order_id, status, total, created_at, updated_at
FROM _stg_orders
ON CONFLICT (order_id)
DO UPDATE SET
  status = EXCLUDED.status,
  total = EXCLUDED.total,
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at;
```

Partial updates -- `DO UPDATE SET status = EXCLUDED.status` while leaving other columns untouched -- earn their complexity only when partial column loading ([Partial Column Loading](/book/0209-partial-column-loading)) forces them. If you're extracting all columns, update all columns. Deciding which columns "matter" is a business decision that breaks the syntactic boundary ([What Is Syntactic Transformation](/book/0102-what-is-conforming)).

## Delete-Insert as a MERGE Alternative

An alternative to a true MERGE is delete-insert: delete all destination rows that match the incoming batch's keys, then insert the full batch. The result is identical (destination ends up with the source's current state for every key in the batch), but the execution plan avoids the columnar MERGE cost on engines where DELETE + INSERT is cheaper than a single MERGE statement.

```sql
-- destination: columnar
-- Delete-insert pattern
BEGIN TRANSACTION;

DELETE FROM orders
WHERE order_id IN (SELECT order_id FROM _stg_orders);

INSERT INTO orders
SELECT * FROM _stg_orders;

COMMIT;
```

Whether delete-insert beats MERGE depends on the engine:

| Engine | Recommendation | Why |
| --- | --- | --- |
| BigQuery | Delete-insert | Both MERGE and delete-insert rewrite every partition they touch -- for scattered key-based deletes the cost is comparable. The advantage is concurrency: `MERGE`, `UPDATE`, and `DELETE` share a limit of 2 concurrent operations per table (additional statements queue), while INSERT has no such limit, so delete-insert only holds a slot for the DELETE half. Inside a transaction you give that up for atomicity: only one mutating transaction runs per table. Under load, MERGE queuing can push lag from minutes to hours. |
| ClickHouse | `ReplacingMergeTree` append | No native MERGE. Insert every batch into an RMT table -- the load is a pure append with no per-insert cost. Dedup happens on background merges, with a per-table policy: read through `FINAL` (partition-selective and parallel) or an `argMax`/window dedup view, and trigger partition-scoped `OPTIMIZE TABLE ... PARTITION ... FINAL` on a schedule for hot partitions that get heavy reads. |
| Snowflake | MERGE if clustered | A well-clustered target table lets MERGE prune 99%+ of micro-partitions, making the scan cheap. Without clustering on the join key, both approaches scan everything -- and delete-insert avoids the MATCHED/NOT MATCHED overhead. Snowflake Gen2 warehouses (2025) run MERGE up to 4.4x faster by Snowflake's own benchmark, at a higher credit rate per hour. |
| Redshift | Delete-insert | Redshift supports native MERGE (added 2023), but its optimizer still favors delete-insert for large batch upserts -- the MERGE path doesn't prune distribution slices as efficiently. For small batches MERGE is fine; for bulk loads, stick with delete-insert in a transaction. |
| PostgreSQL | `ON CONFLICT` | `ON CONFLICT DO UPDATE` is a single-pass operation with index-only lookups. Delete-insert rebuilds all index entries for every affected row. Use delete-insert only for partition-scoped replacements where the entire range is being reloaded. |
| MySQL | `ON DUPLICATE KEY` | Preserves auto-increment PKs, narrower locks than `REPLACE INTO`. Delete-insert has more predictable locking under concurrency but requires explicit transactions. |
| SQL Server | Delete-insert | MERGE has residual bugs (race conditions without `HOLDLOCK`, assertion errors on partitioned tables) and produces a single execution plan for all branches, which can't be tuned independently. |

The pattern in the codeblock above uses `WHERE order_id IN (SELECT ...)`, which scopes the DELETE to matching keys -- the rows are scattered across partitions, so every touched partition gets rewritten. This is the incremental case. For partition-scoped full replacement (an immutable date range), see [Partition Swap](/book/0401-full-replace#partition-swap) where the DELETE covers whole partitions and is free on BigQuery.

## MERGE and Schema Evolution

A new column appears in the source. What happens to the MERGE?

**Column-explicit MERGE** (listing columns in the INSERT and UPDATE clauses) silently ignores the new column -- the MERGE succeeds, but the new column's data is dropped on every load. The destination never gets it, and nothing alerts you to the gap.

**`SELECT *` extraction + dynamic MERGE** (building the MERGE statement from the staging table's schema at runtime) fails with a column mismatch if the staging table has a column that doesn't exist in the destination. The error is loud, which is better than silent data loss, but it breaks the pipeline.

Neither outcome is good. Schema evolution needs handling **before** the MERGE executes:

1. **Detect** -- compare the staging table's schema against the destination's schema before running the MERGE. New columns, dropped columns, and type changes are all detectable at this point.
2. **Decide** -- a schema policy determines the response. Two modes are compatible with faithful replication:

| Entity | `evolve` | `freeze` |
| --- | --- | --- |
| New column | Add it via `ALTER TABLE` | Raise error |
| Type change | Widen if compatible | Raise error |

Some loaders offer `discard_row` and `discard_value` modes that drop data silently when the schema doesn't match. These are semantic transformation decisions, deciding what data to keep based on schema fit, and they break the syntactic boundary ([What Is Syntactic Transformation](/book/0102-what-is-conforming)). If the source sent it, the destination should have it. Either accept the change or reject the load; don't silently drop data.

1. **Apply** -- if the policy is `evolve`, add the column to the destination (`ALTER TABLE ADD COLUMN`) before the MERGE runs. If it's `freeze`, the pipeline stops and alerts.

I run `evolve` on both -- new columns and type changes. If a type widening breaks something downstream, that's a conversation between the source team and the downstream consumers; the pipeline's job is to land what the source sends, not to gatekeep schema changes. The conservative alternative is `evolve` for new columns and `freeze` for type changes, which stops the pipeline on any type change and forces someone to approve the widening before data flows. See [Data Contracts](/book/0609-data-contracts) for formalizing either policy into enforceable contracts, and [Columnar Destinations](/book/0104-columnar-destinations) for how each engine handles `ALTER TABLE ADD COLUMN`.

> [!WARNING]
> **Column-explicit MERGE silently freezes schema**
>
> If your MERGE statement lists columns explicitly and you don't have a detection step before it, the destination schema is frozen at whatever columns existed when the MERGE was written. New source columns are silently dropped on every load, type changes are never propagated, and the destination drifts further from the source with every schema change. Either build the MERGE dynamically from the staging schema, or add a schema comparison step that catches drift before the MERGE executes.

## Staging Deduplication

The extraction batch can contain duplicates: the overlap buffer from [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction) when several runs share a staging table, the dual cursor overlap from [Create vs Update Separation](/book/0310-create-vs-update-separation), or simply a source that returns the same row twice within the extraction window.

If the staging table contains two rows with the same merge key, the behavior is engine-dependent:

- **BigQuery** raises a runtime error: "UPDATE/MERGE must match at most one source row for each target row"
- **Snowflake** raises an error too, unless `ERROR_ON_NONDETERMINISTIC_MERGE` is set to `FALSE` -- then one wins, but which one is undefined
- **PostgreSQL** raises an error: "ON CONFLICT DO UPDATE command cannot affect row a second time"
- **MySQL** `ON DUPLICATE KEY UPDATE` processes rows in order, so the last one wins -- but "in order" depends on the staging query's sort

Deduplicate the staging table before the MERGE to avoid all four problems:

```sql
-- destination: columnar
-- Keep the latest version of each key in staging
CREATE OR REPLACE TABLE _stg_orders_deduped AS
SELECT *
FROM _stg_orders
QUALIFY ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY updated_at DESC) = 1;
```

Some loaders deduplicate staging automatically when a primary key is defined on the resource. If yours doesn't, or if you're building the pipeline yourself, add this step explicitly.

## By Corridor

> [!NOTE]
> **Transactional to columnar**
>
> **MERGE is the most expensive DML operation in columnar engines**. The cost scales with the number of partitions touched, not the batch size. Minimize partition spread in each batch, consider delete-insert as an alternative, and evaluate whether [Append and Materialize](/book/0404-append-and-materialize) (append + dedup view) is cheaper -- **it usually is**, because most tables are read far less often than they're loaded, and the dedup scan on read is cheaper than a MERGE on every write.

> [!NOTE]
> **Transactional to transactional**
>
> `INSERT ... ON CONFLICT` is **very** cheap -- each row is an index lookup + point write. Cost scales linearly with batch size. The primary key index handles conflict detection efficiently. For large batches (100K+ rows), load into a staging table first and run the `INSERT ... SELECT ... FROM staging ON CONFLICT ...` as a single statement rather than row-by-row inserts.

---
title: "Full Replace Load"
part: "04-load-strategies"
partTitle: "Part IV - Load Strategies"
order: 31
number: "4.1"
description: "Drop and reload. The simplest load strategy and the default -- stateless, idempotent, no merge logic."
---

> **One-liner:** Drop and reload. The simplest load strategy and the default -- stateless, idempotent, no merge logic.

## Scope Alignment

The extraction patterns in Part II give you a dataset -- full table, scoped range, set of partitions -- and this chapter covers the destination-side mechanics: how to swap it in.

The fundamental constraint is scope alignment: **what you replace must match what you extracted.** All with all (full table extraction replaces the full table), or parts with parts (partition extraction replaces exactly those partitions). What breaks is replacing all with some -- if you truncate the destination and load only rows where `updated_at >= :last_run`, every row that wasn't recently modified vanishes. This is the simpler case.

The less obvious case is partition swap. Replacing a partition looks safe -- it's parts with parts -- but only when the partition key is immutable. If you partition on `event_date` or `created_at`, a row that landed in the `2026-03-01` partition stays there forever; re-extracting and replacing that partition is a clean swap with no data loss. But if the partition key is mutable -- say you partition on `updated_at` -- a row updated today jumps from last week's partition into today's. You re-extract and replace today's partition, which captures the current version, but the stale copy in last week's partition stays behind untouched. Now you have duplicates, or stale data, depending on how consumers query it. Mutability is what separates "I can replace this slice" from "I have to merge or upsert it," and it applies to partitions just as much as it applies to full tables. When the partition key can change, you need merge or append strategies instead (see [Merge / Upsert](/book/0403-merge-upsert), [Append and Materialize](/book/0404-append-and-materialize)).

The naive TRUNCATE + INSERT leaves a window where the table is empty -- bad if anyone's querying it. Safer mechanisms exist, and the choice depends on how much downtime is acceptable and how much validation you want before committing.

![Two full replace mechanisms. Staging swap, for the full table: extract all rows into _stg_orders, validate there, then swap it into orders, so consumers see complete old data until the swap and complete new data after, with no empty window. Partition swap, for a bounded range: extract only Mar 4-6 into stg_events, validate, then swap that single range into events while the other partitions stay untouched.](/book/0401-full-replace-load.svg)

## Why Not Truncate + Insert?

The naive approach is `TRUNCATE TABLE orders; INSERT INTO orders SELECT * FROM stg_orders`. The two operations aren't atomic -- between TRUNCATE and INSERT, the table is empty, and any consumer querying `orders` sees zero rows. If the INSERT fails halfway (connection drop, disk full, timeout), you're left with a partially loaded table and no way back, because the TRUNCATE already committed. On MySQL and Redshift it commits even inside a transaction.

On PostgreSQL, SQL Server, Snowflake, and BigQuery `TRUNCATE` is transactional, so wrapping both in a transaction gives you atomicity for free. But even there, staging swap is strictly better -- you get the same atomicity plus a validation step before the data reaches production. Use staging swap instead.

## Staging Swap

Load into a staging table, validate, then swap to production. Consumers see complete data throughout -- the old version until the swap, the new version after.

The validation step between load and swap is the key advantage over truncate + insert. If the extraction returned garbage -- zero rows from a silent failure, a schema change that dropped columns, a type mismatch that cast everything to NULL -- you catch it before it reaches production.

The swap mechanism varies by engine: Snowflake has `ALTER TABLE SWAP WITH` (atomic, metadata-only), PostgreSQL uses `ALTER TABLE RENAME` inside a transaction, BigQuery uses `bq cp` or DDL rename. See [Staging Swap](/book/0203-staging-swap) for the per-engine mechanics, including the parallel schema convention for managing staging tables at scale.

## Partition Swap

When the table is partitioned and you're replacing a slice -- yesterday's data, last week's events, a backfill of a specific month -- partition swap replaces only the affected partitions while leaving the rest untouched.

```sql
-- destination: snowflake / redshift
BEGIN;
DELETE FROM events
WHERE event_date BETWEEN :start_date AND :end_date;
INSERT INTO events SELECT * FROM stg_events;
COMMIT;
```

```bash
# destination: bigquery
# Partition copy -- near-metadata operation, near-free
# (single quotes: the shell would expand the $ in the partition decorator)
bq cp --force \
  'project:dataset.stg_events$20260307' \
  'project:dataset.events$20260307'
```

The cost advantage is proportional to the scope: replacing 7 partitions out of 3,000 touches 0.2% of the table, while a full staging swap rewrites the entire thing. See [Partition Swap](/book/0202-partition-swap) for extraction-side mechanics, per-engine atomicity guarantees, and the partition alignment pitfalls.

## DROP vs TRUNCATE vs DELETE

Three ways to clear destination data before loading, each with different behavior:

| Operation | What it removes | DDL or DML | Transactional? | Speed |
| --- | --- | --- | --- | --- |
| `DROP TABLE` | Schema + data | DDL | Only PostgreSQL, SQL Server, Redshift | Instant -- metadata only |
| `TRUNCATE TABLE` | All rows, keeps schema | DDL | Not on MySQL or Redshift | Fast -- no per-row logging |
| `DELETE FROM table` | All rows, keeps schema | DML | Yes | Slow -- logs every row |

`DROP` is used in staging swap workflows: drop the old production table, rename staging into its place. The risk: if the rename fails mid-way, the table vanishes. Wrapping both in a transaction (PostgreSQL, SQL Server, Redshift) eliminates this gap. Snowflake commits every DDL statement on its own, so use `SWAP WITH` there.

`TRUNCATE` is used in truncate + insert workflows. It deallocates storage without logging individual row deletions, which makes it orders of magnitude faster than DELETE on large tables. A 50M-row table that takes 30 minutes to DELETE completes a TRUNCATE in under a second -- the difference is that DELETE generates WAL/redo entries for every row while TRUNCATE resets the storage allocation in one operation.

`DELETE FROM table` (without a WHERE clause) achieves the same result as TRUNCATE but with full transactional semantics -- you can roll it back. The cost is the per-row logging: on a transactional destination, the WAL/redo log grows by the size of the table. On BigQuery, a full-table DELETE is billed for the whole table. Use it only when you need the rollback guarantee and the table is small enough that the logging cost is acceptable.

> [!TIP]
> **TRUNCATE vs DELETE in columnar engines**
>
> BigQuery `TRUNCATE` is a metadata operation that resets the table instantly at zero cost. A full-table `DELETE` (BigQuery requires the clause, so `WHERE true`) charges for every byte in the table. Snowflake `TRUNCATE` and `DELETE` both preserve data for Time Travel during the retention period. To skip Time Travel storage, set `DATA_RETENTION_TIME_IN_DAYS = 0` before truncating -- but that disables Time Travel recovery, and permanent tables still hold 7 days of Fail-safe. Choose based on whether you need the recovery window.

## Choosing a Mechanism

| Situation | Mechanism |
| --- | --- |
| Full table replacement | Staging swap |
| Partitioned table, replacing a bounded range | Partition swap |

Both are idempotent -- rerunning the same extraction and load produces the same destination state regardless of how many times you run it, with no accumulated state, no cursor, and no merge logic (see [Idempotency](/book/0109-idempotency)). The shared failure mode is loading bad data into production before catching the problem, which the staging swap's validation step prevents.

> [!CAUTION]
> **Validate before you swap -- an empty staging table is a silent wipe**
>
> A source timeout, a broken query, or a permission change can return zero rows without raising an error. If the pipeline swaps that empty result into production, the table is gone -- truncate + insert leaves it empty, staging swap replaces it with nothing, partition swap deletes the target range and inserts zero rows. Always check that the staging table has a sane row count before committing the swap. A simple `SELECT COUNT(*) FROM stg_orders` compared against a threshold (previous count, minimum expected, or percentage of the current production table) is enough to catch it.

## By Corridor

> [!NOTE]
> **Transactional to columnar**
>
> Staging swap is the standard. Partition swap for partitioned tables where only a slice needs replacing. On BigQuery, prefer `bq cp` over DML for both staging swap and partition swap -- copy jobs are free (no slot consumption, no bytes-scanned charge) for same-region operations.

> [!NOTE]
> **Transactional to transactional**
>
> Both mechanisms work cleanly. PostgreSQL's transactional DDL means the `RENAME` approach inside a transaction is atomic and instant. One caveat: foreign keys referencing the production table keep pointing at the old table after the rename. Drop and recreate constraints as part of the swap if other tables reference the target.

We've seen empty staging tables replace production data in at least three different ways. An incremental extraction that truncated the destination before loading only its narrow window -- turning what looked like an incremental job into a full replace that left the table with a few hours of data. Staging tables truncated as part of a swap pattern and then never filled because the extraction timed out, so the empty table got promoted to production. And once a client gave us what they called a "replication database" that turned out not to be a replica at all -- the source tables were periodically truncated, so our full scan faithfully cloned empty tables into the destination. That last one took weeks of evidence gathering to convince the client the problem was on their side.

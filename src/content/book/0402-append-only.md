---
title: "Append-Only Load"
part: "04-load-strategies"
partTitle: "Part IV - Load Strategies"
order: 32
number: "4.2"
description: "Source is immutable -- rows are inserted, never updated or deleted. Append to the destination with pure INSERT, no MERGE needed."
---

> **One-liner:** Source is immutable -- rows are inserted, never updated or deleted. Append to the destination with pure INSERT, no MERGE needed.

`events`, `inventory_movements`, and clickstream tables only grow. Rows are inserted once and never modified or deleted. A MERGE on every load -- matching on a key, checking for existence, deciding between INSERT and UPDATE -- is unnecessary work when the source **guarantees** that every extracted row is new.

The append-only load skips all of that: extract the new rows, INSERT them into the destination, done. No key matching, no partition rewriting, no update logic -- which also makes it the most naive and fragile load strategy in the book.

## The Pattern

The extraction side uses a sequential ID cursor ([Sequential ID Cursor](/book/0305-sequential-id-cursor)) or a `created_at` timestamp cursor ([Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction)) to scope the new rows:

```sql
-- source: transactional
SELECT *
FROM events
WHERE event_id > :last_id;
```

The load side is a pure INSERT:

```sql
-- destination: columnar
INSERT INTO events
SELECT * FROM _stg_events;
```

No `ON CONFLICT`, no `MERGE`, no `MATCHED` / `NOT MATCHED` logic. The destination table grows monotonically, just like the source.

![Append-only load of the events table. The cursor sits at event_id 503, so only the new rows 504 and 505 are extracted and written to the destination with a pure INSERT. Rows 501 to 503 are already loaded and are never read, matched or rewritten, so the cost scales with batch size, not table size.](/book/0402-append-only-load.svg)

## Why This Is the Cheapest Load

In columnar engines, `MERGE` reads the existing table to find matches, then rewrites the affected partitions with the merged result -- even when every row in the batch is new. On a table with 500M rows and 50K new rows per run, the MERGE still scans the destination side of the join to confirm that none of the 50K exist. That scan is the cost floor of any MERGE operation, regardless of how many rows actually match.

A pure APPEND writes the new rows into a new partition (or appends to the current one) without reading anything that already exists. BigQuery `INSERT` jobs write to new storage blocks without touching existing partitions. Snowflake appends to micro-partitions. The cost scales with the batch size, not the table size -- 50K rows cost the same whether the destination has 1M rows or 500M.

> [!WARNING]
> **Verify the source is actually immutable**
>
> Before committing to this pattern, confirm that "events are never updated" is a **hard rule**, not a soft one ([Hard Rules, Soft Rules](/book/0106-hard-rules-soft-rules)). Unless the schema enforces it, someone will eventually run an UPDATE on `events` -- a bulk correction, an admin fix, a backfill that modifies existing rows -- and the append-only load will miss the change entirely. Check with the source team, and keep the periodic full replace ([Full Scan Strategies](/book/0201-full-scan-strategies)) as a safety net.

## When "Append-Only" Produces Duplicates

Three scenarios where a pure APPEND loads the same row twice:

**Pipeline retry.** The extraction succeeded and the load partially completed, but the cursor didn't advance because the run was marked as failed. The retry re-extracts the same batch, and the rows that already loaded appear again.

**Overlap buffer.** [Sequential ID Cursor](/book/0305-sequential-id-cursor) recommends a small overlap (`event_id >= :last_id - 100`) to absorb out-of-order sequence commits. The overlap region is extracted on every run by design.

**Upstream replay.** The source system replays events -- a Kafka consumer rewinds, an API returns the same batch on retry, a file is redelivered. The rows are identical to ones already loaded, but the extraction can't tell.

### Handling Duplicates

Two approaches, depending on the destination engine:

**Transactional destinations** -- reject at load time:

```sql
-- destination: transactional
INSERT INTO events (event_id, event_type, event_date, payload)
SELECT event_id, event_type, event_date, payload
FROM _stg_events
ON CONFLICT (event_id) DO NOTHING;
```

`ON CONFLICT DO NOTHING` silently drops duplicates that already exist in the destination. The primary key does the deduplication, and the load cost is negligible because the rejected rows don't generate writes.

**Columnar destinations** -- deduplicate at read time:

```sql
-- destination: columnar
-- View that exposes only the latest version of each row
CREATE OR REPLACE VIEW events_current AS
SELECT *
FROM events
QUALIFY ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY _extracted_at DESC) = 1;
```

BigQuery and Snowflake don't enforce primary keys, so duplicates will land in the table and the deduplication happens downstream through a view or materialized table. This is the foundation of the [Append and Materialize](/book/0404-append-and-materialize) pattern -- the difference is that [Append and Materialize](/book/0404-append-and-materialize) applies it to mutable data (every version of a row), while here the duplicates are accidental copies of the same immutable row. For your destination, it's the same thing.

> [!WARNING]
> **Don't MERGE to deduplicate immutable data**
>
> Switching from APPEND to MERGE because "duplicates might happen" throws away the cost advantage of append-only loading completely. Handle duplicates at the edges -- `ON CONFLICT DO NOTHING` on transactional destinations, a dedup view on columnar -- and keep the load path cheap.

## The Fragility of Append-Only

The cost advantage of this pattern depends entirely on the source being immutable -- and that assumption is fragile. The moment someone runs an UPDATE on `events`, or a backfill modifies existing rows, or a correction script touches historical data, the append-only contract is broken and every row that changed sits silently wrong in the destination.

The recovery path is expensive. You either switch to [Merge / Upsert](/book/0403-merge-upsert) (which rewrites partitions on every load), add a dedup-and-reconcile layer from [Append and Materialize](/book/0404-append-and-materialize), or run a full replace from [Full Replace Load](/book/0401-full-replace) to reset the destination. What was the cheapest load pattern in the book becomes one of the most expensive the moment the assumption breaks, because the pipeline has no mechanism to detect or correct the mutation -- it just keeps appending new rows while the old ones stay wrong.

Before choosing this pattern, ask how confident you are that the source will stay immutable -- not today, but across schema changes, team turnover, and the admin script someone will write at 2am during an incident. If the answer is "pretty confident but not certain," a periodic full replace via [Full Replace Load](/book/0401-full-replace) is the safety net, and its cadence should reflect how much damage a silent mutation would cause before the next reload.

In our experience, nothing outside our direct control is truly append-only, so we treat every external append-only table with suspicion regardless of what the source team promises. The practical middle ground is treating it as a strictly monotonically increasing table with incremental extraction during the week and a full replace once or twice a week to catch whatever was quietly mutated or deleted behind us.

## Partitioning by Date

Append-only tables are a natural fit for date-based partitioning: `events` partitioned by `event_date`, `inventory_movements` by `movement_date`. Each run's new rows land in the partition corresponding to their date, and old partitions are never touched.

This alignment gives you two operational advantages:

- **Backfill** is a partition replace: re-extract a date range, load into the corresponding partitions using [Full Replace Load](/book/0401-full-replace), done. The rest of the table is untouched.
- **Cost control** in columnar engines: queries that filter on `event_date` scan only the relevant partitions. Without partition pruning, a query over yesterday's events scans the entire table.

> [!WARNING]
> **Late-arriving events land in past partitions**
>
> An event with `event_date = 2026-03-10` arriving on `2026-03-14` lands in the March 10 partition. If that partition was already "closed" by a retention policy or a downstream process that assumed it was complete, the late arrival is either lost or creates an inconsistency. See [Late-Arriving Data](/book/0309-late-arriving-data) for overlap sizing that absorbs this.

## By Corridor

> [!NOTE]
> **Transactional to columnar**
>
> Pure APPEND is the cheapest load operation available -- no partition rewriting, no key matching. BigQuery charges an INSERT for the bytes it reads from staging, not for the destination table, and load jobs are free. Snowflake appends to micro-partitions without compaction cost at load time. Dedup view adds read cost only when queried, not on every load.

> [!NOTE]
> **Transactional to transactional**
>
> `INSERT ... ON CONFLICT DO NOTHING` handles duplicates at load time with minimal overhead. The primary key index absorbs the conflict check. For high-volume append tables (`events` with millions of rows per day), ensure the destination is partitioned and that `autovacuum` keeps up with the insert rate.

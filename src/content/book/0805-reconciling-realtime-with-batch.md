---
title: "Reconciling Realtime With Batch"
part: "08-realtime-on-top-of-batch"
partTitle: "Part VIII - Realtime on Top of Batch"
order: 70
number: "8.5"
description: "The stream will miss something eventually. Measure how far behind it is, compare it with the batch, and let every full replace reset it."
---

> **One-liner:** The stream will miss something eventually. Measure how far behind it is, compare it with the batch, and let every full replace reset it.

## How a Stream Fails

A failed batch leaves a failed run: an error, a red square in the orchestrator. A stream that stops leaves yesterday's data in place and a process that may still say "running". There's no run to fail, so you have to measure other things -- and look at them before the source runs out of disk.

## Two Lags

Measure the delay on both sides, because they fail separately:

- **Capture lag**: how much of the source's log the stream hasn't confirmed yet, in bytes.
- **Landing lag**: how old the most recent change in `orders_changes` is, in seconds.

On PostgreSQL the first one is a query on the slot:

```sql
-- source: transactional
-- engine: postgresql
SELECT
  slot_name,
  active,
  wal_status,        -- reserved, extended, unreserved, lost
  inactive_since,
  pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn) AS lag_bytes,
  pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn) AS retained_bytes
FROM pg_replication_slots
WHERE slot_type = 'logical';
```

Landing lag has a trap: a table that nobody touches at 3 AM looks identical to a dead stream. Publish a small `heartbeat` table with the rest and update its only row every minute (you'll need write permission on that one table). If the heartbeat stops arriving, the stream is down.

The heartbeat also fixes a problem at the source. A slot belongs to one database, but the WAL is shared by the whole server -- a slot on a quiet database next to a busy one has nothing to confirm, so it retains the busy one's log. Debezium has `heartbeat.action.query` for this.

Record both lags in the health table ([The Health Table](/book/0602-health-table)), one row per stream every few minutes, and alert on them like any other freshness SLA ([SLA Management](/book/0604-sla-management)).

## The Abandoned Slot

A PostgreSQL slot keeps every WAL file its reader hasn't confirmed, even if the reader no longer exists. Switch the stream off without dropping the slot and the source piles up WAL until its disk is full and the server goes down. By default there's no limit.

![Retained WAL on the source over time. After the reader stops, the retained log grows. Without a limit it reaches the size of the disk and the source goes down. With max_slot_wal_keep_size it stops at the limit, the slot is lost, and the stream needs a new position and a full replace. The alert fires well before the limit.](/book/0805-abandoned-slot.svg)

Set the limit before creating the first slot:

```ini
# postgresql.conf
max_slot_wal_keep_size = 50GB          # default -1: no limit
idle_replication_slot_timeout = 2d     # PostgreSQL 18+, default 0: disabled
```

Set it above the WAL your source writes during the longest outage you want to survive, and below the free disk. When a slot goes over the limit, PostgreSQL drops the log it was protecting and the slot is lost, which costs you a full replace. Take that trade -- a full replace is cheaper than taking down production. Alert on `retained_bytes` well before the limit.

SQL Server has the same exposure through CDC: if the capture job stops, the transaction log can't be truncated, not even in simple recovery. MySQL does the opposite: it purges the binlog when it expires, so the source is safe but you lose your position. Change Tracking behaves like MySQL here.

> [!CAUTION]
> **Don't leave the slot behind**
>
> Stopping the process releases nothing on the source. Make `pg_drop_replication_slot` part of switching realtime off, in the same script that points `orders_live` back at the batch, and check `pg_replication_slots` now and then for slots nobody recognizes.

## Schema Changes Mid-Stream

The source team deploys a migration at 11 AM, with the stream running. What you receive depends on the engine:

- **PostgreSQL** doesn't send the `ALTER TABLE`. The next change simply arrives with a different set of columns.
- **MySQL** writes the DDL to the binlog as a statement, so the reader has to parse it.
- **SQL Server CDC** ignores a new column until you create a second capture instance, and fills a dropped one with NULL.
- **Change Tracking, key journals and HANA without triggers** read the row back from the table, so the new column is there the next time you read it.

In all of them, rows that nobody touches after the migration never go through the stream. If the new column has a default, you only get it for the rows that change later. Apply the policy you already have for the batch ([Schema Evolution Policies](/book/0609-data-contracts#schema-evolution-policies)): let new columns through, and for anything else stop that table's stream and let consumers read the batch. The next full replace brings the new schema with every row filled, and the stream resumes from its position.

## Comparing Both

Every full replace is a chance to check the stream. The batch carries the position it was read at, so for every order whose latest change is at or before that position, both sides have to agree:

```sql
-- destination: columnar
-- engine: bigquery
-- Run after the full replace, once the stream has passed :batch_position
WITH latest AS (
  SELECT order_id, status, _is_deleted, _log_position
  FROM orders_changes
  QUALIFY ROW_NUMBER() OVER (
    PARTITION BY order_id
    ORDER BY _log_position DESC, _change_seq DESC
  ) = 1
)
SELECT
  COUNT(*) AS compared,
  COUNTIF(l._is_deleted AND o.order_id IS NOT NULL) AS missed_inserts,
  COUNTIF(NOT l._is_deleted AND o.order_id IS NULL) AS missed_deletes,
  COUNTIF(NOT l._is_deleted AND l.status IS DISTINCT FROM o.status
          AND o.order_id IS NOT NULL) AS missed_updates
FROM latest l
LEFT JOIN orders o ON o.order_id = l.order_id
WHERE l._log_position <= :batch_position;
```

Orders that changed after the batch was read are left out -- they're supposed to differ. The three `missed_` counts should be zero. Keep them next to the row counts from [Reconciliation Patterns](/book/0614-reconciliation-patterns). When one isn't zero, trust the batch and look for the cause in the stream: `missed_deletes` on `invoice_lines` points at a cascade, and `missed_updates` points at a column that didn't arrive or at a position that was confirmed too early.

## The Full Replace Is the Reset

The cold tier from [Tiered Freshness](/book/0608-tiered-freshness) resets the stream the same way it resets the cursor. Once `orders` has been replaced with a table read at `:batch_position`, everything the stream landed up to that point is redundant. Delete it, tombstones included:

```sql
-- destination: columnar
-- Only after the full replace of orders is confirmed
DELETE FROM orders_changes
WHERE _log_position <= :batch_position;
```

Only do this after a full replace. An incremental run also has a position, but it only covers the rows it extracted -- prune with it and you lose changes for every other key. Between full replaces, compact to latest ([Compaction](/book/0404-append-and-materialize#compaction)).

A row the stream got wrong stays wrong until the next full replace. If that's a month away because the table is large, replace it by partition and prune only the changes whose `created_at` falls in the partitions you replaced. Tombstones carry the key and no dates, so they wait for the next complete replace.

## Falling Back to Batch

When the stream stops, `orders_live` keeps answering. Each batch run stamps its rows with a newer position than the last change that landed, so the batch rows win and the view goes back to showing what the batch shows. For this to work, the batch has to read its position from the source. Take it from the stream's own progress and a dead stream freezes that number -- its old changes keep beating fresh batch rows.

What to do depends on whether the position is still in the source's log:

| What happened | How you see it | What to do |
| --- | --- | --- |
| The process stopped and its position is still in the log | `active` is false, `retained_bytes` grows | Restart it. It resumes from its position and the view absorbs the repeats |
| The position is gone | `wal_status` is `lost`, the binlog or CDC cleanup passed it, or `:last_version` is below `min_valid` | New position, full replace, stream from it ([Backfill Then Stream](/book/0803-backfill-then-stream)). The intermediate states of the gap are lost |
| The stream lands wrong values | The comparison isn't zero | Point `orders_live` at the batch, fix the cause, full replace, prune, resume |
| The source is in trouble | The DBA calls | Drop the slot first, investigate afterwards |

> [!WARNING]
> **Don't let the stream block the batch**
>
> Reading the position is one more query against the source, and it can fail when replication is misconfigured. If it does, log a warning, stamp the rows with the last position you did read, and load the batch anyway. The realtime layer should never be the reason the nightly load failed.

## Tradeoffs

| Pro | Con |
| --- | --- |
| Every full replace corrects whatever the stream got wrong | Errors in the stream are visible to consumers until then |
| A dead stream degrades to batch freshness without anyone intervening | Someone has to notice that it degraded, so the alerts are mandatory |
| The change log stays short, because the full replace prunes it | The full replace becomes part of the realtime design and can't be skipped |

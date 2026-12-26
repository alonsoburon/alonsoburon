---
title: "Backfill Then Stream"
part: "08-realtime-on-top-of-batch"
partTitle: "Part VIII - Realtime on Top of Batch"
order: 68
number: "8.3"
description: "Record the log position first, then take the snapshot, then stream from the recorded position. The overlap gives you duplicates, and those are cheap to remove."
---

> **One-liner:** Record the log position first, then take the snapshot, then stream from the recorded position. The overlap gives you duplicates, and those are cheap to remove.

## The Seam

A change stream only has what changed since you started listening. The rows that were already in `orders` have to come from a snapshot, and the seam between the two is where you lose data.

The natural order is to copy the table and then start the stream from "now". Say the copy takes two hours. An order that changes in that time, after the copy already read it, is in neither the snapshot nor the stream. Nothing fails and the row counts look right -- the destination just keeps the old version until something else changes that order.

## The Pattern

Reverse the order:

1. Read the current log position at the source. Call it *P0*.
2. Take the snapshot.
3. Start the stream from P0, even though the snapshot finished much later.

An order that changes after the snapshot copied it arrives through the stream. One that changes between P0 and its copy arrives twice, once from each side. It's the same decision as `>=` over `>` in [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction): start too early and you get duplicates, start too late and you lose rows.

![Two timelines of the same backfill. In the wrong one the snapshot runs first and the position is read when it ends, so a change made during the snapshot is in neither. In the right one position P0 is read first, then the snapshot runs, and the stream starts from P0, so the stream delivers the change and the duplicates of the overlap are removed by key.](/book/0803-position-snapshot-stream.svg)

On PostgreSQL, creating the slot returns the position and makes the server keep the log from there on:

```sql
-- source: transactional
-- engine: postgresql
-- 1. Position first
SELECT lsn
FROM pg_create_logical_replication_slot('orders_stream', 'pgoutput');
-- 16/B374D848

-- 2. Snapshot second: the full extraction you already have
SELECT * FROM orders;

-- 3. Stream third: read the slot from its start, duplicates included
```

The other engines have an equivalent for the first step:

| Source | Reading the current position |
| --- | --- |
| PostgreSQL, slot already created | `pg_current_wal_lsn()` |
| MySQL | `SHOW BINARY LOG STATUS` (`SHOW MASTER STATUS` on 8.0) |
| SQL Server, CDC | `sys.fn_cdc_get_max_lsn()` |
| SQL Server, Change Tracking | `CHANGE_TRACKING_CURRENT_VERSION()` |
| Trigger journal | `MAX(journal_id)`, minus the overlap you read with |
| SAP HANA, no triggers | `CURRENT_UTCTIMESTAMP`, read before the query |

HANA without triggers is the odd one, because it has no log position at all. Read the server's clock right before each query, in the batch and in the stream, and use it as the position: whoever read the row last wins. A transaction that stays open for longer than your overlap gets missed, and the next batch picks it up.

If you use Debezium, its default snapshot mode follows this same order: it reads the log position, scans the tables, and then streams from the position it read.

## The Batch Is the Snapshot

You already have a job that copies the whole table. Don't write a second one for the stream -- have every batch run read the log position before it extracts, and inject it as one more metadata column ([Metadata Column Injection](/book/0501-metadata-column-injection)):

```sql
-- destination: columnar
-- :batch_position was read at the source before the extraction started
CREATE OR REPLACE TABLE orders AS
SELECT
  *,
  :batch_position   AS _log_position,
  CURRENT_TIMESTAMP AS _extracted_at
FROM _stg_orders;
```

The column says that this row already includes everything up to that position. A change with a higher position is newer than the batch row and wins; a change with the same or a lower position is already in it. Incremental runs stamp their own position the same way, so any row can be compared with any change no matter when its run happened.

Now every periodic full replace is a new snapshot. The handover from backfill to stream isn't a one-time operation you have to get right anymore -- it repeats every time the full replace runs.

> [!WARNING]
> **Leave a margin between the position and the read**
>
> Wait a few seconds between reading the position and starting the extraction, so transactions that were committing at that moment are visible to the query. All it costs you is a few duplicates.

## Read Both From the Same Server

If the extraction runs on a replica to protect the primary ([Source System Etiquette](/book/0607-source-system-etiquette)), read the position there too. A replica applies changes with a delay. Take the position from the primary and the copy looks newer than it is, so the changes in between get discarded as already included. On a PostgreSQL standby the function is `pg_last_wal_replay_lsn()`.

The same goes for a source that moved. After a failover or a migration to another server, don't assume the old position means anything there: read a new one, run a full replace, and stream from it.

## When the Backfill Outlasts the Log

The changes that happen during the snapshot have to still be in the log when you get to them. The source has to keep its log for longer than the backfill takes, and the defaults are all over the place:

| Source | Default retention |
| --- | --- |
| PostgreSQL | Until the slot confirms it, with no limit. The limit is the disk |
| MySQL | 30 days |
| Amazon RDS for MySQL | None, unless you set `binlog retention hours`. The maximum is 7 days |
| SQL Server, CDC | 3 days |
| SQL Server, Change Tracking | 2 days |

These are the documented defaults. Someone may have changed them on your server -- check the actual value before a long backfill.

If a table can't be copied within that window, split it. Backfill one partition or one key range at a time ([Backfill Strategies](/book/0611-backfill-strategies)), and stamp each piece with the position read right before it. Every piece is a small snapshot with its own position, and if one fails you repeat only that piece. Debezium calls this an *incremental snapshot*: it reads the table in chunks by primary key while the stream keeps running, and resumes where it stopped. Its initial snapshot starts over if it fails halfway.

## Restarting Is Another Handover

The stream will stop and start many times, and every restart has the same seam. It resumes from the last position it saved and receives everything after it again. Two rules make that harmless:

- **Save the position after the load is confirmed.** Same rule as [Checkpoint Placement](/book/0406-reliable-loads#checkpoint-placement). If it saves first and the load fails, those changes are gone.
- **Identify a change by its position in the log.** Generate a UUID or a load timestamp on arrival and the second delivery looks like a different change -- you can no longer tell it's a duplicate.

To test it, land the same stretch of the log twice and compare `orders_live` after each pass. It has to return the same rows.

## By Corridor

> [!NOTE]
> **Transactional to columnar**
>
> Load the snapshot with your normal full replace and append the changes to `orders_changes`. The duplicates of the overlap stay in the change log until compaction, and the view ignores them.

> [!NOTE]
> **Transactional to transactional**
>
> Between two PostgreSQL servers, native logical replication already handles the initial copy and the handover. Use it if the destination is a plain clone. Use this pattern if you need the change log, the metadata columns, or a destination on another engine.

## Anti-Patterns

> [!CAUTION]
> **Don't use a timestamp as the starting position**
>
> An order stamped with `updated_at = 10:00` can belong to a transaction that commits at 10:20. A stream that only keeps what's stamped after 10:10 and a snapshot taken at 10:15 both miss it. Start from the log position, which follows the commits.

---
title: "Landing a Change Stream"
part: "08-realtime-on-top-of-batch"
partTitle: "Part VIII - Realtime on Top of Batch"
order: 69
number: "8.4"
description: "Append every change to a log table, order the log by commit position, and let a view return the current row. It's with the log position in place of _extracted_at."
---

> **One-liner:** Append every change to a log table, order the log by commit position, and let a view return the current row. It's [Append and Materialize](/book/0404-append-and-materialize) with the log position in place of `_extracted_at`.

## The Change Log

The first instinct is to apply each insert, update and delete to the destination table as it arrives. On a columnar engine that's a MERGE every few seconds, and MERGE is already the most expensive load strategy ([Merge / Upsert](/book/0403-merge-upsert)). Append the changes instead, with enough metadata to put them in order later:

```sql
-- destination: columnar
CREATE TABLE orders_changes (
  order_id      INT64,
  customer_id   INT64,
  status        STRING,
  total         NUMERIC,
  created_at    TIMESTAMP,
  updated_at    TIMESTAMP,
  _log_position INT64,      -- commit position of the transaction
  _change_seq   INT64,      -- order of the change inside the transaction
  _is_deleted   BOOL,       -- TRUE for a delete: the tombstone
  _extracted_at TIMESTAMP   -- when it landed, for monitoring only
);
```

This is what the stream delivered for two orders:

| order_id | status | \_log_position | \_change_seq | \_is_deleted | \_extracted_at |
| --- | --- | --- | --- | --- | --- |
| 1 | pending | 100 | 1 | FALSE | 14:00:01 |
| 1 | shipped | 140 | 1 | FALSE | 14:00:05 |
| 2 | pending | 120 | 1 | FALSE | 14:00:05 |
| 2 | NULL | 150 | 1 | TRUE | 14:00:06 |
| 1 | pending | 100 | 1 | FALSE | 14:02:30 |

The last row is a repeat -- the stream restarted and delivered it again -- and it has the most recent `_extracted_at` of the five. Trust arrival order and order 1 goes back to `pending`.

## Order by Log Position

Arrival order breaks on the first retry. `updated_at` isn't much better: two updates to the same order can carry the same value, and a trigger or a back-office script can leave it untouched. Use the commit position in the source's log -- the database assigns it, and it only goes forward.

| Source | `_log_position` | `_change_seq` |
| --- | --- | --- |
| PostgreSQL | Commit LSN of the transaction | Order in which the changes arrive inside it |
| MySQL | Binlog file number and offset, combined | Order in which the changes arrive inside it |
| SQL Server, CDC | `__$start_lsn` | `__$command_id` |
| SQL Server, Change Tracking | `SYS_CHANGE_VERSION` | Not needed, one row per key |
| Trigger journal | `journal_id` | Not needed |
| SAP HANA, no triggers | The server's clock, read before the query | Not needed |

> [!WARNING]
> **Use the position of the commit**
>
> In PostgreSQL each change also has its own LSN, assigned when the row was written. A long transaction can write a row before your snapshot and commit after it: the change's own LSN is lower than P0, but the snapshot never saw the row. Compare by that LSN and you discard a change you don't have. The commit LSN is higher than P0 and keeps it.

Land the position in a type that sorts. PostgreSQL prints an LSN as two hexadecimal numbers, and as text `9/A0000000` sorts after `10/00000000` even though it's older. An LSN is a 64-bit integer, so store the integer. For SQL Server, whose LSN is a `binary(10)`, land fixed-width hexadecimal text.

## The View

Log readers deliver *at least once*. After a crash, a PostgreSQL slot or Debezium can send you the same changes again, and both document that handling the repeats is your job. A view absorbs them and puts the changes on top of the batch, comparing both by position:

```sql
-- destination: columnar
CREATE OR REPLACE VIEW orders_live AS
WITH versions AS (
  SELECT order_id, customer_id, status, total, created_at, updated_at,
         _log_position, _change_seq, _is_deleted
  FROM orders_changes
  UNION ALL
  SELECT order_id, customer_id, status, total, created_at, updated_at,
         _log_position, 0 AS _change_seq, FALSE AS _is_deleted
  FROM orders
)
SELECT order_id, customer_id, status, total, created_at, updated_at
FROM versions
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY order_id
  ORDER BY _log_position DESC, _change_seq DESC
) = 1
AND NOT _is_deleted;
```

The batch rows carry the position stamped in [Backfill Then Stream](/book/0803-backfill-then-stream), so an order the batch refreshed ten minutes ago beats a change from an hour ago, and a change from ten seconds ago beats both.

![The change log in arrival order on the left, with a repeated old version of order 1 as its last row and a tombstone for order 2. Ordering by log position picks the shipped version of order 1 and the tombstone of order 2, so the view on the right returns only order 1 as shipped.](/book/0804-change-log-dedup.svg)

## Deletes

A delete arrives with the key and very little else. Land it as a *tombstone*: one more row in the change log, with `_is_deleted = TRUE` and its own position. The tombstone has to win the comparison first and get filtered out afterwards.

> [!CAUTION]
> **Don't filter deletes in the WHERE**
>
> `WHERE NOT _is_deleted` runs before the window function, so it removes the tombstone and the previous version of the row becomes the latest one. Every deleted order comes back. Keep the filter in the `QUALIFY`, or in an outer query on engines without it.

Compaction works as in [Compaction](/book/0404-append-and-materialize#compaction), with `ORDER BY _log_position DESC, _change_seq DESC` in the window. The tombstone survives because it's the latest version of its key, and you need it to -- without it, a repeated insert of the same order brings the row back. Tombstones only go away with the full replace ([Reconciling Realtime With Batch](/book/0805-reconciling-realtime-with-batch)).

## Columns That Didn't Arrive

An update event doesn't always bring the whole row. PostgreSQL stores large values out of line (TOAST), and when an update doesn't touch one of them, the log says "unchanged" and leaves the value out. Change the `price` of a product and it arrives without its `description`, if the description is long enough. MySQL does something similar with any column when `binlog_row_image` is `MINIMAL`.

Don't land the missing value as NULL -- you won't be able to tell it apart from a description that someone erased. There are two ways out:

**Ask the source for the full row.** `ALTER TABLE products REPLICA IDENTITY FULL` makes PostgreSQL log the complete old row with every update, so the missing value is in the old half of the event. On MySQL it's `binlog_row_image = FULL`, which is the default. The source writes more log, so ask the DBA first.

**Land a flag, and look for the last value that did arrive.** Debezium marks these columns with the text `__debezium_unavailable_value`; turn that into a boolean column on landing, and resolve it with its own dedup:

```sql
-- destination: columnar
-- Latest description among the versions that carried one
SELECT product_id, description, _log_position
FROM products_changes
WHERE NOT _description_unchanged
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY product_id
  ORDER BY _log_position DESC, _change_seq DESC
) = 1;
```

Join it to the live view by `product_id`, and use the batch table's description when the change log has none or when the batch row has a higher position. Compaction has to keep that version too, or it deletes the only one that has the value.

## Micro-Batches

Don't write each change to a columnar engine as it arrives. Buffer them and flush every N rows or every N seconds, whichever comes first. The seconds are your freshness, and each engine has its own limit on how low they can go:

| Engine | What limits the flush interval |
| --- | --- |
| BigQuery | 1,500 table modifications per table per day, and a load job every minute uses 1,440. Below a minute, use the Storage Write API, which is outside that quota and billed per GiB |
| Snowflake | A warehouse bills at least 60 seconds every time it resumes, so a `COPY` every 30 seconds pays for a warehouse that never sleeps. Snowpipe Streaming writes rows without one |
| ClickHouse | Every insert creates a part. The documentation asks for at least 1,000 rows per insert, ideally 10,000 to 100,000, and about one insert per second. Asynchronous inserts do the buffering on the server |

> [!NOTE]
> **Engines that apply the changes for you**
>
> BigQuery merges rows marked `UPSERT` or `DELETE` by primary key, in arrival order unless you fill `_CHANGE_SEQUENCE_NUMBER` from the log position. ClickHouse has `ReplacingMergeTree(_log_position, _is_deleted)`, which deduplicates when it merges parts, so the query still needs `FINAL`. Both save you the view and the compaction. Both also give up the change log: no intermediate states, and nothing to look at when a row comes out wrong.

## By Corridor

> [!NOTE]
> **Transactional to columnar**
>
> Cluster `orders_changes` by `order_id` and compact it on a schedule. The window also reads the whole batch table, so if `orders` is large, filter both sides of the view by a recent `created_at`. That's only safe if `created_at` never changes for a key, and the filter has to let tombstones through because they don't have one.

> [!NOTE]
> **Transactional to transactional**
>
> An upsert per change is cheap here, so `orders_changes` can hold one row per order and never need compaction. Guard the `ON CONFLICT` update so a repeated old change can't overwrite a newer one, and keep deleted rows, marked with `_is_deleted`:
>
> ```sql
> -- engine: postgresql
> INSERT INTO orders_changes
> SELECT * FROM stg_orders_changes  -- one row per order_id
> ON CONFLICT (order_id) DO UPDATE SET
>     status        = EXCLUDED.status,  -- and the rest of the columns
>     _log_position = EXCLUDED._log_position,
>     _change_seq   = EXCLUDED._change_seq,
>     _is_deleted   = EXCLUDED._is_deleted
> WHERE (orders_changes._log_position, orders_changes._change_seq)
>     < (EXCLUDED._log_position, EXCLUDED._change_seq);
> ```
>
> The view is the same, with a subquery in place of `QUALIFY`. If you need the intermediate states, append here too.

---
title: "Create vs Update Separation"
part: "03-incremental-patterns"
partTitle: "Part III - Incremental Extraction Patterns"
order: 30
number: "3.10"
description: "When the trigger fires on UPDATE only and INSERT rows have updated_at = NULL, you need two extraction paths."
---

> **One-liner:** When the trigger fires on UPDATE only and INSERT rows have `updated_at = NULL`, you need two extraction paths.

[Timestamp Extraction Foundations](/book/0301-timestamp-extraction-foundations) documents the failure mode: a trigger maintains `updated_at` on UPDATE but not on INSERT, leaving new rows with `updated_at = NULL`. A cursor on `updated_at >= :last_run` catches every modification to existing rows while every new row is permanently invisible.

This happens in `orders` when the trigger was added after the table existed and only wired to the UPDATE event -- a common pattern in legacy systems where the trigger was built for auditing, not extraction. The result is two populations in the same table: rows that have been updated at least once (visible to the cursor) and rows that were inserted but never touched again (invisible).

```sql
-- source: transactional
SELECT order_id, created_at, updated_at
FROM orders
ORDER BY order_id DESC
LIMIT 5;
```

| order_id | created_at | updated_at |
| --- | --- | --- |
| 1005 | 2026-03-14 09:30:00 | NULL |
| 1004 | 2026-03-14 08:15:00 | NULL |
| 1003 | 2026-03-13 16:00:00 | 2026-03-14 10:00:00 |
| 1002 | 2026-03-12 11:00:00 | NULL |
| 1001 | 2026-03-10 09:00:00 | 2026-03-13 14:30:00 |

Orders 1005, 1004, and 1002 were inserted but never updated -- `updated_at` is NULL and the cursor will never see them.

## Detection

Before building any workaround, confirm the problem exists:

```sql
-- source: transactional
SELECT
  COUNT(*) AS total_rows,
  COUNT(updated_at) AS rows_with_updated_at,
  COUNT(*) - COUNT(updated_at) AS rows_without_updated_at
FROM orders;
```

| total_rows | rows_with_updated_at | rows_without_updated_at |
| --- | --- | --- |
| 84,230 | 61,507 | 22,723 |

If `rows_without_updated_at` is significant, the trigger is UPDATE-only. A second check confirms the pattern -- recently created rows should have NULLs:

```sql
-- source: transactional
SELECT COUNT(*) AS recent_nulls
FROM orders
WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'
  AND updated_at IS NULL;
```

A high count here means the problem is ongoing, not a historical artifact from before the trigger was added.

> [!WARNING]
> **Check the trigger definition directly**
>
> In PostgreSQL, `\dS orders` or `SELECT * FROM information_schema.triggers WHERE event_object_table = 'orders'` shows exactly which events fire the trigger. In MySQL, `SHOW TRIGGERS LIKE 'orders'` does the same. Take some time to check before debugging.

## Why Not COALESCE?

The obvious first attempt is `COALESCE(updated_at, created_at) >= :last_run` -- fall back to `created_at` when `updated_at` is NULL. It works, but `COALESCE` wraps both columns in a function, which prevents the optimizer from using indexes on either one. PostgreSQL and MySQL 8.0.13+ support a functional index on the expression; SQL Server needs an indexed computed column. On large tables without the functional index, this degrades to a full scan. If both columns are NULL on any row, `COALESCE` returns NULL and that row vanishes from every extraction. Use the Dual Cursor approach below instead, or Cursor + NULL Extraction if both columns can be NULL.

## Dual Cursor via UNION ALL

Split the two populations into separate queries so each uses its own index:

```sql
-- source: transactional
SELECT * FROM orders
  WHERE updated_at >= :last_run
UNION ALL
SELECT * FROM orders
  WHERE created_at >= :last_run;
```

The first branch catches updates via `updated_at`. The second branch catches new inserts via `created_at`. Each branch hits its own index cleanly, no function wrapping, no optimizer guesswork.

**Overlap.** A row inserted at 09:00 and updated at 10:30 appears in both branches. Both copies are the same version of the row, so it doesn't matter which one survives, but deduplicate the staging table before a MERGE -- it fails when the same key appears twice in the batch (see [Staging Deduplication](/book/0403-merge-upsert#staging-deduplication)).

If `created_at` doesn't exist either, use the Cursor + NULL Extraction approach below.

## Cursor + NULL Extraction

When `created_at` is also unreliable or missing, extract everything the cursor catches plus every row that has no cursor at all:

```sql
-- source: transactional
SELECT * FROM orders
  WHERE updated_at >= :last_run
UNION ALL
SELECT * FROM orders
  WHERE updated_at IS NULL;
```

The first branch is the normal cursor. The second branch re-extracts every row where `updated_at` is NULL on every run -- these are the rows the cursor will never see. If the NULL population is small (a few thousand rows from broken inserts), this is cheap. If it's large (the trigger never existed and half the table is NULL), the second branch approaches a full scan and a full replace ([Full Scan Strategies](/book/0201-full-scan-strategies)) is simpler.

The upsert or dedup handles the redundancy from re-extracting NULLs every run. As the source team fixes the trigger and the NULL population shrinks, the second branch gets cheaper until it eventually returns zero rows.

> [!TIP]
> **The real fix is upstream**
>
> If the source team adds an INSERT trigger that populates `updated_at` and backfills existing NULLs, the standard [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction) cursor works and the strategies above become unnecessary. This is a source-side fix, not a pipeline change -- but it's worth pursuing.

![Five orders with :last_run = Mar 12: 1001 and 1003 have updated_at set, while 1002, 1004 and 1005 were inserted and never updated, so theirs is NULL and a cursor on updated_at alone misses them. COALESCE(updated_at, created_at) finds all five but cannot use an index, so it is not recommended. The dual cursor, updated_at >= :last_run UNION ALL created_at >= :last_run, finds all five with each branch on its own index and dedup handling the overlap (1003); if created_at is also missing, the second branch becomes updated_at IS NULL.](/book/0310-create-vs-update.svg)

## Choosing a Strategy

| Situation | Strategy |
| --- | --- |
| `created_at` is reliable | Dual cursor -- each branch uses its own index |
| `created_at` is missing or unreliable | Cursor + NULL extraction |
| NULL population is large (>50% of table) | Full replace -- simpler than re-extracting NULLs every run |

In all cases, the periodic full replace ([Full Scan Strategies](/book/0201-full-scan-strategies)) catches anything the workaround misses -- rows where both timestamps are NULL, bulk imports that bypassed both triggers, sequences that created gaps the insert cursor didn't cover.

## By Corridor

> [!NOTE]
> **Transactional to columnar corridor**
>
> The dual cursor produces two result sets that get UNIONed before loading. Deduplicate the overlap between insert and update cursors in staging, before the destination's MERGE -- see [Staging Deduplication](/book/0403-merge-upsert#staging-deduplication). The COALESCE approach benefits from a functional index on the source side; without one, the extraction query is a full scan on every run.

> [!NOTE]
> **Transactional to transactional corridor**
>
> Both cursors should be cheap indexed range scans on the source. Deduplicate the overlap before the destination upsert -- `ON CONFLICT ... DO UPDATE` raises an error when the same key appears twice in one statement (see [Staging Deduplication](/book/0403-merge-upsert#staging-deduplication)).

---
title: "Sequential ID Cursor"
part: "03-incremental-patterns"
partTitle: "Part III - Incremental Extraction Patterns"
order: 25
number: "3.5"
description: "No updated_at anywhere, but the PK is monotonically increasing. WHERE id > :last_id detects inserts only -- updates are invisible by design."
---

> **One-liner:** No `updated_at` anywhere, but the PK is monotonically increasing. `WHERE id > :last_id` detects inserts only -- updates are invisible by design.

![Run N extracts event_id 201 to 206 and, once the load is confirmed, the cursor advances to 206; run N+1 then extracts 207 to 212. A gap at 209 from a rolled-back insert is harmless. Row 203 is updated after run N, but it sits behind the cursor, so the change is never re-extracted: this cursor detects inserts only.](/book/0305-sequential-id-cursor.svg)

`events` has no `updated_at` and no `created_at`. `inventory_movements` doesn't either. What they do have is an auto-incrementing primary key that grows with every insert. That's enough to build a cursor on -- with an explicit tradeoff.

## The Pattern

```sql
-- source: transactional
SELECT *
FROM events
WHERE event_id > :last_id;
```

After a confirmed successful load, set `:last_id` to the `MAX(event_id)` from the extracted batch. On the next run, pick up where you left off.

## The Tradeoff You Accept

This cursor detects inserts only. An existing row that gets modified will **never be re-extracted.** You accept this when:

- The table is append-only in practice -- `events` and `inventory_movements` in the domain model are designed this way
- Updates are rare enough that the periodic full replace catches them

Before committing to this pattern, check the table's actual behavior against what the source team claims. "Events are never updated" is likely a soft rule ([Hard Rules, Soft Rules](/book/0106-hard-rules-soft-rules)). If nothing in the schema enforces immutability, someone will eventually run an UPDATE on it -- a bulk correction, a backfill, an admin fix. Your pipeline won't notice.

## Gap Safety

Sequences produce gaps all the time -- rolled-back transactions, failed inserts, reserved-but-unused IDs. Gaps are harmless here: `WHERE id > :last_id` skips the gap and picks up the next real row. No false positives, no missed rows.

The dangerous case is the opposite: a row inserted with an ID *lower* than `:last_id`. This happens with:

- Manually set IDs (bulk imports that override the sequence)
- Concurrent sessions, worse with `CACHE` -- IDs are allocated early and committed out of order
- Restored backups that reset the sequence counter

> [!WARNING]
> **Out-of-order inserts are permanent misses**
>
> A row with `id = 500` inserted after the cursor has passed `id = 600` will never be extracted. The periodic full replace is the only safety net.

If you suspect out-of-order inserts are happening (concurrent sessions are the usual cause), add a small overlap buffer the same way [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction) handles clock skew:

```sql
-- source: transactional
SELECT *
FROM events
WHERE event_id >= :last_id - 100;
```

The overlap re-extracts, at a minimum, the last 100 IDs on every run. With an append-only load ([Append-Only Load](/book/0402-append-only)), the duplicates land in the log and the dedup view or next compaction collapses them. With a merge load, the destination upsert handles them directly. Size the buffer to your worst observed out-of-order gap -- 100 covers most `CACHE` configurations.

Hard deletes are invisible too, same as with any cursor -- see [Hard Delete Detection](/book/0306-hard-delete-detection).

## Composite Keys

When the primary key is a composite (`order_id + line_num`, `warehouse_id + sku`), there's no natural ordering to build a cursor on. This pattern doesn't apply. See [Cursor from Another Table](/book/0304-cursor-from-another-table) for borrowing a timestamp from a related table, or [Detail Without Timestamp](/book/0308-detail-without-timestamp) when no timestamp is available anywhere in the relationship.

## By Corridor

> [!NOTE]
> **Transactional to columnar corridor**
>
> For truly append-only sources, the extraction is a simple indexed range scan. The load can use pure APPEND instead of MERGE -- see [Append-Only Load](/book/0402-append-only). If the table turns out to have occasional updates (the soft rule breaks), a periodic full replace catches them.

> [!NOTE]
> **Transactional to transactional corridor**
>
> Same indexed range scan on the source. The load strategy depends on whether the source is truly immutable -- see [Append-Only Load](/book/0402-append-only) for append-only and [Merge / Upsert](/book/0403-merge-upsert) for upsert.

---
title: "Late-Arriving Data"
part: "03-incremental-patterns"
partTitle: "Part III - Incremental Extraction Patterns"
order: 29
number: "3.9"
description: "A row's timestamp predates the extraction window. It was modified retroactively, arrived late from a batch job, or was inserted by a slow-committing transaction."
---

> **One-liner:** A row's timestamp predates the extraction window. It was modified retroactively, arrived late from a batch job, or was inserted by a slow-committing transaction.

![Run N at 10:00 extracts rows with updated_at up to the cursor at 10:00, and at 10:05 a batch job inserts row r2 with updated_at = 08:30, behind the cursor. Run N+1 at 11:00 starts at the cursor and never extracts r2. The same run with a 2-hour overlap subtracted from the cursor re-extracts the 08:00 to 10:00 rows, which the upsert deduplicates, and catches r2.](/book/0309-late-arriving-data.svg)

## Behind the Cursor

A row lands in the source with an `updated_at` or `created_at` that's already behind your cursor or outside your window. The extraction ran at 10:00, picked up everything through 09:59, and advanced the cursor. At 10:05, a batch job inserts a row with `updated_at = 08:30`. That row is permanently behind the cursor and will never be extracted. Five mechanisms produce this:

- **Retroactive corrections.** Support reopens a 3-day-old order and changes the shipping address. In some systems the correction resets `updated_at` to the original order date rather than the current date, so the row changes while its timestamp moves backward.
- **Batch imports.** An overnight job loads yesterday's POS transactions with `created_at = yesterday`. If your cursor already passed yesterday, those rows are invisible.
- **ERP period closes.** Accounting closes March and runs adjustments. The adjustments land with dates in March, but the close happens in April. A daily cursor in April never looks back at March.
- **Slow-committing transactions.** A long-running transaction inserts a row at 09:50 but doesn't commit until 10:10. The `updated_at` reflects the INSERT time, not the COMMIT time, so the extraction at 10:00 couldn't see the row and the cursor already moved past 09:50.
- **Async replication lag.** The source is a read replica behind the primary by seconds or minutes. Rows committed on the primary during that lag window are invisible to the extraction, and the cursor advances past them.

## How Far Back Can It Land?

The overlap window must cover the worst-case late arrival, and that depends entirely on the source system's behavior:

| Source behavior | Typical lag | Example |
| --- | --- | --- |
| Slow-committing transactions | Seconds to minutes | Long-running INSERT that commits after the extraction |
| Async replication | Seconds to minutes | Read replica behind the primary |
| Batch imports | Hours | Overnight POS load with yesterday's timestamps |
| Retroactive corrections | Days | Support editing a week-old order |
| ERP period closes | Days to weeks | Accounting adjustments backdated to the closed period |
| Cross-system reconciliation | Weeks | Finance reconciling invoices from the previous month |

> [!WARNING]
> **Measure late arrival, don't guess**
>
> Query the source for rows where `updated_at` predates `created_at` or where `updated_at` is significantly older than the row's actual arrival. Transaction logs, audit tables, or a comparison between `updated_at` and `_extracted_at` over a few weeks will reveal the real distribution. Size the overlap to cover the 99th percentile, not the average.

## Overlap Window Sizing

The overlap extends the extraction window backward from the cursor or window start:

```sql
-- source: transactional
-- Cursor-based with overlap
SELECT *
FROM orders
WHERE updated_at >= :last_run - INTERVAL '2 days';
```

```sql
-- source: transactional
-- Stateless window with built-in overlap
SELECT *
FROM orders
WHERE updated_at >= CURRENT_DATE - INTERVAL '9 days';
-- 7 days of intended window + 2 days of overlap
```

The overlap is a parameter to maximize correctness while sacrificing performance; try to size it for the worst-case late arrival, then evaluate cost. If the cost is too high, you have to either run it less often or accept a blind spot which can then be patched with tiered freshness.

The [Stateless Window Extraction](/book/0303-stateless-window-extraction) pattern has overlap built in by design -- a 7-day window already covers 7 days of late arrivals, with no overlap parameter to configure and no cursor to worry about. This is one of the strongest arguments for defaulting to stateless windows: the window size itself is the overlap, and the late-arriving data problem largely disappears. The only case it doesn't cover is rows that land with timestamps older than the window, which requires either a wider window or the periodic full replace. The [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction) pattern needs the overlap added explicitly to the boundary condition.

How large can a window get? I run a 90-day stateless window on a client's transactions because orders there get edited weeks after the fact, with backdated corrections and re-opened periods. A 7-day window missed data constantly; 30 days still wasn't enough. At 90 days the source query is heavier, but the table is indexed on `updated_at` and the alternative -- constant reconciliation and manual fixes -- was more expensive in engineering time.

## Oracle EBS PRUNE_DAYS

Oracle BI Applications (OBIA) formalized this pattern as `PRUNE_DAYS` -- a configurable parameter that subtracts N days from the high-water mark on every extraction. The parameter exists because Oracle EBS has long-running concurrent programs (batch jobs) that can take hours to complete, inserting rows with timestamps from when the program started, not when it committed. The concept generalizes beyond Oracle: any system where the gap between "when the row's timestamp says it was created" and "when the row became visible" can be large needs an equivalent parameter.

## Cost of Overscanning

A wider overlap re-extracts more rows that haven't changed, increasing both source query cost and destination load cost (see [Merge / Upsert](/book/0403-merge-upsert) for the load side). The tradeoff is correctness vs. cost, framed by [Purity vs. Freshness](/book/0108-purity-vs-freshness): an hours-long overlap adds negligible cost, a days-long overlap is moderate depending on mutation rate, and a weeks-long overlap starts approaching a full replace -- at which point a scoped full replace ([Scoped Full Replace](/book/0204-scoped-full-replace)) may be simpler than a cursor with a massive overlap.

## Explaining This to Stakeholders

Late-arriving data is one of the hardest pipeline problems to explain to non-technical stakeholders because the failure is invisible: the data looks correct, the pipeline reports success, and the counts are close enough that nobody notices the missing rows until a reconciliation or audit.

**What stakeholders need to understand:**

"When we extract data incrementally, we ask the source: 'give me everything that changed since the last time I asked.' But some changes arrive with timestamps in the past -- a correction from last week, a batch import with yesterday's dates, an adjustment from a period close. Our pipeline already asked for that time range and moved on. Those rows are invisible until the next full reload."

**The three questions they'll ask:**

1. **"Can't you just get everything?"** Yes -- that's a full replace. It's the most correct approach but the slowest and most expensive. I do it periodically as a safety net. The incremental extraction runs between full replaces to keep the data fresh.

2. **"How much data are we missing?"** Depends on the table and the source system. For well-behaved transactional tables with reliable cursors, the gap is bounded by the extraction interval -- if you run every 15 minutes, you're at most 15 minutes behind. For tables fed by batch jobs or ERP period closes, the gap can be days. I size the overlap window to cover the worst case I've measured, and the periodic full replace catches anything beyond that.

3. **"Why can't the data just be right?"** Because "right" has a cost. A 7-day overlap window on a table with 100 million rows re-extracts 7 days of data on every run to catch the rare late arrival. A 30-day overlap re-extracts 30 days. At some point, the cost of absolute correctness exceeds the cost of the occasional missing row. The overlap window is where I draw that line, and the full replace is the safety net behind it.

> [!TIP]
> **Frame it as a tradeoff**
>
> Stakeholders respond better to "we chose a 7-day safety margin that catches 99% of late arrivals, with a weekly full reload as a backstop" than to "our pipeline might miss some rows." Both are true, but the first version communicates a deliberate engineering decision. See [SLA Management](/book/0604-sla-management) for how to formalize these guarantees into measurable SLAs.

## By Corridor

> [!NOTE]
> **Transactional to columnar corridor**
>
> The source-side extraction cost scales with the overlap (wider window = more rows scanned on an indexed `updated_at`). The destination-side cost depends on how many partitions the overlap touches -- see [Merge / Upsert](/book/0403-merge-upsert) and [Columnar Destinations](/book/0104-columnar-destinations) for partition rewrite behavior per engine.

> [!NOTE]
> **Transactional to transactional corridor**
>
> Both sides scale with batch size, not table size, so wider overlaps are cheap. A 7-day overlap on a table with 1,000 changes per day re-extracts ~7,000 rows per run -- negligible for a transactional upsert.

---
title: "Cursor-Based Timestamp Extraction"
part: "03-incremental-patterns"
partTitle: "Part III - Incremental Extraction Patterns"
order: 22
number: "3.2"
description: "Track a cursor -- the high-water mark of the last successful run. Each run extracts only rows updated after that point."
---

> **One-liner:** Track a cursor -- the high-water mark of the last successful run. Each run extracts only rows updated after that point.

See [Timestamp Extraction Foundations](/book/0301-timestamp-extraction-foundations) for when `updated_at` lies, how to validate it, and when to run a periodic full replace.

![Run N (Mar 1, 06:00) extracts rows from slightly before cursor N up to cursor N+1, and the cursor advances only after that load is confirmed. Run N+1 (Mar 2, 06:00) starts a small buffer before cursor N+1, so row r6 is extracted by both runs and the upsert deduplicates it. A partial load followed by a premature cursor advance leaves a permanent gap.](/book/0302-cursor-mechanics.svg)

## How It Works

```sql
-- source: transactional
SELECT *
FROM orders
WHERE updated_at >= :last_run;
```

After a confirmed successful load, advance the cursor to the timestamp at which the extraction started. Using the time the load finished skips every row updated in between. On the next run, use the new value.

### Where to Store the Cursor

**Option 1: `MAX(updated_at)` from the destination.**

```sql
-- source: columnar
SELECT MAX(updated_at) AS last_run
FROM orders;
```

Simple, zero extra infrastructure, self-contained -- the cursor lives in the data. The risk: it's tied to what's actually in the destination. If the destination is rebuilt, truncated, or has rows with stale timestamps from a bad load, the max is wrong. A cursor that's too low causes re-extraction (harmless, upsert handles it). A cursor that's too high skips rows permanently.

**Option 2: External state store.** Orchestrator metadata, a dedicated state table, a key-value store. Survives destination rebuilds and is decoupled from data quality.

The risk: more moving parts. If a load partially succeeds and the cursor advances anyway, you have a permanent gap.

Both are valid. `MAX` from destination is the simpler default. External state earns its overhead when destination rebuilds are a real operational scenario.

> [!WARNING]
> **Advance cursor after confirmed load**
>
> A partial load followed by a cursor advance is a permanent gap. The rows in the failed batch will **never be re-extracted.** Treat cursor advancement as the final step of the pipeline, gated on load confirmation -- not something that happens at the start of the next run.

### Boundary Handling

Always use `>=` not `>`. A missed row has no recovery path; a duplicate row is handled by the destination's upsert.

Add a small buffer on the lower bound (5--30 seconds) to absorb clock skew between source and extractor. The overlap mechanism is the same as [Late-Arriving Data](/book/0309-late-arriving-data) -- just measured in seconds instead of hours.

## By Corridor

> [!NOTE]
> **Transactional to columnar corridor**
>
> PostgreSQL `TIMESTAMPTZ` maps cleanly to BigQuery `TIMESTAMP`. MySQL `DATETIME` has no timezone and second-level precision -- the buffer compensates. A cursor limits the extracted row count but doesn't eliminate the destination load cost -- see [Merge / Upsert](/book/0403-merge-upsert) for the MERGE cost anatomy.

> [!NOTE]
> **Transactional to transactional corridor**
>
> `MAX(updated_at)` from the destination is cheap -- a simple indexed column scan. The buffer overlap produces duplicates; the destination upsert handles them (see [Merge / Upsert](/book/0403-merge-upsert)).

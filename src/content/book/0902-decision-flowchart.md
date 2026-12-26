---
title: "Decision Flowchart"
part: "09-appendix"
partTitle: "Part IX - Appendix"
order: 72
number: "9.2"
description: "How to pick the extraction, load, and freshness pattern for a table, with every domain table mapped."
---

Three decisions drive every pipeline: how to extract, how to load, and how often to refresh. These flowcharts walk through each one, then map every table in the domain model to its recommended pattern combination.

## Extraction Strategy

![Decision tree for a new table: if a full replace fits the schedule, use it (2.1) and stop; with a reliable updated_at use a stateless window (3.3), or a cursor (3.2) when a large table runs hourly or more; an append-only table with a monotonic PK takes a sequential ID cursor (3.5). Otherwise use hash-based detection (2.8) if the source rewrites history, or a scoped full replace (2.4) if old rows are stable. Cursors and windows miss hard deletes, so add hard delete detection (3.6).](/book/0901-extraction-strategy.svg)

The default path is the shortest: if the table fits a full scan, use full replace and stop thinking. Every branch to the right adds complexity that should be earned, not assumed.

## Load Strategy

![Decision tree for an extracted batch: full table or whole partitions, full replace load (4.1); immutable source, append-only (4.2). Otherwise, on a columnar destination use append-and-materialize (4.4) unless the MERGE cost of rewriting every touched partition is acceptable (4.3). On a transactional destination merge/upsert (4.3) is the default, with hybrid append-merge (4.5) if you also need the log in a columnar engine.](/book/0902-load-strategy.svg)

On transactional destinations, MERGE is cheap -- use it by default. On columnar destinations, append-and-materialize avoids the per-run MERGE cost and shifts deduplication to read time or a scheduled compaction job.

## Freshness Tier

![Decision tree for freshness: sub-hourly needs go to the hot tier (intraday incremental), daily needs to the warm tier (daily full replace or wide window), everything else to the cold tier (weekly or monthly full replace). The nightly warm reset catches what hot missed and the weekly cold reset catches what warm missed. If the consumer needs seconds, that is realtime on top of batch (Part VIII).](/book/0903-freshness-tier.svg)

See [Tiered Freshness](/book/0608-tiered-freshness) for the full framework.

## Domain Model Mapping

Every table in the domain model mapped to its recommended extraction, load, and freshness pattern:

| Table | Extraction | Load | Freshness | Why |
| --- | --- | --- | --- | --- |
| `orders` | Stateless window 7d ([Stateless Window Extraction](/book/0303-stateless-window-extraction)) | Append-and-materialize ([Append and Materialize](/book/0404-append-and-materialize)) | Hot + warm nightly reset | `updated_at` unreliable, hard deletes unlikely, high mutation rate |
| `order_lines` | Cursor from header ([Cursor from Another Table](/book/0304-cursor-from-another-table)) | Same as `orders` | Same schedule as `orders` | No own timestamp, borrows from `orders` |
| `customers` | Full replace ([Full Scan Strategies](/book/0201-full-scan-strategies)) | Full replace ([Full Replace Load](/book/0401-full-replace)) | Warm (daily) | Dimension table, changes across full history, small enough to scan |
| `products` | Full replace ([Full Scan Strategies](/book/0201-full-scan-strategies)) | Full replace ([Full Replace Load](/book/0401-full-replace)) | Warm (daily) | Schema mutates, full replace catches everything |
| `invoices` | Open/closed split ([Open/Closed Documents](/book/0307-open-closed-documents)) | Merge ([Merge / Upsert](/book/0403-merge-upsert)) | Hot for open, cold for closed | Hard deletes on open invoices, closed invoices frozen |
| `invoice_lines` | Open/closed from header ([Open/Closed Documents](/book/0307-open-closed-documents)) + detail handling ([Detail Without Timestamp](/book/0308-detail-without-timestamp)) | Same as `invoices` | Same schedule as `invoices` | Independent status changes, hard deletes not just cascade |
| `events` | Sequential ID cursor ([Sequential ID Cursor](/book/0305-sequential-id-cursor)) | Append-only ([Append-Only Load](/book/0402-append-only)) | Hot | Append-only, partitioned by date, never updated |
| `sessions` | Sequential ID or `started_at` cursor | Append-only ([Append-Only Load](/book/0402-append-only)) | Hot | Late-arriving events need wider window ([Late-Arriving Data](/book/0309-late-arriving-data)) |
| `metrics_daily` | Scoped full replace ([Scoped Full Replace](/book/0204-scoped-full-replace)) | Partition swap ([Partition Swap](/book/0202-partition-swap)) | Warm (daily) | Pre-aggregated, overwritten daily, partition-aligned |
| `inventory` | Activity-driven ([Activity-Driven Extraction](/book/0207-activity-driven-extraction)) | Staging swap ([Staging Swap](/book/0203-staging-swap)) | Warm (daily) + monthly full | Sparse cross-product, activity-filtered extraction |
| `inventory_movements` | Sequential ID cursor ([Sequential ID Cursor](/book/0305-sequential-id-cursor)) | Append-only ([Append-Only Load](/book/0402-append-only)) | Hot | Append-only activity log |

> [!TIP]
> **This mapping is a starting point**
>
> The recommended combination depends on the source system, the destination engine, and the consumer's SLA. A `customers` table with 500 rows doesn't need the same treatment as one with 5 million. Use the flowcharts to classify, then adjust based on what you learn about the source during the first few weeks of extraction.

---
title: "When Batch Is Not Enough"
part: "08-realtime-on-top-of-batch"
partTitle: "Part VIII - Realtime on Top of Batch"
order: 66
number: "8.1"
description: "Make the batch faster first. If a decision still can't wait for the next run, add a change stream on top of the batch and keep the batch as the source of truth."
---

> **One-liner:** Make the batch faster first. If a decision still can't wait for the next run, add a change stream on top of the batch and keep the batch as the source of truth.

## How Much Freshness Is Left in the Batch

[The SLA Conversation](/book/0108-purity-vs-freshness#the-sla-conversation) ends with a concrete number: how stale the data can be before the decision it informs is wrong. This part is for when that number is lower than anything a scheduled run can deliver. Check that it really is -- if a run takes 40 seconds and the schedule is hourly, you can win 59 minutes by editing a cron.

Worst case, a consumer sees data as old as the interval between runs plus the duration of one run. The health table ([The Health Table](/book/0602-health-table)) already has the second number:

```sql
-- destination: bigquery
-- How long does a run of orders take, per strategy?
SELECT
  extraction_strategy,
  COUNT(*) AS runs,
  APPROX_QUANTILES(
    extraction_seconds + normalization_seconds + load_seconds, 100
  )[OFFSET(95)] AS p95_run_seconds
FROM health.runs
WHERE table_id = 'orders'
  AND extracted_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 14 DAY)
GROUP BY extraction_strategy;
```

If the p95 is far below the interval, the schedule is the limit -- shorten it. If the two are close, the run itself is the limit, and it has to get cheaper before it can run more often.

## Faster Batch First

Each step gets you fresher data and costs more than the one before. Stop at the first one that covers the SLA:

| Step | Freshness | What you pay |
| --- | --- | --- |
| Extract on demand, from a button or a sensor | As of the request | One extraction per request, plus a cooldown so ten clicks don't become ten extractions |
| Shorten the interval of the hot tier ([Tiered Freshness](/book/0608-tiered-freshness)) | Minutes | More queries on the source ([Source System Etiquette](/book/0607-source-system-etiquette)) |
| Replace the MERGE with [Append and Materialize](/book/0404-append-and-materialize) | Minutes | Dedup on read and a compaction job |
| Extract only what can still change ([Open/Closed Documents](/book/0307-open-closed-documents)) | Minutes | A second extraction path for the closed documents |
| **Add a change stream** | Seconds | A process that never finishes, access to the source's log, and more to reconcile |

Everything above the last row is still batch: it starts, it ends, and when it fails you run it again. A change stream gives that up.

## What No Batch Gives You

Some requirements stay out of reach no matter how short the interval is:

- **Deletes, at the moment they happen.** A cursor never sees a deleted row -- a hard-deleted invoice stays in the destination until the next detection pass or full replace ([Hard Delete Detection](/book/0306-hard-delete-detection)).
- **Intermediate states.** An order that goes from `pending` to `confirmed` to `shipped` between two runs lands as `shipped`. If someone asks how long orders wait in `confirmed`, the batch can't tell them.
- **Latency below a minute.** Every run pays to connect, query, load and close before it delivers a single row -- a fixed cost that doesn't shrink with the batch.

## Realtime Is Additive

The batch doesn't change: same tables, same schedule, same periodic full replace. The change stream is a separate process with its own credential and its own table, and a view puts its changes on top of the batch. That's three objects, and no table has two writers:

- `orders` -- loaded by the batch, as in Part IV. The stream never writes here.
- `orders_changes` -- the change log, appended only by the stream ([Landing a Change Stream](/book/0804-landing-a-change-stream)).
- `orders_live` -- a view that returns the latest version of each order from the other two.

![Two paths from the source to the consumers. The batch path runs scheduled extractions into the orders table. The change stream reads the transaction log into the orders_changes table, and the orders_live view combines both. Switching the stream off removes only its own path and leaves orders intact.](/book/0801-realtime-on-batch.svg)

Letting both write to one table looks simpler, but it breaks the batch in two ways. A cursor that reads `MAX(updated_at)` from the destination ([Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction)) jumps ahead as soon as the stream lands a newer row, and every change the batch hadn't extracted yet gets skipped. And if a batch run reads an order, the stream lands a newer version, and then the batch loads, the old version ends up on top.

To test it, switch the stream off and run the batch. If anything fails, or any number in `orders` changes, the stream was doing a job that belongs to the batch.

Consumers who need seconds query `orders_live`; everyone else stays on `orders`. The off switch is one statement:

```sql
-- destination: columnar
-- Realtime off: orders_live serves the batch, with batch freshness
CREATE OR REPLACE VIEW orders_live AS
SELECT order_id, customer_id, status, total, created_at, updated_at
FROM orders;
```

## Deciding Per Table

Decide table by table, starting from the question the consumer asks:

| Table | Question | Answer |
| --- | --- | --- |
| `orders` | Which orders are waiting to be packed right now? | Stream. Someone in the warehouse acts on it within the minute |
| `inventory` | Can I promise this unit to a customer? | Query the source. A promise has to be checked where it gets written, because every copy is late |
| `invoices` | How much have we billed today? | Hot tier, every few minutes |
| `products` | What is this item called? | Batch, full replace |
| `metrics_daily` | How did yesterday go? | Batch. The grain is a day, so a fresher copy has nothing new to show |

> [!WARNING]
> **Check the whole path to the screen**
>
> A stream that lands in five seconds does nothing for a dashboard that caches its queries for an hour, or for a downstream table that rebuilds once a night. Measure the delay of every step between the source and the person looking at the number, and start with the longest one.

## Tradeoffs

| Pro | Con |
| --- | --- |
| Changes visible in seconds, deletes included | A process that has to be running at all times, with someone who answers when it isn't |
| Intermediate states are kept in the change log | Needs permissions on the source that a read-only batch user doesn't have |
| The batch keeps working when the stream stops | Two paths to the same data, which have to be compared ([Reconciling Realtime With Batch](/book/0805-reconciling-realtime-with-batch)) |

## Anti-Patterns

> [!CAUTION]
> **Don't retire the batch once the stream works**
>
> The stream only knows what changed since it started -- it can't rebuild a table. The day it loses its position you need the full replace, and it had better be a job that still runs.

> [!CAUTION]
> **Don't stream a table because the stream already exists**
>
> Adding one more table to a running log reader is one line of configuration. Then you have another change log to compact, another view that dedups on every read, and another table to reconcile.

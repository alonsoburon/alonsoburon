---
title: "Hybrid Append-Merge"
part: "04-load-strategies"
partTitle: "Part IV - Load Strategies"
order: 35
number: "4.5"
description: "Extract once, load to two engines: append-only log in columnar, current-state table in transactional. The complexity ceiling of the batch patterns."
---

> **One-liner:** Extract once, load to two engines: append-only log in columnar, current-state table in transactional. The complexity ceiling of the batch patterns.

[Append and Materialize](/book/0404-append-and-materialize) gives you cheap appends and a full extraction log, but every read pays a `ROW_NUMBER()` dedup scan -- fine for analytical queries that run a few times a day, painful for an API that hits the table hundreds of times per minute. [Merge / Upsert](/book/0403-merge-upsert) gives you a clean current-state table with zero read overhead, but MERGE in columnar engines is expensive per run, which caps extraction frequency. When you have consumers on both sides -- analysts who want history and operational systems that need low-latency point queries -- neither pattern alone covers both.

The solution is to extract once and load the same batch to two destinations, each playing to its strength:

1. **Columnar** (e.g. BigQuery): append-only log table via pure INSERT. History lives here, and the dedup view from [Append and Materialize](/book/0404-append-and-materialize) gives analysts current state when they need it.
2. **Transactional** (e.g. PostgreSQL): current-state table via `INSERT ... ON CONFLICT DO UPDATE`. Instant point queries for APIs, app backends, and services that validate state before acting.

![One extracted batch in _stg_orders (orders 1001, 1002, 1003) is loaded to two destinations. An INSERT appends it to orders_log in BigQuery, which keeps every run, so analysts query a dedup view and have history and replay. An UPSERT writes it to orders in PostgreSQL, which holds one current row per key, so APIs and app backends run instant point queries with no dedup.](/book/0405-hybrid-append-merge.svg)

## Why Two Engines

On a single columnar engine, adding a current-state table means running a MERGE alongside the append -- strictly worse than choosing one or the other. On a single transactional engine, the append log doesn't give you anything that `INSERT ... ON CONFLICT` doesn't already handle cheaply.

The pattern earns its complexity only when each destination plays to a different engine's strength. If you don't have two engines in your architecture, use [Append and Materialize](/book/0404-append-and-materialize) for columnar or [Merge / Upsert](/book/0403-merge-upsert) for transactional and stop there.

## Orchestration

The two writes must be treated as a single pipeline unit. If the append to columnar succeeds but the upsert to transactional fails, consumers see different versions of the truth depending on which engine they query.

**Idempotency on both sides.** The append side is naturally idempotent if combined with the dedup view -- duplicate rows in the log don't corrupt the current state. The upsert side is idempotent by design (`INSERT ... ON CONFLICT DO UPDATE` with the same data produces the same result). A retry of the full pipeline unit is safe as long as both writes use the same batch.

**Failure handling.** If either write fails, retry the full unit -- not just the failed half. Retrying only the failed side risks the two destinations drifting apart on `_extracted_at` if the batch is regenerated between retries.

> [!WARNING]
> **Earn this complexity per table**
>
> This is the most operationally complex batch load strategy in the book: two destinations, two failure modes, two retention policies, two schema-evolution policies, and the orchestrator treats the pair as a unit. Don't apply it as a default. Most tables don't have both analytical and operational consumers. Promote individual tables to this pattern only when a real consumer can't be served by [Append and Materialize](/book/0404-append-and-materialize) or [Merge / Upsert](/book/0403-merge-upsert) alone.

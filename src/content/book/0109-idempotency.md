---
title: "Idempotency"
part: "01-foundations-and-archetypes"
partTitle: "Part I - Foundations & Source Archetypes"
order: 11
number: "1.9"
description: "If rerunning the pipeline changes the destination, you have a bug."
---

> **One-liner:** If rerunning the pipeline changes the destination, you have a bug.

## What It Means

An idempotent pipeline produces the same destination state whether it runs once, twice, or ten times with the same input. No extra rows, no missing rows, no side effects from the previous run bleeding into the next one. The destination after run N+1 is indistinguishable from the destination after run N -- assuming the source didn't change between them.

This sounds obvious until you realize how many pipelines fail it. An append without dedup doubles the data on retry. A cursor that advances before the load confirms creates a permanent gap. A staging table that doesn't get cleaned up causes the next run to load stale data on top of fresh data -- in each case, the pipeline works fine on the first run and breaks on the second.

## Why It's the Foundation

Every other reliability property -- retries, backfills, failure recovery, concurrent runs -- depends on idempotency. If your orchestrator retries a failed run, it needs to know that re-executing the pipeline won't corrupt the destination. If you backfill a date range, you need to know that reprocessing already-loaded data won't create duplicates. If two runs overlap because the first one hung, you need to know the destination survives both.

Without idempotency, retries are dangerous, backfills require manual cleanup, and every failure becomes a unique investigation. With it, the recovery playbook for every failure is the same: run it again.

## Full Replace Gets It for Free

A pipeline that drops and reloads the entire table on every run is idempotent by construction. There's no prior state to interfere with, no cursor to manage, no accumulated history that a retry could corrupt. Run it once, run it five times -- the destination is the same because every run rebuilds it from scratch.

This is the strongest argument for full replace as the default. You don't have to think about idempotency because the architecture hands it to you. The moment you move to incremental, you leave this safe zone and take on the burden of proving that your pipeline still produces the same result regardless of how many times it runs, in what order, or after what failures.

## Incremental Has to Earn It

Incremental pipelines accumulate state across runs: a cursor position, a set of previously loaded keys, a log of appended rows. That state creates surface area for idempotency violations. The most common ones:

**Cursor advances before load confirms.** The high-water mark moves forward, but the data it points past never made it to the destination. The next run starts from the new position and the gap is permanent (unless a lookback window covers it -- see [Reliable Loads](/book/0406-reliable-loads)). Fix: advance the cursor only after the destination confirms the load.

**Append without dedup.** A retry appends the same batch again, and now the destination has two copies of every row. The pipeline "succeeded" both times, but the destination is wrong. Fix: use a dedup mechanism -- `INSERT ... ON CONFLICT` on transactional engines, a `ROW_NUMBER()` dedup view on columnar engines ([Append and Materialize](/book/0404-append-and-materialize)).

**Stateful staging that doesn't clean up.** The pipeline writes to a staging table, then loads from it. If the staging table isn't truncated before each run, a retry loads the previous batch plus the new one. Fix: truncate staging at the start of every run, not the end.

**Non-deterministic extraction.** The same query returns different results on different runs -- because the source changed between runs, or because the query uses `NOW()` in a way that shifts the window. This is harder to fix because the source is a moving target. Stateless window extraction helps by anchoring the window to a fixed offset rather than tracking state.

## The Test

The simplest way to verify idempotency: run the pipeline, snapshot the destination, run the same pipeline again with the same parameters, compare. If anything changed -- row count, column values, metadata -- the pipeline isn't idempotent and you need to understand why before it goes to production.

> [!TIP]
> **Automate the idempotency test**
>
> For your critical tables, a scheduled job that runs the pipeline twice on a staging copy and compares the results catches idempotency violations before they hit production. Especially valuable after pipeline changes -- a new column, a modified cursor, a changed load strategy can all break idempotency in ways that a single run won't reveal.

## Idempotency by Load Strategy

Each load strategy in Part IV has a different relationship with idempotency:

| Load strategy | Idempotent? | Why |
| --- | --- | --- |
| Full replace | By construction | Every run rebuilds from scratch -- no prior state to interfere |
| Append-only | At the table level, no. At the view level, yes | Retries append duplicates, but the dedup view still returns correct state |
| MERGE / upsert | Yes | Same key + same data = same result, regardless of how many times it runs |
| Append and materialize | At the view level, yes | Same as append-only: duplicates in the log, correct state in the view |
| Hybrid | Yes, if both sides are idempotent | Two destinations means two surfaces to verify |

The table reveals the pattern: full replace and MERGE are unconditionally idempotent. Append-based strategies are idempotent *at the consumer level* (the view), not at the storage level (the log). The distinction matters for storage cost and compaction frequency, but not for correctness -- which is the thing you actually care about.

## Statelessness and Idempotency

These two properties are related but distinct. A pipeline is **stateless** if it can run on a fresh machine with no prior context. A pipeline is **idempotent** if running it multiple times produces the same result. You can have one without the other:

![A two by two grid of statelessness (runs on a fresh machine) against idempotency (run it again, same result). Stateless and idempotent is the goal: full replace, or a stateless window plus merge, with nothing to manage and safe retries. Stateful and idempotent is acceptable: cursor plus merge needs the prior cursor but MERGE absorbs retries. Stateless and not idempotent is fragile: a stateless window plus raw INSERT duplicates rows on every retry and needs a dedup view or compaction. Stateful and not idempotent is to be avoided: cursor plus raw INSERT produces duplicates on retry and gaps when the cursor is lost.](/book/0109-stateless-idempotent.svg)

The goal is the top-left quadrant: stateless and idempotent. Full replace lives there naturally. Everything else requires deliberate design to get there -- and [Reliable Loads](/book/0406-reliable-loads) covers the mechanics.

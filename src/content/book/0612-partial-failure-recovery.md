---
title: "Partial Failure Recovery"
part: "06-operating-the-pipeline"
partTitle: "Part VI - Operating the Pipeline"
order: 55
number: "6.12"
description: "Half the batch loaded, the other half didn't -- now what?"
---

> **One-liner:** Half the batch loaded, the other half didn't -- now what?

A pipeline run that processes multiple tables can fail partway through: 40 tables succeed, 10 fail. Rerunning the entire job wastes time reprocessing the 40 tables that already landed correctly. Not rerunning leaves 10 tables stale, and the staleness compounds with every subsequent run that doesn't fix them. The real problem is knowing which tables failed, at which step, and whether to retry now or wait for the next scheduled run.

At scale, partial failures are daily. With hundreds of tables extracting from multiple sources, something fails every run -- a connection timeout on one source, a DML quota hit on the destination, a schema change on a table nobody warned you about. The pipeline that handles partial failures well is the one where failures are visible, scoped, and retriable without disrupting the tables that succeeded.

![Extract, Stage, Validate and Load each have a safe retry when they fail cleanly; a rejected load is retried from staging without re-extracting. If the load dies mid-write, full replace and partition swap rerun and overwrite the half-load, a MERGE stays half-applied until the same batch reruns, and an append lands rows twice and needs deduplication. Atomic loads turn every failure point into a free retry.](/book/0612-partial-failure-recovery.svg)

> [!WARNING]
> **Cursor safety and partial failures**
>
> If your cursors advance only after a confirmed successful load ([Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction)), partial failures don't create data gaps -- the failed tables simply get re-extracted on the next run. Stateless window extraction ([Stateless Window Extraction](/book/0303-stateless-window-extraction)) avoids the question entirely.

## Failure Modes

### Extraction Failed for Some Tables

Some tables extracted successfully, others hit a timeout, a connection error, or a source that was temporarily unavailable. The successful tables can proceed to load; the failed ones need re-extraction. Each table should have automatic retry on extraction errors -- a connection timeout on the first attempt often succeeds on the second, and waiting for the next scheduled run to discover that wastes an entire cycle. Two or three retries with a short backoff is enough; if the source is genuinely down, retrying indefinitely just adds load to a system that's already struggling ([Source System Etiquette](/book/0607-source-system-etiquette)). Your orchestrator should track per-table status, not just per-run status -- the successful tables should proceed to load even though the run as a whole is failed.

The common causes are connection timeouts (especially on slow on-prem sources), connection pool exhaustion when too many tables extract from the same source simultaneously, and source maintenance windows that nobody told you about. A table that fails for the same reason every Monday morning is a scheduling problem, not a retry problem -- move it to a different window or investigate the source's maintenance calendar ([Source System Etiquette](/book/0607-source-system-etiquette)).

### Extraction Succeeded, Load Failed

The data was extracted correctly but the destination rejected it -- DML quota exceeded, permission error, schema mismatch, disk full. The extraction is valid and may still be sitting in staging; if it is, you can retry the load without re-extracting. If staging is ephemeral (cleaned up per run), the extraction has to run again.

Destination quotas are the most common cause at scale. BigQuery runs at most 2 mutating DML statements (`UPDATE`, `DELETE`, `MERGE`) per table at a time and queues up to 20 more, and a pipeline that runs frequent merges against the same tables can fill the queue partway through -- the first 150 loads land fine, the remaining 50 get rejected. Spacing the merges out helps, but the real fix is knowing which tables didn't land and retrying them in the next window when the queue is clear. This is also where full replace earns its keep: a truncating load job or partition swap avoids the DML-heavy merge path entirely, and load jobs have their own limit (1,500 table modifications per table per day).

### Load Partially Applied

The load started but didn't finish -- rows were written but the job died mid-stream. What happens next depends on the load strategy: full replace and partition swaps are idempotent and can be safely rerun since the incomplete load gets overwritten. Append may have produced duplicates that need deduplication ([Duplicate Detection](/book/0613-duplicate-detection)). A merge split into several batches may be partially applied -- some rows updated, others not -- leaving the table in an inconsistent state where the same extraction's data is half-landed. See [Reliable Loads](/book/0406-reliable-loads) for making the load step itself resilient to interruption.

## Recovery Strategy

### Per-Table Retry

The first principle: retry only what failed, not the entire job. If 97/100 tables succeeded, rerunning all 100 wastes compute, risks introducing new failures on previously successful tables, and delays recovery. Your orchestrator should support re-running individual tables from a failed run -- if it doesn't, this is worth building, because the alternative is choosing between "rerun everything" and "wait for the next schedule." Some orchestrators support this natively -- Dagster lets you retry individual failed assets from a run's status page without touching the ones that succeeded (see [Orchestrators](/book/0905-orchestrators)).

The retry should also target the right step. A table that failed at extraction needs re-extraction; a table that extracted successfully but failed at load only needs the load retried -- preferably from the data already in staging, not from a fresh extraction that hits the source again for no reason.

### Staging as a Safety Net

If staging tables persist after extraction, a load failure can be retried from staging without hitting the source again. This is the faster recovery path and the one that's gentler on the source system -- the data is already extracted, you just need to land it. The tradeoff is storage cost: persistent staging means keeping a copy of every extracted table until the load confirms success (see [Cost Monitoring](/book/0603-cost-monitoring)). For most tables the cost is trivial; for a few massive ones it may matter.

If staging is ephemeral, a failed load requires full re-extraction. Whether that's acceptable depends on how expensive the extraction is and how soon the data needs to land. For small tables on a healthy source, re-extraction is fast and harmless. For a 50M-row table on a slow on-prem database during business hours, you may have to wait until the next safe window ([Source System Etiquette](/book/0607-source-system-etiquette)).

### Per-Table Status Tracking

Track each table's lifecycle explicitly: `extracting` -> `extracted` -> `loading` -> `loaded` / `failed`. On restart, tables stuck in `loading` are failed tables, not running ones -- treat them accordingly. A table that's been in `loading` for longer than its expected load duration either crashed or is hanging, and leaving it in limbo means nobody investigates.

The health table ([The Health Table](/book/0602-health-table)) should record the outcome per table per run -- not just `success` / `failure` but which step failed and why. This is what makes per-table retry possible: without a record of where each table stopped, every retry is a guess.

## Alerting on Partial Failures

Any failure, no matter how small, should mark the pipeline run as failed. A run where 197 tables succeeded and 3 failed is a failed run -- not a successful run with caveats. If your orchestrator reports it as success, the 3 broken tables disappear into the noise and nobody investigates until a consumer complains. The run status should be unambiguous: if anything didn't land, the run failed.

The tension is failure fatigue. If the pipeline fails every single run because one flaky table times out on Mondays, the team learns to ignore the failure status -- and the one time 50 tables fail for a real reason, nobody notices because the alert looks the same as every other Monday. Your alerting ([Alerting and Notifications](/book/0605-alerting-and-notifications)) needs to distinguish between the two: include the count of failed tables, which ones, which step failed, and whether the failure is retryable. "Run failed: 3 tables (invoices, order_lines, products) -- extraction timeout, auto-retry exhausted" is actionable. "Run failed" with no context trains people to click dismiss.

## Anti-Patterns

> [!CAUTION]
> **Don't rerun everything**
>
> Retry only the failed tables. Rerunning the entire pipeline to fix 3 failures wastes compute, risks new failures on previously successful tables, and delays recovery.

> [!WARNING]
> **Don't leave tables stuck in loading**
>
> A table in `loading` after the run process has died is a failed table. If your recovery logic doesn't detect and reset orphaned states, those tables sit in limbo indefinitely -- neither loaded nor marked for retry.

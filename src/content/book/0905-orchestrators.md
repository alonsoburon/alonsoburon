---
title: "Orchestrators"
part: "09-appendix"
partTitle: "Part IX - Appendix"
order: 75
number: "9.5"
description: "Dagster, Airflow, and Prefect compared on scheduling, freshness, backfill, and data quality."
---

Every pattern in the book works regardless of tooling. This page names names.

An orchestrator schedules extractions, retries failures, and tracks what happened on each run. The relevant concerns are scheduling cadence ([Scheduling and Dependencies](/book/0606-scheduling-and-dependencies)), tiered freshness ([Tiered Freshness](/book/0608-tiered-freshness)), backfill execution ([Backfill Strategies](/book/0611-backfill-strategies)), and health table population ([The Health Table](/book/0602-health-table)). The three serious options for a Python-based stack are Dagster, Airflow, and Prefect -- each models work differently, and the model shapes what's easy.

## Feature Comparison

| Concern | Dagster | Airflow 3 | Prefect 3 |
| --- | --- | --- | --- |
| Pipeline unit | Software-defined asset | `@asset` decorator (creates a DAG per asset) or traditional DAG + tasks | Flow + tasks |
| Scheduling | Schedules + Sensors | Cron, data-aware triggers, asset-aware scheduling | Deployment schedules, automations |
| Freshness | Freshness policies per asset, violations in UI | Deadline alerts (3.1), which replaced the SLA callbacks removed in 3.0 | No native staleness tracking |
| Data quality | `@asset_check` inline after materialization | Custom operators, external tools | Artifacts + assertions |
| Backfill | Partition-based: select range in UI, per-partition retry | Scheduler-managed from UI (3.0): missing/all/failed runs, DAG-scoped. Asset partitions since 3.2 | Parameterized reruns, no native partition concept |
| Metadata | `add_output_metadata` per materialization | XComs, asset metadata for lineage | Artifacts on flow/task runs, metadata on `@materialize` assets |
| Concurrency | Per-resource limits (e.g. 2 connections to source X) | Pool-based (N slots per pool) | Global, deployment, and work pool limits |
| Managed offering | Dagster+ | Astronomer, MWAA, Cloud Composer | Prefect Cloud |
| Task SDK | Python | Python; Go, Java, and TypeScript are experimental | Python |
| Learning curve | Moderate -- asset model requires rethinking | Low for DAG users, moderate for asset model | Low -- decorators, minimal concepts |

## Dagster

Dagster's core abstraction is the **software-defined asset**: a function that produces a named data artifact, declared in code. One asset maps to one destination table -- `orders`, `customers`, `events` -- and the orchestrator tracks when each was last materialized, whether it's fresh, and what metadata the last run attached to it.

- **Partitioned assets** let you declare that `events` is partitioned by date, then backfill a range by selecting it in the UI. The orchestrator chunks the range into partition runs, respects concurrency limits, and tracks success per partition. Prefer monthly partitions over daily -- a yearly backfill with daily partitions spawns 365 individual runs with their own metadata and UI entries, while monthly gives you 12 with the same per-partition retry.
- **Asset checks** (`@asset_check`) run inline after materialization: row count validation, null rate thresholds, schema drift detection. Maps directly to [Data Contracts](/book/0609-data-contracts) and [Extraction Status Gates](/book/0610-extraction-status-gates).
- **Freshness policies** declare how stale an asset is allowed to be. Violations surface in the UI and trigger alerts -- the [SLA Management](/book/0604-sla-management) SLA expressed as a one-liner in the asset definition.
- **Custom metadata per materialization** (`context.add_output_metadata({"row_count": n})`) feeds the health table ([The Health Table](/book/0602-health-table)) as a side effect of every run, with no explicit INSERT required.
- **Sensors** trigger runs from external events. I use sensors to let dashboard admins trigger an on-demand refresh of the tables behind their reports, which means the pipeline only needs to run once daily while consumers who need fresher data pull it when they actually need it -- without a high-frequency schedule running for data nobody checks until 10 AM.
- **Concurrency limits per resource** cap concurrent extractions against a single source without global semaphores. At scale -- thousands of tables across dozens of sources -- this is what keeps the pipeline from overloading its own clients.

> [!NOTE]
> **Stateless by default**
>
> Dagster's asset model encourages stateless pipelines: each materialization reads from the source and writes to the destination with no persisted cursor between runs. Incremental cursors ([Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction)) can live in Dagster's built-in cursor mechanism or in the destination itself, but the orchestrator doesn't force a state store. This aligns with the [Idempotency](/book/0109-idempotency) goal.

**Where it costs you:**

- The asset abstraction requires rethinking pipeline structure, especially coming from a DAG/task mental model. The learning curve is real and takes a few weeks.
- Smaller community and fewer pre-built connectors than Airflow's ecosystem.
- Multi-table operations (extract 5 tables from one API call, split them) need multi-asset functions, which are more awkward than single-asset definitions.
- Dagster+ pricing is credit-based (per materialization), which can add up at high table counts with frequent schedules. Self-hosting on Kubernetes is the alternative but requires platform engineering.

## Airflow

Airflow is the most widely deployed orchestrator in the data ecosystem. Its traditional model is the **DAG** -- a directed acyclic graph of tasks -- and Airflow 3.0 (April 2025) added an `@asset` decorator that brings asset-oriented thinking into the framework alongside the existing DAG model.

Airflow 3 is a substantial release: asset-aware scheduling, scheduler-managed backfills with a UI, a new Task SDK for Python (Go, Java, and TypeScript versions are still experimental), DAG versioning, event-driven scheduling, and deadline alerts in 3.1. The gap between Airflow and Dagster narrowed significantly with this release.

- Widest connector ecosystem of any orchestrator -- if a source system has an API, there's probably an Airflow provider package for it.
- Pool-based concurrency control is straightforward: define a pool with N slots, assign tasks to it, and Airflow queues the rest.
- Backfills in 3.0 are scheduler-managed and triggerable from the UI with configurable reprocessing (missing, all, or failed runs) -- a major improvement over 2.x's CLI-only `airflow dags backfill`. They're still DAG-scoped, so backfilling `orders` for March reruns the entire DAG for that range including other tables in it. Airflow 3.2 (April 2026) added partitions to assets, which gets around this for tables declared with `@asset`.
- Mature managed offerings (Astronomer, AWS MWAA, Cloud Composer) all support Airflow 3 and handle infrastructure.
- The `@asset` decorator creates a DAG per asset with asset-aware scheduling, which means you can trigger downstream work when an upstream asset updates. The model is conceptually similar to Dagster's assets but architecturally different -- each `@asset` is its own DAG, and cross-asset data passes through XComs rather than through a shared graph context.
- The team already knows it, and that matters more than any feature comparison.

**Where it needs more wiring:**

- Populating the health table ([The Health Table](/book/0602-health-table)) with structured run metrics (row counts, durations, schema hashes) still requires explicit code per task. Asset metadata in 3.0 is oriented toward lineage tracking rather than the kind of per-run operational metrics that Dagster's `add_output_metadata` captures.
- SLA miss callbacks were removed in 3.0, and 3.1's deadline alerts add proactive monitoring on schedules -- but they don't directly measure data freshness as [SLA Management](/book/0604-sla-management) defines it. You still need your own staleness query.
- XComs improved in 3.0 but remain the primary mechanism for passing structured data between tasks, and at scale (hundreds of tables) the ergonomics for metadata like row counts and schema hashes feel heavier than Dagster's built-in approach.

> [!TIP]
> **One DAG per source system**
>
> Group tables by source system, with each table as a task within the DAG. One DAG per table creates hundreds of DAGs that overwhelm the scheduler and UI. One monolithic DAG creates a single point of failure where a stuck extraction blocks everything downstream. The per-source structure groups tables that share connection limits and scheduling cadence while keeping the blast radius of a failure scoped to one source.

## Prefect

Prefect 3 (September 2024) brought the events and automation system to open source, added a transactional interface for idempotent pipelines, and significantly improved performance for distributed workloads. The API is genuinely pleasant -- `@flow` on a Python function and it's orchestrated -- and Prefect Cloud removes infrastructure concerns for small-to-medium deployments.

- Python-native API with minimal boilerplate. The gap between "script that works" and "orchestrated pipeline" is the smallest of the three tools.
- Automations (trigger actions on flow/task state changes, external events) provide flexible alerting and event-driven scheduling.
- Ephemeral infrastructure via work pools -- Prefect spins up ECS tasks or Kubernetes jobs per run and deprovisions after completion, which keeps costs low for bursty workloads.
- The transactional interface lets you group tasks into transactions with automatic rollback on failure, which helps with the idempotency goals from [Idempotency](/book/0109-idempotency).

**Where it's limited at scale:**

- No native partition concept. Backfilling a date range means parameterizing the flow and triggering N runs manually -- the orchestrator doesn't know they form a logical unit.
- No first-class freshness tracking. Functions declared with `@materialize` become assets with their own metadata, but the health table ([The Health Table](/book/0602-health-table)) is entirely your responsibility.
- Concurrency is a combination of global concurrency limits, deployment limits, work pool limits, and work queue limits -- functional but less ergonomic.
- At scale (thousands of tables), the flow-per-table model generates UI clutter without the asset lineage graph that helps navigate large Dagster installations, unless you declare every table as an asset.

## Other Tools

- **Kestra** -- Event-driven, YAML-based. Good for non-Python teams and polyglot pipelines, with a visual flow editor. The tradeoff is losing Python-native advantages for data engineering.
- **Mage** -- Notebook-like UI, promising for exploratory work but less mature for production at scale. The UI also gets painfully slow over time, and is by far the most volatile one.
- **cron + scripts** -- Acceptable for < 10 tables with no dependencies and no backfill needs. Falls apart the moment you need retries, visibility, or any coordination between jobs.

> [!WARNING]
> **Never build your own orchestrator**
>
> Every team that builds a custom orchestrator eventually rebuilds 60% of Airflow, poorly. The "we just need a simple scheduler" conversation leads to a homegrown system with no UI, no backfill capability, no alerting, and a bus factor of one. Use a real orchestrator and spend the engineering time on the pipelines.

## My Recommendation

For a new project, start with **Dagster**. The asset model maps 1:1 to the "one asset = one destination table" structure this book is built around, partition-based backfills are the hardest thing to build from scratch, and inline asset checks plus freshness policies implement half of Part VI as configuration. The asset graph and partition-based backfills have justified the learning curve many times over.

**Airflow** is a strong choice when the team already runs it, when you need the widest connector ecosystem, or when Airflow 3's asset model and managed backfills cover your needs without Dagster's steeper learning curve. The 3.0 release closed many of the gaps that used to make the comparison one-sided -- asset-aware scheduling, UI-managed backfills, and the Task SDK are real improvements. Structure one DAG per source system, add health table inserts per task, and it works well. If you're still on Airflow 2.x, upgrading to 3 is worth the effort before considering a migration to a different tool.

**Prefect** is the right pick for smaller teams (< 500 tables) that value developer velocity and don't need partition-aware backfills or per-asset freshness tracking. Prefect Cloud removes infrastructure overhead entirely, and the transactional interface aligns well with idempotency goals. Move to Dagster when backfill complexity or table count outgrows it.

| Scenario | Recommendation |
| --- | --- |
| New project, pipeline-focused | Dagster |
| Existing Airflow, already on 3.x or upgrading | Stay on Airflow 3 |
| Existing Airflow 2.x | Upgrade to 3 before considering migration |
| Small team, < 500 tables, no platform engineer | Prefect Cloud |
| Non-Python team or polyglot stack | Kestra, or Airflow 3 if its experimental Go/Java/TypeScript SDKs are enough |

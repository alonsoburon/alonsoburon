---
title: "Extractors and Loaders"
part: "09-appendix"
partTitle: "Part IX - Appendix"
order: 76
number: "9.6"
description: "Managed connectors, dlt, and custom Python compared, with when to use each."
---

## The Spectrum

Extractor/loader tools sit on a spectrum from fully managed to fully custom. On the managed end, Fivetran handles everything -- connectors, scheduling, schema decisions, infrastructure -- and you accept whatever it decides. On the custom end, you write Python with SQLAlchemy, own every line, and maintain every failure mode. In between, Airbyte gives you managed connectors with more visibility into what they do, and dlt gives you a Python library that handles the plumbing while leaving schema control, deployment, and orchestration in your hands.

Where you belong on this spectrum depends on how many sources you need to cover, how much control you need over the syntactic layer ([What Is Syntactic Transformation](/book/0102-what-is-conforming)), whether someone else's schema decisions are acceptable for your destination, and price. A self-built stack running dlt on your own infrastructure with BigQuery as the destination can run thousands of tables for a few hundred dollars a month in compute and storage. The same workload on Fivetran costs an order of magnitude more because you're paying per active row, per connection -- and you're paying for the engineering you didn't have to do, which is a valid tradeoff only if you genuinely don't have the engineering capacity.

## Comparison

| Tool | Type | Schema control | Incremental | Naming | Deployment | Best for |
| --- | --- | --- | --- | --- | --- | --- |
| **Fivetran** | Fully managed | None -- Fivetran decides | Built-in cursors | Fivetran decides | SaaS | Teams without engineering capacity |
| **Airbyte** | Semi-managed | Limited -- the connector decides types | Built-in per connector | Configurable | Cloud or self-hosted | SaaS sources (Salesforce, Stripe) |
| **dlt** | Python library | Full -- schema contracts, naming conventions | Cursor or stateless window | Configurable (`snake_case` default) | You deploy it | SQL sources, custom APIs, full control |
| **Custom Python** | Code | Total | You build it | You decide | You deploy it | Legacy/niche sources, extreme requirements |

## dlt

dlt is an open-source Python library for loading data into warehouses. It handles type inference, Parquet/JSONL serialization, destination-specific load jobs, and schema evolution -- the plumbing that every loader needs and nobody wants to build twice.

### The Standard Way: sql_database and sql_table

dlt ships with a `sql_database` source that reflects an entire database via SQLAlchemy and yields every table as a resource, and a `sql_table` function for extracting individual tables. For most teams getting started, this is the right entry point:

```python
import dlt
from dlt.sources.sql_database import sql_database, sql_table

# Full database: reflect all tables, load everything
source = sql_database(
    credentials="postgresql://user:pass@host/db",
    schema="public",
    backend="pyarrow",  # or "sqlalchemy", "pandas", "connectorx"
)

# Single table with incremental merge
orders = sql_table(
    credentials="postgresql://user:pass@host/db",
    table="orders",
    incremental=dlt.sources.incremental("updated_at"),
    primary_key="order_id",
    write_disposition="merge",
    backend="pyarrow",
)

pipeline = dlt.pipeline(
    pipeline_name="my_pipeline",
    destination="bigquery",
    dataset_name="raw_erp",
)
pipeline.run(source)
```

The `sql_database` source handles schema reflection, type mapping, and batching automatically. Four backends are available: `sqlalchemy` (default, yields Python dicts), `pyarrow` (yields Arrow tables -- significantly faster for columnar destinations), `pandas` (yields DataFrames), and `connectorx` (parallel reads for large tables).

Callbacks let you customize behavior per table without writing custom extraction code:

- **`table_adapter_callback`** -- receives each reflected table and lets you modify which columns get extracted, add computed columns, or skip tables entirely. This is where you'd exclude PII columns ([Partial Column Loading](/book/0209-partial-column-loading)) or add metadata columns.
- **`type_adapter_callback`** -- overrides SQLAlchemy type mappings. If your source has `FLOAT` columns that should land as `DECIMAL`, this is where you fix it before any data moves.
- **`query_adapter_callback`** -- modifies the SELECT query before execution. Add WHERE clauses for scoped extraction ([Scoped Full Replace](/book/0204-scoped-full-replace)), change the ORDER BY for cursor alignment, or inject hints for the source query planner.

For incremental loading, dlt tracks cursor state internally via `dlt.sources.incremental()` -- it stores the last value in a `_dlt_pipeline_state` table on the destination and picks up where it left off on the next run. Incremental merge requires a primary key on the resource so dlt can merge correctly; without one, you're appending duplicates on every run. This works well for simple cursor-based patterns ([Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction)) where you trust `updated_at` and want the library to manage state for you.

### Schema Contracts

dlt's schema contract system controls what happens when the source sends something unexpected. Four modes per entity (`tables`, `columns`, `data_type`): `evolve` (accept it), `freeze` (fail the pipeline), `discard_row` (drop the row), `discard_value` (drop the value).

```python
# Permissive: evolve everything, let the pipeline adapt
pipeline.run(source, schema_contract={"tables": "evolve", "columns": "evolve"})

# Conservative: freeze tables and types, evolve columns only
pipeline.run(source, schema_contract={
    "tables": "freeze", "columns": "evolve", "data_type": "freeze",
})
```

I run permissive (`evolve`/`evolve`) in production because at scale the alternative is a constant stream of freeze-triggered failures from ERP modules being activated, schema migrations, and column additions that are all legitimate. The monitoring layer ([Data Contracts](/book/0609-data-contracts)) catches what matters; the pipeline keeps running.

The conservative option makes sense when you have a small number of high-value tables where a schema surprise should stop the pipeline -- freeze tables to prevent junk table creation from source bugs, freeze types so a `VARCHAR` that suddenly arrives as `INT64` doesn't silently corrupt downstream queries.

One thing to know about `data_type: "evolve"`: when a column's type changes, dlt creates a variant column alongside it -- `amount__v_text` next to the original `amount` -- so old data stays intact while new rows land in the variant. Variant columns can accumulate if the source is messy with types.

> [!WARNING]
> **Discard modes break the replication boundary**
>
> Silently dropping rows or values means your destination no longer mirrors the source -- you've introduced an invisible filter that nobody downstream knows about. For extract-and-load workloads where the goal is faithful replication, stick to `evolve` and `freeze`. See [What Is Syntactic Transformation](/book/0102-what-is-conforming).

### Naming Conventions

dlt normalizes all identifiers through a naming convention before they reach the destination. The default is `snake_case` -- lowercased, ASCII only, special characters stripped. Other options include `duck_case` (case-sensitive Unicode), `direct` (preserve as-is), and SQL-safe variants (`sql_cs_v1`, `sql_ci_v1`).

This is a one-time decision with permanent consequences -- the same tradeoff described in [Schema Naming Conventions](/book/0707-schema-naming-conventions). Changing the convention after data exists is destructive: dlt re-normalizes already-normalized identifiers (it doesn't store the originals), which means every table and column name in your destination could change.

> [!WARNING]
> **Normalization can collide source keys**
>
> dlt detects some collision types (case-sensitive convention on a case-insensitive destination, convention changes on existing tables) but does not detect collisions in the source data itself. If two dictionary keys or column names normalize to the same identifier under `snake_case`, they merge silently -- the last value wins. This is rare in SQL tables (column names are unique at the source) but common in JSON/dict sources where keys like `ProductID` and `product_id` can coexist. Audit nested or dict-based sources before the first load.

### Destination Gotchas

Destination engines have format-specific limitations that dlt inherits:

- **BigQuery**: cannot load JSON columns from Parquet files -- the job fails permanently. Use JSONL or Avro for tables with JSON columns.
- **Snowflake**: `VARIANT` columns loaded from Parquet land as strings, not queryable JSON. Downstream queries need `PARSE_JSON()` to unwrap them. `PRIMARY KEY` and `UNIQUE` constraints are metadata-only.
- **PostgreSQL**: the default `insert_values` loader generates large INSERT statements. Switching to the CSV loader (`COPY` command) is several times faster.

### Stateless Operation

dlt persists pipeline state in a local directory (schema cache, pending packages, load history) and in the destination (`_dlt_version`, `_dlt_pipeline_state`). For stateless operation ([Idempotency](/book/0109-idempotency)), delete the pipeline directory before every run to prevent stale caches from causing errors on staging tables that were cleaned up after the last merge.

Even with a clean local directory, dlt caches schema metadata in the destination's `_dlt_version` table. If a staging table is deleted after merge but the destination-side cache survives, the next load can skip table creation and fail. Use dlt's `refresh="drop_resources"` mechanism or delete cache entries before each load.

Combined with a stateless trailing-window extraction ([Stateless Window Extraction](/book/0303-stateless-window-extraction)), the pipeline has no persisted state between runs -- every execution is independent and idempotent.

### Going Custom

At scale, I don't use `sql_database` or `sql_table` -- I use dlt as a loader only and build extraction, merge, and schema evolution myself. The reasons are specific to my workload (thousands of tables, custom partition-pruned merges, PyArrow batching for performance), and most teams won't need this level of control. But if you outgrow the standard `sql_table` path, here's what I replaced and why:

- **Extraction**: custom `@dlt.resource` functions with manual SQL via SQLAlchemy instead of `sql_table`. I build the query myself (including the WHERE clause for trailing-window extraction) and yield PyArrow tables via dlt's `row_tuples_to_arrow` helper -- significantly faster than dict-based iteration for large tables.
- **Merge**: custom DELETE+INSERT+QUALIFY in a BigQuery transaction instead of dlt's built-in merge. dlt's merge rewrites all touched partitions; ours prunes the DELETE to only the months that appear in the staging data, which matters when a 7-day trailing window touches rows across 2-3 partition months on a table with years of history.
- **Schema evolution**: custom `ALTER TABLE ADD COLUMN` before the merge step, with a mapping for BigQuery's legacy type names (`FLOAT` → `FLOAT64`, `INTEGER` → `INT64`) that the schema API returns.
- **Incremental state**: no `_dlt_pipeline_state` table. The trailing window ([Stateless Window Extraction](/book/0303-stateless-window-extraction)) means every run re-extracts the same N-day range regardless of what happened before -- no cursor to track, no state to corrupt.

dlt still handles the load job itself (`pipeline.run()` with `write_disposition="replace"` to staging), Parquet serialization, `_dlt_id`/`_dlt_load_id` generation, schema contracts, and naming conventions. The library earns its place even when you bypass most of its extraction and merge machinery.

> [!NOTE]
> **dlt and append-and-materialize**
>
> dlt's three write dispositions are `replace`, `append`, and `merge`. There's no built-in support for the append-and-materialize pattern from [Append and Materialize](/book/0404-append-and-materialize) -- appending every extraction to a log table and deduplicating via a view. You can use `write_disposition="append"` to build the log, but the dedup view, compaction job, and materialization schedule are entirely yours to build and maintain outside of dlt. If append-and-materialize is your primary load strategy for columnar destinations, know that dlt handles the append step but everything after it -- the view, the compaction, the partition management -- is custom SQL you manage separately.

## Airbyte

Airbyte provides a catalog of managed connectors -- pre-built extractors for SaaS APIs (Salesforce, HubSpot, Stripe, Jira) and databases (PostgreSQL, MySQL). Each connector handles authentication, pagination, rate limiting, and incremental state. Available as a cloud service or self-hosted on Kubernetes (`abctl` runs a local cluster inside Docker).

**Where it works well**: SaaS sources where you don't have direct database access and the API is the only option. Writing a Salesforce extractor from scratch means handling OAuth refresh, query pagination, bulk API vs REST API selection, and field-level security. Airbyte's connector does this, and when it works, it saves weeks. CDC support for PostgreSQL and MySQL is available through Debezium-backed connectors, which gives you change streams without managing Debezium infrastructure directly.

**Where it gets complicated**: Airbyte writes one typed table per stream, adds its own `_airbyte_*` metadata columns, and lands nested JSON as a single column. The types and column names are the connector's decision, sitting between your source and your destination without your explicit control. Connector quality varies significantly; some are maintained by Airbyte's core team, others by the community, and community connectors break on edge cases that the core team never tested. The self-hosted (OSS) version requires you to operate its Kubernetes infrastructure, and the cloud tier imposes sync frequency minimums (one hour on the standard plan) that may not match your freshness requirements.

> [!TIP]
> **Check the connector support level**
>
> Airbyte classifies connectors by who supports them: Airbyte, Enterprise, Marketplace, or Custom. For production pipelines, stick to Airbyte and Enterprise connectors. Marketplace connectors can change without notice, which means your downstream queries break when someone pushes an update.

## Fivetran

Fully managed, zero code, zero infrastructure. You authenticate a source, pick a destination, set a sync schedule, and Fivetran handles everything else. For teams without engineering capacity or for SaaS sources where the connector exists and works well, this is the fastest path to having data in your warehouse.

The tradeoff is control. Fivetran decides column types, naming conventions, and how to handle nested data. You can't inject metadata columns ([Metadata Column Injection](/book/0501-metadata-column-injection)), can't control the schema contract ([Data Contracts](/book/0609-data-contracts)), and can't customize the merge strategy. What lands in your destination is what Fivetran decided, and if that decision is wrong for your use case, your only recourse is a support ticket.

Fivetran does add its own metadata columns (`_fivetran_synced`, `_fivetran_deleted`) and handles soft deletes for some connectors. These are useful but non-standard -- your downstream queries become Fivetran-aware, which creates coupling that matters if you ever migrate off the platform.

**Cost**: priced by Monthly Active Rows (MAR). Affordable for small volumes, expensive at scale -- a row counts once per month when it changes, no matter how many times it syncs, so a table where 10 million rows change every month is billed for 10 million. Sync frequency minimum is 15 minutes on the standard tier, 1 minute on enterprise and business critical. At scale -- hundreds or thousands of tables -- Fivetran's pricing becomes a serious constraint; the math works best when you have a few dozen high-value SaaS sources and the engineering team to maintain them doesn't exist.

## Custom Python + SQLAlchemy

When the source is niche enough that no connector exists -- a legacy ERP with a proprietary database, a vendor-specific API with no public documentation, a mainframe behind three layers of VPN -- you write it yourself.

SQLAlchemy is the universal connector for SQL sources. It covers PostgreSQL, MySQL, SQL Server, SAP HANA, and dozens of other databases with a unified API for connection management, query execution, and type introspection. For extraction specifically, three backends cover most needs:

- **SQLAlchemy** (universal): works everywhere, reasonable performance, handles all types.
- **PyArrow**: fast columnar reads, good for wide tables headed to columnar destinations. Doesn't handle every type (JSONB on PostgreSQL, for example).
- **ConnectorX**: parallel reads that saturate the network. Best for large tables where single-threaded extraction is the bottleneck.

> [!WARNING]
> **Custom extractors accumulate**
>
> Every custom extractor is a maintenance surface. After a year, you'll have 15 of them, each with slightly different error handling, slightly different retry logic, and slightly different assumptions about how types map. If you find yourself writing the third custom extractor, evaluate whether dlt or another library can absorb the common plumbing before the codebase becomes a collection of snowflakes.

The cost is everything else. Schema evolution, error handling, retry logic, state management, observability -- dlt and Airbyte handle these as features, and with custom code, they're your problem. You also own type mapping: deciding that a SQL Server `DATETIME2(7)` should land as `TIMESTAMP` in BigQuery (truncating 100-nanosecond precision to microseconds) is now an explicit choice you make in code, not something a library infers for you.

Worth it when no alternative exists or when the extraction logic is complex enough that a generic tool gets in the way. Most production pipelines end up with at least a few custom extractors for the sources that no tool covers.

## Decision Table

| Source type | Recommended | Why |
| --- | --- | --- |
| Direct DB access, SQL sources | dlt or custom SQLAlchemy | Full control over extraction and syntactic transformation |
| SaaS APIs (Salesforce, Stripe) | Airbyte or Fivetran | Managed connectors handle auth, pagination, rate limits |
| File-based (S3, SFTP, CSV drops) | dlt or custom | Connector overhead not justified for file reads |
| Legacy/niche sources | Custom SQLAlchemy | No connector exists |
| Team without engineering capacity | Fivetran | Zero code, zero ops |

> [!TIP]
> **Mix and match tools freely**
>
> Running dlt for your SQL sources and Fivetran for two SaaS APIs is a perfectly valid architecture. The destination doesn't care which tool loaded the data, as long as your naming convention and metadata columns are consistent across all of them.

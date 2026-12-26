---
title: "Glossary"
part: "09-appendix"
partTitle: "Part IX - Appendix"
order: 73
number: "9.3"
description: "The terms the book uses, each with a link to the pattern that explains it."
---

**Append-and-materialize** -- Load strategy that appends every extraction as new rows to a log table and deduplicates to current state via a view. Avoids MERGE cost on columnar engines. See [Append and Materialize](/book/0404-append-and-materialize).

**At-least-once** -- Delivery guarantee of a change stream: no change is lost, but any of them can arrive more than once. The dedup is yours. See [Landing a Change Stream](/book/0804-landing-a-change-stream).

**Backfill** -- Reloading a historical date range or an entire table to correct accumulated drift, recover from corruption, or onboard a new table. See [Backfill Strategies](/book/0611-backfill-strategies).

**Batch ID (`_batch_id`)** -- Metadata column that correlates all rows from the same extraction run. Used for rollback, debugging, and reconciliation. See [Metadata Column Injection](/book/0501-metadata-column-injection).

**Change data capture (CDC)** -- Reading the inserts, updates, and deletes a source commits, usually from its transaction log. Sees the hard deletes that a cursor can't. See [Change Capture](/book/0802-change-capture).

**Closed document** -- A record that is immutable (e.g. posted invoice). In many jurisdictions, modifying a closed invoice is illegal. See [Open/Closed Documents](/book/0307-open-closed-documents).

**Cold tier** -- Freshness tier for historical data refreshed weekly or monthly via full replace. The purity safety net. See [Tiered Freshness](/book/0608-tiered-freshness).

**Compaction** -- Collapsing an append log to one row per key, removing all historical versions. Always collapse-to-latest (`QUALIFY ROW_NUMBER() = 1`), never trim-by-date. See [Append and Materialize](/book/0404-append-and-materialize).

**Corridor** -- The combination of source type and destination type. Transactional -> Columnar (e.g. PostgreSQL -> BigQuery) or Transactional -> Transactional (e.g. PostgreSQL -> PostgreSQL). Same pattern, different trade-offs. See [Corridors](/book/0107-corridors).

**Cursor** -- A high-water mark (typically `MAX(updated_at)` or `MAX(id)`) used to extract only rows that changed since the last run. See [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction).

**Data contract** -- Explicit, checkable rules at the boundary between source and destination: schema shape, volume range, null rates, freshness. See [Data Contracts](/book/0609-data-contracts).

**Dedup view** -- A SQL view over an append log that uses `ROW_NUMBER() OVER (PARTITION BY pk ORDER BY _extracted_at DESC) = 1` to expose only the latest version of each row. See [Append and Materialize](/book/0404-append-and-materialize).

**EL** -- Extract-Load with zero transformation. The theoretical ideal that never survives contact with real systems. See [Data Never Moves Unchanged](/book/0101-the-el-myth).

**Evolve** -- Schema policy that accepts new columns from the source and adds them to the destination automatically. The recommended default for most tables. See [Data Contracts](/book/0609-data-contracts).

**Extracted at (`_extracted_at`)** -- Metadata column recording when the pipeline pulled the row, not when the source last modified it. Foundation for dedup ordering in append-and-materialize. See [Metadata Column Injection](/book/0501-metadata-column-injection).

**Extraction gate** -- A check between extraction and load that blocks the load when the result looks implausible (0 rows from a table that normally has data, row count outside expected range). See [Extraction Status Gates](/book/0610-extraction-status-gates).

**Faithful replication** -- The goal of the pipeline: landing data in the destination so it matches the source exactly, with only the form-level changes needed to survive the crossing. See [Data Never Moves Unchanged](/book/0101-the-el-myth).

**Freeze** -- Schema policy that rejects any schema change and fails the load. Reserved for tables with stable, critical schemas. See [Data Contracts](/book/0609-data-contracts).

**Freshness** -- How recently the destination reflects the source. The other end of the purity tradeoff. See [Purity vs. Freshness](/book/0108-purity-vs-freshness).

**Full replace** -- Drop and reload the entire table on every run. Stateless, idempotent, catches everything. The default until the table outgrows the scan window. See [Full Scan Strategies](/book/0201-full-scan-strategies).

**Hard delete** -- A source row that was physically removed. Invisible to any cursor-based extraction. Requires a separate detection mechanism. See [Hard Delete Detection](/book/0306-hard-delete-detection).

**Hard rule** -- A constraint enforced by the database: PK, UNIQUE, NOT NULL, FK, CHECK. If the system rejects violations at write time, it's hard. See [Hard Rules, Soft Rules](/book/0106-hard-rules-soft-rules).

**Health table** -- Append-only table with one row per table per pipeline run, capturing raw measurements (row counts, timing, status, schema fingerprint). See [The Health Table](/book/0602-health-table).

**Hot tier** -- Freshness tier for actively changing data refreshed multiple times per day via incremental extraction. See [Tiered Freshness](/book/0608-tiered-freshness).

**Idempotent** -- A pipeline that produces the same destination state whether it runs once or ten times with the same input. Full replace gets it for free; incremental has to earn it. See [Idempotency](/book/0109-idempotency).

**Metadata columns** -- Columns injected during extraction that don't exist in the source: `_extracted_at`, `_batch_id`, `_source_hash`. See [Metadata Column Injection](/book/0501-metadata-column-injection).

**Open document** -- A record that can still be modified (e.g. draft invoice, pending order). Contrast with closed document. See [Open/Closed Documents](/book/0307-open-closed-documents).

**Partition swap** -- Replace data at partition granularity without touching the rest of the table. See [Partition Swap](/book/0202-partition-swap).

**Purity** -- The degree to which the destination is an exact clone of the source at a given point in time. Full replace maximizes it; incremental carries purity debt. See [Purity vs. Freshness](/book/0108-purity-vs-freshness).

**QUALIFY** -- SQL clause that filters directly on window functions without a subquery. Native on BigQuery, Snowflake, ClickHouse (since 24.4), and Redshift (since July 2023). Not supported on PostgreSQL, MySQL, SQL Server. See [Deduplication (QUALIFY vs Subquery)](/book/0901-sql-dialect-reference#deduplication-qualify-vs-subquery).

**Reconciliation** -- Post-load verification that the destination matches the source: row count comparison, aggregate checks, hash comparison. See [Reconciliation Patterns](/book/0614-reconciliation-patterns).

**Replication slot** -- The named position PostgreSQL remembers for each reader of its transaction log. The server keeps the log until the slot confirms it, so a forgotten slot fills the disk. See [Change Capture](/book/0802-change-capture).

**Schema policy** -- How the pipeline responds when the source schema changes. Two valid modes: evolve (accept) or freeze (reject). See [Data Contracts](/book/0609-data-contracts).

**Scoped full replace** -- Full-replace semantics applied to a declared scope (e.g. current year) while historical data outside the scope is frozen. See [Scoped Full Replace](/book/0204-scoped-full-replace).

**SLA** -- Service Level Agreement. Four components: table/group, freshness target, deadline, measurement point. See [SLA Management](/book/0604-sla-management).

**Soft rule** -- A business expectation with no database enforcement. "Quantities are always positive," "only open invoices get deleted." Your pipeline must survive these being wrong. See [Hard Rules, Soft Rules](/book/0106-hard-rules-soft-rules).

**Source hash (`_source_hash`)** -- Hash of all business columns at extraction time. Enables change detection without relying on `updated_at`. See [Metadata Column Injection](/book/0501-metadata-column-injection), [Hash-Based Change Detection](/book/0208-hash-based-change-detection).

**Staging swap** -- Load into a staging table, validate, then atomically swap to production. Zero downtime, trivial rollback. See [Staging Swap](/book/0203-staging-swap).

**Stateless window** -- Extract a fixed trailing window on every run with no cursor state between runs. The default incremental approach for most tables. See [Stateless Window Extraction](/book/0303-stateless-window-extraction).

**Syntactic transformation** -- The form-level work data needs to survive moving between systems without changing meaning: type casting, metadata injection, null handling, charset encoding, key synthesis. If it changes business meaning, it belongs downstream in the serving layer. See [What Is Syntactic Transformation](/book/0102-what-is-conforming).

**Synthetic key (`_source_key`)** -- A hash of immutable business columns, used as the merge key when the source has no stable primary key. See [Synthetic Keys](/book/0502-synthetic-keys).

**Tiered freshness** -- Splitting a pipeline into hot, warm, and cold tiers so tables are refreshed at the cadence that matches their consumption, not at a uniform schedule. See [Tiered Freshness](/book/0608-tiered-freshness).

**Tombstone event** -- A delete in a change stream: the key and very little else. Lands as one more row in the log and is filtered out only after the dedup. See [Landing a Change Stream](/book/0804-landing-a-change-stream).

**Transaction log position** -- Where a commit sits in the source's log: an LSN on PostgreSQL and SQL Server, a binlog file and offset on MySQL. Orders the changes and marks where the stream starts. See [Backfill Then Stream](/book/0803-backfill-then-stream).

**Warm tier** -- Freshness tier for recent data refreshed daily, typically overnight. The purity layer that catches what the hot tier missed. See [Tiered Freshness](/book/0608-tiered-freshness).

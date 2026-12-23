---
title: "Glossary"
part: "08-appendix"
partTitle: "Appendix"
order: 68
---
**Append-and-materialize** -- Load strategy that appends every extraction as new rows to a log table and deduplicates to current state via a view. Avoids MERGE cost on columnar engines. See [0404](/book/0404-append-and-materialize).

**Backfill** -- Reloading a historical date range or an entire table to correct accumulated drift, recover from corruption, or onboard a new table. See [0611](/book/0611-backfill-strategies).

**Batch ID (`_batch_id`)** -- Metadata column that correlates all rows from the same extraction run. Used for rollback, debugging, and reconciliation. See [0501](/book/0501-metadata-column-injection).

**Cold tier** -- Freshness tier for historical data refreshed weekly or monthly via full replace. Acts as the purity safety net. See [0608](/book/0608-tiered-freshness).

**Compaction** -- Collapsing an append log to one row per key, removing all historical versions. Always collapse-to-latest (`QUALIFY ROW_NUMBER() = 1`), never trim-by-date. See [0404](/book/0404-append-and-materialize).

**Conforming** -- Everything the data needs to survive the crossing between source and destination: type casting, metadata injection, null handling, charset encoding, key synthesis. If it changes business meaning, it belongs downstream. See [0102](/book/0102-what-is-conforming).

**Corridor** -- The combination of source type and destination type. Transactional -> Columnar (e.g. PostgreSQL -> BigQuery) or Transactional -> Transactional (e.g. PostgreSQL -> PostgreSQL). Same pattern, different trade-offs. See [0107](/book/0107-corridors).

**Cursor** -- A high-water mark (typically `MAX(updated_at)` or `MAX(id)`) used to extract only rows that changed since the last run. See [0302](/book/0302-cursor-based-extraction).

**Data contract** -- Explicit, checkable rules at the boundary between source and destination: schema shape, volume range, null rates, freshness. See [0609](/book/0609-data-contracts).

**Dedup view** -- A SQL view over an append log that uses `ROW_NUMBER() OVER (PARTITION BY pk ORDER BY _extracted_at DESC) = 1` to expose only the latest version of each row. See [0404](/book/0404-append-and-materialize).

**ECL** -- Extract, Conform, Load. The framework this book documents. The C handles type casting, metadata injection, null handling, key synthesis -- everything the data needs to land correctly. See [0101](/book/0101-the-el-myth).

**EL** -- Extract-Load with zero transformation. The theoretical ideal that never survives contact with real systems. See [0101](/book/0101-the-el-myth).

**Evolve** -- Schema policy that accepts new columns from the source and adds them to the destination automatically. The recommended default for most tables. See [0609](/book/0609-data-contracts).

**Extracted at (`_extracted_at`)** -- Metadata column recording when the pipeline pulled the row, not when the source last modified it. Foundation for dedup ordering in append-and-materialize. See [0501](/book/0501-metadata-column-injection).

**Extraction gate** -- A check between extraction and load that blocks the load when the result looks implausible (0 rows from a table that normally has data, row count outside expected range). See [0610](/book/0610-extraction-status-gates).

**Freeze** -- Schema policy that rejects any schema change and fails the load. Reserved for tables with stable, critical schemas. See [0609](/book/0609-data-contracts).

**Freshness** -- How recently the destination reflects the source. The other end of the purity tradeoff. See [0108](/book/0108-purity-vs-freshness).

**Full replace** -- Drop and reload the entire table on every run. Stateless, idempotent, catches everything. The default until the table outgrows the scan window. See [0201](/book/0201-full-scan-strategies).

**Hard delete** -- A source row that was physically removed. Invisible to any cursor-based extraction. Requires a separate detection mechanism. See [0306](/book/0306-hard-delete-detection).

**Hard rule** -- A constraint enforced by the database: PK, UNIQUE, NOT NULL, FK, CHECK. If the system rejects violations at write time, it's hard. See [0106](/book/0106-hard-rules-soft-rules).

**Health table** -- Append-only table with one row per table per pipeline run, capturing raw measurements (row counts, timing, status, schema fingerprint). See 0602.

**Hot tier** -- Freshness tier for actively changing data refreshed multiple times per day via incremental extraction. See [0608](/book/0608-tiered-freshness).

**Idempotent** -- A pipeline that produces the same destination state whether it runs once or ten times with the same input. Full replace gets it for free; incremental has to earn it. See [0109](/book/0109-idempotency).

**Metadata columns** -- Columns injected during extraction that don't exist in the source: `_extracted_at`, `_batch_id`, `_source_hash`. See [0501](/book/0501-metadata-column-injection).

**Open document** -- A record that can still be modified (e.g. draft invoice, pending order). Contrast with closed document. See [0307](/book/0307-open-closed-documents).

**Closed document** -- A record that is immutable (e.g. posted invoice). In many jurisdictions, modifying a closed invoice is illegal. See [0307](/book/0307-open-closed-documents).

**Partition swap** -- Replace data at partition granularity without touching the rest of the table. See [0202](/book/0202-partition-swap).

**Purity** -- The degree to which the destination is an exact clone of the source at a given point in time. Full replace maximizes it; incremental carries purity debt. See [0108](/book/0108-purity-vs-freshness).

**QUALIFY** -- SQL clause that filters directly on window functions without a subquery. Native on BigQuery, Snowflake, ClickHouse. Not supported on PostgreSQL, MySQL, SQL Server, Redshift. See [0801](/book/0801-sql-dialect-reference).

**Reconciliation** -- Post-load verification that the destination matches the source: row count comparison, aggregate checks, hash comparison. See [0614](/book/0614-reconciliation-patterns).

**Schema policy** -- How the pipeline responds when the source schema changes. Two valid modes in ECL: evolve (accept) or freeze (reject). See [0609](/book/0609-data-contracts).

**Scoped full replace** -- Full-replace semantics applied to a declared scope (e.g. current year) while historical data outside the scope is frozen. See [0204](/book/0204-scoped-full-replace).

**SLA** -- Service Level Agreement. Four components: table/group, freshness target, deadline, measurement point. See [0604](/book/0604-sla-management).

**Soft rule** -- A business expectation with no database enforcement. "Quantities are always positive," "only open invoices get deleted." Your pipeline must survive these being wrong. See [0106](/book/0106-hard-rules-soft-rules).

**Source hash (`_source_hash`)** -- Hash of all business columns at extraction time. Enables change detection without relying on `updated_at`. See [0501](/book/0501-metadata-column-injection), [0208](/book/0208-hash-based-change-detection).

**Staging swap** -- Load into a staging table, validate, then atomically swap to production. Zero downtime, trivial rollback. See [0203](/book/0203-staging-swap).

**Stateless window** -- Extract a fixed trailing window on every run with no cursor state between runs. The default incremental approach for most tables. See [0303](/book/0303-stateless-window-extraction).

**Synthetic key (`_source_key`)** -- A hash of immutable business columns, used as the MERGE key when the source has no stable primary key. See [0502](/book/0502-synthetic-keys).

**Tiered freshness** -- Splitting a pipeline into hot, warm, and cold tiers so tables are refreshed at the cadence that matches their consumption, not at a uniform schedule. See [0608](/book/0608-tiered-freshness).

**Warm tier** -- Freshness tier for recent data refreshed daily, typically overnight. The purity layer that catches what the hot tier missed. See [0608](/book/0608-tiered-freshness).

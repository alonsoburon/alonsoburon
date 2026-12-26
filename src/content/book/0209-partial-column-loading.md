---
title: "Partial Column Loading"
part: "02-full-replace-patterns"
partTitle: "Part II - Full Replace Patterns"
order: 20
number: "2.9"
description: "When you can't or won't extract all columns, do it explicitly, document what's missing and why, and accept that your destination is no longer a complete clone."
---

> **One-liner:** When you can't or won't extract all columns, do it explicitly, document what's missing and why, and accept that your destination is no longer a complete clone.

## Why Exclude Columns?

Most pipelines extract all columns. `SELECT *` from source, load to destination -- a complete clone. Partial column loading is a deliberate departure from that: you extract a subset of columns and leave the rest behind.

Three situations justify it:

**PII and restricted data.** GDPR, HIPAA, contractual data processing agreements. Some columns can't land in your analytics destination regardless of what consumers want. `national_id`, `ssn`, `raw_card_number` -- these don't belong in BigQuery, period.

**BLOBs and binary columns.** PDFs, images, audio files, attachments stored in the source database. Extracting them bloats transfer size, explodes storage costs at the destination, and is useless to anyone running SQL. Leave them in the source.

**Columns your destination can't represent.** A PostgreSQL `geometry` type, a SQL Server `hierarchyid`, a custom SAP compound type. Sometimes there's no clean mapping to the destination's type system. Excluding the column is preferable to a failed extraction or a corrupted value landing silently.

What doesn't justify it: filtering for "relevance." A wide table with 200 columns where analytics only uses 40 is not a reason to exclude 160. That's a semantic transformation, a decision about what matters, and it belongs downstream, not at the extraction layer. Consumers don't understand the difference between "this column has nulls" and "this column was never loaded."

![The source customers table has customer_id, name, email, is_active, national_id and id_photo. The extraction names its columns, so only the first four reach the destination. national_id stays behind because it is PII under GDPR with no processing basis; id_photo stays behind because it is a BLOB of about 2 MB per row that no consumer uses. Nothing in the destination table reveals that two columns are missing, so the exclusion and its reason have to be documented where consumers look.](/book/0209-partial-columns.svg)

## The Trap

The danger is the silence around the exclusion.

A consumer queries `destination.customers` looking for `national_id`. The column doesn't exist. They assume it's null in the source -- or worse, they assume the source doesn't have it. Neither is true. The column exists in the source with valid data; it just wasn't loaded.

A pipeline correctness problem becomes a business trust problem the moment the consumer makes a decision based on a gap they didn't know existed.

A second trap: schema drift. When a source table adds a new column, `SELECT *` picks it up automatically on the next run. An explicit column list doesn't. The destination falls silently behind the source -- no error, no alert, just a growing gap between what's there and what's available.

## When to Use It

| Reason | Example columns | Recoverable? |
| --- | --- | --- |
| PII / legal restriction | `ssn`, `national_id`, `raw_email` | Yes -- with proper access controls at source |
| Binary / attachment columns | `attachment_blob`, `document_pdf`, `photo` | Yes -- if consumers don't need binary data |
| Unextractable type | `location geometry`, `sap_custom_type` | Sometimes -- type casting may be an option first, everything *can* be a string |
| "Irrelevant" columns | Wide table, only 40 of 200 columns used | No -- this is a semantic transformation and belongs downstream |

Before excluding a column for type reasons, check [Type Casting and Normalization](/book/0503-type-casting-normalization). A type that can't be loaded directly can often be cast to a string or numeric representation. Partial loading is the fallback when casting isn't viable.

## The Pattern

Name every column explicitly. Comment every exclusion inline with the reason.

```sql
-- source: transactional
-- engine: postgresql
SELECT
    customer_id,
    name,
    email,
    is_active,
    created_at,
    updated_at
    -- national_id excluded: GDPR Art. 87 -- no processing basis
    -- id_photo excluded: BLOB, ~2MB per row, not used by any downstream consumer
FROM customers;
```

The comments serve two purposes: they document intent for the next engineer who touches this query, and they make the exclusion visible in code review.

At the destination, document what's missing at the table level -- not just in the pipeline code. A table description, a metadata entry, a README in the project folder. Wherever consumers go to understand the data, the exclusion needs to be there.

```sql
-- source: columnar
-- engine: bigquery
-- Destination table description (set via DDL or catalog):
-- "Partial load of source customers table. Excluded: national_id (GDPR Art. 87),
--  id_photo (BLOB). See pipeline docs for details."
```

Across thousands of tables in production we've never been burned by a silently missing column, and the reason is dull on purpose: we avoid partial extraction wherever we possibly can, and on the rare table where it's unavoidable we make the exclusion impossible to miss downstream -- in the documentation and in the conversation with whoever consumes it, never as a footnote buried in the pipeline code. We've watched the trap catch other teams precisely because "the destination is not a complete clone" lived only in the extraction query.

## Schema Drift Risk

Every time the source schema changes, a `SELECT *` pipeline adapts automatically. A named-column pipeline doesn't.

Add a schema diff check to your pipeline: compare the source column list against your extraction column list before each run and alert on new columns. A new column in the source is either something you should be loading (add it) or something you should be explicitly excluding (add it to the exclusion list with a comment). The only unacceptable outcome is not knowing it appeared.

```sql
-- source: transactional
-- engine: postgresql
-- Run before extraction to detect new source columns
SELECT column_name FROM information_schema.columns
WHERE table_name = 'customers' AND column_name NOT IN (
    'customer_id', 'name', 'email', 'is_active', 'created_at', 'updated_at',
    'national_id',  -- excluded: GDPR
    'id_photo'      -- excluded: BLOB
);
-- Non-empty result = new column appeared. Investigate before proceeding.
```

> [!WARNING]
> **New columns in products**
>
> The `products` table in this domain mutates -- new columns appear after deploys, making this a known risk. If you're running a partial column extraction on `products`, the schema diff check is not optional. A new `supplier_id` column that appears in the source and gets silently dropped at extraction will be invisible to every downstream consumer.

## By Corridor

> [!NOTE]
> **Transactional to Columnar**
>
> E.g. any source → BigQuery. Columnar stores have first-class column-level descriptions in their catalog. Use them. Set the table description and annotate each present column; note which columns are absent and why. Consumers who query the information schema or use a data catalog tool will see it without needing to find the pipeline code.

> [!NOTE]
> **Transactional to Transactional**
>
> E.g. any source → PostgreSQL. Same extraction SQL. At the destination, use `COMMENT ON COLUMN` or `COMMENT ON TABLE` to document the exclusions directly in the schema. It's the closest equivalent to a catalog annotation and it travels with the table.

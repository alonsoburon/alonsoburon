---
title: "Null Handling"
part: "05-syntactic-transformation"
partTitle: "Part V - The Syntactic Transformation Playbook"
order: 40
number: "5.4"
description: "NULL means NULL. Reflect the source as-is -- don't COALESCE, don't mix representations, don't solve downstream's problems in the pipeline."
---

> **One-liner:** NULL means NULL. Reflect the source as-is -- don't COALESCE, don't mix representations, don't solve downstream's problems in the pipeline.

## The Playbook

Faithful replication means reflecting the source as accurately as possible. If the source has NULL, land NULL. If the source has empty string, land empty string. If the source has `'N/A'`, land `'N/A'`. These are three different values with potentially three different meanings, and converting one to the other is a business decision -- it belongs downstream, not in the syntactic layer.

The temptation to "clean up" NULLs at extraction is strong, especially when you know downstream consumers will struggle with them. Resist it. A COALESCE in the extraction query looks harmless, but it makes an irreversible choice about what NULL means for every consumer of the table, and that choice may be wrong for some of them. A NULL `email` might mean "not provided" for the marketing team and "not applicable" for the billing team -- collapsing it to `''` destroys the distinction for both.

![A customers.email column holds one real address and three different representations of nothing: NULL (never populated), empty string (explicitly set to empty) and N/A (not applicable). Landing it as-is keeps 4 distinct values, and each downstream consumer decides how to unify them. Running COALESCE(email, '') in the pipeline merges NULL with the empty string, leaving 3 values, and no consumer can recover the distinction.](/book/0504-null-handling.svg)

## The Rule: Don't Mix, Don't Match

Inconsistent representations of "nothing" across tables, columns, or even rows within the same column are the worst outcome -- worse than NULLs in the destination.

The source might use any combination of:

| Representation | Where you find it |
| --- | --- |
| `NULL` | Standard SQL databases, ORMs that use NULL semantics |
| `''` (empty string) | Legacy systems, some ORMs that default to empty string on form fields |
| `'N/A'` / `'NONE'` / `'-'` | Manual data entry, ERP display defaults, CSV exports |
| `0` | Numeric columns where "no value" was entered as zero |

If different source tables use different representations, document the inconsistency but don't normalize them to a single representation in the pipeline. Table A uses NULL for "no email" and table B uses `''` for "no email" -- that's the source's problem, and it's worth documenting, but converting one to match the other is a semantic decision the downstream team gets to make, because they understand the business context better than the pipeline does.

> [!WARNING]
> **Avoid COALESCE in the syntactic layer**
>
> `COALESCE(email, '')` in the extraction query looks like cleanup. What it actually does: permanently destroys the distinction between "this field was never populated" (NULL) and "this field was explicitly set to empty" (empty string). If that distinction matters to even one consumer, you've lost it for all of them. The only justified COALESCE in the pipeline is in hash inputs (`_source_key` and `_source_hash`, see [Synthetic Keys](/book/0502-synthetic-keys)), where NULL would corrupt the hash output -- and that's infrastructure, not business logic.

## When NULLs Matter at the Pipeline Level

NULLs don't need fixing in the pipeline, but they do need *awareness* -- three places where NULL behavior affects the pipeline itself, not downstream consumption:

**NULL in synthetic key columns.** Most hash functions return NULL if any input is NULL, so a row with a NULL key column produces a NULL `_source_key` and the MERGE can't match it. COALESCE to a sentinel before hashing -- see [Synthetic Keys](/book/0502-synthetic-keys). This is the one place where COALESCE is justified because it's protecting pipeline mechanics, not making a business decision.

**NULL in cursor columns.** A NULL `updated_at` makes the row invisible to incremental extraction -- `WHERE updated_at >= :last_run` never evaluates to true for NULL values. This is an extraction problem, not a null handling problem, and [Create vs Update Separation](/book/0310-create-vs-update-separation) covers the strategies.

**NULL in partition columns.** If you partition `orders` by `order_date` and some rows have `order_date = NULL`, those rows land in a `__NULL__` partition (BigQuery), the default partition if you declared one (PostgreSQL), or fail the insert (ClickHouse, depending on config). None of these outcomes are what you want, but the fix belongs in the extraction query (filter or assign a sentinel partition value) -- not in a blanket COALESCE policy.

## Downstream Consequences

These are real, and you should document them -- but they're not your problem to fix in the pipeline.

**`GROUP BY` groups NULLs together.** The SQL standard treats NULLs as "not distinct" for grouping, and every major engine follows this -- BigQuery, Snowflake, PostgreSQL, MySQL, SQL Server, ClickHouse, Redshift. An analyst who writes `GROUP BY status` and gets a NULL group isn't looking at a bug -- they're looking at data that has NULLs in the status column, which is what the source has.

**`COUNT(column)` vs `COUNT(*)`.** `COUNT(*)` counts all rows. `COUNT(status)` excludes rows where `status IS NULL`. Analysts who don't know this will report incorrect counts and blame the data. Document the NULL rate per column if it's significant, but don't COALESCE to inflate the count.

**Aggregation with NULLs.** `SUM(amount)` ignores NULLs. `AVG(amount)` ignores NULLs in both numerator and denominator. Both of these are correct SQL behavior, but consumers who expect NULLs to be treated as zeros will get different results than they expect. Again: document, don't fix.

> [!TIP]
> **Surface NULL rates in quality checks**
>
> A table where `email` is 90% NULL is useful information for consumers. Surface it through data contracts or quality checks so downstream teams know what they're working with -- but don't change the data to make the numbers look cleaner.

## By Corridor

> [!NOTE]
> **Transactional to columnar**
>
> Columnar destinations don't enforce UNIQUE or PK constraints, but they **do** enforce NOT NULL when declared -- BigQuery rejects inserting NULLs into REQUIRED columns, Snowflake enforces NOT NULL on standard tables, ClickHouse columns are non-nullable by default (you must explicitly opt into `Nullable()`), and Redshift enforces NOT NULL. If the source has NULLs in a column the destination declared NOT NULL, the load fails -- except on ClickHouse, where file loads write the type's default value (`0`, `''`) by default and report success (`input_format_null_as_default`). Match the destination DDL to the source's actual nullability.

> [!NOTE]
> **Transactional to transactional**
>
> Transactional destinations *can* enforce NOT NULL. If the destination schema has NOT NULL constraints and the source has NULLs, the load fails -- and that's a schema mismatch to resolve by adjusting the destination DDL, not a reason to COALESCE in the extraction. If you genuinely need NOT NULL at the destination (for FK integrity or application requirements), make that a conscious decision and handle the NULLs explicitly in a documented transformation step, not silently in the pipeline.

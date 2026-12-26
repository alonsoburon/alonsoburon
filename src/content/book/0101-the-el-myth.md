---
title: "Data Never Moves Unchanged"
part: "01-foundations-and-archetypes"
partTitle: "Part I - Foundations & Source Archetypes"
order: 3
number: "1.1"
description: "The moment data crosses between systems, some syntactic transformation is unavoidable."
---

> **One-liner:** The moment data crosses between systems, some syntactic transformation is unavoidable.

## Syntactic vs Semantic

Data is created in one place and consumed in another. The applications that run the business write it one row at a time, and analysts do the vast majority of data consumption. But handling the intricacies of how to query a database without blowing it up with full table scans? That's a skill most of them don't have.

This is one of the reasons most companies, once they reach a certain size, choose to use an OLAP database for analysis while their ERP and internal apps keep using OLTP for ingestion.

> [!NOTE]
> **OLAP vs OLTP**
>
> OLAP (analytical databases like BigQuery, Snowflake, and ClickHouse) store data in a columnar way, optimized for full-column `SUM()`s and aggregations. OLTP (transactional databases like PostgreSQL, MySQL, and SQL Server) store data row by row, optimized for inserts and transactional operations.

So the data has to move from one to the other. The easy plan is to copy it raw into our OLAP and sort it out there, which omits how fundamentally different OLTP and OLAP handle things, and how incompatible all SQL dialects really are. I can't simply copy a `DATETIME2` from SQL Server into BigQuery and expect it to behave. I have to cast, handle timezones, normalize dates, inject metadata, and of course -- most of the time I want to update incrementally, which can increase complexity ten-fold.

## The Reality

Data never moves unchanged. The moment you move it between systems, something has to give. Types need casting, nulls need handling, timestamps need timezones. This is **syntactic transformation**, and it's unavoidable.

So the pipeline covers three distinct jobs: extraction, syntactic transformation, and loading. The syntactic layer handles type casting, null handling, timezone normalization, metadata injection, key synthesis -- everything the data needs to land correctly on the other side.

## What About the Rest of the Transformations?

When analysts aggregate, pivot, or build dashboards, they're doing semantic transformation -- reshaping the data to serve a business question. That belongs in the serving layer, and Part VII covers it. There's still a chapter in this book for helping them out, because left unsupervised, an analyst will `SELECT *` on a 3TB events table in Snowflake and then ask you why the bill spiked. I cover how to protect them (and your invoice) in [Query Patterns for Analysts](/book/0704-query-patterns-for-analysts).

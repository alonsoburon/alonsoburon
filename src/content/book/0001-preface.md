---
title: "Preface"
part: "00-front-matter"
partTitle: "Front Matter"
order: 1
description: "What this book covers, what it leaves out, and who it is for."
---

## What This Book Covers

This book is about the data: moving it between systems and having it arrive correct. Specifically:

| What we cover | What we don't |
| --- | --- |
| Extracting data from transactional systems | Building dashboards or reports |
| Syntactic transformation: types, nulls, timezones, encodings | Business logic / KPI definitions |
| Loading into columnar or transactional destinations | Silver/gold layer transformations |
| Incremental strategies, full replace, and the huge gray middle | Orchestrator-specific tutorials (Airflow, dbt, etc.) |
| Failure recovery, idempotency, reconciliation | Data modeling / star schemas |
| Protecting destination costs from bad queries | ML pipelines |
| Batch extraction, and realtime on top of it (Part VIII) | Event-driven architectures |

> [!TIP]
> **Two corridors, different tradeoffs**
>
> Every pattern in this book plays out differently depending on where the data is going. I call these **corridors**: Transactional -> Columnar (e.g. SQL Server -> BigQuery) and Transactional -> Transactional (e.g. PostgreSQL -> PostgreSQL). Same pattern, different trade-offs. I show both.

> [!NOTE]
> **Tool-agnostic patterns, opinionated appendix**
>
> The patterns in this book use generic orchestrator language -- "your orchestrator," "a scheduled job," "a downstream dependency" -- because they work regardless of whether you run Dagster, Airflow, Prefect, or cron. The same applies to extractors, loaders, and destination engines. Specific tool recommendations, feature comparisons, and my opinionated picks live in the Appendix ([Glossary](/book/0903-glossary) through [Destinations](/book/0907-destinations)).

## Why This Book

One Tuesday morning I woke up to a wall of email alerts: a row-count mismatch explosion across dozens of pipelines, and I spent the rest of the day fixing them by hand -- re-running extractions and rescanning for deleted rows against source. By the time I was done, I sat back and realized two things. First, the system I had built was complex enough that in a couple of months I wouldn't be able to recreate it without having it written down somewhere. Second, when I went looking for references to categorize what I had built into an existing framework, none went deep enough. There were no strategy books for what I was doing.

So I started writing down the patterns I used as little Python scripts, just for future reference. As I organized them, they split naturally into extraction patterns and loading patterns -- and then I found myself with a collection of small but critical scripts that didn't belong in either category. Type casting, naming conventions, timezone fixes: not business logic or aggregation, and not something you can ignore, because without them the data doesn't arrive correct. That leftover pile is the frame for this whole book: a pipeline does two kinds of transformation. Syntactic transformation changes how data is represented without altering its meaning -- casting types, injecting metadata, normalizing identifiers, handling timezones and nulls, synthesizing keys. Semantic transformation changes what the data means -- aggregations, business rules, historical modeling -- and belongs downstream in the serving layer (Part VII). In my world that semantic half was the analysts' job; mine was to land the data as close to source quality as possible, somewhere they could actually reach it.

## Who This Is For

This book is for the engineer who inherited a pile of pipelines that work most of the time -- the ones with no monitoring, no validation, and a cloud bill that spikes because someone scheduled a full refresh every 30 minutes on a table that didn't need it.

It's for the first-time data engineer who's building their first pipeline and assumes everything should be incremental and it should just work. (It won't. This book explains why, and what to do about it.)

It's for the senior who has been doing this for years and needs a framework to teach it to their team, or to finally name the patterns they've been applying by instinct.

What you get is a pattern language: the decisions, tradeoffs, and failure modes that repeat across every pipeline regardless of stack, and how to monitor, surface, and fix them -- not a tutorial that sets up your orchestrator for you.

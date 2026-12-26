---
title: "Bibliography & Further Reading"
part: "99-back-matter"
partTitle: "Back Matter"
order: 78
description: "Books, papers, documentation, talks, and communities behind the patterns."
---

### Books

Ralph Kimball & Margy Ross, *The Data Warehouse Toolkit*, 3rd ed. (Wiley, 2013). The canonical reference for dimensional modeling. This book's domain model -- fact tables, slowly changing dimensions, grain -- descends directly from Kimball's framework.

Ralph Kimball & Joe Caserta, *The Data Warehouse ETL Toolkit* (Wiley, 2004). The ETL companion to the Toolkit. Covers extraction patterns, data quality screens, and load strategies that this book updates for modern columnar engines.

Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly, 2017; 2nd ed. with Chris Riccomini, 2026). The best single reference on how databases actually work: replication, partitioning, consistency, batch vs. stream processing. Essential context for understanding why cursors, timestamps, and merge operations behave the way they do.

Joe Reis & Matt Housley, *Fundamentals of Data Engineering* (O'Reilly, 2022). A broad survey of the modern data engineering landscape: ingestion, storage, transformation, serving. Good orientation for readers who want the full map before diving into this book's pattern-level depth.

James Densmore, *Data Pipelines Pocket Reference* (O'Reilly, 2021). Compact, practical guide to building ELT/ETL pipelines with Python. Covers many of the same extraction and load patterns at a cookbook level.

Zhamak Dehghani, *Data Mesh* (O'Reilly, 2022). The organizational counterpart to this book's technical patterns. Data Mesh argues for domain-owned data products; the extraction and serving patterns here are what each domain team actually builds.

Bill Karwin, *SQL Antipatterns* (Pragmatic Bookshelf, 2010; revised as *Volume 1*, 2022). A catalog of SQL design mistakes. Relevant to this book's load strategies and schema evolution patterns -- several antipatterns (EAV, polymorphic associations) create the messy source schemas this book teaches you to extract from.

Barr Moses, Lior Gavish & Molly Vorwerck, *Data Quality Fundamentals* (O'Reilly, 2022). Covers data observability, freshness monitoring, and anomaly detection. Directly relevant to Part VI -- freshness policies, reconciliation, and alerting.

James Serra, *Deciphering Data Architectures* (O'Reilly, 2024). Compares data warehouse, data lake, data lakehouse, and data mesh architectures. Useful context for understanding where the patterns in this book fit within broader architectural choices.

Roberto Zagni, *Data Engineering with dbt* (Packt, 2023). Hands-on guide to dbt as a transformation layer. Relevant to Part VII and the syntactic/semantic boundary -- dbt is where the semantic transformation this book deliberately excludes from the pipeline gets built.

Tyler Akidau, Slava Chernyak & Reuven Lax, *Streaming Systems* (O'Reilly, 2018). Event time, watermarks, and late data in stream processing. Goes well past Part VIII, which only streams the tables where batch is too slow.

### Papers & Articles

Jay Kreps, "The Log: What every software engineer should know about real-time data's unifying abstraction" (LinkedIn Engineering, 2013). The foundational essay on append-only logs as data infrastructure. Explains why append-and-materialize works and why immutable landed data is the right default.

Maxime Beauchemin, "Functional Data Engineering -- a modern paradigm for batch data processing" (Medium, 2018). Argues for idempotent, partition-based pipelines with no mutable state. The intellectual ancestor of this book's stance that stateless and idempotent is the goal.

Maxime Beauchemin, "The Rise of the Data Engineer" (freeCodeCamp, 2017). The essay that named the modern data engineering role and distinguished it from BI/ETL development.

Robert Chang, "A Beginner's Guide to Data Engineering" (Medium, 2018, 3-part series). Accessible introduction to data pipeline architecture from an Airbnb engineer. Good starting point for readers newer to the field.

Chad Sanderson, various articles on data contracts (Substack: "Data Products", 2022--2024). The leading voice on data contracts as a practice. Relevant to this book's schema evolution and schema drift patterns -- contracts formalize the interface between producer and consumer.

Benn Stancil, various essays on analytics engineering (benn.substack.com, 2021--2025). Sharp, contrarian takes on the analytics engineering stack. Useful counterpoint to the "just model everything in dbt" default; reinforces this book's argument that extraction and load deserve their own discipline.

dlt documentation on schema evolution (dlthub.com/docs). The best practical reference for `evolve`, `freeze`, and `discard_row` policies. Directly relevant to [Data Contracts](/book/0609-data-contracts). Also a good source for quick ways to extract from unusual systems.

Andreas Andreakis & Ioannis Papapanagiotou, "DBLog: A Watermark Based Change-Data-Capture Framework" (arXiv:2010.12597, 2020). How Netflix takes a snapshot in chunks while the change stream keeps running. Directly relevant to [Backfill Then Stream](/book/0803-backfill-then-stream).

Gunnar Morling, "Mastering Postgres Replication Slots: Preventing WAL Bloat and Other Production Issues" (morling.dev, 2025). What a forgotten replication slot does to the source's disk, and the settings that limit the damage. Relevant to [Change Capture](/book/0802-change-capture).

### Documentation

Dagster Docs: Software-Defined Assets (docs.dagster.io). The core abstraction for the orchestrator this book references most. Asset checks, freshness policies, and partitioned assets map directly to Part VI patterns.

Dagster Docs: Partitions & Backfills (docs.dagster.io). Explains partition-based scheduling and backfill mechanics. Essential reading for implementing the date-partitioned extraction patterns in Part III.

BigQuery Documentation: DML best practices (cloud.google.com/bigquery/docs). Covers MERGE statement costs, streaming buffer behavior, and partitioned table management. Critical for understanding why delete-insert often beats MERGE on columnar engines.

Snowflake Documentation: MERGE statement and micro-partitions (docs.snowflake.com). Explains how Snowflake handles MERGE differently from BigQuery, and why clustering keys matter for load performance.

dlt Documentation: Incremental loading (dlthub.com/docs). Covers cursor state management, `dlt.sources.incremental`, and deduplication strategies. Maps directly to Parts III and IV.

Airbyte Documentation: Sync modes (docs.airbyte.com). Explains full refresh, incremental append, and incremental dedup sync modes. Useful reference for comparing managed-connector behavior to the custom patterns in this book.

SQLAlchemy Documentation: Engine and Connection Use (docs.sqlalchemy.org). The standard Python database abstraction. Relevant to extraction code examples throughout the book.

PostgreSQL Documentation: MVCC and Transaction Isolation (postgresql.org/docs). Explains why `updated_at` timestamps and cursor-based extraction can miss rows under concurrent writes. Foundational to [Timestamp Extraction Foundations](/book/0301-timestamp-extraction-foundations), [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction), and [Stateless Window Extraction](/book/0303-stateless-window-extraction).

PostgreSQL Documentation: Logical Decoding (postgresql.org/docs). Replication slots, output plugins, and what `REPLICA IDENTITY` puts in an UPDATE or DELETE event. Foundational to [Change Capture](/book/0802-change-capture).

Debezium Documentation (debezium.io/documentation). The reference for log-based change capture, one connector per source database: snapshots, change event format, offsets, and tombstones. Maps directly to Part VIII.

### Talks & Channels

Seattle Data Guy (YouTube channel). Benjamin Rogojan's channel covering data engineering patterns, tool comparisons, and career advice. Broad coverage of the same territory as this book, at a survey level.

Dagster (YouTube channel). Official channel with tutorials, release walkthroughs, and community talks. The "Software-Defined Assets" and "Declarative Automation" talks are directly relevant.

Zach Wilson / DataExpert.io (YouTube channel). Deep technical content on data engineering, dimensional modeling, and SQL performance. His "Cumulative Table Design" and "Slowly Changing Dimensions" videos complement this book's load strategy chapters.

Andreas Kretz / Learn Data Engineering (YouTube channel). Practical data engineering tutorials with an emphasis on cloud platforms and pipeline architecture. Good supplemental material for readers building on AWS/GCP/Azure.

Maxime Beauchemin, "The Rise and Downfall of the Data Engineer" (IMPACT, 2021). The Airflow and Superset creator's talk on where the field is headed.

### Communities

r/dataengineering (Reddit). The largest general data engineering forum. Active discussions on tool selection, pipeline patterns, and career questions.

dbt Community Slack (getdbt.com/community). The most active data community Slack. While dbt-focused, channels like #data-modeling and #analytics-engineering cover downstream patterns relevant to Part VII.

Dagster Community Slack (dagster.io/community). Active community for Dagster users. The #ask-community and #best-practices channels are good for orchestration questions related to Part VI.

Locally Optimistic (locallyoptimistic.com). An analytics engineering community and blog. Long-form essays on data team practices, data quality, and organizational patterns.

dlt Community Slack (dlthub.com/community). Active community around the dlt library. Useful for schema evolution questions and incremental loading patterns covered in Parts III--V.

Data Engineering Weekly (dataengineeringweekly.com). A curated weekly newsletter aggregating the best data engineering articles, releases, and discussions. Good for staying current after reading this book.

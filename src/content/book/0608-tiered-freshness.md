---
title: "Tiered Freshness"
part: "06-operating-the-pipeline"
partTitle: "Part VI - Operating the Pipeline"
order: 51
number: "6.8"
description: "Split a large table's extraction by time range -- recent data fast and often, historical data slow and pure."
---

> **One-liner:** Split a large table's extraction by time range -- recent data fast and often, historical data slow and pure.

## One Size Fits None

I had an `orders` table that ran a full replace of the entire year's data many times a day. The frequency was right -- the table needed intraday updates -- but full-replacing twelve months of data every run was killing the source. The DBA noticed before I did. The fix was splitting the extraction by time range: recent data incrementally and often, historical data via partition swap nightly, and a weekly full replace as the safety net.

Most tables never need this -- a `products` lookup with 10k rows can full-replace every run without anyone noticing, and full replace at whatever cadence the consumer needs is always simpler and purer. Tiers earn their complexity when a table is too large or too expensive to full-replace at the frequency consumers demand.

## The Tiers

The model is three zones, each with its own cadence and extraction method. The boundaries between them depend on the table, the source system, and the consumer's SLA -- the names are universal, the numbers are not.

### Hot (Intraday)

The recent slice -- today's `orders`, open `invoices`, the last week of `events`. Refreshed multiple times per day via incremental extraction with a lag window ([Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction)). The hot tier tolerates impurity: slight gaps from late-arriving data or cursor lag are acceptable because the warm tier catches them on its nightly pass.

### Warm (Daily)

Current month or current quarter -- data that still receives occasional updates but not at high frequency. Refreshed daily, often overnight when the source is under less load. The extraction method is either a partition swap of the warm window ([Rolling Window Replace](/book/0205-rolling-window-replace), [Partition Swap](/book/0202-partition-swap)) or incremental with a wider lag.

This tier takes advantage of harder business boundaries -- a closed month in an ERP is unlikely to change (though "unlikely" is not "impossible," see [Hard Rules, Soft Rules](/book/0106-hard-rules-soft-rules)). The warm tier re-reads recent history with enough depth to catch what the hot tier missed: late cursor updates, backdated transactions, documents that changed without bumping `updated_at`. After the warm pass, source and destination should match within the warm window.

### Cold (Weekly / On-Demand)

Historical data: prior years, closed fiscal periods, archived partitions. Refreshed on a slow cadence -- weekly, monthly, or only on demand for backfills and corrections. Full replace is the right method here because the volume is bounded and the frequency is low enough that the cost is negligible.

A weekly full replace resets accumulated drift from the hot and warm tiers -- any row that was missed by a cursor, any late update that arrived outside the warm window, gets picked up here. The cold tier is the purity checkpoint from [Purity vs. Freshness](/book/0108-purity-vs-freshness) applied on a schedule.

### The Lag Window

The hot tier's incremental extraction doesn't just grab rows since the last run -- it reads a trailing window behind the cursor (`updated_at >= :last_run - INTERVAL '7 days'`). That overlap catches late-arriving data, backdated corrections, and rows the cursor missed on previous runs. Without it, anything that lands behind the cursor after the hot run is permanently invisible until the warm or cold tier picks it up.

The right lag depends on how reliably the source system updates its cursors. For well-organized systems where every modification touches `updated_at`, 7 days covers the common cases. For messier systems where documents get modified without updating any cursor (common in ERPs where back-office edits bypass the application layer), 30 days is safer. The decision is empirical: start at 7, watch for rows that appear in the warm or cold tier's pass but were never picked up by hot, and widen the window if it happens regularly.

The warm tier reads its entire scope (current quarter) on every daily run, so its overlap with the hot zone is inherent -- no separate lag parameter needed. The cold tier's full replace covers everything by definition. Each tier downstream is the safety net for the tier above it.

![Timeline of one table in three tiers: hot (intraday incremental: new data plus a lag window 7 days behind the last run), warm (daily partition swap of the current quarter) and cold (weekly or on-demand full replace of everything). Warm catches what hot missed, such as edits that never touched updated_at, and cold catches what warm missed, such as corrections to closed periods.](/book/0608-tiered-freshness.svg)

## When Tiers Apply

An `orders` table with years of history can't full-replace every 15 minutes -- so you split the extraction by time range: intraday incremental on the recent slice (hot), nightly partition swap on the current quarter (warm), weekly full replace on the entire table (cold). Three strategies on the same table, each covering a different time range at a different cadence. About two-thirds of tables in a typical pipeline never need this split -- full replace at the consumer's cadence handles them fine. Reserve tiered extraction for the tables where size or cost forces the compromise. If the consumer needs data fresher than any hot schedule can deliver, see [When Batch Is Not Enough](/book/0801-when-batch-is-not-enough).

## Month-End and Seasonal Shifts

ERP systems behave differently at month-end and period close. Whether that affects your tiered schedule depends on who consumes the data and why.

If the extracted data drives quick decision-making -- collections teams chasing receivables before month-end, sales managers tracking targets -- consumers will ask for *more* frequency. Widening the hot tier's extraction window or increasing its cadence during the last week of the month gives them fresher data when the stakes are highest.

If the extracted data feeds a historical analysis engine -- a data warehouse that produces reports after the period closes -- consumers will often ask for the *opposite*: reduce extraction frequency during month-end to avoid competing with the ERP's own close process for database resources. The source system is already under pressure from period-end batch jobs, and your pipeline hammering it with intraday reads doesn't help anyone.

For pipelines that run overnight only, month-end rarely changes the schedule. The overnight window already avoids the daytime contention, and the warm tier's daily refresh picks up whatever happened during the close.

## Schedule Configuration

Each tier maps to a separate schedule or schedule group in your orchestrator:

- **Hot**: frequent cron, interval driven by table volume and source tolerance
- **Warm**: daily cron, typically overnight
- **Cold**: weekly or monthly cron, or triggered manually for backfills

The tier boundaries shift with business cycles. Month-end might widen the hot window or increase its cadence; fiscal year rollover pushes last year's partitions from warm into cold territory; seasonal patterns (Black Friday, harvest season, enrollment periods) can temporarily justify more aggressive extraction on tables that are normally daily. If your orchestrator supports dynamic schedule assignment, encode these transitions as rules rather than manual changes.

> [!WARNING]
> **Don't mix tiers on the same cron**
>
> If the hot extraction shares a cron with everything else, it waits in line behind cold tables that didn't need refreshing. Separate the schedules so the hot tier runs independently at its own cadence.

> [!CAUTION]
> **Same frequency, wrong method**
>
> Refreshing a table many times a day is fine. Full-replacing a year's worth of data many times a day is not. If a table needs intraday freshness, the hot tier should extract only the recent window incrementally -- not reload the entire history on every run. The frequency is a schedule concern; the method is a pattern concern. Getting one right and the other wrong is how you end up on the phone with the DBA.

A client wanted to track paid amounts using `orders.paid_to_date` -- a column that updated when payments were applied but did not touch `updated_at` when it changed. We told them the correct approach was to join `payments` with `orders` downstream, which would give them accurate amounts without forcing a full scan. They preferred to keep `paid_to_date` and asked us to fully replace the entire `orders` table on every run. We did. Some consumers will take significant cost and source load to avoid changing a query -- and sometimes the right answer is to let them, as long as they understand the tradeoff.

## Tradeoffs

| Pro | Con |
| --- | --- |
| Hot data gets to consumers faster without over-refreshing cold data | Three schedules to configure and monitor instead of one |
| Cold-tier full replace as the purity checkpoint, resetting drift | Lag window tuning is empirical -- too short misses rows, too long wastes reads |
| Tier boundaries shift with business cycles (month-end, seasonal) | Adjusting cadence and window size requires orchestrator flexibility |
| Cost scales with actual freshness needs, not with table count | Month-end and seasonal shifts require manual or rule-based schedule changes |

---
title: "Detail Without Timestamp"
part: "03-incremental-patterns"
partTitle: "Part III - Incremental Extraction Patterns"
order: 28
number: "3.8"
description: "order_lines and invoice_lines have no updated_at. They depend on the header for change detection -- but what if the detail changes without the header changing?"
---

> **One-liner:** `order_lines` and `invoice_lines` have no `updated_at`. They depend on the header for change detection -- but what if the detail changes without the header changing?

[Cursor from Another Table](/book/0304-cursor-from-another-table) handles this for most tables. The header's `updated_at` scopes the detail extraction, and the periodic full replace ([Full Scan Strategies](/book/0201-full-scan-strategies)) catches anything the cursor missed. The blind spot -- a detail row that mutates without the header changing -- is real but usually narrow enough that the full replace absorbs it.

When the blind spot is too wide, two responses work better than building detection mechanisms:

**Widen the stateless window.** A 7-day window on the header might miss a line that changed 10 days ago without touching the header. A 30-day window re-extracts more lines but captures those silent mutations -- the cost is proportional to window size, not table size, and the upsert or dedup handles the redundancy.

**Increase the full replace cadence.** A daily full replace of `order_lines` is often cheaper and simpler than any detection mechanism. Detail tables are bounded by header count × lines per header -- they're typically smaller than they look.

![Three orders are placed by their header updated_at (1001 on Mar 12, 1002 on Feb 25, 1003 on Feb 6), with today at Mar 15; on Mar 5, line 2 of order 1002 was repriced without touching the header. A 7-day window on the header selects only 1001 and misses the change. A 30-day window also selects 1002 and re-extracts all its lines, and a full replace reloads everything with no filter, so both catch it.](/book/0308-detail-without-timestamp.svg)

## Computed Column Signals

Some ERPs maintain computed columns on the header (`DocTotal`, `PaidToDate` in SAP B1) that change when detail rows mutate, even if `updated_at` doesn't fire. If such a column exists, you can detect detail changes after loading the headers: compare the freshly loaded `doc_total` against the previous value at the destination, then go back to the source for detail lines of headers where it differs. This is a two-pass orchestration pattern -- earned complexity for tables too large to full-replace where the mutation rate justifies it.

> [!WARNING]
> **Audit computed columns before trusting them**
>
> Verify which detail-level changes actually trigger a recalculation. `DocTotal` changes on quantity/price changes but not on line status changes. A line marked `disputed` without a price change remains invisible.

Hash-based detection (see [Hash-Based Change Detection](/book/0208-hash-based-change-detection)) requires a full source scan to compute hashes -- the same cost as a full replace. If you're scanning the full table anyway, just replace it.

## By Corridor

> [!NOTE]
> **Transactional to columnar corridor**
>
> Wider stateless window is the cheapest response. Full replace of detail tables is often viable. See [Merge / Upsert](/book/0403-merge-upsert) for columnar load cost.

> [!NOTE]
> **Transactional to transactional corridor**
>
> Same responses, but the upsert handles duplicates cheaply via PK -- wider windows and more frequent full replaces have minimal load overhead. See [Merge / Upsert](/book/0403-merge-upsert) for the upsert mechanics.

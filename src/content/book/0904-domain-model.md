---
title: "Domain Model Quick Reference"
part: "09-appendix"
partTitle: "Part IX - Appendix"
order: 74
number: "9.4"
description: "Condensed reference for the shared schema: keys, columns, and which patterns use each table."
---

Condensed reference for the shared fictional schema used in every SQL example. For the full description, ERD, and soft rule explanations, see [Domain Model](/book/0002-domain-model).

## Tables at a Glance

| Table | PK | Key columns | Pipeline role | Primary patterns |
| --- | --- | --- | --- | --- |
| `orders` | `order_id` | `customer_id`, `status`, `total`, `created_at`, `updated_at` | Broken cursor example | [Timestamp Extraction Foundations](/book/0301-timestamp-extraction-foundations), [Stateless Window Extraction](/book/0303-stateless-window-extraction), [Create vs Update Separation](/book/0310-create-vs-update-separation) |
| `order_lines` | `line_id` | `order_id`, `product_id`, `line_num`, `quantity`, `unit_price` | Detail with no timestamp | [Cursor from Another Table](/book/0304-cursor-from-another-table), [Detail Without Timestamp](/book/0308-detail-without-timestamp) |
| `customers` | `customer_id` | `name`, `email`, `is_active` | Soft-delete dimension | [Full Scan Strategies](/book/0201-full-scan-strategies), [Hard Rules, Soft Rules](/book/0106-hard-rules-soft-rules) |
| `products` | `product_id` | `name`, `price`, `category` | Schema drift case | [Full Scan Strategies](/book/0201-full-scan-strategies), [The Lies Sources Tell](/book/0105-the-lies-sources-tell), [Partial Column Loading](/book/0209-partial-column-loading) |
| `invoices` | `invoice_id` | `customer_id`, `status`, `doc_status`, `created_at`, `updated_at` | Open/closed + hard deletes | [Hard Delete Detection](/book/0306-hard-delete-detection), [Open/Closed Documents](/book/0307-open-closed-documents) |
| `invoice_lines` | `line_id` | `invoice_id`, `product_id`, `quantity`, `unit_price`, `status` | Independent detail lifecycle | [Detail Without Timestamp](/book/0308-detail-without-timestamp), [Hard Delete Detection](/book/0306-hard-delete-detection) |
| `events` | `event_id` | `event_type`, `event_date`, `payload` | Append-only, partitioned | [Sequential ID Cursor](/book/0305-sequential-id-cursor), [Append-Only Load](/book/0402-append-only) |
| `sessions` | (implicit) | `session_id`, `user_id`, `started_at` | Late-arriving data | [Late-Arriving Data](/book/0309-late-arriving-data) |
| `metrics_daily` | (composite) | `metric_date`, `metric_name`, `value` | Pre-aggregated, partition-replace | [Partition Swap](/book/0202-partition-swap), [Scoped Full Replace](/book/0204-scoped-full-replace) |
| `inventory` | (`sku_id`,<br> `warehouse_id`) | `on_hand`, `on_order` | Sparse cross-product | [Sparse Table Extraction](/book/0206-sparse-table-extraction), [Activity-Driven Extraction](/book/0207-activity-driven-extraction) |
| `inventory_movements` | `movement_id` | `sku_id`, `warehouse_id`, `movement_type`, `quantity`, `movement_date` | Activity signal, append-only | [Activity-Driven Extraction](/book/0207-activity-driven-extraction), [Append-Only Load](/book/0402-append-only), [Point-in-Time from Events](/book/0706-point-in-time-from-events) |
| `warehouses` | `warehouse_id` | `name`, `location` | Warehouse dimension | [Full Scan Strategies](/book/0201-full-scan-strategies), [Full Replace Load](/book/0401-full-replace) |

## Soft Rules

Every "always true" business rule in the domain model is a soft rule -- none have a database constraint enforcing them.

| Table | Soft rule | How it breaks |
| --- | --- | --- |
| `orders` | "Always has at least one line" | UI bug creates empty order |
| `orders` | "Status goes `pending` -> `confirmed` -> `shipped`" | Support resets manually |
| `order_lines` | "Quantities are always positive" | Return entered as `-1` |
| `invoices` | "Only open invoices get deleted" | Year-end cleanup script |
| `invoice_lines` | "Line status always matches header" | One line disputed independently |
| `customers` | "Emails are unique" | Duplicate registration, no unique index |
| `inventory` | "`on_hand` is always >= 0" | Write-off creates negative balance |
| `inventory_movements` | "Every stock change creates a movement" | Bulk import bypasses movement log |

See [Hard Rules, Soft Rules](/book/0106-hard-rules-soft-rules) for why these matter and how your pipeline should handle violations.

## Relationships

![Entity diagram of the fictional schema used in every example. orders (unreliable updated_at) has many order_lines (no own timestamp), invoices (open/closed, hard deletes) has many invoice_lines (independent hard deletes), both headers reference customers (soft delete via is_active) and both line tables reference products (the item master, whose schema mutates). In the inventory subject area, inventory (sparse, keyed by sku_id and warehouse_id) and inventory_movements (append-only stock log) reference warehouses through warehouse_id and products through sku_id = product_id. events, sessions and metrics_daily stand alone with no foreign keys.](/book/domain-model-er.svg)

`events`, `sessions`, and `metrics_daily` have no foreign keys into the schema above. `inventory` and `inventory_movements` connect to `products` via `sku_id` and to `warehouses` via `warehouse_id`, forming a star schema with `products` and `warehouses` as the two dimensions.

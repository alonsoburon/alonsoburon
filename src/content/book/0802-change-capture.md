---
title: "Change Capture"
part: "08-realtime-on-top-of-batch"
partTitle: "Part VIII - Realtime on Top of Batch"
order: 67
number: "8.2"
description: "There are four ways to find out what changed: read the transaction log, read change tables, add triggers, or poll a cursor. Choose by what each one misses and who has to approve it."
---

> **One-liner:** There are four ways to find out what changed: read the transaction log, read change tables, add triggers, or poll a cursor. Choose by what each one misses and who has to approve it.

## Asking for Changes Instead of Rows

Batch extraction asks the source for rows and works out what changed. Change capture asks for the changes themselves, and the methods differ in where they get them:

| Method | Deletes | Intermediate states | Cost on the source | Who approves |
| --- | --- | --- | --- | --- |
| Transaction log | Yes | Yes | Log files stay on disk until you read them | The DBA |
| Change tables | Yes | CDC yes, Change Tracking no | Every change is written a second time | The DBA |
| Triggers | Yes, except some cascades | Only if the journal stores values | One extra write inside the user's transaction | The DBA and the application owner |
| Cursor polling | No | No | One query per poll | Nobody new |

## Transaction Log

PostgreSQL writes every change to its WAL and MySQL writes them to the binlog. Reading that log gives you every committed insert, update and delete in commit order, without running a query against the table. PostgreSQL hands it over through a *replication slot*, a named position that the server remembers for you, and MySQL lets you connect as if you were one more replica.

The permissions are the hard part. On PostgreSQL you need the log level, a role with `REPLICATION`, an entry in `pg_hba.conf` for it, and a publication that only the owner of the tables can create:

```sql
-- source: transactional
-- engine: postgresql
-- postgresql.conf: wal_level = logical   (needs a server restart)
CREATE ROLE stream_reader WITH LOGIN REPLICATION PASSWORD '********';
GRANT USAGE ON SCHEMA public TO stream_reader;
GRANT SELECT ON orders, order_lines, invoices, invoice_lines TO stream_reader;

-- Run this one as the owner of the tables
CREATE PUBLICATION realtime_tables
FOR TABLE orders, order_lines, invoices, invoice_lines;
```

From PostgreSQL 19 the restart is no longer needed: with `wal_level = replica`, the server switches logical decoding on when the first logical slot is created.

> [!CAUTION]
> **Don't publish a table without a primary key**
>
> PostgreSQL identifies the changed row by its replica identity, which is the primary key by default. On a published table that has none, every `UPDATE` and `DELETE` fails with an error, and the one who gets the error is the application. Check every table for a primary key before adding it to the publication, or set `REPLICA IDENTITY FULL` on it first.

## Change Tables

SQL Server reads its own log for you. With Change Data Capture (CDC) enabled, an Agent job scans the transaction log and copies each change to a table you query with SQL:

```sql
-- source: transactional
-- engine: sqlserver
EXEC sys.sp_cdc_enable_db;        -- once per database, needs sysadmin

EXEC sys.sp_cdc_enable_table      -- once per table, needs db_owner
  @source_schema = N'dbo',
  @source_name   = N'orders',
  @role_name     = N'stream_reader';
```

By default the job waits five seconds between scans and a cleanup job deletes changes older than three days. The lighter option is Change Tracking, which records the primary key and the type of operation inside the same transaction, with no values. You join back to the table to get the row, so you see deletes and lose intermediate states, and the default retention is two days. Both are read with plain SQL, so the extraction tools you already have can use them on a short schedule.

## Triggers

When there's no log you can read, or nobody will grant access to it, the remaining way to catch a delete is a trigger that writes to a journal table. SAP HANA is where you'll run into this: SAP's own replication tools (SLT and the HANA adapter of Smart Data Integration) create triggers on the source tables, and Debezium has no HANA connector.

```sql
-- source: transactional
-- engine: postgresql
CREATE TABLE orders_journal (
  journal_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   INTEGER NOT NULL,
  operation  CHAR(1) NOT NULL   -- I, U, D
);
```

Keep the journal to the key and the operation, and read the current row back from `orders` by key. The trigger runs inside the user's transaction, so they wait for it, and if it fails their save fails too. That's why the application owner has to approve it along with the DBA.

```sql
-- source: transactional
-- engine: postgresql
CREATE FUNCTION journal_orders() RETURNS trigger AS $$
BEGIN
  INSERT INTO orders_journal (order_id, operation)
  VALUES (COALESCE(NEW.order_id, OLD.order_id), LEFT(TG_OP, 1));
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER orders_journal_trg
AFTER INSERT OR UPDATE OR DELETE ON orders
FOR EACH ROW EXECUTE FUNCTION journal_orders();
```

The journal also inherits a problem from [Sequential ID Cursor](/book/0305-sequential-id-cursor): ids are assigned at insert time and transactions commit in a different order, so a reader that only asks for `journal_id > :last_id` skips the ones that commit late. Read with an overlap, and purge the rows you've already read or the journal will outgrow the table it watches.

## Cursor Polling

Running the cursor from [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction) every minute is also change capture. It misses deletes, intermediate states, and every row whose `updated_at` lies ([Timestamp Extraction Foundations](/book/0301-timestamp-extraction-foundations)). It's also the only method that needs no new permissions on the source, so it's the first one to try, and for a table like `events`, which only receives inserts, it may be the last.

## What Each Engine Asks For

| Engine | You read | You ask for | You still miss |
| --- | --- | --- | --- |
| PostgreSQL | WAL, through a replication slot | `wal_level = logical`, a role with `REPLICATION`, a publication | Schema changes, and large values that didn't change ([Landing a Change Stream](/book/0804-landing-a-change-stream)) |
| MySQL | Binlog, as a replica | `ROW` format, `FULL` row image, `REPLICATION SLAVE` and `REPLICATION CLIENT` | Cascaded deletes before 9.6 |
| SQL Server | CDC or Change Tracking | `sysadmin` to enable CDC on the database, SQL Server Agent running | Columns added after the capture was enabled |
| SAP HANA | A journal filled by triggers | Triggers on each table, approved by whoever runs the SAP system | Tables without a trigger |

> [!WARNING]
> **Cascaded deletes on MySQL**
>
> When `invoice_lines` has an `ON DELETE CASCADE` foreign key to `invoices`, InnoDB deletes the lines internally. Before MySQL 9.6 those deletes are missing from the binlog and don't fire triggers either, so the stream delivers the deleted invoice and keeps its lines. Treat the deleted header as a delete of all its lines, and leave [Hard Delete Detection](/book/0306-hard-delete-detection) running in the batch to catch the rest.

## Before You Ask for Access

On PostgreSQL and SQL Server, change capture can fill the source's disk, because the server can't recycle its transaction log until the capture process has read it ([Reconciling Realtime With Batch](/book/0805-reconciling-realtime-with-batch) explains how that ends). The DBA is accepting that risk on your behalf, so agree on these points in writing before you create anything:

- Which tables, and what each one is for.
- How much disk the retained log may use before the server is allowed to cut you off.
- That the DBA can stop the capture at any time without asking you first. The batch still works, so the worst outcome is staler data.
- Who gets the alert when the reader stops, on your side and on theirs.

> [!TIP]
> **Use a separate credential**
>
> Give the stream its own database user, distinct from the one the batch uses. The DBA can revoke it without breaking the nightly load, and [Source System Etiquette](/book/0607-source-system-etiquette) gets easier to enforce when each process has a name on the server.

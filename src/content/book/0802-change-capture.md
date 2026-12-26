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

Batch extraction asks the source for rows and works out what changed. Change capture asks for the changes, and there are four places to get them:

| Method | Deletes | Intermediate states | Cost on the source | Who approves |
| --- | --- | --- | --- | --- |
| Transaction log | Yes | Yes | Log files stay on disk until you read them | The DBA |
| Change tables | Yes | CDC yes, Change Tracking no | Every change is written a second time | The DBA |
| Triggers | Yes, except some cascades | Only if the journal stores values | One extra write inside the user's transaction | The DBA and the application owner |
| Cursor polling | No | No | One query per poll | Nobody new |

## Transaction Log

PostgreSQL writes every change to its WAL, MySQL to its binlog. Read that log and you get every committed insert, update and delete in commit order, without running a query against the table. On PostgreSQL you read it through a *replication slot* -- a named position that the server remembers for you. On MySQL you connect as if you were one more replica.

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
> PostgreSQL identifies the changed row by its replica identity, which is the primary key by default. If a published table has none, every `UPDATE` and `DELETE` on it fails, and the application is the one that gets the error. Check for a primary key before adding a table to the publication, or set `REPLICA IDENTITY FULL` on it first.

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

By default the job waits five seconds between scans, and a cleanup job deletes changes older than three days. You read those tables with plain SQL, so the extraction tools you already have can poll them on a short schedule.

## Change Tracking

Change Tracking is the lighter option on SQL Server, and the one to ask for first. It writes the primary key and the type of operation inside the user's transaction, without the values, and keeps them for two days by default. It doesn't need the Agent and it doesn't hold the transaction log. The DBA runs this once, plus one pair of lines per table:

```sql
-- source: transactional
-- engine: sqlserver
ALTER DATABASE erp SET CHANGE_TRACKING = ON
  (CHANGE_RETENTION = 2 DAYS, AUTO_CLEANUP = ON);
ALTER DATABASE erp SET ALLOW_SNAPSHOT_ISOLATION ON;

ALTER TABLE dbo.orders ENABLE CHANGE_TRACKING;   -- needs a primary key
GRANT SELECT, VIEW CHANGE TRACKING ON OBJECT::dbo.orders TO stream_reader;
```

You save a version number between polls, and each poll asks for everything after it:

```sql
-- source: transactional
-- engine: sqlserver
SET TRANSACTION ISOLATION LEVEL SNAPSHOT;
BEGIN TRANSACTION;

SELECT
  CHANGE_TRACKING_MIN_VALID_VERSION(OBJECT_ID('dbo.orders')) AS min_valid,
  CHANGE_TRACKING_CURRENT_VERSION() AS next_version;   -- the next :last_version

SELECT
  ct.order_id, ct.SYS_CHANGE_VERSION,
  o.customer_id, o.status, o.total, o.created_at, o.updated_at,
  CASE WHEN o.order_id IS NULL THEN 1 ELSE 0 END AS is_deleted
FROM CHANGETABLE(CHANGES dbo.orders, :last_version) AS ct
LEFT JOIN dbo.orders AS o ON o.order_id = ct.order_id;

COMMIT;
```

You get one row per order no matter how many times it changed, with its current values. Deletes are the rows with nothing on the other side of the join, and intermediate states are lost. It also spares the source: polling `updated_at` every few seconds on a table without an index on it is a full scan every few seconds, while this reads only the rows that changed.

> [!CAUTION]
> **Don't skip the minimum valid version**
>
> If your reader was down for longer than the retention, the changes in between are gone, and `CHANGETABLE` doesn't warn you -- it returns whatever is left. A `TRUNCATE` isn't tracked either. Both raise the minimum valid version, so when `:last_version` is below `min_valid`, throw the result away, run a full replace, and start again from a new version.

If the DBA won't allow snapshot isolation, ask for `min_valid` after reading the changes instead of before, because the cleanup can run between the two. Set a `LOCK_TIMEOUT` as well, or your read waits behind any transaction the application leaves open.

## Triggers

When there's no log you can read, or nobody will give you access to it, what's left is a trigger that writes to a journal table.

```sql
-- source: transactional
-- engine: postgresql
CREATE TABLE orders_journal (
  journal_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   INTEGER NOT NULL,
  operation  CHAR(1) NOT NULL   -- I, U, D
);
```

Journal only the key and the operation, and read the current row back from `orders`. The trigger runs inside the user's transaction -- they wait for it, and if it fails, their save fails too. That's why the application owner has to approve it along with the DBA.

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

The journal also inherits a problem from [Sequential ID Cursor](/book/0305-sequential-id-cursor): ids are assigned at insert time but transactions commit in a different order, and a reader that only asks for `journal_id > :last_id` skips the ones that commit late. Read with an overlap. Purge the rows you've already read, or the journal ends up bigger than the table it watches.

## SAP HANA

HANA doesn't give you a log to subscribe to. SAP's own replication tools (SLT and the HANA adapter of Smart Data Integration) create triggers on the source tables, and Debezium has no HANA connector. That leaves two ways in.

**With triggers.** It's the same journal in HANA's syntax. The insert and update triggers read `NEW ROW`, and the delete trigger reads `OLD ROW`:

```sql
-- source: transactional
-- engine: saphana
CREATE TRIGGER orders_journal_delete
AFTER DELETE ON orders
REFERENCING OLD ROW AS old_row
FOR EACH ROW
BEGIN
  INSERT INTO orders_journal (order_id, operation)
  VALUES (:old_row.order_id, 'D');
END;
```

The tables usually belong to an ERP, so whoever runs the SAP system has to confirm that extra triggers don't cost them their support contract.

**Without triggers.** `M_TABLE_STATISTICS` has the last modification time of every table and its insert, update and delete counters. One query covers the whole schema:

```sql
-- source: transactional
-- engine: saphana
SELECT table_name, last_modify_time, insert_count, update_count, delete_count
FROM SYS.M_TABLE_STATISTICS
WHERE schema_name = 'ERP';
```

Run it every few seconds, compare it with the previous answer, and read only the tables that moved. How to read each one depends on what it has:

- **Headers with a timestamp** (`orders`, `invoices`): the cursor from [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction), with an overlap. HANA stores tables by column, so filtering by `updated_at` without an index is much cheaper than on a row store.
- **Lines** (`order_lines`, `invoice_lines`): re-read all the lines of each header that changed and replace the set in the destination. An upsert leaves behind the lines the ERP deleted ([Detail Without Timestamp](/book/0308-detail-without-timestamp)).
- **Small tables without a timestamp** (`warehouses`): read them whole and land only the rows whose hash changed ([Hash-Based Change Detection](/book/0208-hash-based-change-detection)). A key that's no longer there is a delete.
- **Large tables without a timestamp** (`inventory`): take the keys from the movements ([Activity-Driven Extraction](/book/0207-activity-driven-extraction)), or leave the table to the batch.

> [!WARNING]
> **The statistics are a hint**
>
> They tell you where to look and nothing else. The time can move before the change is committed, so look at the table again a few seconds later. The counters can go back to zero, and when one goes down you have to treat every table as changed. And `delete_count` says that a row is gone from `orders` without saying which one, so [Hard Delete Detection](/book/0306-hard-delete-detection) keeps running in the batch.

## Cursor Polling

Running the cursor from [Cursor-Based Timestamp Extraction](/book/0302-cursor-based-extraction) every minute is change capture too. It misses deletes, intermediate states, and every row whose `updated_at` lies ([Timestamp Extraction Foundations](/book/0301-timestamp-extraction-foundations)). But it's the only method that needs no new permissions on the source, so try it first. For a table like `events`, which only receives inserts, you may not need anything else.

## What Each Engine Asks For

| Engine | You read | You ask for | You still miss |
| --- | --- | --- | --- |
| PostgreSQL | WAL, through a replication slot | `wal_level = logical`, a role with `REPLICATION`, a publication | Schema changes, and large values that didn't change ([Landing a Change Stream](/book/0804-landing-a-change-stream)) |
| MySQL | Binlog, as a replica | `ROW` format, `FULL` row image, `REPLICATION SLAVE` and `REPLICATION CLIENT` | Cascaded deletes before 9.6 |
| SQL Server, CDC | Change tables | `sysadmin` to enable it on the database, SQL Server Agent running | Columns added after the capture was enabled |
| SQL Server, Change Tracking | `CHANGETABLE`, joined to the table | `ALTER DATABASE` once, `VIEW CHANGE TRACKING` on each table | Intermediate states |
| SAP HANA, triggers | A journal | Triggers on each table, approved by whoever runs the SAP system | Tables without a trigger, intermediate states |
| SAP HANA, no triggers | `M_TABLE_STATISTICS`, then the tables that moved | Read access to the statistics view | Intermediate states, deletes in large tables |

> [!WARNING]
> **Cascaded deletes on MySQL**
>
> When `invoice_lines` has an `ON DELETE CASCADE` foreign key to `invoices`, InnoDB deletes the lines internally. Before MySQL 9.6 those deletes are missing from the binlog and don't fire triggers either -- the invoice disappears from the destination and its lines stay. Treat the deleted header as a delete of all its lines, and leave [Hard Delete Detection](/book/0306-hard-delete-detection) running in the batch for the rest.

## Before You Ask for Access

On PostgreSQL, and on SQL Server with CDC, change capture can fill the source's disk: the server can't recycle its transaction log until the capture process has read it ([Reconciling Realtime With Batch](/book/0805-reconciling-realtime-with-batch) explains how that ends). The DBA is the one taking that risk for you. Agree on this in writing before you create anything:

- Which tables, and what each one is for.
- How much disk the retained log may use before the server is allowed to cut you off.
- That the DBA can stop the capture at any time without asking you first. The batch still works, so the worst outcome is staler data.
- Who gets the alert when the reader stops, on your side and on theirs.

> [!TIP]
> **Use a separate credential**
>
> Give the stream its own database user, different from the batch's. The DBA can revoke it without breaking the nightly load, and when something is slowing the server down everyone can see which process it is ([Source System Etiquette](/book/0607-source-system-etiquette)).

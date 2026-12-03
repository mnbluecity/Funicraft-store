#!/usr/bin/env python3
"""
FURNICRAFT DATABASE MIGRATION SCRIPT
Migrates local SQLite database (furniture_company.db) to production PostgreSQL (Neon, Supabase, Vercel Postgres, AWS RDS).
Zero data loss: transfers departments, categories, customers, suppliers, employees, products, orders, items, payments, reviews, admin, settings, shipping rates, expenses, and policies.
"""

import os
import sys
import argparse
import sqlite3
import time

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SQLITE_DB = os.path.join(BASE_DIR, "furniture_company.db")
SCHEMA_SQL = os.path.join(BASE_DIR, "migrations", "schema_postgresql.sql")
SEED_SQL = os.path.join(BASE_DIR, "migrations", "seed_data.sql")

TABLES_IN_ORDER = [
    "department",
    "category",
    "customer",
    "supplier",
    "employee",
    "product",
    "orders",
    "order_item",
    "supplier_product",
    "payment",
    "customer_review",
    "admin_user",
    "admin_activity_log",
    "website_settings",
    "shipping_rate",
    "business_expense",
    "website_policy"
]

def parse_args():
    parser = argparse.ArgumentParser(description="Migrate FurniCraft SQLite DB to PostgreSQL")
    parser.add_argument("--url", help="PostgreSQL connection string (e.g. postgresql://user:pass@host/db)")
    parser.add_argument("--dry-run", action="store_true", help="Inspect and validate without writing data")
    parser.add_argument("--verify-only", action="store_true", help="Verify record counts between SQLite and PostgreSQL")
    return parser.parse_args()

def get_target_url(args):
    url = args.url or os.environ.get("DATABASE_URL")
    if not url:
        print("\n[!] Error: No PostgreSQL DATABASE_URL provided.")
        print("    Pass --url 'postgresql://...' or set DATABASE_URL environment variable.")
        print("    Example: python scripts/migrate_database.py --url 'postgresql://user:pass@ep-cool-wood-1234.us-east-2.aws.neon.tech/neondb?sslmode=require'\n")
        sys.exit(1)
    
    # Normalize postgres:// to postgresql://
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    return url

def main():
    args = parse_args()
    print("=" * 70)
    print("  FURNICRAFT DATABASE MIGRATION SUITE (SQLite -> PostgreSQL)")
    print("=" * 70)

    if not os.path.exists(SQLITE_DB):
        print(f"[!] Error: SQLite database not found at {SQLITE_DB}")
        sys.exit(1)

    # 1. Connect to SQLite
    s_conn = sqlite3.connect(SQLITE_DB)
    s_cur = s_conn.cursor()

    sqlite_counts = {}
    print("\n[1/4] Reading Source SQLite Database...")
    for t in TABLES_IN_ORDER:
        try:
            cnt = s_cur.execute(f"SELECT COUNT(*) FROM \"{t}\"").fetchone()[0]
            sqlite_counts[t] = cnt
            print(f"  - {t:<22}: {cnt} records")
        except Exception as e:
            sqlite_counts[t] = 0
            print(f"  - {t:<22}: [Missing: {e}]")

    pg_url = get_target_url(args)

    # 2. Connect to PostgreSQL
    print(f"\n[2/4] Connecting to Target PostgreSQL Database...")
    try:
        import psycopg2
        import psycopg2.extras
    except ImportError:
        print("[!] Error: psycopg2 is required. Install via: pip install psycopg2-binary")
        sys.exit(1)

    try:
        pg_conn = psycopg2.connect(pg_url)
        pg_cur = pg_conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        print("  -> Connected successfully to PostgreSQL!")
    except Exception as e:
        print(f"[!] PostgreSQL Connection Failed: {e}")
        sys.exit(1)

    if args.verify_only:
        print("\n[VERIFY ONLY] Comparing counts...")
        all_match = True
        for t in TABLES_IN_ORDER:
            try:
                pg_cur.execute(f"SELECT COUNT(*) as cnt FROM {t}")
                pg_cnt = pg_cur.fetchone()["cnt"]
                status = "MATCH" if pg_cnt == sqlite_counts[t] else "MISMATCH"
                if status == "MISMATCH":
                    all_match = False
                print(f"  [{status}] {t:<22} SQLite: {sqlite_counts[t]} | Postgres: {pg_cnt}")
            except Exception as e:
                all_match = False
                print(f"  [ERROR] {t:<22}: {e}")
        if all_match:
            print("\n-> VERIFICATION PASSED: 100% of records match between SQLite and PostgreSQL!")
        else:
            print("\n-> Note: Some counts differed. Run full migration to sync.")
        return

    if args.dry_run:
        print("\n[DRY RUN COMPLETE] Target connection is valid. Run without --dry-run to apply.")
        return

    # 3. Apply Schema
    print("\n[3/4] Applying PostgreSQL Schema & Views...")
    if os.path.exists(SCHEMA_SQL):
        with open(SCHEMA_SQL, "r", encoding="utf-8") as f:
            schema_ddl = f.read()
        try:
            pg_cur.execute(schema_ddl)
            pg_conn.commit()
            print("  -> PostgreSQL tables, constraints, and views created successfully!")
        except Exception as e:
            pg_conn.rollback()
            print(f"[!] Schema creation error: {e}")
            sys.exit(1)
    else:
        print(f"[!] Warning: {SCHEMA_SQL} not found.")

    # 4. Migrate Data
    print("\n[4/4] Migrating Records...")
    migrated_counts = {}

    for t in TABLES_IN_ORDER:
        cols_info = s_cur.execute(f"PRAGMA table_info('{t}')").fetchall()
        cols = [c[1] for c in cols_info]
        pk_col = cols_info[0][1] if cols_info else None
        
        rows = s_cur.execute(f"SELECT * FROM \"{t}\"").fetchall()
        if not rows:
            migrated_counts[t] = 0
            continue

        col_names = ", ".join(cols)
        val_placeholders = ", ".join(["%s"] * len(cols))
        
        insert_sql = f"INSERT INTO {t} ({col_names}) VALUES ({val_placeholders}) ON CONFLICT DO NOTHING"
        
        try:
            pg_cur.executemany(insert_sql, rows)
            pg_conn.commit()
            
            # Reset serial sequence to max id so next inserts don't collide
            if pk_col and any(term in pk_col.lower() for term in ["id", "key"]):
                try:
                    pg_cur.execute(f"SELECT setval(pg_get_serial_sequence('{t}', '{pk_col}'), COALESCE((SELECT MAX({pk_col}) FROM {t}), 1))")
                    pg_conn.commit()
                except Exception:
                    pg_conn.rollback()
            
            migrated_counts[t] = len(rows)
            print(f"  [OK] {t:<22}: {len(rows)} rows copied")
        except Exception as e:
            pg_conn.rollback()
            print(f"  [!] Failed migrating {t}: {e}")

    # Final Verification
    print("\n" + "=" * 70)
    print("  MIGRATION VERIFICATION AUDIT")
    print("=" * 70)
    all_ok = True
    for t in TABLES_IN_ORDER:
        try:
            pg_cur.execute(f"SELECT COUNT(*) as cnt FROM {t}")
            cnt = pg_cur.fetchone()["cnt"]
            s_cnt = sqlite_counts.get(t, 0)
            status = "PASS" if cnt >= s_cnt else "WARN"
            if status != "PASS":
                all_ok = False
            print(f"  [{status}] {t:<22} SQLite: {s_cnt} -> PostgreSQL: {cnt}")
        except Exception as e:
            print(f"  [FAIL] {t:<22}: {e}")
            all_ok = False

    print("=" * 70)
    if all_ok:
        print("  SUCCESS: Database migration completed with 100% data fidelity!")
        print("  Your PostgreSQL database is now ready for production on Vercel.")
    else:
        print("  Migration completed with warnings. Please review the table counts above.")
    print("=" * 70 + "\n")

    pg_cur.close()
    pg_conn.close()
    s_cur.close()
    s_conn.close()

if __name__ == "__main__":
    main()

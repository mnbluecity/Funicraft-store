import os
import re
import sqlite3
import shutil
import urllib.parse
import decimal
import datetime
from typing import List, Dict, Any, Optional

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_DB_PATH = os.path.join(BASE_DIR, "furniture_company.db")

# Detect database configuration from environment
RAW_DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()

# Normalize Heroku/Neon style postgres:// to postgresql://
if RAW_DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = RAW_DATABASE_URL.replace("postgres://", "postgresql://", 1)
else:
    DATABASE_URL = RAW_DATABASE_URL

IS_POSTGRES = bool(DATABASE_URL and (DATABASE_URL.startswith("postgresql://") or "postgres" in DATABASE_URL.lower()))

# On Vercel serverless without PostgreSQL: fallback to /tmp/furniture_company.db
IS_VERCEL = bool(os.environ.get("VERCEL") == "1" or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))
if not IS_POSTGRES and IS_VERCEL:
    TMP_DB_PATH = "/tmp/furniture_company.db"
    if not os.path.exists(TMP_DB_PATH) and os.path.exists(LOCAL_DB_PATH):
        try:
            shutil.copyfile(LOCAL_DB_PATH, TMP_DB_PATH)
        except Exception as e:
            print(f"Warning: Failed to copy SQLite db to /tmp: {e}")
    DB_PATH = TMP_DB_PATH if os.path.exists(TMP_DB_PATH) else LOCAL_DB_PATH
else:
    DB_PATH = LOCAL_DB_PATH

def is_postgres() -> bool:
    return IS_POSTGRES

def _convert_sql(sql: str) -> str:
    """Converts SQLite '?' parameter placeholders to PostgreSQL '%s'."""
    if IS_POSTGRES:
        return sql.replace("?", "%s")
    return sql

def _connect_pg():
    """Open a single PostgreSQL connection. No thread pool — that breaks on Vercel."""
    import psycopg2
    conn = psycopg2.connect(
        dsn=DATABASE_URL,
        sslmode=os.environ.get("PGSSLMODE", "require"),
        connect_timeout=10,
        keepalives=1,
        keepalives_idle=30,
        keepalives_interval=10,
        keepalives_count=3,
    )
    # Serverless functions can die before Flask teardown. Persist every write immediately.
    conn.autocommit = True
    return conn

def _connect_sqlite():
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def _flask_g():
    try:
        from flask import g, has_app_context
        if has_app_context():
            return g
    except Exception:
        pass
    return None

def get_db():
    """Returns an active database connection (request-scoped when Flask is active)."""
    g = _flask_g()
    if g is not None:
        conn = getattr(g, "_fc_conn", None)
        if conn is not None and not getattr(conn, "closed", 0):
            return conn
        conn = _connect_pg() if IS_POSTGRES else _connect_sqlite()
        g._fc_conn = conn
        return conn
    return _connect_pg() if IS_POSTGRES else _connect_sqlite()

def _is_scoped(conn) -> bool:
    g = _flask_g()
    return bool(g is not None and getattr(g, "_fc_conn", None) is conn)

def release_db(conn):
    """Close a non-scoped connection. Request-scoped connections stay open until teardown."""
    if conn is None or _is_scoped(conn):
        return
    try:
        conn.close()
    except Exception:
        pass

def close_scoped(err=None):
    """Commit or rollback the Flask request connection, then close it."""
    g = _flask_g()
    if g is None:
        return
    conn = getattr(g, "_fc_conn", None)
    if conn is None:
        return
    try:
        # autocommit connections already wrote; do not rollback a saved account
        if not getattr(conn, "autocommit", False):
            if err:
                conn.rollback()
            else:
                conn.commit()
    except Exception:
        try:
            if not getattr(conn, "autocommit", False):
                conn.rollback()
        except Exception:
            pass
    finally:
        try:
            conn.close()
        except Exception:
            pass
        g._fc_conn = None

def _normalize_value(v: Any) -> Any:
    """Normalize PostgreSQL types (e.g. Decimal, date, datetime) to standard Python types."""
    if isinstance(v, decimal.Decimal):
        return float(v)
    elif isinstance(v, (datetime.date, datetime.datetime)):
        return v.isoformat()
    return v

def _normalize_row(row: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not row:
        return row
    return {k: _normalize_value(v) for k, v in row.items()}

def query_all(sql: str, params: tuple = ()) -> List[Dict[str, Any]]:
    conn = get_db()
    try:
        converted_sql = _convert_sql(sql)
        if IS_POSTGRES:
            import psycopg2.extras
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cursor:
                cursor.execute(converted_sql, params)
                rows = cursor.fetchall()
                return [_normalize_row(dict(r)) for r in rows]
        else:
            cursor = conn.cursor()
            cursor.execute(converted_sql, params)
            rows = cursor.fetchall()
            return [_normalize_row(dict(r)) for r in rows]
    finally:
        release_db(conn)

def query_one(sql: str, params: tuple = ()) -> Optional[Dict[str, Any]]:
    conn = get_db()
    try:
        converted_sql = _convert_sql(sql)
        if IS_POSTGRES:
            import psycopg2.extras
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cursor:
                cursor.execute(converted_sql, params)
                row = cursor.fetchone()
                return _normalize_row(dict(row)) if row else None
        else:
            cursor = conn.cursor()
            cursor.execute(converted_sql, params)
            row = cursor.fetchone()
            return _normalize_row(dict(row)) if row else None
    finally:
        release_db(conn)

def _extract_inserted_id(row: Dict[str, Any]) -> Optional[int]:
    if not row:
        return None
    for key, value in row.items():
        if str(key).endswith("_id") and value is not None:
            return value
    values = list(row.values())
    return values[0] if values else None

def execute_insert(sql: str, params: tuple = ()) -> Optional[int]:
    conn = get_db()
    scoped = _is_scoped(conn)
    try:
        converted_sql = _convert_sql(sql).strip()
        if IS_POSTGRES:
            import psycopg2.extras
            if "RETURNING" not in converted_sql.upper():
                converted_sql = converted_sql.rstrip(";") + " RETURNING *"
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cursor:
                cursor.execute(converted_sql, params)
                row = cursor.fetchone()
                try:
                    conn.commit()
                except Exception:
                    pass
                return _extract_inserted_id(dict(row) if row else {})
        else:
            cursor = conn.cursor()
            cursor.execute(converted_sql, params)
            try:
                conn.commit()
            except Exception:
                pass
            return cursor.lastrowid
    except Exception:
        try:
            if not getattr(conn, "autocommit", False):
                conn.rollback()
        except Exception:
            pass
        raise
    finally:
        if not scoped:
            release_db(conn)

def execute_update(sql: str, params: tuple = ()) -> int:
    conn = get_db()
    scoped = _is_scoped(conn)
    try:
        converted_sql = _convert_sql(sql)
        cursor = conn.cursor()
        cursor.execute(converted_sql, params)
        try:
            conn.commit()
        except Exception:
            pass
        return cursor.rowcount
    except Exception:
        try:
            if not getattr(conn, "autocommit", False):
                conn.rollback()
        except Exception:
            pass
        raise
    finally:
        if not scoped:
            release_db(conn)

def health_check() -> Dict[str, Any]:
    """Diagnostic health check verifying DB connectivity."""
    try:
        res = query_one("SELECT 1 AS alive")
        category_count = query_one("SELECT COUNT(*) AS cnt FROM category")
        product_count = query_one("SELECT COUNT(*) AS cnt FROM product")
        customer_count = query_one("SELECT COUNT(*) AS cnt FROM customer")
        return {
            "status": "healthy",
            "engine": "PostgreSQL" if IS_POSTGRES else "SQLite",
            "connected": bool(res and (res.get("alive") == 1 or res.get("?column?") == 1)),
            "accounts_persist": bool(IS_POSTGRES),
            "database_target": "PostgreSQL Serverless Cloud" if IS_POSTGRES else DB_PATH,
            "counts": {
                "categories": category_count.get("cnt", 0) if category_count else 0,
                "products": product_count.get("cnt", 0) if product_count else 0,
                "customers": customer_count.get("cnt", 0) if customer_count else 0
            }
        }
    except Exception as e:
        return {
            "status": "error",
            "engine": "PostgreSQL" if IS_POSTGRES else "SQLite",
            "connected": False,
            "error": str(e)
        }

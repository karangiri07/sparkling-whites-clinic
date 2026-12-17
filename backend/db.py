"""PostgreSQL access (psycopg 3 + connection pool). DATABASE_URL example:
postgresql://user:password@host:5432/sparkling_whites   (add ?sslmode=require for Neon / Supabase / Render)"""
import json, os
from pathlib import Path
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/sparkling_whites")
pool = ConnectionPool(DATABASE_URL, min_size=1, max_size=int(os.getenv("DB_POOL_MAX", "8")), open=False,
                      kwargs={"row_factory": dict_row}, timeout=15,
                      check=ConnectionPool.check_connection,  # drop dead connections (Neon closes idle ones)
                      max_idle=120, max_lifetime=1800)

DEFAULT_DOCTORS = json.loads((Path(__file__).parent / "default_doctors.json").read_text())


def init():
    pool.open(wait=True)
    with pool.connection() as con:
        con.execute((Path(__file__).parent / "schema.sql").read_text())
        if not con.execute("SELECT 1 FROM doctors LIMIT 1").fetchone():
            for i, d in enumerate(DEFAULT_DOCTORS):
                con.execute("INSERT INTO doctors (id, position, active, data) VALUES (%s,%s,%s,%s)",
                            (d["id"], i, d.get("active", True), Jsonb(d)))


def q(sql, params=(), one=False):
    """Run a query and return rows (or one row)."""
    with pool.connection() as con:
        cur = con.execute(sql, params)
        if cur.description is None:
            return None
        return cur.fetchone() if one else cur.fetchall()

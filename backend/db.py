import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
MASTER_DB_PATH = DATA_DIR / "master.db"
SAVES_DIR = DATA_DIR / "saves"
SAVES_DIR.mkdir(parents=True, exist_ok=True)


def get_master_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(MASTER_DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def get_save_path(save_id: str) -> Path:
    safe = "".join(c for c in save_id if c.isalnum() or c in ("-", "_"))
    return SAVES_DIR / f"{safe}.db"


def get_save_conn(save_id: str) -> sqlite3.Connection:
    p = get_save_path(save_id)
    if not p.exists():
        raise FileNotFoundError(f"Save '{save_id}' not found")
    conn = sqlite3.connect(str(p))
    conn.row_factory = sqlite3.Row
    return conn

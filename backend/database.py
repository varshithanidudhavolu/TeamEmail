"""SQLite persistence layer for sent emails, send attempt history, and app config."""

from contextlib import contextmanager
from datetime import datetime, timezone
import sqlite3
from typing import Any, Iterator

from config import get_settings


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    settings = get_settings()
    conn = sqlite3.connect(settings.sqlite_db_path, timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS email_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                recipient TEXT NOT NULL,
                subject TEXT NOT NULL,
                purpose TEXT NOT NULL,
                body TEXT NOT NULL,
                provider TEXT NOT NULL CHECK(provider IN ('resend', 'smtp')),
                status TEXT NOT NULL CHECK(status IN ('sent', 'failed')),
                provider_message_id TEXT,
                error_message TEXT,
                reply_to TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_email_logs_status_created
            ON email_logs(status, id DESC)
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )


def get_app_setting(key: str) -> str | None:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT value FROM app_settings WHERE key = ?",
            (key,),
        ).fetchone()
        return str(row["value"]) if row else None


def set_app_setting_if_absent(key: str, value: str) -> bool:
    """Atomically inserts a setting only if the key does not already exist."""
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO app_settings (key, value, updated_at)
            VALUES (?, ?, ?)
            """,
            (key, value, _utc_now_iso()),
        )
        return cursor.rowcount == 1


def insert_email_log(
    *,
    recipient: str,
    subject: str,
    purpose: str,
    body: str,
    provider: str,
    status: str,
    provider_message_id: str | None = None,
    error_message: str | None = None,
    reply_to: str | None = None,
) -> dict[str, Any]:
    created_at = _utc_now_iso()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO email_logs (
                recipient, subject, purpose, body, provider, status,
                provider_message_id, error_message, reply_to, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                recipient,
                subject,
                purpose,
                body,
                provider,
                status,
                provider_message_id,
                error_message,
                reply_to,
                created_at,
            ),
        )
        row_id = cursor.lastrowid
        row = conn.execute(
            "SELECT * FROM email_logs WHERE id = ?",
            (row_id,),
        ).fetchone()
        return dict(row) if row else {}


def list_sent_emails(search: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    safe_limit = max(1, min(limit, 500))
    with get_connection() as conn:
        if search and search.strip():
            pattern = f"%{search.strip()}%"
            rows = conn.execute(
                """
                SELECT * FROM email_logs
                WHERE status = 'sent'
                  AND (recipient LIKE ? OR subject LIKE ? OR purpose LIKE ? OR body LIKE ?)
                ORDER BY id DESC
                LIMIT ?
                """,
                (pattern, pattern, pattern, pattern, safe_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM email_logs
                WHERE status = 'sent'
                ORDER BY id DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
        return [dict(r) for r in rows]


def list_email_history(
    status_filter: str | None = None,
    search: str | None = None,
    limit: int = 200,
) -> list[dict[str, Any]]:
    safe_limit = max(1, min(limit, 500))
    clauses: list[str] = []
    params: list[Any] = []

    if status_filter in {"sent", "failed"}:
        clauses.append("status = ?")
        params.append(status_filter)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        clauses.append(
            "(recipient LIKE ? OR subject LIKE ? OR purpose LIKE ? OR COALESCE(error_message, '') LIKE ?)"
        )
        params.extend([pattern, pattern, pattern, pattern])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(safe_limit)

    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT * FROM email_logs
            {where_sql}
            ORDER BY id DESC
            LIMIT ?
            """,
            tuple(params),
        ).fetchall()
        return [dict(r) for r in rows]

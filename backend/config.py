
"""Application configuration loaded from backend environment variables."""

from dataclasses import dataclass
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv


# Load backend/.env if present
_ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=_ENV_PATH)


def _parse_bool(value: str | None, default: bool = True) -> bool:
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
        ]

    origins = [
        item.strip().rstrip("/")
        for item in raw.split(",")
        if item.strip()
    ]
    return [origin for origin in origins if origin != "*"]


@dataclass(frozen=True)
class Settings:
    app_password: str
    app_password_hash: str
    auth_secret: bytes
    worker_secret: str
    allowed_origins: list[str]
    mailbox_email: str
    email_provider: str
    from_email: str
    resend_api_key: str
    smtp_host: str
    smtp_port: int
    smtp_use_ssl: bool
    smtp_username: str
    smtp_password: str
    imap_host: str
    imap_port: int
    imap_username: str
    imap_password: str
    imap_mailbox: str
    gemini_api_key: str
    gemini_model: str
    sqlite_db_path: str

    @property
    def reply_to_email(self) -> str:
        """Replies should land in the authorized IMAP mailbox."""
        return self.imap_username or self.mailbox_email


_EPHEMERAL_SECRET = secrets.token_bytes(32)


def get_settings() -> Settings:
    provider = os.getenv("EMAIL_PROVIDER", "resend").strip().lower()

    if provider not in {"resend", "smtp"}:
        provider = "resend"

    raw_secret = os.getenv("TEAMMAIL_AUTH_SECRET", "").strip()
    auth_secret = (
        raw_secret.encode("utf-8")
        if raw_secret
        else _EPHEMERAL_SECRET
    )

    imap_username = os.getenv("IMAP_USERNAME", "").strip()

    mailbox_email = (
        os.getenv("TEAMMAIL_MAILBOX_EMAIL", "").strip()
        or imap_username
        or "team@example.com"
    )

    from_email = os.getenv("FROM_EMAIL", "").strip() or mailbox_email

    return Settings(
        app_password=os.getenv("TEAMMAIL_APP_PASSWORD", "").strip(),
        app_password_hash=os.getenv("TEAMMAIL_PASSWORD_HASH", "").strip(),
        auth_secret=auth_secret,

        # Used to authenticate Cloudflare Worker requests
        worker_secret=os.getenv("TEAMMAIL_WORKER_SECRET", "").strip(),

        allowed_origins=_parse_origins(
            os.getenv("ALLOWED_ORIGINS")
        ),

        mailbox_email=mailbox_email,
        email_provider=provider,
        from_email=from_email,

        resend_api_key=os.getenv("RESEND_API_KEY", "").strip(),

        smtp_host=os.getenv(
            "SMTP_HOST", "smtp.gmail.com"
        ).strip(),

        smtp_port=int(
            os.getenv("SMTP_PORT", "465").strip() or "465"
        ),

        smtp_use_ssl=_parse_bool(
            os.getenv("SMTP_USE_SSL"),
            default=True,
        ),

        smtp_username=os.getenv("SMTP_USERNAME", "").strip(),
        smtp_password=os.getenv("SMTP_PASSWORD", "").strip(),

        imap_host=os.getenv(
            "IMAP_HOST", "imap.gmail.com"
        ).strip(),

        imap_port=int(
            os.getenv("IMAP_PORT", "993").strip() or "993"
        ),

        imap_username=imap_username,
        imap_password=os.getenv("IMAP_PASSWORD", "").strip(),

        imap_mailbox=os.getenv(
            "IMAP_MAILBOX", "INBOX"
        ).strip() or "INBOX",

        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),

        gemini_model=os.getenv(
            "GEMINI_MODEL", "gemini-4-hydrogen"
        ).strip() or "gemini-4-hydrogen",

        sqlite_db_path=os.getenv(
            "SQLITE_DB_PATH",
            str(Path(__file__).resolve().parent / "teammail.db"),
        ).strip(),
    )

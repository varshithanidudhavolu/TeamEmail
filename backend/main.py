
"""TeamMail FastAPI Backend Entrypoint."""

import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Literal

from fastapi import (
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Query,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field, field_validator

from ai_draft import generate_email_draft
from auth import (
    auth_needs_setup,
    create_access_token,
    require_auth,
    setup_initial_password,
    verify_app_password,
)
from config import get_settings
from database import (
    init_db,
    list_email_history,
    list_sent_emails,
    insert_scheduled_email,
    list_scheduled_emails,
    cancel_scheduled_email,
    get_due_scheduled_emails,
    update_scheduled_email_result,
)
from email_sender import send_outgoing_email
from imap_client import (
    fetch_inbox_detail,
    fetch_inbox_messages,
    update_read_flag,
)


# ---------------------------------------------------------------------------
# Application Lifespan
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="TeamMail API",
    version="1.0.0",
    lifespan=lifespan,
)

_settings = get_settings()

app.add_middleware(
    CORSMiddleware,
    allow_origins=_settings.allowed_origins,
    allow_origin_regex=r"https://.*\.run\.app",
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------

class LoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class SetupPasswordRequest(BaseModel):
    password: str = Field(min_length=8, max_length=256)


class DraftRequest(BaseModel):
    recipient: str = Field(default="", max_length=320)
    purpose: str = Field(min_length=3, max_length=1000)
    subject: str = Field(default="", max_length=250)

    @field_validator("purpose")
    @classmethod
    def validate_purpose(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError(
                "Email purpose must be at least 3 characters."
            )
        return cleaned


class SendEmailRequest(BaseModel):
    recipient: EmailStr
    purpose: str = Field(min_length=2, max_length=1000)
    subject: str = Field(min_length=1, max_length=250)
    body: str = Field(min_length=1, max_length=50000)

    @field_validator("purpose", "subject", "body")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned


class ScheduleEmailRequest(SendEmailRequest):
    scheduled_at: datetime

    @field_validator("scheduled_at")
    @classmethod
    def validate_scheduled_at(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError(
                "Scheduled date and time must include a timezone offset."
            )

        if value <= datetime.now(timezone.utc):
            raise ValueError(
                "Scheduled time must be in the future."
            )

        return value


# ---------------------------------------------------------------------------
# Public Health & Authentication
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.get("/api/auth/status")
def auth_status():
    needs_setup = auth_needs_setup()

    return {
        "needs_setup": needs_setup,
        "configured": not needs_setup,
    }


@app.post("/api/auth/setup")
def setup_password(payload: SetupPasswordRequest):
    setup_initial_password(payload.password)

    settings = get_settings()
    token, expires_in = create_access_token(
        settings.mailbox_email
    )

    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": expires_in,
        "mailbox_email": settings.mailbox_email,
        "email_provider": settings.email_provider,
        "reply_to": settings.reply_to_email,
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest):
    if auth_needs_setup():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Workspace password is not configured yet. "
                "Complete initial setup first."
            ),
        )

    if not verify_app_password(payload.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid workspace password.",
        )

    settings = get_settings()
    token, expires_in = create_access_token(
        settings.mailbox_email
    )

    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": expires_in,
        "mailbox_email": settings.mailbox_email,
        "email_provider": settings.email_provider,
        "reply_to": settings.reply_to_email,
    }


@app.get("/api/auth/me")
def get_me(_user: dict = Depends(require_auth)):
    settings = get_settings()

    return {
        "authenticated": True,
        "mailbox_email": settings.mailbox_email,
        "email_provider": settings.email_provider,
        "reply_to": settings.reply_to_email,
    }


# ---------------------------------------------------------------------------
# Stage 1: AI Drafting & Outgoing Email Delivery
# ---------------------------------------------------------------------------

@app.post("/api/emails/draft")
def create_ai_draft(
    payload: DraftRequest,
    _user: dict = Depends(require_auth),
):
    try:
        return generate_email_draft(
            recipient=payload.recipient.strip(),
            purpose=payload.purpose,
            subject_hint=payload.subject.strip(),
        )

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini draft generation failed: {exc}",
        ) from exc


@app.post("/api/emails/send")
def send_email(
    payload: SendEmailRequest,
    _user: dict = Depends(require_auth),
):
    record = send_outgoing_email(
        recipient=str(payload.recipient),
        purpose=payload.purpose,
        subject=payload.subject,
        body=payload.body,
    )

    if record.get("status") == "failed":
        return {
            "success": False,
            "record": record,
            "message": (
                record.get("error_message")
                or "Email delivery failed."
            ),
        }

    return {
        "success": True,
        "record": record,
        "message": (
            f"Email sent via {record.get('provider', '').upper()}."
        ),
    }


# ---------------------------------------------------------------------------
# Stage 2: Incoming Email Retrieval (IMAP SSL/TLS)
# ---------------------------------------------------------------------------

@app.get("/api/inbox")
def get_inbox(
    filter: Literal["all", "unread", "read"] = Query(
        default="all"
    ),
    search: str | None = Query(
        default=None,
        max_length=120,
    ),
    limit: int = Query(default=30, ge=1, le=100),
    _user: dict = Depends(require_auth),
):
    try:
        return fetch_inbox_messages(
            filter_mode=filter,
            search_query=search,
            limit=limit,
        )

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"IMAP inbox retrieval failed: {exc}",
        ) from exc


@app.get("/api/inbox/{uid}")
def get_inbox_message(
    uid: str,
    mark_read: bool = Query(default=True),
    _user: dict = Depends(require_auth),
):
    try:
        return fetch_inbox_detail(
            uid,
            mark_read=mark_read,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    except LookupError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to load message from IMAP: {exc}",
        ) from exc


@app.post("/api/inbox/{uid}/read")
def mark_message_read(
    uid: str,
    _user: dict = Depends(require_auth),
):
    try:
        return update_read_flag(
            uid,
            is_read=True,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to mark message as read: {exc}",
        ) from exc


@app.post("/api/inbox/{uid}/unread")
def mark_message_unread(
    uid: str,
    _user: dict = Depends(require_auth),
):
    try:
        return update_read_flag(
            uid,
            is_read=False,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to mark message as unread: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# Stage 3: Sent Emails & Complete Email History
# ---------------------------------------------------------------------------

@app.get("/api/emails/sent")
def get_sent(
    search: str | None = Query(
        default=None,
        max_length=120,
    ),
    limit: int = Query(default=100, ge=1, le=500),
    _user: dict = Depends(require_auth),
):
    items = list_sent_emails(
        search=search,
        limit=limit,
    )

    return {
        "items": items,
        "count": len(items),
    }


@app.get("/api/emails/history")
def get_history(
    status_filter: Literal["all", "sent", "failed"] = Query(
        default="all",
        alias="status",
    ),
    search: str | None = Query(
        default=None,
        max_length=120,
    ),
    limit: int = Query(default=200, ge=1, le=500),
    _user: dict = Depends(require_auth),
):
    db_status = (
        None if status_filter == "all"
        else status_filter
    )

    items = list_email_history(
        status_filter=db_status,
        search=search,
        limit=limit,
    )

    return {
        "items": items,
        "count": len(items),
    }


# ---------------------------------------------------------------------------
# Stage 4: Scheduled Emails
# ---------------------------------------------------------------------------

@app.post(
    "/api/emails/schedule",
    status_code=status.HTTP_201_CREATED,
)
def schedule_email(
    payload: ScheduleEmailRequest,
    _user: dict = Depends(require_auth),
):
    settings = get_settings()

    scheduled_time_utc = payload.scheduled_at.astimezone(
        timezone.utc
    ).isoformat()

    try:
        record = insert_scheduled_email(
            recipient=str(payload.recipient),
            purpose=payload.purpose,
            subject=payload.subject,
            body=payload.body,
            provider=settings.email_provider,
            reply_to=settings.reply_to_email,
            scheduled_at=scheduled_time_utc,
        )

        return {
            "success": True,
            "message": "Email scheduled successfully.",
            "record": record,
        }

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Could not schedule email: {exc}",
        ) from exc


@app.get("/api/emails/scheduled")
def get_scheduled_emails(
    status_filter: Literal[
        "all",
        "pending",
        "sending",
        "sent",
        "failed",
        "cancelled",
    ] = Query(
        default="all",
        alias="status",
    ),
    _user: dict = Depends(require_auth),
):
    db_status = (
        None if status_filter == "all"
        else status_filter
    )

    items = list_scheduled_emails(
        status_filter=db_status,
    )

    return {
        "items": items,
        "count": len(items),
    }


@app.delete("/api/emails/scheduled/{email_id}")
def delete_scheduled_email(
    email_id: int,
    _user: dict = Depends(require_auth),
):
    cancelled = cancel_scheduled_email(email_id)

    if not cancelled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                "Scheduled email not found or "
                "it is no longer pending."
            ),
        )

    return {
        "success": True,
        "message": "Scheduled email cancelled successfully.",
        "email_id": email_id,
    }


# ---------------------------------------------------------------------------
# Stage 5: Secure Scheduled Email Processing
# ---------------------------------------------------------------------------

@app.post("/api/emails/process-scheduled")
def process_scheduled_emails(
    x_worker_secret: str | None = Header(
        default=None,
        alias="X-Worker-Secret",
    ),
):
    settings = get_settings()

    # Ensure the worker secret is configured.
    if not settings.worker_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Worker secret is not configured.",
        )

    # Authenticate the Cloudflare Worker request.
    if (
        not x_worker_secret
        or not secrets.compare_digest(
            x_worker_secret,
            settings.worker_secret,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid worker authentication.",
        )

    # Atomically claim emails that are due.
    due_emails = get_due_scheduled_emails(limit=20)

    sent_count = 0
    failed_count = 0

    for email in due_emails:
        try:
            record = send_outgoing_email(
                recipient=email["recipient"],
                purpose=email["purpose"],
                subject=email["subject"],
                body=email["body"],
            )

            success = record.get("status") == "sent"

            updated = update_scheduled_email_result(
                email_id=email["id"],
                success=success,
                provider_message_id=record.get(
                    "provider_message_id"
                ),
                error_message=record.get("error_message"),
            )

            if not updated:
                failed_count += 1
                continue

            if success:
                sent_count += 1
            else:
                failed_count += 1

        except Exception as exc:
            update_scheduled_email_result(
                email_id=email["id"],
                success=False,
                error_message=str(exc),
            )
            failed_count += 1

    return {
        "success": True,
        "processed": len(due_emails),
        "sent": sent_count,
        "failed": failed_count,
        "message": "Scheduled email processing completed.",
    }

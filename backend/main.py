"""TeamMail FastAPI Backend Entrypoint."""

from contextlib import asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query, status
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
from database import init_db, list_email_history, list_sent_emails
from email_sender import send_outgoing_email
from imap_client import fetch_inbox_detail, fetch_inbox_messages, update_read_flag


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="TeamMail API",
    version="1.0.0",
    lifespan=lifespan,
)

from fastapi.middleware.cors import CORSMiddleware

_settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=_settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)



# ---------------------------------------------------------------------------
# Request / Response Models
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
            raise ValueError("Email purpose must be at least 3 characters.")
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


# ---------------------------------------------------------------------------
# Public Health & Auth Endpoints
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
    token, expires_in = create_access_token(settings.mailbox_email)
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
            detail="Workspace password is not configured yet. Complete initial setup first.",
        )
    if not verify_app_password(payload.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid workspace password.",
        )

    settings = get_settings()
    token, expires_in = create_access_token(settings.mailbox_email)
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
# Stage 1: AI Drafting & Outgoing Email Delivery (Resend / SMTP)
# ---------------------------------------------------------------------------


@app.post("/api/emails/draft")
def create_ai_draft(payload: DraftRequest, _user: dict = Depends(require_auth)):
    try:
        draft = generate_email_draft(
            recipient=payload.recipient.strip(),
            purpose=payload.purpose,
            subject_hint=payload.subject.strip(),
        )
        return draft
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
def send_email(payload: SendEmailRequest, _user: dict = Depends(require_auth)):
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
            "message": record.get("error_message") or "Email delivery failed.",
        }
    return {
        "success": True,
        "record": record,
        "message": f"Email sent via {record.get('provider', '').upper()}.",
    }


# ---------------------------------------------------------------------------
# Stage 2: Incoming Email Retrieval (IMAP SSL/TLS)
# ---------------------------------------------------------------------------


@app.get("/api/inbox")
def get_inbox(
    filter: Literal["all", "unread", "read"] = Query(default="all"),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    _user: dict = Depends(require_auth),
):
    try:
        return fetch_inbox_messages(filter_mode=filter, search_query=search, limit=limit)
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
        return fetch_inbox_detail(uid, mark_read=mark_read)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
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
def mark_message_read(uid: str, _user: dict = Depends(require_auth)):
    try:
        return update_read_flag(uid, is_read=True)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to mark message as read: {exc}",
        ) from exc


@app.post("/api/inbox/{uid}/unread")
def mark_message_unread(uid: str, _user: dict = Depends(require_auth)):
    try:
        return update_read_flag(uid, is_read=False)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to mark message as unread: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# Stage 3: Sent Emails & Complete Email History (SQLite)
# ---------------------------------------------------------------------------


@app.get("/api/emails/sent")
def get_sent(
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=100, ge=1, le=500),
    _user: dict = Depends(require_auth),
):
    items = list_sent_emails(search=search, limit=limit)
    return {"items": items, "count": len(items)}


@app.get("/api/emails/history")
def get_history(
    status_filter: Literal["all", "sent", "failed"] = Query(default="all", alias="status"),
    search: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=200, ge=1, le=500),
    _user: dict = Depends(require_auth),
):
    db_status = None if status_filter == "all" else status_filter
    items = list_email_history(status_filter=db_status, search=search, limit=limit)
    return {"items": items, "count": len(items)}

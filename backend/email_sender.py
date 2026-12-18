"""Stage 1: Outgoing email delivery via Resend (primary) or SMTP SSL/TLS (alternative)."""

from email.message import EmailMessage
import html
import smtplib
import ssl
from typing import Any

import resend

from config import Settings, get_settings
from database import insert_email_log


def _build_email_message(
    *,
    from_email: str,
    to_email: str,
    reply_to: str,
    subject: str,
    body: str,
) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    if reply_to:
        msg["Reply-To"] = reply_to

    msg.set_content(body)
    safe_html_paragraphs = "<br/>".join(html.escape(body).splitlines())
    msg.add_alternative(
        f"<!doctype html><html><body style=\"font-family:sans-serif;line-height:1.6;color:#0f172a;\">{safe_html_paragraphs}</body></html>",
        subtype="html",
    )
    return msg


def _send_via_resend(
    *,
    settings: Settings,
    recipient: str,
    subject: str,
    body: str,
    reply_to: str,
) -> str:
    if not settings.resend_api_key:
        raise RuntimeError(
            "RESEND_API_KEY is not configured in backend/.env. Set RESEND_API_KEY or switch EMAIL_PROVIDER=smtp."
        )
    if not settings.from_email:
        raise RuntimeError("FROM_EMAIL is not configured in backend/.env.")

    resend.api_key = settings.resend_api_key
    safe_html = "<br/>".join(html.escape(body).splitlines())
    payload: resend.Emails.SendParams = {
        "from": settings.from_email,
        "to": [recipient],
        "subject": subject,
        "text": body,
        "html": f"<div style=\"font-family:sans-serif;line-height:1.6;color:#0f172a;\">{safe_html}</div>",
    }
    if reply_to:
        payload["reply_to"] = reply_to

    response = resend.Emails.send(payload)
    if isinstance(response, dict):
        return str(response.get("id") or "")
    return str(getattr(response, "id", "") or "")


def _send_via_smtp(
    *,
    settings: Settings,
    recipient: str,
    subject: str,
    body: str,
    reply_to: str,
) -> str:
    if not settings.smtp_host or not settings.smtp_username or not settings.smtp_password:
        raise RuntimeError(
            "SMTP credentials (SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD) are incomplete in backend/.env."
        )

    from_addr = settings.from_email or settings.smtp_username
    msg = _build_email_message(
        from_email=from_addr,
        to_email=recipient,
        reply_to=reply_to,
        subject=subject,
        body=body,
    )

    ssl_context = ssl.create_default_context()
    if settings.smtp_use_ssl or settings.smtp_port == 465:
        with smtplib.SMTP_SSL(
            settings.smtp_host, settings.smtp_port, context=ssl_context, timeout=20
        ) as server:
            server.login(settings.smtp_username, settings.smtp_password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
            server.ehlo()
            server.starttls(context=ssl_context)
            server.ehlo()
            server.login(settings.smtp_username, settings.smtp_password)
            server.send_message(msg)

    return str(msg.get("Message-ID") or f"smtp-{settings.smtp_host}")


def send_outgoing_email(
    *,
    recipient: str,
    purpose: str,
    subject: str,
    body: str,
) -> dict[str, Any]:
    """
    Sends exactly one email using EMAIL_PROVIDER ('resend' or 'smtp')
    and records the attempt (sent or failed) in SQLite.
    """
    settings = get_settings()
    provider = settings.email_provider
    reply_to = settings.reply_to_email

    try:
        if provider == "resend":
            message_id = _send_via_resend(
                settings=settings,
                recipient=recipient,
                subject=subject,
                body=body,
                reply_to=reply_to,
            )
        elif provider == "smtp":
            message_id = _send_via_smtp(
                settings=settings,
                recipient=recipient,
                subject=subject,
                body=body,
                reply_to=reply_to,
            )
        else:
            raise RuntimeError(f"Unsupported EMAIL_PROVIDER: {provider}")

        record = insert_email_log(
            recipient=recipient,
            subject=subject,
            purpose=purpose,
            body=body,
            provider=provider,
            status="sent",
            provider_message_id=message_id,
            error_message=None,
            reply_to=reply_to,
        )
        return record
    except Exception as exc:
        error_text = str(exc)
        record = insert_email_log(
            recipient=recipient,
            subject=subject,
            purpose=purpose,
            body=body,
            provider=provider,
            status="failed",
            provider_message_id=None,
            error_message=error_text,
            reply_to=reply_to,
        )
        return record

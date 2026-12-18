"""Stage 2: Secure IMAP SSL/TLS client for fetching Inbox, Read, and Unread messages."""

from datetime import datetime, timezone
import email
from email.header import decode_header
from email.message import Message
from email.utils import parseaddr, parsedate_to_datetime
import imaplib
import re
import ssl
from typing import Any

from config import get_settings
from sanitizer import html_to_text_snippet, sanitize_email_html


def _decode_mime_text(raw_value: str | None) -> str:
    if not raw_value:
        return ""
    parts: list[str] = []
    for chunk, encoding in decode_header(raw_value):
        if isinstance(chunk, bytes):
            charset = encoding or "utf-8"
            try:
                parts.append(chunk.decode(charset, errors="replace"))
            except LookupError:
                parts.append(chunk.decode("utf-8", errors="replace"))
        else:
            parts.append(chunk)
    return "".join(parts).strip()


def _parse_date_iso(raw_date: str | None) -> str:
    if not raw_date:
        return ""
    try:
        dt = parsedate_to_datetime(raw_date)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return raw_date.strip()


def _extract_bodies(msg: Message) -> tuple[str, str]:
    """Returns (plain_text_body, raw_html_body) from an email.message.Message."""
    plain_parts: list[str] = []
    html_parts: list[str] = []

    if msg.is_multipart():
        for part in msg.walk():
            content_disposition = str(part.get("Content-Disposition") or "").lower()
            if "attachment" in content_disposition:
                continue
            content_type = part.get_content_type()
            payload = part.get_payload(decode=True)
            if payload is None:
                continue
            charset = part.get_content_charset() or "utf-8"
            try:
                decoded = payload.decode(charset, errors="replace")
            except LookupError:
                decoded = payload.decode("utf-8", errors="replace")

            if content_type == "text/plain":
                plain_parts.append(decoded)
            elif content_type == "text/html":
                html_parts.append(decoded)
    else:
        payload = msg.get_payload(decode=True)
        if payload is not None:
            charset = msg.get_content_charset() or "utf-8"
            try:
                decoded = payload.decode(charset, errors="replace")
            except LookupError:
                decoded = payload.decode("utf-8", errors="replace")
            if msg.get_content_type() == "text/html":
                html_parts.append(decoded)
            else:
                plain_parts.append(decoded)

    return ("\n\n".join(plain_parts).strip(), "\n".join(html_parts).strip())


def _connect_imap() -> imaplib.IMAP4_SSL:
    settings = get_settings()
    if not settings.imap_host or not settings.imap_username or not settings.imap_password:
        raise RuntimeError(
            "IMAP credentials (IMAP_HOST, IMAP_USERNAME, IMAP_PASSWORD) are not configured in backend/.env."
        )
    ssl_context = ssl.create_default_context()
    client = imaplib.IMAP4_SSL(
        settings.imap_host,
        settings.imap_port,
        ssl_context=ssl_context,
        timeout=20,
    )
    client.login(settings.imap_username, settings.imap_password)
    return client


def _parse_flags(meta_bytes: bytes) -> list[str]:
    text = meta_bytes.decode("utf-8", errors="ignore")
    match = re.search(r"FLAGS\s*\(([^)]*)\)", text)
    if not match:
        return []
    return [flag.strip() for flag in match.group(1).split() if flag.strip()]


def fetch_inbox_messages(
    *,
    filter_mode: str = "all",
    search_query: str | None = None,
    limit: int = 30,
) -> dict[str, Any]:
    settings = get_settings()
    safe_limit = max(1, min(limit, 100))

    criteria = "ALL"
    if filter_mode == "unread":
        criteria = "UNSEEN"
    elif filter_mode == "read":
        criteria = "SEEN"

    client = _connect_imap()
    try:
        status_code, _ = client.select(settings.imap_mailbox, readonly=True)
        if status_code != "OK":
            raise RuntimeError(f"Unable to open IMAP mailbox '{settings.imap_mailbox}'.")

        _, all_data = client.uid("search", None, "ALL")
        all_uids = all_data[0].split() if all_data and all_data[0] else []

        _, unseen_data = client.uid("search", None, "UNSEEN")
        unseen_uids = unseen_data[0].split() if unseen_data and unseen_data[0] else []

        if criteria == "ALL":
            target_uids = all_uids
        elif criteria == "UNSEEN":
            target_uids = unseen_uids
        else:
            _, seen_data = client.uid("search", None, "SEEN")
            target_uids = seen_data[0].split() if seen_data and seen_data[0] else []

        # Newest first
        newest_uids = list(reversed(target_uids))
        if not search_query:
            newest_uids = newest_uids[:safe_limit]
        else:
            newest_uids = newest_uids[:150]

        messages: list[dict[str, Any]] = []
        query_lower = search_query.strip().lower() if search_query else ""

        for uid_bytes in newest_uids:
            uid_str = uid_bytes.decode("ascii", errors="ignore")
            if not uid_str.isdigit():
                continue

            status_fetch, msg_data = client.uid(
                "fetch",
                uid_str,
                "(FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID)])",
            )
            if status_fetch != "OK" or not msg_data:
                continue

            raw_headers = b""
            flags: list[str] = []
            for item in msg_data:
                if isinstance(item, tuple):
                    flags = _parse_flags(item[0])
                    raw_headers = item[1]

            if not raw_headers:
                continue

            parsed_header = email.message_from_bytes(raw_headers)
            from_raw = _decode_mime_text(parsed_header.get("From"))
            sender_name, sender_email = parseaddr(from_raw)
            subject = _decode_mime_text(parsed_header.get("Subject")) or "(No Subject)"
            received_at = _parse_date_iso(parsed_header.get("Date"))
            is_read = "\\Seen" in flags

            if query_lower:
                haystack = f"{sender_name} {sender_email} {subject}".lower()
                if query_lower not in haystack:
                    continue

            messages.append(
                {
                    "uid": uid_str,
                    "sender_name": sender_name or sender_email or "Unknown Sender",
                    "sender_email": sender_email or from_raw,
                    "subject": subject,
                    "received_at": received_at,
                    "is_read": is_read,
                }
            )
            if len(messages) >= safe_limit:
                break

        return {
            "mailbox": settings.imap_username or settings.mailbox_email,
            "total_count": len(all_uids),
            "unread_count": len(unseen_uids),
            "read_count": max(0, len(all_uids) - len(unseen_uids)),
            "messages": messages,
        }
    finally:
        try:
            client.close()
        except Exception:
            pass
        try:
            client.logout()
        except Exception:
            pass


def fetch_inbox_detail(uid: str, *, mark_read: bool = True) -> dict[str, Any]:
    if not uid.isdigit():
        raise ValueError("Invalid email UID.")

    settings = get_settings()
    client = _connect_imap()
    try:
        status_code, _ = client.select(settings.imap_mailbox, readonly=not mark_read)
        if status_code != "OK":
            raise RuntimeError(f"Unable to open IMAP mailbox '{settings.imap_mailbox}'.")

        status_fetch, msg_data = client.uid("fetch", uid, "(FLAGS BODY.PEEK[])")
        if status_fetch != "OK" or not msg_data:
            raise LookupError("Email message not found.")

        raw_email = b""
        flags: list[str] = []
        for item in msg_data:
            if isinstance(item, tuple):
                flags = _parse_flags(item[0])
                raw_email = item[1]

        if not raw_email:
            raise LookupError("Email message content unavailable.")

        if mark_read and "\\Seen" not in flags:
            client.uid("store", uid, "+FLAGS", "(\\Seen)")
            is_read = True
        else:
            is_read = "\\Seen" in flags

        msg = email.message_from_bytes(raw_email)
        from_raw = _decode_mime_text(msg.get("From"))
        sender_name, sender_email = parseaddr(from_raw)
        to_raw = _decode_mime_text(msg.get("To"))
        subject = _decode_mime_text(msg.get("Subject")) or "(No Subject)"
        received_at = _parse_date_iso(msg.get("Date"))

        plain_body, raw_html_body = _extract_bodies(msg)
        sanitized_html = sanitize_email_html(raw_html_body) if raw_html_body else ""
        snippet = html_to_text_snippet(sanitized_html or plain_body)

        return {
            "uid": uid,
            "sender_name": sender_name or sender_email or "Unknown Sender",
            "sender_email": sender_email or from_raw,
            "to": to_raw,
            "subject": subject,
            "received_at": received_at,
            "is_read": is_read,
            "text_body": plain_body,
            "html_body": sanitized_html,
            "snippet": snippet,
        }
    finally:
        try:
            client.close()
        except Exception:
            pass
        try:
            client.logout()
        except Exception:
            pass


def update_read_flag(uid: str, *, is_read: bool) -> dict[str, Any]:
    if not uid.isdigit():
        raise ValueError("Invalid email UID.")

    settings = get_settings()
    client = _connect_imap()
    try:
        status_code, _ = client.select(settings.imap_mailbox, readonly=False)
        if status_code != "OK":
            raise RuntimeError(f"Unable to open IMAP mailbox '{settings.imap_mailbox}'.")

        op = "+FLAGS" if is_read else "-FLAGS"
        res_code, _ = client.uid("store", uid, op, "(\\Seen)")
        if res_code != "OK":
            raise RuntimeError("Failed to update read status on IMAP server.")
        return {"uid": uid, "is_read": is_read}
    finally:
        try:
            client.close()
        except Exception:
            pass
        try:
            client.logout()
        except Exception:
            pass

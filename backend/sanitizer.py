"""HTML sanitization and snippet helpers for incoming IMAP emails."""

import html
import re
import nh3

_ALLOWED_TAGS = {
    "a",
    "abbr",
    "b",
    "blockquote",
    "br",
    "code",
    "dd",
    "del",
    "div",
    "dl",
    "dt",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "img",
    "li",
    "ol",
    "p",
    "pre",
    "q",
    "s",
    "small",
    "span",
    "strong",
    "sub",
    "sup",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
}

_ALLOWED_ATTRIBUTES = {
    "a": {"href", "title", "target"},
    "img": {"src", "alt", "title", "width", "height"},
    "td": {"colspan", "rowspan", "align"},
    "th": {"colspan", "rowspan", "align"},
    "blockquote": {"cite"},
}

_CLEAN_CONTENT_TAGS = {"script", "style", "iframe", "object", "embed", "svg", "math"}


def sanitize_email_html(raw_html: str) -> str:
    """Strips dangerous tags, scripts, styles, and unsafe URL schemes from email HTML."""
    if not raw_html or not raw_html.strip():
        return ""

    cleaned = nh3.clean(
        raw_html,
        tags=_ALLOWED_TAGS,
        attributes=_ALLOWED_ATTRIBUTES,
        clean_content_tags=_CLEAN_CONTENT_TAGS,
        url_schemes={"http", "https", "mailto"},
        link_rel="noopener noreferrer nofollow",
        strip_comments=True,
    )
    return cleaned


def html_to_text_snippet(raw_html: str, max_len: int = 140) -> str:
    """Extracts a safe plain-text preview snippet from HTML or plain text."""
    if not raw_html:
        return ""
    stripped = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw_html, flags=re.IGNORECASE | re.DOTALL)
    stripped = re.sub(r"<[^>]+>", " ", stripped)
    unescaped = html.unescape(stripped)
    collapsed = " ".join(unescaped.split())
    if len(collapsed) <= max_len:
        return collapsed
    return collapsed[: max_len - 1].rstrip() + "…"

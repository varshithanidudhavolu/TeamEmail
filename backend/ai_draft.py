"""Server-side Gemini API email draft generation."""

import json
from google import genai
from google.genai import types
from pydantic import BaseModel

from config import get_settings


class _DraftSchema(BaseModel):
    subject: str
    body: str


def generate_email_draft(
    *,
    recipient: str,
    purpose: str,
    subject_hint: str = "",
) -> dict[str, str]:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not configured in backend/.env. Add your Gemini API key to generate AI drafts."
        )

    client = genai.Client(api_key=settings.gemini_api_key)

    prompt = (
        f"Draft a clear, professional internal workplace email.\n"
        f"Recipient: {recipient or 'Colleague'}\n"
        f"Email Purpose: {purpose}\n"
        f"Existing Subject Hint: {subject_hint or 'None provided — suggest a concise, specific subject line.'}\n\n"
        "Requirements:\n"
        "- Keep the tone polite, direct, and workplace-appropriate.\n"
        "- Include a brief greeting and clear closing sign-off placeholder.\n"
        "- Return plain text only inside the body (no markdown asterisks or code fences)."
    )

    response = client.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=(
                "You are an executive communications assistant inside TeamMail. "
                "Write concise, actionable business emails between colleagues."
            ),
            response_mime_type="application/json",
            response_schema=_DraftSchema,
        ),
    )

    raw_text = (response.text or "").strip()
    if not raw_text:
        raise RuntimeError("Gemini returned an empty draft response.")

    parsed = json.loads(raw_text)
    return {
        "subject": str(parsed.get("subject", "")).strip() or subject_hint,
        "body": str(parsed.get("body", "")).strip(),
    }


"""Server-side Gemini API email draft generation."""

import json
import time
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
            "GEMINI_API_KEY is not configured in backend/.env."
        )

    client = genai.Client(api_key=settings.gemini_api_key)

    prompt = (
        f"Draft a clear, professional internal workplace email.\n"
        f"Recipient: {recipient or 'Colleague'}\n"
        f"Email Purpose: {purpose}\n"
        f"Existing Subject Hint: {subject_hint or 'Suggest a subject.'}\n\n"
        "Requirements:\n"
        "- Keep the tone polite and professional.\n"
        "- Include a greeting and closing sign-off.\n"
        "- Return plain text only inside the body."
    )

    config = types.GenerateContentConfig(
        system_instruction=(
            "You are an executive communications assistant inside TeamMail. "
            "Write concise, actionable business emails."
        ),
        response_mime_type="application/json",
        response_schema=_DraftSchema,
    )

    response = None

    for attempt in range(3):
        try:
            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=prompt,
                config=config,
            )
            break

        except Exception as error:
            error_text = str(error).upper()
            error_code = str(
                getattr(error, "code", "")
            ).upper()

            temporary_error = any(
                code in error_text or code in error_code
                for code in [
                    "503", "UNAVAILABLE",
                    "429", "RESOURCE_EXHAUSTED",
                    "500", "502", "504",
                    "INTERNAL", "DEADLINE_EXCEEDED",
                ]
            )

            if not temporary_error or attempt == 2:
                raise RuntimeError(
                    f"Gemini draft generation failed: {error}"
                ) from error

            time.sleep(2 ** (attempt + 1))

    raw_text = (response.text or "").strip()

    if not raw_text:
        raise RuntimeError("Gemini returned an empty draft response.")

    parsed = json.loads(raw_text)

    return {
        "subject": str(parsed.get("subject", "")).strip() or subject_hint,
        "body": str(parsed.get("body", "")).strip(),
    }

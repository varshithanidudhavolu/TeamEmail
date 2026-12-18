"""Authentication, password verification, and HMAC Bearer token utilities."""

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from config import get_settings
from database import get_app_setting, set_app_setting_if_absent

_PASSWORD_HASH_SETTING_KEY = "admin_password_hash"
_TOKEN_TTL_SECONDS = 12 * 60 * 60  # 12 hours
_bearer_scheme = HTTPBearer(auto_error=False)


def _hash_password_scrypt(password: str, salt: bytes | None = None) -> str:
    salt_bytes = salt if salt is not None else secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_bytes,
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return f"{salt_bytes.hex()}${derived.hex()}"


def _verify_scrypt_hash(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, digest_hex = stored_hash.split("$", 1)
        salt_bytes = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except ValueError:
        return False

    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_bytes,
        n=16384,
        r=8,
        p=1,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)


def auth_needs_setup() -> bool:
    """Returns True only if no env password/hash and no saved DB hash exist."""
    settings = get_settings()
    if settings.app_password or settings.app_password_hash:
        return False
    return get_app_setting(_PASSWORD_HASH_SETTING_KEY) is None


def setup_initial_password(password: str) -> None:
    if not auth_needs_setup():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace password is already configured.",
        )
    if len(password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 8 characters long.",
        )
    hashed = _hash_password_scrypt(password)
    inserted = set_app_setting_if_absent(_PASSWORD_HASH_SETTING_KEY, hashed)
    if not inserted:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace password is already configured.",
        )


def verify_app_password(password: str) -> bool:
    if not password:
        return False

    settings = get_settings()

    # 1. Explicit env TEAMMAIL_APP_PASSWORD overrides any fallback hash
    if settings.app_password:
        candidate_digest = hashlib.sha256(password.encode("utf-8")).digest()
        expected_digest = hashlib.sha256(settings.app_password.encode("utf-8")).digest()
        return hmac.compare_digest(candidate_digest, expected_digest)

    # 2. Explicit env TEAMMAIL_PASSWORD_HASH (scrypt salt$hex)
    if settings.app_password_hash:
        return _verify_scrypt_hash(password, settings.app_password_hash)

    # 3. First-run claimed hash stored in SQLite
    stored_hash = get_app_setting(_PASSWORD_HASH_SETTING_KEY)
    if stored_hash:
        return _verify_scrypt_hash(password, stored_hash)

    return False


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def create_access_token(subject: str) -> tuple[str, int]:
    settings = get_settings()
    now = int(time.time())
    payload = {
        "sub": subject,
        "iat": now,
        "exp": now + _TOKEN_TTL_SECONDS,
        "jti": secrets.token_hex(8),
    }
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(settings.auth_secret, payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = _b64url_encode(sig)
    return f"{payload_b64}.{sig_b64}", _TOKEN_TTL_SECONDS


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        payload_b64, sig_b64 = token.split(".", 1)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc

    expected_sig = hmac.new(
        settings.auth_secret, payload_b64.encode("ascii"), hashlib.sha256
    ).digest()
    try:
        provided_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed authentication token.",
        ) from exc

    if not hmac.compare_digest(expected_sig, provided_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication signature.",
        )

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Corrupt authentication payload.",
        ) from exc

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    return payload


def require_auth(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> dict[str, Any]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer token.",
        )
    return decode_access_token(credentials.credentials)

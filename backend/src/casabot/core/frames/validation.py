"""Validates raw blocks against the agentFrame message contract (docs/agentFrameTechSpec.md §5)."""

from collections.abc import Callable, Mapping
from datetime import datetime
from typing import Any
from urllib.parse import urlparse

from casabot.core.results import ValidationError

from .entities import BLOCK_TYPES, TEXT_MAX, TITLE_MAX, TYPE_ALIASES, FrameBlock

# Type-specific fields: name → kind. "url" fields must be absolute http(s) URLs.
_FIELDS: dict[str, dict[str, str]] = {
    "markdown": {"text": "text", "speak": "bool"},
    "image": {"url": "url", "alt": "str", "caption": "str"},
    "video": {"url": "url", "start": "seconds", "autoplay": "bool", "announce": "str"},
    "audio": {"url": "url", "artist": "str"},
    "podcast": {"url": "url", "show": "str", "episode": "str", "artworkUrl": "url",
                "description": "text", "publishedAt": "str"},
}
_REQUIRED = {"markdown": "text", "image": "url", "video": "url", "audio": "url", "podcast": "url"}


def parse_block(raw: Any, now: datetime, new_id: Callable[[], str],
                prefix: str = "") -> tuple[FrameBlock | None, list[ValidationError]]:
    """Return a FrameBlock, or the validation errors. Unknown extra fields are dropped."""
    if not isinstance(raw, Mapping):
        return None, [ValidationError(prefix.rstrip(".") or "block", "Must be a JSON object.")]
    errors: list[ValidationError] = []

    def err(name: str, message: str) -> None:
        errors.append(ValidationError(f"{prefix}{name}", message))

    raw_type = raw.get("type")
    block_type = raw_type.strip().lower() if isinstance(raw_type, str) else ""
    if not block_type:
        err("type", "Is required.")
        return None, errors
    if block_type not in BLOCK_TYPES and block_type not in TYPE_ALIASES:
        err("type", f"Must be one of {', '.join(BLOCK_TYPES + tuple(TYPE_ALIASES))}.")
        return None, errors
    kind = TYPE_ALIASES.get(block_type, block_type)

    block_id = _str(raw.get("id"))
    if raw.get("id") is not None and not isinstance(raw.get("id"), (str, int)):
        err("id", "Must be a string.")
    title = _str(raw.get("title"))
    if title and len(title) > TITLE_MAX:
        title = title[:TITLE_MAX]

    created_at = now
    if raw.get("createdAt") is not None:
        try:
            created_at = datetime.fromisoformat(str(raw["createdAt"]))
        except ValueError:
            err("createdAt", "Must be an ISO-8601 date-time.")

    fields: dict[str, Any] = {}
    for name, field_kind in _FIELDS[kind].items():
        value = raw.get(name)
        if value is None or value == "":
            continue
        parsed, message = _parse_field(field_kind, value, allow_data_image=(kind == "image" and name == "url"))
        if message:
            err(name, message)
        else:
            fields[name] = parsed
    required = _REQUIRED[kind]
    if required not in fields and not any(e.field == f"{prefix}{required}" for e in errors):
        err(required, "Is required.")

    if errors:
        return None, errors
    return FrameBlock(block_id or new_id(), block_type, created_at, title, fields), []


def _str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _parse_field(kind: str, value: Any, allow_data_image: bool) -> tuple[Any, str | None]:
    if kind == "bool":
        return (value, None) if isinstance(value, bool) else (None, "Must be true or false.")
    if kind == "seconds":
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
            return None, "Must be a number of seconds (0 or more)."
        return value, None
    if not isinstance(value, str):
        return None, "Must be a string."
    text = value.strip()
    if kind == "text":
        return text[:TEXT_MAX], None
    if kind == "url":
        return (text, None) if _is_allowed_url(text, allow_data_image) else (
            None, "Must be an absolute http or https URL.")
    return text, None


def _is_allowed_url(url: str, allow_data_image: bool) -> bool:
    if allow_data_image and url.lower().startswith("data:image/"):
        return True
    parsed = urlparse(url)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)

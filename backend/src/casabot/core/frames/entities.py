"""agentFrame blocks: the JSON messages pushed to frame viewers (docs/agentFrameTechSpec.md §5)."""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

BLOCK_TYPES = ("markdown", "image", "video", "audio", "podcast")
TYPE_ALIASES = {"youtube": "video", "vimeo": "video"}
TITLE_MAX = 200
TEXT_MAX = 100_000


@dataclass(frozen=True)
class FrameBlock:
    """A validated block. `fields` holds the type-specific fields (text, url, caption, …)."""

    id: str
    type: str
    created_at: datetime
    title: str | None = None
    fields: dict[str, Any] = field(default_factory=dict)

    def to_message(self) -> dict[str, Any]:
        """The wire format: one JSON object per WebSocket text message."""
        message: dict[str, Any] = {"id": self.id, "type": self.type}
        if self.title:
            message["title"] = self.title
        message["createdAt"] = self.created_at.isoformat()
        message.update(self.fields)
        return message


@dataclass(frozen=True)
class PublishedFrame:
    block: FrameBlock
    clients: int  # how many viewers it was sent to

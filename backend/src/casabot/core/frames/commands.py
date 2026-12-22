from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ShowFrame:
    """Push one block (raw JSON object, as in the message contract) to every connected viewer."""

    block: Mapping[str, Any]


@dataclass(frozen=True)
class ShowFrames:
    """Push several blocks in order. Validated all-or-nothing: if any block is invalid, none is sent."""

    blocks: list[Mapping[str, Any]]

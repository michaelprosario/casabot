from typing import Any, Protocol


class FramePublisher(Protocol):
    async def publish(self, message: dict[str, Any]) -> int:
        """Send one JSON message to every connected viewer. Returns how many received it."""
        ...

    def client_count(self) -> int: ...

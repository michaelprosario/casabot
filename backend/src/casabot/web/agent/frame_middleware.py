"""Mirrors each final assistant reply to agentFrame viewers as a markdown frame.

Runs once per turn, after the agent finishes, so every answer (weather, todos, chat) shows up on the
screen without the model having to call `show_frame`. `show_frame` stays for images, video and audio.
A turn that started playing something is not mirrored: the reply frame would replace the player.
Never raises: a frame problem must not break the chat reply.
"""

import logging
from typing import Any

from langchain.agents.middleware import AgentMiddleware
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage

from casabot.core.frames.commands import ShowFrame
from casabot.core.frames.service import FrameService

log = logging.getLogger(__name__)
TITLE_MAX = 80
PLAYING = "playing"  # tool artifact key: this tool call started playback on the screen


class ReplyToFrameMiddleware(AgentMiddleware):
    def __init__(self, frame_service: FrameService):
        super().__init__()
        self._frames = frame_service

    async def aafter_agent(self, state: Any, runtime: Any) -> dict[str, Any] | None:
        block = reply_block(state.get("messages", []))
        if block is None:
            return None
        try:
            result = await self._frames.show(ShowFrame(block))
            if not result.success:
                log.warning("Reply not mirrored to agentFrame: %s", result.message)
        except Exception:  # never break the chat because of the screen
            log.exception("Reply not mirrored to agentFrame")
        return None


def reply_block(messages: list[BaseMessage]) -> dict[str, Any] | None:
    """The markdown block for the turn's final reply, titled with the user's question.

    None if there is no reply, or if the turn started playback.
    """
    if not messages or _started_playback(messages):
        return None
    last = messages[-1]
    if not isinstance(last, AIMessage) or last.tool_calls:
        return None
    text = last.text.strip()
    if not text:
        return None
    block: dict[str, Any] = {"type": "markdown", "text": text}
    question = next((m for m in reversed(messages) if isinstance(m, HumanMessage)), None)
    if question is not None:
        title = " ".join(question.text.split())
        if title:
            block["title"] = title if len(title) <= TITLE_MAX else title[: TITLE_MAX - 1] + "…"
    return block


def _started_playback(messages: list[BaseMessage]) -> bool:
    """True if a tool call since the user's last message started playing media."""
    for message in reversed(messages):
        if isinstance(message, HumanMessage):
            return False
        if isinstance(message, ToolMessage) and isinstance(message.artifact, dict) and message.artifact.get(PLAYING):
            return True
    return False

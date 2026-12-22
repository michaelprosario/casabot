"""agentFrame use cases: validate blocks and push them to connected frame viewers."""

from collections.abc import Callable

from casabot.core.common.ports import Clock
from casabot.core.results import AppResult, ValidationError

from .commands import ShowFrame, ShowFrames
from .entities import FrameBlock, PublishedFrame
from .ports import FramePublisher
from .validation import parse_block

__all__ = ["FrameService", "ShowFrame", "ShowFrames"]


class FrameService:
    def __init__(self, publisher: FramePublisher, clock: Clock, ids: Callable[[], str]):
        self._publisher = publisher
        self._clock = clock
        self._ids = ids

    async def show(self, cmd: ShowFrame) -> AppResult[PublishedFrame]:
        block, errors = parse_block(cmd.block, self._clock.now(), self._ids)
        if errors:
            return AppResult.invalid(errors, "The frame is not a valid block.")
        return AppResult.ok(*await self._publish(block))

    async def show_many(self, cmd: ShowFrames) -> AppResult[list[PublishedFrame]]:
        if not cmd.blocks:
            return AppResult.invalid([ValidationError("blocks", "Give at least one block.")])
        now = self._clock.now()
        blocks: list[FrameBlock] = []
        errors: list[ValidationError] = []
        for i, raw in enumerate(cmd.blocks):
            block, block_errors = parse_block(raw, now, self._ids, prefix=f"[{i}].")
            errors += block_errors
            if block:
                blocks.append(block)
        if errors:
            return AppResult.invalid(errors, "Some frames are not valid blocks; none were sent.")
        published = [(await self._publish(b))[0] for b in blocks]
        clients = published[-1].clients
        return AppResult.ok(published, _message(len(published), clients))

    def viewer_count(self) -> int:
        return self._publisher.client_count()

    async def _publish(self, block: FrameBlock) -> tuple[PublishedFrame, str]:
        clients = await self._publisher.publish(block.to_message())
        return PublishedFrame(block, clients), _message(1, clients)


def _message(frames: int, clients: int) -> str:
    what = "Frame" if frames == 1 else f"{frames} frames"
    if clients == 0:
        return f"{what} not shown: no frame viewer is connected."
    return f"{what} shown on {clients} viewer{'s' if clients != 1 else ''}."

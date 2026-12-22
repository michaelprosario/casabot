"""In-process WebSocket hub: implements Core's FramePublisher by broadcasting to connected viewers.

Each viewer is remembered with the event loop it was accepted on, so a publish from a different
loop or thread (e.g. an agent run) is handed to the right loop instead of touching the socket directly.
Single process only: with several server workers, push frames through `POST /frames` on the worker
the viewers are connected to.
"""

import asyncio
import json
import logging
from typing import Any

from starlette.websockets import WebSocket

log = logging.getLogger(__name__)
SEND_TIMEOUT_S = 5.0


class WebSocketFrameHub:
    def __init__(self) -> None:
        self._clients: dict[WebSocket, asyncio.AbstractEventLoop] = {}

    def register(self, ws: WebSocket) -> None:
        self._clients[ws] = asyncio.get_running_loop()

    def unregister(self, ws: WebSocket) -> None:
        self._clients.pop(ws, None)

    def client_count(self) -> int:
        return len(self._clients)

    async def publish(self, message: dict[str, Any]) -> int:
        text = json.dumps(message, ensure_ascii=False)
        clients = list(self._clients.items())
        results = await asyncio.gather(*(self._send(ws, loop, text) for ws, loop in clients))
        return sum(results)

    async def _send(self, ws: WebSocket, loop: asyncio.AbstractEventLoop, text: str) -> bool:
        try:
            send = asyncio.wait_for(ws.send_text(text), SEND_TIMEOUT_S)
            if loop is asyncio.get_running_loop():
                await send
            else:
                await asyncio.wrap_future(asyncio.run_coroutine_threadsafe(send, loop))
            return True
        except Exception as exc:  # noqa: BLE001 — a dead or slow viewer must not break the broadcast
            log.info("Dropping frame viewer after failed send: %s", exc)
            self.unregister(ws)
            return False

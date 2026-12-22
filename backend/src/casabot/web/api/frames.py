"""agentFrame routes: viewers connect to `ws /frames`; agents and scripts push with `POST /frames`."""

import re
from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, WebSocket, WebSocketDisconnect, status
from fastapi.responses import JSONResponse

from casabot.core.frames.commands import ShowFrame, ShowFrames
from casabot.core.frames.service import FrameService
from casabot.infra.container import get_container
from casabot.infra.websocket_frame_hub import WebSocketFrameHub
from casabot.web.api.http import to_http

router = APIRouter(prefix="/frames", tags=["frames"])


def get_frame_service() -> FrameService:
    return get_container().frame_service


def get_frame_hub() -> WebSocketFrameHub:
    return get_container().frame_hub


def get_origin_policy() -> "OriginPolicy":
    settings = get_container().settings
    return OriginPolicy(settings.frames_allowed_origins, settings.frames_allowed_origin_regex)


class OriginPolicy:
    def __init__(self, origins: list[str], pattern: str = ""):
        self._origins = set(origins)
        self._regex = re.compile(pattern) if pattern else None

    def allows(self, origin: str | None) -> bool:
        if origin is None:  # not a browser
            return True
        return origin in self._origins or bool(self._regex and self._regex.fullmatch(origin))


FrameServiceDep = Annotated[FrameService, Depends(get_frame_service)]


@router.websocket("")
async def frames_socket(ws: WebSocket, hub: Annotated[WebSocketFrameHub, Depends(get_frame_hub)],
                        policy: Annotated[OriginPolicy, Depends(get_origin_policy)]):
    """One JSON block per text message, server → viewer only. Nothing is replayed on connect."""
    if not policy.allows(ws.headers.get("origin")):
        await ws.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    await ws.accept()
    hub.register(ws)
    try:
        while True:  # the protocol has no client → server messages; read only to notice the close
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        hub.unregister(ws)


@router.post("", status_code=202)
async def push_frames(svc: FrameServiceDep, body: Annotated[Any, Body()]):
    """Body = one block or an array of blocks. Validated, then broadcast to every viewer."""
    if isinstance(body, list):
        result = await svc.show_many(ShowFrames(body))
        return to_http(result, lambda frames: _accepted(
            [f.block.id for f in frames], frames[-1].clients, result.message))
    if not isinstance(body, dict):
        return JSONResponse(status_code=422, content={
            "message": "The body must be a block object or an array of blocks.", "errors": []})
    result = await svc.show(ShowFrame(body))
    return to_http(result, lambda f: _accepted([f.block.id], f.clients, result.message))


@router.get("/health")
async def frames_health(svc: FrameServiceDep):
    return {"clients": svc.viewer_count()}


def _accepted(ids: list[str], clients: int, message: str) -> dict[str, Any]:
    return {"ids": ids, "clients": clients, "message": message}

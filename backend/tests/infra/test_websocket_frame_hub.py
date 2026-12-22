import asyncio
import json
import threading

from casabot.infra.websocket_frame_hub import WebSocketFrameHub


class FakeSocket:
    def __init__(self, fail: bool = False):
        self.fail = fail
        self.texts: list[str] = []

    async def send_text(self, text: str) -> None:
        if self.fail:
            raise RuntimeError("closed")
        self.texts.append(text)


async def test_broadcasts_to_all_and_drops_dead_viewers():
    hub = WebSocketFrameHub()
    good, dead = FakeSocket(), FakeSocket(fail=True)
    hub.register(good)
    hub.register(dead)
    assert await hub.publish({"type": "markdown", "text": "héllo"}) == 1
    assert json.loads(good.texts[0]) == {"type": "markdown", "text": "héllo"}
    assert hub.client_count() == 1


async def test_publish_from_another_event_loop_uses_the_viewer_loop():
    hub = WebSocketFrameHub()
    sock = FakeSocket()
    hub.register(sock)  # registered on this test's loop
    result: list[int] = []
    thread = threading.Thread(target=lambda: result.append(asyncio.run(hub.publish({"type": "x"}))))
    thread.start()
    while thread.is_alive():
        await asyncio.sleep(0.01)  # keep this loop free to run the send
    assert result == [1] and len(sock.texts) == 1

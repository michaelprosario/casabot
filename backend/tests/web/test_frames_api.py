import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from casabot.core.frames.service import FrameService
from casabot.infra.settings import Settings
from casabot.infra.websocket_frame_hub import WebSocketFrameHub
from casabot.web.api.app import create_app
from casabot.web.api.frames import OriginPolicy, get_frame_hub, get_frame_service, get_origin_policy
from tests.fakes import FixedClock, sequential_ids


@pytest.fixture
def client(tmp_path):
    app = create_app(ui_dir=tmp_path / "no-ui")
    hub = WebSocketFrameHub()
    svc = FrameService(hub, FixedClock(), sequential_ids())
    app.dependency_overrides[get_frame_hub] = lambda: hub
    app.dependency_overrides[get_frame_service] = lambda: svc
    app.dependency_overrides[get_origin_policy] = lambda: OriginPolicy(
        [], Settings(_env_file=None).frames_allowed_origin_regex)
    return TestClient(app)


def test_post_broadcasts_to_connected_viewer(client):
    with client.websocket_connect("/frames") as ws:
        assert client.get("/frames/health").json() == {"clients": 1}
        resp = client.post("/frames", json={"type": "markdown", "text": "Hello from curl"})
        assert resp.status_code == 202
        assert resp.json() == {"ids": ["id-1"], "clients": 1, "message": "Frame shown on 1 viewer."}
        assert ws.receive_json() == {"id": "id-1", "type": "markdown",
                                     "createdAt": "2026-12-20T09:00:00+00:00", "text": "Hello from curl"}


def test_post_array_sends_each_block_as_its_own_message(client):
    with client.websocket_connect("/frames") as ws:
        resp = client.post("/frames", json=[{"type": "markdown", "text": "a"},
                                            {"type": "video", "url": "https://vimeo.com/1"}])
        assert resp.status_code == 202 and resp.json()["ids"] == ["id-1", "id-2"]
        assert ws.receive_json()["text"] == "a"
        assert ws.receive_json()["url"] == "https://vimeo.com/1"


def test_post_without_viewers_reports_zero_clients(client):
    resp = client.post("/frames", json={"type": "markdown", "text": "hi"})
    assert resp.status_code == 202 and resp.json()["clients"] == 0


def test_invalid_post_is_422_with_field_errors(client):
    resp = client.post("/frames", json={"type": "image", "url": "javascript:alert(1)"})
    assert resp.status_code == 422
    assert resp.json()["errors"][0]["field"] == "url"
    assert client.post("/frames", json="just text").status_code == 422


def test_viewer_disconnect_is_unregistered(client):
    with client.websocket_connect("/frames"):
        pass
    assert client.get("/frames/health").json() == {"clients": 0}


def test_allowed_origin_connects_and_unknown_origin_is_refused(client):
    with client.websocket_connect("/frames", headers={"origin": "http://localhost:4300"}):
        pass
    with (pytest.raises(WebSocketDisconnect) as exc,
          client.websocket_connect("/frames", headers={"origin": "https://evil.example"})):
        pass
    assert exc.value.code == 1008


@pytest.mark.parametrize(("origin", "allowed"), [
    (None, True),
    ("http://localhost:4300", True),
    ("http://127.0.0.1:2024", True),
    ("https://special-capybara-5vg4jqxx5hqj5-4300.app.github.dev", True),
    ("https://evil.example", False),
    ("https://evil.app.github.dev.example.com", False),
    ("http://localhost.evil.com", False),
])
def test_default_origin_policy(origin, allowed):
    assert OriginPolicy([], Settings(_env_file=None).frames_allowed_origin_regex).allows(origin) is allowed

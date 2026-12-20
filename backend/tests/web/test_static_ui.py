import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from casabot.web.api.static_ui import mount_static_ui


@pytest.fixture
def ui_dir(tmp_path):
    d = tmp_path / "app"
    d.mkdir()
    (d / "index.html").write_text("<html><base href='/app/'>CasaBot</html>")
    (d / "main-ABC123.js").write_text("console.log('hi')")
    (d / "favicon.ico").write_bytes(b"ico")
    return d


@pytest.fixture
def client(ui_dir):
    app = FastAPI()

    @app.get("/todos")
    def todos():
        return ["api"]

    assert mount_static_ui(app, ui_dir)
    return TestClient(app, follow_redirects=False)


def test_root_redirects_to_app(client):
    response = client.get("/")
    assert response.status_code == 307
    assert response.headers["location"] == "/app/"


def test_app_without_slash_redirects(client):
    assert client.get("/app").headers["location"] == "/app/"


def test_index_is_not_cached(client):
    response = client.get("/app/")
    assert response.status_code == 200
    assert "CasaBot" in response.text
    assert response.headers["cache-control"] == "no-cache"


def test_hashed_bundle_is_immutable(client):
    response = client.get("/app/main-ABC123.js")
    assert response.status_code == 200
    assert "immutable" in response.headers["cache-control"]


def test_plain_file_served_without_immutable(client):
    response = client.get("/app/favicon.ico")
    assert response.status_code == 200
    assert "immutable" not in response.headers.get("cache-control", "")


def test_deep_link_falls_back_to_index(client):
    response = client.get("/app/todos/123")
    assert response.status_code == 200
    assert "CasaBot" in response.text
    assert response.headers["cache-control"] == "no-cache"


def test_api_routes_are_not_shadowed(client):
    assert client.get("/todos").json() == ["api"]
    # Paths outside /app are not handled by the static UI at all (Agent Server built-ins live there).
    assert client.get("/threads").status_code == 404


def test_missing_build_serves_apis_only(tmp_path):
    app = FastAPI()
    assert not mount_static_ui(app, tmp_path / "nothing")
    assert TestClient(app).get("/").status_code == 404

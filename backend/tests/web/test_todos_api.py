import pytest
from fastapi.testclient import TestClient

from casabot.core.todos.service import TodoService
from casabot.web.api.app import create_app
from casabot.web.api.todos import get_todo_service
from tests.fakes import FakeTodoRepository, FixedClock, sequential_ids


@pytest.fixture
def client(tmp_path):
    app = create_app(ui_dir=tmp_path / "no-ui")  # no UI build → APIs only
    svc = TodoService(FakeTodoRepository(), FixedClock(), sequential_ids())
    app.dependency_overrides[get_todo_service] = lambda: svc
    return TestClient(app)


def test_crud_flow(client):
    created = client.post("/todos", json={"title": "Buy milk", "dueDate": "2026-12-24"})
    assert created.status_code == 201
    body = created.json()
    assert body["id"] == "id-1"
    assert body["title"] == "Buy milk"
    assert body["dueDate"] == "2026-12-24"
    assert body["status"] == "open"
    assert body["source"] == "ui"
    assert {"createdAt", "updatedAt", "notes"} <= body.keys()

    assert client.get("/todos/id-1").json()["title"] == "Buy milk"

    patched = client.patch("/todos/id-1", json={"status": "done"})
    assert patched.status_code == 200 and patched.json()["status"] == "done"

    assert client.get("/todos", params={"status": "open"}).json() == []
    assert len(client.get("/todos", params={"status": "done"}).json()) == 1
    assert len(client.get("/todos").json()) == 1

    assert client.delete("/todos/id-1").status_code == 204
    assert client.get("/todos/id-1").status_code == 404


def test_validation_problem(client):
    response = client.post("/todos", json={"title": "   "})

    assert response.status_code == 422
    assert response.json()["errors"] == [{"field": "title", "message": "Title is required."}]


def test_past_due_date_uses_camel_case_field(client):
    response = client.post("/todos", json={"title": "Pay rent", "dueDate": "2020-01-01"})

    assert response.status_code == 422
    assert response.json()["errors"][0]["field"] == "dueDate"


def test_not_found(client):
    assert client.patch("/todos/missing", json={"status": "done"}).status_code == 404
    assert client.delete("/todos/missing").status_code == 404

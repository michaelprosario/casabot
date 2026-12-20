"""Run with MongoDB available: `uv run pytest -m integration` (MONGODB_URI, default localhost)."""

import os
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest

from casabot.core.todos.entities import Todo, TodoSource, TodoStatus
from casabot.infra.mongo_todo_repository import MongoTodoRepository

pytestmark = pytest.mark.integration


@pytest.fixture
def repo():
    return MongoTodoRepository(os.environ.get("MONGODB_URI", "mongodb://localhost:27017"),
                               f"casabot_test_{uuid.uuid4().hex[:8]}")


def make(household: str, title: str, created: datetime, **kw) -> Todo:
    return Todo(uuid.uuid4().hex, household, title, kw.get("notes"), kw.get("due_date"),
                kw.get("status", TodoStatus.OPEN), TodoSource.UI, created, created)


async def test_round_trip(repo):
    household = uuid.uuid4().hex
    now = datetime.now(UTC).replace(microsecond=0)
    first = await repo.add(make(household, "First", now, due_date=date(2027, 1, 1), notes="n"))
    second = await repo.add(make(household, "Second", now + timedelta(seconds=1)))

    fetched = await repo.get(household, first.id)
    assert fetched.title == "First" and fetched.due_date == date(2027, 1, 1) and fetched.notes == "n"
    assert fetched.created_at == now

    assert [t.title for t in await repo.list(household, None)] == ["Second", "First"]

    second.status = TodoStatus.DONE
    await repo.update(second)
    assert [t.title for t in await repo.list(household, TodoStatus.OPEN)] == ["First"]

    assert await repo.delete(household, first.id)
    assert not await repo.delete(household, first.id)
    assert await repo.get("someone-else", second.id) is None

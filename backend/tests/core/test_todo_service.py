from datetime import date, timedelta

import pytest

from casabot.core.todos.commands import AddTodo, DeleteTodo, UpdateTodoStatus
from casabot.core.todos.entities import TodoSource, TodoStatus
from casabot.core.todos.queries import GetTodo, ListTodos
from casabot.core.todos.service import TodoService
from tests.fakes import FakeTodoRepository, FixedClock, sequential_ids

H = "default"


@pytest.fixture
def clock():
    return FixedClock()


@pytest.fixture
def repo():
    return FakeTodoRepository()


@pytest.fixture
def svc(repo, clock):
    return TodoService(repo, clock, sequential_ids())


async def test_add_creates_open_todo_and_trims_title(svc, repo):
    result = await svc.add(AddTodo(H, "  Buy milk  ", source=TodoSource.AGENT))

    assert result.success
    assert result.value.title == "Buy milk"
    assert result.value.status == TodoStatus.OPEN
    assert result.value.source == TodoSource.AGENT
    assert "Buy milk" in result.message
    assert repo.items["id-1"].title == "Buy milk"


@pytest.mark.parametrize("title", ["", "   ", None])
async def test_add_requires_title(svc, repo, title):
    result = await svc.add(AddTodo(H, title))

    assert not result.success
    assert [e.field for e in result.errors] == ["title"]
    assert repo.items == {}


async def test_add_rejects_long_title_and_notes(svc):
    result = await svc.add(AddTodo(H, "x" * 201, notes="n" * 2001))

    assert {e.field for e in result.errors} == {"title", "notes"}


async def test_add_rejects_past_due_date_but_allows_today(svc, clock):
    today = clock.now().date()

    past = await svc.add(AddTodo(H, "Pay bill", due_date=today - timedelta(days=1)))
    same_day = await svc.add(AddTodo(H, "Pay bill", due_date=today))

    assert [e.field for e in past.errors] == ["due_date"]
    assert same_day.success


async def test_list_filters_by_status_newest_first(svc, clock):
    await svc.add(AddTodo(H, "First"))
    clock.current += timedelta(minutes=1)
    await svc.add(AddTodo(H, "Second"))
    await svc.set_status(UpdateTodoStatus(H, "id-1", TodoStatus.DONE))

    all_items = await svc.list(ListTodos(H))
    open_items = await svc.list(ListTodos(H, TodoStatus.OPEN))

    assert [t.title for t in all_items.value] == ["Second", "First"]
    assert [t.title for t in open_items.value] == ["Second"]


async def test_list_is_scoped_to_household(svc):
    await svc.add(AddTodo("other", "Not mine"))

    assert (await svc.list(ListTodos(H))).value == []


async def test_get_missing_returns_not_found(svc):
    result = await svc.get(GetTodo(H, "nope"))

    assert not result.success and result.not_found


async def test_set_status_updates_timestamp(svc, clock):
    await svc.add(AddTodo(H, "Walk dog"))
    clock.current += timedelta(hours=1)

    result = await svc.set_status(UpdateTodoStatus(H, "id-1", TodoStatus.DONE))

    assert result.value.status == TodoStatus.DONE
    assert result.value.updated_at == clock.current


async def test_set_status_on_missing_todo(svc):
    result = await svc.set_status(UpdateTodoStatus(H, "nope", TodoStatus.DONE))

    assert result.not_found


async def test_delete(svc, repo):
    await svc.add(AddTodo(H, "Trash"))

    assert (await svc.delete(DeleteTodo(H, "id-1"))).success
    assert repo.items == {}
    assert (await svc.delete(DeleteTodo(H, "id-1"))).not_found


async def test_add_accepts_future_due_date(svc):
    result = await svc.add(AddTodo(H, "Dentist", due_date=date(2027, 1, 5)))

    assert result.value.due_date == date(2027, 1, 5)

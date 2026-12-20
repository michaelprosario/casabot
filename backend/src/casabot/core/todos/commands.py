"""Commands change todo state."""

from dataclasses import dataclass
from datetime import date

from .entities import TodoSource, TodoStatus


@dataclass(frozen=True)
class AddTodo:
    household_id: str
    title: str
    notes: str | None = None
    due_date: date | None = None
    source: TodoSource = TodoSource.UI


@dataclass(frozen=True)
class UpdateTodoStatus:
    household_id: str
    todo_id: str
    status: TodoStatus


@dataclass(frozen=True)
class DeleteTodo:
    household_id: str
    todo_id: str

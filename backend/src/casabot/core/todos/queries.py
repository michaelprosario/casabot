"""Queries read todo state."""

from dataclasses import dataclass

from .entities import TodoStatus


@dataclass(frozen=True)
class ListTodos:
    household_id: str
    status: TodoStatus | None = None  # None = all


@dataclass(frozen=True)
class GetTodo:
    household_id: str
    todo_id: str

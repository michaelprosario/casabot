"""Todo use cases. All household-todo business rules live here."""

from collections.abc import Callable
from dataclasses import replace

from casabot.core.common.ports import Clock
from casabot.core.results import AppResult, ValidationError

from .commands import AddTodo, DeleteTodo, UpdateTodoStatus
from .entities import Todo, TodoStatus
from .ports import TodoRepository
from .queries import GetTodo, ListTodos


class TodoService:
    MAX_TITLE = 200
    MAX_NOTES = 2000

    def __init__(self, repo: TodoRepository, clock: Clock, ids: Callable[[], str]):
        self._repo = repo
        self._clock = clock
        self._ids = ids

    async def add(self, cmd: AddTodo) -> AppResult[Todo]:
        errors: list[ValidationError] = []
        title = (cmd.title or "").strip()
        notes = (cmd.notes or "").strip() or None

        if not title:
            errors.append(ValidationError("title", "Title is required."))
        elif len(title) > self.MAX_TITLE:
            errors.append(ValidationError("title", f"Title must be at most {self.MAX_TITLE} characters."))
        if notes and len(notes) > self.MAX_NOTES:
            errors.append(ValidationError("notes", f"Notes must be at most {self.MAX_NOTES} characters."))
        if cmd.due_date and cmd.due_date < self._clock.now().date():
            errors.append(ValidationError("due_date", "Due date cannot be in the past."))
        if errors:
            return AppResult.invalid(errors)

        now = self._clock.now()
        todo = Todo(
            id=self._ids(),
            household_id=cmd.household_id,
            title=title,
            notes=notes,
            due_date=cmd.due_date,
            status=TodoStatus.OPEN,
            source=cmd.source,
            created_at=now,
            updated_at=now,
        )
        saved = await self._repo.add(todo)
        return AppResult.ok(saved, f"Added “{title}” to the household todo list.")

    async def list(self, q: ListTodos) -> AppResult[list[Todo]]:
        todos = await self._repo.list(q.household_id, q.status)
        return AppResult.ok(todos, f"{len(todos)} item(s).")

    async def get(self, q: GetTodo) -> AppResult[Todo]:
        todo = await self._repo.get(q.household_id, q.todo_id)
        if todo is None:
            return AppResult.missing("Todo not found.")
        return AppResult.ok(todo)

    async def set_status(self, cmd: UpdateTodoStatus) -> AppResult[Todo]:
        todo = await self._repo.get(cmd.household_id, cmd.todo_id)
        if todo is None:
            return AppResult.missing("Todo not found.")
        if todo.status == cmd.status:
            return AppResult.ok(todo, f"“{todo.title}” is already {cmd.status}.")
        updated = await self._repo.update(replace(todo, status=cmd.status, updated_at=self._clock.now()))
        return AppResult.ok(updated, f"Marked “{todo.title}” as {cmd.status}.")

    async def delete(self, cmd: DeleteTodo) -> AppResult[bool]:
        if not await self._repo.delete(cmd.household_id, cmd.todo_id):
            return AppResult.missing("Todo not found.")
        return AppResult.ok(True, "Todo deleted.")

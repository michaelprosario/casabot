from typing import Protocol

from .entities import Todo, TodoStatus


class TodoRepository(Protocol):
    """Persistence for todos. Implemented in Infra."""

    async def add(self, todo: Todo) -> Todo: ...

    async def get(self, household_id: str, todo_id: str) -> Todo | None: ...

    async def list(self, household_id: str, status: TodoStatus | None) -> list[Todo]:
        """Newest first."""
        ...

    async def update(self, todo: Todo) -> Todo: ...

    async def delete(self, household_id: str, todo_id: str) -> bool: ...

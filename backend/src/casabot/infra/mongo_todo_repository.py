"""MongoDB implementation of the Core TodoRepository port."""

import asyncio
from datetime import date
from typing import Any

from pymongo import DESCENDING, AsyncMongoClient
from pymongo.asynchronous.collection import AsyncCollection

from casabot.core.todos.entities import Todo, TodoSource, TodoStatus


class MongoTodoRepository:
    COLLECTION = "todos"

    def __init__(self, uri: str, db_name: str):
        self._uri = uri
        self._db_name = db_name
        # The Agent Server may run graph code on several event loops; an async Mongo
        # client must not be shared across loops, so keep one client per loop.
        self._clients: dict[int, AsyncMongoClient] = {}
        self._indexed: set[int] = set()

    async def _todos(self) -> AsyncCollection:
        loop_id = id(asyncio.get_running_loop())
        client = self._clients.get(loop_id)
        if client is None:
            client = AsyncMongoClient(self._uri, tz_aware=True, serverSelectionTimeoutMS=5000)
            self._clients[loop_id] = client
        collection = client[self._db_name][self.COLLECTION]
        if loop_id not in self._indexed:
            await collection.create_index(
                [("household_id", 1), ("status", 1), ("created_at", DESCENDING)], name="household_status_created"
            )
            self._indexed.add(loop_id)
        return collection

    async def add(self, todo: Todo) -> Todo:
        await (await self._todos()).insert_one(_to_doc(todo))
        return todo

    async def get(self, household_id: str, todo_id: str) -> Todo | None:
        doc = await (await self._todos()).find_one({"_id": todo_id, "household_id": household_id})
        return _from_doc(doc) if doc else None

    async def list(self, household_id: str, status: TodoStatus | None) -> list[Todo]:
        query: dict[str, Any] = {"household_id": household_id}
        if status is not None:
            query["status"] = str(status)
        cursor = (await self._todos()).find(query).sort("created_at", DESCENDING)
        return [_from_doc(doc) async for doc in cursor]

    async def update(self, todo: Todo) -> Todo:
        doc = _to_doc(todo)
        await (await self._todos()).replace_one({"_id": todo.id, "household_id": todo.household_id}, doc)
        return todo

    async def delete(self, household_id: str, todo_id: str) -> bool:
        result = await (await self._todos()).delete_one({"_id": todo_id, "household_id": household_id})
        return result.deleted_count == 1


def _to_doc(todo: Todo) -> dict[str, Any]:
    return {
        "_id": todo.id,
        "household_id": todo.household_id,
        "title": todo.title,
        "notes": todo.notes,
        "due_date": todo.due_date.isoformat() if todo.due_date else None,
        "status": str(todo.status),
        "source": str(todo.source),
        "created_at": todo.created_at,
        "updated_at": todo.updated_at,
    }


def _from_doc(doc: dict[str, Any]) -> Todo:
    return Todo(
        id=doc["_id"],
        household_id=doc["household_id"],
        title=doc["title"],
        notes=doc.get("notes"),
        due_date=date.fromisoformat(doc["due_date"]) if doc.get("due_date") else None,
        status=TodoStatus(doc["status"]),
        source=TodoSource(doc.get("source", "ui")),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )

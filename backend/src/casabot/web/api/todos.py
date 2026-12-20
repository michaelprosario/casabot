"""/todos REST endpoints (Agent Server custom routes)."""

from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from casabot.core.todos.commands import AddTodo, DeleteTodo, UpdateTodoStatus
from casabot.core.todos.entities import Todo, TodoSource, TodoStatus
from casabot.core.todos.queries import GetTodo, ListTodos
from casabot.core.todos.service import TodoService
from casabot.infra.container import get_container
from casabot.web.api.http import to_http

HOUSEHOLD_ID = "default"  # MVP: single household

router = APIRouter(prefix="/todos", tags=["todos"])


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class TodoDto(CamelModel):
    id: str
    title: str
    notes: str | None
    due_date: date | None
    status: Literal["open", "done"]
    source: Literal["ui", "agent"]
    created_at: datetime
    updated_at: datetime

    @staticmethod
    def from_entity(todo: Todo) -> "TodoDto":
        return TodoDto(
            id=todo.id,
            title=todo.title,
            notes=todo.notes,
            due_date=todo.due_date,
            status=todo.status.value,
            source=todo.source.value,
            created_at=todo.created_at,
            updated_at=todo.updated_at,
        )


class AddTodoDto(CamelModel):
    title: str
    notes: str | None = None
    due_date: date | None = None


class UpdateTodoStatusDto(CamelModel):
    status: Literal["open", "done"]


def get_todo_service() -> TodoService:
    return get_container().todo_service


TodoServiceDep = Annotated[TodoService, Depends(get_todo_service)]


@router.get("", response_model=list[TodoDto])
async def list_todos(svc: TodoServiceDep, status: Literal["open", "done"] | None = None):
    result = await svc.list(ListTodos(HOUSEHOLD_ID, TodoStatus(status) if status else None))
    return to_http(result, lambda todos: [TodoDto.from_entity(t) for t in todos])


@router.post("", status_code=201, response_model=TodoDto)
async def add_todo(body: AddTodoDto, svc: TodoServiceDep):
    result = await svc.add(AddTodo(HOUSEHOLD_ID, body.title, body.notes, body.due_date, TodoSource.UI))
    return to_http(result, TodoDto.from_entity)


@router.get("/{todo_id}", response_model=TodoDto)
async def get_todo(todo_id: str, svc: TodoServiceDep):
    return to_http(await svc.get(GetTodo(HOUSEHOLD_ID, todo_id)), TodoDto.from_entity)


@router.patch("/{todo_id}", response_model=TodoDto)
async def update_todo_status(todo_id: str, body: UpdateTodoStatusDto,
                             svc: TodoServiceDep):
    result = await svc.set_status(UpdateTodoStatus(HOUSEHOLD_ID, todo_id, TodoStatus(body.status)))
    return to_http(result, TodoDto.from_entity)


@router.delete("/{todo_id}", status_code=204)
async def delete_todo(todo_id: str, svc: TodoServiceDep):
    result = await svc.delete(DeleteTodo(HOUSEHOLD_ID, todo_id))
    return to_http(result, lambda _: Response(status_code=204))

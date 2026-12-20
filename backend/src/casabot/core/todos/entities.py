from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum


class TodoStatus(StrEnum):
    OPEN = "open"
    DONE = "done"


class TodoSource(StrEnum):
    UI = "ui"
    AGENT = "agent"


@dataclass
class Todo:
    id: str
    household_id: str
    title: str
    notes: str | None
    due_date: date | None
    status: TodoStatus
    source: TodoSource
    created_at: datetime
    updated_at: datetime

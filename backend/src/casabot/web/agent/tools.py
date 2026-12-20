"""LangChain tools: thin adapters from LLM tool calls to Core commands/queries.

No business logic here. Tools always return short plain text and never raise to the model.
"""

from datetime import date
from typing import Any

from langchain.tools import tool

from casabot.core.results import AppResult
from casabot.core.todos.commands import AddTodo
from casabot.core.todos.entities import TodoSource, TodoStatus
from casabot.core.todos.queries import ListTodos
from casabot.core.weather.queries import GetTodaysWeather
from casabot.infra.container import get_container
from casabot.infra.llm import GOOGLE_PROVIDER_PREFIX
from casabot.infra.settings import Settings

HOUSEHOLD_ID = "default"  # MVP: single household. Becomes runtime context once auth exists.


def _errors(result: AppResult) -> str:
    details = "; ".join(f"{e.field}: {e.message}" for e in result.errors)
    return f"ERROR: {result.message}" + (f" ({details})" if details else "")


@tool
async def add_household_todo(title: str, notes: str | None = None, due_date: str | None = None) -> str:
    """Add ONE item to the family's household todo list.

    Use when the user asks to remember, remind, or add a task, chore, or errand.

    Args:
        title: Short description of the task, e.g. "Buy milk".
        notes: Optional extra details.
        due_date: Optional due date in ISO format (YYYY-MM-DD).
    """
    try:
        parsed = date.fromisoformat(due_date) if due_date else None
    except ValueError:
        return "ERROR: due_date must be in YYYY-MM-DD format."
    result = await get_container().todo_service.add(
        AddTodo(HOUSEHOLD_ID, title, notes, parsed, TodoSource.AGENT)
    )
    return result.message if result.success else _errors(result)


@tool
async def list_household_todos(include_done: bool = False) -> str:
    """List items on the family's household todo list.

    Args:
        include_done: When true, also include completed items. Defaults to open items only.
    """
    result = await get_container().todo_service.list(
        ListTodos(HOUSEHOLD_ID, None if include_done else TodoStatus.OPEN)
    )
    if not result.success:
        return _errors(result)
    if not result.value:
        return "The household todo list is empty."
    return "\n".join(
        f"- [{t.status}] {t.title}" + (f" (due {t.due_date.isoformat()})" if t.due_date else "")
        for t in result.value
    )


@tool
async def get_weather_today(location: str | None = None) -> str:
    """Get TODAY's weather forecast.

    Args:
        location: City name such as "Seattle" or "Austin, TX". Omit to use the household's home location.
    """
    result = await get_container().weather_service.today(GetTodaysWeather(location))
    if not result.success:
        return _errors(result)
    w = result.value
    t = w.temp_symbol
    return (
        f"{w.location_name}, {w.date.isoformat()}: {w.summary}. "
        f"Now {w.temp_now}{t}, high {w.temp_high}{t}, low {w.temp_low}{t}, "
        f"chance of precipitation {w.precip_probability_max}%, wind up to {w.wind_max} {w.wind_unit}."
    )


@tool
def get_today_date() -> str:
    """Get today's date and weekday. Use it to work out relative dates like "tomorrow" or "Friday"."""
    now = get_container().clock.now()
    return f"Today is {now:%A}, {now.date().isoformat()}."


ALL_TOOLS = [add_household_todo, list_household_todos, get_weather_today, get_today_date]

# Gemini's built-in Google Search: a provider tool dict, executed server-side by Gemini.
# LangChain passes it straight through to the Gemini API, so no extra dependency is needed.
GOOGLE_SEARCH_TOOL: dict[str, Any] = {"google_search": {}}


def build_tools(settings: Settings) -> list[Any]:
    """The agent's tools: our function tools plus, for Gemini models, built-in Google Search."""
    tools: list[Any] = list(ALL_TOOLS)
    if settings.casabot_google_search and settings.casabot_model.startswith(GOOGLE_PROVIDER_PREFIX):
        tools.append(GOOGLE_SEARCH_TOOL)
    return tools

"""Maps Core AppResult objects to HTTP responses."""

from collections.abc import Callable
from typing import Any

from fastapi.responses import JSONResponse

from casabot.core.results import AppResult


def problem(result: AppResult, status_code: int) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "message": result.message,
            "errors": [{"field": _camel(e.field), "message": e.message} for e in result.errors],
        },
    )


def to_http[T](result: AppResult[T], map_value: Callable[[T], Any] = lambda v: v) -> Any:
    """Return the mapped value on success, or a ProblemDto JSON response on failure."""
    if result.success:
        return map_value(result.value)
    if result.errors:
        return problem(result, 422)
    if result.not_found:
        return problem(result, 404)
    return problem(result, 500)


def _camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(part.title() for part in rest)

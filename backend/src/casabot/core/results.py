"""Uniform result object returned by every Core service."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class ValidationError:
    field: str
    message: str


@dataclass(frozen=True)
class AppResult[T]:
    """Reports success or failure, with a helpful message and validation errors.

    Expected business failures are returned as results, never raised.
    """

    success: bool
    value: T | None = None
    message: str = ""
    errors: list[ValidationError] = field(default_factory=list)
    not_found: bool = False

    @staticmethod
    def ok(value: T, message: str = "") -> "AppResult[T]":
        return AppResult(True, value, message)

    @staticmethod
    def invalid(errors: list[ValidationError], message: str = "Validation failed.") -> "AppResult[T]":
        return AppResult(False, None, message, list(errors))

    @staticmethod
    def missing(message: str) -> "AppResult[T]":
        return AppResult(False, None, message, not_found=True)

    @staticmethod
    def fail(message: str) -> "AppResult[T]":
        return AppResult(False, None, message)

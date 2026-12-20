from datetime import date
from typing import Protocol

from .entities import DailyWeather


class WeatherUnavailableError(Exception):
    """Raised by a provider when the upstream weather service cannot be reached."""


class WeatherProvider(Protocol):
    async def get_daily(self, location: str, day: date, units: str) -> DailyWeather | None:
        """Return the forecast for `day`, or None when the location is unknown.

        Raises WeatherUnavailableError for network/upstream failures.
        """
        ...

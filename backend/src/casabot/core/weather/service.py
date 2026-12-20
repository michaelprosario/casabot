"""Weather use cases."""

from casabot.core.common.ports import Clock
from casabot.core.results import AppResult, ValidationError

from .entities import DailyWeather
from .ports import WeatherProvider, WeatherUnavailableError
from .queries import GetTodaysWeather

__all__ = ["GetTodaysWeather", "WeatherService"]


class WeatherService:
    def __init__(self, provider: WeatherProvider, clock: Clock, home_location: str, units: str):
        self._provider = provider
        self._clock = clock
        self._home = home_location
        self._units = units

    async def today(self, q: GetTodaysWeather) -> AppResult[DailyWeather]:
        location = (q.location or self._home or "").strip()
        if not location:
            return AppResult.invalid(
                [ValidationError("location", "No location given and no HOME_LOCATION configured.")]
            )
        try:
            weather = await self._provider.get_daily(location, self._clock.now().date(), self._units)
        except WeatherUnavailableError as exc:
            return AppResult.fail(f"The weather service is unavailable right now ({exc}).")
        if weather is None:
            return AppResult.missing(f"Couldn't find a place called “{location}”.")
        return AppResult.ok(weather)

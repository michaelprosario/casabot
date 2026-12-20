from dataclasses import dataclass


@dataclass(frozen=True)
class GetTodaysWeather:
    location: str | None = None  # None → configured home location

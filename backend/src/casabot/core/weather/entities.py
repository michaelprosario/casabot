from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class DailyWeather:
    location_name: str
    date: date
    summary: str
    temp_now: float | None
    temp_high: float | None
    temp_low: float | None
    precip_probability_max: int | None
    wind_max: float | None
    units: str  # "fahrenheit" | "celsius"

    @property
    def temp_symbol(self) -> str:
        return "°F" if self.units == "fahrenheit" else "°C"

    @property
    def wind_unit(self) -> str:
        return "mph" if self.units == "fahrenheit" else "km/h"

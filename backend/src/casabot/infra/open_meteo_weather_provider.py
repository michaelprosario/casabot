"""Open-Meteo implementation of the Core WeatherProvider port (free, no API key)."""

from datetime import date

import httpx

from casabot.core.weather.entities import DailyWeather
from casabot.core.weather.ports import WeatherUnavailableError

GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

# WMO weather interpretation codes → short summaries.
WMO_CODES: dict[int, str] = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Freezing fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    56: "Light freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain",
    66: "Light freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Light rain showers", 81: "Rain showers", 82: "Violent rain showers",
    85: "Light snow showers", 86: "Heavy snow showers",
    95: "Thunderstorm", 96: "Thunderstorm with light hail", 99: "Thunderstorm with heavy hail",
}


def describe(code: int | None) -> str:
    if code is None:
        return "Unknown conditions"
    return WMO_CODES.get(int(code), f"Weather code {code}")


class OpenMeteoWeatherProvider:
    def __init__(self, timeout_seconds: float = 5.0, transport: httpx.AsyncBaseTransport | None = None):
        self._timeout = timeout_seconds
        self._transport = transport

    async def get_daily(self, location: str, day: date, units: str) -> DailyWeather | None:
        try:
            async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                place = await self._geocode(client, location)
                if place is None:
                    return None
                forecast = await self._forecast(client, place["latitude"], place["longitude"], day, units)
        except httpx.HTTPError as exc:
            raise WeatherUnavailableError(type(exc).__name__) from exc

        current = forecast.get("current", {})
        daily = forecast.get("daily", {})

        def first(key: str):
            values = daily.get(key) or [None]
            return values[0]

        name_parts = [place.get("name"), place.get("admin1"), place.get("country_code")]
        code = first("weather_code")
        return DailyWeather(
            location_name=", ".join(p for p in name_parts if p),
            date=day,
            summary=describe(code if code is not None else current.get("weather_code")),
            temp_now=current.get("temperature_2m"),
            temp_high=first("temperature_2m_max"),
            temp_low=first("temperature_2m_min"),
            precip_probability_max=first("precipitation_probability_max"),
            wind_max=first("wind_speed_10m_max"),
            units=units,
        )

    async def _geocode(self, client: httpx.AsyncClient, location: str) -> dict | None:
        # Open-Meteo geocoding matches on place name only; "Austin, TX" → search "Austin".
        name = location.split(",")[0].strip()
        response = await client.get(GEOCODE_URL, params={"name": name, "count": 10, "format": "json"})
        response.raise_for_status()
        results = response.json().get("results") or []
        if not results:
            return None
        qualifiers = [q.strip().lower() for q in location.split(",")[1:] if q.strip()]
        for result in results:
            haystack = " ".join(str(result.get(k, "")).lower() for k in ("admin1", "country", "country_code"))
            if all(q in haystack or _state_matches(q, result) for q in qualifiers):
                return result
        return results[0]

    async def _forecast(self, client: httpx.AsyncClient, lat: float, lon: float, day: date, units: str) -> dict:
        params = {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,weather_code",
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,"
                     "precipitation_probability_max,wind_speed_10m_max",
            "timezone": "auto",
            "start_date": day.isoformat(),
            "end_date": day.isoformat(),
            "temperature_unit": units,
            "wind_speed_unit": "mph" if units == "fahrenheit" else "kmh",
        }
        response = await client.get(FORECAST_URL, params=params)
        response.raise_for_status()
        return response.json()


US_STATES = {
    "al": "alabama", "ak": "alaska", "az": "arizona", "ar": "arkansas", "ca": "california",
    "co": "colorado", "ct": "connecticut", "de": "delaware", "fl": "florida", "ga": "georgia",
    "hi": "hawaii", "id": "idaho", "il": "illinois", "in": "indiana", "ia": "iowa", "ks": "kansas",
    "ky": "kentucky", "la": "louisiana", "me": "maine", "md": "maryland", "ma": "massachusetts",
    "mi": "michigan", "mn": "minnesota", "ms": "mississippi", "mo": "missouri", "mt": "montana",
    "ne": "nebraska", "nv": "nevada", "nh": "new hampshire", "nj": "new jersey", "nm": "new mexico",
    "ny": "new york", "nc": "north carolina", "nd": "north dakota", "oh": "ohio", "ok": "oklahoma",
    "or": "oregon", "pa": "pennsylvania", "ri": "rhode island", "sc": "south carolina",
    "sd": "south dakota", "tn": "tennessee", "tx": "texas", "ut": "utah", "vt": "vermont",
    "va": "virginia", "wa": "washington", "wv": "west virginia", "wi": "wisconsin", "wy": "wyoming",
    "dc": "district of columbia",
}


def _state_matches(qualifier: str, result: dict) -> bool:
    state = US_STATES.get(qualifier)
    return bool(state) and str(result.get("admin1", "")).lower() == state

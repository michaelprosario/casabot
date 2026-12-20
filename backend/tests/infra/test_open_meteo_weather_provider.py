from datetime import date

import httpx
import pytest
import respx

from casabot.core.weather.ports import WeatherUnavailableError
from casabot.infra.open_meteo_weather_provider import (
    FORECAST_URL,
    GEOCODE_URL,
    OpenMeteoWeatherProvider,
    describe,
)

DAY = date(2026, 12, 20)
AUSTIN_MN = {"name": "Austin", "latitude": 43.6, "longitude": -92.9, "admin1": "Minnesota",
             "country": "United States", "country_code": "US"}
AUSTIN_TX = {"name": "Austin", "latitude": 30.27, "longitude": -97.74, "admin1": "Texas",
             "country": "United States", "country_code": "US"}
FORECAST = {
    "current": {"temperature_2m": 61.2, "weather_code": 3},
    "daily": {"weather_code": [61], "temperature_2m_max": [66.0], "temperature_2m_min": [50.1],
              "precipitation_probability_max": [80], "wind_speed_10m_max": [12.4]},
}


@respx.mock
async def test_geocodes_with_state_qualifier_and_parses_forecast():
    geo = respx.get(GEOCODE_URL).mock(
        return_value=httpx.Response(200, json={"results": [AUSTIN_MN, AUSTIN_TX]}))
    fc = respx.get(FORECAST_URL).mock(return_value=httpx.Response(200, json=FORECAST))

    weather = await OpenMeteoWeatherProvider().get_daily("Austin, TX", DAY, "fahrenheit")

    assert geo.calls.last.request.url.params["name"] == "Austin"
    params = fc.calls.last.request.url.params
    assert params["latitude"] == "30.27"
    assert params["temperature_unit"] == "fahrenheit"
    assert params["wind_speed_unit"] == "mph"
    assert weather.location_name == "Austin, Texas, US"
    assert weather.summary == "Light rain"
    assert (weather.temp_now, weather.temp_high, weather.temp_low) == (61.2, 66.0, 50.1)
    assert weather.precip_probability_max == 80
    assert weather.temp_symbol == "°F"


@respx.mock
async def test_unknown_location_returns_none():
    respx.get(GEOCODE_URL).mock(return_value=httpx.Response(200, json={}))

    assert await OpenMeteoWeatherProvider().get_daily("Atlantis", DAY, "celsius") is None


@respx.mock
async def test_http_failure_raises_unavailable():
    respx.get(GEOCODE_URL).mock(return_value=httpx.Response(503))

    with pytest.raises(WeatherUnavailableError):
        await OpenMeteoWeatherProvider().get_daily("Austin", DAY, "celsius")


def test_describe_unknown_code():
    assert describe(None) == "Unknown conditions"
    assert describe(42) == "Weather code 42"

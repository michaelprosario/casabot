import pytest

from casabot.core.weather.queries import GetTodaysWeather
from casabot.core.weather.service import WeatherService
from tests.fakes import FakeWeatherProvider, FixedClock


def make(provider=None, home="Austin, TX"):
    provider = provider or FakeWeatherProvider()
    return WeatherService(provider, FixedClock(), home_location=home, units="fahrenheit"), provider


async def test_defaults_to_home_location_and_today():
    svc, provider = make()

    result = await svc.today(GetTodaysWeather())

    assert result.success
    assert result.value.location_name == "Austin, Texas, US"
    assert provider.calls == [("Austin, TX", FixedClock().now().date(), "fahrenheit")]


async def test_uses_requested_location():
    svc, _ = make(FakeWeatherProvider({"seattle": "Seattle, Washington, US"}))

    result = await svc.today(GetTodaysWeather("Seattle"))

    assert result.value.location_name == "Seattle, Washington, US"


@pytest.mark.parametrize("home", ["", "   "])
async def test_no_location_and_no_home_is_invalid(home):
    svc, provider = make(home=home)

    result = await svc.today(GetTodaysWeather())

    assert [e.field for e in result.errors] == ["location"]
    assert provider.calls == []


async def test_unknown_place_is_not_found():
    svc, _ = make()

    result = await svc.today(GetTodaysWeather("Atlantis"))

    assert result.not_found
    assert "Atlantis" in result.message


async def test_provider_outage_is_a_failure_not_an_exception():
    svc, _ = make(FakeWeatherProvider(unavailable=True))

    result = await svc.today(GetTodaysWeather())

    assert not result.success and not result.not_found and not result.errors
    assert "unavailable" in result.message

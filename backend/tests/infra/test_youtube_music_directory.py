import httpx
import pytest
import respx

from casabot.core.music.ports import MusicLookupError
from casabot.infra.youtube_music_directory import YouTubeMusicDirectory
from casabot.infra.youtube_pages import PLAYLISTS_ONLY, SEARCH_URL
from tests.infra.test_youtube_podcast_directory import lockup, page


async def find(artist):
    return [p.url.split("list=")[1] for p in await YouTubeMusicDirectory().find_playlists(artist)]


@respx.mock
async def test_keeps_youtubes_order_and_skips_what_is_not_a_playlist_by_the_artist():
    search = respx.get(SEARCH_URL).mock(return_value=page(
        lockup("VIDEO", "video", "Sting - Fragile", "Sting"),
        lockup("PLAYLIST", "RDmix", "Mix - Sting", "YouTube"),
        lockup("PLAYLIST", "PLother", "80s Greatest Hits", "Someone"),
        lockup("PLAYLIST", "PLkaraoke", "Sting Karaoke", "Someone"),
        lockup("PLAYLIST", "PLbest", "Best of STING", "clairelun1337", "Playlist"),
        lockup("PLAYLIST", "PLhits", "Sting Greatest Hits", "Cristian")))

    assert await find("Sting") == ["PLbest", "PLhits"]
    params = search.calls.last.request.url.params
    assert params["search_query"] == "Sting greatest hits" and params["sp"] == PLAYLISTS_ONLY


@respx.mock
@pytest.mark.parametrize(("artist", "channel"), [
    ("Taylor Swift", "TaylorSwiftVEVO"), ("Sting", "Sting - Topic"), ("Beatles", "The Beatles"),
    ("Beyonce", "Beyoncé")])
async def test_prefers_the_artists_own_playlist(artist, channel):
    respx.get(SEARCH_URL).mock(return_value=page(
        lockup("PLAYLIST", "PLfan", f"{artist} hits", "Fan"),
        lockup("PLAYLIST", "PLown", f"{artist} - Greatest Hits", channel)))
    assert await find(artist) == ["PLown", "PLfan"]


@respx.mock
async def test_unknown_artist_returns_nothing():
    respx.get(SEARCH_URL).mock(return_value=page(lockup("PLAYLIST", "PL1", "Greatest Hits", "Someone")))
    assert await find("Zxqv") == []


@respx.mock
@pytest.mark.parametrize("response", [httpx.Response(503), httpx.Response(200, text="<html>captcha</html>")])
async def test_outage_or_unexpected_page_raises(response):
    respx.get(SEARCH_URL).mock(return_value=response)
    with pytest.raises(MusicLookupError):
        await find("Sting")

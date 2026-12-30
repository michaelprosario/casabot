import json

import httpx
import pytest
import respx

from casabot.core.podcasts.ports import PodcastLookupError
from casabot.infra.youtube_pages import PLAYLIST_URL, PLAYLISTS_ONLY, SEARCH_URL
from casabot.infra.youtube_podcast_directory import YouTubePodcastDirectory


def page(*items):
    return httpx.Response(200, text=f"<script>var ytInitialData = {json.dumps({'contents': items})};</script>")


def lockup(kind, content_id, title, *details):
    parts = [{"text": {"content": d}} for d in details]
    return {"lockupViewModel": {
        "contentId": content_id, "contentType": f"LOCKUP_CONTENT_TYPE_{kind}",
        "metadata": {"lockupMetadataViewModel": {
            "title": {"content": title},
            "metadata": {"contentMetadataViewModel": {"metadataRows": [{"metadataParts": parts}]}}}},
    }}


def video(video_id, title, owner, published, length):
    return {"videoRenderer": {
        "videoId": video_id, "title": {"runs": [{"text": title}]}, "ownerText": {"runs": [{"text": owner}]},
        **({"publishedTimeText": {"simpleText": published}} if published else {}),
        **({"lengthText": {"simpleText": length}} if length else {})}}


async def find(show):
    return [(e.url.split("=")[1], e.age.total_seconds() / 86400)
            for e in await YouTubePodcastDirectory().find_episodes(show)]


@respx.mock
async def test_reads_the_matching_podcast_playlist():
    respx.get(SEARCH_URL).mock(return_value=page(
        lockup("PLAYLIST", "PLfan", "Wait Wait Don't Tell Me", "Some Fan"),
        lockup("PODCAST", "PLextras", "Wait Wait...Don't Tell Me! Extras", "NPR Podcasts"),
        lockup("PODCAST", "PLmain", "Wait Wait...Don’t Tell Me!", "NPR Podcasts")))
    playlist = respx.get(PLAYLIST_URL).mock(return_value=page(
        lockup("VIDEO", "soon", "Premiere", "NPR Podcasts", "Premieres tomorrow"),
        lockup("VIDEO", "new", "New one", "NPR Podcasts", "6.2K", "3d ago"),
        lockup("VIDEO", "old", "Old one", "NPR Podcasts", "9K", "2mo ago")))

    assert await find("wait wait don't tell me") == [("new", 3), ("old", 60)]
    assert playlist.calls.last.request.url.params["list"] == "PLmain"


@respx.mock
async def test_adds_search_results_from_the_same_channel():
    respx.get(SEARCH_URL).mock(return_value=page(
        lockup("PODCAST", "PL1", "Radiolab", "Radiolab"),
        video("fresh", "Radiolab: Fresh", "Radiolab", "1 day ago", "44:19"),
        video("copy", "Radiolab reupload", "Someone", "1 hour ago", "44:19")))
    respx.get(PLAYLIST_URL).mock(return_value=page(lockup("VIDEO", "first", "First", "Radiolab", "2 years ago")))

    assert await find("Radiolab") == [("first", 730), ("fresh", 1)]


@respx.mock
async def test_finds_the_playlist_when_the_plain_search_omits_it():
    respx.get(SEARCH_URL, params={"sp": PLAYLISTS_ONLY}).mock(
        return_value=page(lockup("PODCAST", "PL1", "Radiolab", "Radiolab")))
    respx.get(SEARCH_URL).mock(return_value=page(video("older", "Radiolab: Older", "Radiolab", "3d ago", "44:19")))
    respx.get(PLAYLIST_URL).mock(return_value=page(lockup("VIDEO", "newest", "Newest", "Radiolab", "1d ago")))

    assert await find("Radiolab") == [("newest", 1), ("older", 3)]


@respx.mock
async def test_reads_every_equally_good_playlist_of_the_channel():
    respx.get(SEARCH_URL).mock(return_value=page(
        lockup("PODCAST", "PLkit", "Radiolab Starter Kit", "Radiolab"),
        lockup("PODCAST", "PLfull", "Radiolab | Full Episodes", "Radiolab"),
        lockup("PODCAST", "PLfan", "Radiolab fans", "Someone")))
    for playlist, days in (("PLkit", "2y ago"), ("PLfull", "3d ago")):
        respx.get(PLAYLIST_URL, params={"list": playlist}).mock(
            return_value=page(lockup("VIDEO", playlist, "Episode", "Radiolab", days)))

    assert await find("Radiolab") == [("PLkit", 730), ("PLfull", 3)]


@respx.mock
async def test_retries_once_when_a_page_has_no_data():
    respx.get(SEARCH_URL, params={"sp": PLAYLISTS_ONLY}).mock(return_value=page())
    respx.get(SEARCH_URL).mock(side_effect=[
        httpx.Response(200, text="<html></html>"), page(video("a", "Radiolab", "Radiolab", "1d ago", "44:19"))])

    assert await find("Radiolab") == [("a", 1)]


@respx.mock
async def test_without_a_podcast_playlist_uses_full_episodes_of_the_top_channel():
    respx.get(SEARCH_URL).mock(return_value=page(
        lockup("PODCAST", "PLother", "Something Else", "Other"),
        video("live", "Joe Rogan Experience live", "PowerfulJRE", None, None),
        video("e1", "Joe Rogan Experience #1", "PowerfulJRE", "5d ago", "2:37:14"),
        video("clip", "Joe Rogan Experience clip", "PowerfulJRE", "1d ago", "4:10"),
        video("fan", "Joe Rogan Experience reaction", "Fan", "1h ago", "23:10"),
        video("e2", "Joe Rogan Experience #2", "PowerfulJRE", "Streamed 12h ago", "2:49:54")))

    assert await find("The Joe Rogan Experience") == [("e1", 5), ("e2", 0.5)]


@respx.mock
async def test_unknown_show_returns_nothing():
    respx.get(SEARCH_URL).mock(return_value=page(video("x", "Unrelated", "Other", "1d ago", "30:00")))
    assert await find("Zxqv Radio") == []


@respx.mock
@pytest.mark.parametrize("response", [httpx.Response(503), httpx.Response(200, text="<html>captcha</html>"),
                                      httpx.Response(200, text="ytInitialData = {broken")])
async def test_outage_or_unexpected_page_raises(response):
    respx.get(SEARCH_URL).mock(return_value=response)
    with pytest.raises(PodcastLookupError):
        await find("Radiolab")

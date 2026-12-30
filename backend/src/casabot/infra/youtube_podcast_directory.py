"""YouTube implementation of the Core PodcastDirectory port (no API key).

Reads YouTube's public web pages, see youtube_pages.py. (YouTube's RSS feeds would be simpler, but they
often answer 503.)
"""

import asyncio
import re
from datetime import timedelta
from typing import Any

import httpx

from casabot.core.podcasts.entities import PodcastEpisode
from casabot.core.podcasts.ports import PodcastLookupError

from . import youtube_pages as yt

# Search results also contain clips and trailers; ignore anything shorter than this.
MIN_EPISODE_SECONDS = 10 * 60
MAX_PLAYLISTS = 3

_AGE = re.compile(r"(\d+)\s*(mo|[smhdwy])[a-z]*\s+ago", re.IGNORECASE)
_UNIT = {
    "s": timedelta(seconds=1), "m": timedelta(minutes=1), "h": timedelta(hours=1), "d": timedelta(days=1),
    "w": timedelta(weeks=1), "mo": timedelta(days=30), "y": timedelta(days=365),
}
_FILLER = {"podcast", "show"}


class YouTubePodcastDirectory:
    def __init__(self, timeout_seconds: float = 10.0, transport: httpx.AsyncBaseTransport | None = None):
        self._timeout = timeout_seconds
        self._transport = transport

    async def find_episodes(self, show: str) -> list[PodcastEpisode]:
        try:
            async with yt.youtube_client(self._timeout, self._transport) as client:
                # The plain search finds episodes but sometimes omits the podcast's playlist, so ask for both.
                search, playlists = await asyncio.gather(
                    yt.page_data(client, yt.SEARCH_URL, {"search_query": f"{show} podcast", "hl": "en"}),
                    yt.page_data(client, yt.SEARCH_URL, {"search_query": show, "hl": "en", "sp": yt.PLAYLISTS_ONLY}))
                podcasts = _matching_podcasts([search, playlists], show)
                if not podcasts:
                    return _search_episodes(search, show)
                pages = await asyncio.gather(*(
                    yt.page_data(client, yt.PLAYLIST_URL, {"list": p["contentId"], "hl": "en"}) for p in podcasts))
        except httpx.HTTPError as exc:
            raise PodcastLookupError(type(exc).__name__) from exc
        except yt.YouTubePageError as exc:
            raise PodcastLookupError(str(exc)) from exc
        # A long playlist sorted oldest-first hides new episodes from its first page, so also
        # consider what the search found on the same channel.
        return [e for page in pages for e in _playlist_episodes(page)] + _search_episodes(
            search, show, channel=yt.channel(podcasts[0]))


def _matching_podcasts(searches: list[dict[str, Any]], show: str) -> list[dict[str, Any]]:
    """The podcast playlists that match the show name best: exact title, then partial, then title + channel.

    Several can match equally well ("Radiolab | Full Episodes", "Radiolab Starter Kit"), so this returns
    all of those on the first one's channel.
    """
    wanted = _words(show)
    ranked: dict[str, tuple[int, dict[str, Any]]] = {}
    for item in yt.find(searches, "lockupViewModel"):
        if item.get("contentType") != "LOCKUP_CONTENT_TYPE_PODCAST" or not item.get("contentId"):
            continue
        title = _words(yt.title(item))
        if title == wanted:
            rank = 0
        elif wanted <= title:
            rank = 1
        elif wanted <= title | _words(yt.channel(item)):
            rank = 2
        else:
            continue
        ranked.setdefault(item["contentId"], (rank, item))
    if not ranked:
        return []
    best = min(rank for rank, _ in ranked.values())
    matches = [item for rank, item in ranked.values() if rank == best]
    return [m for m in matches if yt.channel(m) == yt.channel(matches[0])][:MAX_PLAYLISTS]


def _playlist_episodes(playlist: dict[str, Any]) -> list[PodcastEpisode]:
    episodes = []
    for item in yt.find(playlist, "lockupViewModel"):
        if item.get("contentType") == "LOCKUP_CONTENT_TYPE_VIDEO":
            published = next((t for t in yt.details(item) if _AGE.search(t)), "")
            episodes.append(_episode(item.get("contentId"), yt.title(item), yt.channel(item), published))
    return [e for e in episodes if e]


def _search_episodes(search: dict[str, Any], show: str, channel: str | None = None) -> list[PodcastEpisode]:
    """Full-length search results for the show, all from one channel (default: the best match's channel)."""
    wanted = _words(show)
    episodes = []
    for video in yt.find(search, "videoRenderer"):
        title, owner = yt.text(video.get("title")), yt.text(video.get("ownerText"))
        if not wanted <= _words(title) | _words(owner):
            continue
        if _seconds(yt.text(video.get("lengthText"))) < MIN_EPISODE_SECONDS:
            continue
        episode = _episode(video.get("videoId"), title, owner, yt.text(video.get("publishedTimeText")))
        if episode is None:
            continue
        channel = channel or owner
        if owner == channel:
            episodes.append(episode)
    return episodes


def _episode(video_id: str | None, title: str, channel: str, published: str) -> PodcastEpisode | None:
    """None when it has no "… ago" date: upcoming premieres and running live streams are not episodes yet."""
    age = _AGE.search(published)
    if not video_id or age is None:
        return None
    return PodcastEpisode(title, channel, f"https://www.youtube.com/watch?v={video_id}",
                          int(age[1]) * _UNIT[age[2].lower()], published)


def _words(text: str) -> set[str]:
    words = yt.words(text)
    return words - _FILLER or words


def _seconds(length: str) -> int:
    total = 0
    for part in length.split(":"):
        total = total * 60 + (int(part) if part.isdigit() else 0)
    return total

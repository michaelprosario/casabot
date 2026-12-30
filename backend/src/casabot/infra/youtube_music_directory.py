"""YouTube implementation of the Core MusicDirectory port (no API key), see youtube_pages.py."""

import re

import httpx

from casabot.core.music.entities import Playlist
from casabot.core.music.ports import MusicLookupError

from . import youtube_pages as yt

# Playlists of other people performing the artist's songs.
_NOT_THE_ARTIST = {"karaoke", "cover", "covers", "tribute", "instrumental"}
_CHANNEL_SUFFIX = re.compile(r"(vevo|topic|official)$")


class YouTubeMusicDirectory:
    def __init__(self, timeout_seconds: float = 10.0, transport: httpx.AsyncBaseTransport | None = None):
        self._timeout = timeout_seconds
        self._transport = transport

    async def find_playlists(self, artist: str) -> list[Playlist]:
        try:
            async with yt.youtube_client(self._timeout, self._transport) as client:
                # "greatest hits" finds collections of songs; the bare name also finds interviews and tours.
                search = await yt.page_data(client, yt.SEARCH_URL, {
                    "search_query": f"{artist} greatest hits", "hl": "en", "sp": yt.PLAYLISTS_ONLY})
        except httpx.HTTPError as exc:
            raise MusicLookupError(type(exc).__name__) from exc
        except yt.YouTubePageError as exc:
            raise MusicLookupError(str(exc)) from exc

        wanted = yt.words(artist)
        playlists = []
        for item in yt.find(search, "lockupViewModel"):
            playlist_id = item.get("contentId") or ""
            # "RD…" are mixes generated per visitor, which cannot be embedded reliably.
            if item.get("contentType") != "LOCKUP_CONTENT_TYPE_PLAYLIST" or not playlist_id or playlist_id[:2] == "RD":
                continue
            title = yt.title(item)
            found = yt.words(title)
            if wanted <= found and not (found - wanted) & _NOT_THE_ARTIST:
                playlists.append(Playlist(title, yt.channel(item), f"{yt.PLAYLIST_URL}?list={playlist_id}"))
        # The artist's own playlists first; otherwise keep YouTube's order (the sort is stable).
        return sorted(playlists, key=lambda p: not _is_artists_channel(p.channel, artist))


def _is_artists_channel(channel: str, artist: str) -> bool:
    """True for "Sting", "Sting - Topic", "StingVEVO", …"""
    name, wanted = _squash(channel), _squash(artist)
    return wanted in (name, _CHANNEL_SUFFIX.sub("", name))


def _squash(name: str) -> str:
    return re.sub(r"\W|^the\s", "", yt.plain(name))

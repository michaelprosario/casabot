"""Reads the JSON that YouTube embeds in its public search and playlist pages (no API key).

This is not an official API: if YouTube changes its pages, lookups raise YouTubePageError or find nothing.
"""

import json
import re
import unicodedata
from collections.abc import Iterator
from typing import Any

import httpx

SEARCH_URL = "https://www.youtube.com/results"
PLAYLIST_URL = "https://www.youtube.com/playlist"
PLAYLISTS_ONLY = "EgIQAw=="  # the "Type: Playlist" search filter

_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Accept-Language": "en-US,en;q=0.9",
    "Cookie": "SOCS=CAI",  # skips the cookie-consent page served in some regions
}
_ARTICLES = {"the", "a"}


class YouTubePageError(Exception):
    """The page came back, but without the data we expect."""


def youtube_client(timeout_seconds: float, transport: httpx.AsyncBaseTransport | None = None) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=timeout_seconds, transport=transport, headers=_HEADERS, follow_redirects=True)


async def page_data(client: httpx.AsyncClient, url: str, params: dict[str, str]) -> dict[str, Any]:
    for _ in range(2):  # YouTube now and then answers once with a page that has no data
        response = await client.get(url, params=params)
        response.raise_for_status()
        marker = re.search(r"ytInitialData\s*=\s*(?=\{)", response.text)
        if marker:
            break
    else:
        raise YouTubePageError("unexpected YouTube page")
    try:
        return json.JSONDecoder().raw_decode(response.text, marker.end())[0]
    except ValueError as exc:
        raise YouTubePageError("unreadable YouTube page") from exc


def text(node: Any) -> str:
    if not isinstance(node, dict):
        return ""
    return node.get("simpleText") or "".join(r.get("text", "") for r in node.get("runs", []))


def title(lockup: dict[str, Any]) -> str:
    metadata = lockup.get("metadata", {}).get("lockupMetadataViewModel", {})
    return metadata.get("title", {}).get("content", "")


def details(lockup: dict[str, Any]) -> list[str]:
    """The small print under a title, e.g. ["NPR Podcasts", "6.2K", "3d ago"]."""
    return [part["text"].get("content", "") for parts in find(lockup.get("metadata"), "metadataParts")
            for part in parts if part.get("text")]


def channel(lockup: dict[str, Any]) -> str:
    return next(iter(details(lockup)), "")


def words(text: str) -> set[str]:
    """The words of a name, for matching: ignores case, accents, apostrophes and articles."""
    found = set(re.findall(r"\w+", re.sub(r"['’‘]", "", plain(text))))
    return found - _ARTICLES or found


def plain(text: str) -> str:
    """Lower case and without accents: "Beyoncé" becomes "beyonce"."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def find(node: Any, key: str) -> Iterator[Any]:
    """Every value stored under `key`, at any depth, in page order."""
    if isinstance(node, dict):
        for name, value in node.items():
            if name == key:
                yield value
            yield from find(value, key)
    elif isinstance(node, list):
        for value in node:
            yield from find(value, key)

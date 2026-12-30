from typing import Protocol

from .entities import Playlist


class MusicLookupError(Exception):
    """Raised by a directory when the upstream service cannot be reached or understood."""


class MusicDirectory(Protocol):
    async def find_playlists(self, artist: str) -> list[Playlist]:
        """Return playlists of the artist's music, best match first; empty when there are none.

        Raises MusicLookupError for network/upstream failures.
        """
        ...

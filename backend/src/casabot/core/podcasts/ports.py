from typing import Protocol

from .entities import PodcastEpisode


class PodcastLookupError(Exception):
    """Raised by a directory when the upstream service cannot be reached or understood."""


class PodcastDirectory(Protocol):
    async def find_episodes(self, show: str) -> list[PodcastEpisode]:
        """Return published episodes of the show, best match first; empty when the show is unknown.

        Raises PodcastLookupError for network/upstream failures.
        """
        ...

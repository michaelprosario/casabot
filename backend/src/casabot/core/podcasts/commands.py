from dataclasses import dataclass


@dataclass(frozen=True)
class PlayLatestEpisode:
    """Find the newest episode of a podcast and play it on the connected viewers."""

    show: str

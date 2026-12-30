from dataclasses import dataclass


@dataclass(frozen=True)
class PlayArtist:
    """Find a playlist of an artist's music and play it on the connected viewers."""

    artist: str

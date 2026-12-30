from dataclasses import dataclass


@dataclass(frozen=True)
class Playlist:
    title: str
    channel: str
    url: str


@dataclass(frozen=True)
class PlayedPlaylist:
    playlist: Playlist
    clients: int  # how many viewers it was sent to

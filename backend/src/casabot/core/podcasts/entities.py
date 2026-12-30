from dataclasses import dataclass
from datetime import timedelta


@dataclass(frozen=True)
class PodcastEpisode:
    title: str
    channel: str
    url: str
    age: timedelta  # approximate: sources report "3 days ago", not a timestamp
    published: str  # the source's own wording, e.g. "3d ago"


@dataclass(frozen=True)
class PlayedEpisode:
    episode: PodcastEpisode
    clients: int  # how many viewers it was sent to

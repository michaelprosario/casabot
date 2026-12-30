"""Podcast use cases."""

from casabot.core.frames.playback import play_video
from casabot.core.frames.service import FrameService
from casabot.core.results import AppResult, ValidationError

from .commands import PlayLatestEpisode
from .entities import PlayedEpisode
from .ports import PodcastDirectory, PodcastLookupError

__all__ = ["PlayLatestEpisode", "PodcastService"]


class PodcastService:
    def __init__(self, directory: PodcastDirectory, frames: FrameService):
        self._directory = directory
        self._frames = frames

    async def play_latest(self, cmd: PlayLatestEpisode) -> AppResult[PlayedEpisode]:
        show = cmd.show.strip()
        if not show:
            return AppResult.invalid([ValidationError("show", "Is required.")])
        try:
            episodes = await self._directory.find_episodes(show)
        except PodcastLookupError as exc:
            return AppResult.fail(f"Podcast lookup is unavailable right now ({exc}).")
        if not episodes:
            return AppResult.missing(f"Couldn't find a podcast called “{show}” on YouTube.")

        latest = min(episodes, key=lambda e: e.age)  # ties keep the directory's order
        shown = await self._frames.show(play_video(latest.url, latest.title))
        if not shown.success:
            return AppResult(False, None, shown.message, shown.errors)
        return AppResult.ok(PlayedEpisode(latest, shown.value.clients), shown.message)

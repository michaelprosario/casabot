"""Music use cases."""

from casabot.core.frames.playback import play_video
from casabot.core.frames.service import FrameService
from casabot.core.results import AppResult, ValidationError

from .commands import PlayArtist
from .entities import PlayedPlaylist
from .ports import MusicDirectory, MusicLookupError

__all__ = ["MusicService", "PlayArtist"]


class MusicService:
    def __init__(self, directory: MusicDirectory, frames: FrameService):
        self._directory = directory
        self._frames = frames

    async def play_artist(self, cmd: PlayArtist) -> AppResult[PlayedPlaylist]:
        artist = cmd.artist.strip()
        if not artist:
            return AppResult.invalid([ValidationError("artist", "Is required.")])
        try:
            playlists = await self._directory.find_playlists(artist)
        except MusicLookupError as exc:
            return AppResult.fail(f"Music lookup is unavailable right now ({exc}).")
        if not playlists:
            return AppResult.missing(f"Couldn't find a playlist of music by “{artist}” on YouTube.")

        best = playlists[0]
        shown = await self._frames.show(play_video(best.url, best.title))
        if not shown.success:
            return AppResult(False, None, shown.message, shown.errors)
        return AppResult.ok(PlayedPlaylist(best, shown.value.clients), shown.message)

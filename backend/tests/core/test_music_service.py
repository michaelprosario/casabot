from casabot.core.frames.service import FrameService
from casabot.core.music.commands import PlayArtist
from casabot.core.music.service import MusicService
from tests.fakes import FakeFramePublisher, FakeMusicDirectory, FixedClock, playlist, sequential_ids


def make(directory, clients=1):
    publisher = FakeFramePublisher(clients)
    return MusicService(directory, FrameService(publisher, FixedClock(), sequential_ids())), publisher


async def test_plays_the_best_playlist_with_announcement():
    svc, publisher = make(FakeMusicDirectory([playlist("PLbest"), playlist("PLother")]))

    result = await svc.play_artist(PlayArtist("Sting"))

    assert result.success and result.value.playlist.title == "Playlist PLbest"
    assert publisher.sent == [{
        "id": "id-1", "type": "video", "title": "Playlist PLbest", "createdAt": "2026-12-20T09:00:00+00:00",
        "url": "https://www.youtube.com/playlist?list=PLbest", "autoplay": True,
        "announce": "Playing your requested item",
    }]


async def test_reports_when_no_viewer_is_connected():
    svc, _ = make(FakeMusicDirectory([playlist("PL1")]), clients=0)
    result = await svc.play_artist(PlayArtist("Sting"))
    assert result.success and result.value.clients == 0


async def test_blank_artist_is_invalid():
    svc, publisher = make(FakeMusicDirectory([playlist("PL1")]))
    result = await svc.play_artist(PlayArtist("  "))
    assert [e.field for e in result.errors] == ["artist"] and publisher.sent == []


async def test_unknown_artist_is_not_found():
    svc, publisher = make(FakeMusicDirectory())
    result = await svc.play_artist(PlayArtist("Nope"))
    assert result.not_found and "Nope" in result.message and publisher.sent == []


async def test_lookup_outage_is_a_failure_not_an_exception():
    svc, _ = make(FakeMusicDirectory(unavailable=True))
    result = await svc.play_artist(PlayArtist("Sting"))
    assert not result.success and "unavailable" in result.message

from casabot.core.frames.service import FrameService
from casabot.core.podcasts.commands import PlayLatestEpisode
from casabot.core.podcasts.service import PodcastService
from tests.fakes import FakeFramePublisher, FakePodcastDirectory, FixedClock, episode, sequential_ids


def make(directory, clients=1):
    publisher = FakeFramePublisher(clients)
    return PodcastService(directory, FrameService(publisher, FixedClock(), sequential_ids())), publisher


async def test_plays_the_newest_episode_with_announcement():
    svc, publisher = make(FakePodcastDirectory([episode("old", 9), episode("new", 2), episode("mid", 5)]))

    result = await svc.play_latest(PlayLatestEpisode("Wait Wait"))

    assert result.success and result.value.episode.title == "Episode new"
    assert publisher.sent == [{
        "id": "id-1", "type": "video", "title": "Episode new", "createdAt": "2026-12-20T09:00:00+00:00",
        "url": "https://www.youtube.com/watch?v=new", "autoplay": True,
        "announce": "Playing your requested item",
    }]


async def test_reports_when_no_viewer_is_connected():
    svc, _ = make(FakePodcastDirectory([episode("a", 1)]), clients=0)
    result = await svc.play_latest(PlayLatestEpisode("Wait Wait"))
    assert result.success and result.value.clients == 0


async def test_blank_show_is_invalid():
    svc, publisher = make(FakePodcastDirectory([episode("a", 1)]))
    result = await svc.play_latest(PlayLatestEpisode("  "))
    assert [e.field for e in result.errors] == ["show"] and publisher.sent == []


async def test_unknown_show_is_not_found():
    svc, publisher = make(FakePodcastDirectory())
    result = await svc.play_latest(PlayLatestEpisode("Nope"))
    assert result.not_found and "Nope" in result.message and publisher.sent == []


async def test_lookup_outage_is_a_failure_not_an_exception():
    svc, _ = make(FakePodcastDirectory(unavailable=True))
    result = await svc.play_latest(PlayLatestEpisode("Wait Wait"))
    assert not result.success and "unavailable" in result.message

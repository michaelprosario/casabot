from casabot.infra.settings import Settings
from casabot.web.agent.tools import ALL_TOOLS, GOOGLE_SEARCH_TOOL, build_tools


def test_gemini_model_gets_google_search():
    tools = build_tools(Settings(_env_file=None, casabot_model="google_genai:gemini-4-hydrogen"))
    assert GOOGLE_SEARCH_TOOL in tools
    assert all(t in tools for t in ALL_TOOLS)


def test_google_search_can_be_disabled():
    settings = Settings(_env_file=None, casabot_model="google_genai:x", casabot_google_search=False)
    assert GOOGLE_SEARCH_TOOL not in build_tools(settings)


def test_non_gemini_model_does_not_get_google_search():
    assert GOOGLE_SEARCH_TOOL not in build_tools(Settings(_env_file=None, casabot_model="openai:gpt-x"))


async def test_show_frame_tool_pushes_block(monkeypatch):
    from casabot.core.frames.service import FrameService
    from casabot.web.agent import tools
    from tests.fakes import FakeFramePublisher, FixedClock, sequential_ids

    publisher = FakeFramePublisher()
    svc = FrameService(publisher, FixedClock(), sequential_ids())
    monkeypatch.setattr(tools, "get_container", lambda: type("C", (), {"frame_service": svc})())

    ok = await tools.show_frame.ainvoke({"type": "image", "url": "https://e.com/i.png", "caption": "Hi"})
    assert ok == "Frame shown on 1 viewer."
    assert publisher.sent[0]["caption"] == "Hi" and "text" not in publisher.sent[0]

    bad = await tools.show_frame.ainvoke({"type": "markdown"})
    assert bad.startswith("ERROR:") and "text" in bad


async def test_play_latest_podcast_reports_and_flags_playback(monkeypatch):
    from casabot.core.frames.service import FrameService
    from casabot.core.podcasts.service import PodcastService
    from casabot.web.agent import tools
    from casabot.web.agent.frame_middleware import PLAYING
    from tests.fakes import FakeFramePublisher, FakePodcastDirectory, FixedClock, episode, sequential_ids

    async def run(directory, clients=1):
        frames = FrameService(FakeFramePublisher(clients), FixedClock(), sequential_ids())
        container = type("C", (), {"podcast_service": PodcastService(directory, frames)})()
        monkeypatch.setattr(tools, "get_container", lambda: container)
        call = {"name": "play_latest_podcast_episode", "args": {"show": "X"}, "id": "1", "type": "tool_call"}
        return await tools.play_latest_podcast_episode.ainvoke(call)

    found = FakePodcastDirectory([episode("abc", 2)])
    playing = await run(found)
    assert playing.content.startswith("Now playing “Episode abc”") and playing.artifact == {PLAYING: True}

    no_viewer = await run(found, clients=0)
    assert "NOT playing" in no_viewer.content and not no_viewer.artifact

    missing = await run(FakePodcastDirectory())
    assert missing.content.startswith("ERROR:") and not missing.artifact


async def test_play_music_by_artist_reports_and_flags_playback(monkeypatch):
    from casabot.core.frames.service import FrameService
    from casabot.core.music.service import MusicService
    from casabot.web.agent import tools
    from casabot.web.agent.frame_middleware import PLAYING
    from tests.fakes import FakeFramePublisher, FakeMusicDirectory, FixedClock, playlist, sequential_ids

    async def run(directory, clients=1):
        frames = FrameService(FakeFramePublisher(clients), FixedClock(), sequential_ids())
        container = type("C", (), {"music_service": MusicService(directory, frames)})()
        monkeypatch.setattr(tools, "get_container", lambda: container)
        call = {"name": "play_music_by_artist", "args": {"artist": "Sting"}, "id": "1", "type": "tool_call"}
        return await tools.play_music_by_artist.ainvoke(call)

    found = FakeMusicDirectory([playlist("PL1")])
    playing = await run(found)
    assert playing.content.startswith("Now playing the playlist “Playlist PL1”")
    assert playing.artifact == {PLAYING: True}

    no_viewer = await run(found, clients=0)
    assert "NOT playing" in no_viewer.content and not no_viewer.artifact

    missing = await run(FakeMusicDirectory())
    assert missing.content.startswith("ERROR:") and not missing.artifact

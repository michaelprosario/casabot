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

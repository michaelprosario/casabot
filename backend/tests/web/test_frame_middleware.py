from langchain.agents import create_agent
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from casabot.core.frames.service import FrameService
from casabot.web.agent.frame_middleware import PLAYING, TITLE_MAX, ReplyToFrameMiddleware, reply_block
from tests.fakes import FakeFramePublisher, FixedClock, sequential_ids


def test_reply_block_uses_final_text_and_question_as_title():
    block = reply_block([HumanMessage("What's the  weather\ntoday?"), AIMessage("Sunny, **72°F**.")])
    assert block == {"type": "markdown", "text": "Sunny, **72°F**.", "title": "What's the weather today?"}


def test_reply_block_skips_tool_calls_and_empty_replies():
    tool_call = AIMessage("", tool_calls=[{"name": "get_weather_today", "args": {}, "id": "1"}])
    assert reply_block([HumanMessage("hi"), tool_call]) is None
    assert reply_block([HumanMessage("hi"), AIMessage("  ")]) is None
    assert reply_block([HumanMessage("hi")]) is None
    assert reply_block([]) is None


def test_reply_block_truncates_long_titles():
    block = reply_block([HumanMessage("x" * 500), AIMessage("ok")])
    assert len(block["title"]) == TITLE_MAX and block["title"].endswith("…")


async def test_agent_run_mirrors_final_reply_to_viewers():
    publisher = FakeFramePublisher()
    svc = FrameService(publisher, FixedClock(), sequential_ids())
    model = GenericFakeChatModel(messages=iter([AIMessage("Light rain today, take an umbrella.")]))
    agent = create_agent(model=model, middleware=[ReplyToFrameMiddleware(svc)])

    await agent.ainvoke({"messages": [HumanMessage("Weather today?")]})

    assert len(publisher.sent) == 1
    assert publisher.sent[0]["type"] == "markdown"
    assert publisher.sent[0]["text"] == "Light rain today, take an umbrella."
    assert publisher.sent[0]["title"] == "Weather today?"


async def test_frame_failure_does_not_break_the_run():
    class Boom(FakeFramePublisher):
        async def publish(self, message):
            raise RuntimeError("hub down")

    svc = FrameService(Boom(), FixedClock(), sequential_ids())
    model = GenericFakeChatModel(messages=iter([AIMessage("Hello!")]))
    agent = create_agent(model=model, middleware=[ReplyToFrameMiddleware(svc)])
    result = await agent.ainvoke({"messages": [HumanMessage("hi")]})
    assert result["messages"][-1].text == "Hello!"


def test_reply_is_not_mirrored_over_media_started_in_the_same_turn():
    played = [HumanMessage("Play Radiolab"), ToolMessage("Now playing", tool_call_id="1", artifact={PLAYING: True}),
              AIMessage("Playing your requested item")]
    assert reply_block(played) is None
    assert reply_block([*played, HumanMessage("Thanks"), AIMessage("Enjoy!")])["text"] == "Enjoy!"

    failed = [HumanMessage("Play X"), ToolMessage("ERROR", tool_call_id="1", artifact={}), AIMessage("Not found.")]
    assert reply_block(failed)["text"] == "Not found."

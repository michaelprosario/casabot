from datetime import UTC, datetime

import pytest

from casabot.core.frames.commands import ShowFrame, ShowFrames
from casabot.core.frames.entities import TEXT_MAX, TITLE_MAX
from casabot.core.frames.service import FrameService
from tests.fakes import FakeFramePublisher, FixedClock, sequential_ids


@pytest.fixture
def publisher():
    return FakeFramePublisher()


@pytest.fixture
def svc(publisher):
    return FrameService(publisher, FixedClock(), sequential_ids())


def fields(result):
    return [e.field for e in result.errors]


async def test_markdown_gets_id_and_created_at(svc, publisher):
    result = await svc.show(ShowFrame({"type": "markdown", "title": " Hi ", "text": " **Hello** "}))
    assert result.success
    assert result.message == "Frame shown on 1 viewer."
    assert publisher.sent == [{"id": "id-1", "type": "markdown", "title": "Hi",
                               "createdAt": "2026-12-20T09:00:00+00:00", "text": "**Hello**"}]


async def test_keeps_given_id_created_at_and_alias_type(svc, publisher):
    result = await svc.show(ShowFrame({"id": "v1", "type": "YouTube", "url": "https://youtu.be/dQw4w9WgXcQ",
                                       "start": 30, "createdAt": "2026-01-02T03:04:05Z", "extra": 1}))
    assert result.success
    assert publisher.sent[0] == {"id": "v1", "type": "youtube", "createdAt": "2026-01-02T03:04:05+00:00",
                                 "url": "https://youtu.be/dQw4w9WgXcQ", "start": 30}
    assert result.value.block.created_at == datetime(2026, 1, 2, 3, 4, 5, tzinfo=UTC)


@pytest.mark.parametrize("block", [
    {"type": "image", "url": "https://picsum.photos/800/450", "alt": "a", "caption": "c"},
    {"type": "image", "url": "data:image/png;base64,AAAA"},
    {"type": "video", "url": "https://vimeo.com/76979871"},
    {"type": "audio", "url": "https://example.com/chime.mp3", "artist": "x"},
    {"type": "podcast", "url": "https://example.com/ep.mp3", "show": "S", "artworkUrl": "https://e.com/a.jpg"},
])
async def test_each_block_type_is_accepted(svc, block):
    assert (await svc.show(ShowFrame(block))).success


@pytest.mark.parametrize(("block", "field"), [
    ({}, "type"),
    ({"type": "slides"}, "type"),
    ({"type": "markdown"}, "text"),
    ({"type": "markdown", "text": "hi", "speak": "yes"}, "speak"),
    ({"type": "image", "url": "javascript:alert(1)"}, "url"),
    ({"type": "video", "url": "data:image/png;base64,AAAA"}, "url"),
    ({"type": "audio", "url": "/relative.mp3"}, "url"),
    ({"type": "video", "url": "https://youtu.be/x", "start": -1}, "start"),
    ({"type": "podcast", "url": "https://e.com/ep.mp3", "artworkUrl": "file:///a.jpg"}, "artworkUrl"),
    ({"type": "markdown", "text": "hi", "createdAt": "yesterday"}, "createdAt"),
])
async def test_invalid_blocks_are_rejected_and_not_sent(svc, publisher, block, field):
    result = await svc.show(ShowFrame(block))
    assert not result.success
    assert field in fields(result)
    assert publisher.sent == []


async def test_title_and_text_are_capped(svc, publisher):
    await svc.show(ShowFrame({"type": "markdown", "title": "t" * 500, "text": "x" * (TEXT_MAX + 5)}))
    assert len(publisher.sent[0]["title"]) == TITLE_MAX
    assert len(publisher.sent[0]["text"]) == TEXT_MAX


async def test_no_viewers_is_success_with_explaining_message():
    svc = FrameService(FakeFramePublisher(clients=0), FixedClock(), sequential_ids())
    result = await svc.show(ShowFrame({"type": "markdown", "text": "hi"}))
    assert result.success and result.value.clients == 0
    assert "no frame viewer is connected" in result.message


async def test_show_many_sends_in_order(svc, publisher):
    result = await svc.show_many(ShowFrames([{"type": "markdown", "text": "a"},
                                             {"type": "image", "url": "https://e.com/i.png"}]))
    assert result.success
    assert [m["id"] for m in publisher.sent] == ["id-1", "id-2"]
    assert result.message == "2 frames shown on 1 viewer."


async def test_show_many_is_all_or_nothing(svc, publisher):
    result = await svc.show_many(ShowFrames([{"type": "markdown", "text": "a"}, {"type": "image"}, 3]))
    assert not result.success
    assert fields(result) == ["[1].url", "[2]"]
    assert publisher.sent == []


async def test_show_many_needs_blocks(svc):
    assert not (await svc.show_many(ShowFrames([]))).success

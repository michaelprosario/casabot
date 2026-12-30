"""Frames that start playing on the viewer by themselves."""

from .commands import ShowFrame

ANNOUNCEMENT = "Playing your requested item"


def play_video(url: str, title: str) -> ShowFrame:
    """Announce the requested item, then start the video without a click."""
    return ShowFrame({"type": "video", "url": url, "title": title, "autoplay": True, "announce": ANNOUNCEMENT})

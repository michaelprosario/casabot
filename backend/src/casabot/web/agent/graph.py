"""The CasaBot Deep Agent. Registered in langgraph.json as the `casabot` graph."""

from deepagents import create_deep_agent

from casabot.infra.container import get_container
from casabot.web.agent.frame_middleware import ReplyToFrameMiddleware
from casabot.web.agent.prompts import SYSTEM_PROMPT
from casabot.web.agent.tools import build_tools

_settings = get_container().settings
_middleware = [ReplyToFrameMiddleware(get_container().frame_service)] if _settings.frames_mirror_replies else []

# No checkpointer/store here: the Agent Server (langgraph dev / standalone) provides persistence.
agent = create_deep_agent(
    model=get_container().chat_model,
    tools=build_tools(get_container().settings),
    system_prompt=SYSTEM_PROMPT,
    middleware=_middleware,
    name="casabot",
)

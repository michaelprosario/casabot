"""The CasaBot Deep Agent. Registered in langgraph.json as the `casabot` graph."""

from deepagents import create_deep_agent

from casabot.infra.container import get_container
from casabot.web.agent.prompts import SYSTEM_PROMPT
from casabot.web.agent.tools import ALL_TOOLS

# No checkpointer/store here: the Agent Server (langgraph dev / standalone) provides persistence.
agent = create_deep_agent(
    model=get_container().chat_model,
    tools=ALL_TOOLS,
    system_prompt=SYSTEM_PROMPT,
    name="casabot",
)

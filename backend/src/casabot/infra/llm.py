"""Chat-model factory. Default provider: Google Gemini via langchain-google-genai."""

from collections.abc import Mapping, Sequence
from typing import Any

from langchain.chat_models import init_chat_model
from langchain_core.language_models import BaseChatModel
from langchain_google_genai import ChatGoogleGenerativeAI

from .settings import Settings

GOOGLE_PROVIDER_PREFIX = "google_genai:"


class MissingApiKeyError(RuntimeError):
    pass


def _is_function_tool(tool: Any) -> bool:
    """True for our own (client-side) tools; False for Gemini built-ins like {"google_search": {}}."""
    if not isinstance(tool, Mapping):
        return True
    return tool.get("type") == "function" or "name" in tool


class GeminiChatModel(ChatGoogleGenerativeAI):
    """Gemini chat model that can mix built-in tools (Google Search) with function calling.

    Gemini rejects a request that has both kinds of tools unless
    `tool_config.include_server_side_tool_invocations` is set. Setting it here, on the model,
    covers every agent that binds tools to it (the main agent and its subagents alike).
    """

    def bind_tools(self, tools: Sequence[Any], tool_config: Any = None, **kwargs: Any):
        has_builtin = any(not _is_function_tool(t) for t in tools)
        has_function = any(_is_function_tool(t) for t in tools)
        if has_builtin and has_function:
            if tool_config is None:
                tool_config = {}
            if isinstance(tool_config, Mapping):
                tool_config = {**tool_config, "include_server_side_tool_invocations": True}
            else:
                tool_config = tool_config.model_copy(update={"include_server_side_tool_invocations": True})
        return super().bind_tools(tools, tool_config, **kwargs)


def build_chat_model(settings: Settings) -> BaseChatModel:
    """Build the agent's chat model.

    "google_genai:gemini-4-hydrogen" → GeminiChatModel(model="gemini-4-hydrogen"). Any other
    `provider:model` string goes through `init_chat_model`.
    """
    kwargs: dict[str, Any] = {}
    if settings.casabot_temperature is not None:
        kwargs["temperature"] = settings.casabot_temperature
    if settings.casabot_model.startswith(GOOGLE_PROVIDER_PREFIX):
        if not settings.google_api_key:
            raise MissingApiKeyError(
                f"CASABOT_MODEL is {settings.casabot_model!r} but GOOGLE_API_KEY is not set. "
                "Add it to the repo-root .env file."
            )
        return GeminiChatModel(
            model=settings.casabot_model.removeprefix(GOOGLE_PROVIDER_PREFIX),
            google_api_key=settings.google_api_key,
            thinking_level=settings.casabot_thinking_level,
            **kwargs,
        )
    return init_chat_model(settings.casabot_model, **kwargs)

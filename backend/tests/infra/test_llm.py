from langchain.tools import tool

from casabot.infra.llm import GeminiChatModel, build_chat_model
from casabot.infra.settings import Settings


@tool
def echo(text: str) -> str:
    """Echo the text back."""
    return text


def _model() -> GeminiChatModel:
    return GeminiChatModel(model="gemini-test", google_api_key="test-key")


def test_build_chat_model_uses_gemini_model_for_google_provider():
    model = build_chat_model(
        Settings(_env_file=None, casabot_model="google_genai:gemini-test", google_api_key="test-key")
    )
    assert isinstance(model, GeminiChatModel)
    assert model.model.endswith("gemini-test")


def test_mixing_google_search_with_function_tools_enables_server_side_invocations():
    bound = _model().bind_tools([echo, {"google_search": {}}])
    assert bound.kwargs["tool_config"] == {"include_server_side_tool_invocations": True}


def test_existing_tool_config_is_kept_when_flag_is_added():
    bound = _model().bind_tools(
        [echo, {"google_search": {}}],
        tool_config={"function_calling_config": {"mode": "AUTO"}},
    )
    assert bound.kwargs["tool_config"]["include_server_side_tool_invocations"] is True
    assert bound.kwargs["tool_config"]["function_calling_config"] == {"mode": "AUTO"}


def test_function_tools_only_leave_tool_config_alone():
    assert _model().bind_tools([echo]).kwargs.get("tool_config") is None

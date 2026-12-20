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

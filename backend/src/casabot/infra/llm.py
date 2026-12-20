"""Chat-model factory. Default provider: Google Gemini via langchain-google-genai."""

from typing import Any

from langchain.chat_models import init_chat_model
from langchain_core.language_models import BaseChatModel

from .settings import Settings


class MissingApiKeyError(RuntimeError):
    pass


def build_chat_model(settings: Settings) -> BaseChatModel:
    """Build the agent's chat model.

    `init_chat_model` picks the integration from the `provider:` prefix, so
    "google_genai:gemini-4-hydrogen" → ChatGoogleGenerativeAI(model="gemini-4-hydrogen").
    """
    kwargs: dict[str, Any] = {}
    if settings.casabot_model.startswith("google_genai:"):
        if not settings.google_api_key:
            raise MissingApiKeyError(
                f"CASABOT_MODEL is {settings.casabot_model!r} but GOOGLE_API_KEY is not set. "
                "Add it to the repo-root .env file."
            )
        kwargs["google_api_key"] = settings.google_api_key
        kwargs["thinking_level"] = settings.casabot_thinking_level
    if settings.casabot_temperature is not None:
        kwargs["temperature"] = settings.casabot_temperature
    return init_chat_model(settings.casabot_model, **kwargs)

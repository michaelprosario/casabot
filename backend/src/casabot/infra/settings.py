from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[3]  # .../backend
REPO_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    """App configuration from environment variables (and the repo-root .env)."""

    model_config = SettingsConfigDict(env_file=REPO_DIR / ".env", extra="ignore")

    google_api_key: str | None = None
    casabot_model: str = "google_genai:gemini-4-hydrogen"
    casabot_thinking_level: Literal["minimal", "low", "medium", "high"] = "low"
    casabot_temperature: float | None = None
    # Gemini's built-in, server-side Google Search grounding (no extra package or API key).
    casabot_google_search: bool = True

    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "casabot"

    home_location: str = "Austin, TX"
    weather_units: Literal["fahrenheit", "celsius"] = "fahrenheit"

    # Send every final agent reply to agentFrame viewers as a markdown frame (read aloud).
    frames_mirror_replies: bool = True

    # Browser origins allowed to open the /frames WebSocket: an exact list plus a regex.
    # The default regex allows any localhost port and GitHub Codespaces forwarded ports.
    # Clients that send no Origin header (scripts, agents) are always allowed.
    frames_allowed_origins: list[str] = []
    frames_allowed_origin_regex: str = (
        r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$|^https://[\w-]+\.app\.github\.dev$"
    )

    static_ui_dir: Path = BACKEND_DIR / "static" / "app"

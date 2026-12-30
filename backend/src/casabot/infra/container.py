"""Composition root: builds settings, adapters and services once per process."""

import uuid
from functools import cached_property, lru_cache

from langchain_core.language_models import BaseChatModel

from casabot.core.frames.service import FrameService
from casabot.core.music.service import MusicService
from casabot.core.podcasts.service import PodcastService
from casabot.core.todos.service import TodoService
from casabot.core.weather.service import WeatherService

from .clock import SystemClock
from .llm import build_chat_model
from .mongo_todo_repository import MongoTodoRepository
from .open_meteo_weather_provider import OpenMeteoWeatherProvider
from .settings import Settings
from .websocket_frame_hub import WebSocketFrameHub
from .youtube_music_directory import YouTubeMusicDirectory
from .youtube_podcast_directory import YouTubePodcastDirectory


class Container:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or Settings()
        self.clock = SystemClock()

    @cached_property
    def todo_service(self) -> TodoService:
        repo = MongoTodoRepository(self.settings.mongodb_uri, self.settings.mongodb_db)
        return TodoService(repo, self.clock, ids=lambda: uuid.uuid4().hex)

    @cached_property
    def weather_service(self) -> WeatherService:
        return WeatherService(
            OpenMeteoWeatherProvider(),
            self.clock,
            home_location=self.settings.home_location,
            units=self.settings.weather_units,
        )

    @cached_property
    def frame_hub(self) -> WebSocketFrameHub:
        return WebSocketFrameHub()

    @cached_property
    def frame_service(self) -> FrameService:
        return FrameService(self.frame_hub, self.clock, ids=lambda: uuid.uuid4().hex)

    @cached_property
    def podcast_service(self) -> PodcastService:
        return PodcastService(YouTubePodcastDirectory(), self.frame_service)

    @cached_property
    def music_service(self) -> MusicService:
        return MusicService(YouTubeMusicDirectory(), self.frame_service)

    @cached_property
    def chat_model(self) -> BaseChatModel:
        return build_chat_model(self.settings)


@lru_cache(maxsize=1)
def get_container() -> Container:
    return Container()

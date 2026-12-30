from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from itertools import count

from casabot.core.music.entities import Playlist
from casabot.core.music.ports import MusicLookupError
from casabot.core.podcasts.entities import PodcastEpisode
from casabot.core.podcasts.ports import PodcastLookupError
from casabot.core.todos.entities import Todo, TodoStatus
from casabot.core.weather.entities import DailyWeather
from casabot.core.weather.ports import WeatherUnavailableError


class FixedClock:
    def __init__(self, now: datetime = datetime(2026, 12, 20, 9, 0, tzinfo=UTC)):
        self.current = now

    def now(self) -> datetime:
        return self.current


def sequential_ids():
    counter = count(1)
    return lambda: f"id-{next(counter)}"


class FakeTodoRepository:
    def __init__(self):
        self.items: dict[str, Todo] = {}

    async def add(self, todo: Todo) -> Todo:
        self.items[todo.id] = todo
        return todo

    async def get(self, household_id: str, todo_id: str) -> Todo | None:
        todo = self.items.get(todo_id)
        return todo if todo and todo.household_id == household_id else None

    async def list(self, household_id: str, status: TodoStatus | None) -> list[Todo]:
        todos = [t for t in self.items.values()
                 if t.household_id == household_id and (status is None or t.status == status)]
        return sorted(todos, key=lambda t: t.created_at, reverse=True)

    async def update(self, todo: Todo) -> Todo:
        self.items[todo.id] = replace(todo)
        return todo

    async def delete(self, household_id: str, todo_id: str) -> bool:
        if await self.get(household_id, todo_id) is None:
            return False
        del self.items[todo_id]
        return True


class FakeWeatherProvider:
    def __init__(self, known: dict[str, str] | None = None, unavailable: bool = False):
        self.known = known if known is not None else {"austin, tx": "Austin, Texas, US"}
        self.unavailable = unavailable
        self.calls: list[tuple[str, date, str]] = []

    async def get_daily(self, location: str, day: date, units: str) -> DailyWeather | None:
        self.calls.append((location, day, units))
        if self.unavailable:
            raise WeatherUnavailableError("ConnectTimeout")
        name = self.known.get(location.lower())
        if name is None:
            return None
        return DailyWeather(name, day, "Light rain", 61.0, 66.0, 50.0, 80, 12.0, units)


class FakeFramePublisher:
    def __init__(self, clients: int = 1):
        self.clients = clients
        self.sent: list[dict] = []

    async def publish(self, message: dict) -> int:
        self.sent.append(message)
        return self.clients

    def client_count(self) -> int:
        return self.clients


class FakePodcastDirectory:
    def __init__(self, episodes: list[PodcastEpisode] | None = None, unavailable: bool = False):
        self.episodes = episodes or []
        self.unavailable = unavailable

    async def find_episodes(self, show: str) -> list[PodcastEpisode]:
        if self.unavailable:
            raise PodcastLookupError("ConnectTimeout")
        return self.episodes


class FakeMusicDirectory:
    def __init__(self, playlists: list[Playlist] | None = None, unavailable: bool = False):
        self.playlists = playlists or []
        self.unavailable = unavailable

    async def find_playlists(self, artist: str) -> list[Playlist]:
        if self.unavailable:
            raise MusicLookupError("ConnectTimeout")
        return self.playlists


def playlist(playlist_id: str) -> Playlist:
    return Playlist(f"Playlist {playlist_id}", "Sting", f"https://www.youtube.com/playlist?list={playlist_id}")


def episode(video_id: str, days: int) -> PodcastEpisode:
    return PodcastEpisode(f"Episode {video_id}", "NPR Podcasts", f"https://www.youtube.com/watch?v={video_id}",
                          timedelta(days=days), f"{days}d ago")

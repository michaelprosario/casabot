"""Custom routes app, mounted into the Agent Server via `http.app` in langgraph.json."""

from pathlib import Path

from fastapi import FastAPI

from casabot.infra.container import get_container
from casabot.web.api.frames import router as frames_router
from casabot.web.api.static_ui import mount_static_ui
from casabot.web.api.todos import router as todos_router


def create_app(ui_dir: Path | None = None) -> FastAPI:
    app = FastAPI(title="CasaBot custom routes")
    app.include_router(todos_router)
    app.include_router(frames_router)
    mount_static_ui(app, ui_dir or get_container().settings.static_ui_dir)  # register LAST
    return app


app = create_app()

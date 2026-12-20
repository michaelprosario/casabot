"""Serves the built Angular UI under /app/ with an SPA fallback.

Agent Server custom routes take priority over built-in routes, so NEVER mount anything at "/"
or add a catch-all outside /app — it would shadow /threads, /runs, /assistants, etc.
"""

import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, RedirectResponse
from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles

log = logging.getLogger(__name__)
UI_PREFIX = "/app"
IMMUTABLE = "public, max-age=31536000, immutable"


class SpaStaticFiles(StaticFiles):
    """StaticFiles that falls back to index.html for client-side routes."""

    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
            response = None

        if response is None or response.status_code == 404:
            response = FileResponse(Path(self.directory) / "index.html")
            response.headers["Cache-Control"] = "no-cache"
        elif path in ("", ".", "index.html"):
            response.headers["Cache-Control"] = "no-cache"
        elif _is_hashed_bundle(path):
            response.headers["Cache-Control"] = IMMUTABLE
        return response


def _is_hashed_bundle(path: str) -> bool:
    # Angular emits e.g. main-ABCD1234.js, styles-EFGH5678.css, chunk-XYZ.js
    name = Path(path).name
    return name.endswith((".js", ".css", ".woff2")) and "-" in name


def mount_static_ui(app: FastAPI, ui_dir: Path) -> bool:
    """Mount the UI if a build exists. Returns True when mounted."""
    if not (ui_dir / "index.html").is_file():
        log.warning("Static UI not found at %s; run scripts/build-ui.sh. Serving APIs only.", ui_dir)
        return False

    @app.get("/", include_in_schema=False)
    async def root() -> RedirectResponse:
        return RedirectResponse(f"{UI_PREFIX}/")

    @app.get(UI_PREFIX, include_in_schema=False)
    async def ui_no_slash() -> RedirectResponse:
        return RedirectResponse(f"{UI_PREFIX}/")

    app.mount(UI_PREFIX, SpaStaticFiles(directory=ui_dir, html=True), name="ui")
    return True

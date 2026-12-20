# ---- Stage 1: build the Angular UI ----
FROM node:24-alpine AS ui
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npx ng build --configuration production --base-href /app/

# ---- Stage 2: Python backend + static UI ----
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.14 /uv /uvx /bin/
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-install-project
COPY backend/ ./
RUN uv sync --frozen
COPY --from=ui /src/frontend/dist/frontend/browser/ ./static/app/
ENV STATIC_UI_DIR=/app/backend/static/app
EXPOSE 2024
CMD ["uv", "run", "--no-sync", "langgraph", "dev", "--host", "0.0.0.0", "--port", "2024", "--no-browser", "--no-reload"]

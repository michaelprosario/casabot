"""Core must not depend on outer layers or infrastructure libraries (agents.md dependency rule)."""

import ast
from pathlib import Path

CORE = Path(__file__).resolve().parents[2] / "src" / "casabot" / "core"
FORBIDDEN = ("casabot.infra", "casabot.web", "langchain", "langgraph", "deepagents",
             "pymongo", "httpx", "fastapi", "starlette")


def test_core_has_no_outward_or_framework_imports():
    offenders = []
    for path in CORE.rglob("*.py"):
        tree = ast.parse(path.read_text())
        for node in ast.walk(tree):
            names = []
            if isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module:
                names = [node.module]
            offenders += [f"{path.relative_to(CORE)}: {n}" for n in names if n.startswith(FORBIDDEN)]
    assert offenders == []

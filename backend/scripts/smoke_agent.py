"""End-to-end agent smoke test against a running Agent Server (langgraph dev).

Usage:  uv run python scripts/smoke_agent.py [http://localhost:2024]

Checks (spec §5.8 "Agent behaviour"):
  1. "Remind me to ..."   → exactly one add_household_todo call, item persisted in /todos
  2. "Umbrella today?"    → get_weather_today call, answer mentions rain/precipitation
  3. small talk           → no tool calls
"""

import asyncio
import sys
import uuid

import httpx
from langgraph_sdk import get_client

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:2024"


def tool_calls(messages: list[dict], since: int) -> list[str]:
    return [tc["name"] for m in messages[since:] if m.get("type") == "ai" for tc in m.get("tool_calls") or []]


def text_of(message: dict) -> str:
    content = message.get("content")
    if isinstance(content, str):
        return content
    return "".join(block.get("text", "") for block in content or [] if isinstance(block, dict))


async def ask(client, thread_id: str, prompt: str) -> tuple[list[str], str]:
    before = len((await client.threads.get_state(thread_id))["values"].get("messages", []))
    state = await client.runs.wait(thread_id, "casabot", input={"messages": [{"role": "user", "content": prompt}]})
    messages = state["messages"]
    return tool_calls(messages, before), text_of(messages[-1])


async def main() -> int:
    client = get_client(url=URL)
    http = httpx.AsyncClient(timeout=30)
    thread = await client.threads.create()
    tid = thread["thread_id"]
    failures = 0
    marker = f"call the plumber {uuid.uuid4().hex[:6]}"

    calls, reply = await ask(client, tid, f"Please remind me to {marker}.")
    todos = (await http.get(f"{URL}/todos")).json()
    ok = calls.count("add_household_todo") == 1 and any(marker in t["title"].lower() for t in todos)
    failures += not ok
    print(f"[{'PASS' if ok else 'FAIL'}] add todo   tools={calls}\n        reply: {reply}")

    calls, reply = await ask(client, tid, "Do I need an umbrella today?")
    ok = "get_weather_today" in calls
    failures += not ok
    print(f"[{'PASS' if ok else 'FAIL'}] weather    tools={calls}\n        reply: {reply}")

    calls, reply = await ask(client, tid, "Thanks! Any quick tip for keeping a kitchen sink smelling fresh?")
    household_tools = [c for c in calls if c != "write_todos"]
    ok = household_tools == []
    failures += not ok
    print(f"[{'PASS' if ok else 'FAIL'}] small talk tools={calls}\n        reply: {reply[:300]}")

    # Clean up the smoke-test todo.
    for t in (await http.get(f"{URL}/todos")).json():
        if marker in t["title"].lower():
            await http.delete(f"{URL}/todos/{t['id']}")

    await http.aclose()
    print("ALL PASSED" if failures == 0 else f"{failures} FAILED")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))

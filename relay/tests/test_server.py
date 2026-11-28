import asyncio
import json
import re

import pytest
from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus

from relay.hub import Hub
from relay.server import RelayServer, parse_origins


def test_parse_origins_wildcard() -> None:
    origins = parse_origins(["https://pitwall-*.vercel.app", "https://x.dev/"])
    assert origins[0] is None
    assert "https://x.dev" in origins
    pattern = next(o for o in origins if isinstance(o, re.Pattern))
    assert pattern.fullmatch("https://pitwall-git-main.vercel.app")
    assert not pattern.fullmatch("https://evil.example")


async def _start(hub: Hub) -> tuple[RelayServer, int]:
    server = RelayServer(hub, "127.0.0.1", 0, ["http://localhost:5173"])
    await server.start()
    assert server._server is not None
    port = server._server.sockets[0].getsockname()[1]
    return server, port


async def test_snapshot_then_stream() -> None:
    hub = Hub("fake")
    hub.publish("LapCount", {"CurrentLap": 1, "TotalLaps": 50}, ts=1)
    server, port = await _start(hub)
    try:
        async with connect(
            f"ws://127.0.0.1:{port}", origin="http://localhost:5173", proxy=None
        ) as ws:
            types = []
            while True:
                msg = json.loads(await ws.recv())
                types.append(msg["type"])
                if msg["type"] == "backlog":
                    assert msg["messages"][0]["data"]["CurrentLap"] == 1
                if msg["type"] == "status":
                    break
            assert types == ["hello", "snapshot", "backlog", "ready", "status"]
            hub.publish("LapCount", {"CurrentLap": 2}, ts=2)
            msg = json.loads(await asyncio.wait_for(ws.recv(), 2))
            assert msg == {"type": "msg", "ts": 2, "topic": "LapCount", "data": {"CurrentLap": 2}}
    finally:
        await server.close()


async def test_foreign_origin_rejected() -> None:
    server, port = await _start(Hub("fake"))
    try:
        with pytest.raises(InvalidStatus):
            async with connect(f"ws://127.0.0.1:{port}", origin="https://evil.example", proxy=None):
                pass
    finally:
        await server.close()

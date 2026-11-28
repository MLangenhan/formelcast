"""WebSocket server that streams the hub to dashboard clients."""

from __future__ import annotations

import asyncio
import logging
import re
from typing import cast

from websockets.asyncio.server import Server, ServerConnection, serve
from websockets.exceptions import ConnectionClosed
from websockets.typing import Origin

from .hub import Hub

log = logging.getLogger("relay.server")

DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    # Hosted dashboard on GitHub Pages
    "https://mlangenhan.github.io",
]

MAX_QUEUE = 50_000


def parse_origins(values: list[str]) -> list[str | re.Pattern[str] | None]:
    """Turn CLI/env origins into what ``websockets`` expects.

    Entries containing ``*`` become regular expressions, e.g.
    ``https://pitwall-*.vercel.app`` for Vercel preview deployments.
    ``None`` is always allowed so that non-browser tools (no Origin header) work.
    """
    out: list[str | re.Pattern[str] | None] = [None]
    for value in values:
        value = value.strip().rstrip("/")
        if not value:
            continue
        if "*" in value:
            out.append(re.compile(".*".join(re.escape(p) for p in value.split("*"))))
        else:
            out.append(value)
    return out


class RelayServer:
    def __init__(self, hub: Hub, host: str, port: int, origins: list[str]) -> None:
        self.hub = hub
        self.host = host
        self.port = port
        self.origins = parse_origins(origins)
        self._server: Server | None = None

    async def _handler(self, ws: ServerConnection) -> None:
        peer = ws.request.headers.get("Origin") if ws.request else None
        log.info("client connected (%s)", peer or "no origin")
        queue: asyncio.Queue[str] = asyncio.Queue()
        overflow = False

        def listener(text: str) -> None:
            nonlocal overflow
            if queue.qsize() > MAX_QUEUE:
                overflow = True
                return
            queue.put_nowait(text)

        # Register and take the snapshot without awaiting in between, so no
        # message can fall into the gap between snapshot and stream.
        self.hub.listeners.add(listener)
        initial = self.hub.hello_messages()
        try:
            for text in initial:
                await ws.send(text)
            closed = asyncio.ensure_future(ws.wait_closed())
            while not overflow:
                getter = asyncio.ensure_future(queue.get())
                done, _ = await asyncio.wait({getter, closed}, return_when=asyncio.FIRST_COMPLETED)
                if getter not in done:
                    getter.cancel()
                    break
                await ws.send(getter.result())
                while not queue.empty():
                    await ws.send(queue.get_nowait())
            else:
                log.warning("client too slow, disconnecting")
                await ws.close(1013, "client too slow")
            closed.cancel()
        except ConnectionClosed:
            pass
        finally:
            self.hub.listeners.discard(listener)
            log.info("client disconnected (%s)", peer or "no origin")

    async def start(self) -> None:
        self._server = await serve(
            self._handler,
            self.host,
            self.port,
            origins=cast(list[Origin | re.Pattern[str] | None], self.origins),
            max_size=2**20,
            compression="deflate",
        )
        log.info("serving on ws://%s:%d", self.host, self.port)
        shown = [o.pattern if isinstance(o, re.Pattern) else o for o in self.origins if o]
        log.info("allowed origins: %s", ", ".join(shown))

    async def heartbeat(self) -> None:
        while True:
            await asyncio.sleep(5)
            self.hub._broadcast(self.hub.status_message())

    async def close(self) -> None:
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()

"""Live client for livetiming.formula1.com.

Follows the connection flow of ``fastf1.livetiming.client.SignalRClient``
(FastF1 3.9): the feed is served via SignalR Core at
``wss://livetiming.formula1.com/signalrcore``. Instead of the threaded
``signalrcore`` package this module speaks the (small) SignalR Core JSON
protocol directly on top of ``websockets``, which keeps everything on the
asyncio loop and honours HTTPS proxies:

1. ``POST /signalrcore/negotiate?negotiateVersion=1`` -> ``connectionToken``
   (+ load-balancer cookies)
2. WebSocket ``wss://…/signalrcore?id=<token>``, handshake
   ``{"protocol":"json","version":1}`` terminated by ``\\x1e``
3. Invocation ``Subscribe`` with the topic list; its completion result is the
   full snapshot ``{topic: data}``
4. Server invocations ``feed`` with arguments ``[topic, data, timestamp]``

Optional F1 TV login: with ``--auth`` (or ``PITWALL_F1_AUTH=1``) a token is
obtained via FastF1's account code (``pip install -e ".[auth]"``, credentials
in ``F1_USERNAME`` / ``F1_PASSWORD``) and sent as Bearer token. Only needed for
``CarData.z`` / ``Position.z``.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import Callable
from typing import Any

import requests
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import ConnectionClosed

from .hub import Hub

log = logging.getLogger("relay.live")

BASE = "livetiming.formula1.com/signalrcore"
NEGOTIATE_URL = f"https://{BASE}/negotiate?negotiateVersion=1"
CONNECTION_URL = f"wss://{BASE}"
RECORD_SEPARATOR = "\x1e"

# SignalR Core message types
INVOCATION, STREAM_ITEM, COMPLETION, PING, CLOSE = 1, 2, 3, 6, 7

# Topic names as used by FastF1's client.
TIMING_TOPICS = [
    "Heartbeat",
    "DriverList",
    "TimingData",
    "TimingAppData",
    "TimingStats",
    "SessionInfo",
    "SessionStatus",
    "SessionData",
    "TrackStatus",
    "LapCount",
    "ExtrapolatedClock",
    "RaceControlMessages",
    "WeatherData",
]
TELEMETRY_TOPICS = ["CarData.z", "Position.z"]


def make_token_factory(enabled: bool) -> Callable[[], str] | None:
    if not enabled:
        return None
    try:
        from fastf1.internals.f1account import get_token
    except ImportError:
        log.warning('F1 login requested but FastF1 is not installed: pip install -e ".[auth]"')
        return None
    try:
        get_token()
    except Exception as exc:
        log.warning("F1 login failed, continuing without authentication: %s", exc)
        return None
    log.info("signed in with F1 account")
    return lambda: str(get_token().value)


def encode(message: dict[str, Any]) -> str:
    return json.dumps(message, separators=(",", ":")) + RECORD_SEPARATOR


def decode(frame: str | bytes) -> list[dict[str, Any]]:
    text = frame.decode() if isinstance(frame, bytes) else frame
    out = []
    for part in text.split(RECORD_SEPARATOR):
        if part.strip():
            msg = json.loads(part)
            if isinstance(msg, dict):
                out.append(msg)
    return out


class LiveClient:
    def __init__(
        self,
        hub: Hub,
        topics: list[str],
        auth: bool = False,
        stall_timeout: float = 120.0,
    ) -> None:
        self.hub = hub
        self.topics = topics
        self.auth = auth
        self.stall_timeout = stall_timeout
        self._last_message = 0.0
        self._token_factory: Callable[[], str] | None = None

    # --- message handling (pure, unit-tested) -------------------------------

    def handle(self, msg: dict[str, Any]) -> None:
        kind = msg.get("type")
        if kind == INVOCATION and str(msg.get("target", "")).lower() == "feed":
            args = msg.get("arguments") or []
            if len(args) >= 2 and isinstance(args[0], str):
                self._last_message = time.monotonic()
                self.hub.publish(args[0], args[1])
        elif kind == COMPLETION:
            if msg.get("error"):
                log.error("subscribe failed: %s", msg["error"])
                return
            result = msg.get("result")
            if isinstance(result, dict):
                self._last_message = time.monotonic()
                log.info("snapshot received (%d topics)", len(result))
                for topic, data in result.items():
                    self.hub.publish(topic, data)
        elif kind == CLOSE:
            log.warning("server closed the connection: %s", msg.get("error") or "no reason")

    # --- connection -----------------------------------------------------------

    def _headers(self) -> dict[str, str]:
        headers = {"User-Agent": "pitwall-relay"}
        if self._token_factory is not None:
            headers["Authorization"] = f"Bearer {self._token_factory()}"
        return headers

    def _negotiate(self) -> tuple[str, str]:
        r = requests.post(NEGOTIATE_URL, headers=self._headers(), timeout=15)
        r.raise_for_status()
        data = r.json()
        token = data.get("connectionToken") or data.get("connectionId")
        if not token:
            raise RuntimeError(f"unexpected negotiate response: {data}")
        cookie = "; ".join(f"{k}={v}" for k, v in r.cookies.items())
        return str(token), cookie

    async def _session(self) -> None:
        token, cookie = await asyncio.to_thread(self._negotiate)
        headers = self._headers()
        if cookie:
            headers["Cookie"] = cookie
        async with connect(
            f"{CONNECTION_URL}?id={token}",
            additional_headers=headers,
            max_size=None,
            ping_interval=20,
            open_timeout=20,
        ) as ws:
            await ws.send(encode({"protocol": "json", "version": 1}))
            handshake = decode(await asyncio.wait_for(ws.recv(), 15))
            if handshake and handshake[0].get("error"):
                raise RuntimeError(f"handshake failed: {handshake[0]['error']}")
            await ws.send(
                encode(
                    {
                        "type": INVOCATION,
                        "invocationId": "0",
                        "target": "Subscribe",
                        "arguments": [self.topics],
                    }
                )
            )
            log.info("connected, subscribed to %d topics", len(self.topics))
            self.hub.set_status("connected", "livetiming.formula1.com")
            self._last_message = time.monotonic()
            tasks = [
                asyncio.create_task(self._receive(ws)),
                asyncio.create_task(self._keepalive(ws)),
            ]
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for t in pending:
                t.cancel()
            for t in done:
                t.result()  # re-raise the reason the session ended

    async def _receive(self, ws: ClientConnection) -> None:
        async for frame in ws:
            for msg in decode(frame):
                self.handle(msg)
                if msg.get("type") == CLOSE:
                    await ws.close()
                    return
        raise ConnectionClosed(None, None)

    async def _keepalive(self, ws: ClientConnection) -> None:
        while True:
            await asyncio.sleep(10)
            await ws.send(encode({"type": PING}))
            if time.monotonic() - self._last_message > self.stall_timeout:
                await ws.close()
                raise TimeoutError(f"no data for {self.stall_timeout:.0f} s")

    async def run(self) -> None:
        self._token_factory = await asyncio.to_thread(make_token_factory, self.auth)
        backoff = 1.0
        while True:
            self.hub.set_status("connecting", "livetiming.formula1.com")
            started = time.monotonic()
            try:
                await self._session()
                reason = "connection closed"
            except (ConnectionClosed, OSError, TimeoutError, RuntimeError, ValueError) as exc:
                reason = str(exc) or type(exc).__name__
            except requests.RequestException as exc:
                reason = f"negotiate failed: {exc}"
            if time.monotonic() - started > 60:
                backoff = 1.0
            log.warning("%s, reconnecting in %.0f s", reason, backoff)
            self.hub.set_status("disconnected", f"{reason}; retry in {backoff:.0f} s")
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 60.0)

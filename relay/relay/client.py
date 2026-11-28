"""Live client for livetiming.formula1.com.

Modelled on ``fastf1.livetiming.client.SignalRClient`` (FastF1 3.9): the feed is
served via SignalR Core at ``wss://livetiming.formula1.com/signalrcore``. Before
connecting, an ``OPTIONS`` request to the negotiate endpoint yields the
``AWSALBCORS`` load-balancer cookie. After the connection is open, the client
invokes ``Subscribe`` with the list of topics; the invocation result is the
full snapshot (``{topic: data}``) and afterwards the hub pushes ``feed``
messages of the form ``[topic, data, timestamp]``.

``signalrcore`` runs its own threads. Callbacks are handed to the asyncio loop
with ``call_soon_threadsafe``; everything else (state, broadcasting) happens on
the loop.

Optional F1 TV login: if ``--auth`` is given (or ``PITWALL_F1_AUTH=1``), the
token is obtained via FastF1's account code (``pip install -e ".[auth]"``,
credentials in ``F1_USERNAME`` / ``F1_PASSWORD``). Only needed for
``CarData.z`` / ``Position.z``.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from collections.abc import Callable
from typing import Any

import requests

from .hub import Hub

log = logging.getLogger("relay.live")

CONNECTION_URL = "wss://livetiming.formula1.com/signalrcore"
NEGOTIATE_URL = "https://livetiming.formula1.com/signalrcore/negotiate"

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
        self._loop: asyncio.AbstractEventLoop | None = None
        self._last_message = 0.0
        self._opened = threading.Event()
        self._closed = threading.Event()
        self._connection: Any = None

    # --- callbacks (signalrcore threads) -----------------------------------

    def _deliver(self, topic: str, data: Any) -> None:
        self._last_message = time.monotonic()
        assert self._loop is not None
        self._loop.call_soon_threadsafe(self.hub.publish, topic, data)

    def _on_feed(self, args: Any) -> None:
        try:
            if isinstance(args, list) and len(args) >= 2 and isinstance(args[0], str):
                self._deliver(args[0], args[1])
            else:
                log.debug("unexpected feed message: %r", args)
        except Exception:
            log.exception("failed to handle feed message")

    def _on_subscribed(self, msg: Any) -> None:
        results = msg if isinstance(msg, list) else [msg]
        for item in results:
            result = getattr(item, "result", None)
            error = getattr(item, "error", None)
            if error:
                log.error("subscribe failed: %s", error)
                continue
            if not isinstance(result, dict):
                continue
            log.info("snapshot received (%d topics)", len(result))
            for topic, data in result.items():
                self._deliver(topic, data)

    # --- connection ----------------------------------------------------------

    def _connect_blocking(self) -> None:
        from signalrcore.hub_connection_builder import HubConnectionBuilder

        headers: dict[str, str] = {}
        r = requests.options(NEGOTIATE_URL, headers=headers, timeout=15)
        cookie = r.cookies.get("AWSALBCORS")
        if cookie:
            headers["Cookie"] = f"AWSALBCORS={cookie}"
        options: dict[str, Any] = {"verify_ssl": True, "headers": headers}
        token_factory = make_token_factory(self.auth)
        if token_factory is not None:
            options["access_token_factory"] = token_factory

        self._opened.clear()
        self._closed.clear()
        conn = (
            HubConnectionBuilder()
            .with_url(CONNECTION_URL, options=options)
            .configure_logging(logging.WARNING)
            .build()
        )
        conn.on_open(self._opened.set)
        conn.on_close(self._closed.set)
        conn.on_error(lambda err: log.warning("signalr error: %s", err))
        conn.on("feed", self._on_feed)
        self._connection = conn
        conn.start()
        if not self._opened.wait(20):
            raise TimeoutError("connection was not established within 20 s")
        conn.send("Subscribe", [self.topics], on_invocation=self._on_subscribed)

    def _stop_blocking(self) -> None:
        conn, self._connection = self._connection, None
        if conn is not None:
            try:
                conn.stop()
            except Exception:  # pragma: no cover - best effort
                log.debug("error while stopping connection", exc_info=True)

    async def run(self) -> None:
        self._loop = asyncio.get_running_loop()
        backoff = 1.0
        while True:
            self.hub.set_status("connecting", "livetiming.formula1.com")
            try:
                await asyncio.to_thread(self._connect_blocking)
            except Exception as exc:
                log.warning("connect failed: %s (retry in %.0f s)", exc, backoff)
                self.hub.set_status("disconnected", f"retry in {backoff:.0f} s")
                await asyncio.to_thread(self._stop_blocking)
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 60.0)
                continue

            log.info("connected, subscribed to %d topics", len(self.topics))
            self.hub.set_status("connected", "livetiming.formula1.com")
            self._last_message = time.monotonic()
            connected_at = time.monotonic()
            reason = ""
            while True:
                await asyncio.sleep(1)
                if self._closed.is_set():
                    reason = "connection closed"
                    break
                if time.monotonic() - self._last_message > self.stall_timeout:
                    reason = f"no data for {self.stall_timeout:.0f} s"
                    break
            log.warning("%s, reconnecting", reason)
            await asyncio.to_thread(self._stop_blocking)
            if time.monotonic() - connected_at > 60:
                backoff = 1.0
            self.hub.set_status("disconnected", f"{reason}; retry in {backoff:.0f} s")
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 60.0)

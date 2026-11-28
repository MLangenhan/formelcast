"""In-memory message hub: merged state, backlog, recording and fan-out.

Every message that reaches the hub is

1. merged into :attr:`Hub.current` (the latest state),
2. appended to the backlog (so that a client connecting mid-session can rebuild
   lap history and honour its delay immediately),
3. written to the recording (if any),
4. broadcast to all connected clients.

Old backlog entries (``backlog_ms``) are folded into :attr:`Hub.base`, the state
right before the first backlog message.
"""

from __future__ import annotations

import json
import logging
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from .codec import normalize
from .state import TimingState

log = logging.getLogger("relay.hub")


def now_ms() -> int:
    return int(time.time() * 1000)


@dataclass(slots=True)
class Message:
    ts: int
    topic: str
    data: Any

    def as_dict(self) -> dict[str, Any]:
        return {"ts": self.ts, "topic": self.topic, "data": self.data}


Listener = Callable[[str], None]


class Hub:
    def __init__(self, mode: str, source: str = "", backlog_ms: int | None = None) -> None:
        self.mode = mode
        self.source = source
        self.backlog_ms = backlog_ms
        self.base = TimingState()
        self.base_ts = now_ms()
        self.current = TimingState()
        self.backlog: deque[Message] = deque()
        self.listeners: set[Listener] = set()
        self.recorder: Recorder | None = None
        self.feed_status = "connecting"
        self.feed_detail = ""
        self.message_count = 0

    # --- inbound ---------------------------------------------------------

    def publish(self, topic: str, data: Any, ts: int | None = None) -> None:
        topic, data = normalize(topic, data)
        msg = Message(ts if ts is not None else now_ms(), topic, data)
        self.current.apply(msg.topic, msg.data)
        self.backlog.append(msg)
        self.message_count += 1
        self._trim(msg.ts)
        if self.recorder is not None:
            self.recorder.write(msg)
        self._broadcast(json.dumps({"type": "msg", **msg.as_dict()}, separators=(",", ":")))

    def _trim(self, now: int) -> None:
        if self.backlog_ms is None:
            return
        cutoff = now - self.backlog_ms
        while self.backlog and self.backlog[0].ts < cutoff:
            old = self.backlog.popleft()
            self.base.apply(old.topic, old.data)
            self.base_ts = old.ts

    def reset(self) -> None:
        """Forget everything (e.g. a looping fake session starts over)."""
        self.base = TimingState()
        self.current = TimingState()
        self.backlog.clear()
        self.base_ts = now_ms()
        self._broadcast(json.dumps({"type": "reset", "now": now_ms()}))

    def set_status(self, status: str, detail: str = "") -> None:
        if (status, detail) == (self.feed_status, self.feed_detail):
            return
        self.feed_status, self.feed_detail = status, detail
        log.info("feed status: %s %s", status, detail)
        self._broadcast(self.status_message())

    # --- outbound --------------------------------------------------------

    def status_message(self) -> str:
        return json.dumps(
            {
                "type": "status",
                "now": now_ms(),
                "feed": self.feed_status,
                "detail": self.feed_detail,
                "messages": self.message_count,
            }
        )

    def hello_messages(self, chunk: int = 2000) -> list[str]:
        """Messages a new client receives, in order, before the live stream."""
        out = [
            json.dumps(
                {
                    "type": "hello",
                    "protocol": 1,
                    "mode": self.mode,
                    "source": self.source,
                    "now": now_ms(),
                }
            ),
            json.dumps(
                {"type": "snapshot", "ts": self.base_ts, "state": self.base.topics},
                separators=(",", ":"),
            ),
        ]
        items = [m.as_dict() for m in self.backlog]
        for i in range(0, len(items), chunk):
            out.append(
                json.dumps(
                    {"type": "backlog", "messages": items[i : i + chunk]}, separators=(",", ":")
                )
            )
        out.append(json.dumps({"type": "ready", "now": now_ms()}))
        out.append(self.status_message())
        return out

    def _broadcast(self, text: str) -> None:
        for listener in list(self.listeners):
            try:
                listener(text)
            except Exception:  # pragma: no cover - defensive
                log.exception("listener failed")


class Recorder:
    """Writes every message as one JSON line: ``{"ts", "topic", "data"}``."""

    def __init__(self, path: str) -> None:
        self.path = path
        self._fh = open(path, "a", encoding="utf-8")  # noqa: SIM115
        self._last_flush = time.monotonic()
        log.info("recording to %s", path)

    def write(self, msg: Message) -> None:
        self._fh.write(json.dumps(msg.as_dict(), separators=(",", ":")) + "\n")
        if time.monotonic() - self._last_flush > 1.0:
            self._fh.flush()
            self._last_flush = time.monotonic()

    def close(self) -> None:
        self._fh.flush()
        self._fh.close()

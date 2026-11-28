"""Plays a timed message source (recording or fake session) into the hub."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Iterable
from typing import Any

from .hub import Hub

log = logging.getLogger("relay.player")


async def play(
    hub: Hub,
    events: Iterable[tuple[float, str, Any]],
    speed: float = 1.0,
    start: float = 0.0,
) -> int:
    """Publish ``(seconds, topic, data)`` events in real time (scaled by ``speed``).

    Events before ``start`` are published immediately, but with timestamps in the
    past (as if they had been received earlier). That way a dashboard with a
    delay shows the correct state right away.
    """
    if speed <= 0:
        raise ValueError("speed must be > 0")
    t0_wall = time.time()
    count = 0
    for t, topic, data in events:
        rel = (t - start) / speed  # seconds relative to now (negative = past)
        if rel > 0:
            delay = t0_wall + rel - time.time()
            if delay > 0:
                await asyncio.sleep(delay)
        elif count % 500 == 0:
            await asyncio.sleep(0)  # stay responsive while fast-forwarding
        hub.publish(topic, data, ts=int((t0_wall + rel) * 1000))
        count += 1
    return count

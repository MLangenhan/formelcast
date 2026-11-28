"""Reading recordings (``.jsonl``) for replay."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from pathlib import Path
from typing import Any

log = logging.getLogger("relay.replay")


def read_recording(path: str | Path) -> Iterator[tuple[float, str, Any]]:
    """Yield ``(seconds since first message, topic, data)`` from a recording."""
    first: int | None = None
    bad = 0
    with open(path, encoding="utf-8") as fh:
        for lineno, line in enumerate(fh, start=1):
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
                ts = int(rec["ts"])
                topic = str(rec["topic"])
                data = rec["data"]
            except (ValueError, KeyError, TypeError):
                bad += 1
                if bad <= 5:
                    log.warning("skipping malformed line %d", lineno)
                continue
            if first is None:
                first = ts
            yield (ts - first) / 1000.0, topic, data
    if bad:
        log.warning("%d malformed lines skipped", bad)


def recording_duration(path: str | Path) -> float:
    last = 0.0
    for t, _, _ in read_recording(path):
        last = t
    return last

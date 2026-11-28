"""Reading recordings (``.jsonl``) for replay."""

from __future__ import annotations

import ast
import json
import logging
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any

log = logging.getLogger("relay.replay")


def read_recording(path: str | Path) -> Iterator[tuple[float, str, Any]]:
    """Yield ``(seconds since first message, topic, data)`` from a recording.

    Supports the relay's own ``.jsonl`` format and raw recordings written by
    FastF1's ``SignalRClient`` (``python -m fastf1.livetiming save``).
    """
    with open(path, encoding="utf-8-sig") as fh:
        first_line = ""
        for line in fh:
            if line.strip():
                first_line = line.strip()
                break
    if first_line.startswith("["):
        yield from _read_fastf1(path)
    else:
        yield from _read_jsonl(path)


def _read_jsonl(path: str | Path) -> Iterator[tuple[float, str, Any]]:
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


def _parse_iso(value: str) -> float | None:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def parse_fastf1_line(line: str) -> tuple[str, Any, float | None] | None:
    """Parse one line of a FastF1 live recording.

    Lines are Python reprs of ``[topic, data, timestamp]``. The initial
    snapshot is written as ``[topic, "<json string>", ""]``.
    """
    try:
        item = ast.literal_eval(line)
    except (ValueError, SyntaxError):
        return None
    if not isinstance(item, list) or len(item) < 2 or not isinstance(item[0], str):
        return None
    topic, data = item[0], item[1]
    if isinstance(data, str) and not topic.endswith(".z"):
        try:
            data = json.loads(data)
        except ValueError:
            return None
    ts = _parse_iso(item[2]) if len(item) > 2 and isinstance(item[2], str) and item[2] else None
    return topic, data, ts


def _read_fastf1(path: str | Path) -> Iterator[tuple[float, str, Any]]:
    log.info("reading FastF1 live recording")
    first: float | None = None
    last = 0.0
    with open(path, encoding="utf-8-sig") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            parsed = parse_fastf1_line(line)
            if parsed is None:
                continue
            topic, data, ts = parsed
            if ts is not None:
                if first is None:
                    first = ts
                last = max(last, ts - first)
            yield last, topic, data


def recording_duration(path: str | Path) -> float:
    last = 0.0
    for t, _, _ in read_recording(path):
        last = t
    return last

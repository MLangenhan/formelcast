"""Duration parsing for CLI flags such as ``--start 35m``."""

from __future__ import annotations

import re

_UNIT = {"h": 3600.0, "m": 60.0, "s": 1.0, "ms": 0.001}
_PART = re.compile(r"(\d+(?:\.\d+)?)(ms|h|m|s)")


def parse_duration(text: str) -> float:
    """Parse ``"35m"``, ``"1h05m"``, ``"90s"``, ``"1:05:00"``, ``"12:30"`` or ``"300"``.

    Returns seconds.
    """
    text = text.strip().lower()
    if not text:
        raise ValueError("empty duration")
    if ":" in text:
        parts = [float(p) for p in text.split(":")]
        secs = 0.0
        for p in parts:
            secs = secs * 60 + p
        return secs
    try:
        return float(text)
    except ValueError:
        pass
    pos = 0
    total = 0.0
    for m in _PART.finditer(text):
        if m.start() != pos:
            break
        total += float(m.group(1)) * _UNIT[m.group(2)]
        pos = m.end()
    if pos != len(text):
        raise ValueError(f"invalid duration: {text!r}")
    return total

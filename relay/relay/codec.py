"""Decoding helpers for the F1 live timing feed.

Topics ending in ``.z`` (``CarData.z``, ``Position.z``) carry base64-encoded,
raw-deflate-compressed JSON. This mirrors ``fastf1._api.parse``.
"""

from __future__ import annotations

import base64
import json
import zlib
from typing import Any


def decompress_z(payload: str) -> Any:
    """Decode a ``.z`` payload (base64 + raw deflate) into JSON."""
    text = payload.strip().strip('"')
    raw = zlib.decompress(base64.b64decode(text), -zlib.MAX_WBITS)
    return json.loads(raw.decode("utf-8-sig"))


def compress_z(obj: Any) -> str:
    """Inverse of :func:`decompress_z` (used by tests and the fake generator)."""
    comp = zlib.compressobj(wbits=-zlib.MAX_WBITS)
    raw = comp.compress(json.dumps(obj).encode()) + comp.flush()
    return base64.b64encode(raw).decode()


def normalize(topic: str, data: Any) -> tuple[str, Any]:
    """Return ``(topic, data)`` with ``.z`` topics decompressed and renamed.

    ``CarData.z`` becomes ``CarData`` so that the frontend only ever sees plain JSON.
    """
    if topic.endswith(".z"):
        base = topic[:-2]
        if isinstance(data, str):
            return base, decompress_z(data)
        return base, data
    return topic, data

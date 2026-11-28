"""Timing state and deep-merge semantics of the F1 live timing feed.

After subscribing, the feed sends a full snapshot per topic and afterwards only
incremental diffs. Diffs are merged recursively:

* dict into dict: merged key by key
* dict into list: keys are list indices (``{"0": {...}, "2": {...}}``)
* list: replaces the previous value
* scalar: replaces the previous value
* ``_deleted``: list of keys to remove from the target dict (seen in some
  community implementations of the feed; handled defensively)
"""

from __future__ import annotations

import copy
from typing import Any

JSON = Any


def _is_index(key: str) -> bool:
    return key.isdigit()


def deep_merge(target: JSON, source: JSON) -> JSON:
    """Merge ``source`` into ``target`` and return the result.

    ``target`` is mutated in place where possible. ``source`` is never mutated
    and never aliased into the result.
    """
    if isinstance(source, dict):
        if isinstance(target, list) and all(_is_index(k) for k in source if k != "_deleted"):
            for key, value in source.items():
                if key == "_deleted":
                    continue
                idx = int(key)
                while len(target) <= idx:
                    target.append(None)
                target[idx] = deep_merge(target[idx], value)
            return target
        if isinstance(target, list):
            # Mixed keys: fall back to an index-keyed dict.
            target = {str(i): v for i, v in enumerate(target)}
        if not isinstance(target, dict):
            target = {}
        for key, value in source.items():
            if key == "_deleted":
                for gone in value if isinstance(value, list) else [value]:
                    target.pop(str(gone), None)
                continue
            target[key] = deep_merge(target.get(key), value)
        return target
    return copy.deepcopy(source) if isinstance(source, list) else source


class TimingState:
    """The merged state of all topics."""

    def __init__(self, topics: dict[str, JSON] | None = None) -> None:
        self.topics: dict[str, JSON] = copy.deepcopy(topics) if topics else {}

    def apply(self, topic: str, data: JSON) -> None:
        if topic == "Heartbeat":
            self.topics[topic] = data
            return
        self.topics[topic] = deep_merge(self.topics.get(topic), data)

    def snapshot(self) -> dict[str, JSON]:
        return copy.deepcopy(self.topics)

    def copy(self) -> TimingState:
        return TimingState(self.topics)

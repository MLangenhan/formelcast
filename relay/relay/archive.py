"""Download a past session from the static F1 live timing archive.

The archive at ``https://livetiming.formula1.com/static/`` is what FastF1 uses
for historical data (see ``fastf1._api.fetch_page`` / ``season_schedule``):

* ``/static/{year}/Index.json`` lists ``Meetings[].Sessions[]``
* ``/static/{session path}{Topic}.jsonStream`` holds one line per message:
  ``HH:MM:SS.mmm{json}`` (timestamp relative to the start of the stream,
  sometimes with a day prefix ``D.HH:MM:SS.mmm``), UTF-8 with BOM, CRLF.

The result is written in the relay's recording format, so it can be replayed
with ``python -m relay replay``. Recordings stay local (``relay/recordings`` is
git-ignored).
"""

from __future__ import annotations

import json
import logging
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import requests

from .codec import normalize

log = logging.getLogger("relay.archive")

BASE_URL = "https://livetiming.formula1.com"
ARCHIVE_TOPICS = [
    "SessionInfo",
    "DriverList",
    "TimingData",
    "TimingAppData",
    "TimingStats",
    "SessionStatus",
    "SessionData",
    "TrackStatus",
    "LapCount",
    "ExtrapolatedClock",
    "RaceControlMessages",
    "WeatherData",
]


def split_line(line: str) -> tuple[float, str]:
    """Split ``HH:MM:SS.mmm{json}`` (or ``D.HH:MM:SS.mmm{json}``) into seconds and JSON.

    Mirrors ``fastf1._api._split_line``.
    """
    if line[2] == ":":
        ts, data = line[:12], line[12:]
        days = 0
    else:
        p = line.index(".") + 1
        days = int(line[: p - 1])
        ts, data = line[p : p + 12], line[p + 12 :]
    h, m, s = ts.split(":")
    return days * 86400 + int(h) * 3600 + int(m) * 60 + float(s), data


def parse_stream(text: str) -> list[tuple[float, Any]]:
    out: list[tuple[float, Any]] = []
    bad = 0
    for line in text.lstrip("﻿").split("\r\n"):
        if not line.strip():
            continue
        try:
            t, raw = split_line(line)
            out.append((t, json.loads(raw)))
        except (ValueError, IndexError):
            bad += 1
    if bad:
        log.warning("%d undecodable lines skipped", bad)
    return out


def make_session(token: str | None = None) -> requests.Session:
    """HTTP session; with an F1 account token (the archive answers 401 without one)."""
    http = requests.Session()
    http.headers["User-Agent"] = "pitwall-relay"
    if token:
        http.headers["Authorization"] = f"Bearer {token}"
    return http


def _get(session: requests.Session, url: str) -> requests.Response:
    r = session.get(url, timeout=30)
    if r.status_code == 401:
        raise PermissionError("the F1 archive requires an F1 account: use --auth (see README)")
    return r


def load_index(year: int, http: requests.Session | None = None) -> list[dict[str, Any]]:
    http = http or make_session()
    r = _get(http, f"{BASE_URL}/static/{year}/Index.json")
    r.raise_for_status()
    meetings: list[dict[str, Any]] = json.loads(r.content.decode("utf-8-sig"))["Meetings"]
    return meetings


def find_session(
    meetings: list[dict[str, Any]], meeting_query: str, session_query: str
) -> tuple[dict[str, Any], dict[str, Any]]:
    mq = meeting_query.lower()
    candidates = [
        m
        for m in meetings
        if mq in str(m.get("Name", "")).lower()
        or mq in str(m.get("Location", "")).lower()
        or mq in str(m.get("Country", {}).get("Name", "")).lower()
        or mq == str(m.get("Number", ""))
    ]
    if not candidates:
        raise LookupError(f"no meeting matches {meeting_query!r}")
    meeting = candidates[0]
    sessions = [s for s in meeting.get("Sessions", []) if s.get("Key") != -1 and s.get("Name")]
    sq = session_query.lower()
    exact = [s for s in sessions if str(s["Name"]).lower() == sq]
    loose = [s for s in sessions if sq in str(s["Name"]).lower()]
    found = exact or loose
    if not found:
        names = ", ".join(str(s["Name"]) for s in sessions)
        raise LookupError(f"no session {session_query!r} in {meeting['Name']} (have: {names})")
    return meeting, found[0]


def _session_path(session: dict[str, Any]) -> str:
    path = session.get("Path")
    if path:
        return str(path)
    raise LookupError("session has no archive path yet (not published?)")


def _start_utc(session: dict[str, Any]) -> datetime:
    start = datetime.fromisoformat(str(session.get("StartDate", "1970-01-01T00:00:00")))
    offset = str(session.get("GmtOffset", "00:00:00")).lstrip("+")
    neg = offset.startswith("-")
    h, m, *_ = (int(x) for x in offset.lstrip("-").split(":"))
    delta = timedelta(hours=h, minutes=m)
    return (start + delta if neg else start - delta).replace(tzinfo=UTC)


def download(
    year: int, meeting_query: str, session_query: str, out_dir: Path, token: str | None = None
) -> Path:
    http = make_session(token)
    meeting, session = find_session(load_index(year, http), meeting_query, session_query)
    path = _session_path(session)
    log.info("%s - %s (%s)", meeting["Name"], session["Name"], path)

    messages: list[tuple[float, int, str, Any]] = []
    for order, topic in enumerate(ARCHIVE_TOPICS):
        r = _get(http, f"{BASE_URL}/static/{path}{topic}.jsonStream")
        if r.status_code != 200:
            log.warning("%s: HTTP %d, skipped", topic, r.status_code)
            continue
        records = parse_stream(r.content.decode("utf-8-sig"))
        log.info("%s: %d messages", topic, len(records))
        for t, data in records:
            messages.append((t, order, topic, data))
    if not messages:
        raise LookupError("archive returned no data for this session")
    messages.sort(key=lambda m: (m[0], m[1]))

    start_ms = int(_start_utc(session).timestamp() * 1000)
    out_dir.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", f"{year} {meeting['Name']} {session['Name']}".lower()).strip(
        "-"
    )
    target = out_dir / f"{slug}.jsonl"
    with open(target, "w", encoding="utf-8") as fh:
        for t, _, topic, data in messages:
            topic, data = normalize(topic, data)
            rec = {"ts": start_ms + int(t * 1000), "topic": topic, "data": data}
            fh.write(json.dumps(rec, separators=(",", ":")) + "\n")
    log.info("wrote %d messages to %s", len(messages), target)
    return target


def list_sessions(year: int, token: str | None = None) -> list[str]:
    lines = []
    for m in load_index(year, make_session(token)):
        sessions = [s for s in m.get("Sessions", []) if s.get("Key") != -1 and s.get("Name")]
        names = ", ".join(str(s["Name"]) for s in sessions)
        lines.append(f"{m.get('Number', '?'):>2}  {m.get('Name')}  ({m.get('Location')}): {names}")
    return lines

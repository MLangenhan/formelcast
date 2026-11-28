import json
from pathlib import Path

from relay.archive import find_session, parse_stream, split_line
from relay.replay import parse_fastf1_line, read_recording


def test_jsonl_recording(tmp_path: Path) -> None:
    f = tmp_path / "x.jsonl"
    lines = [
        {"ts": 1000, "topic": "TrackStatus", "data": {"Status": "1"}},
        {"ts": 3500, "topic": "TrackStatus", "data": {"Status": "4"}},
    ]
    f.write_text("\n".join(json.dumps(x) for x in lines) + "\nnot json\n")
    assert list(read_recording(f)) == [
        (0.0, "TrackStatus", {"Status": "1"}),
        (2.5, "TrackStatus", {"Status": "4"}),
    ]


def test_fastf1_recording(tmp_path: Path) -> None:
    f = tmp_path / "ff1.txt"
    snapshot = json.dumps({"Status": "1", "Message": "AllClear"})
    f.write_text(
        f"['TrackStatus', '{snapshot}', '']\n"
        "['TimingData', {'Lines': {'1': {'InPit': True}}}, '2024-03-02T15:00:00.000Z']\n"
        "['TimingData', {'Lines': {'1': {'InPit': False}}}, '2024-03-02T15:00:04.500Z']\n"
    )
    out = list(read_recording(f))
    assert out[0] == (0.0, "TrackStatus", {"Status": "1", "Message": "AllClear"})
    assert out[1] == (0.0, "TimingData", {"Lines": {"1": {"InPit": True}}})
    assert out[2] == (4.5, "TimingData", {"Lines": {"1": {"InPit": False}}})
    assert parse_fastf1_line("garbage") is None


def test_archive_stream_parsing() -> None:
    assert split_line('00:01:02.500{"a":1}') == (62.5, '{"a":1}')
    assert split_line('1.02:00:00.000{"a":1}') == (86400 + 7200.0, '{"a":1}')
    text = '﻿00:00:00.100{"Status":"1"}\r\n00:00:05.000{"Status":"4"}\r\n'
    assert parse_stream(text) == [(0.1, {"Status": "1"}), (5.0, {"Status": "4"})]


def test_find_session() -> None:
    meetings = [
        {
            "Name": "Italian Grand Prix",
            "Location": "Monza",
            "Number": 16,
            "Country": {"Name": "Italy"},
            "Sessions": [
                {"Key": 1, "Name": "Practice 1", "Path": "a/"},
                {"Key": 2, "Name": "Qualifying", "Path": "b/"},
                {"Key": 3, "Name": "Race", "Path": "c/"},
            ],
        }
    ]
    _, s = find_session(meetings, "monza", "race")
    assert s["Path"] == "c/"
    _, s = find_session(meetings, "16", "quali")
    assert s["Path"] == "b/"

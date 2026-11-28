from relay.client import COMPLETION, INVOCATION, TIMING_TOPICS, LiveClient, decode, encode
from relay.codec import compress_z
from relay.hub import Hub


def test_frame_codec() -> None:
    frame = encode({"type": 6}) + encode({"type": 1, "target": "feed", "arguments": []})
    assert decode(frame) == [{"type": 6}, {"type": 1, "target": "feed", "arguments": []}]
    assert decode("{}\x1e") == [{}]  # handshake response


def test_snapshot_and_feed_messages() -> None:
    hub = Hub("live")
    client = LiveClient(hub, TIMING_TOPICS)
    # Subscribe completion: the result is the snapshot {topic: data}
    client.handle(
        {
            "type": COMPLETION,
            "invocationId": "0",
            "result": {"TrackStatus": {"Status": "1"}, "LapCount": {"CurrentLap": 1}},
        }
    )
    # Server invocations "feed": [topic, data, timestamp]
    client.handle(
        {
            "type": INVOCATION,
            "target": "feed",
            "arguments": ["TrackStatus", {"Status": "4"}, "2026-11-28T18:56:19.123Z"],
        }
    )
    client.handle(
        {
            "type": INVOCATION,
            "target": "feed",
            "arguments": ["Position.z", compress_z({"Position": []}), "2026-11-28T18:56:19Z"],
        }
    )
    client.handle({"type": INVOCATION, "target": "somethingElse", "arguments": ["x", 1]})
    client.handle({"type": COMPLETION, "invocationId": "0", "error": "nope"})
    assert hub.current.topics["TrackStatus"] == {"Status": "4"}
    assert hub.current.topics["LapCount"] == {"CurrentLap": 1}
    assert hub.current.topics["Position"] == {"Position": []}
    assert [m.topic for m in hub.backlog] == ["TrackStatus", "LapCount", "TrackStatus", "Position"]


def test_topics_match_fastf1_names() -> None:
    for topic in (
        "DriverList",
        "TimingData",
        "TimingAppData",
        "TimingStats",
        "SessionInfo",
        "SessionStatus",
        "TrackStatus",
        "LapCount",
        "ExtrapolatedClock",
        "RaceControlMessages",
        "WeatherData",
    ):
        assert topic in TIMING_TOPICS

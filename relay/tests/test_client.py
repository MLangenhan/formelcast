import asyncio
import threading
from types import SimpleNamespace

from relay.client import TIMING_TOPICS, LiveClient
from relay.codec import compress_z
from relay.hub import Hub


async def test_callbacks_are_marshalled_to_the_loop() -> None:
    hub = Hub("live")
    client = LiveClient(hub, TIMING_TOPICS)
    client._loop = asyncio.get_running_loop()

    def signalr_thread() -> None:
        # Subscribe result: CompletionMessage with {topic: snapshot}
        client._on_subscribed(
            SimpleNamespace(
                result={"TrackStatus": {"Status": "1"}, "LapCount": {"CurrentLap": 1}}, error=None
            )
        )
        # Feed messages: [topic, data, timestamp]
        client._on_feed(["TrackStatus", {"Status": "4"}, "2024-01-01T00:00:00Z"])
        client._on_feed(["Position.z", compress_z({"Position": []}), "2024-01-01T00:00:00Z"])
        client._on_feed("unexpected")

    t = threading.Thread(target=signalr_thread)
    t.start()
    t.join()
    await asyncio.sleep(0.05)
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

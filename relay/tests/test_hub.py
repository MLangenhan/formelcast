import json

from relay.hub import Hub
from relay.state import TimingState


def test_backlog_and_snapshot_reconstruct_current() -> None:
    hub = Hub("fake", backlog_ms=10_000)
    for i in range(30):
        hub.publish("LapCount", {"CurrentLap": i}, ts=1_000_000 + i * 1000)
    hub.publish("TrackStatus", {"Status": "1"}, ts=1_000_000 + 30_000)
    # only the last ~10 s are kept in the backlog, the rest is folded into base
    assert all(m.ts >= 1_020_000 for m in hub.backlog)
    msgs = [json.loads(t) for t in hub.hello_messages(chunk=3)]
    assert [m["type"] for m in msgs[:2]] == ["hello", "snapshot"]
    assert msgs[-2]["type"] == "ready"
    rebuilt = TimingState(msgs[1]["state"])
    for m in msgs:
        if m["type"] == "backlog":
            for item in m["messages"]:
                rebuilt.apply(item["topic"], item["data"])
    assert rebuilt.topics == hub.current.topics


def test_broadcast_and_z_topics() -> None:
    from relay.codec import compress_z

    hub = Hub("live")
    got: list[dict] = []
    hub.listeners.add(lambda t: got.append(json.loads(t)))
    hub.publish("Position.z", compress_z({"Position": [1]}), ts=5)
    assert got == [{"type": "msg", "ts": 5, "topic": "Position", "data": {"Position": [1]}}]
    assert hub.current.topics["Position"] == {"Position": [1]}

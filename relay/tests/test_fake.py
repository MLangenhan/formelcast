import itertools

from relay.fake import Simulator, fmt_lap, fmt_sector
from relay.state import TimingState


def _run(session: str, seed: int, limit: int | None = None) -> TimingState:
    st = TimingState()
    events = Simulator(session=session, laps=12, seed=seed).events()
    for _, topic, data in itertools.islice(events, limit):
        st.apply(topic, data)
    return st


def test_formatting() -> None:
    assert fmt_lap(91.2345) == "1:31.234" or fmt_lap(91.2345) == "1:31.235"
    assert fmt_sector(29.5) == "29.500"
    assert fmt_sector(61.0) == "1:01.000"


def test_race_has_22_drivers_and_finishes() -> None:
    st = _run("race", 3)
    lines = st.topics["TimingData"]["Lines"]
    assert len(lines) == 22
    assert len(st.topics["DriverList"]) == 22
    positions = sorted(int(line["Position"]) for line in lines.values())
    assert positions == list(range(1, 23))
    assert st.topics["SessionStatus"]["Status"] == "Finalised"
    assert st.topics["LapCount"]["TotalLaps"] == 12
    leader = next(line for line in lines.values() if line["Position"] == "1")
    assert leader["NumberOfLaps"] == 12
    for line in lines.values():
        assert len(line["Sectors"]) == 3


def test_deterministic_with_seed() -> None:
    a = _run("race", 7, 3000).topics
    b = _run("race", 7, 3000).topics
    a.pop("SessionInfo"), b.pop("SessionInfo")
    rc_a, rc_b = a.pop("RaceControlMessages"), b.pop("RaceControlMessages")
    assert len(rc_a["Messages"]) == len(rc_b["Messages"])
    assert a["TimingData"] == b["TimingData"]


def test_quali_parts_and_knockouts() -> None:
    sim = Simulator(session="quali", seed=2, quali_parts=(300, 300, 300), quali_breaks=(200, 200))
    st = TimingState()
    for _, topic, data in sim.events():
        st.apply(topic, data)
    td = st.topics["TimingData"]
    assert td["SessionPart"] == 3
    knocked = [line for line in td["Lines"].values() if line.get("KnockedOut")]
    assert len(knocked) == 12
    assert all(int(line["Position"]) > 10 for line in knocked)

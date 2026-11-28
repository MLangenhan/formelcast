"""Synthetic F1 session generator (``--fake``).

Produces messages in the same shape as the real live timing feed (snapshot
first, then incremental diffs), so the dashboard can be developed without a
race weekend. All names, teams and the circuit are invented.

The simulation is event driven: every car schedules the end of its next
minisector. Sector ends update order, gaps and intervals; line crossings update
lap times, stints and the lap counter. Overtakes are limited by a simple
"dirty air" model so the order does not churn unrealistically.

The browser demo (``web/src/demo``) is a TypeScript port of this module.
"""

from __future__ import annotations

import functools
import heapq
import itertools
import random
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

# --- static data ------------------------------------------------------------

TEAMS: list[tuple[str, str, float]] = [
    # name, colour (hex without #), car pace offset (s / lap)
    ("Aurora Racing", "3A86FF", 0.00),
    ("Vortex GP", "FF5D73", 0.12),
    ("Halcyon Motorsport", "2EC4B6", 0.20),
    ("Kestrel Works", "FFB703", 0.28),
    ("Nordlicht Racing", "9B5DE5", 0.42),
    ("Basalt Engineering", "8D99AE", 0.55),
    ("Solenne Corse", "E63946", 0.63),
    ("Tidewater Racing", "06D6A0", 0.74),
    ("Ironbark GP", "F77F00", 0.86),
    ("Lumen Racing", "4CC9F0", 0.97),
    ("Cobalt Dynamics", "4361EE", 1.10),
]

DRIVERS: list[tuple[int, str, str, str, int]] = [
    # number, first name, last name, TLA, team index
    (3, "Elias", "Brandt", "BRA", 0),
    (17, "Mateo", "Ruiz", "RUI", 0),
    (8, "Noah", "Lindqvist", "LIN", 1),
    (21, "Aiko", "Tanaka", "TAN", 1),
    (5, "Luca", "Ferrante", "FER", 2),
    (33, "Jonas", "Weller", "WEL", 2),
    (12, "Theo", "Marchetti", "MAR", 3),
    (47, "Ravi", "Desai", "DES", 3),
    (9, "Oskar", "Halvorsen", "HAL", 4),
    (26, "Felix", "Navarro", "NAV", 4),
    (14, "Samuel", "Okafor", "OKA", 5),
    (61, "Henri", "Dubois", "DUB", 5),
    (7, "Kai", "Moreau", "MOR", 6),
    (19, "Leon", "Kowalski", "KOW", 6),
    (2, "Adrian", "Silva", "SIL", 7),
    (40, "Ivo", "Petrov", "PET", 7),
    (11, "Milan", "Horvat", "HOR", 8),
    (28, "Ethan", "Callahan", "CAL", 8),
    (6, "Nico", "Varga", "VAR", 9),
    (52, "Tomas", "Rinaldi", "RIN", 9),
    (24, "Yuki", "Saarinen", "SAA", 10),
    (88, "Diego", "Alvarez", "ALV", 10),
]

SECTOR_BASE = [29.4, 34.1, 26.8]  # seconds, ~1:30.3 lap
SEGMENTS = [7, 9, 8]
SPEED_POINTS = {"I1": (0, 3, 284.0), "I2": (1, 5, 262.0), "ST": (2, 2, 318.0)}
FL_SPEED = 296.0

COMPOUNDS = {"SOFT": (-0.65, 0.085), "MEDIUM": (0.0, 0.055), "HARD": (0.35, 0.035)}

SEG_YELLOW, SEG_GREEN, SEG_PURPLE, SEG_PIT = 2048, 2049, 2051, 2064

Emit = Callable[[str, Any], None]


# --- formatting -------------------------------------------------------------


def fmt_lap(t: float) -> str:
    m, s = divmod(t, 60.0)
    return f"{int(m)}:{s:06.3f}"


def fmt_sector(t: float) -> str:
    return fmt_lap(t) if t >= 60 else f"{t:.3f}"


def fmt_gap(t: float) -> str:
    return f"+{t:.3f}"


def fmt_clock(t: float) -> str:
    t = max(0, int(t))
    return f"{t // 3600:02d}:{t % 3600 // 60:02d}:{t % 60:02d}"


# --- model --------------------------------------------------------------------


@dataclass
class Car:
    idx: int
    num: str
    tla: str
    team: int
    skill: float
    speed_bonus: float
    grid: int
    compound: str = "MEDIUM"
    tyre_age: int = 0
    tyre_new: bool = True
    stint: int = 0
    stops_planned: list[tuple[int, str]] = field(default_factory=list)
    laps: int = 0
    sector: int = 0
    seg: int = 0
    lap_start: float = 0.0
    sector_start: float = 0.0
    sector_end: float = 0.0
    seg_ends: list[float] = field(default_factory=list)
    lap_target: float = 90.0
    lap_sectors: list[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])
    cross: list[float] = field(default_factory=list)
    best_lap: float | None = None
    pb_sectors: list[float | None] = field(default_factory=lambda: [None, None, None])
    pb_segments: list[list[float | None]] = field(
        default_factory=lambda: [[None] * n for n in SEGMENTS]
    )
    best_speeds: dict[str, float] = field(default_factory=dict)
    position: int = 0
    pit_lap: bool = False
    in_pit: bool = False
    pit_out: bool = False
    pit_stops: int = 0
    retired: bool = False
    finished: bool = False
    # qualifying
    mode: str = "garage"  # garage | out | push | in
    runs: list[float] = field(default_factory=list)
    push_left: int = 0
    part_best: list[float | None] = field(default_factory=lambda: [None, None, None])
    knocked_out: bool = False
    out_order: int = 0


class Simulator:
    """Event-driven synthetic session. Iterate :meth:`events` for messages."""

    def __init__(
        self,
        session: str = "race",
        laps: int = 50,
        seed: int | None = None,
        start: datetime | None = None,
        quali_parts: tuple[float, float, float] = (18 * 60, 15 * 60, 12 * 60),
        quali_breaks: tuple[float, float] = (7 * 60, 8 * 60),
    ) -> None:
        if session not in ("race", "quali"):
            raise ValueError("session must be 'race' or 'quali'")
        self.session = session
        self.total_laps = laps
        self.rng = random.Random(seed)
        self.start_utc = start or datetime.now(UTC)
        self.now = 0.0
        self._heap: list[tuple[float, int, Callable[[], None]]] = []
        self._seq = itertools.count()
        self._out: list[tuple[str, Any]] = []
        self.track_status = "1"
        self.sc_count = 0
        self.vsc_count = 0
        self.leader_lap = 0
        self.chequered = False
        self.done = False
        self.retired_count = 0
        self.overall_sectors: list[tuple[float, str] | None] = [None, None, None]
        self.overall_segments: list[list[float | None]] = [[None] * n for n in SEGMENTS]
        self.overall_lap: tuple[float, str] | None = None
        self.seg_weights = [[self.rng.uniform(0.7, 1.3) for _ in range(n)] for n in SEGMENTS]
        self.seg_weights = [[w / sum(ws) for w in ws] for ws in self.seg_weights]
        self.weather = {
            "air": self.rng.uniform(19, 27),
            "track": self.rng.uniform(30, 44),
            "hum": self.rng.uniform(40, 65),
            "wind": self.rng.uniform(0.5, 3.5),
            "dir": self.rng.uniform(0, 359),
        }
        self.rc_messages: list[dict[str, Any]] = []
        self.quali_parts = quali_parts
        self.quali_breaks = quali_breaks
        self.part = 1
        self.part_end = 0.0
        self.no_entries = [22, 16, 10]

        grid = list(range(len(DRIVERS)))
        self.cars: list[Car] = []
        for i, (num, _f, _l, tla, team) in enumerate(DRIVERS):
            self.cars.append(
                Car(
                    idx=i,
                    num=str(num),
                    tla=tla,
                    team=team,
                    skill=TEAMS[team][2] + self.rng.uniform(-0.15, 0.25),
                    speed_bonus=self.rng.uniform(-5, 5) - TEAMS[team][2] * 3,
                    grid=0,
                )
            )
        # Grid roughly by pace with some shuffle
        grid.sort(key=lambda i: self.cars[i].skill + self.rng.uniform(-0.35, 0.35))
        for pos, i in enumerate(grid, start=1):
            self.cars[i].grid = pos
            self.cars[i].position = pos
        self.order: list[Car] = sorted(self.cars, key=lambda c: c.grid)

    # --- infrastructure -------------------------------------------------

    def emit(self, topic: str, data: Any) -> None:
        self._out.append((topic, data))

    def at(self, t: float, fn: Callable[[], None]) -> None:
        heapq.heappush(self._heap, (t, next(self._seq), fn))

    def utc(self, t: float | None = None) -> str:
        dt = self.start_utc + timedelta(seconds=self.now if t is None else t)
        return dt.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"

    def events(self) -> Iterator[tuple[float, str, Any]]:
        """Yield ``(seconds since start, topic, data)`` in chronological order."""
        self._init_session()
        yield from ((0.0, t, d) for t, d in self._out)
        self._out.clear()
        while self._heap and not self.done:
            t, _, fn = heapq.heappop(self._heap)
            self.now = t
            fn()
            for topic, data in self._out:
                yield t, topic, data
            self._out.clear()

    def line(self, car: Car, data: dict[str, Any]) -> None:
        self.emit("TimingData", {"Lines": {car.num: data}})

    # --- snapshot ---------------------------------------------------------

    def _init_session(self) -> None:
        is_race = self.session == "race"
        self.emit(
            "SessionInfo",
            {
                "Meeting": {
                    "Key": 9001,
                    "Name": "Pitwall Demo Grand Prix",
                    "OfficialName": "Pitwall Demo Grand Prix (synthetic)",
                    "Location": "Testring Nord",
                    "Country": {"Key": 0, "Code": "XX", "Name": "Nowhere"},
                    "Circuit": {"Key": 0, "ShortName": "Testring"},
                },
                "Key": 9001 if is_race else 9000,
                "Type": "Race" if is_race else "Qualifying",
                "Name": "Race" if is_race else "Qualifying",
                "StartDate": self.utc(0)[:-5],
                "EndDate": self.utc(2 * 3600)[:-5],
                "GmtOffset": "00:00:00",
                "Path": "synthetic/",
            },
        )
        self.emit(
            "DriverList",
            {
                c.num: {
                    "RacingNumber": c.num,
                    "BroadcastName": f"{DRIVERS[c.idx][1][0]} {DRIVERS[c.idx][2].upper()}",
                    "FullName": f"{DRIVERS[c.idx][1]} {DRIVERS[c.idx][2].upper()}",
                    "Tla": c.tla,
                    "Line": c.position,
                    "TeamName": TEAMS[c.team][0],
                    "TeamColour": TEAMS[c.team][1],
                    "FirstName": DRIVERS[c.idx][1],
                    "LastName": DRIVERS[c.idx][2],
                    "Reference": f"SYNTH{c.num}",
                    "CountryCode": "XXX",
                }
                for c in self.cars
            },
        )
        lines: dict[str, Any] = {}
        for c in self.cars:
            entry: dict[str, Any] = {
                "Line": c.position,
                "Position": str(c.position),
                "ShowPosition": True,
                "RacingNumber": c.num,
                "Retired": False,
                "InPit": not is_race,
                "PitOut": False,
                "Stopped": False,
                "Status": 0,
                "NumberOfLaps": 0,
                "NumberOfPitStops": 0,
                "Sectors": [
                    {
                        "Stopped": False,
                        "Value": "",
                        "PreviousValue": "",
                        "Status": 0,
                        "OverallFastest": False,
                        "PersonalFastest": False,
                        "Segments": [{"Status": 0} for _ in range(n)],
                    }
                    for n in SEGMENTS
                ],
                "Speeds": {
                    k: {"Value": "", "Status": 0, "OverallFastest": False, "PersonalFastest": False}
                    for k in ("I1", "I2", "FL", "ST")
                },
                "BestLapTime": {"Value": ""},
                "LastLapTime": {
                    "Value": "",
                    "Status": 0,
                    "OverallFastest": False,
                    "PersonalFastest": False,
                },
            }
            if is_race:
                entry["GapToLeader"] = ""
                entry["IntervalToPositionAhead"] = {"Value": "", "Catching": False}
            else:
                entry["KnockedOut"] = False
                entry["Cutoff"] = False
                entry["BestLapTimes"] = [{"Value": ""} for _ in range(3)]
                entry["Stats"] = [
                    {"TimeDiffToFastest": "", "TimeDiffToPositionAhead": ""} for _ in range(3)
                ]
            lines[c.num] = entry
        timing: dict[str, Any] = {"Lines": lines, "Withheld": False}
        if not is_race:
            timing["SessionPart"] = 1
            timing["NoEntries"] = self.no_entries
            timing["CutOffTime"] = ""
            timing["CutOffPercentage"] = ""
        self.emit("TimingData", timing)

        app_lines: dict[str, Any] = {}
        for c in self.cars:
            if is_race:
                c.compound = self.rng.choice(["MEDIUM"] * 3 + ["SOFT", "HARD"])
                second = "HARD" if c.compound != "HARD" else "MEDIUM"
                stop1 = self.rng.randint(14, 24)
                c.stops_planned = [(stop1, second)]
                if self.rng.random() < 0.35:
                    c.stops_planned = [
                        (self.rng.randint(11, 17), "MEDIUM"),
                        (self.rng.randint(30, 38), "SOFT" if self.rng.random() < 0.5 else "HARD"),
                    ]
                c.stops_planned = [
                    (lap, cmp) for lap, cmp in c.stops_planned if lap < laps_cap(self)
                ]
                stints = [self._stint_entry(c)]
            else:
                c.compound = "SOFT"
                stints = []
            app_lines[c.num] = {
                "RacingNumber": c.num,
                "Line": c.position,
                "GridPos": str(c.grid) if is_race else "",
                "Stints": stints,
            }
        self.emit("TimingAppData", {"Lines": app_lines})
        self.emit(
            "TimingStats",
            {
                "Withheld": False,
                "SessionType": "Race" if is_race else "Qualifying",
                "Lines": {
                    c.num: {
                        "Line": c.position,
                        "RacingNumber": c.num,
                        "PersonalBestLapTime": {"Value": ""},
                        "BestSectors": [{"Value": ""} for _ in range(3)],
                        "BestSpeeds": {k: {"Value": ""} for k in ("I1", "I2", "FL", "ST")},
                    }
                    for c in self.cars
                },
            },
        )
        self.emit("TrackStatus", {"Status": "1", "Message": "AllClear"})
        self.emit("SessionStatus", {"Status": "Started"})
        self.emit("RaceControlMessages", {"Messages": []})
        self._weather()
        if is_race:
            self.emit("LapCount", {"CurrentLap": 1, "TotalLaps": self.total_laps})
            self.emit(
                "ExtrapolatedClock",
                {"Utc": self.utc(0), "Remaining": "02:00:00", "Extrapolating": True},
            )
            self.rc("Flag", "GREEN LIGHT - PIT EXIT OPEN", flag="GREEN", scope="Track")
            for c in self.cars:
                c.lap_start = c.sector_start = 0.0
                self._plan_lap(c, standing=True)
                self._plan_sector(c, 0.0)
        else:
            self._start_part(1)
        self.at(60.0, self._weather_tick)
        self.at(self.rng.uniform(60, 240), self._random_incident)

    def _stint_entry(self, c: Car) -> dict[str, Any]:
        return {
            "LapFlags": 0,
            "Compound": c.compound,
            "New": "true" if c.tyre_new else "false",
            "TyresNotChanged": "0",
            "TotalLaps": c.tyre_age,
            "StartLaps": c.tyre_age,
        }

    # --- race control / weather ------------------------------------------

    def rc(self, category: str, message: str, **extra: Any) -> None:
        msg: dict[str, Any] = {"Utc": self.utc()[:-5], "Category": category, "Message": message}
        if self.session == "race":
            msg["Lap"] = max(1, self.leader_lap + 1)
        for key, value in extra.items():
            msg[key[0].upper() + key[1:]] = value
        idx = len(self.rc_messages)
        self.rc_messages.append(msg)
        self.emit("RaceControlMessages", {"Messages": {str(idx): msg}})

    def _weather(self) -> None:
        w = self.weather
        self.emit(
            "WeatherData",
            {
                "AirTemp": f"{w['air']:.1f}",
                "Humidity": f"{w['hum']:.1f}",
                "Pressure": "1013.2",
                "Rainfall": "0",
                "TrackTemp": f"{w['track']:.1f}",
                "WindDirection": str(int(w["dir"])),
                "WindSpeed": f"{w['wind']:.1f}",
            },
        )

    def _weather_tick(self) -> None:
        w = self.weather
        w["air"] += self.rng.uniform(-0.15, 0.15)
        w["track"] += self.rng.uniform(-0.4, 0.4)
        w["hum"] = min(95, max(20, w["hum"] + self.rng.uniform(-0.6, 0.6)))
        w["wind"] = max(0, w["wind"] + self.rng.uniform(-0.3, 0.3))
        w["dir"] = (w["dir"] + self.rng.uniform(-8, 8)) % 360
        self._weather()
        self.at(self.now + 60.0, self._weather_tick)

    def _set_track(self, status: str, message: str) -> None:
        self.track_status = status
        self.emit("TrackStatus", {"Status": status, "Message": message})

    def _random_incident(self) -> None:
        if self.chequered:
            return
        running = [c for c in self.cars if not c.retired and not c.finished and c.mode != "garage"]
        roll = self.rng.random()
        if running and roll < 0.35:
            c = self.rng.choice(running)
            turn = self.rng.randint(1, 16)
            lap_txt = f" LAP {c.laps}" if self.session == "race" else ""
            self.rc(
                "Other",
                f"CAR {c.num} ({c.tla}) TIME {fmt_lap(c.lap_target)} DELETED - TRACK LIMITS AT "
                f"TURN {turn}{lap_txt} {self.utc()[11:19]}",
                racingNumber=c.num,
            )
        elif len(running) >= 2 and roll < 0.55:
            a, b = self.rng.sample(running, 2)
            turn = self.rng.randint(1, 16)
            self.rc(
                "Other",
                f"FIA STEWARDS: TURN {turn} INCIDENT INVOLVING CARS {a.num} ({a.tla}) AND "
                f"{b.num} ({b.tla}) NOTED - CAUSING A COLLISION",
            )
        elif self.track_status == "1" and roll < 0.8:
            sector = self.rng.randint(1, 18)
            self.rc(
                "Flag",
                f"YELLOW IN TRACK SECTOR {sector}",
                flag="YELLOW",
                scope="Sector",
                sector=sector,
            )
            self._set_track("2", "Yellow")

            def clear() -> None:
                if self.track_status == "2":
                    self.rc(
                        "Flag",
                        f"CLEAR IN TRACK SECTOR {sector}",
                        flag="CLEAR",
                        scope="Sector",
                        sector=sector,
                    )
                    self._set_track("1", "AllClear")

            self.at(self.now + self.rng.uniform(15, 40), clear)
        elif self.session == "race" and self.track_status == "1" and self.leader_lap > 2:
            if self.rng.random() < 0.5 and self.vsc_count < 2:
                self._vsc()
            elif self.sc_count < 1 and self.leader_lap < self.total_laps - 6:
                self._safety_car()
        self.at(self.now + self.rng.uniform(70, 260), self._random_incident)

    def _vsc(self) -> None:
        self.vsc_count += 1
        self.rc(
            "SafetyCar", "VIRTUAL SAFETY CAR DEPLOYED", status="DEPLOYED", mode="VIRTUAL SAFETY CAR"
        )
        self._set_track("6", "VSCDeployed")
        duration = self.rng.uniform(70, 150)

        def ending() -> None:
            self.rc(
                "SafetyCar", "VIRTUAL SAFETY CAR ENDING", status="ENDING", mode="VIRTUAL SAFETY CAR"
            )
            self._set_track("7", "VSCEnding")
            self.at(self.now + 12, green)

        def green() -> None:
            self.rc("Flag", "GREEN LIGHT - TRACK CLEAR", flag="GREEN", scope="Track")
            self._set_track("1", "AllClear")

        self.at(self.now + duration, ending)

    def _safety_car(self) -> None:
        self.sc_count += 1
        self.rc("SafetyCar", "SAFETY CAR DEPLOYED", status="DEPLOYED", mode="SAFETY CAR")
        self._set_track("4", "SCDeployed")
        sc_laps = self.rng.randint(3, 4)
        end_lap = self.leader_lap + sc_laps

        def check() -> None:
            if self.leader_lap >= end_lap:
                self.rc(
                    "SafetyCar", "SAFETY CAR IN THIS LAP", status="IN THIS LAP", mode="SAFETY CAR"
                )
                self._sc_in_lap = self.leader_lap
                self.at(self.now + 5, wait_line)
            else:
                self.at(self.now + 5, check)

        def wait_line() -> None:
            if self.leader_lap > self._sc_in_lap:
                self.rc("Flag", "GREEN LIGHT - TRACK CLEAR", flag="GREEN", scope="Track")
                self._set_track("1", "AllClear")
            else:
                self.at(self.now + 1, wait_line)

        self.at(self.now + 5, check)

    _sc_in_lap = 0

    # --- lap & sector planning --------------------------------------------

    def _pace_factor(self) -> float:
        return {"4": 1.42, "6": 1.33, "7": 1.2}.get(self.track_status, 1.0)

    def _plan_lap(self, c: Car, standing: bool = False) -> None:
        base = sum(SECTOR_BASE)
        off, deg = COMPOUNDS[c.compound]
        fuel = 0.032 * max(0, self.total_laps - c.laps) if self.session == "race" else 0.0
        t = base + c.skill + off + deg * c.tyre_age + fuel + self.rng.gauss(0, 0.18)
        if self.session == "quali":
            t -= 1.4  # low fuel, max attack
            if c.mode == "out":
                t *= 1.28
            elif c.mode == "in":
                t *= 1.33
            if c.mode == "push" and self.rng.random() < 0.15:
                t += self.rng.uniform(0.3, 1.5)  # mistake
            t -= 0.15 * (self.part - 1)  # track evolution
        if standing:
            t += 2.5 + c.grid * 0.12
        if self.rng.random() < 0.04:
            t += self.rng.uniform(0.4, 2.5)  # lock-up / traffic
        c.lap_target = t
        weights = [s * (1 + self.rng.gauss(0, 0.006)) for s in SECTOR_BASE]
        total = sum(weights)
        c.lap_sectors = [t * w / total for w in weights]

    def _car_ahead(self, c: Car) -> Car | None:
        pos = self.order.index(c)
        return self.order[pos - 1] if pos > 0 else None

    def _plan_sector(self, c: Car, start: float) -> None:
        s = c.sector
        dur = c.lap_sectors[s] * self._pace_factor()
        if c.pit_lap and s == 2:
            dur += self.rng.uniform(18.5, 21.5) + (
                self.rng.uniform(1, 4) if self.rng.random() < 0.1 else 0
            )
        if c.in_pit and s == 0 and c.pit_out:
            dur += 1.0
        end = start + dur
        if self.session == "race":
            ahead = self._car_ahead(c)
            k = len(c.cross)
            if ahead is not None and not ahead.retired and len(ahead.cross) in (k, k + 1):
                ahead_end = ahead.cross[k] if len(ahead.cross) > k else ahead.sector_end
                sc = self.track_status in ("4", "6", "7")
                if sc and self.track_status == "4":
                    end = min(end, start + c.lap_sectors[s] * 1.15)  # close up behind SC
                gap = 0.65 if sc else 0.25
                if end < ahead_end + gap:
                    pace_delta = ahead.lap_target - c.lap_target
                    can_pass = (
                        not sc
                        and not c.pit_lap
                        and (
                            ahead.pit_lap
                            or ahead.in_pit
                            or self.rng.random() < min(0.6, 0.12 + 0.35 * max(0, pace_delta))
                        )
                    )
                    if not can_pass:
                        end = ahead_end + gap + self.rng.uniform(0, 0.2)
        c.sector_start = start
        c.sector_end = end
        dur = end - start
        w = [wi * max(0.5, 1 + self.rng.gauss(0, 0.015)) for wi in self.seg_weights[s]]
        total = sum(w)
        acc = start
        c.seg_ends = []
        for wi in w:
            acc += dur * wi / total
            c.seg_ends.append(acc)
        c.seg_ends[-1] = end
        c.seg = 0
        self.at(c.seg_ends[0], lambda: self._on_segment(c))

    # --- events -------------------------------------------------------------

    def _seg_status(self, c: Car, s: int, i: int, t: float) -> int:
        status = SEG_YELLOW
        pb = c.pb_segments[s][i]
        if pb is None or t < pb:
            c.pb_segments[s][i] = t
            status = SEG_GREEN
        ob = self.overall_segments[s][i]
        if ob is None or t < ob:
            self.overall_segments[s][i] = t
            status = SEG_PURPLE
        return status

    def _on_segment(self, c: Car) -> None:
        if c.retired or self.done:
            return
        s, i = c.sector, c.seg
        prev = c.seg_ends[i - 1] if i > 0 else c.sector_start
        seg_time = c.seg_ends[i] - prev
        pit_seg = (c.pit_lap and s == 2 and i >= SEGMENTS[2] - 3) or (
            c.pit_out and s == 0 and i == 0
        )
        slow = self.track_status in ("4", "6", "7") or c.mode in ("out", "in")
        if pit_seg:
            status = SEG_PIT
        elif slow:
            status = SEG_YELLOW
        else:
            status = self._seg_status(c, s, i, seg_time)
        data: dict[str, Any] = {"Sectors": {str(s): {"Segments": {str(i): {"Status": status}}}}}
        if c.pit_lap and s == 2 and i == SEGMENTS[2] - 3:
            c.in_pit = True
            data["InPit"] = True
        if c.pit_out and s == 0 and i == 1:
            c.pit_out = False
            data["PitOut"] = False
        if s == 0 and i == 0 and c.mode == "out" and self.session == "quali":
            data["PitOut"] = False
            data["InPit"] = False
        # speed traps
        for key, (ps, pi, base) in SPEED_POINTS.items():
            if ps == s and pi == i and not pit_seg:
                self._speed(c, key, base, data)
        self.line(c, data)

        if i + 1 < len(c.seg_ends):
            c.seg += 1
            self.at(c.seg_ends[c.seg], lambda: self._on_segment(c))
        else:
            self._on_sector_end(c)

    def _speed(self, c: Car, key: str, base: float, data: dict[str, Any]) -> None:
        v = base + c.speed_bonus + self.rng.gauss(0, 2.2)
        if self.track_status in ("4", "6", "7") or c.mode in ("out", "in"):
            v -= self.rng.uniform(60, 90)
        v = round(v)
        pb = c.best_speeds.get(key)
        personal = pb is None or v > pb
        overall = personal and all(v > o.best_speeds.get(key, 0) for o in self.cars if o is not c)
        data.setdefault("Speeds", {})[key] = {
            "Value": str(v),
            "Status": 0,
            "OverallFastest": overall,
            "PersonalFastest": personal,
        }
        if personal:
            c.best_speeds[key] = v
            ranking = sorted(
                (o for o in self.cars if key in o.best_speeds),
                key=lambda o: -o.best_speeds[key],
            )
            self.emit(
                "TimingStats",
                {
                    "Lines": {
                        o.num: {
                            "BestSpeeds": {
                                key: {"Value": str(int(o.best_speeds[key])), "Position": n}
                            }
                        }
                        for n, o in enumerate(ranking, start=1)
                    }
                },
            )

    def _sector_entry(self, c: Car, s: int, t: float) -> dict[str, Any]:
        personal = False
        overall = False
        valid = (
            not (c.pit_lap and s == 2)
            and not (c.pit_out and s == 0)
            and c.mode
            not in (
                "out",
                "in",
            )
        )
        if valid:
            pb = c.pb_sectors[s]
            if pb is None or t < pb:
                c.pb_sectors[s] = t
                personal = True
            ob = self.overall_sectors[s]
            if personal and (ob is None or t < ob[0]):
                prev_holder = ob[1] if ob else None
                self.overall_sectors[s] = (t, c.num)
                overall = True
                if prev_holder and prev_holder != c.num:
                    self.line(
                        self._car(prev_holder),
                        {"Sectors": {str(s): {"OverallFastest": False}}},
                    )
            if personal:
                self._emit_best_sectors(s)
        return {
            "Value": fmt_sector(t),
            "Status": 0,
            "OverallFastest": overall,
            "PersonalFastest": personal,
        }

    def _emit_best_sectors(self, s: int) -> None:
        ranking = sorted(
            (o for o in self.cars if o.pb_sectors[s] is not None),
            key=lambda o: o.pb_sectors[s] or 0,
        )
        self.emit(
            "TimingStats",
            {
                "Lines": {
                    o.num: {
                        "BestSectors": {
                            str(s): {"Value": fmt_sector(o.pb_sectors[s] or 0), "Position": n}
                        }
                    }
                    for n, o in enumerate(ranking, start=1)
                }
            },
        )

    def _car(self, num: str) -> Car:
        return next(c for c in self.cars if c.num == num)

    def _on_sector_end(self, c: Car) -> None:
        s = c.sector
        t = c.sector_end - c.sector_start
        c.cross.append(c.sector_end)
        entry = self._sector_entry(c, s, t)
        sectors: dict[str, Any] = {str(s): entry}
        if s == 0:
            for other in (1, 2):
                sectors[str(other)] = {
                    "Value": "",
                    "OverallFastest": False,
                    "PersonalFastest": False,
                }
        data: dict[str, Any] = {"Sectors": sectors}

        if self.session == "race":
            self._reorder()
            data.update(self._gaps(c))
        self.line(c, data)

        if s < 2:
            c.sector += 1
            self._plan_sector(c, c.sector_end)
        else:
            self._on_lap_end(c)

    def _gaps(self, c: Car) -> dict[str, Any]:
        k = len(c.cross) - 1
        leader = self.order[0]
        if leader is c:
            lap_txt = f"LAP {min(self.total_laps, c.laps + (1 if c.sector == 2 else 0) + 1)}"
            return {
                "GapToLeader": lap_txt,
                "IntervalToPositionAhead": {"Value": lap_txt, "Catching": False},
            }
        gap = self._diff(c, leader, k)
        ahead = self._car_ahead(c)
        interval = self._diff(c, ahead, k) if ahead else ""
        catching = False
        if ahead is not None and len(ahead.cross) > k and k >= 3 and len(ahead.cross) > k - 3:
            prev = c.cross[k - 3] - ahead.cross[k - 3] if len(c.cross) > k - 3 else 0
            now = c.cross[k] - ahead.cross[k]
            catching = now < prev - 0.05
        return {
            "GapToLeader": gap,
            "IntervalToPositionAhead": {"Value": interval, "Catching": catching},
        }

    @staticmethod
    def _diff(c: Car, other: Car, k: int) -> str:
        if len(other.cross) <= k:
            return ""
        laps_down = (len(other.cross) - 1 - k) // 3
        if laps_down >= 1 and other.cross[k + 3 * laps_down] < c.cross[k]:
            return f"{laps_down}L"
        return fmt_gap(max(0.0, c.cross[k] - other.cross[k]))

    def _reorder(self) -> None:
        def key(c: Car) -> tuple[int, int, float]:
            if c.retired:
                return (1, -c.out_order, 0.0)
            return (0, -len(c.cross), c.cross[-1] if c.cross else c.grid * 0.01)

        new_order = sorted(self.cars, key=key)
        self._apply_order(new_order)

    def _apply_order(self, new_order: list[Car]) -> None:
        changed: list[Car] = []
        for pos, car in enumerate(new_order, start=1):
            if car.position != pos:
                car.position = pos
                changed.append(car)
        self.order = new_order
        if changed:
            self.emit(
                "TimingData",
                {
                    "Lines": {
                        c.num: {"Line": c.position, "Position": str(c.position)} for c in changed
                    }
                },
            )
            self.emit("DriverList", {c.num: {"Line": c.position} for c in changed})
            self.emit("TimingAppData", {"Lines": {c.num: {"Line": c.position} for c in changed}})
            self.emit("TimingStats", {"Lines": {c.num: {"Line": c.position} for c in changed}})

    def _on_lap_end(self, c: Car) -> None:
        lap_time = c.sector_end - c.lap_start
        c.laps += 1
        c.tyre_age += 1
        data: dict[str, Any] = {"NumberOfLaps": c.laps}
        counted = c.mode == "push" or self.session == "race"
        deleted = self.session == "quali" and c.mode == "push" and self.rng.random() < 0.06
        personal = overall = False
        if counted and not deleted and not c.pit_lap:
            if c.best_lap is None or lap_time < c.best_lap:
                c.best_lap = lap_time
                personal = True
                data["BestLapTime"] = {"Value": fmt_lap(lap_time), "Lap": c.laps}
                self.emit(
                    "TimingStats",
                    {
                        "Lines": {
                            c.num: {
                                "PersonalBestLapTime": {"Value": fmt_lap(lap_time), "Lap": c.laps}
                            }
                        }
                    },
                )
            if personal and (self.overall_lap is None or lap_time < self.overall_lap[0]):
                prev = self.overall_lap[1] if self.overall_lap else None
                self.overall_lap = (lap_time, c.num)
                overall = True
                if prev and prev != c.num:
                    self.line(self._car(prev), {"LastLapTime": {"OverallFastest": False}})
            self._rank_pb_laps()
        data["LastLapTime"] = {
            "Value": fmt_lap(lap_time),
            "Status": 0,
            "OverallFastest": overall,
            "PersonalFastest": personal,
        }
        # finish line speed
        if not c.pit_lap and c.mode not in ("in",):
            self._speed(c, "FL", FL_SPEED, data)
        # reset minisectors for the new lap
        starts = [c.lap_start, c.cross[-3], c.cross[-2]]
        sectors: dict[str, Any] = {}
        for s, n in enumerate(SEGMENTS):
            sectors[str(s)] = {
                "PreviousValue": fmt_sector(c.cross[-3 + s] - starts[s]),
                "Segments": {str(i): {"Status": 0} for i in range(n)},
            }
        data["Sectors"] = sectors

        if self.session == "race":
            self._lap_end_race(c, data)
        else:
            self._lap_end_quali(c, data, lap_time, deleted)

    def _rank_pb_laps(self) -> None:
        ranking = sorted(
            (o for o in self.cars if o.best_lap is not None), key=lambda o: o.best_lap or 0
        )
        self.emit(
            "TimingStats",
            {
                "Lines": {
                    o.num: {"PersonalBestLapTime": {"Position": n}}
                    for n, o in enumerate(ranking, start=1)
                }
            },
        )

    def _lap_end_race(self, c: Car, data: dict[str, Any]) -> None:
        if c.pit_lap:
            c.pit_lap = False
            c.pit_stops += 1
            c.stint += 1
            _, compound = c.stops_planned.pop(0)
            c.compound = compound
            c.tyre_age = 0
            c.tyre_new = True
            c.pit_out = True
            c.in_pit = False
            data.update({"NumberOfPitStops": c.pit_stops, "PitOut": True, "InPit": False})
            self.emit(
                "TimingAppData",
                {"Lines": {c.num: {"Stints": {str(c.stint): self._stint_entry(c)}}}},
            )
        else:
            self.emit(
                "TimingAppData",
                {"Lines": {c.num: {"Stints": {str(c.stint): {"TotalLaps": c.tyre_age}}}}},
            )
        self.line(c, data)

        if self.order[0] is c and not self.chequered:
            self.leader_lap = c.laps
            if c.laps >= self.total_laps:
                self.chequered = True
                self.rc("Flag", "CHEQUERED FLAG", flag="CHEQUERED", scope="Track")
                self.emit(
                    "ExtrapolatedClock",
                    {
                        "Utc": self.utc(),
                        "Remaining": fmt_clock(7200 - self.now),
                        "Extrapolating": False,
                    },
                )
            else:
                self.emit("LapCount", {"CurrentLap": c.laps + 1})
        if self.chequered:
            c.finished = True
            if all(o.finished or o.retired for o in self.cars):
                self.emit("SessionStatus", {"Status": "Finished"})
                self.at(self.now + 30, self._finalise)
            return

        # retirement
        if c.laps > 1 and self.rng.random() < 0.0035 and self.retired_count < 3:
            self._retire(c)
            return
        if c.stops_planned and c.laps + 1 == c.stops_planned[0][0]:
            c.pit_lap = True
        c.lap_start = c.sector_end
        c.sector = 0
        self._plan_lap(c)
        self._plan_sector(c, c.sector_end)

    def _retire(self, c: Car) -> None:
        c.retired = True
        self.retired_count += 1
        c.out_order = self.retired_count
        self.line(c, {"Retired": True, "Stopped": True, "InPit": False})
        self.rc("Other", f"CAR {c.num} ({c.tla}) STOPPED ON TRACK", racingNumber=c.num)
        self._reorder()
        if self.track_status == "1" and self.rng.random() < 0.6 and self.vsc_count < 2:
            self._vsc()

    def _finalise(self) -> None:
        self.emit("SessionStatus", {"Status": "Finalised"})
        self.done = True

    # --- qualifying -------------------------------------------------------

    def _start_part(self, part: int) -> None:
        self.part = part
        length = self.quali_parts[part - 1]
        self.part_end = self.now + length
        self.emit("TimingData", {"SessionPart": part})
        self.emit("SessionStatus", {"Status": "Started"})
        self.emit(
            "ExtrapolatedClock",
            {"Utc": self.utc(), "Remaining": fmt_clock(length), "Extrapolating": True},
        )
        self.rc("Flag", "GREEN LIGHT - PIT EXIT OPEN", flag="GREEN", scope="Track")
        active = [c for c in self.cars if not c.knocked_out]
        for c in active:
            c.mode = "garage"
            first = self.now + self.rng.uniform(20, min(length * 0.4, 360))
            last = self.part_end - self.rng.uniform(250, 330)
            c.runs = [first, last] if last - first > 260 else [last]
            self.at(c.runs.pop(0), functools.partial(self._start_run, c))
        self.at(self.part_end, self._end_part)

    def _start_run(self, c: Car) -> None:
        if self.now >= self.part_end or c.knocked_out:
            return
        c.mode = "out"
        c.push_left = 2 if self.rng.random() < 0.25 else 1
        c.tyre_new = True
        c.tyre_age = 0
        stint_idx = c.stint
        c.stint += 1
        self.emit(
            "TimingAppData", {"Lines": {c.num: {"Stints": {str(stint_idx): self._stint_entry(c)}}}}
        )
        self.line(c, {"InPit": False, "PitOut": True})
        c.lap_start = self.now
        c.sector = 0
        self._plan_lap(c)
        self._plan_sector(c, self.now)

    def _lap_end_quali(self, c: Car, data: dict[str, Any], lap_time: float, deleted: bool) -> None:
        part_idx = self.part - 1
        if c.mode == "push" and not deleted:
            pb = c.part_best[part_idx]
            if pb is None or lap_time < pb:
                c.part_best[part_idx] = lap_time
                data.setdefault("BestLapTimes", {})[str(part_idx)] = {
                    "Value": fmt_lap(lap_time),
                    "Lap": c.laps,
                }
        self.emit(
            "TimingAppData",
            {"Lines": {c.num: {"Stints": {str(max(0, c.stint - 1)): {"TotalLaps": c.tyre_age}}}}},
        )
        if deleted:
            self.rc(
                "Other",
                f"CAR {c.num} ({c.tla}) TIME {fmt_lap(lap_time)} DELETED - TRACK LIMITS AT TURN "
                f"{self.rng.randint(1, 16)} {self.utc()[11:19]}",
                racingNumber=c.num,
            )
        self.line(c, data)
        if c.mode == "push" and not deleted:
            self._quali_order()

        # next lap mode
        if c.mode == "out":
            c.mode = "push"
        elif c.mode == "push":
            c.push_left -= 1
            if c.push_left <= 0 or self.now > self.part_end:
                c.mode = "in"
        elif c.mode == "in":
            c.mode = "garage"
            self.line(c, {"InPit": True})
            if c.runs:
                self.at(max(self.now + 90, c.runs.pop(0)), lambda: self._start_run(c))
            return
        if c.mode == "push" and self.now > self.part_end:
            c.mode = "in"
        c.lap_start = c.sector_end
        c.sector = 0
        self._plan_lap(c)
        self._plan_sector(c, c.sector_end)

    def _quali_order(self) -> None:
        p = self.part - 1
        active = [c for c in self.cars if not c.knocked_out]
        out = sorted((c for c in self.cars if c.knocked_out), key=lambda c: c.position)
        active.sort(key=lambda c: (c.part_best[p] is None, c.part_best[p] or 0, c.position))
        new_order = active + out
        self._apply_order(new_order)
        fastest = active[0].part_best[p] if active and active[0].part_best[p] else None
        stats: dict[str, Any] = {}
        for i, c in enumerate(active):
            best = c.part_best[p]
            if best is None or fastest is None:
                continue
            prev = active[i - 1].part_best[p] if i > 0 else None
            stats[c.num] = {
                "Stats": {
                    str(p): {
                        "TimeDiffToFastest": "" if i == 0 else fmt_gap(best - fastest),
                        "TimeDiffToPositionAhead": ""
                        if i == 0 or prev is None
                        else fmt_gap(best - prev),
                    }
                }
            }
        if stats:
            self.emit("TimingData", {"Lines": stats})

    def _end_part(self) -> None:
        self.rc("Flag", "CHEQUERED FLAG", flag="CHEQUERED", scope="Track")
        self.emit(
            "ExtrapolatedClock",
            {"Utc": self.utc(), "Remaining": "00:00:00", "Extrapolating": False},
        )
        self.at(self.now + 150, self._after_part)

    def _after_part(self) -> None:
        # cars still out finish their laps; anything after this is ignored
        self._quali_order()
        if self.part == 3:
            self.emit("SessionStatus", {"Status": "Finished"})
            self.at(self.now + 30, self._finalise)
            return
        keep = self.no_entries[self.part]
        active = [c for c in self.order if not c.knocked_out]
        for c in active[keep:]:
            c.knocked_out = True
        self.line_bulk({c.num: {"KnockedOut": True} for c in active[keep:]})
        self.emit("SessionStatus", {"Status": "Inactive"})
        brk = self.quali_breaks[self.part - 1] - 150
        nxt = self.quali_parts[self.part]
        self.emit(
            "ExtrapolatedClock",
            {"Utc": self.utc(), "Remaining": fmt_clock(nxt), "Extrapolating": False},
        )
        part = self.part + 1
        self.at(self.now + max(30, brk), lambda: self._start_part(part))

    def line_bulk(self, lines: dict[str, Any]) -> None:
        self.emit("TimingData", {"Lines": lines})


def laps_cap(sim: Simulator) -> int:
    return sim.total_laps - 2


def iter_events(
    session: str = "race", laps: int = 50, seed: int | None = None
) -> Iterator[tuple[float, str, Any]]:
    """Convenience wrapper used by the CLI and tests."""
    return Simulator(session=session, laps=laps, seed=seed).events()


__all__ = ["Simulator", "fmt_gap", "fmt_lap", "fmt_sector", "iter_events"]

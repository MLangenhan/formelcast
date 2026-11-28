"""Command line interface.

python -m relay live                        # live feed, record, forward
python -m relay replay recordings\\x.jsonl   # replay a recording
python -m relay replay x.jsonl --speed 4 --start 35m
python -m relay fake                        # synthetic session (also: --fake)
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import logging
import os
import sys
from collections.abc import Awaitable, Callable
from datetime import datetime
from pathlib import Path

from . import __version__
from .client import TELEMETRY_TOPICS, TIMING_TOPICS, LiveClient
from .fake import Simulator
from .hub import Hub, Recorder
from .player import play
from .replay import read_recording
from .server import DEFAULT_ORIGINS, RelayServer
from .timeparse import parse_duration

log = logging.getLogger("relay")

PACKAGE_ROOT = Path(__file__).resolve().parent.parent


def _env_bool(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes", "on")


def _common(p: argparse.ArgumentParser) -> None:
    p.add_argument("--host", default=os.environ.get("PITWALL_HOST", "127.0.0.1"))
    p.add_argument("--port", type=int, default=int(os.environ.get("PITWALL_PORT", "8765")))
    p.add_argument(
        "--allow-origin",
        action="append",
        default=[],
        metavar="ORIGIN",
        help="additional allowed browser origin, e.g. https://pitwall.vercel.app "
        "(repeatable, * wildcard allowed; also PITWALL_ALLOWED_ORIGINS, comma separated)",
    )
    p.add_argument(
        "--backlog",
        default=os.environ.get("PITWALL_BACKLOG", "full"),
        help="how much history new clients receive: 'full' (default) or a duration like 10m",
    )
    p.add_argument("--log-level", default=os.environ.get("PITWALL_LOG_LEVEL", "INFO"))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m relay", description="Pitwall relay")
    parser.add_argument("--version", action="version", version=f"pitwall-relay {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    live = sub.add_parser("live", help="connect to the F1 live timing feed")
    _common(live)
    live.add_argument(
        "--auth",
        action="store_true",
        default=_env_bool("PITWALL_F1_AUTH"),
        help="sign in with an F1 account (needs the [auth] extra)",
    )
    live.add_argument(
        "--telemetry",
        action="store_true",
        help="also subscribe to CarData.z and Position.z (needs --auth)",
    )
    live.add_argument("--no-record", action="store_true", help="do not write a recording")
    live.add_argument(
        "--out",
        default=str(PACKAGE_ROOT / "recordings"),
        help="directory for recordings (default: relay/recordings)",
    )
    live.add_argument(
        "--stall-timeout",
        type=float,
        default=120.0,
        help="reconnect if no data arrives for this many seconds",
    )

    rep = sub.add_parser("replay", help="replay a recording")
    _common(rep)
    rep.add_argument("file")
    rep.add_argument("--speed", type=float, default=1.0)
    rep.add_argument("--start", default="0", help="start offset, e.g. 35m, 1h05m, 90s")
    rep.add_argument("--loop", action="store_true", help="start over when finished")

    fake = sub.add_parser("fake", help="generate a synthetic session")
    _common(fake)
    fake.add_argument("--session", choices=["race", "quali"], default="race")
    fake.add_argument("--laps", type=int, default=50)
    fake.add_argument("--speed", type=float, default=1.0)
    fake.add_argument("--start", default="0", help="fast-forward, e.g. 20m")
    fake.add_argument("--seed", type=int, default=None)
    fake.add_argument("--loop", action="store_true", help="start a new session when finished")
    fake.add_argument("--record", action="store_true", help="also write a recording")
    fake.add_argument("--out", default=str(PACKAGE_ROOT / "recordings"))

    arc = sub.add_parser(
        "archive", help="download a past session from the F1 archive as a recording"
    )
    arc.add_argument("year", type=int)
    arc.add_argument("meeting", nargs="?", help="e.g. Bahrain, Monza or the round number")
    arc.add_argument("session", nargs="?", help="e.g. Race, Qualifying, Sprint, 'Practice 1'")
    arc.add_argument("--out", default=str(PACKAGE_ROOT / "recordings"))
    arc.add_argument(
        "--auth",
        action="store_true",
        default=_env_bool("PITWALL_F1_AUTH"),
        help="sign in with an F1 account (required by the archive)",
    )
    arc.add_argument("--log-level", default="INFO")
    return parser


def _normalize_argv(argv: list[str]) -> list[str]:
    commands = {"live", "replay", "fake", "archive"}
    if "--fake" in argv and not commands.intersection(argv):
        argv = [a for a in argv if a != "--fake"]
        return ["fake", *argv]
    return argv


def _origins(args: argparse.Namespace) -> list[str]:
    env = [o for o in os.environ.get("PITWALL_ALLOWED_ORIGINS", "").split(",") if o.strip()]
    return [*DEFAULT_ORIGINS, *env, *args.allow_origin]


def _backlog_ms(value: str) -> int | None:
    if value.strip().lower() in ("full", "all", ""):
        return None
    return int(parse_duration(value) * 1000)


def _recording_path(out: str, kind: str) -> str:
    Path(out).mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    return str(Path(out) / f"{stamp}-{kind}.jsonl")


async def _serve(hub: Hub, args: argparse.Namespace, job: Callable[[], Awaitable[None]]) -> None:
    server = RelayServer(hub, args.host, args.port, _origins(args))
    await server.start()
    beat = asyncio.create_task(server.heartbeat())
    try:
        await job()
        log.info("source finished, still serving the final state (Ctrl+C to quit)")
        await asyncio.Event().wait()
    finally:
        beat.cancel()
        await server.close()
        if hub.recorder is not None:
            hub.recorder.close()


def run(args: argparse.Namespace) -> None:
    if args.command == "archive":
        run_archive(args)
        return
    backlog = _backlog_ms(args.backlog)

    if args.command == "live":
        topics = list(TIMING_TOPICS)
        if args.telemetry:
            topics += TELEMETRY_TOPICS
        hub = Hub("live", "livetiming.formula1.com", backlog)
        if not args.no_record:
            hub.recorder = Recorder(_recording_path(args.out, "live"))
        client = LiveClient(hub, topics, auth=args.auth, stall_timeout=args.stall_timeout)
        asyncio.run(_serve(hub, args, client.run))

    elif args.command == "replay":
        path = Path(args.file)
        if not path.exists() and (PACKAGE_ROOT / "recordings" / path).exists():
            path = PACKAGE_ROOT / "recordings" / path
        if not path.exists():
            sys.exit(f"recording not found: {args.file}")
        start = parse_duration(args.start)
        hub = Hub("replay", path.name, backlog)

        async def replay_job() -> None:
            while True:
                hub.set_status("connected", f"replay {path.name} x{args.speed:g}")
                n = await play(hub, read_recording(path), speed=args.speed, start=start)
                log.info("replay finished (%d messages)", n)
                if not args.loop:
                    hub.set_status("ended", "replay finished")
                    return
                await asyncio.sleep(5)
                hub.reset()

        asyncio.run(_serve(hub, args, replay_job))

    elif args.command == "fake":
        start = parse_duration(args.start)
        hub = Hub("fake", f"synthetic {args.session}", backlog)
        if args.record:
            hub.recorder = Recorder(_recording_path(args.out, f"fake-{args.session}"))

        async def fake_job() -> None:
            seed = args.seed
            while True:
                hub.set_status("connected", f"synthetic {args.session} x{args.speed:g}")
                sim = Simulator(session=args.session, laps=args.laps, seed=seed)
                n = await play(hub, sim.events(), speed=args.speed, start=start)
                log.info("synthetic session finished (%d messages)", n)
                if not args.loop:
                    hub.set_status("ended", "synthetic session finished")
                    return
                await asyncio.sleep(10)
                hub.reset()
                seed = None if seed is None else seed + 1

        asyncio.run(_serve(hub, args, fake_job))


def run_archive(args: argparse.Namespace) -> None:
    from . import archive
    from .client import make_token_factory

    factory = make_token_factory(args.auth)
    token = factory() if factory else None
    try:
        if not args.meeting:
            for line in archive.list_sessions(args.year, token):
                print(line)
            return
        if not args.session:
            sys.exit("please also name the session, e.g. Race or Qualifying")
        target = archive.download(args.year, args.meeting, args.session, Path(args.out), token)
    except (LookupError, OSError) as exc:
        sys.exit(f"archive: {exc}")
    print(f"\nReplay with:  python -m relay replay {target.name}")


def main(argv: list[str] | None = None) -> None:
    with contextlib.suppress(ImportError):
        from dotenv import load_dotenv

        load_dotenv(PACKAGE_ROOT / ".env")
        load_dotenv()
    args = build_parser().parse_args(_normalize_argv(list(sys.argv[1:] if argv is None else argv)))
    logging.basicConfig(
        level=getattr(logging, str(args.log_level).upper(), logging.INFO),
        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
    log.info("pitwall relay %s (%s)", __version__, args.command)
    try:
        run(args)
    except KeyboardInterrupt:
        log.info("bye")
    except OSError as exc:
        # 98 = EADDRINUSE (Linux), 48 (macOS), 10048 (Windows)
        if exc.errno in (48, 98, 10048):
            sys.exit(
                f"Port {getattr(args, 'port', '?')} ist belegt. Läuft das Relay schon? "
                "Beende es oder nimm einen anderen Port mit --port."
            )
        raise


if __name__ == "__main__":
    main()

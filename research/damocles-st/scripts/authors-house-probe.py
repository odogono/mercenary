#!/usr/bin/env python3
"""Authors House on DION: its door key and the AUTHOR'S CHAIR (#1047).

Research instrumentation, not a payload writer. Boots the rehosted ``dion-2-3``
pose, which carries slots 151, 181 and 183 and not DOOR KEY A (slot 30), and
plays a timeline against the machine. Each event is a stop ``at`` VBLs after
the first: the stop saves the whole of RAM and a screenshot, then makes the
event's writes, which the next stop sees. The stops chain through VBL
breakpoints and debugger script files, as ``lift-ride-probe.py`` does, because
Hatari's command FIFO stops being read partway through longer runs.

An event's writes:

``teleport``  ``[x, z]``: the world pose longs ``$7AB2``/``$7ABA`` set to
              Authors House local units plus its origin (``$85A0``, ``$7F2E``
              in cell 14-13, the origin a live rebind gives). Only the pose is
              written. The game does not rebind the cell on a written pose, so
              a teleport lands outside the cell's central half, where no region
              clamps the eye, and the walk in rebinds it the way a player's does.
``yaw``       the pose yaw ``$7AC2``. 0 walks −Z, ``$100`` −X, ``$300`` +X.
``stick``     the joystick soft-copy ``$79C2``: ``up``, ``down``, ``left``,
              ``right`` or ``none``.
``key``       a make code in the ACIA handler's mailbox ``$05558C``: ``b``
              (board), ``l`` (leave), ``up`` (Take: the dispatcher routes the
              arrow alone) or ``enter`` (keypad Enter: Open).
``carry``     a list of slots written as the whole Carried Stack, in the shape
              ``endgame-probe.py``'s ``carry`` gives a taken object.

Every write is recorded in ``result.json`` with the stop it was made at.

Usage (from the repository root):

  research/damocles-st/.venv/bin/python research/damocles-st/scripts/authors-house-probe.py \\
      --plan research/damocles-st/scenarios/authors-house/west-wall.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

LAB_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB_ROOT))

from damocleslab.catalogue import hatari_memstate_ram  # noqa: E402
from damocleslab.core import LabError, validate_image  # noqa: E402
from damocleslab.laboratory import (  # noqa: E402
    _fifo_send,
    _run_id,
    load_configuration,
    resolve_images,
    resolve_roms_root,
)
from damocleslab.runtime import build_hatari_command, headless_env, retarget_memstate  # noqa: E402
from damocleslab.toolchain import discover_toolchain  # noqa: E402

REPO = LAB_ROOT.parents[1]
WORK_ROOT = LAB_ROOT / "work"
SNAPSHOT = LAB_ROOT / "snapshots" / "rehosted" / "dion-2-3.sav"

POSE_X, POSE_Y, POSE_Z = 0x7AB2, 0x7AB6, 0x7ABA   # world longs
YAW = 0x7AC2
LOCAL_X, LOCAL_Z = 0x79A8, 0x79B0                  # structure-local words
ORIGIN_X, ORIGIN_Z = 0x7AF2, 0x7AF4                # structure origin, low words
STRUCTURE = 0x7AF0
REGION = 0x7AFC
REGION_COUNT = 0x7B32
REGION_FLAGS = 0x7B34
REGIONS = 0xB23C                                   # 14 bytes a region: flags, x0 x1 z0 z1
CELL = 0x7B5C
KEY_BASE = 0x7AFB
STICK = 0x79C2
MAILBOX = 0x5558C
OCCUPANCY = 0x7AAE                                 # 1 on foot, 0 boarded
BOARDED = 0x7AB0
SELECTED, MEASURE = 0x7B46, 0x7B42
STACK_COUNT, STACK = 0x61CC, 0x61CE
HANDLING = 0x6FAA
ASSOCIATION = 0x73A8
POSITION = (0x63A8, 0x67A8, 0x6BA8)
ATTACHMENT = 0x5A40                                # + slot: control word, latch, override, key
MESSAGE = 0x7B98
GATE = 0x7BA0
VBL_CLOCK = 0x51D96
FLOOR = 0x7AC4
THROTTLE = 0x7BAC
PANEL = 0x785E                                     # the open object, panel mode, index
SEATED = 0x7A90                                    # $7AB0 a pass late; Open tests it

DOORS = (0x3EC, 0x3F0, 0x3F4, 0x3F8, 0x3FC)
WATCHED = (14, 101, 234, 30)
SCAN = {"b": 0x30, "l": 0x26, "up": 0x48, "enter": 0x72}
STICK_BITS = {"up": 0x01, "down": 0x02, "left": 0x04, "right": 0x08, "none": 0}

# DION cell 14-13 ($DE): the high words of its cell, and the origin a live rebind gives
# Authors House ($7AF2/$7AF4), where the port also places it.
CELL_HIGH = (0x0CC2, 0x052F)
ORIGIN = (0x85A0, 0x7F2E)


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _s(ram: bytes, address: int, size: int) -> int:
    return int.from_bytes(ram[address:address + size], "big", signed=True)


def _u(ram: bytes, address: int, size: int) -> int:
    return int.from_bytes(ram[address:address + size], "big")


def _text(ram: bytes, address: int) -> str:
    if not 0 < address < len(ram):
        return ""
    end = ram.find(b"\x00", address, min(len(ram), address + 400))
    return ram[address:end if end > 0 else address + 80].decode("ascii", errors="replace").strip()


def regions(ram: bytes) -> list[dict]:
    out = []
    for index in range(_u(ram, REGION_COUNT, 2) + 1):
        base = REGIONS + 14 * index
        out.append({"index": index, "flags": f"0x{_u(ram, base, 2):04x}",
                    "bounds": [_s(ram, base + 2 + 2 * k, 2) for k in range(4)]})
    return out


def decode(ram: bytes) -> dict:
    message = _u(ram, MESSAGE, 4)
    count = _u(ram, STACK_COUNT, 2)
    x, z = _s(ram, POSE_X, 4), _s(ram, POSE_Z, 4)
    return {
        "vbl": _u(ram, VBL_CLOCK, 4),
        "pose": [x, _s(ram, POSE_Y, 4), z],
        "poseLocal": [(x & 0xFFFF) - _u(ram, ORIGIN_X, 2), (z & 0xFFFF) - _u(ram, ORIGIN_Z, 2)],
        "yaw": f"0x{_u(ram, YAW, 2):04x}",
        "floor": _u(ram, FLOOR, 2),
        "cell": f"0x{_u(ram, CELL, 2):02x}",
        "structure": _u(ram, STRUCTURE, 2),
        "origin": [f"0x{_u(ram, ORIGIN_X, 2):04x}", f"0x{_u(ram, ORIGIN_Z, 2):04x}"],
        "local": [_s(ram, LOCAL_X, 2), _s(ram, LOCAL_Z, 2)],
        "region": _u(ram, REGION, 2),
        "regionFlags": f"0x{_u(ram, REGION_FLAGS, 2):04x}",
        "keyBase": f"0x{ram[KEY_BASE]:02x}",
        "occupancy": _u(ram, OCCUPANCY, 2),
        "boarded": _s(ram, BOARDED, 2),
        "throttle": f"0x{_u(ram, THROTTLE, 2):04x}",
        "selected": _u(ram, SELECTED, 4) // 4,
        "measure": _s(ram, MEASURE, 2),
        "stack": list(ram[STACK:STACK + min(count, 24)]),
        "doors": {f"0x{slot:03x}": ram[ATTACHMENT + slot:ATTACHMENT + slot + 4].hex()
                  for slot in DOORS},
        "residents": {slot: {"handling": f"0x{ram[HANDLING + 4 * slot]:02x}",
                             "association": f"0x{_u(ram, ASSOCIATION + 4 * slot, 4):08x}",
                             "position": [_s(ram, base + 4 * slot, 4) for base in POSITION]}
                      for slot in WATCHED},
        "gate": _u(ram, GATE, 2),
        "panel": f"0x{_u(ram, PANEL, 4):08x}",
        "seated": _s(ram, SEATED, 2),
        "messageText": _text(ram, message),
        "stick": ram[STICK],
    }


def _w(address: int, value: int, size: int) -> tuple[str, str]:
    data = (value & ((1 << 8 * size) - 1)).to_bytes(size, "big")
    return f"w ${address:x} {' '.join(f'{byte:02x}' for byte in data)}", f"${address:x}={data.hex()}"


def writes_for(event: dict, baseline: bytes) -> list[tuple[str, str]]:
    out = []
    if "teleport" in event:
        lx, lz = event["teleport"]
        out += [_w(POSE_X, (CELL_HIGH[0] << 16) + ORIGIN[0] + lx, 4),
                _w(POSE_Z, (CELL_HIGH[1] << 16) + ORIGIN[1] + lz, 4)]
    if "yaw" in event:
        out.append(_w(YAW, event["yaw"], 2))
    if "stick" in event:
        out.append(_w(STICK, STICK_BITS[event["stick"]], 1))
    if "key" in event:
        out.append(_w(MAILBOX, SCAN[event["key"]], 1))
    if "carry" in event:
        slots = event["carry"]
        out += [_w(STACK_COUNT, len(slots), 2)]
        out += [_w(STACK + index, slot, 1) for index, slot in enumerate(slots)]
        for index, slot in enumerate(slots):
            out += [_w(HANDLING - 1 + 4 * slot, 0x31, 1),
                    _w(HANDLING + 4 * slot, baseline[HANDLING + 4 * slot] | 0x80, 1),
                    _w(ASSOCIATION + 4 * slot, 0x78010010 | index << 8, 4),
                    _w(POSITION[0] + 4 * slot, 0x81D5, 4),
                    _w(POSITION[1] + 4 * slot, 0x12C * index, 4),
                    _w(POSITION[2] + 4 * slot, 0x1831C, 4)]
    return out


def write_chain(run: Path, plan: list[dict], baseline: bytes) -> list[dict]:
    """One debugger script per event; each saves RAM, makes its writes and arms the next."""
    events = sorted(plan, key=lambda event: event["at"])
    applied = []
    for index, event in enumerate(events):
        stop = f"{index:03d}-{event.get('label', 'stop')}"
        lines = ["setopt hex",
                 f"savebin {(run / f'{stop}.ram').resolve()} 0 $100000",
                 f"screenshot {(run / f'{stop}.png').resolve()}"]
        writes = writes_for(event, baseline)
        lines += [line for line, _ in writes]
        applied.append({"stop": stop, "at": event["at"], "writes": [w for _, w in writes]})
        if index + 1 < len(events):
            gap = events[index + 1]["at"] - event["at"]
            if gap < 1:
                raise LabError(f"events {index} and {index + 1} are not in VBL order")
            # The script runs under `setopt hex`, so the gap carries its radix.
            lines.append(f'b VBL = "VBL+${gap:x}" :once :quiet :file '
                         f"{(run / f'chain-{index + 1:03d}.txt').resolve()}")
            lines.append("c")
        else:
            lines.append("quit")
        (run / f"chain-{index:03d}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return applied


def run(args: argparse.Namespace, plan: list[dict]) -> dict:
    authority, config = load_configuration()
    program, tos = resolve_images(authority, resolve_roms_root(args.roms))
    validate_image(program, authority["programImage"], label="Working Authority STX")
    validate_image(tos, authority["tosImage"], label="TOS image")
    hatari, toolchain = discover_toolchain(config)
    source = args.snapshot.resolve(strict=True)
    run_directory = WORK_ROOT / _run_id(f"authors-house-{args.plan_name}")
    run_directory.mkdir(parents=True)
    # The captures name the Hatari.app bundle's tos.img, which the restore needs to find.
    snapshot = run_directory / "retargeted.sav"
    retargeted = retarget_memstate(source, snapshot, tos=tos, program=program)
    baseline = hatari_memstate_ram(snapshot.read_bytes())
    if baseline != hatari_memstate_ram(source.read_bytes()):
        raise LabError("retargeting the memstate changed its RAM")
    applied = write_chain(run_directory, plan, baseline)
    fifo = run_directory / "cmd.fifo"
    (run_directory / "play.txt").write_text("c\n", encoding="utf-8")
    command = build_hatari_command(
        hatari_binary=hatari, tos=tos, disk_a=program,
        machine_model=config["machineModel"], memsize_mib=config["memsizeMiB"],
        parse_script=run_directory / "play.txt", fast_forward=args.fast_forward,
        statusbar=False, cmd_fifo=fifo, extra_args=["--memstate", str(snapshot)],
    )
    result: dict = {
        "generatedAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "plan": args.plan_name,
        "events": plan,
        "runDirectory": str(run_directory.relative_to(REPO)),
        "snapshot": {"path": str(source.relative_to(REPO)) if source.is_relative_to(REPO)
                     else str(source), "sha256": _sha256(source.read_bytes()),
                     "retargetedPaths": retargeted},
        "probe": {"path": str(Path(__file__).resolve().relative_to(REPO)),
                  "sha256": _sha256(Path(__file__).read_bytes())},
        "toolchain": toolchain.as_dict(),
        "fastForward": args.fast_forward,
        "writes": applied,
    }
    process = subprocess.Popen(command, stdin=subprocess.DEVNULL,
                               stdout=(run_directory / "hatari.log").open("wb"),
                               stderr=subprocess.STDOUT, env=os.environ | headless_env())
    rows: list[dict] = []
    try:
        for _ in range(200):
            if fifo.exists():
                break
            if process.poll() is not None:
                raise LabError(f"Hatari exited before the FIFO; inspect {run_directory}")
            time.sleep(0.05)
        else:
            raise LabError("Hatari did not create the command FIFO")
        with fifo.open("w", encoding="utf-8") as handle:
            time.sleep(args.settle)
            if process.poll() is not None:
                raise LabError(f"Hatari exited during the restore; inspect {run_directory}")
            first = (run_directory / "chain-000.txt").resolve()
            _fifo_send(handle, [f'hatari-debug b VBL = "VBL+1" :once :quiet :file {first}'])
            last = run_directory / f"{applied[-1]['stop']}.ram"
            deadline = time.monotonic() + args.timeout
            while process.poll() is None and time.monotonic() < deadline:
                if last.is_file() and last.stat().st_size == 0x100000:
                    break
                time.sleep(0.2)
            time.sleep(0.5)
    except BrokenPipeError:
        pass
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()
        fifo.unlink(missing_ok=True)
        for entry in applied:
            path = run_directory / f"{entry['stop']}.ram"
            if not path.is_file() or path.stat().st_size != 0x100000:
                break
            ram = path.read_bytes()
            state = decode(ram)
            state["sample"] = entry["stop"]
            state["ramSha256"] = _sha256(ram)
            rows.append(state)
        if rows:
            result["regions"] = regions(ram)
        result["samples"] = rows
        (run_directory / "result.json").write_text(json.dumps(result, indent=2) + "\n")
    if len(rows) != len(applied):
        raise LabError(f"{len(rows)} of {len(applied)} stops reached; see {run_directory}")
    return result


def summarise(result: dict) -> None:
    print(f"run {result['runDirectory']}")
    for s in result["samples"]:
        doors = " ".join(f"{k[2:]}:{v}" for k, v in s["doors"].items())
        print(f"{s['sample']:<20} vbl {s['vbl']:>6} cell {s['cell']} st {s['structure']:>3} "
              f"pose {s['poseLocal'][0]:>6},{s['poseLocal'][1]:>6} loc {s['local'][0]:>6},{s['local'][1]:>6} "
              f"yaw {s['yaw']} rg {s['region']:>2} {s['regionFlags']} occ {s['occupancy']} "
              f"brd {s['boarded']:>3} sel {s['selected']:>3}/{s['measure']:>5} stk {s['stack']} "
              f"{doors} pan {s['panel']} | {s['messageText'][:40]}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--plan", type=Path, required=True, help="a JSON file of events")
    parser.add_argument("--snapshot", type=Path, default=SNAPSHOT)
    parser.add_argument("--roms", type=Path, default=None)
    parser.add_argument("--settle", type=float, default=3.0)
    parser.add_argument("--timeout", type=float, default=600.0)
    parser.add_argument("--no-fast-forward", dest="fast_forward", action="store_false")
    args = parser.parse_args()
    plan = json.loads(args.plan.read_text())
    args.plan_name = args.plan.stem
    summarise(run(args, plan))


if __name__ == "__main__":
    try:
        main()
    except (LabError, OSError, subprocess.TimeoutExpired) as error:
        raise SystemExit(f"error: {error}") from error

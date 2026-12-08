#!/usr/bin/env python3
"""LAWSON BANK HQ Floor 10 vault door key check on ERIS (#1247).

Research instrumentation, not a payload writer. Boots ``eris-spaceport-onfoot.sav``
(on ERIS Capital City, carrying nothing), teleports into cell ``$CF`` (``15-12``,
LAWSON BANK HQ) outside its central half so the walk in binds the cell naturally,
rides the lift to Floor 10 (Basement, key ``b``), and walks up to the Floor 10
vault door (``structure-010908`` slot ``$03F8``, control ``$42F0``).

Two cases run from the same snapshot:

- ``no-key``: empty Carried Stack (proves whether the vault door stays shut and
  raises ``LOCKED`` without slot 32).
- ``with-key``: slot 32 (``DOOR KEY A``) written into the Carried Stack at stop 0
  (proves whether carrying slot 32 opens the vault door and lets the player into
  region 5).

Usage (from the repository root, via ``scripts/remote-run.sh`` on almere):

  scripts/remote-run.sh -- sh -c 'cd ../research/damocles-st && \\
    .venv/bin/python scripts/lawson-bank-vault-probe.py --case no-key --case with-key'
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
SNAPSHOT = LAB_ROOT / "snapshots" / "eris-spaceport-onfoot.sav"

POSE_X, POSE_Y, POSE_Z = 0x7AB2, 0x7AB6, 0x7ABA
YAW = 0x7AC2
LOCAL_X, LOCAL_Z = 0x79A8, 0x79B0
ORIGIN_X, ORIGIN_Z = 0x7AF2, 0x7AF4
STRUCTURE = 0x7AF0
REGION = 0x7AFC
REGION_FLAGS = 0x7B34
CELL = 0x7B5C
KEY_BASE = 0x7AFB
FLOOR = 0x7AC4
STICK = 0x79C2
MAILBOX = 0x5558C
STACK_COUNT, STACK = 0x61CC, 0x61CE
HANDLING = 0x6FAA
ASSOCIATION = 0x73A8
POSITION = (0x63A8, 0x67A8, 0x6BA8)
ATTACHMENT = 0x5A40
LABEL_SLOT_3F8 = 0xCD39  # $CD35 - (-8 >> 1) = $CD39 for slot $03F8
LABEL_SLOT_3FC = 0xCD37  # $CD35 - (-4 >> 1) = $CD37 for slot $03FC
MESSAGE = 0x7B98
GATE = 0x7BA0
VBL_CLOCK = 0x51D96

DOORS = (0x3F8, 0x3FC)
SCAN = {"b": 0x30}
STICK_BITS = {"up": 0x01, "down": 0x02, "left": 0x04, "right": 0x08, "none": 0}

# ERIS Capital City cell $CF (15-12), LAWSON BANK HQ:
# Spaceport is cell $87 (07-08) at high words (0x0047, 0x0088), so $CF is (0x004F, 0x008C).
# Cell $CF's $ABDC offsets (+58, +30) * 30 + $8000 give origin ($86CC, $8384).
CELL_HIGH = (0x004F, 0x008C)
ORIGIN = (0x86CC, 0x8384)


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


def _w(address: int, value: int, size: int) -> tuple[str, str]:
    data = (value & ((1 << 8 * size) - 1)).to_bytes(size, "big")
    return f"w ${address:x} {' '.join(f'{byte:02x}' for byte in data)}", f"${address:x}={data.hex()}"


def build_plan(carry_key: bool) -> list[dict]:
    first: dict = {
        "at": 0,
        "label": "teleport-outside-cf",
        # Outside central half (Z low word $8384 - 17500 = $3F28 < $4000); walk +Z into cell.
        "teleport": [0, -17500],
        "yaw": 0x200,
        "stick": "up",
    }
    if carry_key:
        first["carry"] = [32]
    return [
        first,
        # Cell $CF is bound; land in Floor 0 hallway (region 4) facing the lift door (+Z) and walk in.
        {"at": 40, "label": "bound-cf-walk-to-lift", "teleport": [430, 260], "yaw": 0x200, "stick": "up"},
        # Lift door ($3FC) has opened and we walked into the lift car (region 8, $2001); press B.
        {"at": 230, "label": "in-lift-press-b", "stick": "none", "key": "b"},
        # Lift has arrived at Floor 10 (structure-010908); inspect Floor 10 bind and $CD39.
        {"at": 450, "label": "floor10-bound"},
        # Floor 10 lift door ($3FC) is open; walk -Z out of the lift car.
        {"at": 560, "label": "leave-lift", "yaw": 0, "stick": "up"},
        # Out in region 2 (x~430, z~150); turn -X toward the vault hallway (region 3).
        {"at": 640, "label": "turn-west", "yaw": 0x100, "stick": "up"},
        # In front of the vault door (x~0, z~150, inside slot $3F8 prox box); turn -Z and walk at it.
        {"at": 730, "label": "face-vault", "yaw": 0, "stick": "up"},
        {"at": 850, "label": "at-vault"},
        {"at": 960, "label": "past-or-clamped", "stick": "none"},
    ]


def writes_for(event: dict, baseline: bytes) -> list[tuple[str, str]]:
    out = []
    if "teleport" in event:
        lx, lz = event["teleport"]
        out += [_w(POSE_X, (CELL_HIGH[0] << 16) + ((ORIGIN[0] + lx) & 0xFFFF), 4),
                _w(POSE_Z, (CELL_HIGH[1] << 16) + ((ORIGIN[1] + lz) & 0xFFFF), 4),
                _w(LOCAL_X, lx, 2),
                _w(LOCAL_Z, lz, 2)]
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


def decode(ram: bytes) -> dict:
    message = _u(ram, MESSAGE, 4)
    count = _u(ram, STACK_COUNT, 2)
    x, z = _s(ram, POSE_X, 4), _s(ram, POSE_Z, 4)
    return {
        "vbl": _u(ram, VBL_CLOCK, 4),
        "poseLocal": [(x & 0xFFFF) - _u(ram, ORIGIN_X, 2), (z & 0xFFFF) - _u(ram, ORIGIN_Z, 2)],
        "local": [_s(ram, LOCAL_X, 2), _s(ram, LOCAL_Z, 2)],
        "floor": _u(ram, FLOOR, 2),
        "cell": f"0x{_u(ram, CELL, 2):02x}",
        "structure": _u(ram, STRUCTURE, 2),
        "region": _u(ram, REGION, 2),
        "regionFlags": f"0x{_u(ram, REGION_FLAGS, 2):04x}",
        "keyBase": f"0x{ram[KEY_BASE]:02x}",
        "label3f8": f"0x{ram[LABEL_SLOT_3F8]:02x} ({chr(ram[LABEL_SLOT_3F8]) if 32 <= ram[LABEL_SLOT_3F8] < 127 else '?'})",
        "label3fc": f"0x{ram[LABEL_SLOT_3FC]:02x} ({chr(ram[LABEL_SLOT_3FC]) if 32 <= ram[LABEL_SLOT_3FC] < 127 else '?'})",
        "stack": list(ram[STACK:STACK + min(count, 24)]),
        "doors": {f"0x{slot:03x}": ram[ATTACHMENT + slot:ATTACHMENT + slot + 4].hex()
                  for slot in DOORS},
        "gate": _u(ram, GATE, 2),
        "messageText": _text(ram, message),
    }


def write_chain(run_dir: Path, plan: list[dict], baseline: bytes) -> list[dict]:
    events = sorted(plan, key=lambda event: event["at"])
    applied = []
    for index, event in enumerate(events):
        stop = f"{index:03d}-{event['label']}"
        lines = ["setopt hex",
                 f"savebin {(run_dir / f'{stop}.ram').resolve()} 0 $100000",
                 f"screenshot {(run_dir / f'{stop}.png').resolve()}"]
        writes = writes_for(event, baseline)
        lines += [line for line, _ in writes]
        applied.append({"stop": stop, "at": event["at"], "writes": [w for _, w in writes]})
        if index + 1 < len(events):
            gap = events[index + 1]["at"] - event["at"]
            lines.append(f'b VBL = "VBL+${gap:x}" :once :quiet :file '
                         f"{(run_dir / f'chain-{index + 1:03d}.txt').resolve()}")
            lines.append("c")
        else:
            lines.append("quit")
        (run_dir / f"chain-{index:03d}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return applied


def run_case(args: argparse.Namespace, case_name: str) -> dict:
    authority, config = load_configuration()
    program, tos = resolve_images(authority, resolve_roms_root(args.roms))
    validate_image(program, authority["programImage"], label="Working Authority STX")
    validate_image(tos, authority["tosImage"], label="TOS image")
    hatari, toolchain = discover_toolchain(config)
    source = args.snapshot.resolve(strict=True)
    run_directory = WORK_ROOT / _run_id(f"lawson-bank-vault-{case_name}")
    run_directory.mkdir(parents=True)
    snapshot = run_directory / "retargeted.sav"
    retargeted = retarget_memstate(source, snapshot, tos=tos, program=program, relative_to=Path.cwd())
    baseline = hatari_memstate_ram(snapshot.read_bytes())
    plan = build_plan(carry_key=(case_name == "with-key"))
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
        "case": case_name,
        "runDirectory": str(run_directory.relative_to(REPO)),
        "snapshot": {"path": str(source.relative_to(REPO)) if source.is_relative_to(REPO)
                     else str(source), "sha256": _sha256(source.read_bytes()),
                     "retargetedPaths": retargeted},
        "probe": {"path": str(Path(__file__).resolve().relative_to(REPO)),
                  "sha256": _sha256(Path(__file__).read_bytes())},
        "toolchain": toolchain.as_dict(),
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
                raise LabError(f"Hatari exited before FIFO; inspect {run_directory}")
            time.sleep(0.05)
        else:
            raise LabError("Hatari did not create command FIFO")
        with fifo.open("w", encoding="utf-8") as handle:
            time.sleep(args.settle)
            if process.poll() is not None:
                raise LabError(f"Hatari exited during restore; inspect {run_directory}")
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
        result["samples"] = rows
        (run_directory / "result.json").write_text(json.dumps(result, indent=2) + "\n")
    if len(rows) != len(applied):
        raise LabError(f"{len(rows)} of {len(applied)} stops reached; see {run_directory}")
    return result


def summarise(result: dict) -> None:
    print(f"=== {result['case']} ({result['runDirectory']}) ===")
    for s in result["samples"]:
        doors = " ".join(f"{k[2:]}:{v}" for k, v in s["doors"].items())
        print(f"{s['sample']:<24} vbl {s['vbl']:>6} cell {s['cell']} fl {s['floor']:>2} "
              f"base {s['keyBase']} $cd39 {s['label3f8']:<8} "
              f"loc {s['local'][0]:>6},{s['local'][1]:>6} rg {s['region']:>2} {s['regionFlags']} "
              f"stk {s['stack']} {doors} | {s['messageText'][:32]}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--case", action="append", choices=["no-key", "with-key"], required=True)
    parser.add_argument("--snapshot", type=Path, default=SNAPSHOT)
    parser.add_argument("--roms", type=Path, default=None)
    parser.add_argument("--settle", type=float, default=3.0)
    parser.add_argument("--timeout", type=float, default=300.0)
    parser.add_argument("--no-fast-forward", dest="fast_forward", action="store_false")
    args = parser.parse_args()
    for case in args.case:
        summarise(run_case(args, case))


if __name__ == "__main__":
    try:
        main()
    except (LabError, OSError, subprocess.TimeoutExpired) as error:
        raise SystemExit(f"error: {error}") from error

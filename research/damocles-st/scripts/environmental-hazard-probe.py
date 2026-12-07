#!/usr/bin/env python3
"""Verify Damocles Environmental Hazards, protective suits, and T/P panel gauges.

Research instrumentation for #1209, not a gameplay port or a payload writer.
Three modes:
  decode      Offline check of code/table SHA-256s in pinned first-world RAM
              and T/P gauge + hazard state across all rehosted memstates.
  checkpoint  Runs `$0543FA` (hazard evaluator) and `$058F2C` (temp/pressure &
              emergency escape) on Hatari's real 68000 with interrupts held.
  timeline    Runs live Hatari with ordinary interrupts for the 500-VBL cold
              countdown to Damocles Death State, indoor pause, and live `$527CC`
              T/P gauge stepping in both screen buffers.

All generated debugger scripts, RAM captures, and results stay in ignored work/.
"""
from __future__ import annotations

import argparse
import errno
import hashlib
import json
import os
from pathlib import Path
import select
import struct
import subprocess
import sys
import time

LAB_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = LAB_ROOT.parents[1]
sys.path.insert(0, str(LAB_ROOT))

from damocleslab.catalogue import hatari_memstate_ram  # noqa: E402
from damocleslab.core import LabError, file_hash, validate_image  # noqa: E402
from damocleslab.laboratory import (  # noqa: E402
    WORK_ROOT, _run_id, load_configuration, resolve_images,
)
from damocleslab.runtime import (  # noqa: E402
    build_hatari_command, headless_env, retarget_memstate,
)
from damocleslab.toolchain import discover_toolchain  # noqa: E402

FIRST_WORLD_RAM = (
    WORK_ROOT / "observe-first-world-20260818T101013Z-c5a32b7d" / "observed.ram"
)
REHOSTED_DIR = LAB_ROOT / "snapshots" / "rehosted"

ENV_TABLE_START = 0x00865C
ENV_TABLE_END = 0x0086D8  # 31 entries (30 Bodies + VOID) * 4 bytes

EVAL_ENTRY = 0x0543FA
CALC_ENTRY = 0x058F2C
ESCAPE_ENTRY = 0x05581C
TICKER_ENTRY = 0x050F0E
GAUGE_ENTRY = 0x0527CC

ASSOC_A = 0x6FA8
STRING_TABLE = 0x070000

# Protective item slots (bit 7 of byte at $6FAA + slot*4 = carried).
SLOT_SUNSHADE = 92
SLOT_ELECTRIC_FIRE = 124
SLOT_PRESSURE_SUIT_A = 134
SLOT_ACME_UNIVERSAL = 135
SLOT_HEAT_RESIST_SUIT = 136
SLOT_THERMAL_UNDIES = 137
SLOT_PRESSURE_SUIT_B = 144

PROTECTIVE_SLOTS = (
    SLOT_SUNSHADE,
    SLOT_ELECTRIC_FIRE,
    SLOT_PRESSURE_SUIT_A,
    SLOT_ACME_UNIVERSAL,
    SLOT_HEAT_RESIST_SUIT,
    SLOT_THERMAL_UNDIES,
    SLOT_PRESSURE_SUIT_B,
)

# Row offset table and dual framebuffer bases for T, P, and Inventory gauges ($0527CC).
ROW_OFFSET_TABLE = 0x043190
T_BUF0, T_BUF1, T_BIT, T_ROWS = 0x07D8C2, 0x06D8C2, 1, 48    # planes 1 & 2 (+0 and +2), x=6
P_BUF0, P_BUF1, P_BIT, P_ROWS = 0x07D95B, 0x06D95B, 6, 48    # plane 1, x=313
INV_BUF0, INV_BUF1, INV_BIT, INV_ROWS = 0x07E3C3, 0x06E3C3, 5, 20  # plane 1, x=202

WORDS = {
    "temp": 0x787E,
    "pressure": 0x7880,
    "tempDrawn": 0x527C6,
    "pressureDrawn": 0x527C8,
    "inventoryGauge": 0x787C,
    "inventoryDrawn": 0x527CA,
    "dayFlag": 0x7A4E,
    "hazardState": 0x7A64,
    "hazardStartVbl": 0x7A66,
    "hazardCode": 0x7A7C,
    "soundCountdown": 0x7A78,
    "body": 0x7AA8,
    "mode": 0x7AAE,
    "craftSlot": 0x7AB0,
    "altHi": 0x7AB6,
    "contact": 0x7ACA,
    "regionFlags": 0x7B34,
    "escapeFlag": 0x7B0C,
    "speedExp": 0x797A,
    "vblCounter": 0x51D98,
    "pauseGate": 0x7A26,
    "messageGate": 0x7BA0,
}

LONGS = {
    "soundVectorC": 0x4BF58,
    "soundVectorA": 0x4BF54,
    "thrust": 0x7BAC,
    "messagePointer": 0x7B98,
    "envRecord": 0x794A,
}


def _u16(ram: bytes, addr: int) -> int:
    return struct.unpack_from(">H", ram, addr)[0]


def _u32(ram: bytes, addr: int) -> int:
    return struct.unpack_from(">I", ram, addr)[0]


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _gauge_bar_level(
    ram: bytes, buf_base: int, bit: int, rows: int, *, two_planes: bool = False,
) -> tuple[int, bool]:
    """Return (lit_count, exact_bottom_aligned_pattern) for one gauge in one buffer.

    `$0527CC` clears bits from the bottom up (`rows - level .. rows - 1`) and leaves
    `0 .. rows - level - 1` set. A shifted or broken bar returns `exact = False`.
    """
    mask = 1 << bit
    lit = []
    for row in range(rows):
        off = _u16(ram, ROW_OFFSET_TABLE + row * 2)
        if two_planes:
            b0 = bool(ram[buf_base + off] & mask)
            b1 = bool(ram[buf_base + off + 2] & mask)
            if b0 != b1:
                return (sum(lit), False)
            lit.append(not b0)
        else:
            lit.append(not bool(ram[buf_base + off] & mask))
    count = sum(lit)
    expected = [row >= rows - count for row in range(rows)]
    return (count, lit == expected)


def verify_gauge_rows(ram: bytes) -> dict[str, int | bool]:
    """Verify exact filled and unfilled rows in both buffers for T, P, and Inventory."""
    t0, t0_ok = _gauge_bar_level(ram, T_BUF0, T_BIT, T_ROWS, two_planes=True)
    t1, t1_ok = _gauge_bar_level(ram, T_BUF1, T_BIT, T_ROWS, two_planes=True)
    p0, p0_ok = _gauge_bar_level(ram, P_BUF0, P_BIT, P_ROWS)
    p1, p1_ok = _gauge_bar_level(ram, P_BUF1, P_BIT, P_ROWS)
    i0, i0_ok = _gauge_bar_level(ram, INV_BUF0, INV_BIT, INV_ROWS)
    i1, i1_ok = _gauge_bar_level(ram, INV_BUF1, INV_BIT, INV_ROWS)
    return {
        "tBuf0": t0, "tBuf1": t1, "tExact": t0_ok and t1_ok and t0 == t1,
        "pBuf0": p0, "pBuf1": p1, "pExact": p0_ok and p1_ok and p0 == p1,
        "invBuf0": i0, "invBuf1": i1, "invExact": i0_ok and i1_ok and i0 == i1,
    }


def read_state(ram: bytes) -> dict:
    if len(ram) != 0x100000:
        raise LabError(f"Unexpected RAM size: {len(ram)}")
    state = {k: _u16(ram, a) for k, a in WORDS.items()}
    state |= {k: _u32(ram, a) for k, a in LONGS.items()}
    state["seaFlag"] = ram[0x794A]
    state["dayTemp"] = ram[0x794B]
    state["nightTemp"] = ram[0x794C]
    state["surfacePressure"] = ram[0x794D]
    state["outdoors"] = bool(state["regionFlags"] & 0x4000)
    state["carriedProtective"] = [
        slot for slot in PROTECTIVE_SLOTS
        if ram[ASSOC_A + slot * 4 + 2] & 0x80
    ]
    state["gauges"] = verify_gauge_rows(ram)
    state["stringIndex"] = next(
        (idx for idx in range(64)
         if (STRING_TABLE | _u16(ram, STRING_TABLE + idx * 2)) == state["messagePointer"]),
        None,
    )
    return state


def run_decode(out_path: Path | None, *, skip_memstates: bool = False) -> dict:
    if not FIRST_WORLD_RAM.exists():
        raise LabError(f"Pinned first-world RAM missing: {FIRST_WORLD_RAM}")
    ram = FIRST_WORLD_RAM.read_bytes()
    sysj = json.loads((REPO_ROOT / "payload/damocles/system.json").read_text(encoding="utf-8"))
    names = {b["sourceIndex"]: b["name"] for b in sysj["bodies"]}
    names[30] = "VOID"

    windows = {
        "envTable": (ENV_TABLE_START, ENV_TABLE_END),
        "hazardEvaluator": (0x0543FA, 0x05449C),
        "tempPressureCalc": (0x058F2C, 0x058F64),
        "hazardTicker": (0x050F0E, 0x051036),
        "emergencyEscape": (0x05581C, 0x055868),
        "gaugeWriter": (0x0527CC, 0x052938),
    }
    hashes = {
        name: {
            "start": f"${start:06x}",
            "end": f"${end:06x}",
            "sha256": _sha256(ram[start:end]),
        }
        for name, (start, end) in windows.items()
    }

    bodies = []
    for idx in range(31):
        b0, b1, b2, b3 = ram[ENV_TABLE_START + idx * 4 : ENV_TABLE_START + idx * 4 + 4]
        bodies.append({
            "sourceIndex": idx,
            "name": names.get(idx, f"slot-{idx}"),
            "seaFlag": b0,
            "dayTemperature": b1,
            "nightTemperature": b2,
            "surfacePressure": b3,
        })

    # Verify the two backward-branch bug opcodes at $054434 and $05443A.
    bug_bytes = {
        "thermalUndiesBranch": ram[0x054434:0x054436].hex(),
        "electricFireBranch": ram[0x05443A:0x05443C].hex(),
    }
    if bug_bytes["thermalUndiesBranch"] != "6bda" or bug_bytes["electricFireBranch"] != "6bd4":
        raise LabError(f"Unexpected branch bytes at $054434/$05443A: {bug_bytes}")

    memstates = []
    if not skip_memstates:
        snaps = sorted(REHOSTED_DIR.glob("*.sav")) if REHOSTED_DIR.exists() else []
        if not snaps:
            raise LabError(
                f"No rehosted memstates found in {REHOSTED_DIR} "
                "(pass --skip-memstates to run offline decode without pixel verification)"
            )
        for snap in snaps:
            mram = hatari_memstate_ram(snap.read_bytes())
            st = read_state(mram)
            g = st["gauges"]
            if not g["tExact"] or g["tBuf0"] != st["tempDrawn"]:
                raise LabError(f"{snap.stem}: T gauge row mismatch {g} vs {st['tempDrawn']}")
            if not g["pExact"] or g["pBuf0"] != st["pressureDrawn"]:
                raise LabError(f"{snap.stem}: P gauge row mismatch {g} vs {st['pressureDrawn']}")
            if not g["invExact"] or g["invBuf0"] != st["inventoryDrawn"]:
                raise LabError(
                    f"{snap.stem}: Inventory gauge row mismatch {g} vs {st['inventoryDrawn']}"
                )
            memstates.append({
                "snapshot": snap.stem,
                "bodyIndex": st["body"] // 4,
                "mode": st["mode"],
                "day": bool(st["dayFlag"]),
                "outdoors": st["outdoors"],
                "temp": st["temp"],
                "tempDrawn": st["tempDrawn"],
                "pressure": st["pressure"],
                "pressureDrawn": st["pressureDrawn"],
                "inventoryGauge": st["inventoryGauge"],
                "inventoryDrawn": st["inventoryDrawn"],
                "hazardState": f"${st['hazardState']:04x}",
                "hazardCode": st["hazardCode"],
                "tRowsExactBothBuffers": g["tBuf0"],
                "pRowsExactBothBuffers": g["pBuf0"],
                "invRowsExactBothBuffers": g["invBuf0"],
            })

    report = {
        "ramSha256": _sha256(ram),
        "windows": hashes,
        "coldLoopBugBytes": bug_bytes,
        "bodies": bodies,
        "memstateChecks": memstates,
    }
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Decoded {len(bodies)} Body env records and verified {len(memstates)} memstates (both buffers).")
    for name, info in hashes.items():
        print(f"  {name:18s} {info['start']}..{info['end']}  {info['sha256']}")
    return report


def checkpoint_cases() -> list[dict]:
    """Controlled 68000 checkpoint cases for $0543FA and $058F2C."""
    return [
        # --- $0543FA hazard evaluator cases ---
        {
            "name": "eval-safe-eris",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 0, "dayTemp": 24, "nightTemp": 23, "surfacePressure": 36,
            "altHi": 0, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0, "temp": 23, "pressure": 36},
        },
        {
            "name": "eval-aboard-clears-armed",
            "entry": EVAL_ENTRY,
            "mode": 0, "dayFlag": 0, "dayTemp": 10, "nightTemp": 10, "surfacePressure": 0,
            "altHi": 0, "carried": [], "hazardState": 0x8000, "hazardCode": 6,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0, "soundVectorC": 0x04C1EE},
        },
        {
            "name": "eval-no-air-unprotected",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 24, "nightTemp": 24, "surfacePressure": 10,
            "altHi": 0, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-arm-rts", "hazardState": 2, "hazardCode": 6, "pressure": 10},
        },
        {
            "name": "eval-no-air-pressure-suit-134",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 24, "nightTemp": 24, "surfacePressure": 10,
            "altHi": 0, "carried": [SLOT_PRESSURE_SUIT_A], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0},
        },
        {
            "name": "eval-no-air-pressure-suit-144",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 24, "nightTemp": 24, "surfacePressure": 10,
            "altHi": 0, "carried": [SLOT_PRESSURE_SUIT_B], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0},
        },
        {
            "name": "eval-cold-unprotected",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 20, "nightTemp": 20, "surfacePressure": 11,
            "altHi": 0, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-arm-rts", "hazardState": 2, "hazardCode": 4, "temp": 20, "pressure": 11},
        },
        {
            "name": "eval-cold-acme-universal",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 0, "dayTemp": 2, "nightTemp": 2, "surfacePressure": 0,
            "altHi": 0, "carried": [SLOT_ACME_UNIVERSAL], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0},
        },
        {
            "name": "eval-cold-thermal-undies-loop",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 17, "nightTemp": 16, "surfacePressure": 11,
            "altHi": 0, "carried": [SLOT_THERMAL_UNDIES], "hazardState": 0, "hazardCode": 0,
            "loopCheck": True,
            "expect": {"exit": "cold-loop-reentry"},
        },
        {
            "name": "eval-cold-electric-fire-loop",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 17, "nightTemp": 16, "surfacePressure": 11,
            "altHi": 0, "carried": [SLOT_ELECTRIC_FIRE], "hazardState": 0, "hazardCode": 0,
            "loopCheck": True,
            "expect": {"exit": "cold-loop-reentry"},
        },
        {
            "name": "eval-hot-unprotected",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 35, "nightTemp": 35, "surfacePressure": 11,
            "altHi": 0, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-arm-rts", "hazardState": 2, "hazardCode": 5, "temp": 35},
        },
        {
            "name": "eval-hot-heat-resist-suit",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 35, "nightTemp": 35, "surfacePressure": 11,
            "altHi": 0, "carried": [SLOT_HEAT_RESIST_SUIT], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0},
        },
        {
            "name": "eval-hot-sunshade",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 35, "nightTemp": 35, "surfacePressure": 11,
            "altHi": 0, "carried": [SLOT_SUNSHADE], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0},
        },
        {
            "name": "eval-priority-no-air-over-hot",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 64, "nightTemp": 39, "surfacePressure": 0,
            "altHi": 0, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-arm-rts", "hazardState": 2, "hazardCode": 6, "temp": 64, "pressure": 0},
        },
        {
            "name": "eval-priority-suit-then-hot",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 64, "nightTemp": 39, "surfacePressure": 0,
            "altHi": 0, "carried": [SLOT_PRESSURE_SUIT_A], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-arm-rts", "hazardState": 2, "hazardCode": 5},
        },
        {
            "name": "eval-priority-suit-and-sunshade-safe",
            "entry": EVAL_ENTRY,
            "mode": 1, "dayFlag": 1, "dayTemp": 64, "nightTemp": 39, "surfacePressure": 0,
            "altHi": 0, "carried": [SLOT_PRESSURE_SUIT_A, SLOT_SUNSHADE], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "eval-clear-rts", "hazardState": 0, "hazardCode": 0},
        },
        # --- $058F2C temp/pressure & $05581C emergency escape cases ---
        {
            "name": "calc-altitude-halves-pressure",
            "entry": CALC_ENTRY,
            "mode": 0, "dayFlag": 1, "dayTemp": 24, "nightTemp": 23, "surfacePressure": 36,
            "altHi": 128, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "calc-day-rts", "pressure": 18, "temp": 24},
        },
        {
            "name": "calc-altitude-above-256-zero",
            "entry": CALC_ENTRY,
            "mode": 0, "dayFlag": 0, "dayTemp": 14, "nightTemp": 14, "surfacePressure": 120,
            "altHi": 257, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "calc-night-rts", "pressure": 0, "temp": 14},
        },
        {
            # 16-bit wrapped SUB.W: ($0100 - $FFFF) & $FFFF = 257 (positive) -> (36 * 257) >> 8 = 36.
            "name": "calc-altitude-wrap-ffff",
            "entry": CALC_ENTRY,
            "mode": 0, "dayFlag": 1, "dayTemp": 24, "nightTemp": 23, "surfacePressure": 36,
            "altHi": 0xFFFF, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "calc-day-rts", "pressure": 36, "temp": 24},
        },
        {
            # TRITON (surfacePressure=120) at altHi=118: (120 * 138) >> 8 = 64 (safe).
            "name": "calc-triton-alt-118-safe",
            "entry": CALC_ENTRY,
            "mode": 0, "dayFlag": 1, "dayTemp": 14, "nightTemp": 14, "surfacePressure": 120,
            "altHi": 118, "carried": [], "hazardState": 0, "hazardCode": 0,
            "expect": {"exit": "calc-day-rts", "pressure": 64, "escapeFlag": 0},
        },
        {
            # TRITON (surfacePressure=120) at altHi=117: (120 * 139) >> 8 = 65 (triggers escape).
            "name": "calc-pressure-65-aboard-space-capable",
            "entry": CALC_ENTRY,
            "mode": 0, "contact": 0, "craftSlot": 7, "dayFlag": 1,
            "dayTemp": 14, "nightTemp": 14, "surfacePressure": 120, "altHi": 117,
            "carried": [], "hazardState": 0, "hazardCode": 0, "gate": 0,
            "expect": {
                "exit": "escape-launch",
                "pressure": 65,
                "escapeFlag": 0xFFFF,
                "thrust": 0x000EF000,
                "speedExp": 0xF000,
                # $05581C passes d1=8; slots 7 and 8 share the same string offset.
                "stringIndex": 7,
            },
        },
        {
            "name": "calc-pressure-65-aboard-non-space",
            "entry": CALC_ENTRY,
            "mode": 0, "contact": 0, "craftSlot": 0, "dayFlag": 1,
            "dayTemp": 14, "nightTemp": 14, "surfacePressure": 120, "altHi": 117,
            "carried": [], "hazardState": 0, "hazardCode": 0, "gate": 0,
            "expect": {"exit": "escape-not-space", "pressure": 65, "escapeFlag": 0, "stringIndex": 7},
        },
        {
            "name": "calc-pressure-65-onfoot-no-launch",
            "entry": CALC_ENTRY,
            "mode": 1, "contact": 1, "craftSlot": 0x8000, "dayFlag": 1,
            "dayTemp": 14, "nightTemp": 14, "surfacePressure": 120, "altHi": 117,
            "carried": [], "hazardState": 0, "hazardCode": 0, "gate": 0,
            "expect": {"exit": "escape-rts", "pressure": 65, "escapeFlag": 0, "stringIndex": 7},
        },
    ]


EXITS = {
    0x054478: "eval-clear-rts",
    0x05449A: "eval-arm-rts",
    0x058F5A: "calc-day-rts",
    0x058F62: "calc-night-rts",
    0x055860: "escape-rts",
    0x05585C: "escape-launch",
    0x055862: "escape-not-space",
    0x054410: "cold-loop-reentry",
}


def _w(addr: int, value: int, width: int = 2) -> str:
    return f"w ${addr:x} {' '.join(f'${b:02x}' for b in value.to_bytes(width, 'big'))}"


def _build_checkpoint_scripts(run: Path, index: int, case: dict) -> Path:
    name = case["name"]
    out_script = run / f"case-{index:03d}-out.txt"
    out_script.write_text(
        "\n".join([
            "r",
            f"savebin {run}/{name}-after.ram 0 $100000",
            "quit",
        ]) + "\n",
        encoding="utf-8",
    )

    lines = [
        "b all",
        "r sr=$2700",
        _w(0x7AAE, case["mode"], 2),
        _w(0x7ACA, case.get("contact", 1), 2),
        _w(0x7AB0, case.get("craftSlot", 0x8000), 2),
        _w(0x7A4E, 0xFFFF if case["dayFlag"] else 0, 2),
        _w(0x794B, case["dayTemp"], 1),
        _w(0x794C, case["nightTemp"], 1),
        _w(0x794D, case["surfacePressure"], 1),
        _w(0x7AB6, case["altHi"], 2),
        _w(0x7A64, case["hazardState"], 2),
        _w(0x7A7C, case["hazardCode"], 2),
        _w(0x7B0C, 0, 2),
        _w(0x7BA0, case.get("gate", 0), 2),
        _w(0x7B98, 0, 4),
        _w(0x4BF58, 0, 4),
    ]
    carried = set(case["carried"])
    for slot in PROTECTIVE_SLOTS:
        # Byte at $6FAA + slot*4 has bit 7 = carried flag.
        val = 0x80 if slot in carried else 0x00
        lines.append(_w(ASSOC_A + slot * 4 + 2, val, 1))

    lines.append(f"savebin {run}/{name}-before.ram 0 $100000")
    if case.get("loopCheck"):
        # Stop on the SECOND hit to $054410 (proving the backward branch looped).
        lines.append(f"b pc = $054410 :2 :file {out_script}")
    elif case["entry"] == EVAL_ENTRY:
        for pc in (0x054478, 0x05449A, 0x055860, 0x05585C, 0x055862):
            lines.append(f"b pc = ${pc:06x} :file {out_script}")
    else:
        for pc in (0x058F5A, 0x058F62, 0x055860, 0x05585C, 0x055862):
            lines.append(f"b pc = ${pc:06x} :file {out_script}")
    lines.append(f"r pc=${case['entry']:x}")
    lines.append("c")

    step_script = run / f"case-{index:03d}-step.txt"
    step_script.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return step_script


def _exit_taken(log: str) -> str | None:
    for line in reversed(log.splitlines()):
        if line.startswith("CPU=$"):
            pc = int(line[5:].split(",")[0], 16)
            return EXITS.get(pc, f"${pc:06x}")
    return None


def _open_fifo_nonblocking(fifo: Path, proc: subprocess.Popen, deadline: float) -> int:
    """Open Hatari's command FIFO nonblockingly so an early emulator exit cannot hang."""
    while True:
        if proc.poll() is not None:
            raise LabError("Hatari exited before opening its command FIFO")
        if time.monotonic() >= deadline:
            raise LabError("Timed out waiting for Hatari to open its command FIFO")
        try:
            return os.open(fifo, os.O_WRONLY | os.O_NONBLOCK)
        except OSError as err:
            if err.errno in (errno.ENOENT, errno.ENXIO):
                time.sleep(0.02)
                continue
            raise


def _send_fifo_bounded(fd: int, commands: list[str], proc: subprocess.Popen, timeout: float = 5.0) -> None:
    payload = "".join(f"{cmd}\n" for cmd in commands).encode("utf-8")
    view = memoryview(payload)
    written = 0
    deadline = time.monotonic() + timeout
    while written < len(payload):
        if proc.poll() is not None:
            raise LabError("Hatari exited while writing to command FIFO")
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise LabError("Timed out writing to Hatari command FIFO")
        _, writable, _ = select.select([], [fd], [], min(0.1, remaining))
        if not writable:
            continue
        try:
            n = os.write(fd, view[written:])
            written += n
        except BlockingIOError:
            continue


def _drive_checkpoint(
    run: Path, index: int, command: list[str], fifo: Path, script: Path,
    done: Path, timeout: float,
) -> None:
    with (run / f"case-{index:03d}.log").open("w", encoding="utf-8") as log:
        proc = subprocess.Popen(
            command, stdout=log, stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL, env=os.environ | headless_env(),
        )
        fd: int | None = None
        try:
            fd = _open_fifo_nonblocking(fifo, proc, time.monotonic() + 20)
            time.sleep(2.5)
            _send_fifo_bounded(fd, [f"hatari-debug parse {script}"], proc)
            deadline = time.monotonic() + timeout
            while not (done.exists() and done.stat().st_size == 0x100000):
                if proc.poll() is not None:
                    raise LabError("Hatari exited before capture completed")
                if time.monotonic() >= deadline:
                    raise LabError("Case timed out waiting for exit breakpoint")
                time.sleep(0.05)
        finally:
            if fd is not None:
                os.close(fd)
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            fifo.unlink(missing_ok=True)


def _prepare_hatari(roms: Path) -> tuple[Path, Path, Path, dict]:
    authority, config = load_configuration()
    program, tos = resolve_images(authority, roms)
    validate_image(program, authority["programImage"], label="Working Authority STX")
    validate_image(tos, authority["tosImage"], label="TOS image")
    hatari, _ = discover_toolchain(config)
    return Path(hatari), tos, program, config


def run_checkpoints(
    *, roms: Path, selected: list[str], timeout: float, keep_ram: bool,
) -> dict:
    hatari, tos, program, config = _prepare_hatari(roms)

    run = WORK_ROOT / _run_id("env-hazard-checkpoint")
    run.mkdir(parents=True, exist_ok=True)
    snap_src = REHOSTED_DIR / "eris-spaceport-onfoot.sav"
    snap = run / "eris-retargeted.sav"
    retarget_memstate(snap_src, snap, tos=tos, program=program, relative_to=Path.cwd())

    all_cases = checkpoint_cases()
    if selected:
        all_cases = [c for c in all_cases if c["name"] in selected]
        if not all_cases:
            raise LabError(f"No matching cases for {selected}")

    results = []
    for idx, case in enumerate(all_cases):
        name = case["name"]
        script = _build_checkpoint_scripts(run, idx, case)
        done = run / f"{name}-after.ram"
        done.unlink(missing_ok=True)
        boot = run / f"boot-{idx:03d}.txt"
        boot.write_text("c\n", encoding="utf-8")
        fifo = run / f"cmd-{idx:03d}.fifo"
        cmd = build_hatari_command(
            hatari_binary=hatari, tos=tos, disk_a=program,
            machine_model=config["machineModel"], memsize_mib=config["memsizeMiB"],
            parse_script=boot, fast_forward=True, statusbar=False, cmd_fifo=fifo,
            extra_args=["--memstate", str(snap)],
        )
        last_err: Exception | None = None
        for _ in range(3):
            try:
                _drive_checkpoint(run, idx, cmd, fifo, script, done, timeout)
                last_err = None
                break
            except (LabError, OSError) as err:
                last_err = err
        if last_err is not None:
            raise last_err

        log = (run / f"case-{idx:03d}.log").read_text(encoding="utf-8", errors="replace")
        exit_name = _exit_taken(log)
        after_path = run / f"{name}-after.ram"
        before_path = run / f"{name}-before.ram"
        after = read_state(after_path.read_bytes())
        row = {
            "case": name,
            "entry": f"${case['entry']:06x}",
            "exit": exit_name,
            "after": {
                "temp": after["temp"],
                "pressure": after["pressure"],
                "hazardState": after["hazardState"],
                "hazardCode": after["hazardCode"],
                "escapeFlag": after["escapeFlag"],
                "thrust": after["thrust"],
                "speedExp": after["speedExp"],
                "soundVectorC": after["soundVectorC"],
                "stringIndex": after["stringIndex"],
            },
            "afterSha256": file_hash(after_path),
        }
        for key, expected in case["expect"].items():
            actual = exit_name if key == "exit" else row["after"][key]
            if actual != expected:
                raise LabError(
                    f"Case {name}: expected {key}={expected!r}, got {actual!r}"
                )
        results.append(row)
        print(f"  PASS {name:40s} exit={exit_name}")
        if not keep_ram:
            before_path.unlink(missing_ok=True)
            after_path.unlink(missing_ok=True)

    summary = {
        "run": run.name,
        "snapshot": snap_src.name,
        "snapshotSha256": file_hash(snap_src),
        "cases": results,
    }
    (run / "result.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"All {len(results)} checkpoint cases passed -> {run / 'result.json'}")
    return summary


def _run_timeline_case(
    *, run: Path, name: str, snap_src: Path, hatari: Path, tos: Path,
    program: Path, config: dict, pokes: list[str], wait_seconds: float,
    keep_ram: bool, unpause_key: int | None = None,
) -> dict:
    snap = run / f"{name}.sav"
    retarget_memstate(snap_src, snap, tos=tos, program=program, relative_to=Path.cwd())
    fifo = run / f"{name}.fifo"
    boot = run / f"{name}-boot.txt"
    boot.write_text("c\n", encoding="utf-8")
    cmd = build_hatari_command(
        hatari_binary=hatari, tos=tos, disk_a=program,
        machine_model=config["machineModel"], memsize_mib=config["memsizeMiB"],
        parse_script=boot, fast_forward=False, statusbar=False, cmd_fifo=fifo,
        extra_args=["--memstate", str(snap)],
    )
    before_ram = run / f"{name}-before.ram"
    after_ram = run / f"{name}-after.ram"
    before_script = run / f"{name}-before.txt"
    before_script.write_text(
        "\n".join([f"savebin {before_ram} 0 $100000", *pokes, "c"]) + "\n",
        encoding="utf-8",
    )
    after_script = run / f"{name}-after.txt"
    after_script.write_text(
        "\n".join([f"savebin {after_ram} 0 $100000", "quit"]) + "\n",
        encoding="utf-8",
    )
    with (run / f"{name}.log").open("w", encoding="utf-8") as log:
        proc = subprocess.Popen(
            cmd, stdout=log, stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL, env=os.environ | headless_env(),
        )
        fd: int | None = None
        try:
            fd = _open_fifo_nonblocking(fifo, proc, time.monotonic() + 20)
            time.sleep(2.5)
            _send_fifo_bounded(fd, [f"hatari-debug parse {before_script}"], proc)
            dl = time.monotonic() + 15
            while not (before_ram.exists() and before_ram.stat().st_size == 0x100000):
                if time.monotonic() >= dl:
                    raise LabError(f"{name}: before capture timed out")
                time.sleep(0.05)
            if unpause_key is not None:
                _send_fifo_bounded(fd, [f"hatari-event keypress {unpause_key}"], proc)
            time.sleep(wait_seconds)
            _send_fifo_bounded(fd, [f"hatari-debug parse {after_script}"], proc)
            dl = time.monotonic() + 15
            while not (after_ram.exists() and after_ram.stat().st_size == 0x100000):
                if time.monotonic() >= dl:
                    raise LabError(f"{name}: after capture timed out")
                time.sleep(0.05)
        finally:
            if fd is not None:
                os.close(fd)
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            fifo.unlink(missing_ok=True)

    before = read_state(before_ram.read_bytes())
    after = read_state(after_ram.read_bytes())
    res = {
        "case": name,
        "snapshot": snap_src.name,
        "snapshotSha256": file_hash(snap_src),
        "beforeSha256": file_hash(before_ram),
        "afterSha256": file_hash(after_ram),
        "before": before,
        "after": after,
    }
    if not keep_ram:
        before_ram.unlink(missing_ok=True)
        after_ram.unlink(missing_ok=True)
    return res


def run_timelines(*, roms: Path, keep_ram: bool) -> dict:
    hatari, tos, program, config = _prepare_hatari(roms)

    run = WORK_ROOT / _run_id("env-hazard-timeline")
    run.mkdir(parents=True, exist_ok=True)

    # 1. Natural cold countdown on BACCHUS -> 500 VBLs -> Damocles Death State.
    # bacchus-transporter.sav restores paused ($7A26=1); Space (57) resumes play.
    death = _run_timeline_case(
        run=run, name="bacchus-cold-death",
        snap_src=REHOSTED_DIR / "bacchus-transporter.sav",
        hatari=hatari, tos=tos, program=program, config=config,
        pokes=[], wait_seconds=12.0, keep_ram=keep_ram, unpause_key=57,
    )
    da = death["after"]
    if da["hazardState"] != 1 or da["body"] != 0x78 or da["temp"] != 0 or da["pressure"] != 0:
        raise LabError(
            f"bacchus-cold-death did not reach VOID Death State: "
            f"hazardState={da['hazardState']} body=${da['body']:x} T={da['temp']} P={da['pressure']}"
        )
    print(f"  PASS bacchus-cold-death (body=$78 VOID, T=0, P=0, string={da['stringIndex']}, gauges={da['gauges']})")

    # 2. Indoors on METIS (airless) -> stays paused at $7A64=2, never dies.
    indoors = _run_timeline_case(
        run=run, name="metis-indoor-pause",
        snap_src=REHOSTED_DIR / "metis-transporter.sav",
        hatari=hatari, tos=tos, program=program, config=config,
        pokes=[], wait_seconds=12.0, keep_ram=keep_ram,
    )
    ia = indoors["after"]
    if ia["hazardState"] != 2 or ia["hazardCode"] != 6 or ia["body"] == 0x78:
        raise LabError(f"metis-indoor-pause did not stay paused: {ia}")
    print(f"  PASS metis-indoor-pause (hazardState=2, hazardCode=6, alive after 12s)")

    # 3. Live T/P gauge stepping on ERIS -> poke day/night temp=48, pressure=48 -> both buffers step to 48.
    gauge = _run_timeline_case(
        run=run, name="eris-gauge-step-to-48",
        snap_src=REHOSTED_DIR / "eris-spaceport-onfoot.sav",
        hatari=hatari, tos=tos, program=program, config=config,
        pokes=[_w(0x794B, 48, 1), _w(0x794C, 48, 1), _w(0x794D, 48, 1)],
        wait_seconds=2.5, keep_ram=keep_ram,
    )
    ga = gauge["after"]
    gg = ga["gauges"]
    if (
        ga["temp"] != 48 or ga["pressure"] != 48
        or ga["tempDrawn"] != 48 or ga["pressureDrawn"] != 48
        or not gg["tExact"] or not gg["pExact"] or not gg["invExact"]
        or gg["tBuf0"] != 48 or gg["pBuf0"] != 48
    ):
        raise LabError(f"eris-gauge-step-to-48 mismatch: {ga}")
    print(f"  PASS eris-gauge-step-to-48 (T=48, P=48, exact rows in both buffers)")

    summary = {"run": run.name, "cases": [death, indoors, gauge]}
    (run / "result.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"All 3 timeline cases passed -> {run / 'result.json'}")
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_dec = sub.add_parser("decode", help="Offline decode and memstate gauge check")
    p_dec.add_argument("--output", type=Path, help="Optional JSON output path")
    p_dec.add_argument(
        "--skip-memstates", action="store_true",
        help="Skip verifying the 28 rehosted memstates' dual-buffer gauge rows",
    )

    p_chk = sub.add_parser("checkpoint", help="Live Hatari 68000 checkpoint cases")
    p_chk.add_argument("--roms", type=Path, default=REPO_ROOT / "roms")
    p_chk.add_argument("--case", action="append", default=[], help="Filter by case name")
    p_chk.add_argument("--timeout", type=float, default=15.0)
    p_chk.add_argument("--keep-ram", action="store_true")

    p_tl = sub.add_parser("timeline", help="Live Hatari timeline cases (death, indoor pause, gauge step)")
    p_tl.add_argument("--roms", type=Path, default=REPO_ROOT / "roms")
    p_tl.add_argument("--keep-ram", action="store_true")

    args = parser.parse_args(argv)
    if args.cmd == "decode":
        run_decode(args.output, skip_memstates=args.skip_memstates)
    elif args.cmd == "checkpoint":
        run_checkpoints(roms=args.roms, selected=args.case, timeout=args.timeout, keep_ram=args.keep_ram)
    elif args.cmd == "timeline":
        run_timelines(roms=args.roms, keep_ram=args.keep_ram)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

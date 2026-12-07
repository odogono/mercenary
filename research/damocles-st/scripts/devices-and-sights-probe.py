#!/usr/bin/env python3
"""Damocles remaining Open-table devices and SIGHTS probe (#1208).

Recovers Working-Authority Evidence for the four remaining unported devices and
special items in Damocles:

- ``GHETTOBLASTER`` (slot 121, mode-6 switch, band 2, ``$7872`` bit 1 / ``$7A62``)
- ``GEIGER COUNTER`` (slot 149, mode-6 switch, band 14, ``$7872`` bit 7)
- ``A TO Z COMPUTER`` (slot 56, mode-5 live location readout via ``$04DA06``)
- ``SIGHTS`` (slot 57, viewport crosshair via ``$051902`` / ``$051912``)

``decode`` reads the pinned first-world RAM without Hatari, checks the exact
instruction bytes every claim rests on, hashes every cited routine range, and
dumps the 42-group ``$7A6C`` place-name table census.

``live`` runs bounded Hatari cases against tracked/rehosted memstates to verify
Open-table lifecycles, drop/re-take persistence, NOVABOMB state edge cases,
YM2149 mixer register interactions, A TO Z live text, and SIGHTS viewport pixels.

Run from the repository root:

  python3 research/damocles-st/scripts/devices-and-sights-probe.py decode \
    --run research/damocles-st/work/observe-first-world-20260818T101013Z-c5a32b7d
  python3 research/damocles-st/scripts/devices-and-sights-probe.py live \
    --roms roms --case CASE
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import struct
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

LAB_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB_ROOT))

from damocleslab.catalogue import hatari_memstate_ram, walk_group_record  # noqa: E402
from damocleslab.core import LabError, validate_image  # noqa: E402
from damocleslab.panel_writers import decode_a_to_z_table  # noqa: E402
from damocleslab.laboratory import (  # noqa: E402
    WORK_ROOT,
    _fifo_send,
    _run_id,
    load_configuration,
    resolve_images,
    resolve_roms_root,
)
from damocleslab.runtime import build_hatari_command, headless_env  # noqa: E402
from damocleslab.toolchain import discover_toolchain  # noqa: E402

REPO = LAB_ROOT.parents[1]
FIRST_WORLD_SHA256 = "b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967"

# ST scancodes (sent as decimal to hatari-event).
KEYPAD_ENTER, KEYPAD_STAR, KEYPAD_PLUS, KEYPAD_MINUS = 0x72, 0x66, 0x4E, 0x4A
KEYPAD_1 = 0x6D
UP, DOWN, HELP, KEY_L = 0x48, 0x50, 0x62, 0x26

# Core RAM addresses.
STACK_COUNT, STACK = 0x61CC, 0x61CE
HANDLING_BASE = 0x6FAA
ASSOC_B_BASE = 0x73A8
PANEL = 0x785E          # long: open slot, mode, index, 0
SWITCH_BITS = 0x7872    # long: bit (index/2) per mode-6 switch; byte $7875 = low byte
MUSIC_SWITCH = 0x7A62   # word: $FFFF when GHETTOBLASTER switched on, 0 when off
MUSIC_STATE = 0x33F68   # word: $0100 start, $FFFF playing, $0001 stop, $0000 stopped
PLACE_TABLE = 0x7A6C    # long: current workspace $7A6C place-name table pointer
PLACE_CURRENT = 0x7A70  # long: current 20-byte A TO Z text pointer
GEIGER_RATE = 0x7A74    # word: Geiger rate (0 = silent)
GEIGER_HOLD = 0x7A78    # word: ticks remaining before Geiger may fire
BODY_SELECTOR = 0x7AA8  # word: current Body code ($2C = Eris, $2A = Dion, $78 = Void)
OCCUPANCY = 0x7AAE      # word: 1 on foot, 0 aboard, 2 in space
SHADOW_MIXER = 0x7C04   # byte: shadow of YM2149 R7 mixer
NOISE_PTR = 0x7E18      # long: pointer into $77000 noise table
DRAW_BUFFER = 0x42C00   # long: current back-buffer ($68000 or $78000)
TRANSITION = 0x52938    # word: centre-box scroll counter
VBL_CLOCK = 0x51D98     # word: VBL counter

SLOT_A_TO_Z = 56        # $38
SLOT_SIGHTS = 57        # $39
SLOT_GHETTOBLASTER = 121  # $79
SLOT_GEIGER = 149       # $95
SLOT_NOVABOMB = 163     # $A3

CARRIED_ASSOC_B = bytes.fromhex("78010010")
ERIS_GROUND_ASSOC_B = bytes.fromhex("2c000087")

# Instruction words checked by `decode`: (address, hex, meaning).
INSTRUCTIONS = [
    # Open-table rows ($04D2C4)
    (0x04D36C, "3805000000360257", "Open-table row: A TO Z COMPUTER (slot 56, mode 5, band 0, $0036/$0257)"),
    (0x04D37C, "7906020004040737", "Open-table row: GHETTOBLASTER (slot 121, mode 6, band 2, $0404/$0737)"),
    (0x04D3A4, "95060e0006400760", "Open-table row: GEIGER COUNTER (slot 149, mode 6, band 14, $0640/$0760)"),
    # Switch handler ($04D420)
    (0x04D442, "0c000001660631fcffff7a62", "switch + on bit 1 (GHETTOBLASTER) writes $7A62 <- $FFFF"),
    (0x04D4A0, "4a787a62670073a24e75", "switch + skips key click $054848 while $7A62 != 0"),
    (0x04D4BE, "0c000001668a42787a62", "switch - on bit 1 clears $7A62"),
    # Music gate ($0594A4)
    (0x0594A4, "4a787a6267184a38718e6a12", "music gate requires $7A62 != 0 and slot 121 ($718E) carried"),
    # Drop key click ($0546A4 support, $0546CC direct) -> $054848 restores R7 from $7C04
    (0x0546A4, "610001a2", "support drop calls key click $054848"),
    (0x0546CC, "6100017a", "direct drop calls key click $054848"),
    # Geiger rate ($04C814) and caller ($04D90E)
    (0x04C814, "4a3871fe6a0000b0083800077875670000a630387aa8b03876346600009a",
     "Geiger rate requires slot 149 carried, $7875 bit 7 on, and $7AA8.b == NOVABOMB body $7634.b"),
    (0x04D90E, "6100ef04", "panel refresh $04D90E calls Geiger rate $04C814 every pass"),
    # Geiger click mixer write ($04C6E2)
    (0x04C6E2, "1e387c040207fffd0007001011fc0007880011c7880211c77c04",
     "Geiger click edits shadow mixer $7C04 and writes it directly to YM2149 R7"),
    # A TO Z COMPUTER drawer ($04DA06) and callers
    (0x04DA06, "20787a704a10660641f90004d9f2", "A TO Z drawer reads $7A70; zero byte falls back to $04D9F2"),
    (0x0529F0, "0c0000056700b010", "end of centre-box transition dispatches mode 5 to $04DA06"),
    (0x054C70, "0c380005785f66104a790005293866083f0361008d82",
     "cell change ($054BF8) redraws A TO Z via $04DA06 when mode 5 is open and idle"),
    (0x04E21E, "21fc0004d9f27a700c380005785f660c4a790005293866046100f7ce",
     "$04E21E resets $7A70 to $04D9F2 (OUT OF RANGE) and redraws if mode 5 is open and idle"),
    (0x0558A6, "4eb90004e21e", "leaving a Body into space calls $04E21E"),
    (0x05591A, "4eb90004e21e", "pause menu F10 calls $04E21E"),
    # SIGHTS ($051902 / $051912) and all three callers
    (0x051902, "4a38708e6b0a4a3900006faa6b024e75",
     "SIGHTS tests slot 57 ($708E) bit 7, then patched Save-import operand ($05190A = $6FAA)"),
    (0x051912, "207900042c00700072ff01882a2801882a3101882ac801882ad103882a2c03882a3503882acc03882ad54e75",
     "SIGHTS draws two 8x2 bars in palette index 12 at x=144..151 and 168..175, y=67..68 on $42C00"),
    (0x0595E2, "4eb900051902", "on-foot render pass calls SIGHTS ($051902) before screen swap"),
    (0x0597C0, "4eb900051902", "aboard render pass calls SIGHTS ($051902) before screen swap"),
    (0x0598BE, "4eb900051902", "space render pass calls SIGHTS ($051902) before screen swap"),
]

SOURCE_RANGES = [
    (0x04C6B2, 0x04C700, "Geiger click"),
    (0x04C814, 0x04C8D2, "Geiger rate"),
    (0x04D2C4, 0x04D3AE, "Open table"),
    (0x04D420, 0x04D4D0, "Switch handler"),
    (0x04D90E, 0x04D96A, "Per-pass panel refresh"),
    (0x04D992, 0x04D9D4, "Switch ON/OFF indicator drawer"),
    (0x04D9D4, 0x04DA42, "A TO Z layout, fallback string, and $04DA06 drawer"),
    (0x04E21E, 0x04E23A, "A TO Z OUT OF RANGE reset"),
    (0x051902, 0x05193E, "SIGHTS test and crosshair drawer"),
    (0x051D26, 0x051D74, "Geiger tick"),
    (0x054BF8, 0x054C88, "Cell-change $7A70 updater"),
    (0x0594A4, 0x0594D2, "GHETTOBLASTER music gate"),
]


def u16(ram: bytes, address: int) -> int:
    return struct.unpack_from(">H", ram, address)[0]


def u32(ram: bytes, address: int) -> int:
    return struct.unpack_from(">I", ram, address)[0]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_ram(path: Path) -> bytes:
    data = path.read_bytes()
    return hatari_memstate_ram(data) if path.suffix == ".sav" else data


def handling_addr(slot: int) -> int:
    return HANDLING_BASE + slot * 4


def assoc_b_addr(slot: int) -> int:
    return ASSOC_B_BASE + slot * 4


def decode_pixel(ram: bytes, screen_base: int, x: int, y: int) -> int:
    """Decode one 4-plane Atari ST low-res pixel palette index (0..15)."""
    group = x // 16
    bit = 15 - (x % 16)
    offset = screen_base + y * 160 + group * 8
    value = 0
    for plane in range(4):
        word = u16(ram, offset + plane * 2)
        if (word >> bit) & 1:
            value |= 1 << plane
    return value


def sights_bar_pixels(ram: bytes, screen_base: int) -> dict:
    """Read the two 8x2 SIGHTS bars and the 16-pixel centre gap on y=67..68."""
    left = [[decode_pixel(ram, screen_base, x, y) for x in range(144, 152)] for y in (67, 68)]
    gap = [[decode_pixel(ram, screen_base, x, y) for x in range(152, 168)] for y in (67, 68)]
    right = [[decode_pixel(ram, screen_base, x, y) for x in range(168, 176)] for y in (67, 68)]
    left_all_12 = all(p == 12 for row in left for p in row)
    right_all_12 = all(p == 12 for row in right for p in row)
    gap_any_12 = any(p == 12 for row in gap for p in row)
    return {
        "screenBase": f"${screen_base:06X}",
        "leftAll12": left_all_12,
        "rightAll12": right_all_12,
        "gapAny12": gap_any_12,
        "barsPresent": left_all_12 and right_all_12 and not gap_any_12,
    }


def load_panel_glyphs() -> dict[str, list[str]]:
    payload = json.loads((REPO / "payload/damocles/panel.json").read_text())
    return payload["fonts"]["panel"]["glyphs"]


def centre5_matches_rows(
    ram: bytes, screen_base: int, rows: list[str], glyphs: dict[str, list[str]]
) -> dict:
    """Verify exact plane-2 glyph bitmaps in the two A TO Z text bands (y=170..174, 177..181)."""
    counts = []
    mismatches = 0
    for row_idx, (y0, text) in enumerate(zip((170, 177), rows)):
        clear_px = 0
        for char_idx, ch in enumerate(text):
            glyph = glyphs[ch]
            x0 = 130 + char_idx * 6
            for dy in range(5):
                for dx in range(6):
                    # 5-pixel glyph + 1-pixel spacing column; ink clears plane 2.
                    expected_ink = dx < 5 and glyph[dy][dx] == "1"
                    actual_ink = ((decode_pixel(ram, screen_base, x0 + dx, y0 + dy) >> 2) & 1) == 0
                    if actual_ink:
                        clear_px += 1
                    if actual_ink != expected_ink:
                        mismatches += 1
        counts.append(clear_px)
    return {
        "row0ClearPlane2": counts[0],
        "row1ClearPlane2": counts[1],
        "exactMatch": mismatches == 0,
        "mismatches": mismatches,
    }


def decode(run_dir: Path) -> None:
    ram = read_ram(run_dir / "observed.ram")
    digest = sha256(ram)
    if digest != FIRST_WORLD_SHA256:
        raise LabError(f"observed.ram SHA-256 {digest} != pinned {FIRST_WORLD_SHA256}")

    for address, expected_hex, meaning in INSTRUCTIONS:
        expected = bytes.fromhex(expected_hex)
        actual = ram[address:address + len(expected)]
        if actual != expected:
            raise LabError(
                f"mismatch at ${address:06X} ({meaning}): "
                f"got {actual.hex()}, expected {expected_hex}"
            )
    print(f"OK: verified {len(INSTRUCTIONS)} instruction sequences against pinned RAM")

    fallback = ram[0x04D9F2:0x04DA06].decode("ascii")
    print(f"Fallback A TO Z string at $04D9F2: [{fallback[:10]!r}, {fallback[10:]!r}]")

    print("\nSource range SHA-256 digests:")
    for lo, hi, label in SOURCE_RANGES:
        print(f"  ${lo:06X}..${hi:06X} ({label}): {sha256(ram[lo:hi])}")

    # 42-group $7A6C place-name census using the shared panel_writers helper
    non_empty = 0
    empty_groups = []
    missing_terminators = []
    total_places = 0
    for group in range(42):
        _, _, ptr = walk_group_record(ram, group)
        table = decode_a_to_z_table(ram, ptr)
        if table is None:
            empty_groups.append(group)
            continue
        non_empty += 1
        total_places += len(table["places"])
        if table.get("missingTerminator"):
            missing_terminators.append(group)
    print(
        f"\n$7A6C place-name census: {non_empty} non-empty groups, "
        f"{len(empty_groups)} empty groups {empty_groups}, "
        f"{total_places} valid named cells, missing terminators: {missing_terminators}"
    )


def poke(address: int, data: bytes) -> str:
    return f"hatari-debug w ${address:x} " + " ".join(f"{b:02x}" for b in data)


def press(handle, code: int) -> None:
    _fifo_send(handle, [f"hatari-event keydown {code:02d}"])
    time.sleep(0.15)
    _fifo_send(handle, [f"hatari-event keyup {code:02d}"])


def parse_ym_from_log(log_path: Path, start_offset: int) -> dict[str, int]:
    """Parse the latest `info ym` output appended to hatari.log after start_offset."""
    text = log_path.read_bytes()[start_offset:].decode("latin1", errors="replace")
    regs: dict[str, int] = {}
    for match in re.finditer(r"^\s*Reg\s+\$([0-9a-fA-F]{2})\s*:\s*\$([0-9a-fA-F]{2})", text, re.MULTILINE):
        regs[f"R{int(match.group(1), 16)}"] = int(match.group(2), 16)
    return regs


def stage_snapshot(snapshot: Path, tos_path: Path, run_directory: Path) -> Path:
    """Copy a Hatari .sav into run_directory with its embedded TOS path updated."""
    raw = bytearray(gzip.decompress(snapshot.read_bytes()))
    tos_bytes = str(tos_path.resolve()).encode("utf-8") + b"\x00"
    if len(tos_bytes) > 256:
        raise LabError("resolved TOS path is too long for Hatari snapshot header")
    # Hatari 2.6.1 stores szTosImageFileName starting at byte 7 (after '2.6.1\0\x01').
    if raw[:7] != b"2.6.1\x00\x01":
        raise LabError(f"unexpected Hatari snapshot header: {bytes(raw[:7])!r}")
    raw[7:7 + len(tos_bytes)] = tos_bytes
    staged = run_directory / "staged.sav"
    with gzip.open(staged, "wb") as handle:
        handle.write(raw)
    return staged


def sample(
    handle,
    run_directory: Path,
    log_path: Path,
    prefix: str,
    *,
    capture_ym: bool = False,
) -> tuple[bytes, dict[str, int]]:
    ram_path = run_directory / f"{prefix}.ram"
    shot_path = run_directory / f"{prefix}.png"
    log_offset = log_path.stat().st_size if log_path.is_file() else 0
    commands = ["hatari-stop", "hatari-debug setopt hex"]
    if capture_ym:
        commands.append("hatari-debug info ym")
    commands.extend([
        f"hatari-debug savebin {ram_path} $0 $100000",
        f"hatari-debug screenshot {shot_path}",
        "hatari-cont",
    ])
    _fifo_send(handle, commands)
    for _ in range(100):
        if ram_path.is_file() and ram_path.stat().st_size == 0x100000 and shot_path.is_file():
            break
        time.sleep(0.1)
    else:
        raise LabError(f"sample {prefix} was not written")
    time.sleep(0.3)
    ym = parse_ym_from_log(log_path, log_offset) if capture_ym else {}
    return ram_path.read_bytes(), ym


def give_carried_pokes(ram0: bytes, slots: list[int], *, face_open: bool = False) -> list[str]:
    """Build Hatari pokes that legitimately place `slots` onto the Carried Stack."""
    count = u16(ram0, STACK_COUNT)
    stack = bytes(slots) + ram0[STACK:STACK + count]
    pokes = [
        poke(STACK_COUNT, len(stack).to_bytes(2, "big")),
        poke(STACK, stack),
    ]
    if face_open:
        # Step onto open runway away from parked spaceport craft so Down takes direct drop.
        px = struct.unpack_from(">i", ram0, 0x7AB2)[0]
        pokes.append(poke(0x7AB2, struct.pack(">i", px + 2000)))
        pokes.append(poke(0x7AC2, bytes.fromhex("0400")))
    for slot in slots:
        h_addr = handling_addr(slot)
        pokes.append(poke(h_addr, bytes([ram0[h_addr] | 0x80])))
        pokes.append(poke(assoc_b_addr(slot), CARRIED_ASSOC_B))
    return pokes


def place_novabomb_near_player_pokes(ram: bytes, dx: int = 64, *, x_offset: int = 0) -> list[str]:
    """Place NOVABOMB (slot 163) on the player's current Body, `dx` units away."""
    # Player world coords at $7AB2 (X), $7AB6 (Y), $7ABA (Z); slot coords at $63A8/$67A8/$6BA8 + slot*4
    px = struct.unpack_from(">i", ram, 0x7AB2)[0] + x_offset
    py = struct.unpack_from(">i", ram, 0x7AB6)[0]
    pz = struct.unpack_from(">i", ram, 0x7ABA)[0]
    h_addr = handling_addr(SLOT_NOVABOMB)
    return [
        poke(0x63A8 + SLOT_NOVABOMB * 4, struct.pack(">i", px + dx)),
        poke(0x67A8 + SLOT_NOVABOMB * 4, struct.pack(">i", py)),
        poke(0x6BA8 + SLOT_NOVABOMB * 4, struct.pack(">i", pz)),
        poke(h_addr, bytes([ram[h_addr] & 0x7F])),
        poke(assoc_b_addr(SLOT_NOVABOMB), ERIS_GROUND_ASSOC_B),
    ]


def run_case(case_name: str, roms_root: Path | None, settle: float) -> Path:
    snapshots = {
        "ghettoblaster": "eris-spaceport-onfoot",
        "geiger-lifecycle": "eris-spaceport-onfoot",
        "geiger-music-clash": "eris-spaceport-onfoot",
        "a-to-z-spaceport": "eris-spaceport-onfoot",
        "a-to-z-interior": "interior-window",
        "a-to-z-f10-out-of-range": "eris-spaceport-onfoot",
        "sights-onfoot": "eris-spaceport-onfoot",
        "sights-aboard": "boarded-limo",
    }
    if case_name not in snapshots:
        raise LabError(f"unknown case {case_name}")
    panel_glyphs = load_panel_glyphs()

    authority, config = load_configuration()
    root = resolve_roms_root(roms_root)
    program_path, tos_path = resolve_images(authority, root)
    validate_image(program_path, authority["programImage"], label="Working Authority STX")
    validate_image(tos_path, authority["tosImage"], label="TOS image")
    hatari_binary, toolchain = discover_toolchain(config)
    snapshot = LAB_ROOT / "snapshots" / f"{snapshots[case_name]}.sav"
    ram0 = read_ram(snapshot)

    run_directory = WORK_ROOT / _run_id(f"devices-{case_name}")
    run_directory.mkdir(parents=True, exist_ok=True)
    fifo = run_directory / "cmd.fifo"
    log_path = run_directory / "hatari.log"
    parse_script = run_directory / "play.txt"
    parse_script.write_text("c\n", encoding="utf-8")

    staged_snapshot = stage_snapshot(snapshot, tos_path, run_directory)
    command = build_hatari_command(
        hatari_binary=hatari_binary, tos=tos_path, disk_a=program_path,
        machine_model=config["machineModel"], memsize_mib=config["memsizeMiB"],
        parse_script=parse_script, fast_forward=False, statusbar=False,
        cmd_fifo=fifo, extra_args=["--memstate", str(staged_snapshot.resolve())],
    )
    env = os.environ.copy()
    env.update(headless_env())
    log_file = log_path.open("ab")
    process = subprocess.Popen(
        command, stdin=subprocess.DEVNULL, stdout=log_file, stderr=subprocess.STDOUT, env=env
    )
    samples: list[dict] = []

    def record_step(label: str, ram: bytes, ym: dict[str, int] | None = None, extra: dict | None = None) -> dict:
        ptr = u32(ram, PLACE_CURRENT)
        place_text = ram[ptr:ptr + 20].decode("ascii", "replace") if 0 < ptr < 0xFFF00 else ""
        rec = {
            "step": label,
            "panel": ram[PANEL:PANEL + 4].hex(),
            "switchBits": f"{u32(ram, SWITCH_BITS):08x}",
            "musicSwitch": f"{u16(ram, MUSIC_SWITCH):04x}",
            "musicState": f"{u16(ram, MUSIC_STATE):04x}",
            "geigerRate": u16(ram, GEIGER_RATE),
            "geigerHold": u16(ram, GEIGER_HOLD),
            "shadowMixer": f"{ram[SHADOW_MIXER]:02x}",
            "noisePtr": f"{u32(ram, NOISE_PTR):06x}",
            "placePtr": f"{ptr:06x}",
            "placeText": [place_text[:10], place_text[10:]],
            "stackCount": u16(ram, STACK_COUNT),
            "headSlot": ram[STACK],
            "occupancy": u16(ram, OCCUPANCY),
            "vblClock": u16(ram, VBL_CLOCK),
            "sha256": sha256(ram),
        }
        if ym:
            rec["ym"] = {k: f"{v:02x}" for k, v in sorted(ym.items())}
        if extra:
            rec.update(extra)
        samples.append(rec)
        print(json.dumps(rec), flush=True)
        return rec

    try:
        for _ in range(200):
            if fifo.exists() or process.poll() is not None:
                break
            time.sleep(0.05)
        if process.poll() is not None or not fifo.exists():
            raise LabError("Hatari exited before creating the command FIFO")

        with fifo.open("w", encoding="utf-8") as handle:
            time.sleep(settle)

            if case_name == "ghettoblaster":
                _fifo_send(handle, ["hatari-stop", "hatari-debug setopt hex",
                                    *give_carried_pokes(ram0, [SLOT_GHETTOBLASTER], face_open=True), "hatari-cont"])
                time.sleep(0.5)
                ram, ym = sample(handle, run_directory, log_path, "00-before", capture_ym=True)
                record_step("before", ram, ym, {"carried": bool(ram[handling_addr(SLOT_GHETTOBLASTER)] & 0x80)})

                press(handle, KEYPAD_ENTER)
                time.sleep(2.5)
                ram, ym = sample(handle, run_directory, log_path, "01-open", capture_ym=True)
                rec = record_step("open", ram, ym)
                if rec["panel"] != "79060200":
                    raise LabError(f"ghettoblaster open panel={rec['panel']}, expected 79060200")

                press(handle, KEYPAD_PLUS)
                time.sleep(1.5)
                ram, ym = sample(handle, run_directory, log_path, "02-on", capture_ym=True)
                rec = record_step("on", ram, ym)
                if rec["musicSwitch"] != "ffff" or rec["musicState"] != "ffff":
                    raise LabError(f"ghettoblaster on failed: {rec}")

                press(handle, DOWN)
                time.sleep(2.5)
                ram, ym = sample(handle, run_directory, log_path, "03-drop-while-on", capture_ym=True)
                rec = record_step("drop-while-on", ram, ym, {
                    "carried": bool(ram[handling_addr(SLOT_GHETTOBLASTER)] & 0x80),
                })
                if (
                    rec["panel"] != "00000000"
                    or rec["musicState"] != "0000"
                    or rec["musicSwitch"] != "ffff"
                    or (int(rec["switchBits"], 16) & 0x02) == 0
                ):
                    raise LabError(f"ghettoblaster drop-while-on unexpected: {rec}")

                # Press Help ($62) to trigger a message after music stopped; assert R7 bit 0 is clear (tone A on)
                press(handle, HELP)
                time.sleep(0.35)
                ram, ym = sample(handle, run_directory, log_path, "04-help-after-stop", capture_ym=True)
                rec = record_step("help-after-stop", ram, ym)
                if (ym.get("R7", 0xFF) & 0x01) != 0 or ym.get("R8", 0) != 0x0C:
                    raise LabError(f"ghettoblaster help-after-stop channel A not audible: {rec}")
                # Dismiss Help pause menu with Space ($39)
                press(handle, 0x39)
                time.sleep(0.6)

                # Simulated re-take (RAM poke of carried state) to verify music resumes automatically
                _fifo_send(handle, ["hatari-stop", "hatari-debug setopt hex",
                                    *give_carried_pokes(ram, [SLOT_GHETTOBLASTER]), "hatari-cont"])
                time.sleep(1.0)
                ram, ym = sample(handle, run_directory, log_path, "05-simulated-retake-resumes", capture_ym=True)
                rec = record_step("simulated-retake-resumes", ram, ym, {
                    "carried": bool(ram[handling_addr(SLOT_GHETTOBLASTER)] & 0x80),
                })
                if rec["musicState"] != "ffff":
                    raise LabError(f"ghettoblaster simulated retake did not resume music: {rec}")

                # Re-open and switch OFF with keypad -
                press(handle, KEYPAD_ENTER)
                time.sleep(2.5)
                press(handle, KEYPAD_MINUS)
                time.sleep(1.0)
                ram, ym = sample(handle, run_directory, log_path, "06-off", capture_ym=True)
                rec = record_step("off", ram, ym)
                if rec["musicSwitch"] != "0000" or rec["musicState"] != "0000":
                    raise LabError(f"ghettoblaster off failed: {rec}")

            elif case_name == "geiger-lifecycle":
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    *give_carried_pokes(ram0, [SLOT_GEIGER], face_open=True),
                    *place_novabomb_near_player_pokes(ram0, dx=64, x_offset=2000),
                    "hatari-cont",
                ])
                time.sleep(0.5)
                press(handle, KEYPAD_ENTER)
                time.sleep(2.5)
                ram, ym = sample(handle, run_directory, log_path, "00-open", capture_ym=True)
                rec = record_step("open", ram, ym)
                if rec["panel"] != "95060e00" or rec["geigerRate"] != 0:
                    raise LabError(f"geiger open unexpected: {rec}")

                press(handle, KEYPAD_PLUS)
                time.sleep(1.2)
                ram, ym = sample(handle, run_directory, log_path, "01-on-same-body", capture_ym=True)
                rec = record_step("on-same-body", ram, ym)
                if rec["geigerRate"] != 3 or (int(rec["switchBits"], 16) & 0x80) == 0:
                    raise LabError(f"geiger on-same-body unexpected: {rec}")

                # NOVABOMB carried (Assoc B = $78010010, handling bit 7 set)
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    poke(handling_addr(SLOT_NOVABOMB), bytes([ram[handling_addr(SLOT_NOVABOMB)] | 0x80])),
                    poke(assoc_b_addr(SLOT_NOVABOMB), CARRIED_ASSOC_B),
                    "hatari-cont",
                ])
                time.sleep(0.8)
                ram, _ = sample(handle, run_directory, log_path, "02-novabomb-carried")
                rec = record_step("novabomb-carried", ram)
                if rec["geigerRate"] != 0:
                    raise LabError(f"geiger should be silent when NOVABOMB carried: {rec}")

                # NOVABOMB on another Body (Dion $2A)
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    poke(handling_addr(SLOT_NOVABOMB), bytes([ram[handling_addr(SLOT_NOVABOMB)] & 0x7F])),
                    poke(assoc_b_addr(SLOT_NOVABOMB), bytes.fromhex("2a000040")),
                    "hatari-cont",
                ])
                time.sleep(0.8)
                ram, _ = sample(handle, run_directory, log_path, "03-novabomb-other-body")
                rec = record_step("novabomb-other-body", ram)
                if rec["geigerRate"] != 0:
                    raise LabError(f"geiger should be silent when NOVABOMB on other Body: {rec}")

                # NOVABOMB destroyed (Assoc B = 0)
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    poke(assoc_b_addr(SLOT_NOVABOMB), bytes(4)),
                    "hatari-cont",
                ])
                time.sleep(0.8)
                ram, _ = sample(handle, run_directory, log_path, "04-novabomb-destroyed")
                rec = record_step("novabomb-destroyed", ram)
                if rec["geigerRate"] != 0:
                    raise LabError(f"geiger should be silent when NOVABOMB destroyed: {rec}")

                # Restore NOVABOMB 64u away, then drop GEIGER COUNTER while switched ON
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    *place_novabomb_near_player_pokes(ram, dx=64),
                    "hatari-cont",
                ])
                time.sleep(0.8)
                ram, _ = sample(handle, run_directory, log_path, "05-restored-before-drop")
                rec = record_step("restored-before-drop", ram)
                if rec["geigerRate"] != 3:
                    raise LabError(f"geiger did not resume after NOVABOMB restored: {rec}")

                press(handle, DOWN)
                time.sleep(2.5)
                ram, _ = sample(handle, run_directory, log_path, "06-drop-while-on")
                rec = record_step("drop-while-on", ram, extra={
                    "carried": bool(ram[handling_addr(SLOT_GEIGER)] & 0x80),
                })
                if rec["panel"] != "00000000" or rec["geigerRate"] != 0 or (int(rec["switchBits"], 16) & 0x80) == 0:
                    raise LabError(f"geiger drop-while-on unexpected: {rec}")

                # Simulated re-take (RAM poke of carried state) -> rate resumes to 3
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    *give_carried_pokes(ram, [SLOT_GEIGER]),
                    "hatari-cont",
                ])
                time.sleep(1.0)
                ram, _ = sample(handle, run_directory, log_path, "07-simulated-retake")
                rec = record_step("simulated-retake", ram, extra={
                    "carried": bool(ram[handling_addr(SLOT_GEIGER)] & 0x80),
                })
                if not rec["carried"] or rec["geigerRate"] != 3:
                    raise LabError(f"geiger simulated retake did not resume ticking: {rec}")

                # Re-open and switch OFF with keypad -
                press(handle, KEYPAD_ENTER)
                time.sleep(2.5)
                press(handle, KEYPAD_MINUS)
                time.sleep(1.0)
                ram, _ = sample(handle, run_directory, log_path, "08-off")
                rec = record_step("off", ram)
                if (int(rec["switchBits"], 16) & 0x80) != 0 or rec["geigerRate"] != 0:
                    raise LabError(f"geiger off failed: {rec}")

            elif case_name == "geiger-music-clash":
                # Phase 1: GHETTOBLASTER playing alone -> assert YM2149 R7 == $F1
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    *give_carried_pokes(ram0, [SLOT_GHETTOBLASTER, SLOT_GEIGER]),
                    "hatari-cont",
                ])
                time.sleep(0.3)
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    *place_novabomb_near_player_pokes(ram0, dx=64),
                    poke(MUSIC_SWITCH, bytes.fromhex("ffff")),
                    poke(SWITCH_BITS, bytes.fromhex("00000002")),
                    "hatari-cont",
                ])
                time.sleep(1.2)
                ram, ym = sample(handle, run_directory, log_path, "00-music-only", capture_ym=True)
                rec0 = record_step("music-only", ram, ym)
                if rec0["musicState"] != "ffff" or rec0["geigerRate"] != 0 or ym.get("R7") != 0xF1:
                    raise LabError(f"geiger-music-clash music-only unexpected: {rec0}")

                # Phase 2: arm :trace breakpoint on $04C6B2 (Geiger click) and turn Geiger ON -> assert R7 == $D8
                bp_log_offset = log_path.stat().st_size if log_path.is_file() else 0
                _fifo_send(handle, [
                    "hatari-stop", "hatari-debug setopt hex",
                    "hatari-debug b pc = $4c6b2 :trace",
                    poke(SWITCH_BITS, bytes.fromhex("00000082")),
                    "hatari-cont",
                ])
                time.sleep(1.2)
                ram, ym = sample(handle, run_directory, log_path, "01-both-active", capture_ym=True)
                bp_log = log_path.read_bytes()[bp_log_offset:].decode("latin1", errors="replace")
                click_hits = len(re.findall(r"pc\s*=\s*\$4c6b2", bp_log, re.IGNORECASE))
                rec1 = record_step("both-active", ram, ym, {"geigerClickTraceHits": click_hits})
                if rec1["musicState"] != "ffff" or rec1["geigerRate"] != 3 or ym.get("R7") != 0xD8 or click_hits < 1:
                    raise LabError(f"geiger-music-clash overwrite not observed: {rec1}")

            elif case_name in ("a-to-z-spaceport", "a-to-z-interior"):
                expected_rows = ["CAPITAL   ", "SPACEPORT "]
                _fifo_send(handle, ["hatari-stop", "hatari-debug setopt hex",
                                    *give_carried_pokes(ram0, [SLOT_A_TO_Z]), "hatari-cont"])
                time.sleep(0.5)
                press(handle, KEYPAD_ENTER)
                time.sleep(2.5)
                ram, _ = sample(handle, run_directory, log_path, "00-open")
                ink68 = centre5_matches_rows(ram, 0x68000, expected_rows, panel_glyphs)
                ink78 = centre5_matches_rows(ram, 0x78000, expected_rows, panel_glyphs)
                rec = record_step("open", ram, extra={
                    "indoor": (u16(ram, 0x7B34) & 0x4000) == 0,
                    "ink68000": ink68,
                    "ink78000": ink78,
                })
                if (
                    rec["panel"] != "38050000"
                    or rec["placeText"] != expected_rows
                    or not ink68["exactMatch"]
                    or not ink78["exactMatch"]
                ):
                    raise LabError(f"{case_name} open unexpected: {rec}")
                if case_name == "a-to-z-interior" and not rec["indoor"]:
                    raise LabError(f"a-to-z-interior expected indoor flag: {rec}")

                if case_name == "a-to-z-spaceport":
                    # Press +, -, *, 1 — all must be ignored
                    for key in (KEYPAD_PLUS, KEYPAD_MINUS, KEYPAD_STAR, KEYPAD_1):
                        press(handle, key)
                        time.sleep(0.4)
                    ram, _ = sample(handle, run_directory, log_path, "01-after-ignored-keys")
                    rec = record_step("after-ignored-keys", ram)
                    if rec["panel"] != "38050000" or rec["placeText"] != expected_rows:
                        raise LabError(f"a-to-z keys not ignored: {rec}")

            elif case_name == "a-to-z-f10-out-of-range":
                _fifo_send(handle, ["hatari-stop", "hatari-debug setopt hex",
                                    *give_carried_pokes(ram0, [SLOT_A_TO_Z]), "hatari-cont"])
                time.sleep(0.5)
                press(handle, KEYPAD_ENTER)
                time.sleep(2.5)
                ram, _ = sample(handle, run_directory, log_path, "00-open-spaceport")
                ink68 = centre5_matches_rows(ram, 0x68000, ["CAPITAL   ", "SPACEPORT "], panel_glyphs)
                ink78 = centre5_matches_rows(ram, 0x78000, ["CAPITAL   ", "SPACEPORT "], panel_glyphs)
                rec0 = record_step("open-spaceport", ram, extra={"ink68000": ink68, "ink78000": ink78})
                if (
                    rec0["panel"] != "38050000"
                    or rec0["placeText"] != ["CAPITAL   ", "SPACEPORT "]
                    or not ink68["exactMatch"]
                    or not ink78["exactMatch"]
                ):
                    raise LabError(f"a-to-z-f10 initial open unexpected: {rec0}")

                # Press Help ($62) then F10 ($44) to trigger $05591A -> $04E21E (OUT OF RANGE)
                press(handle, HELP)
                time.sleep(0.6)
                press(handle, 0x44)
                time.sleep(1.2)
                ram, _ = sample(handle, run_directory, log_path, "01-after-f10")
                ink68 = centre5_matches_rows(ram, 0x68000, ["  OUT OF  ", "  RANGE   "], panel_glyphs)
                ink78 = centre5_matches_rows(ram, 0x78000, ["  OUT OF  ", "  RANGE   "], panel_glyphs)
                rec1 = record_step("after-f10", ram, extra={"ink68000": ink68, "ink78000": ink78})
                if (
                    rec1["placePtr"] != "04d9f2"
                    or rec1["placeText"] != ["  OUT OF  ", "  RANGE   "]
                    or not ink68["exactMatch"]
                    or not ink78["exactMatch"]
                ):
                    raise LabError(f"a-to-z-f10 did not reset to OUT OF RANGE: {rec1}")

            elif case_name in ("sights-onfoot", "sights-aboard"):
                ram, _ = sample(handle, run_directory, log_path, "00-before")
                record_step("before", ram, extra={
                    "sights68000": sights_bar_pixels(ram, 0x68000),
                    "sights78000": sights_bar_pixels(ram, 0x78000),
                })

                _fifo_send(handle, ["hatari-stop", "hatari-debug setopt hex",
                                    *give_carried_pokes(ram, [SLOT_SIGHTS], face_open=(case_name == "sights-onfoot")), "hatari-cont"])
                time.sleep(1.8)
                ram, _ = sample(handle, run_directory, log_path, "01-carried")
                s68 = sights_bar_pixels(ram, 0x68000)
                s78 = sights_bar_pixels(ram, 0x78000)
                front = s78 if u32(ram, DRAW_BUFFER) == 0x68000 else s68
                rec = record_step("carried", ram, extra={
                    "drawBuffer": f"${u32(ram, DRAW_BUFFER):06X}",
                    "frontBarsPresent": front["barsPresent"],
                    "sights68000": s68,
                    "sights78000": s78,
                })
                if not front["barsPresent"]:
                    raise LabError(f"{case_name} crosshair bars not present on displayed front buffer: {rec}")

                if case_name == "sights-onfoot":
                    press(handle, DOWN)
                    time.sleep(1.5)
                    ram, _ = sample(handle, run_directory, log_path, "02-dropped")
                    s68 = sights_bar_pixels(ram, 0x68000)
                    s78 = sights_bar_pixels(ram, 0x78000)
                    rec = record_step("dropped", ram, extra={
                        "carried": bool(ram[handling_addr(SLOT_SIGHTS)] & 0x80),
                        "sights68000": s68,
                        "sights78000": s78,
                    })
                    if rec["carried"] or s68["barsPresent"] or s78["barsPresent"]:
                        raise LabError(f"sights-onfoot drop did not clear crosshair: {rec}")
                else:
                    # Leave the V.I.P. LIMO (L = $26) -> occupancy 0 -> 1; crosshair must persist
                    press(handle, KEY_L)
                    time.sleep(1.5)
                    ram, _ = sample(handle, run_directory, log_path, "02-after-leave")
                    s68 = sights_bar_pixels(ram, 0x68000)
                    s78 = sights_bar_pixels(ram, 0x78000)
                    front = s78 if u32(ram, DRAW_BUFFER) == 0x68000 else s68
                    rec = record_step("after-leave", ram, extra={
                        "carried": bool(ram[handling_addr(SLOT_SIGHTS)] & 0x80),
                        "drawBuffer": f"${u32(ram, DRAW_BUFFER):06X}",
                        "frontBarsPresent": front["barsPresent"],
                        "sights68000": s68,
                        "sights78000": s78,
                    })
                    if rec["occupancy"] != 1 or not front["barsPresent"]:
                        raise LabError(f"sights-aboard leave did not keep crosshair across occupancy change: {rec}")

            _fifo_send(handle, ["hatari-stop"])
            time.sleep(0.3)
    finally:
        process.terminate()
        try:
            process.wait(timeout=20)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=10)
        log_file.close()

    result = {
        "generatedAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "case": case_name,
        "snapshot": {"path": str(snapshot.relative_to(REPO)),
                     "sha256": sha256(snapshot.read_bytes())},
        "probe": {"path": str(Path(__file__).resolve().relative_to(REPO)),
                  "sha256": sha256(Path(__file__).resolve().read_bytes())},
        "toolchain": toolchain,
        "samples": samples,
    }
    (run_directory / "result.json").write_text(
        json.dumps(result, indent=1, default=str) + "\n", encoding="utf-8"
    )
    print(run_directory)
    return run_directory


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    decode_parser = commands.add_parser("decode")
    decode_parser.add_argument("--run", type=Path, required=True)
    live_parser = commands.add_parser("live")
    live_parser.add_argument("--roms", type=Path)
    live_parser.add_argument(
        "--case",
        choices=[
            "ghettoblaster",
            "geiger-lifecycle",
            "geiger-music-clash",
            "a-to-z-spaceport",
            "a-to-z-interior",
            "a-to-z-f10-out-of-range",
            "sights-onfoot",
            "sights-aboard",
        ],
        required=True,
    )
    live_parser.add_argument("--settle", type=float, default=2.5)
    args = parser.parse_args()
    if args.command == "decode":
        decode(args.run)
    else:
        run_case(args.case, args.roms, args.settle)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Probe the Damocles island land/sea classifier on the Working Authority (#391).

The static decode says every body carries a list of ten-byte *island records* at
the longword ``$7A16``, terminated by the word ``$8000``:

    +0  word   origin x, in whole surface cells
    +2  word   origin z, in whole surface cells
    +4  word   offset from the record to the coastline vertex list
    +6  word   structure group -- the 16x16 workspace bound at this origin
    +8  word   the island's land colour, published to ``$7A1A``

``$056490`` picks the record nearest the player's *body* position
(``$7A92``/``$7A9A``) into ``$7894``; ``$056464`` then publishes its origin into
``$789A``/``$789E`` and falls into ``$04EB46``, which loads the record's group.
``$0560F2`` classifies the player against the selected island's coastline and
publishes the result in ``$78A6``: 0 inside the island's core box, 1 on the
island, ``$FFFF`` at sea.

This probe restores the pinned on-foot memstate, writes one probe position into
the body-position words, lets the machine settle, and reads back what the engine
itself selected and classified. Nothing is decoded from the capture: the machine
publishes ``$7894``, ``$789A``, ``$789E``, ``$794E``, ``$7A1A`` and ``$78A6``, and
the probe only compares them with the static decode.

A point may name ``via`` positions (#1288): the probe pokes each in turn, lets
it settle and captures it before poking the point itself, all in one session.
That is how a selection kept from an earlier position is observed: the engine
searches only when the player leaves the selected record's extent box, so the
record a point reads can depend on where the player came from.

A point may name ``switchTo`` (#1295), the new island's vertex list as ``$78A2``
holds it, in hex: the probe also captures the classify that first holds it, at
``$0560F2``'s return in either frame loop, as ``switch``. That is the frame the
island changes, whose scene cell ``$7A2C``/``$7A34`` is still measured from the
old island's origin.

Run from the repository root:

  python3 research/damocles-st/scripts/island-classification-probe.py \
      --roms roms --points research/damocles-st/scenarios/eris-island-points.json

  ... --screenshot       # also write a framebuffer PNG per point
  ... --json             # machine-readable

Captures stay under the laboratory's gitignored work directory.
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

LAB_ROOT = Path(__file__).resolve().parents[1]
REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(LAB_ROOT))

from damocleslab.core import LabError, validate_image  # noqa: E402
from damocleslab.laboratory import (  # noqa: E402
    WORK_ROOT,
    _fifo_send,
    _run_id,
    load_configuration,
    resolve_images,
    resolve_roms_root,
)
from damocleslab.runtime import build_hatari_command, headless_env, retarget_memstate  # noqa: E402
from damocleslab.toolchain import discover_toolchain  # noqa: E402

SNAPSHOTS = LAB_ROOT / "snapshots"
DEFAULT_SNAPSHOT = "boarded-car.sav"

# Words the engine publishes, captured as one contiguous block per probe point.
OBSERVE = 0x7890
OBSERVE_LEN = 0x40  # $7890..$78CF covers $7890, $7894, $789A, $789E, $78A2, $78A6
STATE = 0x7A16
STATE_LEN = 0x100  # $7A16..$7B15 covers $7A16, $7A1A, $7A2C.., $7A92.., $794E is low

CELL = 0x10000
# Where `$0560F2` returns in each frame loop (`$05968C`, `$05985C`), before `$794A` masks it.
SWITCH_RETURNS = (0x059690, 0x059860)

# $058F64 masks each body position high word to twelve bits.
SURFACE_CELLS = 0x1000


def u16(data: bytes, offset: int) -> int:
    return struct.unpack_from(">H", data, offset)[0]


def u32(data: bytes, offset: int) -> int:
    return struct.unpack_from(">I", data, offset)[0]


def _cell_gap(observed: float, requested: float) -> float:
    gap = (observed - requested) % SURFACE_CELLS
    return min(gap, SURFACE_CELLS - gap)


def _wait_for(path: Path, process: subprocess.Popen[str], seconds: float) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if path.is_file():
            return
        if process.poll() is not None:
            break
        time.sleep(0.02)
    raise LabError(f"Timed out waiting for {path}; process status={process.poll()}")


def _lines(following: str | list[str]) -> list[str]:
    return following if isinstance(following, list) else [following]


def _poke_word(address: int, value: int) -> str:
    return _poke(address, (value & 0xFFFF).to_bytes(2, "big"))


def _poke_long(address: int, value: int) -> str:
    return _poke(address, (value & 0xFFFFFFFF).to_bytes(4, "big"))


def _poke(address: int, octets: bytes) -> str:
    """Hatari's ``w`` takes space-separated byte values, not one packed word.

    Every byte carries an explicit ``$``: Hatari's expression parser reads a
    bare ``0d`` as its decimal-radix prefix and rejects the line, so an
    unprefixed poke silently drops whichever byte happens to look like one.
    """
    return f"w ${address:x} " + " ".join(f"${byte:02x}" for byte in octets)


def _observe_point(point: dict[str, Any], *, run: Path, hatari: Path, tos: Path,
                   program: Path, config: dict[str, Any], settle_vbls: int,
                   settle_seconds: float, screenshot: bool, commit: bool,
                   snapshot: Path) -> dict[str, Any]:
    """Restore the pinned pose, move the player, and read back what the engine did."""
    stem = run / point["id"]
    fifo_path = run / f"{point['id']}.fifo"
    parse = run / f"{point['id']}.play.txt"
    endpoint = run / f"{point['id']}.endpoint.txt"
    observe_bin = stem.with_suffix(".observe.bin")
    state_bin = stem.with_suffix(".state.bin")
    parse.write_text("c\n", encoding="utf-8")
    # A retry reuses the names, and a capture left by the last attempt would read as this one's.
    for stale in run.glob(f"{point['id']}.*.bin"):
        stale.unlink()
    lines = ["setopt hex",
             f"savebin {observe_bin.resolve()} ${OBSERVE:x} ${OBSERVE_LEN:x}",
             f"savebin {state_bin.resolve()} ${STATE:x} ${STATE_LEN:x}"]
    if screenshot:
        lines.append(f"screenshot {stem.with_suffix('.png').resolve()}")
    lines.append("quit")
    endpoint.write_text("\n".join((*lines, "")), encoding="utf-8")

    def place(where: dict[str, Any]) -> list[str]:
        x = int(round(where["x"] * CELL))
        y = int(round(where.get("y", point.get("y", 63 / CELL)) * CELL))
        z = int(round(where["z"] * CELL))
        # $7AB2/$7AB6/$7ABA is the staged body position. $058F64 publishes it into
        # $7A92/$7A96/$7A9A and derives the scene camera $7A2C/$7A34 from it by
        # subtracting the workspace origin $789A/$789E, and the frame loop calls
        # $058F64 every frame ($0594F6, $0595D6, $0597B8). $7A3C/$7A44 is the
        # last-known-good position $059690 snaps back to when the classifier says
        # sea, so it moves with the probe unless --no-commit asks for the snap-back.
        pokes = [_poke_long(0x7AB2, x), _poke_long(0x7AB6, y), _poke_long(0x7ABA, z)]
        # $7AA2 is yaw and $7AC0 is pitch, both ten-bit, $0200 facing +z and level,
        # rising pitch putting the nose down (damocles-arrival-routes.md). An
        # overhead validation view is a pitch poke, not a different capture.
        if "yaw" in point:
            pokes.append(_poke_word(0x7AA2, int(point["yaw"]) & 0x3FF))
        if "pitch" in point:
            pokes.append(_poke_word(0x7AC0, int(point["pitch"]) & 0x3FF))
        if commit:
            pokes.extend([_poke_long(0x7A3C, x), _poke_long(0x7A44, z)])
        return pokes

    # Each via step is a breakpoint script that captures the settled step, pokes the
    # next position and arms the next settle; the last arms the endpoint. The
    # scripts run with :trace, so the machine keeps running between steps.
    vias = list(point.get("via", []))
    stops = [*vias, point]
    via_bins: list[tuple[Path, Path]] = []
    following = (f'b VBL = "VBL+{settle_vbls}" :once :quiet :file {endpoint.resolve()}')
    switch_bins: dict[int, tuple[Path, Path]] = {}
    if "switchTo" in point:
        # #1295: capture the classify that selects `switchTo` (a vertex-list address, as
        # `$78A2` holds it): the frame the island changes. `$0560F2` returns to `$059690`
        # or `$059860`, one per frame loop, before the answer is masked by `$794A`. Each
        # capture then arms the settle as before, so the row still reads the settled frame.
        armed = []
        for ret in SWITCH_RETURNS:
            observe = run / f"{point['id']}.switch{ret:x}.observe.bin"
            state = run / f"{point['id']}.switch{ret:x}.state.bin"
            switch_bins[ret] = (observe, state)
            script = run / f"{point['id']}.switch{ret:x}.txt"
            script.write_text("\n".join([
                "setopt hex",
                f"savebin {observe.resolve()} ${OBSERVE:x} ${OBSERVE_LEN:x}",
                f"savebin {state.resolve()} ${STATE:x} ${STATE_LEN:x}",
                following,
                "",
            ]), encoding="utf-8")
            armed.append(f"b pc = ${ret:x} && ($78a2).l = ${int(point['switchTo'], 16):x}"
                         f" :trace :once :quiet :file {script.resolve()}")
        following = armed
    for index in range(len(vias) - 1, -1, -1):
        via_observe = run / f"{point['id']}.via{index}.observe.bin"
        via_state = run / f"{point['id']}.via{index}.state.bin"
        via_bins.insert(0, (via_observe, via_state))
        step = run / f"{point['id']}.via{index}.txt"
        step.write_text("\n".join([
            "setopt hex",
            f"savebin {via_observe.resolve()} ${OBSERVE:x} ${OBSERVE_LEN:x}",
            f"savebin {via_state.resolve()} ${STATE:x} ${STATE_LEN:x}",
            *place(stops[index + 1]),
            *_lines(following),
            "",
        ]), encoding="utf-8")
        following = (f'b VBL = "VBL+{settle_vbls}" :trace :once :quiet :file {step.resolve()}')
    pokes = place(stops[0])

    command = build_hatari_command(
        hatari_binary=hatari, tos=tos, disk_a=program,
        machine_model=config["machineModel"], memsize_mib=config["memsizeMiB"],
        parse_script=parse, fast_forward=True, statusbar=False, cmd_fifo=fifo_path,
        extra_args=["--memstate", str(snapshot.resolve())],
    )
    env = os.environ.copy()
    env.update(headless_env())
    with (run / f"{point['id']}.hatari.log").open("w", encoding="utf-8") as log:
        process = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT,
                                   text=True, env=env)
        try:
            for _ in range(300):
                if fifo_path.exists() or process.poll() is not None:
                    break
                time.sleep(0.02)
            if not fifo_path.exists():
                raise LabError(f"Hatari did not create {fifo_path}")
            with fifo_path.open("w", encoding="utf-8") as fifo:
                time.sleep(settle_seconds)
                # The whole block goes in one burst: `hatari-stop` halts the
                # emulator, and a halted Hatari does not drain the FIFO, so
                # pacing the lines loses every one after the stop. The burst
                # itself occasionally drops a line, which is why run_points
                # re-reads the engine's own published position and retries.
                _fifo_send(fifo, [
                    "hatari-stop",
                    "hatari-debug setopt hex",
                    *[f"hatari-debug {poke}" for poke in pokes],
                    *[f"hatari-debug {line}" for line in _lines(following)],
                    "hatari-cont",
                ])
                try:
                    _wait_for(state_bin, process, 30)
                except LabError:
                    # A teleport far from the pinned pose can leave the machine
                    # without a settled frame. Record the point as unobserved
                    # rather than abandoning the sweep.
                    return {"id": point["id"], "requested": [point["x"], point["z"]],
                            "unobserved": "no frame settled within 30s"}
                # `quit` inside a breakpoint script does not always unwind the
                # emulator promptly; the capture is already on disk by then.
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    pass
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)
            if fifo_path.exists():
                fifo_path.unlink()

    row = _reading(observe_bin.read_bytes(), state_bin.read_bytes())
    row = {"id": point["id"], "requested": [point["x"], point["z"]], **row}
    switched = {ret: bins for ret, bins in switch_bins.items() if bins[1].is_file()}
    if "switchTo" in point:
        if len(switched) != 1:
            return {"id": point["id"], "requested": [point["x"], point["z"]],
                    "unobserved": f"{len(switched)} switch-frame captures, want one"}
        (ret, (observe, state)), = switched.items()
        row["switch"] = {"return": f"${ret:06X}",
                         **_reading(observe.read_bytes(), state.read_bytes())}
    if vias:
        row["via"] = [
            {"requested": [where["x"], where["z"]],
             **_reading(observe.read_bytes(), state.read_bytes())}
            for where, (observe, state) in zip(vias, via_bins)
        ]
    return row


def _reading(obs: bytes, state: bytes) -> dict[str, Any]:
    """What the engine published in one capture."""
    return {
        "nearestRecord": u32(obs, 0x7894 - OBSERVE),
        "originX": u16(obs, 0x789A - OBSERVE),
        "originZ": u16(obs, 0x789E - OBSERVE),
        "vertexList": u32(obs, 0x78A2 - OBSERVE),
        "classification": u16(obs, 0x78A6 - OBSERVE),
        "landColour": u16(state, 0x7A1A - STATE),
        "islandListRoot": u32(state, 0x7A16 - STATE),
        "bodyX": u32(state, 0x7A92 - STATE) / CELL,
        "bodyZ": u32(state, 0x7A9A - STATE) / CELL,
        "sceneX": struct.unpack_from(">i", state, 0x7A2C - STATE)[0] / CELL,
        "sceneZ": struct.unpack_from(">i", state, 0x7A34 - STATE)[0] / CELL,
    }


def run_points(points: list[dict[str, Any]], *, roms: Path, settle_vbls: int,
               screenshot: bool, settle_seconds: float, snapshot: Path,
               tolerance: float = 0.75, commit: bool = True) -> tuple[Path, list[dict[str, Any]]]:
    authority, config = load_configuration()
    root = resolve_roms_root(roms)
    program, tos = resolve_images(authority, root)
    validate_image(program, authority["programImage"], label="Working Authority STX")
    validate_image(tos, authority["tosImage"], label="TOS image")
    hatari, _toolchain = discover_toolchain(config)
    if not snapshot.is_file():
        raise LabError(f"Snapshot not found: {snapshot}")
    run = WORK_ROOT / _run_id("island-classification")
    run.mkdir(parents=True)
    # A memstate names the TOS and floppy paths of the machine that captured it,
    # and Hatari reloads both from there; point them at the pinned images so a
    # capture from another checkout or the Hatari.app bundle restores here.
    retargeted = run / "retargeted.sav"
    retarget_memstate(snapshot, retargeted, tos=tos, program=program)
    snapshot = retargeted
    observed = []
    for point in points:
        # A point is only evidence if the engine's own published position is the
        # one that was asked for. Anything else is a lost poke, not a reading.
        for attempt in range(3):
            row = _observe_point(point, run=run, hatari=hatari, tos=tos,
                                 program=program, config=config,
                                 settle_vbls=settle_vbls,
                                 settle_seconds=settle_seconds,
                                 screenshot=screenshot, commit=commit,
                                 snapshot=snapshot)
            if "unobserved" in row:
                continue
            print(f"  [{point['id']}] attempt {attempt+1}: got "
                  f"{row['bodyX']:.2f},{row['bodyZ']:.2f} want {point['x']},{point['z']}",
                  file=sys.stderr)
            # The surface is a 4096-cell torus ($058F64 masks each high word
            # to twelve bits), so a point asked for at a negative cell comes
            # back wrapped. Compare on the torus or Snow Island's west coast
            # looks like a lost poke.
            steps = [*row.get("via", []), row]
            if all(_cell_gap(step["bodyX"], step["requested"][0]) < tolerance
                   and _cell_gap(step["bodyZ"], step["requested"][1]) < tolerance
                   for step in steps):
                row["attempts"] = attempt + 1
                break
        else:
            row = {"id": point["id"], "requested": [point["x"], point["z"]],
                   "unobserved": "the engine never published the requested position"}
        observed.append(row)
    return run, observed


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--roms", type=Path, default=None)
    parser.add_argument("--points", type=Path, required=True)
    parser.add_argument("--settle-vbls", type=int, default=12)
    parser.add_argument("--settle-seconds", type=float, default=2.0)
    parser.add_argument("--screenshot", action="store_true")
    parser.add_argument("--snapshot", type=Path,
                        default=SNAPSHOTS / DEFAULT_SNAPSHOT)
    parser.add_argument("--tolerance", type=float, default=0.75,
                        help="cells the engine may drift from the requested point")
    parser.add_argument("--no-commit", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    points = json.loads(args.points.read_text(encoding="utf-8"))["points"]
    run, observed = run_points(points, roms=args.roms, settle_vbls=args.settle_vbls,
                               screenshot=args.screenshot, settle_seconds=args.settle_seconds,
                               commit=not args.no_commit, snapshot=args.snapshot,
                               tolerance=args.tolerance)
    if args.json:
        print(json.dumps({"run": run.name, "observations": observed}, indent=2))
        return 0
    print(f"run {run.name}")
    header = f"{'point':<22}{'body x,z':<20}{'$7894':<10}{'origin':<14}{'$78A6':<8}{'$7A1A':<8}"
    print(header)
    for row in observed:
        print(f"{row['id']:<22}"
              f"{row['bodyX']:.2f},{row['bodyZ']:.2f}".ljust(42 - 22 + 22)[:20].ljust(20)
              + f"${row['nearestRecord']:06X}".ljust(10)
              + f"{row['originX']},{row['originZ']}".ljust(14)
              + f"${row['classification']:04X}".ljust(8)
              + f"${row['landColour']:04X}".ljust(8))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Damocles opening Arrival probe: script070110, the flight in, and the hand-over (#1210).

Cold-boots the Working Authority to the pinned title-screen checkpoint, presses Space
(unless `--no-space`), and samples every VBL on a self-chaining run of exact-VBL debugger
scripts, as `start-turn-probe.py` does. Each sample saves three windows:

- `$6000`-`$7F00`: the Save region `$6140`-`$7E17`, the noise pointer `$7E18`, the script
  PC `$781E`, the wait counter `$7B9C`, the message gate `$7BA0` and text pointer `$7B98`,
  the Impact Clock `$793C`, the walk flag `$7A8E` and occupancy `$7AAE`, the eye and the
  YM shadow `$7C04`/`$7C06`;
- `$070100`-`$070110`: the script bank's own words, including the flag `$070100` and the
  message duration `$070102` the stream rewrites;
- `$04BF50`-`$04BF60`: the sound driver's channel B and C programme vectors.

Three CPU breakpoints ride alongside the chain. The first, on the leave routine `$055BA6`
(the one routine that sets occupancy `$7AAE` to on foot), prints the registers and saves
all 1 MiB of RAM, so its caller and the state at the hand-over can be read. The second,
on `$058F78` once `$7AAE` is 1, saves RAM again on the frame the walk flag is copied in. The
third, on `$04D3EA` once the replay flag `$7A0C` is clear, saves RAM when the recorded input
that flies the arrival releases control. Mark breakpoints log the VBL of New Game, the
descent's end, the leave path and the replay's end.

Run from the repository root (on almere, per AGENTS.md):

  research/damocles-st/.venv/bin/python research/damocles-st/scripts/arrival-sequence-probe.py \
    --count 9100 --space-delay 0.5
  research/damocles-st/.venv/bin/python research/damocles-st/scripts/arrival-sequence-probe.py \
    --count 9100 --space-delay 6
  research/damocles-st/.venv/bin/python research/damocles-st/scripts/arrival-sequence-probe.py \
    --compare RUN_A RUN_B

`--compare` diffs the two runs' hand-over RAM, which is the evidence ADR 0099's Skip
invariant needs. The tracked output is this procedure and the research note, never the
RAM images, screenshots or save states.
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

LAB_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB_ROOT))

WINDOW_BASE = 0x6000
WINDOW_LENGTH = 0x1F00
BANK_BASE = 0x070100
BANK_LENGTH = 0x10
SOUND_BASE = 0x04BF50
SOUND_LENGTH = 0x10

SAVE_REGION = (0x6140, 0x7E18)  # $055402 saves $6140 + $1CD8 bytes
LEAVE_ROUTINE = 0x055BA6
WALK_COPY = 0x058F78  # copies $7AAE.. to $7A8E.. every frame
RELEASE = 0x04D3EA  # after the replay's own keypad Enter clears $7A0C and resets $915A
SPACE_SCANCODE = 57

# PCs whose first hit the log records with its VBL.
DEFAULT_MARKS = {
    0x05100A: "pre-game key wait: $7A26 = 1, then $05547A for a key",
    0x051030: "pre-game key wait passed",
    0x051052: "New Game: $7A0C = 1, replay pointer $7A08 = $06FD80, clock -15560",
    0x051168: "New Game: script PC $781E = $070110",
    0x051220: "descent over: jmp to the main loop $05942E",
    0x0544D2: "leave path: $7AAE/$7AB0 = 1/$8000",
    0x04D3D8: "keypad Enter with the replay on: clear $7A0C",
}

# Word and long fields read out of the low window.
FIELDS: dict[str, tuple[int, str]] = {
    "scriptPc": (0x781E, ">I"),
    "textPointer": (0x7B98, ">I"),
    "wait": (0x7B9C, ">H"),
    "gate": (0x7BA0, ">H"),
    "clock": (0x793C, ">i"),
    "clockStep": (0x7876, ">H"),
    "walk": (0x7A8E, ">H"),
    "walkPair": (0x7A90, ">H"),
    "occupancy": (0x7AAE, ">H"),
    "occupancyPair": (0x7AB0, ">H"),
    "eyeX": (0x7A92, ">i"),
    "eyeY": (0x7A96, ">i"),
    "eyeZ": (0x7A9A, ">i"),
    "angle7AA2": (0x7AA2, ">H"),
    "angle7AA0": (0x7AA0, ">H"),
    "body": (0x7AA8, ">H"),
    "frame": (0x7AE8, ">H"),
    "arrivalHold": (0x7B0A, ">H"),
    "throttle": (0x7BAC, ">H"),
    "noisePointer": (0x7E18, ">I"),
    "ymSelect": (0x7C06, ">B"),
    "ymMixer": (0x7C04, ">B"),
}

DELAY_SUBROUTINES = {
    0x072CD6: 0x32,
    0x072CE0: 0x64,
    0x072CEA: 0x96,
    0x072CF4: 0xC8,
    0x072CFE: 0xFA,
    0x072D08: 0x1F4,
    0x072D12: 0x2EE,
}


def hms(seconds: int) -> str:
    return f"{seconds // 3600:02d}-{seconds % 3600 // 60:02d}-{seconds % 60:02d}"


def readout(clock: int) -> str | None:
    return hms(-clock) if 0 < -clock < 86400 else None


def read_field(window: bytes, address: int, fmt: str, base: int = WINDOW_BASE) -> int:
    offset = address - base
    return struct.unpack(fmt, window[offset : offset + struct.calcsize(fmt)])[0]


def decode_sample(window: bytes, bank: bytes, sound: bytes, *, index: int, vbl: int) -> dict[str, Any]:
    """One VBL's state, as plain numbers."""
    sample: dict[str, Any] = {"index": index, "vbl": vbl}
    for name, (address, fmt) in FIELDS.items():
        sample[name] = read_field(window, address, fmt)
    sample["readout"] = readout(sample["clock"])
    sample["bankFlag"] = struct.unpack(">H", bank[0:2])[0]
    sample["messageDuration"] = struct.unpack(">H", bank[2:4])[0]
    sample["channelB"] = struct.unpack(">I", sound[4:8])[0]
    sample["channelC"] = struct.unpack(">I", sound[8:12])[0]
    return sample


TRACKED = (
    "scriptPc",
    "gate",
    "walk",
    "occupancy",
    "body",
    "bankFlag",
    "messageDuration",
    "channelB",
    "channelC",
    "clockStep",
    "arrivalHold",
)


def transitions(samples: list[dict[str, Any]], fields: tuple[str, ...] = TRACKED) -> list[dict[str, Any]]:
    """Every VBL where one of `fields` changed, with the clock and frame at that VBL."""
    events: list[dict[str, Any]] = []
    for previous, current in zip(samples, samples[1:]):
        for name in fields:
            if previous[name] != current[name]:
                events.append(
                    {
                        "vbl": current["vbl"],
                        "field": name,
                        "from": previous[name],
                        "to": current[name],
                        "clock": current["clock"],
                        "readout": current["readout"],
                        "frame": current["frame"],
                    }
                )
    return events


def script_timeline(samples: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The script PC's resting points: each PC value, the VBL it was first seen and how long it held."""
    timeline: list[dict[str, Any]] = []
    for sample in samples:
        pc = sample["scriptPc"]
        if timeline and timeline[-1]["pc"] == pc:
            timeline[-1]["vbls"] += 1
            continue
        timeline.append(
            {
                "pc": pc,
                "pcHex": f"${pc:06X}",
                "firstVbl": sample["vbl"],
                "vbls": 1,
                "clock": sample["clock"],
                "readout": sample["readout"],
                "delay": DELAY_SUBROUTINES.get(pc - 2),
            }
        )
    return timeline


def diff_regions(first: bytes, second: bytes, regions: list[tuple[int, int]]) -> list[dict[str, Any]]:
    """Byte runs that differ between two RAM images inside the named [start, end) regions."""
    runs: list[dict[str, Any]] = []
    for start, end in regions:
        address = start
        while address < end:
            if first[address] == second[address]:
                address += 1
                continue
            run_start = address
            while address < end and first[address] != second[address]:
                address += 1
            runs.append(
                {
                    "start": f"${run_start:06X}",
                    "length": address - run_start,
                    "a": first[run_start:address].hex(),
                    "b": second[run_start:address].hex(),
                }
            )
    return runs


def _write_chain(
    run: Path, count: int, start_vbls: int, screenshot_every: int, marks: dict[int, str] | None = None
) -> Path:
    scripts = [run / f"sample-{index:05d}.txt" for index in range(count)]
    for index, script in enumerate(scripts):
        lines = [
            "setopt hex",
            f"savebin {(run / f'w{index:05d}.bin').resolve()} ${WINDOW_BASE:x} ${WINDOW_LENGTH:x}",
            f"savebin {(run / f'k{index:05d}.bin').resolve()} ${BANK_BASE:x} ${BANK_LENGTH:x}",
            f"savebin {(run / f'a{index:05d}.bin').resolve()} ${SOUND_BASE:x} ${SOUND_LENGTH:x}",
        ]
        if screenshot_every and index % screenshot_every == 0:
            lines.append(f"screenshot {(run / f'v{index:05d}.png').resolve()}")
        if index + 1 < count:
            lines.append(f'b VBL = "VBL+1" :once :quiet :file {scripts[index + 1].resolve()}')
            lines.append("c")
        else:
            lines.append("quit")
        script.write_text("\n".join(lines) + "\n", encoding="utf-8")

    leave = run / "on-leave.txt"
    leave.write_text(
        "setopt hex\nr\n"
        f"savebin {(run / 'leave.ram').resolve()} 0 $100000\n"
        f"screenshot {(run / 'leave.png').resolve()}\nc\n",
        encoding="utf-8",
    )
    walk = run / "on-walk.txt"
    walk.write_text(
        "setopt hex\nr\n"
        f"savebin {(run / 'walk.ram').resolve()} 0 $100000\nc\n",
        encoding="utf-8",
    )
    release = run / "on-release.txt"
    release.write_text(
        "setopt hex\nr\n"
        f"savebin {(run / 'release.ram').resolve()} 0 $100000\n"
        f"screenshot {(run / 'release.png').resolve()}\nc\n",
        encoding="utf-8",
    )
    resume = run / "on-mark.txt"
    resume.write_text("c\n", encoding="utf-8")
    mark_lines = "".join(
        f"b pc = ${pc:x} :once :file {resume.resolve()}\n" for pc in sorted(marks or {})
    )
    entry = run / "enter-sampling.txt"
    entry.write_text(
        mark_lines
        + f"b pc = ${LEAVE_ROUTINE:x} :once :file {leave.resolve()}\n"
        + f"b pc = ${RELEASE:x} && ($7a0c).w = 0 && ($7aae).w = 1 :once :file {release.resolve()}\n"
        f"b pc = ${WALK_COPY:x} && ($7aae).w = 1 :once :file {walk.resolve()}\n"
        f'b VBL = "VBL+{start_vbls}" :once :quiet :file {scripts[0].resolve()}\nc\n',
        encoding="utf-8",
    )
    return entry


def probe(
    *,
    roms: Path | None,
    count: int,
    start_vbls: int,
    space_delay: float | None,
    screenshot_every: int,
) -> tuple[Path, dict[str, Any]]:
    from damocleslab.core import LabError, validate_image
    from damocleslab.laboratory import (
        WORK_ROOT,
        _fifo_send,
        _run_id,
        load_configuration,
        resolve_images,
        resolve_roms_root,
    )
    from damocleslab.runtime import build_hatari_command, headless_env
    from damocleslab.toolchain import discover_toolchain

    authority, config = load_configuration()
    root = resolve_roms_root(roms)
    program, tos = resolve_images(authority, root)
    validate_image(program, authority["programImage"], label="Working Authority STX")
    validate_image(tos, authority["tosImage"], label="TOS image")
    hatari, _ = discover_toolchain(config)
    pc = config["checkpoints"]["title-screen"]["pc"]
    title_vbls = int(config["checkpoints"]["title-screen"].get("extraVbls", 1400))

    label = "nospace" if space_delay is None else f"space{space_delay:g}"
    run = WORK_ROOT / _run_id(f"arrival-sequence-{label}-{count}")
    run.mkdir(parents=True)
    entry = _write_chain(run, count, start_vbls, screenshot_every, DEFAULT_MARKS)
    on_title = run / "on-title.txt"
    on_title.write_text(
        f'b VBL = "VBL+{title_vbls}" :once :quiet :file {entry.resolve()}\nc\n', encoding="utf-8"
    )
    parse = run / "boot.txt"
    parse.write_text(f"b pc = ${pc:x} :once :quiet :file {on_title.resolve()}\nc\n", encoding="utf-8")

    fifo = run / "cmd.fifo"
    command = build_hatari_command(
        hatari_binary=hatari,
        tos=tos,
        disk_a=program,
        machine_model=config["machineModel"],
        memsize_mib=config["memsizeMiB"],
        parse_script=parse,
        fast_forward=bool(config.get("fastForward", True)),
        statusbar=False,
        cmd_fifo=fifo,
    )
    env = os.environ.copy()
    env.update(headless_env())

    first_sample = run / "w00000.bin"
    last_sample = run / f"a{count - 1:05d}.bin"
    with (run / "hatari.log").open("w", encoding="utf-8") as log:
        process = subprocess.Popen(
            command, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, text=True, env=env
        )
        try:
            for _ in range(600):
                if fifo.exists() or process.poll() is not None:
                    break
                time.sleep(0.05)
            if not fifo.exists():
                raise LabError(f"Hatari did not create {fifo}")
            with fifo.open("w", encoding="utf-8") as handle:
                deadline = time.time() + 300
                while not first_sample.is_file() and time.time() < deadline:
                    if process.poll() is not None:
                        raise LabError("Hatari exited before the first sample")
                    time.sleep(0.05)
                if space_delay is not None:
                    time.sleep(space_delay)
                    _fifo_send(handle, [f"hatari-event keypress {SPACE_SCANCODE}"])
                deadline = time.time() + 120 + count / 40.0
                while time.time() < deadline:
                    if last_sample.is_file() or process.poll() is not None:
                        break
                    time.sleep(0.2)
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)
            if fifo.exists():
                fifo.unlink()

    result = analyse(run, start_vbls=start_vbls, count=count)
    result["spaceDelay"] = space_delay
    (run / "result.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    return run, result


def parse_marks(log: str, marks: dict[int, str]) -> list[dict[str, Any]]:
    """First hit of each mark PC, as a sample index: the log's `CPU=$pc, VBL=n` stop line,
    less the absolute VBL of sample 0 (the `'VBL+N' -> $v` line of the entry script)."""
    import re

    targets: list[int] = []
    hits: list[dict[str, Any]] = []
    seen: set[int] = set()
    for line in log.splitlines():
        # The title script's `VBL+title` comes first, the entry script's `VBL+start` second;
        # every later one is the chain's `VBL+1`.
        target = re.match(r"- 'VBL\+\d+' -> \$([0-9a-fA-F]+)", line)
        if target and len(targets) < 2:
            targets.append(int(target.group(1), 16))
        stop = re.match(r"CPU=\$([0-9a-fA-F]+), VBL=(\d+)", line)
        if stop:
            pc = int(stop.group(1), 16)
            if pc in marks and pc not in seen:
                seen.add(pc)
                hits.append({"pc": f"${pc:06X}", "hatariVbl": int(stop.group(2)), "what": marks[pc]})
    for hit in hits:
        hit["sample"] = hit["hatariVbl"] - targets[1] if len(targets) == 2 else None
    return hits


def load_samples(run: Path, *, start_vbls: int, count: int) -> list[dict[str, Any]]:
    samples: list[dict[str, Any]] = []
    for index in range(count):
        paths = [run / f"{prefix}{index:05d}.bin" for prefix in ("w", "k", "a")]
        if not all(path.is_file() for path in paths):
            break
        window, bank, sound = (path.read_bytes() for path in paths)
        if len(window) != WINDOW_LENGTH or len(bank) != BANK_LENGTH or len(sound) != SOUND_LENGTH:
            break
        samples.append(decode_sample(window, bank, sound, index=index, vbl=start_vbls + index))
    return samples


def analyse(run: Path, *, start_vbls: int, count: int) -> dict[str, Any]:
    samples = load_samples(run, start_vbls=start_vbls, count=count)
    handover = next((s for s in samples if s["walk"] == 1), None)
    script_start = next((s for s in samples if s["scriptPc"] == 0x070110), None)
    idle = next((s for s in samples if s["scriptPc"] == 0x0703FC), None)
    # The eye every 50 VBLs and at every occupancy or body change: the flight path.
    path = [
        s
        for previous, s in zip([None, *samples], samples)
        if s["index"] % 50 == 0
        or (previous is not None and (previous["occupancy"], previous["body"]) != (s["occupancy"], s["body"]))
    ]
    return {
        "schemaVersion": 1,
        "probe": "arrival-sequence",
        "recordedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "startVbls": start_vbls,
        "count": count,
        "sampleCount": len(samples),
        "scriptStart": script_start,
        "idle": idle,
        "handover": handover,
        "leaveRam": (run / "leave.ram").is_file(),
        "marks": parse_marks(
            (run / "hatari.log").read_text(encoding="utf-8", errors="replace")
            if (run / "hatari.log").is_file()
            else "",
            DEFAULT_MARKS,
        ),
        "walkRam": (run / "walk.ram").is_file(),
        "releaseRam": (run / "release.ram").is_file(),
        "events": transitions(samples),
        "scriptTimeline": script_timeline(samples),
        "path": [
            {k: s[k] for k in ("vbl", "clock", "readout", "occupancy", "body", "eyeX", "eyeY", "eyeZ", "angle7AA0", "angle7AA2", "throttle", "frame")}
            for s in path
        ],
    }


def compare(first: Path, second: Path, image: str) -> dict[str, Any]:
    a = (first / image).read_bytes()
    b = (second / image).read_bytes()
    regions = [SAVE_REGION, (0x7E18, 0x7E1C), (0x915A, 0x915E), (0x070100, 0x070110)]
    whole = diff_regions(a, b, [(0, len(a))])
    return {
        "image": image,
        "saveRegionAndPointerAndBankDiffs": diff_regions(a, b, regions),
        "wholeRamDiffRuns": len(whole),
        "wholeRamDiffBytes": sum(r["length"] for r in whole),
        "wholeRamDiffs": whole[:400],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--roms", type=Path, default=None)
    parser.add_argument("--count", type=int, default=9100, help="VBLs to sample, past the hand-over at about 9,032")
    parser.add_argument("--start-vbls", type=int, default=0, help="VBLs after the title checkpoint")
    parser.add_argument("--space-delay", type=float, default=0.5, help="host seconds before Space")
    parser.add_argument("--no-space", action="store_true", help="never press Space")
    parser.add_argument("--screenshot-every", type=int, default=100, help="0 for none")
    parser.add_argument("--analyse", type=Path, help="re-analyse an existing run directory")
    parser.add_argument("--compare", nargs=2, type=Path, metavar=("RUN_A", "RUN_B"))
    arguments = parser.parse_args(argv)

    if arguments.compare:
        report = {
            image: compare(*arguments.compare, image)
            for image in ("leave.ram", "walk.ram", "release.ram")
            if all((run / image).is_file() for run in arguments.compare)
        }
        print(json.dumps(report, indent=2))
        return 0
    if arguments.analyse:
        result = analyse(arguments.analyse, start_vbls=arguments.start_vbls, count=arguments.count)
        previous = arguments.analyse / "result.json"
        if previous.is_file():
            # `probe` records the Space delay; a re-analysis keeps it.
            result["spaceDelay"] = json.loads(previous.read_text(encoding="utf-8")).get("spaceDelay")
        (arguments.analyse / "result.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        run = arguments.analyse
    else:
        run, result = probe(
            roms=arguments.roms,
            count=arguments.count,
            start_vbls=arguments.start_vbls,
            space_delay=None if arguments.no_space else arguments.space_delay,
            screenshot_every=arguments.screenshot_every,
        )
    print(f"run: {run}")
    print(f"samples: {result['sampleCount']}/{result['count']}")
    for key in ("scriptStart", "idle", "handover"):
        sample = result[key]
        if sample is None:
            print(f"{key}: not reached")
        else:
            print(f"{key}: VBL {sample['vbl']} clock {sample['clock']} {sample['readout']} frame {sample['frame']}")
    return 0 if result["handover"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

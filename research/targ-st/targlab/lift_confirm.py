"""Confirm Targ ST surface lifts (including remote 81-35 and 136-136) in Hatari (#1100).

Each case boots to VBL 6000 (on foot, outdoors), places the player on the lift
pad (`$623A6` = cellX, `$623AE` = cellZ, `$623A8` = `$623B0` = `$7200`), and
calls the real lift dispatch `$47EC6` (which runs the pad check and `$47FFA`
table lookup at `$47F30`). It records VBL timestamps for descent start,
submerge (`$48140`), and descent stop (`$4817C`), then calls `$47EC6` again
indoors to ride back up to the surface, recording ascent start (`$47F26`),
surfacing (`$480B6`), and ascent stop (`$4314A`).

An off-pad negative case (`off-pad-81-35`) places the player at `81-35` with
sub-cell X = `$6F00` (`$6F >> 2 = 27 != 28`) and verifies `$47F92` is never hit.

Raw RAM dumps and logs stay under `restricted/targ-st-lifts-1100/` in the main
checkout.

    python3 -m targlab confirm-lifts
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import threading
from pathlib import Path
from typing import Any

from .confirm import machine_args
from .disk import REPOSITORY, sha256
from .door_crossing import chain

OUT = REPOSITORY / 'restricted' / 'targ-st-lifts-1100'

# name: (expected_room, cell_x, cell_z, sub_x, sub_z, expect_trigger)
CASES: dict[str, tuple[int, int, int, int, int, bool]] = {
    'room-1-09-06': (1, 9, 6, 0x7200, 0x7200, True),
    'room-6-81-35': (6, 81, 35, 0x7200, 0x7200, True),
    'room-7-136-136': (7, 136, 136, 0x7200, 0x7200, True),
    'off-pad-81-35': (6, 81, 35, 0x6F00, 0x7200, False),
}


def _word(value: int) -> str:
    return f'${value >> 8:02x} ${value & 0xff:02x}'


def scripts(
    directory: Path,
    cell_x: int,
    cell_z: int,
    sub_x: int,
    sub_z: int,
    expect_trigger: bool,
) -> None:
    always = ''.join(
        f'b pc = ${pc:x} :trace\n'
        for pc in (0x47F92, 0x48140, 0x4817C, 0x47F26, 0x480B6, 0x4314A)
    )
    place = [
        f'w $623a6 {_word(cell_x)}',
        f'w $623a8 {_word(sub_x)}',
        f'w $623ae {_word(cell_z)}',
        f'w $623b0 {_word(sub_z)}',
        'echo placed',
        'r pc=$47ec6',
    ]
    if expect_trigger:
        steps: list[tuple[str, list[str]]] = [
            ('VBL = 6000 :trace :once :quiet', []),
            ('pc = $45304 :once :quiet', place),
            ('pc = $4817c :once', ['echo down-stopped']),
            ('pc = $45304 :once :quiet', [
                'savebin $D/room.ram 0 $100000',
                'echo start-up',
                'r pc=$47ec6',
            ]),
            ('pc = $4314a :once', ['echo up-stopped']),
            ('pc = $45304 :once :quiet', [
                'savebin $D/surface.ram 0 $100000',
                'quit',
            ]),
        ]
    else:
        steps = [
            ('VBL = 6000 :trace :once :quiet', []),
            ('pc = $45304 :once :quiet', place),
            ('pc = $45304 :30 :once :quiet', [
                'savebin $D/refused.ram 0 $100000',
                'quit',
            ]),
        ]
    chain(
        directory,
        always,
        [(cond, [cmd.replace('$D', str(directory)) for cmd in cmds]) for cond, cmds in steps],
    )
    (directory / 'empty.cfg').write_text('')


def _read_state(ram: bytes) -> dict[str, int]:
    return {
        'underground': int.from_bytes(ram[0x623FC:0x623FE], 'big'),
        'room': int.from_bytes(ram[0x62452:0x62454], 'big'),
        'cellX': int.from_bytes(ram[0x623A6:0x623A8], 'big'),
        'subX': int.from_bytes(ram[0x623A8:0x623AA], 'big'),
        'altitude': int.from_bytes(ram[0x623AA:0x623AE], 'big'),
        'cellZ': int.from_bytes(ram[0x623AE:0x623B0], 'big'),
        'subZ': int.from_bytes(ram[0x623B0:0x623B2], 'big'),
        'grounded': int.from_bytes(ram[0x623B2:0x623B4], 'big'),
        'liftState': int.from_bytes(ram[0x6244C:0x6244E], 'big'),
        'colonyFlag': int.from_bytes(ram[0x624A4:0x624A6], 'big'),
    }


def _parse_vbls(log: str) -> dict[str, list[int]]:
    after_place = log[log.find('placed'):] if 'placed' in log else log
    hits: dict[str, list[int]] = {}
    for pc_hex, vbl in re.findall(r'CPU=\$([0-9a-f]+), VBL=(\d+)', after_place):
        key = f'${pc_hex.upper()}'
        hits.setdefault(key, []).append(int(vbl))
    return hits


def run_case(name: str, spec: tuple[int, int, int, int, int, bool]) -> dict[str, Any]:
    expected_room, cell_x, cell_z, sub_x, sub_z, expect_trigger = spec
    directory = OUT / name
    directory.mkdir(parents=True, exist_ok=True)
    for old in directory.iterdir():
        old.unlink()
    scripts(directory, cell_x, cell_z, sub_x, sub_z, expect_trigger)
    args = machine_args(directory, rebuilt=True)
    env = {**os.environ, 'SDL_VIDEODRIVER': 'dummy', 'SDL_AUDIODRIVER': 'dummy'}
    log_path = directory / 'hatari.log'
    with log_path.open('w') as log_file:
        process = subprocess.Popen(
            args,
            stdout=log_file,
            stderr=log_file,
            stdin=subprocess.DEVNULL,
            env=env,
        )
        try:
            returncode = process.wait(timeout=180)
        finally:
            if process.poll() is None:
                process.kill()
    log = log_path.read_text(errors='replace')
    if returncode != 0:
        raise RuntimeError(f'Hatari failed for {name} (exit {returncode}): {log[-400:]}')

    hits = _parse_vbls(log)
    entry: dict[str, Any] = {
        'expectedRoom': expected_room,
        'cell': [cell_x, cell_z],
        'subCell': [f'${sub_x:04x}', f'${sub_z:04x}'],
        'expectTrigger': expect_trigger,
        'hits': hits,
    }
    if expect_trigger:
        room_ram = (directory / 'room.ram').read_bytes()
        surface_ram = (directory / 'surface.ram').read_bytes()
        entry['roomState'] = _read_state(room_ram)
        entry['surfaceState'] = _read_state(surface_ram)
        entry['roomRamSha256'] = sha256(room_ram)
        entry['surfaceRamSha256'] = sha256(surface_ram)
        down_start = hits.get('$47F92', [None])[0]
        down_scene = hits.get('$48140', [None])[0]
        down_stop = hits.get('$4817C', [None])[0]
        up_start = hits.get('$47F26', [None])[0]
        up_scene = hits.get('$480B6', [None])[0]
        up_stop = hits.get('$4314A', [None])[0]
        entry['timingVbls'] = {
            'down': {
                'sceneAt': None if None in (down_start, down_scene) else down_scene - down_start,
                'stopAt': None if None in (down_start, down_stop) else down_stop - down_start,
            },
            'up': {
                'sceneAt': None if None in (up_start, up_scene) else up_scene - up_start,
                'stopAt': None if None in (up_start, up_stop) else up_stop - up_start,
            },
        }
    else:
        refused_ram = (directory / 'refused.ram').read_bytes()
        entry['refusedState'] = _read_state(refused_ram)
        entry['refusedRamSha256'] = sha256(refused_ram)
    return entry


def confirm_lifts(selected: list[str] | None = None) -> Path:
    names = selected or list(CASES)
    OUT.mkdir(parents=True, exist_ok=True)
    results: dict[str, Any] = {}
    errors: list[tuple[str, Exception]] = []

    def worker(case_name: str) -> None:
        try:
            results[case_name] = run_case(case_name, CASES[case_name])
        except Exception as exc:  # noqa: BLE001
            errors.append((case_name, exc))

    threads = [threading.Thread(target=worker, args=(n,)) for n in names]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    if errors:
        raise RuntimeError('; '.join(f'{n}: {e}' for n, e in errors))

    report = {'cases': {n: results[n] for n in names}}
    path = OUT / 'report.json'
    path.write_text(json.dumps(report, indent=2, sort_keys=True) + '\n')
    return path

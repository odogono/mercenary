"""Targ ST lift table and trigger facts (#1100), checked against the pinned disk.

E1 loads at `$40000`; offsets are file-relative. The facts pin the 68000 code
bytes and the entrance table at `$47FFA` so a changed disk fails loudly instead
of being misread. See docs/research/targ-st-remote-lifts.md.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from .door import E1_BASE

ENTRANCE_TABLE_OFFSET = 0x7FFA
COLONY_CRAFT_ROOM = 8
REMOTE_ROOMS = frozenset({6, 7})
ORDINARY_TIMING_DOWN = {'sceneAt': 193, 'stopAt': 340}
ORDINARY_TIMING_UP = {'sceneAt': 206, 'stopAt': 338}

FACTS = {
    # Lift trigger entry ($47EC6): ignore if lift active ($6244C != 0); if on
    # surface ($623FC == 0) branch to $47F30; otherwise walk $47FFA by room id
    # ($62452) and store (cellX << 16 | cellZ) at $624E6 for surfacing.
    'liftDispatch': (
        0x7EC6,
        '4a790006244c6600012a4a79000623fc6758207c00047ffa3039000624523218670001102418b00166f423c2000624e6',
    ),
    # Ascent start ($47F1E): lift position $0042 (stage 0, pos 66), state 1.
    'ascentStart': (0x7F1E, '33fc00420006244e33fc00010006244c4e75'),
    # Surface pad & cell check ($47F30): require $623B2 != 0, X/Z middle bytes
    # shifted right 2 == $1C (28), match unsigned (cellX, cellZ) in $47FFA,
    # enforce Room 5 pass ($631E2 bit 7) or show message $39 (57).
    'padAndCellCheck': (
        0x7F30,
        '4a79000623b2670000c01239000623a8e4090c01001c660000b0'
        '1239000623b0e4090c01001c660000a03239000623a648413239000623ae'
        '028100ff00ff207c00047ffa301867000080b29866f60c400005660e'
        '4a39000631e26b0672396000c230',
    ),
    # Descent start ($47F92): store destination Room in $62452, state $8000.
    'descentStart': (0x7F92, '33c00006245233fc80000006244c'),
    # Descent initial position ($47FF0): stage $0D, pos $84 (132).
    'descentInitPos': (0x7FF0, '33fc0d840006244e4e75'),
    # Entrance table ($47FFA): (room: u16, cellX: u16, cellZ: u16) * 8 + $0000.
    'entranceTable': (
        0x7FFA,
        '000100090006'
        '000200090005'
        '000300030000'
        '0004000b000d'
        '00050003000f'
        '000600510023'
        '000700880088'
        '000800080008'
        '0000',
    ),
    # Surfacing ($480AE): at stage 12 ($600 >> 1), restore cell X/Z from
    # $624E6/$624E8 and set X/Z sub-cell to $7200 (surfaceMiddle = $72 = 114).
    'surfaceWrite': (
        0x80AE,
        '0c400600660000c033f9000624e8000623ae33f9000624e6000623a6343c720033c2000623b033c2000623a8',
    ),
    # Submerging ($48138): at stage 8 ($400 >> 1), set underground flag, enter
    # Room $62452 via $44B5A, centre X/Z at $0800, clear Colony Craft flag.
    'submergeWrite': (
        0x8138,
        '0c8000000400663433fc0001000623fc303900062452720013fc0020000624926100ca00'
        '33fc0800000623a833fc0800000623b033fc0000000624a44e75',
    ),
    # Descent completion ($48176): clear lift active flag once altitude <= $80.
    'descentStop': (0x8176, '0c4100806ef833fc00000006244c'),
    # Ascent completion ($430CC): stop at stage 14 ($0E00).
    'ascentStop': (0x30CC, '0c400e006778'),
}


def check_code(e1: bytes) -> dict[str, Any]:
    """Verify every pinned lift code fact in E1 and return decoded lift data."""
    mismatches = []
    for name, (offset, expected_hex) in FACTS.items():
        expected = bytes.fromhex(expected_hex)
        actual = e1[offset : offset + len(expected)]
        if actual != expected:
            mismatches.append(f'{name} at ${E1_BASE + offset:x}: expected {expected_hex}, got {actual.hex()}')
    if mismatches:
        raise ValueError('E1 lift facts failed:\n' + '\n'.join(mismatches))

    entries: list[dict[str, Any]] = []
    pos = ENTRANCE_TABLE_OFFSET
    while True:
        room = int.from_bytes(e1[pos : pos + 2], 'big')
        if room == 0:
            break
        cell_x = int.from_bytes(e1[pos + 2 : pos + 4], 'big')
        cell_z = int.from_bytes(e1[pos + 4 : pos + 6], 'big')
        entries.append({'site': room, 'room': room, 'cell': [cell_x, cell_z]})
        pos += 6

    ordinary = [entry for entry in entries if entry['room'] != COLONY_CRAFT_ROOM]
    colony = [entry for entry in entries if entry['room'] == COLONY_CRAFT_ROOM]
    if len(colony) != 1:
        raise ValueError(f'Expected 1 Colony Craft lift entry, found {len(colony)}')

    return {
        'base': f'${E1_BASE:x}',
        'tableAddress': f'${E1_BASE + ENTRANCE_TABLE_OFFSET:x}',
        'factsChecked': len(FACTS),
        'entrances': ordinary,
        'colonyCraft': colony[0],
        'pad': {
            'shift': (e1[0x7F40] >> 1) & 0x7 if (e1[0x7F40] >> 1) & 0x7 else 8,
            'x': e1[0x7F45],
            'z': e1[0x7F55],
        },
        'submergeMiddle': e1[0x815E],
        'surfaceMiddle': e1[0x80CC],
        'access': {
            'restrictedRoom': int.from_bytes(e1[0x7F80:0x7F82], 'big'),
            'passSlot': 46,
            'refusalMessage': e1[0x7F8D],
        },
    }


def export_lifts(e1: bytes, payload_dir: Path) -> tuple[Path, Path]:
    """Deterministically apply ST-verified remote lifts to underground.json and manifest.json."""
    decoded = check_code(e1)
    underground_path = payload_dir / 'underground.json'
    manifest_path = payload_dir / 'manifest.json'

    underground = json.loads(underground_path.read_text())
    entrances: list[dict[str, Any]] = []
    for entry in decoded['entrances']:
        item: dict[str, Any] = {
            'cell': list(entry['cell']),
            'room': entry['room'],
            'site': entry['site'],
        }
        if entry['room'] in REMOTE_ROOMS:
            item['surfaceMiddle'] = decoded['surfaceMiddle']
        entrances.append(item)

    underground['entrances'] = entrances
    underground['counts']['undergroundEntrances'] = len(entrances)

    timing = [t for t in underground['lift']['timing'] if t['room'] not in REMOTE_ROOMS]
    for room in sorted(REMOTE_ROOMS):
        timing.append({
            'down': dict(ORDINARY_TIMING_DOWN),
            'room': room,
            'up': dict(ORDINARY_TIMING_UP),
        })
    timing.sort(key=lambda t: t['room'])
    underground['lift']['timing'] = timing

    underground_bytes = (
        json.dumps(underground, separators=(',', ':'), sort_keys=True) + '\n'
    ).encode()
    underground_path.write_bytes(underground_bytes)

    manifest = json.loads(manifest_path.read_text())
    manifest['counts']['underground.undergroundEntrances'] = len(entrances)
    updated_file = False
    for entry in manifest['files']:
        if entry.get('path') == 'underground.json':
            entry['sha256'] = hashlib.sha256(underground_bytes).hexdigest()
            entry['size'] = len(underground_bytes)
            updated_file = True
    if not updated_file:
        raise ValueError('manifest.json has no entry for underground.json')
    manifest_bytes = (
        json.dumps(manifest, separators=(',', ':'), sort_keys=True) + '\n'
    ).encode()
    manifest_path.write_bytes(manifest_bytes)
    return underground_path, manifest_path

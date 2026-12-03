"""Targ ST lift table, VBL stepper, YM2149 audio, and trigger facts (#1100, #1115).

E1 loads at `$40000`; offsets are file-relative. The facts pin the 68000 code
bytes, the `$42FAC` Lift Journey table, and the `$47FFA` entrance table so a
changed disk fails loudly instead of being misread. See
docs/research/targ-st-remote-lifts.md and docs/research/targ-st-lift-journey.md.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from .door import E1_BASE

LIFT_TABLE_OFFSET = 0x2FAC
LIFT_TABLE_ENTRIES = 28
ENTRANCE_TABLE_OFFSET = 0x7FFA
COLONY_CRAFT_ROOM = 8

FACTS = {
    # Lift Journey table ($42FAC, 28 * 4 bytes: ST 0RGB word, motion rate, YM2149 pitch byte).
    'liftTable': (
        0x2FAC,
        '0000026000000260000002600000045800000850000008500000085000000850'
        '0000085000000850000008500000085000000850000008500000085000000850'
        '0333085003330850031008500310085000100850001008500320085003200850'
        '01110558011103600777027007770180',
    ),
    # VBL stepper + ascent arm ($43034): 16-bit cmpi.w #$42,d0 phase index into $42FAC,
    # YM2149 dual-channel motor hum (ch B = pitch<<4, ch C = ch B + $400, mixer $F8, vol $0B),
    # ascent advance (+rate, wrap at $84 -> next stage, stop at $0E00).
    'vblStepperUp': (
        0x3034,
        '30390006244e3200ea49024100f80c4000426d0408c10002207c00042facd0c1'
        '4a790006244c6b000124720012280003e941340111fc0002880011c18802e049'
        '11fc0003880011c188020642040011fc0004880011c28802e04a11fc00058800'
        '11c2880211fc0007880011fc00f8880211fc0009880011fc000b880211fc000a'
        '880011fc000b8802d02800020c000084656a004000ff52400c400e0067780c40'
        '07006d6a',
    ),
    # Ascent completion ($4314A): clear $6244C, restore palette, silence YM2149 ch B & C.
    'ascentStopAudio': (
        0x314A,
        '33fc00000006244c23f9000623f20006244023f9000623f600062444'
        '11fc0009880011fc0000880211fc000a880011fc000088024e75',
    ),
    # VBL descent arm ($43180): YM2149 dual-channel motor hum, sub.b $2(a0),d0, wrap to $83.
    'vblStepperDown': (
        0x3180,
        '720012280003e941340111fc0002880011c18802e04911fc0003880011c18802'
        '0642040011fc0004880011c28802e04a11fc0005880011c2880211fc00078800'
        '11fc00f8880211fc0009880011fc000b880211fc000a880011fc000b88029028'
        '00026400ff4c04400100103c00830c4006006d00ff3c',
    ),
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
    # Descent palette init ($47FA0): prime lower/upper split palettes from $4300C/$43004.
    'descentInitPalette': (
        0x7FA0,
        '33f90004300c0006244033f90004300c0006244233f90004300c0006244433f90004300c00062446'
        '33f9000430040006243833f9000430040006243a33f9000430040006243c33f9000430040006243e',
    ),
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
    # Camera altitude ($48058): ((pos * $F83E) >> 16) + $40 + ((d0 >> 1) & $FF80),
    # wrap >= $600 -> -$700, add $40FF00 when Colony Craft flag ($624A4) is set.
    'cameraAltitude': (
        0x8058,
        '30390006244e32003400024100ffc2fcf83e484106410040e2480240ff80d240'
        '48c10c4106006d140481000007004a79000624a4670606810040ff0023c1000623aa',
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
    # Descent completion ($48176): clear lift active flag once altitude <= $80, silence YM2149.
    'descentStopAudio': (
        0x8176,
        '0c4100806ef833fc00000006244c13fc0009000624ec11fc0009880011fc00008802'
        '13fc000a000624ec11fc000a880011fc',
    ),
}


def simulate_st_lift(motion_rates: list[int], direction: str) -> dict[str, int]:
    """Simulate the exact 68000 VBL stepper ($43034) and main-loop check ($48058)."""
    d0 = 0x0042 if direction == 'up' else 0x0D84
    vbl = 0
    scene_at: int | None = None
    while vbl < 1000:
        vbl += 1
        idx = ((d0 >> 7) & 0x1E) | (1 if d0 >= 0x42 else 0)
        rate = motion_rates[idx]
        if direction == 'up':
            lo = ((d0 & 0xFF) + rate) & 0xFF
            d0 = (d0 & 0xFF00) | lo
            if lo >= 0x84:
                d0 = ((d0 | 0xFF) + 1) & 0xFFFF
                if d0 == 0x0E00:
                    if scene_at is None:
                        raise ValueError('ST lift ascent stopped before scene change')
                    return {'sceneAt': scene_at, 'stopAt': vbl}
        else:
            lo = (d0 & 0xFF) - rate
            if lo < 0:
                d0 = ((d0 - 0x100) & 0xFF00) | 0x83
            else:
                d0 = (d0 & 0xFF00) | lo
        stage_d0 = (d0 >> 1) & 0xFF80
        pos = d0 & 0xFF
        alt = ((pos * 0xF83E) >> 16) + 0x40 + stage_d0
        if alt >= 0x600:
            alt -= 0x700
        if direction == 'up' and scene_at is None and stage_d0 == 0x600:
            scene_at = vbl
        if direction == 'down' and scene_at is None and stage_d0 == 0x400:
            scene_at = vbl
        if direction == 'down' and scene_at is not None and alt <= 0x80:
            return {'sceneAt': scene_at, 'stopAt': vbl}
    raise ValueError(f'ST lift simulation did not terminate for direction={direction}')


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

    motion_rates: list[int] = []
    pitch_bytes: list[int] = []
    stage_colours: list[int] = []
    for i in range(LIFT_TABLE_ENTRIES):
        off = LIFT_TABLE_OFFSET + i * 4
        colour = int.from_bytes(e1[off : off + 2], 'big')
        rate = e1[off + 2]
        pitch = e1[off + 3]
        motion_rates.append(rate)
        pitch_bytes.append(pitch)
        if i % 2 == 0:
            stage_colours.append(colour)

    timing_down = simulate_st_lift(motion_rates, 'down')
    timing_up = simulate_st_lift(motion_rates, 'up')

    return {
        'base': f'${E1_BASE:x}',
        'tableAddress': f'${E1_BASE + ENTRANCE_TABLE_OFFSET:x}',
        'liftTableAddress': f'${E1_BASE + LIFT_TABLE_OFFSET:x}',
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
        'descendingInitPosition': e1[0x7FF3],
        'motionRates': motion_rates,
        'pitchHighBytes': pitch_bytes,
        'stStageColours': stage_colours,
        'timing': {'down': timing_down, 'up': timing_up},
        'access': {
            'restrictedRoom': int.from_bytes(e1[0x7F80:0x7F82], 'big'),
            'passSlot': 46,
            'refusalMessage': e1[0x7F8D],
        },
    }


def export_lifts(e1: bytes, payload_dir: Path) -> tuple[Path, Path]:
    """Deterministically apply ST-verified lifts, timing, and $42FAC table to underground.json."""
    decoded = check_code(e1)
    underground_path = payload_dir / 'underground.json'
    manifest_path = payload_dir / 'manifest.json'

    underground = json.loads(underground_path.read_text())
    entrances: list[dict[str, Any]] = [
        {
            'cell': list(entry['cell']),
            'room': entry['room'],
            'site': entry['site'],
        }
        for entry in decoded['entrances']
    ]

    underground['entrances'] = entrances
    underground['counts']['undergroundEntrances'] = len(entrances)

    lift_doc = underground['lift']
    lift_doc['surfaceMiddle'] = decoded['surfaceMiddle']
    lift_doc['submergeMiddle'] = decoded['submergeMiddle']
    lift_doc['cameraOffsets'] = {'ascending': 0, 'descending': 0}
    lift_doc['descending']['position'] = decoded['descendingInitPosition']
    lift_doc['motionRates'] = list(decoded['motionRates'])
    lift_doc['pitchHighBytes'] = list(decoded['pitchHighBytes'])
    lift_doc['screen']['rasterBase'] = 2
    lift_doc['screen']['stStageColours'] = list(decoded['stStageColours'])

    all_rooms = [entry['room'] for entry in decoded['entrances']] + [decoded['colonyCraft']['room']]
    lift_doc['timing'] = [
        {
            'down': dict(decoded['timing']['down']),
            'room': room,
            'up': dict(decoded['timing']['up']),
        }
        for room in sorted(all_rooms)
    ]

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

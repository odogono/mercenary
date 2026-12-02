#!/usr/bin/env python3
"""Write or check the portable ledger for the manual Body Landing on CLOTHO, CLOTHO NEW TOWN,
bus 16, PCB POWERGEN and EXPLOSIVE 76 (#1134).

The runs are Restricted Material under `restricted/mercenary-iii-1134/` in the main checkout:
the probe that drove Hatari (`probe/`), the evidence run (`runs/c-land-evidence/`), two repeat
replays (`runs/c-repro-a/`, `runs/c-repro-b/`), the crossing trace (`runs/c-cross/`), and the
CLOTHO NEW TOWN witnesses (`runs/explosive/explosive-take-*`, `runs/explosive/pcb-door-*`).
This script reads those captures, checks their hashes, decodes the fields the report cites and
writes `clotho-body-landing-evidence.json` beside the lab README. `--check` regenerates the
ledger in memory and fails if it differs from the tracked one. It does not run Hatari, and it
copies no code, RAM or screen into the ledger: only inputs, hashes and decoded numbers.

It reuses the field readers of #1065's ERIS ledger, `eris-body-landing-evidence.py`.

    python3 research/mercenary-iii-st/scripts/clotho-body-landing-evidence.py [--check]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB))
from m3lab import snapshot_owners, tourcraft_export  # noqa: E402
from m3lab.ram import Ram  # noqa: E402

_spec = importlib.util.spec_from_file_location('eris_ledger', Path(__file__).with_name('eris-body-landing-evidence.py'))
ERIS = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ERIS)

REPOSITORY = LAB.parents[1]
ROOT = REPOSITORY / 'restricted' / 'mercenary-iii-1134'
LEDGER = LAB / 'clotho-body-landing-evidence.json'
CENSUS = REPOSITORY / 'restricted' / 'mercenary-iii-647' / 'runs' / 'location-census-334983y7' / 'all-groups'

CLOTHO = 24
GROUP = 50
ERIS_LANDING_FRAME = 1043
LANDING_FRAME = 2012
ROTATION = 0x575A + CLOTHO  # Body Rotation accumulators, by table offset
EXPLOSIVE = 76
BUS_SLOT = 16
PROBE_FILES = ('c_route.json', 'c_evidence.py', 'c_repro.py', 'c_cross.py', 'c_explosive.py')
CAPTURES = ('pc-5a15e-landing', 'pc-4ef3c-rotation', 'pc-5a178-point', 'pc-5a1e6-posecopy',
            'pc-5a208-encounter', 'pc-5a246-after', f'f{LANDING_FRAME - 1}', f'f{LANDING_FRAME}')

M_IMAGE = REPOSITORY / 'restricted' / 'mercenary-iii-708' / 'presentation' / 'exact2' / 'start.ram'
D_IMAGE = REPOSITORY / 'restricted' / 'mercenary-iii-1006' / 'damocles-first-world.ram'
BODY_ROWS = (
    ('centreX', 0x5350, 0x5F40, 4), ('centreY', 0x56DA, 0x626A, 4), ('centreZ', 0x53D0, 0x5FC0, 4),
    ('extent', 0x5450, 0x6040, 4), ('colour', 0x54D2, 0x60C2, 2), ('rotationRate', 0x7AEA, 0x835C, 4),
    ('selectedLong', 0x782A, 0x809C, 4), ('skyNight', 0x7B6A, 0x85DC, 2), ('skyDay', 0x7B6C, 0x85DE, 2),
    ('environment', 0x7BEA, 0x865C, 4),
)


def island_records(r: Ram) -> list[str]:
    """The Body's island list: [$4BD1E] plus the signed word at offset / 2, ten-byte records to a
    negative first word."""
    base = r.long(0x4BD1E)
    entry = r.word(base + CLOTHO // 2)
    p, out = base + (entry - 0x10000 if entry & 0x8000 else entry), []
    while not r.word(p) & 0x8000 and len(out) < 12:
        out.append(r.bytes(p, p + 10).hex())
        p += 10
    return out


def sky_list_bytes(r: Ram, pointer: int) -> list[int]:
    end = r.data.index(0xFF, pointer)
    return list(r.bytes(pointer, end))


def body_records() -> dict:
    m, d = Ram.load(M_IMAGE), Ram.load(D_IMAGE)
    fields = {}
    for name, ma, da, width in BODY_ROWS:
        read = (lambda r, a: r.long(a)) if width == 4 else (lambda r, a: r.word(a))
        mv, dv = read(m, ma + CLOTHO), read(d, da + CLOTHO)
        if name == 'colour':
            mv, dv = mv & 0xFFF, dv & 0xFFF
        fields[name] = {'mercenaryIII': {'address': f'${ma + CLOTHO:05X}', 'value': f'${mv:08X}'},
                        'damocles': {'address': f'${da + CLOTHO:05X}', 'value': f'${dv:08X}'},
                        'same': mv == dv}
    m_sky = sky_list_bytes(m, m.long(0x782A + CLOTHO))
    d_sky = sky_list_bytes(d, d.long(0x809C + CLOTHO))
    islands = {'mercenaryIII': island_records(m), 'damocles': island_records(d)}
    return {
        'images': {'mercenaryIII': {'path': str(M_IMAGE.relative_to(REPOSITORY)), 'sha256': m.sha256},
                   'damocles': {'path': str(D_IMAGE.relative_to(REPOSITORY)), 'sha256': d.sha256}},
        'decoder': 'restricted/mercenary-iii-1084/scripts/decode-body.py, these rows',
        'fields': fields,
        'skyDrawList': {'mercenaryIII': {'pointer': f'${m.long(0x782A + CLOTHO):05X}', 'bodyOffsets': m_sky,
                                         'bodyIndices': [b // 4 for b in m_sky]},
                        'damocles': {'pointer': f'${d.long(0x809C + CLOTHO):05X}', 'bodyOffsets': d_sky,
                                     'bodyIndices': [b // 4 for b in d_sky]},
                        'same': m_sky == d_sky},
        'islands': {**islands, 'same': islands['mercenaryIII'] == islands['damocles']},
    }


def classify(addresses: list[int]) -> dict:
    """Differing game bytes by owner, where known."""
    out = {'tick $53094': 0, 'rotation accumulators $575A..$57D9': 0, 'other below $8000': 0, '$8000 and above': 0}
    for x in addresses:
        key = ('rotation accumulators $575A..$57D9' if 0x575A <= x < 0x57DA else 'tick $53094' if 0x53094 <= x < 0x53098
               else 'other below $8000' if x < 0x8000 else '$8000 and above')
        out[key] += 1
    return out


def triggers(r: Ram) -> dict:
    """A pin of the bound group's location-trigger table at [$70FC]."""
    lo = p = r.long(0x70FC)
    while r.byte(p):
        p += 4
    return {'range': [f'${lo:05X}', f'${p + 1:05X}'], 'rows': (p - lo) // 4,
            'sha256': ERIS.sha(r.bytes(lo, p + 1))}


def workspace_info(m: Ram, d: Ram, g50: Ram) -> dict:
    """Group 50 (CLOTHO NEW TOWN) census pin, bus 16 service pin, trigger table pin and Damocles
    cell-diff summary."""
    occupied = sum(1 for c in range(256) if ((g50.byte(0x4CF0 + 4 * c) << 8) | g50.byte(0x4CF0 + 4 * c + 1)) & 0x1FF)
    residents = [s for s in range(256) if m.byte(0x681C + 4 * s) == CLOTHO]
    svcs = tourcraft_export.island_services({'scope': {'workspaceGroups': [GROUP]}}, m)['groups'][0]
    bus = svcs['buses'][0]
    diff_note = json.loads((ROOT / 'notes' / 'clotho-cells-diff.json').read_text())
    out = {
        'group': GROUP,
        'censusRam': str((CENSUS / 'group-50.ram').relative_to(REPOSITORY)),
        'censusRamSha256': g50.sha256,
        'workspaceRange': ['$04CF0', '$050F0'],
        'workspaceSha256': ERIS.sha(g50.bytes(0x4CF0, 0x50F0)),
        'placements': occupied,
        'residents': len(residents),
        'residentSlots': residents,
        'damoclesDiffNote': str((ROOT / 'notes' / 'clotho-cells-diff.json').relative_to(REPOSITORY)),
        'damoclesDiffSha256': ERIS.sha((ROOT / 'notes' / 'clotho-cells-diff.json').read_bytes()),
        'damoclesStream': diff_note['streams'],
        'damoclesDiffCounts': diff_note['counts'],
        'm3StaticEqualsBuilder': diff_note['m3StaticEqualsBuilder'],
        'services': {
            'list': svcs['list'],
            'pointerSource': svcs['pointerSource'],
            'source': svcs['source'],
            'buses': [{'slot': bus['slot'], 'rate': bus['rate'], 'routeNumber': bus['routeNumber'],
                       'waypoints': len(bus['route']), 'source': bus['source']}],
            'taxis': len(svcs['taxis']),
            'passengers': len(svcs['passengers']),
        },
        'triggers': {
            'group': GROUP,
            **triggers(g50),
            'note': str((ROOT / 'notes' / 'clotho-location-triggers.json').relative_to(REPOSITORY)),
            'damoclesRowsAt25C69': 0 if d.byte(0x25C69) == 0 else -1,
        },
    }
    out['assertions'] = {
        'group 50 holds 22 placements and 13 residents': occupied == 22 and len(residents) == 13,
        'static stream matches built $4CF0 workspace': diff_note['m3StaticEqualsBuilder'] is True,
        'bus 16 at $42B98 has 28 waypoints, 0 taxis, 0 passenger rows': (
            svcs['list'] == '$42B98' and bus['slot'] == BUS_SLOT and bus['routeNumber'] == 13616
            and len(bus['route']) == 28 and len(svcs['taxis']) == 0 and len(svcs['passengers']) == 0
        ),
        'group 50 has one location trigger ($01 / 0 / 0 -> script 140), Damocles has 0': (
            out['triggers']['rows'] == 1 and g50.bytes(0x238B7, 0x238BC) == bytes([1, 0, 0, 140, 0])
            and out['triggers']['damoclesRowsAt25C69'] == 0
        ),
    }
    return out


def run_dir(parent: Path, prefix: str) -> Path:
    found = sorted(parent.glob(f'{prefix}-*'))
    if len(found) != 1:
        raise SystemExit(f'expected one {prefix} run in {parent}, found {len(found)}')
    return found[0]


def crossing() -> dict:
    """The whole crossing from ERIS, traced at every loop top (`runs/c-cross`), with full RAM
    every 100 frames for the encounter request."""
    run = ROOT / 'runs' / 'c-cross'
    track = json.loads((run / 'track.json').read_text())
    frames = sorted(map(int, track))
    nearest, prev = [], None
    for f in frames:
        key = (track[str(f)]['selector'], track[str(f)]['nearest'])
        if key != prev:
            nearest.append({'frame': f, 'selector': key[0], 'nearest': key[1], 'hold': track[str(f)]['hold']})
        prev = key
    holds = [f for f in frames if track[str(f)]['hold']]
    samples = []
    for ram in sorted(run.glob('f*.ram'), key=lambda p: int(p.stem[1:])):
        r = Ram.load(ram)
        samples.append({'frame': int(ram.stem[1:]), 'ramSha256': r.sha256,
                        'encounterRequest': f'${r.word(0x6FF48):04X}',
                        'encounterBits7271': f'${r.byte(0x7271):02X}',
                        'hold': r.word(0x71A2), 'nearest': r.long(0x6FB6)})
    out = {
        'run': str(run.relative_to(REPOSITORY)), 'traceSha256': ERIS.sha((run / 'track.json').read_bytes()),
        'frames': [frames[0], frames[-1]], 'holdFrames': [holds[0], holds[-1]],
        'holdAtLeaving': track[str(holds[0])]['hold'], 'nearest': nearest, 'samples': samples,
    }
    out['assertions'] = {
        'leaving ERIS arms the 50-scan arrival hold, which runs out': out['holdAtLeaving'] == 50 and holds[-1] - holds[0] == 49,
        'no encounter request at any sample': all(x['encounterRequest'] == '$0000' and x['encounterBits7271'] == '$00' for x in samples),
        'no arrival before CLOTHO, no playback': {track[str(f)]['arrival'] for f in frames} == {0} and {track[str(f)]['playback'] for f in frames} == {0},
        'the scan clears DION, ATROPOS and LACHESIS and locks on CLOTHO (24)': all(n['nearest'] == CLOTHO for n in nearest[-2:]),
    }
    return out


def explosive_and_door(m: Ram) -> dict:
    """Live witnesses for EXPLOSIVE 76 ($4C) free Take, bus 16's motion, and PCB POWERGEN's
    keyless ground door (`runs/explosive/`)."""
    take_run = run_dir(ROOT / 'runs' / 'explosive', 'explosive-take')
    door_run = run_dir(ROOT / 'runs' / 'explosive', 'pcb-door')
    take_plan = json.loads((take_run / 'plan.json').read_text())
    door_plan = json.loads((door_run / 'plan.json').read_text())

    def take_fields(r: Ram) -> dict:
        return {
            'ramSha256': r.sha256, 'frame': r.word(0x7180), 'body': r.word(0x715C), 'group': r.word(0x6FDE),
            'cell': f'${r.word(0x71F4):02X}', 'floor': r.word(0x7158),
            'explosiveState': f'${r.byte(0x641E + 4 * EXPLOSIVE):02X}',
            'explosiveResidence': list(r.bytes(0x681C + 4 * EXPLOSIVE, 0x6820 + 4 * EXPLOSIVE)),
            'carriedStack': snapshot_owners.observe(r)['carriedStack'],
            'cashBcd': r.bytes(0x72DE, 0x72E4).hex(),
            'scriptPc': f'${r.long(0x6EDA):05X}',
            'pickupResponseAvailability': {str(s): r.byte(0x7352 + s) for s in (24, 28, 115)},
        }

    take_caps = {s: take_fields(Ram.load(take_run / f'{s}.ram')) for s in ('v6650', 'v6800', 'v9200')}
    bus_trace = []
    for f in sorted(take_run.glob('v*.ram'), key=lambda p: int(p.stem[1:])):
        r = Ram.load(f)
        if r.word(0x715C) != CLOTHO:
            continue
        bus_trace.append({
            'vbl': int(f.stem[1:]), 'ramSha256': r.sha256, 'frame': r.word(0x7180),
            'playerCell': f'${r.byte(0x71F5):02X}', 'inCell': f'${r.word(0x71F6):04X}',
            'bus16': {
                'slot': BUS_SLOT,
                'x': r.long(0x581C + 4 * BUS_SLOT),
                'y': r.long(0x5C1C + 4 * BUS_SLOT),
                'z': r.long(0x601C + 4 * BUS_SLOT),
                'yaw': r.byte(0x6C1C + 4 * BUS_SLOT),
                'cell': f'${r.byte(0x681C + 4 * BUS_SLOT + 3):02X}',
            },
        })

    door_caps = {}
    for f in sorted(door_run.glob('v*.ram'), key=lambda p: int(p.stem[1:])):
        r = Ram.load(f)
        door_caps[f.stem] = {
            'ramSha256': r.sha256, 'frame': r.word(0x7180), 'body': r.word(0x715C), 'group': r.word(0x6FDE),
            'cell': f'${r.word(0x71F4):02X}', 'floor': r.word(0x7158), 'structure': r.word(0x7188),
            'region': r.word(0x7194), 'regionFlags': f'${r.word(0x71CC):04X}',
            'doorway': f'${r.word(0x717E):03X}',
            'local': [r.long(0x7146) - 158764200, r.long(0x714E) - 19757364],
            'keyStates': {'31': f'${r.byte(0x641E + 4 * 31):02X}', '32': f'${r.byte(0x641E + 4 * 32):02X}'},
            'carriedStack': snapshot_owners.observe(r)['carriedStack'],
        }

    # Pickup-response table at $555EE: pairs (script, slot) terminated by 0.
    table, q = [], 0x555EE
    while m.byte(q):
        table.append({'script': m.byte(q), 'slot': m.byte(q + 1)})
        q += 2

    before, after, late = take_caps['v6650'], take_caps['v6800'], take_caps['v9200']
    d_out, d_in = door_caps['v6590'], door_caps['v6700']
    bus_cells = {b['bus16']['cell'] for b in bus_trace}
    bus_ys = {b['bus16']['y'] for b in bus_trace}
    out = {
        'pickupResponseTable': {'range': ['$555EE', f'${q + 1:05X}'], 'sha256': ERIS.sha(m.bytes(0x555EE, q + 1)),
                                'entries': table},
        'take': {'run': str(take_run.relative_to(REPOSITORY)), 'inputs': take_plan['inputs'],
                 'captures': take_caps, 'busTrace': bus_trace},
        'door': {'run': str(door_run.relative_to(REPOSITORY)), 'inputs': door_plan['inputs'],
                 'captures': door_caps},
    }
    out['assertions'] = {
        'EXPLOSIVE 76 starts on CLOTHO 50:11 Floor 0 with association 1, state $05': (
            before['body'] == CLOTHO and before['group'] == GROUP and before['cell'] == '$11'
            and before['explosiveState'] == '$05' and before['explosiveResidence'] == [CLOTHO, 1, 0, 0x11]
        ),
        'Take sets held ($85), moves 76 to VOID and pushes it onto the Carried Stack': (
            after['explosiveState'] == '$85' and after['explosiveResidence'] == [120, 1, 0, 16]
            and before['carriedStack'] == [104, 103, 135] and after['carriedStack'] == [EXPLOSIVE, 104, 103, 135]
        ),
        'free Take leaves cash $72DE unchanged': (
            before['cashBcd'] == after['cashBcd'] == late['cashBcd'] == '005100900000'
        ),
        'no pickup-response row matches slot 76 and response availability stays $A0': (
            all(e['slot'] != EXPLOSIVE for e in table)
            and before['pickupResponseAvailability'] == after['pickupResponseAvailability'] == late['pickupResponseAvailability'] == {'24': 160, '28': 160, '115': 160}
        ),
        'bus 16 circulates through CLOTHO NEW TOWN, descends to Y=0 and rises back to Y=25': (
            len(bus_trace) == 18 and '$11' in bus_cells and '$01' in bus_cells and 0 in bus_ys and 25 in bus_ys
        ),
        'PCB POWERGEN ground door (attachment $254 = 596) admits the player with no keys held': (
            d_out['region'] == 7 and d_out['regionFlags'] == '$D000' and d_out['carriedStack'] == [104, 103, 135]
            and d_in['region'] == 22 and d_in['regionFlags'] == '$8000' and d_in['doorway'] == '$254'
            and d_in['structure'] == 77 and d_in['keyStates'] == {'31': '$05', '32': '$05'}
        ),
    }
    return out


def surface_frames(track: Path) -> dict:
    t = json.loads(track.read_text())
    keep = [f for f in range(LANDING_FRAME - 3, LANDING_FRAME + 6)] + [LANDING_FRAME + 300]
    return {str(f): {'selector': t[str(f)]['selector'], 'body': t[str(f)]['bodySel'],
                     'hold': t[str(f)]['hold'], 'eye': [f'${e & 0xFFFFFFFF:08X}' for e in t[str(f)]['eye']],
                     'contact': t[str(f)]['contact'], 'yaw': t[str(f)]['craftYaw'],
                     'speed': f'${t[str(f)]["speed"]:08X}'} for f in keep}


def build() -> dict:
    evidence = ROOT / 'runs' / 'c-land-evidence'
    route = json.loads((evidence / 'route.json').read_text())
    for n in ('c-repro-a', 'c-repro-b'):
        replay = json.loads((ROOT / 'runs' / n / 'route.json').read_text())
        if (replay['boot'], replay['inputs']) != (route['boot'], route['inputs']):
            raise SystemExit(f'{n} replayed other inputs than the evidence run')
    caps = {n: Ram.load(evidence / f'{n}.ram') for n in CAPTURES}
    land, point, after = caps['pc-5a15e-landing'], caps['pc-5a178-point'], caps['pc-5a246-after']
    rot = caps['pc-4ef3c-rotation']
    r_high = land.long(ROTATION) >> 16
    lon, lat = point.word(0x70B4), point.word(0x70B8)
    top = caps[f'f{LANDING_FRAME}']
    eye_x, eye_z = top.long(0x7146), top.long(0x714E)
    before = caps[f'f{LANDING_FRAME - 1}']
    track = json.loads((evidence / 'track.json').read_text())
    assertions = {
        'manual (playback $70A2 = 0) at the landing': land.word(0x70A2) == 0 and rot.word(0x70A2) == 0,
        'landing entered from space (selector 2, Body $FFFF)': land.word(0x7142) == 2 and land.word(0x715C) == 0xFFFF,
        'nearest Body is CLOTHO (offset 24)': land.long(0x6FB2) == CLOTHO,
        'range float high word 8, the arrival limit for size word 16': land.long(0x6FAE) >> 16 == 8,
        'the guard sees the longitude stored at $5A178 in d0': ERIS.guard_registers(evidence / 'hatari.log')['d0'] == lon,
        'X cell = 4 * (longitude - R) mod 4096': eye_x >> 16 == (4 * (lon - r_high)) % 4096,
        'Z cell = 8 * (latitude - 256) mod 4096': eye_z >> 16 == (8 * (lat - 256)) % 4096,
        'Y = $1800000 after the landing': top.long(0x714A) == 0x1800000,
        'bound to CLOTHO, aboard (selector 0), group 50': after.word(0x715C) == CLOTHO and after.word(0x7142) == 0 and after.word(0x6FDE) == GROUP,
        'space position reset to the Body centre': [after.slong(0x702A), after.slong(0x702E), after.slong(0x7032)] == [65600, 64, -288800],
        'sky draw-list pointer $6FAA = $000078C3 (DIALIS, DAMOCLES, LACHESIS, ATROPOS, DION)': (
            after.long(0x6FAA) == 0x78C3 and sky_list_bytes(after, 0x78C3) == [0, 116, 28, 20, 16]
        ),
        'no encounter request ($6FF48 = 0, $7271 = 0)': after.word(0x6FF48) == 0 and after.byte(0x7271) == 0,
        'encounter block writes nothing ($5A208 = $5A246 capture)': caps['pc-5a208-encounter'].data == after.data,
        'CLOTHO turns 5,546 a tick': (top.long(ROTATION) - before.long(ROTATION)) == 5546 * (top.long(0x53094) - before.long(0x53094)),
        'no ground contact in the 300 frames after the landing': max(s['contact'] for f, s in track.items() if int(f) >= LANDING_FRAME) == 0,
        'KEY181 still held': after.byte(0x66F2) == 0x84,
    }
    repro = {}
    for n in ('c-repro-a', 'c-repro-b'):
        for f in (LANDING_FRAME - 1, LANDING_FRAME):
            r = Ram.load(ROOT / 'runs' / n / f'f{f}.ram')
            e = caps[f'f{f}']
            differing = [x for x in range(0x1000, 0x7FF00) if r.data[x] != e.data[x] and x not in (0x3ADB, 0x4145)]
            repro[f'{n}/f{f}'] = {
                'ramSha256': r.sha256, 'tick': r.long(0x53094), 'clothoRotation': f'${r.long(ROTATION):08X}',
                'eye': [f'${r.long(0x7146):08X}', f'${r.long(0x714E):08X}'], 'frame': r.word(0x7180),
                'rawBytesDifferingFromEvidence': sum(1 for x in range(len(r.data)) if r.data[x] != e.data[x]),
                'gameBytesDifferingFromEvidence': len(differing),
                'differingByOwner': classify(differing),
            }
    frames = sorted(map(int, track))
    landing = {
        'evidenceRun': str(evidence.relative_to(REPOSITORY)),
        'captures': {n: c.sha256 for n, c in caps.items()},
        'atLandingEntry': {**ERIS.landing_fields(land), 'clothoRotation': f'${land.long(ROTATION):08X}'},
        'log': {'sha256': ERIS.sha((evidence / 'hatari.log').read_bytes())},
        'atRotationGuard': {**ERIS.guard_registers(evidence / 'hatari.log'), 'playback': rot.word(0x70A2)},
        'surfaceTrace': {
            'sha256': ERIS.sha((evidence / 'track.json').read_bytes()),
            'firstFrame': frames[0], 'lastFrame': frames[-1],
            'holdsBeforeLanding': sorted({s['hold'] for f, s in track.items() if int(f) < LANDING_FRAME}),
            'contactAfterLanding': max(s['contact'] for f, s in track.items() if int(f) >= LANDING_FRAME),
            'frames': surface_frames(evidence / 'track.json'),
        },
        'afterPoint': ERIS.landing_fields(point),
        'afterBodyEntry': {**ERIS.landing_fields(after), **ERIS.entry_fields(after)},
        'rotationHighWord': r_high,
        'cell': [f'${eye_x >> 16:03X}', f'${eye_z >> 16:03X}'],
        'assertions': assertions,
    }
    for fields in (landing['atLandingEntry'], landing['afterPoint'], landing['afterBodyEntry']):
        fields.pop('erisRotation')

    m, d = Ram.load(M_IMAGE), Ram.load(D_IMAGE)
    g50 = Ram.load(CENSUS / 'group-50.ram')
    return {
        'issue': 1134,
        'kind': 'dion-clotho-manual-body-landing',
        'limits': [
            'Debugger-fed original mailboxes ($56726 key, $7056 stick), not physical IKBD',
            'Route inputs are written at the main-loop top $5A41A of a numbered game frame ($7180); only the boot Enter is VBL-timed',
            'Hatari seeds the IKBD clock from the host, so the logical tick can differ by one between replays; the pose and landing point do not',
            'Hatari 2.6.1 is a Homebrew rebuild, not the pinned build (the #835 deviation)',
            'The EXPLOSIVE 76 Take and PCB POWERGEN door runs stand the player on CLOTHO through the game object-destination path '
            '(interior_scenes.destination_commands and scene.pose_pokes), as #1084 and #1110 did; Take and walk stick are ordinary VBL-timed inputs',
        ],
        'pins': {
            'programSha256': '4e8b74122910bcaa109b944eebb6f0ec18fdeb1175c34eea3c932d0e1b18b62c',
            'tosSha256': '154803e3ff4851f3dc358b91b16d6b6110d187a81d8132ecb665af49878939d5',
            'hatariPinnedSha256': '05723606c75a1f0642395974abdce2cbbe48b0a09a747f65cdfca7ef9201e11a',
            'hatariUsedSha256': route['hatariSha256'],
            'probe': {f: ERIS.sha((ROOT / 'probe' / f).read_bytes()) for f in PROBE_FILES},
            'censusGroup50Sha256': g50.sha256,
        },
        'route': {
            'source': str((evidence / 'route.json').relative_to(REPOSITORY)), 'boot': route['boot'],
            'inputs': route['inputs'], 'erisLandingFrame': ERIS_LANDING_FRAME, 'landingFrame': LANDING_FRAME,
            'keys': {'$72': 'Enter', '$48': 'Take', '$30': 'Board', '$01': 'Escape', '$39': 'Space (brake)',
                     '$05': 'throttle 4', '$08': 'throttle 7', '$0A': 'throttle 9', '$0B': 'throttle 0'},
            'stick': {'1': 'forward', '2': 'back', '4': 'left', '8': 'right'},
        },
        'landing': landing,
        'reproduction': repro,
        'crossing': crossing(),
        'bodyRecord': body_records(),
        'workspace': workspace_info(m, d, g50),
        'explosive': explosive_and_door(m),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    ledger = build()
    for name in ('landing', 'crossing', 'workspace', 'explosive'):
        part = ledger[name]
        if not all(part['assertions'].values()):
            failed = {k: v for k, v in part['assertions'].items() if not v}
            raise SystemExit(f'{name} assertion failed: {failed}')
    text = json.dumps(ledger, indent=1) + '\n'
    if args.check:
        if LEDGER.read_text() != text:
            raise SystemExit(f'{LEDGER.name} is stale; regenerate it')
        print(f'{LEDGER.name} matches its captures')
        return
    LEDGER.write_text(text)
    print(f'wrote {LEDGER.relative_to(REPOSITORY)}')


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Write or check the portable ledger for the manual Body Landing on DAMOCLES, the RED BEACON
and the PULVIN ORE (#1110).

The runs are Restricted Material under `restricted/mercenary-iii-1110/` in the main checkout:
the probe that drove Hatari (`probe/`), the evidence run (`runs/d-land-evidence/`), two repeat
replays (`runs/d-repro-a/`, `runs/d-repro-b/`), the ore runs (`runs/ore/`) and the beacon runs
(`runs/beacon/`). This script reads those captures, checks their hashes, decodes the fields
the report cites and writes `damocles-body-landing-evidence.json` beside the lab README.
`--check` regenerates the ledger in memory and fails if it differs from the tracked one. It
does not run Hatari, and it copies no code, RAM or screen into the ledger: only inputs,
hashes and decoded numbers.

It reuses the field readers of #1065's ERIS ledger, `eris-body-landing-evidence.py`.

    python3 research/mercenary-iii-st/scripts/damocles-body-landing-evidence.py [--check]
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import struct
import sys
import zlib
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB))
from m3lab.ram import Ram  # noqa: E402

_spec = importlib.util.spec_from_file_location('eris_ledger', Path(__file__).with_name('eris-body-landing-evidence.py'))
ERIS = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ERIS)

REPOSITORY = LAB.parents[1]
ROOT = REPOSITORY / 'restricted' / 'mercenary-iii-1110'
LEDGER = LAB / 'damocles-body-landing-evidence.json'

DAMOCLES = 116
VESTA_LANDING_FRAME = 1247
LANDING_FRAME = 7294
ROTATION = 0x575A + DAMOCLES  # Body Rotation accumulators, by table offset
LOCATOR, ORE, BEACON = 41, 127, 179
PROBE_FILES = ('seg.py', 'route.py', 'frames.py', 'fplan.py', 'faim.py', 'd_leave.py', 'd_aim.py',
               'd_approach.py', 'd_level.py', 'd_axes.py', 'd_evidence.py', 'd_repro.py', 'd_ore.py',
               'd_beacon.py', 'd_cross.py', 'd_ground.py', 'd_ground_evidence.py', 'd_ground_pc.py')
CAPTURES = ('pc-5a15e-landing', 'pc-4ef3c-rotation', 'pc-5a178-point', 'pc-5a1e6-posecopy',
            'pc-5a208-encounter', 'pc-5a246-after', f'f{LANDING_FRAME - 1}', f'f{LANDING_FRAME}')
# The pinned images the body-record comparison reads, and the Body-entry table addresses of
# #1065's comparison (`landing-and-body-entry.md`): Mercenary III's at $5A15E and its callees,
# Damocles's at $59268. Each is a table indexed by Body offset.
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
    entry = r.word(base + DAMOCLES // 2)
    p, out = base + (entry - 0x10000 if entry & 0x8000 else entry), []
    while not r.word(p) & 0x8000 and len(out) < 12:
        out.append(r.bytes(p, p + 10).hex())
        p += 10
    return out


def body_records() -> dict:
    m, d = Ram.load(M_IMAGE), Ram.load(D_IMAGE)
    fields = {}
    for name, ma, da, width in BODY_ROWS:
        read = (lambda r, a: r.long(a)) if width == 4 else (lambda r, a: r.word(a))
        mv, dv = read(m, ma + DAMOCLES), read(d, da + DAMOCLES)
        if name == 'colour':
            mv, dv = mv & 0xFFF, dv & 0xFFF
        fields[name] = {'mercenaryIII': {'address': f'${ma + DAMOCLES:05X}', 'value': f'${mv:08X}'},
                        'damocles': {'address': f'${da + DAMOCLES:05X}', 'value': f'${dv:08X}'},
                        'same': mv == dv}
    islands = {'mercenaryIII': island_records(m), 'damocles': island_records(d)}
    return {'images': {'mercenaryIII': {'path': str(M_IMAGE.relative_to(REPOSITORY)), 'sha256': m.sha256},
                       'damocles': {'path': str(D_IMAGE.relative_to(REPOSITORY)), 'sha256': d.sha256}},
            'decoder': 'restricted/mercenary-iii-1084/scripts/decode-body.py, these rows',
            'fields': fields, 'islands': {**islands, 'same': islands['mercenaryIII'] == islands['damocles']}}


def classify(addresses: list[int]) -> dict:
    """Differing game bytes by owner, where known."""
    out = {'tick $53094': 0, 'rotation accumulators $575A..$57D9': 0, 'other below $8000': 0, '$8000 and above': 0}
    for x in addresses:
        key = ('rotation accumulators $575A..$57D9' if 0x575A <= x < 0x57DA else 'tick $53094' if 0x53094 <= x < 0x53098
               else 'other below $8000' if x < 0x8000 else '$8000 and above')
        out[key] += 1
    return out


# The beacon's box on the screen, facing it from the ore at heading 256 (rows, columns).
BEACON_BOX = ((200, 245), (350, 385))


def flag(r: Ram, n: int) -> int:
    """Script flag n < 32: bit n % 8 of byte $7273 - n // 8, as the script VM's flag ops and
    `$5A3D0` read them (flag 9 is bit 1 of $7272; the VESTA observer's `flag`)."""
    return (r.byte(0x7273 - n // 8) >> (n % 8)) & 1


def ore_fields(r: Ram) -> dict:
    return {
        'body': r.word(0x715C), 'group': r.word(0x6FDE),
        'cell': [f'${r.long(0x7146) >> 16:03X}', f'${r.long(0x714E) >> 16:03X}'],
        'state': {str(s): f'${r.byte(0x641E + 4 * s):02X}' for s in (LOCATOR, ORE, BEACON)},
        'flags': {str(n): flag(r, n) for n in (9, 10, 0x15, 0x16, 0x17)},
        'availability': [r.byte(0x7352 + 5), r.byte(0x7352 + 6)],
        'scriptPc': f'${r.long(0x6EDA):05X}',
    }


def run_dir(parent: Path, prefix: str) -> Path:
    found = sorted(parent.glob(f'{prefix}-*'))
    if len(found) != 1:
        raise SystemExit(f'expected one {prefix} run in {parent}, found {len(found)}')
    return found[0]


def captures(run: Path) -> list[tuple[int, Ram]]:
    return [(int(f.stem[1:]), Ram.load(f)) for f in sorted(run.glob('v*.ram'), key=lambda p: int(p.stem[1:]))]


def ore_run(run: Path) -> dict:
    caps = captures(run)
    trace, last = [], None
    for vbl, r in caps:
        fields = ore_fields(r)
        if fields != last:
            trace.append({'vbl': vbl, 'ramSha256': r.sha256, **fields})
        last = fields
    plan = json.loads((run / 'plan.json').read_text()) if (run / 'plan.json').exists() else None
    return {'run': str(run.relative_to(REPOSITORY)), 'inputs': plan['inputs'] if plan else None, 'trace': trace}


def png_rows(path: Path) -> tuple[list[bytes], int]:
    """The decoded rows of an 8-bit RGB or RGBA PNG, and its bytes per pixel."""
    d = path.read_bytes()
    p, idat, w, h, ct = 8, b'', 0, 0, 0
    while p < len(d):
        n, t = struct.unpack('>I4s', d[p:p + 8])
        c = d[p + 8:p + 8 + n]
        if t == b'IHDR':
            w, h, _, ct = struct.unpack('>IIBB', c[:10])
        elif t == b'IDAT':
            idat += c
        p += 12 + n
    raw, bpp = zlib.decompress(idat), {2: 3, 6: 4}[ct]
    stride, rows, prev, i = w * bpp, [], bytearray(w * bpp), 0
    for _ in range(h):
        f, line = raw[i], bytearray(raw[i + 1:i + 1 + stride])
        i += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b, c = prev[x], prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(bytes(line))
        prev = line
    return rows, bpp


def beacon_box(path: Path) -> str:
    rows, bpp = png_rows(path)
    (r0, r1), (c0, c1) = BEACON_BOX
    return hashlib.sha256(b''.join(r[c0 * bpp:c1 * bpp] for r in rows[r0:r1])).hexdigest()[:16]


def beacon_runs() -> dict:
    out = {}
    for mode in ('bare', 'locator'):
        run = run_dir(ROOT / 'runs' / 'beacon', f'beacon-{mode}-h256')
        shots = sorted(run.glob('v*.png'), key=lambda p: int(p.stem[1:]))
        last = captures(run)[-1][1]
        out[mode] = {'run': str(run.relative_to(REPOSITORY)), 'locatorState': f'${last.byte(0x641E + 4 * LOCATOR):02X}',
                     'cell': [f'${last.long(0x7146) >> 16:03X}', f'${last.long(0x714E) >> 16:03X}'],
                     'boxes': [beacon_box(s) for s in shots], 'vbls': [int(s.stem[1:]) for s in shots]}
    dark = set(out['bare']['boxes'])
    if len(dark) != 1:
        raise SystemExit('the bare beacon box is not one form')
    dark_form = dark.pop()
    out['locator']['lit'] = [b != dark_form for b in out['locator']['boxes']]
    return out


def crossing() -> dict:
    """The whole crossing from VESTA, traced at every loop top (`runs/d-cross`), with full RAM
    every 250 frames for the encounter request."""
    run = ROOT / 'runs' / 'd-cross'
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
        samples.append({'frame': int(ram.stem[1:]), 'ramSha256': r.sha256, 'encounterRequest': f'${r.word(0x6FF48):04X}',
                        'encounterBits7271': f'${r.byte(0x7271):02X}', 'hold': r.word(0x71A2), 'nearest': r.long(0x6FB2)})
    out = {
        'run': str(run.relative_to(REPOSITORY)), 'traceSha256': ERIS.sha((run / 'track.json').read_bytes()),
        'frames': [frames[0], frames[-1]], 'holdFrames': [holds[0], holds[-1]], 'holdAtLeaving': track[str(holds[0])]['hold'],
        'nearest': nearest, 'samples': samples,
    }
    out['assertions'] = {
        'leaving VESTA arms the 50-scan arrival hold, which runs out': out['holdAtLeaving'] == 50 and holds[-1] - holds[0] == 49,
        'no encounter request at any sample': all(x['encounterRequest'] == '$0000' and x['encounterBits7271'] == '$00' for x in samples),
        'no arrival before DAMOCLES, no playback': {track[str(f)]['arrival'] for f in frames} == {0} and {track[str(f)]['playback'] for f in frames} == {0},
        'the scan takes DAMOCLES as nearest from the far side of the crossing on': all(n['nearest'] == DAMOCLES for n in nearest[-2:]),
    }
    return out


def ground() -> dict:
    """The dive from the landing to DAMOCLES's ground (`runs/d-ground-evidence`), and the
    read-only captures at the hard-touchdown branch and Leave (`runs/d-ground-pc`)."""
    run, pc = ROOT / 'runs' / 'd-ground-evidence', ROOT / 'runs' / 'd-ground-pc'
    route = json.loads((run / 'route.json').read_text())
    contact = json.loads((ROOT / 'runs' / 'd-ground.json').read_text())['cursor']
    fields = lambda r: {
        'ramSha256': r.sha256, 'selector': r.word(0x7142), 'contact': r.word(0x715E), 'body': r.word(0x715C),
        'eye': [f'${r.long(a):08X}' for a in (0x7146, 0x714A, 0x714E)], 'pitch': r.word(0x7154),
        'groundColour': f'${r.word(0x70B0):04X}', 'eagleResidence': list(r.data[0x6828:0x682C]),
        'eagle': [r.long(0x581C + 12), r.long(0x5C1C + 12), r.long(0x601C + 12)]}
    caps = {f: fields(Ram.load(run / f'f{f}.ram')) for f in (contact - 1, contact, contact + 50)}
    pcs = {f.stem: Ram.load(f).sha256 for f in sorted(pc.glob('pc-*.ram'))}
    before, at = caps[contact - 1], caps[contact]
    out = {'run': str(run.relative_to(REPOSITORY)), 'inputs': route['inputs'][len(json.loads((ROOT / 'runs' / 'd-landed.json').read_text())['inputs']):],
           'contactFrame': contact, 'captures': {str(k): v for k, v in caps.items()}, 'pcCaptures': pcs}
    out['assertions'] = {
        'aboard and diving just before (selector 0, contact 0, pitch 760)': before['selector'] == 0 and before['contact'] == 0 and before['pitch'] == 760,
        'contact: eye clamped to 63, contact 63, on foot (selector 1)': at['eye'][1] == '$0000003F' and at['contact'] == 63 and at['selector'] == 1,
        'the hard-touchdown branch $58DB6 and Leave $5569E ran': set(pcs) == {'pc-58db6-hard', 'pc-5569e-leave'},
        'Leave stands the Eagle on DAMOCLES where it touched': at['eagleResidence'][0] == DAMOCLES and before['eagleResidence'][0] == 120,
        'the ground is colour $0000': at['groundColour'] == '$0000',
    }
    return out


def build() -> dict:
    evidence = ROOT / 'runs' / 'd-land-evidence'
    route = json.loads((evidence / 'route.json').read_text())
    for n in ('d-repro-a', 'd-repro-b'):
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
        'nearest Body is DAMOCLES (offset 116)': land.long(0x6FB2) == DAMOCLES,
        'range float high word 7, the arrival limit for size word 15': land.long(0x6FAE) >> 16 == 7,
        'the guard sees the longitude stored at $5A178 in d0': ERIS.guard_registers(evidence / 'hatari.log')['d0'] == lon,
        'X cell = 4 * (longitude - R) mod 4096': eye_x >> 16 == (4 * (lon - r_high)) % 4096,
        'Z cell = 8 * (latitude - 256) mod 4096': eye_z >> 16 == (8 * (lat - 256)) % 4096,
        'Y = $1800000 after the landing': top.long(0x714A) == 0x1800000,
        'bound to DAMOCLES, aboard (selector 0), group 0': after.word(0x715C) == DAMOCLES and after.word(0x7142) == 0 and after.word(0x6FDE) == 0,
        'space position reset to the Body centre': [after.slong(0x702A), after.slong(0x702E), after.slong(0x7032)] == [-3300000, 64, 3600000],
        'no encounter request ($6FF48 = 0, $7271 = 0)': after.word(0x6FF48) == 0 and after.byte(0x7271) == 0,
        'encounter block writes nothing ($5A208 = $5A246 capture)': caps['pc-5a208-encounter'].data == after.data,
        'DAMOCLES turns 186 a tick': (top.long(ROTATION) - before.long(ROTATION)) == 186 * (top.long(0x53094) - before.long(0x53094)),
        'no ground contact in the 300 frames after the landing': max(s['contact'] for f, s in track.items() if int(f) >= LANDING_FRAME) == 0,
        'KEY181 still held': after.byte(0x66F2) == 0x84,
    }
    repro = {}
    for n in ('d-repro-a', 'd-repro-b'):
        for f in (LANDING_FRAME - 1, LANDING_FRAME):
            r = Ram.load(ROOT / 'runs' / n / f'f{f}.ram')
            e = caps[f'f{f}']
            differing = [x for x in range(0x1000, 0x7FF00) if r.data[x] != e.data[x] and x not in (0x3ADB, 0x4145)]
            repro[f'{n}/f{f}'] = {
                'ramSha256': r.sha256, 'tick': r.long(0x53094), 'damoclesRotation': f'${r.long(ROTATION):08X}',
                'eye': [f'${r.long(0x7146):08X}', f'${r.long(0x714E):08X}'], 'frame': r.word(0x7180),
                'rawBytesDifferingFromEvidence': sum(1 for x in range(len(r.data)) if r.data[x] != e.data[x]),
                'gameBytesDifferingFromEvidence': len(differing),
                'differingByOwner': classify(differing),
            }
    frames = sorted(map(int, track))
    landing = {
        'evidenceRun': str(evidence.relative_to(REPOSITORY)),
        'captures': {n: c.sha256 for n, c in caps.items()},
        'atLandingEntry': {**ERIS.landing_fields(land), 'damoclesRotation': f'${land.long(ROTATION):08X}'},
        'log': {'sha256': ERIS.sha((evidence / 'hatari.log').read_bytes())},
        'atRotationGuard': {**ERIS.guard_registers(evidence / 'hatari.log'), 'playback': rot.word(0x70A2)},
        'surfaceTrace': {'sha256': ERIS.sha((evidence / 'track.json').read_bytes()),
                         'firstFrame': frames[0], 'lastFrame': frames[-1],
                         'frames': {str(f): {k: track[str(f)][k] for k in ('selector', 'bodySel', 'hold', 'contact', 'craftYaw')}
                                    | {'eye': [f'${e & 0xFFFFFFFF:08X}' for e in track[str(f)]['eye']]}
                                    for f in [*range(LANDING_FRAME - 3, LANDING_FRAME + 4), frames[-1]]}},
        'afterPoint': ERIS.landing_fields(point),
        'afterBodyEntry': {**ERIS.landing_fields(after), **ERIS.entry_fields(after)},
        'rotationHighWord': r_high,
        'cell': [f'${eye_x >> 16:03X}', f'${eye_z >> 16:03X}'],
        'assertions': assertions,
    }
    for fields in (landing['atLandingEntry'], landing['afterPoint'], landing['afterBodyEntry']):
        fields.pop('erisRotation')
    plain = ore_run(run_dir(ROOT / 'runs' / 'ore', 'ore-plain'))
    registered = ore_run(run_dir(ROOT / 'runs' / 'ore', 'ore-registered'))
    pcs = lambda run, lo, hi: any(lo <= int(t['scriptPc'][1:], 16) < hi for t in run['trace'])
    ore_assertions = {
        'plain: the ore is taken ($04 to held $84)': plain['trace'][0]['state'][str(ORE)] == '$04' and plain['trace'][-1]['state'][str(ORE)] == '$84',
        'plain: $18 sets flags $15 and $16 and clears availability 5 and 6': plain['trace'][-1]['flags']['21'] == 1 and plain['trace'][-1]['flags']['22'] == 1 and plain['trace'][-1]['availability'] == [0, 0],
        'plain: flag 10 clear, the state-hero branch $75F4F runs': plain['trace'][-1]['flags']['10'] == 0 and pcs(plain, 0x75F4F, 0x75F84),
        'registered: flag 10 set before the Take': registered['trace'][0]['flags']['10'] == 1,
        'registered: the default branch clears flag 10 and sets flag 9': registered['trace'][-1]['flags']['10'] == 0 and registered['trace'][-1]['flags']['9'] == 1 and pcs(registered, 0x75F84, 0x75FA1),
        'registered: Margaret\'s message $75C53 follows': pcs(registered, 0x75C53, 0x75D25),
        'both: on DAMOCLES at cell ($D9D, $CA4), group 0': all(r['trace'][-1]['body'] == DAMOCLES and r['trace'][-1]['group'] == 0 and r['trace'][-1]['cell'] == ['$D9D', '$CA4'] for r in (plain, registered)),
    }
    beacons = beacon_runs()
    beacon_assertions = {
        'bare: the locator is not held, and the beacon shows one form': beacons['bare']['locatorState'] == '$04' and len(set(beacons['bare']['boxes'])) == 1,
        'locator: held, and the beacon alternates between that form and another': beacons['locator']['locatorState'] == '$84' and any(beacons['locator']['lit']) and not all(beacons['locator']['lit']),
    }
    return {
        'issue': 1110,
        'kind': 'dion-damocles-manual-body-landing',
        'limits': [
            'Debugger-fed original mailboxes ($56726 key, $7056 stick), not physical IKBD',
            'Route inputs are written at the main-loop top $5A41A of a numbered game frame ($7180); only the boot Enter is VBL-timed',
            'Hatari seeds the IKBD clock from the host, so the logical tick can differ between replays; the pose and landing point do not',
            'Hatari 2.6.1 is a Homebrew rebuild, not the pinned build (the #835 deviation)',
            'The ore and beacon runs stand the player at the RED BEACON LOCATOR, the CANDIDATE\'S LOG and the PULVIN ORE '
            'through the game object-destination path (interior_scenes.destination_commands), as #1084 did; Take, Open, '
            'the name and Return are ordinary VBL-timed keys',
        ],
        'pins': {
            'programSha256': '4e8b74122910bcaa109b944eebb6f0ec18fdeb1175c34eea3c932d0e1b18b62c',
            'tosSha256': '154803e3ff4851f3dc358b91b16d6b6110d187a81d8132ecb665af49878939d5',
            'hatariPinnedSha256': '05723606c75a1f0642395974abdce2cbbe48b0a09a747f65cdfca7ef9201e11a',
            'hatariUsedSha256': route['hatariSha256'],
            'probe': {f: ERIS.sha((ROOT / 'probe' / f).read_bytes()) for f in PROBE_FILES},
        },
        'route': {
            'source': str((evidence / 'route.json').relative_to(REPOSITORY)), 'boot': route['boot'],
            'inputs': route['inputs'], 'vestaLandingFrame': VESTA_LANDING_FRAME, 'landingFrame': LANDING_FRAME,
            'keys': {'$72': 'Enter', '$48': 'Take', '$30': 'Board', '$01': 'Escape', '$39': 'Space (brake)',
                     '$04': 'throttle 3', '$05': 'throttle 4', '$06': 'throttle 5', '$07': 'throttle 6',
                     '$08': 'throttle 7', '$0A': 'throttle 9', '$0B': 'throttle 0'},
            'stick': {'1': 'forward', '2': 'back', '4': 'left', '8': 'right'},
        },
        'landing': landing,
        'reproduction': repro,
        'bodyRecord': body_records(),
        'crossing': crossing(),
        'ground': ground(),
        'ore': {'plain': plain, 'registered': registered, 'assertions': ore_assertions},
        'beacon': {**beacons, 'box': {'rows': list(BEACON_BOX[0]), 'columns': list(BEACON_BOX[1])},
                   'assertions': beacon_assertions},
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    ledger = build()
    for part in (ledger['landing'], ledger['ore'], ledger['beacon'], ledger['crossing'], ledger['ground']):
        if not all(part['assertions'].values()):
            raise SystemExit(f'assertion failed: {part["assertions"]}')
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

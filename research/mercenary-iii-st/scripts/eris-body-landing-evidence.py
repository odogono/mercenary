#!/usr/bin/env python3
"""Write or check the portable ledger for the manual Body Landing on ERIS and the Eris lift rides (#1065).

The runs themselves are Restricted Material under
`restricted/mercenary-iii-1065/` in the main checkout: the probe that drove Hatari
(`probe/`), the evidence run
(`runs/land-evidence/`), two repeat replays (`runs/repro-a/`, `runs/repro-b/`) and
the two lift rides (`runs/lifts2/`, `runs/lifts4/`). This script reads those RAM
captures, checks their hashes, decodes the fields the report cites and writes
`eris-body-landing-evidence.json` beside the lab README. `--check` regenerates the ledger
in memory and fails if it differs from the tracked one. It does not run Hatari, and it
copies no code or RAM into the ledger: only inputs, hashes and decoded numbers.

    python3 research/mercenary-iii-st/scripts/eris-body-landing-evidence.py [--check]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB))
from m3lab.ram import Ram  # noqa: E402

REPOSITORY = LAB.parents[1]
ROOT = REPOSITORY / 'restricted' / 'mercenary-iii-1065'
LEDGER = LAB / 'eris-body-landing-evidence.json'

ERIS = 44
LANDING_FRAME = 1043
PROBE_FILES = ('seg.py', 'route.py', 'frames.py', 'fplan.py', 'faim.py', 'f_ground.py', 'f_space.py',
               'f_approach.py', 'f_evidence.py', 'f_repro.py', 'lift_eris.py')
CAPTURES = ('pc-5a15e-landing', 'pc-4ef3c-rotation', 'pc-5a178-point', 'pc-5a1e6-posecopy',
            'pc-5a208-encounter', 'pc-5a246-after', f'f{LANDING_FRAME - 1}', f'f{LANDING_FRAME}')
LIFTS = {
    'eta-house': ('lifts4', 'eta-x1-h-160_400_512-', ('v6900', 'v11400', 'v11900', 'v16000')),
    'playtester-stores': ('lifts2', 'playtester-x1-h0_700-', ('v6900', 'v9400', 'v9900', 'v13000')),
}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load(path: Path) -> Ram:
    return Ram.load(path)


def landing_fields(r: Ram) -> dict:
    return {
        'tick': r.long(0x53094), 'playback': r.word(0x70A2), 'selector': r.word(0x7142), 'craftSlot': r.word(0x7144),
        'bodySelector': r.word(0x715C), 'nearest': r.long(0x6FB2), 'rangeFloat': f'${r.long(0x6FAE):08X}',
        'arrivalFlag': r.word(0x70BE), 'arrivalHold': r.word(0x71A2),
        'system': [r.slong(0x702A), r.slong(0x702E), r.slong(0x7032)],
        'erisRotation': f'${r.long(0x5786):08X}', 'longitude': r.word(0x70B4), 'latitude': r.word(0x70B8),
        'eye': [f'${r.long(0x7146):08X}', f'${r.long(0x714A):08X}', f'${r.long(0x714E):08X}'],
        'yaw': r.word(0x7156), 'pitch': r.word(0x7154), 'contact': r.word(0x715E),
        'throttle': f'${r.long(0x7248):08X}', 'speed': f'${r.long(0x700A):08X}',
        'encounterRequest': f'${r.word(0x6FF48):04X}', 'encounterBits7271': f'${r.byte(0x7271):02X}',
        'key181Held': f'${r.byte(0x66F2):02X}', 'eagleResidence': list(r.data[0x6828:0x682C]),
    }


def entry_fields(r: Ram) -> dict:
    return {
        'selectedLong': f'${r.long(0x6FAA):08X}', 'colour': f'${r.word(0x7326):03X}', 'groundColour': f'${r.word(0x70B0):04X}',
        'skyNight': f'${r.word(0x6FD8):04X}', 'skyDay': f'${r.word(0x6FD6):04X}', 'environment': list(r.data[0x6FDA:0x6FDE]),
        'islandList': f'${r.long(0x70AC):05X}', 'midasFlag': r.byte(0x70C0), 'islandDescriptor': f'${r.long(0x6F44):05X}',
        'islandCentre': [r.word(0x6F4A), r.word(0x6F4E)], 'group': r.word(0x6FDE), 'terminator': f'${r.word(0x7052):04X}',
        'landBits': f'${r.word(0x6F56):04X}', 'landLatch': f'${r.word(0x70B2):04X}',
    }


def lift_fields(r: Ram) -> dict:
    return {
        'destination': f'${r.word(0x6F3A):04X}', 'floor': r.word(0x7158), 'committedFloor': r.word(0x7138),
        'label': chr(r.byte(0xB2D0)), 'eyeY': r.word(0x714C), 'regionFlags': f'${r.word(0x71CC):04X}',
        'region': r.word(0x7194), 'structure': r.word(0x7188), 'doorway': f'${r.word(0x717E):03X}',
        'floorTable': f'${r.long(0x72BA):05X}', 'body': r.word(0x715C), 'group': r.word(0x6FDE), 'cell': f'${r.word(0x71F4):02X}',
    }


def guard_registers(log: Path) -> dict:
    """The register dump the `$4EF3C` breakpoint printed before saving its RAM."""
    text = log.read_text(errors='replace')
    at = text.index('pc-4ef3c-rotation.ram')
    block = text[text.rindex('> r\n', 0, at):at]
    d0 = int(re.search(r'D0 ([0-9A-F]{8})', block).group(1), 16)
    pc = re.search(r'^([0-9a-f]{8}) ', block, re.M).group(1)
    return {'pc': f'${int(pc, 16):05X}', 'd0': d0}


def surface_frames(track: Path) -> dict:
    """Loop-top states after the landing, from the evidence run's trace."""
    t = json.loads(track.read_text())
    keep = [f for f in range(LANDING_FRAME - 1, LANDING_FRAME + 6)] + [LANDING_FRAME + 300]
    return {str(f): {'selector': t[str(f)]['selector'], 'body': t[str(f)]['bodySel'],
                     'eye': [f'${e & 0xFFFFFFFF:08X}' for e in t[str(f)]['eye']],
                     'contact': t[str(f)]['contact'], 'yaw': t[str(f)]['craftYaw'],
                     'speed': f'${t[str(f)]["speed"]:08X}'} for f in keep}


def one(path: Path, prefix: str) -> Path:
    found = [p for p in path.iterdir() if p.name.startswith(prefix) and not p.name.endswith('callbacks')]
    if len(found) != 1:
        raise SystemExit(f'{path}: expected one run starting {prefix}, found {len(found)}')
    return found[0]


def build() -> dict:
    evidence = ROOT / 'runs' / 'land-evidence'
    route = json.loads((evidence / 'route.json').read_text())
    for n in ('repro-a', 'repro-b'):
        replay = json.loads((ROOT / 'runs' / n / 'route.json').read_text())
        if (replay['boot'], replay['inputs']) != (route['boot'], route['inputs']):
            raise SystemExit(f'{n} replayed other inputs than the evidence run')
    caps = {n: load(evidence / f'{n}.ram') for n in CAPTURES}
    land, point, after = caps['pc-5a15e-landing'], caps['pc-5a178-point'], caps['pc-5a246-after']
    rot = caps['pc-4ef3c-rotation']
    r_high = land.long(0x5786) >> 16
    lon, lat = point.word(0x70B4), point.word(0x70B8)
    eye_x, eye_z = caps[f'f{LANDING_FRAME}'].long(0x7146), caps[f'f{LANDING_FRAME}'].long(0x714E)
    assertions = {
        'manual (playback $70A2 = 0) at the landing': land.word(0x70A2) == 0 and rot.word(0x70A2) == 0,
        'landing entered from space (selector 2, Body $FFFF)': land.word(0x7142) == 2 and land.word(0x715C) == 0xFFFF,
        'nearest Body is ERIS (offset 44)': land.long(0x6FB2) == ERIS,
        'the guard sees the longitude stored at $5A178 in d0': guard_registers(evidence / 'hatari.log')['d0'] == lon,
        'X cell = 4 * (longitude - R) mod 4096': eye_x >> 16 == (4 * (lon - r_high)) % 4096,
        'Z cell = 8 * (latitude - 256) mod 4096': eye_z >> 16 == (8 * (lat - 256)) % 4096,
        'Y = $1800000 after the landing': caps[f'f{LANDING_FRAME}'].long(0x714A) == 0x1800000,
        'bound to ERIS, aboard (selector 0)': after.word(0x715C) == ERIS and after.word(0x7142) == 0,
        'space position reset to the Body centre': [after.slong(0x702A), after.slong(0x702E), after.slong(0x7032)] == [240000, 64, 720000],
        'no encounter request ($6FF48 = 0, $7271 = 0)': after.word(0x6FF48) == 0 and after.byte(0x7271) == 0,
        'encounter block writes nothing ($5A208 = $5A246 capture)': caps['pc-5a208-encounter'].data == after.data,
        'KEY181 still held': after.byte(0x66F2) == 0x84,
    }
    repro = {}
    for n in ('repro-a', 'repro-b'):
        for f in (LANDING_FRAME - 1, LANDING_FRAME):
            r = load(ROOT / 'runs' / n / f'f{f}.ram')
            e = caps[f'f{f}']
            differing = [x for x in range(0x1000, 0x7FF00) if r.data[x] != e.data[x] and x not in (0x3ADB, 0x4145)]
            repro[f'{n}/f{f}'] = {
                'ramSha256': r.sha256, 'tick': r.long(0x53094), 'erisRotation': f'${r.long(0x5786):08X}',
                'eye': [f'${r.long(0x7146):08X}', f'${r.long(0x714E):08X}'],
                'gameBytesDifferingFromEvidence': len(differing),
            }
    lifts = {}
    for name, (folder, prefix, stems) in LIFTS.items():
        run = one(ROOT / 'runs' / folder, prefix)
        pose = json.loads((run / 'pose.json').read_text())
        plan = json.loads((run / 'plan.json').read_text())
        lifts[name] = {
            'run': str(run.relative_to(REPOSITORY)), 'pose': {k: pose[k] for k in ('body', 'x', 'z', 'heading', 'cell', 'd', 'car')},
            'inputs': plan['inputs'],
            'captures': {s: {'ramSha256': r.sha256, **lift_fields(r)} for s in stems for r in [load(run / f'{s}.ram')]},
        }
    probe = ROOT / 'probe'
    return {
        'issue': 1065,
        'kind': 'dion-eris-manual-body-landing',
        'limits': [
            'Debugger-fed original mailboxes ($56726 key, $7056 stick), not physical IKBD',
            'In-game inputs are written at the main-loop top $5A41A of a numbered game frame ($7180); only the boot Enter is VBL-timed',
            'Hatari seeds the IKBD clock from the host, so the logical tick can differ by one between replays; the pose and landing point do not',
            'Hatari 2.6.1 is a Homebrew rebuild, not the pinned build (the #835 deviation)',
            'Lift rides start from a pose set through the game object-destination path (scene.pose_pokes), as #835 did; the walk into the car and the Floor keys are ordinary input',
        ],
        'pins': {
            'programSha256': '4e8b74122910bcaa109b944eebb6f0ec18fdeb1175c34eea3c932d0e1b18b62c',
            'tosSha256': '154803e3ff4851f3dc358b91b16d6b6110d187a81d8132ecb665af49878939d5',
            'hatariPinnedSha256': '05723606c75a1f0642395974abdce2cbbe48b0a09a747f65cdfca7ef9201e11a',
            'hatariUsedSha256': json.loads((evidence / 'route.json').read_text())['hatariSha256'],
            'probe': {f: sha((probe / f).read_bytes()) for f in PROBE_FILES},
        },
        'route': {'source': str((evidence / 'route.json').relative_to(REPOSITORY)), 'boot': route['boot'], 'inputs': route['inputs'], 'landingFrame': LANDING_FRAME,
                  'keys': {'$72': 'Enter', '$48': 'Take', '$30': 'Board', '$05': 'throttle 4', '$01': 'Escape',
                           '$39': 'Space (brake)', '$0A': 'throttle 9', '$08': 'throttle 7'},
                  'stick': {'1': 'forward', '2': 'back', '4': 'left', '8': 'right'}},
        'landing': {
            'evidenceRun': str(evidence.relative_to(REPOSITORY)),
            'captures': {n: c.sha256 for n, c in caps.items()},
            'atLandingEntry': landing_fields(land),
            'log': {'sha256': sha((evidence / 'hatari.log').read_bytes())},
            'atRotationGuard': {**guard_registers(evidence / 'hatari.log'), 'playback': rot.word(0x70A2)},
            'surfaceTrace': {'sha256': sha((evidence / 'track.json').read_bytes()),
                             'frames': surface_frames(evidence / 'track.json')},
            'afterPoint': landing_fields(point),
            'afterBodyEntry': {**landing_fields(after), **entry_fields(after)},
            'rotationHighWord': r_high,
            'cell': [f'${eye_x >> 16:03X}', f'${eye_z >> 16:03X}'],
            'assertions': assertions,
        },
        'reproduction': repro,
        'lifts': lifts,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    ledger = build()
    if not all(ledger['landing']['assertions'].values()):
        raise SystemExit(f'assertion failed: {ledger["landing"]["assertions"]}')
    text = json.dumps(ledger, indent=1) + '\n'
    if args.check:
        if LEDGER.read_text() != text:
            raise SystemExit(f'{LEDGER} differs from the regenerated ledger')
        print('ledger matches')
        return
    LEDGER.write_text(text)
    print(f'wrote {LEDGER.relative_to(REPOSITORY)}')


if __name__ == '__main__':
    sys.exit(main())

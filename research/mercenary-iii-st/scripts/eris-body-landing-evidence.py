#!/usr/bin/env python3
"""Write or check the portable ledger for the manual Body Landing on ERIS and the Eris lift rides (#1065).

The runs themselves are Restricted Material under
`restricted/mercenary-iii-1065/` in the main checkout: the probe that drove Hatari
(`probe/`), the route it chose (`runs/landed.json`), the evidence run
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
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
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


class Ram:
    def __init__(self, path: Path):
        self.path, self.data = path, path.read_bytes()
        if len(self.data) != 0x100000:
            raise SystemExit(f'{path}: not a 1 MiB capture')

    def b(self, a: int) -> int:
        return self.data[a]

    def w(self, a: int) -> int:
        return int.from_bytes(self.data[a:a + 2], 'big')

    def l(self, a: int) -> int:
        return int.from_bytes(self.data[a:a + 4], 'big')

    def sl(self, a: int) -> int:
        return int.from_bytes(self.data[a:a + 4], 'big', signed=True)


def landing_fields(r: Ram) -> dict:
    return {
        'tick': r.l(0x53094), 'playback': r.w(0x70A2), 'selector': r.w(0x7142), 'craftSlot': r.w(0x7144),
        'bodySelector': r.w(0x715C), 'nearest': r.l(0x6FB2), 'rangeFloat': f'${r.l(0x6FAE):08X}',
        'arrivalFlag': r.w(0x70BE), 'arrivalHold': r.w(0x71A2),
        'system': [r.sl(0x702A), r.sl(0x702E), r.sl(0x7032)],
        'erisRotation': f'${r.l(0x5786):08X}', 'longitude': r.w(0x70B4), 'latitude': r.w(0x70B8),
        'eye': [f'${r.l(0x7146):08X}', f'${r.l(0x714A):08X}', f'${r.l(0x714E):08X}'],
        'yaw': r.w(0x7156), 'pitch': r.w(0x7154), 'contact': r.w(0x715E),
        'throttle': f'${r.l(0x7248):08X}', 'speed': f'${r.l(0x700A):08X}',
        'encounterRequest': f'${r.w(0x6FF48):04X}', 'encounterBits7271': f'${r.b(0x7271):02X}',
        'key181Held': f'${r.b(0x66F2):02X}', 'eagleResidence': list(r.data[0x6828:0x682C]),
    }


def entry_fields(r: Ram) -> dict:
    return {
        'selectedLong': f'${r.l(0x6FAA):08X}', 'colour': f'${r.w(0x7326):03X}', 'groundColour': f'${r.w(0x70B0):04X}',
        'skyNight': f'${r.w(0x6FD8):04X}', 'skyDay': f'${r.w(0x6FD6):04X}', 'environment': list(r.data[0x6FDA:0x6FDE]),
        'islandList': f'${r.l(0x70AC):05X}', 'midasFlag': r.b(0x70C0), 'islandDescriptor': f'${r.l(0x6F44):05X}',
        'islandCentre': [r.w(0x6F4A), r.w(0x6F4E)], 'group': r.w(0x6FDE), 'terminator': f'${r.w(0x7052):04X}',
        'landBits': f'${r.w(0x6F56):04X}', 'landLatch': f'${r.w(0x70B2):04X}',
    }


def lift_fields(r: Ram) -> dict:
    return {
        'destination': f'${r.w(0x6F3A):04X}', 'floor': r.w(0x7158), 'committedFloor': r.w(0x7138),
        'label': chr(r.b(0xB2D0)), 'eyeY': r.w(0x714C), 'regionFlags': f'${r.w(0x71CC):04X}',
        'region': r.w(0x7194), 'structure': r.w(0x7188), 'doorway': f'${r.w(0x717E):03X}',
        'floorTable': f'${r.l(0x72BA):05X}', 'body': r.w(0x715C), 'group': r.w(0x6FDE), 'cell': f'${r.w(0x71F4):02X}',
    }


def one(path: Path, prefix: str) -> Path:
    found = [p for p in path.iterdir() if p.name.startswith(prefix) and not p.name.endswith('callbacks')]
    if len(found) != 1:
        raise SystemExit(f'{path}: expected one run starting {prefix}, found {len(found)}')
    return found[0]


def build() -> dict:
    route = json.loads((ROOT / 'runs' / 'landed.json').read_text())
    evidence = ROOT / 'runs' / 'land-evidence'
    caps = {n: Ram(evidence / f'{n}.ram') for n in CAPTURES}
    land, point, after = caps['pc-5a15e-landing'], caps['pc-5a178-point'], caps['pc-5a246-after']
    rot = caps['pc-4ef3c-rotation']
    r_high = land.l(0x5786) >> 16
    lon, lat = point.w(0x70B4), point.w(0x70B8)
    eye_x, eye_z = caps[f'f{LANDING_FRAME}'].l(0x7146), caps[f'f{LANDING_FRAME}'].l(0x714E)
    assertions = {
        'manual (playback $70A2 = 0) at the landing': land.w(0x70A2) == 0 and rot.w(0x70A2) == 0,
        'landing entered from space (selector 2, Body $FFFF)': land.w(0x7142) == 2 and land.w(0x715C) == 0xFFFF,
        'nearest Body is ERIS (offset 44)': land.l(0x6FB2) == ERIS,
        'X cell = 4 * (longitude - R) mod 4096': eye_x >> 16 == (4 * (lon - r_high)) % 4096,
        'Z cell = 8 * (latitude - 256) mod 4096': eye_z >> 16 == (8 * (lat - 256)) % 4096,
        'Y = $1800000 after the landing': caps[f'f{LANDING_FRAME}'].l(0x714A) == 0x1800000,
        'bound to ERIS, aboard (selector 0)': after.w(0x715C) == ERIS and after.w(0x7142) == 0,
        'space position reset to the Body centre': [after.sl(0x702A), after.sl(0x702E), after.sl(0x7032)] == [240000, 64, 720000],
        'no encounter request ($6FF48 = 0, $7271 = 0)': after.w(0x6FF48) == 0 and after.b(0x7271) == 0,
        'encounter block writes nothing ($5A208 = $5A246 capture)': caps['pc-5a208-encounter'].data == after.data,
        'KEY181 still held': after.b(0x66F2) == 0x84,
    }
    repro = {}
    for n in ('repro-a', 'repro-b'):
        for f in (LANDING_FRAME - 1, LANDING_FRAME):
            r = Ram(ROOT / 'runs' / n / f'f{f}.ram')
            e = caps[f'f{f}']
            differing = [x for x in range(0x1000, 0x7FF00) if r.data[x] != e.data[x] and x not in (0x3ADB, 0x4145)]
            repro[f'{n}/f{f}'] = {
                'ramSha256': sha(r.data), 'tick': r.l(0x53094), 'erisRotation': f'${r.l(0x5786):08X}',
                'eye': [f'${r.l(0x7146):08X}', f'${r.l(0x714E):08X}'],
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
            'captures': {s: {'ramSha256': sha(Ram(run / f'{s}.ram').data), **lift_fields(Ram(run / f'{s}.ram'))} for s in stems},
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
        'route': {'boot': route['boot'], 'inputs': route['inputs'], 'landingFrame': LANDING_FRAME,
                  'keys': {'$72': 'Enter', '$48': 'Take', '$30': 'Board', '$05': 'throttle 4', '$01': 'Escape',
                           '$39': 'Space (brake)', '$0A': 'throttle 9', '$08': 'throttle 7'},
                  'stick': {'1': 'forward', '2': 'back', '4': 'left', '8': 'right'}},
        'landing': {
            'evidenceRun': str(evidence.relative_to(REPOSITORY)),
            'captures': {n: sha(c.data) for n, c in caps.items()},
            'atLandingEntry': landing_fields(land),
            'atRotationGuard': {'longitudeD0': lon, 'playback': rot.w(0x70A2)},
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

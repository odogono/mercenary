#!/usr/bin/env python3
"""Write or check the portable ledger for the manual Body Landing on VESTA and the election registration (#1084).

The runs are Restricted Material under `restricted/mercenary-iii-1084/` in the main
checkout: the probe that drove Hatari (`probe/`), the evidence run
(`runs/v-land-evidence/`), two repeat replays (`runs/v-repro-a/`, `runs/v-repro-b/`) and
the registration run (`runs/register/register3-*`). This script reads those RAM captures,
checks their hashes, decodes the fields the report cites and writes
`vesta-body-landing-evidence.json` beside the lab README. `--check` regenerates the ledger
in memory and fails if it differs from the tracked one. It does not run Hatari, and it
copies no code or RAM into the ledger: only inputs, hashes and decoded numbers.

It reuses the field readers of #1065's ERIS ledger, `eris-body-landing-evidence.py`.

    python3 research/mercenary-iii-st/scripts/vesta-body-landing-evidence.py [--check]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB))
from m3lab.ram import Ram  # noqa: E402

_spec = importlib.util.spec_from_file_location('eris_ledger', Path(__file__).with_name('eris-body-landing-evidence.py'))
ERIS = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ERIS)

REPOSITORY = LAB.parents[1]
ROOT = REPOSITORY / 'restricted' / 'mercenary-iii-1084'
LEDGER = LAB / 'vesta-body-landing-evidence.json'
CENSUS = REPOSITORY / 'restricted' / 'mercenary-iii-647' / 'runs' / 'location-census-334983y7' / 'all-groups'

VESTA = 56
LANDING_FRAME = 1247
ERIS_LANDING_FRAME = 1043
ROTATION = 0x575A + VESTA  # Body Rotation accumulators, by table offset: ERIS's is $5786
PROBE_FILES = ('seg.py', 'route.py', 'frames.py', 'fplan.py', 'v_leave.py', 'v_hop.py', 'v_evidence.py',
               'v_repro.py', 'v_register.py')
CAPTURES = ('pc-5a15e-landing', 'pc-4ef3c-rotation', 'pc-5a178-point', 'pc-5a1e6-posecopy',
            'pc-5a208-encounter', 'pc-5a246-after', f'f{LANDING_FRAME - 1}', f'f{LANDING_FRAME}')
REGISTRATION_RUN = 'register3-h0-l5uzc7oa'
REGISTRATION = ('v6890', 'v7000', 'v7350', 'v7420', 'v9900', 'v11400', 'v14700', 'v15300')


def flag(r: Ram, n: int) -> int:
    """Script flag n < 32: bit n % 8 of byte $7273 - n // 8 ($5A3D0 reads flag 9 as bit 1 of $7272)."""
    return (r.byte(0x7273 - n // 8) >> (n % 8)) & 1


def registration_fields(r: Ram) -> dict:
    return {
        'flags': {'9': flag(r, 9), '10': flag(r, 10), '13': flag(r, 13)},
        'logState': f'${r.byte(0x641E + 4 * 89):02X}', 'openPanel': f'${r.word(0x6F0E):04X}',
        'scriptPc': f'${r.long(0x6EDA):05X}', 'availability0F': f'${r.byte(0x7352 + 0x0F):02X}',
        'timed': [f'${r.word(0x727E):04X}', f'${r.word(0x7280):04X}'],
        'poll': r.bytes(0x6EAA, 0x6EAC).hex(), 'name': r.data[0x759A:0x75A4].decode('ascii'),
        'body': r.word(0x715C), 'group': r.word(0x6FDE), 'floor': r.word(0x7158), 'cell': f'${r.word(0x71F4):02X}',
        'clock': r.long(0x6FCE),
    }


def taxi_trace(register: Path) -> list[dict]:
    """Politburo City's taxis (slots 16..18) at every capture of the registration run made on
    VESTA: X and Z longs and yaw, with the frame word and the player's cell (#1086)."""
    out = []
    for f in sorted(register.glob('v*.ram'), key=lambda p: int(p.stem[1:])):
        r = Ram.load(f)
        if r.word(0x715C) != VESTA:
            continue
        out.append({'vbl': int(f.stem[1:]), 'ramSha256': r.sha256, 'frame': r.word(0x7180),
                    'playerCell': f'${r.byte(0x71F5):02X}', 'inCell': f'${r.word(0x71F6):04X}',
                    'taxis': [{'slot': s, 'x': r.long(0x581C + 4 * s), 'z': r.long(0x601C + 4 * s),
                               'yaw': r.byte(0x6C1C + 4 * s)} for s in (16, 17, 18)]})
    return out


def triggers(r: Ram) -> dict:
    """A pin of the bound group's location-trigger table at [$70FC]. The rows themselves stay
    Restricted (`notes/`); the report gives what each one does."""
    lo = p = r.long(0x70FC)
    while r.byte(p):
        p += 4
    return {'range': [f'${lo:05X}', f'${p + 1:05X}'], 'rows': (p - lo) // 4,
            'sha256': ERIS.sha(r.bytes(lo, p + 1))}


def surface_frames(track: Path) -> dict:
    """Loop-top states around and after the landing, from the evidence run's trace."""
    t = json.loads(track.read_text())
    keep = [f for f in range(LANDING_FRAME - 3, LANDING_FRAME + 6)] + [LANDING_FRAME + 300]
    return {str(f): {'selector': t[str(f)]['selector'], 'body': t[str(f)]['bodySel'],
                     'hold': t[str(f)]['hold'], 'eye': [f'${e & 0xFFFFFFFF:08X}' for e in t[str(f)]['eye']],
                     'contact': t[str(f)]['contact'], 'yaw': t[str(f)]['craftYaw'],
                     'speed': f'${t[str(f)]["speed"]:08X}'} for f in keep}


def build() -> dict:
    evidence = ROOT / 'runs' / 'v-land-evidence'
    route = json.loads((evidence / 'route.json').read_text())
    for n in ('v-repro-a', 'v-repro-b'):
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
    assertions = {
        'manual (playback $70A2 = 0) at the landing': land.word(0x70A2) == 0 and rot.word(0x70A2) == 0,
        'landing entered from space (selector 2, Body $FFFF)': land.word(0x7142) == 2 and land.word(0x715C) == 0xFFFF,
        'nearest Body is VESTA (offset 56)': land.long(0x6FB2) == VESTA,
        'the guard sees the longitude stored at $5A178 in d0': ERIS.guard_registers(evidence / 'hatari.log')['d0'] == lon,
        'X cell = 4 * (longitude - R) mod 4096': eye_x >> 16 == (4 * (lon - r_high)) % 4096,
        'Z cell = 8 * (latitude - 256) mod 4096': eye_z >> 16 == (8 * (lat - 256)) % 4096,
        'Y = $1800000 after the landing': top.long(0x714A) == 0x1800000,
        'bound to VESTA, aboard (selector 0), group 5': after.word(0x715C) == VESTA and after.word(0x7142) == 0 and after.word(0x6FDE) == 5,
        'space position reset to the Body centre': [after.slong(0x702A), after.slong(0x702E), after.slong(0x7032)] == [237600, 64, 720000],
        'no encounter request ($6FF48 = 0, $7271 = 0)': after.word(0x6FF48) == 0 and after.byte(0x7271) == 0,
        'encounter block writes nothing ($5A208 = $5A246 capture)': caps['pc-5a208-encounter'].data == after.data,
        'VESTA turns 12,662 a tick': (top.long(ROTATION) - before.long(ROTATION)) == 12662 * (top.long(0x53094) - before.long(0x53094)),
        'KEY181 still held': after.byte(0x66F2) == 0x84,
    }
    repro = {}
    for n in ('v-repro-a', 'v-repro-b'):
        for f in (LANDING_FRAME - 1, LANDING_FRAME):
            r = Ram.load(ROOT / 'runs' / n / f'f{f}.ram')
            e = caps[f'f{f}']
            differing = [x for x in range(0x1000, 0x7FF00) if r.data[x] != e.data[x] and x not in (0x3ADB, 0x4145)]
            repro[f'{n}/f{f}'] = {
                'ramSha256': r.sha256, 'tick': r.long(0x53094), 'vestaRotation': f'${r.long(ROTATION):08X}',
                'eye': [f'${r.long(0x7146):08X}', f'${r.long(0x714E):08X}'],
                'gameBytesDifferingFromEvidence': len(differing),
            }
    register = ROOT / 'runs' / 'register' / REGISTRATION_RUN
    plan = json.loads((register / 'plan.json').read_text())
    regs = {s: Ram.load(register / f'{s}.ram') for s in REGISTRATION}
    group5 = Ram.load(CENSUS / 'group-05.ram')
    landing = {
        'evidenceRun': str(evidence.relative_to(REPOSITORY)),
        'captures': {n: c.sha256 for n, c in caps.items()},
        'atLandingEntry': {**ERIS.landing_fields(land), 'vestaRotation': f'${land.long(ROTATION):08X}'},
        'log': {'sha256': ERIS.sha((evidence / 'hatari.log').read_bytes())},
        'atRotationGuard': {**ERIS.guard_registers(evidence / 'hatari.log'), 'playback': rot.word(0x70A2)},
        'surfaceTrace': {'sha256': ERIS.sha((evidence / 'track.json').read_bytes()),
                         'firstFrame': min(map(int, json.loads((evidence / 'track.json').read_text()))),
                         'holdsBeforeLanding': sorted({s['hold'] for f, s in json.loads((evidence / 'track.json').read_text()).items() if int(f) < LANDING_FRAME}),
                         'contactAfterLanding': max(s['contact'] for f, s in json.loads((evidence / 'track.json').read_text()).items() if int(f) >= LANDING_FRAME),
                         'frames': surface_frames(evidence / 'track.json')},
        'afterPoint': ERIS.landing_fields(point),
        'afterBodyEntry': {**ERIS.landing_fields(after), **ERIS.entry_fields(after)},
        'rotationHighWord': r_high,
        'cell': [f'${eye_x >> 16:03X}', f'${eye_z >> 16:03X}'],
        'assertions': assertions,
    }
    for fields in (landing['atLandingEntry'], landing['afterPoint'], landing['afterBodyEntry']):
        fields.pop('erisRotation')
    return {
        'issue': 1084,
        'kind': 'dion-vesta-manual-body-landing',
        'limits': [
            'Debugger-fed original mailboxes ($56726 key, $7056 stick), not physical IKBD',
            'Route inputs are written at the main-loop top $5A41A of a numbered game frame ($7180); only the boot Enter is VBL-timed',
            'Hatari seeds the IKBD clock from the host, so the logical tick can differ between replays; the pose and landing point do not',
            'Hatari 2.6.1 is a Homebrew rebuild, not the pinned build (the #835 deviation)',
            'The registration starts from a stand at the CANDIDATE\'S LOG through the game object-destination path '
            '(interior_scenes.destination_commands), as the Catalogue interior scenes do; Take, Open, the name, '
            'and Return are ordinary VBL-timed keys',
        ],
        'pins': {
            'programSha256': '4e8b74122910bcaa109b944eebb6f0ec18fdeb1175c34eea3c932d0e1b18b62c',
            'tosSha256': '154803e3ff4851f3dc358b91b16d6b6110d187a81d8132ecb665af49878939d5',
            'hatariPinnedSha256': '05723606c75a1f0642395974abdce2cbbe48b0a09a747f65cdfca7ef9201e11a',
            'hatariUsedSha256': route['hatariSha256'],
            'probe': {f: ERIS.sha((ROOT / 'probe' / f).read_bytes()) for f in PROBE_FILES},
            'censusGroup5Sha256': group5.sha256,
        },
        'route': {
            'source': str((evidence / 'route.json').relative_to(REPOSITORY)), 'boot': route['boot'],
            'inputs': route['inputs'], 'erisLandingFrame': ERIS_LANDING_FRAME, 'landingFrame': LANDING_FRAME,
            'keys': {'$72': 'Enter', '$48': 'Take', '$30': 'Board', '$05': 'throttle 4', '$01': 'Escape',
                     '$39': 'Space (brake)', '$0A': 'throttle 9', '$08': 'throttle 7'},
            'stick': {'1': 'forward', '2': 'back', '4': 'left', '8': 'right'},
        },
        'landing': landing,
        'reproduction': repro,
        'registration': {
            'run': str(register.relative_to(REPOSITORY)),
            'inputs': plan['inputs'],
            'keys': {'$72': 'Enter (start, then Open on the log)', '$48': 'Take', '$1E': 'A', '$2E': 'C',
                     '$13': 'R', '$1C': 'Return'},
            'captures': {s: {'ramSha256': r.sha256, **registration_fields(r)} for s, r in regs.items()},
            'taxiTrace': taxi_trace(register),
        },
        'triggers': {'group': 5, **triggers(group5)},
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    ledger = build()
    if not all(ledger['landing']['assertions'].values()):
        raise SystemExit(f'assertion failed: {ledger["landing"]["assertions"]}')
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

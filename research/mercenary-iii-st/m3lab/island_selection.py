"""Whether Mercenary III keeps its Selected Island along a path (#1291).

`$571A8` classifies the player against the island record `$6F52` points into.
Before it does, `$571DC..$57202` compares the island-local cell, the high words
of `$70C2`/`$70CA`, with the four words below `$6F52`, the record's outer box. If
the cell is inside, it classifies against that record (`$57228`). Otherwise it
calls the nearest walk `$57544`, which seeds `$6F40` with `$7FFF1000`, keeps the
smallest float sum there and the record in `$6F44`, publishes the record's
pointer at `$57528` and loads its group (`$4F0D8`). Body setup (`$5A1F0`) calls
the walk unconditionally. The walk is Damocles's `$056488` with its RAM
addresses moved (docs/research/damocles-island-census.md), so the prediction
reuses `research/damocles-st/scripts/island-points.py`'s float routines over
this image's own `$60000` table.

The classifier runs only in the draws `$5A60E` and `$5A80E` and at disembark
`$58DDE`. A player standing after Body setup (`$7142` = 1) runs none of them, so
a move there is never classified. The probe therefore flies: one cold boot
replays the #1161 DION landing route (`dion-body-landing-evidence.json`,
`route`), which is aboard (`$7142` = 0) and airborne over DION from frame 1951.
From `START_FRAME` it moves the craft every `GAP` frames by writing
`$7146`/`$714E` at the main-loop top `$5A41A`. `$59CE4` copies them into
`$7126`/`$712E` and derives `$70C2`/`$70CA` against the held origin
`$6F4A`/`$6F4E`, so a move makes no Body setup and only the keep test decides
whether the walk runs. Each step saves RAM at `$5A812`, just after the aboard
draw's `bsr $571A8`, in the same frame: the capture holds the words the
classifier read and what it published. Each point starts at DION NORTH's core.

Captures are Restricted Material under `restricted/mercenary-iii-1291/`.

    python3 -m m3lab.island_selection run     # probe, write the evidence
    python3 -m m3lab.island_selection check   # re-read the committed run's captures
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
from pathlib import Path

from . import boot, route
from .boot import LAB, REPOSITORY
from .geometry import decode_island, land_sea
from .ram import Ram
from .scene import poke

SCENARIO = LAB / 'dion-island-selection-path.json'
EVIDENCE = LAB / 'dion-island-selection-path-evidence.json'
LANDING = LAB / 'dion-body-landing-evidence.json'
RESULTS = REPOSITORY / 'restricted' / 'mercenary-iii-1291' / 'runs'
CLASSIFIED = 0x5A812  # after $5A80E's bsr $571A8, the aboard draw
START_FRAME = 2000
GAP = 4
SETTLE = 2  # frames after the poke at which a second, settled capture is armed
CELL = 0x10000

ANSWERS = {0: 'core', 1: 'land', 0xFFFF: 'sea'}


def _island_points():
    path = REPOSITORY / 'research' / 'damocles-st' / 'scripts' / 'island-points.py'
    spec = importlib.util.spec_from_file_location('damocles_island_points', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def records(ram: Ram) -> list[dict]:
    """The Body's ten-byte island records from `$70AC` to the `$8000` word."""
    found, p = [], ram.long(0x70AC)
    while ram.word(p) != 0x8000:
        pointer = p + ram.sword(p + 4)
        island = decode_island(ram, pointer)
        found.append({'record': p, 'pointer': pointer, 'origin': [ram.sword(p), ram.sword(p + 2)],
                      'group': ram.word(p + 6), 'outer': island['outer'], 'island': island})
        p += 10
    return found


def float_sums(ram: Ram, found: list[dict], x: int, z: int) -> list[int]:
    """`$57544`'s sum per record for the raw `$7126`/`$712E` longs, from this image's table."""
    ip = _island_points()
    exp = [ram.word(0x60000 + 2 * i) for i in range(0x1000)]
    return [ip.float_key(exp, tuple(r['origin']), x, z) for r in found]


def _signed(value: int) -> int:
    return value - (1 << 32) if value & 0x80000000 else value


def nearest(sums: list[int]) -> int:
    """The index the walk keeps: the smallest signed sum, the earlier on a tie."""
    best = 0
    for index, value in enumerate(sums):
        if _signed(value) < _signed(sums[best]):
            best = index
    return best


def inside_outer(record: dict, cell_x: int, cell_z: int) -> bool:
    """`$571F4..$57202`: the island-local cell against the outer box, upper bounds open."""
    box = record['outer']
    return box['x'][0] <= cell_x < box['x'][1] and box['z'][0] <= cell_z < box['z'][1]


def select(found: list[dict], held: int | None, x: int, z: int, sums: list[int]) -> int:
    """The record `$571A8` classifies against with the player at the raw longs (x, z)."""
    if held is not None:
        origin = found[held]['origin']
        if inside_outer(found[held], (x >> 16) - origin[0], (z >> 16) - origin[1]):
            return held
    return nearest(sums)


def reading(ram: Ram) -> dict:
    """What the engine read and published at one capture."""
    return {
        'frame': ram.word(0x7180),
        'selected6F44': f'${ram.long(0x6F44):05X}', 'pointer6F52': f'${ram.long(0x6F52):05X}',
        'answer6F56': f'${ram.word(0x6F56):04X}', 'answer': ANSWERS.get(ram.word(0x6F56), 'other'),
        'group6FDE': ram.word(0x6FDE), 'origin': [ram.word(0x6F4A), ram.word(0x6F4E)],
        'bestSum6F40': f'${ram.long(0x6F40):08X}',
        'body': [ram.long(0x7126) / CELL, ram.long(0x712E) / CELL],
        'relative': [ram.slong(0x70C2) / CELL, ram.slong(0x70CA) / CELL],
        'altitude': ram.slong(0x70C6) / CELL,
        'selector7142': ram.word(0x7142), 'bodyOffset715C': ram.word(0x715C),
    }


def settled(found: list[dict], index: dict, ram: Ram, later: Ram) -> dict:
    """The same step `SETTLE` frames on, the position held, `$70C2`/`$70CA` against the new origin."""
    seen = reading(later)
    x, z = later.long(0x7126), later.long(0x712E)
    chosen = found[select(found, index[ram.long(0x6F44)], x, z, float_sums(later, found, x, z))]
    held = found[index[ram.long(0x6F44)]]
    return {**seen, 'bestSumChanged': later.long(0x6F40) != ram.long(0x6F40),
            'insideHeldOuterBox': inside_outer(held, later.sword(0x70C2), later.sword(0x70CA)),
            'predicted': {'record': f"${chosen['record']:05X}", 'group': chosen['group'],
                          'answer': ANSWERS[land_sea(chosen['island'], *seen['relative']) & 0xFFFF]}}


def steps(scenario: dict) -> list[dict]:
    """Every move in order: per point, DION NORTH's core, its `via` positions, the target."""
    out, frame = [], START_FRAME
    for point in scenario['points']:
        for role, where in [('start', scenario['start']),
                            *(('via', v) for v in point.get('via', [])), ('target', point)]:
            out.append({'point': point['id'], 'role': role, 'x': where['x'], 'z': where['z'],
                        'frame': frame, 'name': f"step-{len(out):02d}"})
            frame += GAP
    return out


def fly(scenario: dict) -> Path:
    landing = json.loads(LANDING.read_text())['route']
    spec = {'boot': landing['boot'], 'inputs': landing['inputs']}
    planned = steps(scenario)
    stamp = 0
    while (candidate := RESULTS / f'island-selection-{stamp:03d}').exists():
        stamp += 1
    out = candidate
    out.mkdir(parents=True)
    commands = []
    for step in planned:
        px, pz = (round(v * CELL) % (4096 * CELL) for v in (step['x'], step['z']))
        (out / f"{step['name']}.ini").write_text(f"savebin {out}/{step['name']}.ram 0 $100000\n")
        commands.append((step['frame'], [
            f"savebin {out}/{step['name']}-before.ram 0 $100000",
            poke(0x7146, px, 4), poke(0x714E, pz, 4),
            f"b pc = ${CLASSIFIED:x} :trace :once :quiet :file {out}/{step['name']}.ini"]))
        (out / f"{step['name']}-settled.ini").write_text(
            f"savebin {out}/{step['name']}-settled.ram 0 $100000\n")
        # The craft keeps flying, so the position is written again at every loop top up to
        # the settled capture: each frame's classifier then reads the same moved position.
        for later in range(1, SETTLE + 1):
            commands.append((step['frame'] + later, [poke(0x7146, px, 4), poke(0x714E, pz, 4)]))
        commands.append((step['frame'] + SETTLE, [
            f"b pc = ${CLASSIFIED:x} :trace :once :quiet :file {out}/{step['name']}-settled.ini"]))
    route.run(out, spec, planned[-1]['frame'] + GAP, full_frames=[START_FRAME],
              frame_commands=commands)
    return out


def observe(scenario: dict, run_dir: Path) -> dict:
    """Read every step's capture and set it beside the keep rule's prediction."""
    before = Ram.load(run_dir / f'f{START_FRAME}.ram')
    found = records(before)
    index = {r['record']: i for i, r in enumerate(found)}
    rows, path = [], []
    for step in steps(scenario):
        # The loop top of the poke frame, before the write: the record the keep test holds.
        prior = Ram.load(run_dir / f"{step['name']}-before.ram")
        held = index[prior.long(0x6F44)]
        ram = Ram.load(run_dir / f"{step['name']}.ram")
        later = Ram.load(run_dir / f"{step['name']}-settled.ram")
        x, z = ram.long(0x7126), ram.long(0x712E)
        sums = float_sums(ram, found, x, z)
        chosen = found[select(found, held, x, z, sums)]
        seen = reading(ram)
        path.append({
            'role': step['role'], 'requested': [step['x'], step['z']], 'pokedAtFrame': step['frame'],
            'heldBefore6F44': f'${prior.long(0x6F44):05X}', **seen,
            # $57544 reseeds $6F40, so a changed best sum means the walk ran this frame; an
            # unchanged one is a kept record or a walk that found the same sum again.
            'bestSumChanged': ram.long(0x6F40) != prior.long(0x6F40),
            # The keep test's own question, on this frame's $70C2/$70CA high words.
            'insideHeldOuterBox': inside_outer(found[held], ram.sword(0x70C2), ram.sword(0x70CA)),
            'nearestByFloatSum': f"${found[nearest(sums)]['record']:05X}",
            'predicted': {'record': f"${chosen['record']:05X}", 'group': chosen['group'],
                          'answer': ANSWERS[land_sea(chosen['island'], *seen['relative']) & 0xFFFF]},
            'settled': settled(found, index, ram, later),
        })
        if step['role'] == 'target':
            point = next(p for p in scenario['points'] if p['id'] == step['point'])
            rows.append({'id': point['id'], 'kind': point['kind'], 'path': path})
            path = []
    return {
        'before': {'frame': before.word(0x7180), 'selected6F44': f'${before.long(0x6F44):05X}',
                   'selector7142': before.word(0x7142), 'bodyOffset715C': before.word(0x715C),
                   'altitude': before.slong(0x70C6) / CELL},
        'records': [{'record': f"${r['record']:05X}", 'pointer': f"${r['pointer']:05X}",
                     'origin': r['origin'], 'group': r['group'], 'outer': r['outer']} for r in found],
        'observations': rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('what', choices=('run', 'check'))
    parser.add_argument('--run', type=Path, help='an existing run directory to re-read')
    args = parser.parse_args()
    scenario = json.loads(SCENARIO.read_text())
    if args.what == 'run' and not args.run:
        # `M3_HATARI_SHA256` accepts an unpinned build, as `m3lab.route` does (README).
        if digest := os.environ.get('M3_HATARI_SHA256'):
            boot.BASELINE['emulator'] = {**boot.BASELINE['emulator'], 'sha256': digest}
        run_dir = fly(scenario)
    else:
        run_dir = args.run or RESULTS / json.loads(EVIDENCE.read_text())['run']
    replay = json.loads((run_dir / 'route.json').read_text())
    document = {'description': scenario['evidenceDescription'], 'issue': 1291,
                'run': run_dir.name, 'scenario': SCENARIO.name,
                'emulator': {'path': json.loads((run_dir / 'command.json').read_text())[0],
                             'sha256': replay['hatariSha256']},
                'route': {'source': f'{LANDING.name} route', 'startFrame': START_FRAME, 'gap': GAP,
                          'capturePc': f'${CLASSIFIED:05X}'},
                **observe(scenario, run_dir)}
    if args.what == 'check':
        committed = json.loads(EVIDENCE.read_text())
        if committed != document:
            raise SystemExit(f'{EVIDENCE.name} does not match {run_dir.name}')
        print(f'{EVIDENCE.name} matches {run_dir.name}')
        return
    EVIDENCE.write_text(json.dumps(document, indent=1) + '\n')
    print(f'run {run_dir.name}')
    for row in document['observations']:
        for step in row['path']:
            print(f"{row['id']:<32}{step['role']:<7}f{step['frame']:<5}{step['selected6F44']} "
                  f"{step['answer6F56']} {step['answer']:<5} g{step['group6FDE']:<3}held {step['heldBefore6F44']} "
                  f"kept {'y' if step['insideHeldOuterBox'] else 'n'}  pred {step['predicted']['record']} "
                  f"{step['predicted']['answer']:<5} rel {step['relative'][0]:.2f},{step['relative'][1]:.2f}"
                  f" body {step['body'][0]:.2f},{step['body'][1]:.2f} y {step['altitude']:.1f}")
            later = step['settled']
            print(f"{'':<32}{'settled':<7}f{later['frame']:<5}{later['selected6F44']} "
                  f"{later['answer6F56']} {later['answer']:<5} g{later['group6FDE']:<3}"
                  f"kept {'y' if later['insideHeldOuterBox'] else 'n'}  pred {later['predicted']['record']} "
                  f"{later['predicted']['answer']:<5} rel {later['relative'][0]:.2f},{later['relative'][1]:.2f}"
                  f" body {later['body'][0]:.2f},{later['body'][1]:.2f}")


if __name__ == '__main__':
    main()

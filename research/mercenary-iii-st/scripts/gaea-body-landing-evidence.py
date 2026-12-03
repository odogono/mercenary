#!/usr/bin/env python3
"""Write or check the portable ledger for the manual Body Landing on GAEA, its three islands
(UR CITY, VULCAN ISLAND, CHALDEA METROPOLIS), Location Triggers, PYROTECH SUPPLIES 1 & 2, and
EXPLOSIVEs 78 & 79 (#1152).

The runs are Restricted Material under `restricted/mercenary-iii-1152/` in the main checkout:
the probe that drove Hatari (`probe/`), the evidence run (`runs/g-land-evidence/`), two repeat
replays (`runs/g-repro-a/`, `runs/g-repro-b/`), the crossing trace (`runs/g-cross/`), and the
CHALDEA METROPOLIS witnesses (`runs/explosive/explosive-take-*`, `runs/explosive/pyrotech-door-*`).
This script reads those captures, checks their hashes, decodes the fields the report cites and
writes `gaea-body-landing-evidence.json` beside the lab README. `--check` regenerates the
ledger in memory and fails if it differs from the tracked one. It does not run Hatari, and it
copies no code, RAM or screen into the ledger: only inputs, hashes and decoded numbers.

It reuses `m3lab.body_records` and the field readers of #1065's ERIS ledger,
`eris-body-landing-evidence.py`.

    python3 research/mercenary-iii-st/scripts/gaea-body-landing-evidence.py [--check]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB))
from m3lab import scripts, snapshot_owners, tourcraft_export, world  # noqa: E402
from m3lab.body_records import D_IMAGE, M_IMAGE, compare_body_records, sky_list_bytes  # noqa: E402
from m3lab.ram import Ram  # noqa: E402

_spec = importlib.util.spec_from_file_location('eris_ledger', Path(__file__).with_name('eris-body-landing-evidence.py'))
ERIS = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ERIS)

REPOSITORY = LAB.parents[1]
ROOT = REPOSITORY / 'restricted' / 'mercenary-iii-1152'
LEDGER = LAB / 'gaea-body-landing-evidence.json'
CENSUS = REPOSITORY / 'restricted' / 'mercenary-iii-647' / 'runs' / 'location-census-334983y7' / 'all-groups'
DAMOCLES_ARRIVAL_POSES = REPOSITORY / 'payload' / 'damocles' / 'arrival-poses.json'

GAEA = 32
GROUPS = (7, 14, 15)
LANDING_GROUP = 7
ERIS_LANDING_FRAME = 1043
LANDING_FRAME = 1765
ROTATION = 0x575A + GAEA  # Body Rotation accumulators, by table offset
EXPLOSIVE_5 = 78
EXPLOSIVE_6 = 79
PROBE_FILES = ('g_route.json', 'g_evidence.py', 'g_repro.py', 'g_cross.py', 'g_explosive.py')
CAPTURES = ('pc-5a15e-landing', 'pc-4ef3c-rotation', 'pc-5a178-point', 'pc-5a1e6-posecopy',
            'pc-5a208-encounter', 'pc-5a246-after', f'f{LANDING_FRAME - 1}', f'f{LANDING_FRAME}')


def body_records(m: Ram, d: Ram, after: Ram) -> dict:
    record = compare_body_records(GAEA, m, d, include_sky_draw_list=True)
    poses = json.loads(DAMOCLES_ARRIVAL_POSES.read_text())['poses']
    d_ur = next(p for p in poses if p['id'] == 'gaea-ur-city-4-2')
    d_ch = next(p for p in poses if p['id'] == 'gaea-transporter')
    m_term = after.word(0x7052)
    d_term = d_ur['subStellarLongitude']
    record['terminator'] = {
        'mercenaryIII': {'address': '$07052', 'source': 'pc-5a246-after', 'value': f'${m_term:04X}', 'decimal': m_term},
        'damocles': {
            'address': '$079BE',
            'sources': [
                {'id': 'gaea-ur-city-4-2', 'ramSha256': d_ur['evidence']['ramSha256'],
                 'value': f'${d_ur["subStellarLongitude"]:04X}', 'decimal': d_ur['subStellarLongitude']},
                {'id': 'gaea-transporter', 'ramSha256': d_ch['evidence']['ramSha256'],
                 'value': f'${d_ch["subStellarLongitude"]:04X}', 'decimal': d_ch['subStellarLongitude']},
            ],
            'value': f'${d_term:04X}',
            'decimal': d_term,
        },
        'same': m_term == d_term,
    }
    return record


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
    rows = []
    while r.byte(p):
        rows.append({'cell': f'${r.byte(p):02X}', 'region': r.byte(p + 1), 'floor': r.byte(p + 2), 'script': r.byte(p + 3)})
        p += 4
    return {'range': [f'${lo:05X}', f'${p + 1:05X}'], 'rows': len(rows),
            'entries': rows, 'sha256': ERIS.sha(r.bytes(lo, p + 1))}


def workspaces_info(m: Ram, d: Ram, census: dict[int, Ram]) -> dict:
    """All three GAEA groups (7, 14, 15): census pins, services, Location Trigger tables & script
    opcode/hostility check, and Damocles cell-diff summaries."""
    residents = [s for s in range(256) if m.byte(0x681C + 4 * s) == GAEA]
    svcs_by_group = {
        g['group']: g
        for g in tourcraft_export.island_services({'scope': {'workspaceGroups': list(GROUPS)}}, m)['groups']
    }
    diff_note_path = ROOT / 'notes' / 'gaea-cells-diff.json'
    trig_note_path = ROOT / 'notes' / 'gaea-location-triggers.json'
    diff_notes = json.loads(diff_note_path.read_text())
    trig_notes = json.loads(trig_note_path.read_text())

    groups_out = {}
    all_trigger_scripts = set()
    for g in GROUPS:
        gr = census[g]
        occupied = sum(1 for c in range(256) if ((gr.byte(0x4CF0 + 4 * c) << 8) | gr.byte(0x4CF0 + 4 * c + 1)) & 0x1FF)
        sv = svcs_by_group[g]
        dn = diff_notes[str(g)]
        tn = trig_notes[str(g)]
        trig = triggers(gr)
        for row in trig['entries']:
            all_trigger_scripts.add(row['script'])
        groups_out[str(g)] = {
            'group': g,
            'area': dn['area'][0],
            'censusRam': str((CENSUS / f'group-{g:02d}.ram').relative_to(REPOSITORY)),
            'censusRamSha256': gr.sha256,
            'workspaceRange': ['$04CF0', '$050F0'],
            'workspaceSha256': ERIS.sha(gr.bytes(0x4CF0, 0x50F0)),
            'placements': occupied,
            'damoclesStream': dn['streams'],
            'damoclesDiffCounts': dn['counts'],
            'm3StaticEqualsBuilder': dn['m3StaticEqualsBuilder'],
            'services': {
                'list': sv['list'],
                'pointerSource': sv['pointerSource'],
                'source': sv['source'],
                'buses': len(sv['buses']),
                'taxis': len(sv['taxis']),
                'passengers': len(sv['passengers']),
            },
            'triggers': {
                **trig,
                'damoclesAddress': tn['damoclesAddress'],
                'damoclesRows': len(tn['damoclesRows']),
            },
        }

    # Check every referenced Location Trigger script for VM opcodes and hostile $2A requests (#1131)
    statics = scripts.static_strings(m)
    trigger_scripts = {}
    for sc in sorted(all_trigger_scripts):
        graph = tourcraft_export.script_graph(m, statics, (sc,), (), f'trigger-{sc}')
        ops = sorted({ins['op'] for ins in graph['instructions']})
        enc = [
            {'address': ins['address'], 'operand': ins['operands'][0],
             'programme': 0xFF ^ int(ins['operands'][0][1:], 16)}
            for ins in graph['instructions'] if ins['op'] == '$2A'
        ]
        hostile = any(e['programme'] not in tourcraft_export.ADMITTED_ENCOUNTER_PROGRAMMES for e in enc)
        trigger_scripts[str(sc)] = {
            'script': sc,
            'entry': f'${scripts.BASE + m.word(scripts.ENTRY_TABLE + 2 * sc):05X}',
            'openingAvailability': f'${m.byte(0x7352 + sc):02X}',
            'instructionCount': len(graph['instructions']),
            'opcodes': ops,
            'encounterRequests': enc,
            'hostile': hostile,
        }

    out = {
        'residents': len(residents),
        'residentSlots': residents,
        'damoclesDiffNote': str(diff_note_path.relative_to(REPOSITORY)),
        'damoclesDiffSha256': ERIS.sha(diff_note_path.read_bytes()),
        'triggersNote': str(trig_note_path.relative_to(REPOSITORY)),
        'triggersNoteSha256': ERIS.sha(trig_note_path.read_bytes()),
        'groups': groups_out,
        'triggerScripts': trigger_scripts,
    }
    g7, g14, g15 = groups_out['7'], groups_out['14'], groups_out['15']
    out['assertions'] = {
        'group 7 (UR CITY) holds 22 placements, 1 passenger row, 0 buses, 0 taxis': (
            g7['placements'] == 22 and g7['services']['passengers'] == 1
            and g7['services']['buses'] == 0 and g7['services']['taxis'] == 0
        ),
        'group 14 (VULCAN ISLAND) holds 1 placement and 0 services': (
            g14['placements'] == 1 and g14['services']['passengers'] == 0
            and g14['services']['buses'] == 0 and g14['services']['taxis'] == 0
        ),
        'group 15 (CHALDEA METROPOLIS) holds 112 placements, 4 passenger rows, 10 taxis, 0 buses': (
            g15['placements'] == 112 and g15['services']['passengers'] == 4
            and g15['services']['taxis'] == 10 and g15['services']['buses'] == 0
        ),
        'all three static streams match their built $4CF0 workspaces': all(
            groups_out[str(g)]['m3StaticEqualsBuilder'] is True for g in GROUPS
        ),
        'GAEA holds 22 residents': len(residents) == 22,
        'trigger tables match (group 7: 1 row, group 14: 1 row, group 15: 5 rows)': (
            g7['triggers']['rows'] == 1 and g14['triggers']['rows'] == 1 and g15['triggers']['rows'] == 5
        ),
        'scripts 132 and 151 are non-hostile; script 137 requests hostile encounter programme 44 ($FFD3)': (
            trigger_scripts['132']['hostile'] is False
            and trigger_scripts['151']['hostile'] is False
            and trigger_scripts['137']['hostile'] is True
            and trigger_scripts['137']['encounterRequests'][0]['programme'] == 44
        ),
    }
    return out


def run_dir(parent: Path, prefix: str) -> Path:
    found = sorted(parent.glob(f'{prefix}-*'))
    if len(found) != 1:
        raise SystemExit(f'expected one {prefix} run in {parent}, found {len(found)}')
    return found[0]


def crossing() -> dict:
    """The whole crossing from ERIS, traced at every loop top (`runs/g-cross`), with full RAM
    every 100 frames for the encounter request."""
    run = ROOT / 'runs' / 'g-cross'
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
        'no arrival before GAEA, no playback': {track[str(f)]['arrival'] for f in frames} == {0} and {track[str(f)]['playback'] for f in frames} == {0},
        'the scan clears CRONUS (36) and CYCLOPES (40) and locks on GAEA (32)': all(n['nearest'] == GAEA for n in nearest[-2:]),
    }
    return out


def explosives_and_doors(m: Ram, d: Ram, g15: Ram) -> dict:
    """Static verification of PYROTECH SUPPLIES 1 & 2 (keyless structure-019610, Damocles $1CAA4
    match) and EXPLOSIVEs 78 & 79 (association 1), plus live witnesses for EXPLOSIVE 78 free Take
    and PYROTECH SUPPLIES 1 keyless ground door (`runs/explosive/`)."""
    take_run = run_dir(ROOT / 'runs' / 'explosive', 'explosive-take')
    door_run = run_dir(ROOT / 'runs' / 'explosive', 'pyrotech-door')
    take_plan = json.loads((take_run / 'plan.json').read_text())
    door_plan = json.loads((door_run / 'plan.json').read_text())

    # Static check for both PYROTECH SUPPLIES buildings and both EXPLOSIVE slots, resolving each
    # Damocles cell independently from Damocles's group 15 workspace (`gaea-cells-diff.json`).
    g15_diff = {
        c['raw']: c
        for c in json.loads((ROOT / 'notes' / 'gaea-cells-diff.json').read_text())['15']['cells']
    }
    buildings = {}
    for label, cell, slot in (('pyrotech1', 0xB3, EXPLOSIVE_5), ('pyrotech2', 0x3B, EXPLOSIVE_6)):
        ce = world.cell_entry(g15, cell)
        d_ce = g15_diff[cell]['damocles']
        m_rs = world.resolve_structure(m, ce['slot'])
        d_rs = world.resolve_structure(d, d_ce['slot'])
        st = world.decode_structure(m, m_rs['record'], m_rs['scale'])
        m_lo, m_hi = (int(x[1:], 16) for x in st['provenance']['range'])
        d_st = world.decode_structure(d, d_rs['record'], d_rs['scale'])
        d_lo, d_hi = (int(x[1:], 16) for x in d_st['provenance']['range'])
        m_rec_bytes = m.bytes(m_lo, m_hi)
        d_rec_bytes = d.bytes(d_lo, d_hi)
        buildings[label] = {
            'cell': f'${cell:02X}',
            'alias': ce['slot'],
            'keyByte': ce['key'],
            'dx': ce['dx'],
            'dz': ce['dz'],
            'scale': m_rs['scale'],
            'record': f'${m_rs["record"]:05X}',
            'recordSha256': ERIS.sha(m_rec_bytes),
            'damoclesAlias': d_ce['slot'],
            'damoclesKeyByte': d_ce['key'],
            'damoclesRecord': f'${d_rs["record"]:05X}',
            'damoclesRecordSha256': ERIS.sha(d_rec_bytes),
            'damoclesScale': d_rs['scale'],
            'damoclesGeometryIdentical': (
                m_rec_bytes == d_rec_bytes and m_rs['scale'] == d_rs['scale'] and ce['key'] == d_ce['key']
            ),
            'doorAttachments': [
                {'slot': a['slot'], 'slotHex': f'${a["slot"]:03X}', 'key': a['key'],
                 'axis': a['motionAxis'], 'twoLeaves': a['twoLeaves']}
                for a in st['attachments']
            ],
            'explosive': {
                'slot': slot,
                'slotHex': f'${slot:02X}',
                'state': f'${m.byte(0x641E + 4 * slot):02X}',
                'residence': list(m.bytes(0x681C + 4 * slot, 0x6820 + 4 * slot)),
                'position': [m.slong(0x581C + 4 * slot), m.slong(0x5C1C + 4 * slot), m.slong(0x601C + 4 * slot)],
            },
        }

    def take_fields(r: Ram) -> dict:
        return {
            'ramSha256': r.sha256, 'frame': r.word(0x7180), 'body': r.word(0x715C), 'group': r.word(0x6FDE),
            'cell': f'${r.word(0x71F4):02X}', 'floor': r.word(0x7158),
            'explosiveState': f'${r.byte(0x641E + 4 * EXPLOSIVE_5):02X}',
            'explosiveResidence': list(r.bytes(0x681C + 4 * EXPLOSIVE_5, 0x6820 + 4 * EXPLOSIVE_5)),
            'carriedStack': snapshot_owners.observe(r)['carriedStack'],
            'cashBcd': r.bytes(0x72DE, 0x72E4).hex(),
            'scriptPc': f'${r.long(0x6EDA):05X}',
            'pickupResponseAvailability': {str(s): r.byte(0x7352 + s) for s in (24, 28, 115)},
        }

    take_caps = {s: take_fields(Ram.load(take_run / f'{s}.ram')) for s in ('v6650', 'v6800', 'v7400', 'v8000')}

    door_caps = {}
    for f in sorted(door_run.glob('v*.ram'), key=lambda p: int(p.stem[1:])):
        r = Ram.load(f)
        door_caps[f.stem] = {
            'ramSha256': r.sha256, 'frame': r.word(0x7180), 'body': r.word(0x715C), 'group': r.word(0x6FDE),
            'cell': f'${r.word(0x71F4):02X}', 'floor': r.word(0x7158), 'structure': r.word(0x7188),
            'region': r.word(0x7194), 'regionFlags': f'${r.word(0x71CC):04X}',
            'doorway': f'${r.word(0x717E):03X}',
            'local': [r.long(0x7146) - 17006592, r.long(0x714E) - 51086662],
            'keyStates': {'31': f'${r.byte(0x641E + 4 * 31):02X}', '32': f'${r.byte(0x641E + 4 * 32):02X}'},
            'carriedStack': snapshot_owners.observe(r)['carriedStack'],
        }

    table, q = [], 0x555EE
    while m.word(q):
        table.append({'script': m.byte(q), 'slot': m.byte(q + 1)})
        q += 2

    before, after, late = take_caps['v6650'], take_caps['v6800'], take_caps['v8000']
    d_out, d_throat, d_in = door_caps['v6590'], door_caps['v6700'], door_caps['v6780']
    out = {
        'pickupResponseTable': {'range': ['$555EE', f'${q + 2:05X}'], 'sha256': ERIS.sha(m.bytes(0x555EE, q + 2)),
                                'entries': table},
        'buildings': buildings,
        'take': {'run': str(take_run.relative_to(REPOSITORY)), 'inputs': take_plan['inputs'],
                 'captures': take_caps},
        'door': {'run': str(door_run.relative_to(REPOSITORY)), 'inputs': door_plan['inputs'],
                 'captures': door_caps},
    }
    out['assertions'] = {
        'both PYROTECH SUPPLIES 1 and 2 use keyless structure-019610 matching Damocles $1CAA4': (
            all(
                b['record'] == '$19610' and b['damoclesGeometryIdentical'] is True
                and all(a['key'] is None for a in b['doorAttachments'])
                for b in buildings.values()
            )
        ),
        'both EXPLOSIVE 78 and 79 have association 1, state $05, and no pickup-response match': (
            buildings['pyrotech1']['explosive']['state'] == '$05'
            and buildings['pyrotech1']['explosive']['residence'] == [GAEA, 1, 0, 0xB3]
            and buildings['pyrotech2']['explosive']['state'] == '$05'
            and buildings['pyrotech2']['explosive']['residence'] == [GAEA, 1, 0, 0x3B]
            and all(e['slot'] not in (EXPLOSIVE_5, EXPLOSIVE_6) for e in table)
        ),
        'Take sets held ($85), moves 78 to VOID and pushes it onto the Carried Stack': (
            before['body'] == GAEA and before['group'] == 15 and before['cell'] == '$B3'
            and before['explosiveState'] == '$05' and after['explosiveState'] == '$85'
            and after['explosiveResidence'] == [120, 1, 0, 16]
            and before['carriedStack'] == [104, 103, 135]
            and after['carriedStack'] == [EXPLOSIVE_5, 104, 103, 135]
        ),
        'free Take leaves cash $72DE unchanged and response availability $A0': (
            before['cashBcd'] == after['cashBcd'] == late['cashBcd'] == '005100900000'
            and before['pickupResponseAvailability'] == after['pickupResponseAvailability'] == late['pickupResponseAvailability'] == {'24': 160, '28': 160, '115': 160}
        ),
        'PYROTECH SUPPLIES 1 ground door (attachment $250 = 592) admits the player with no keys held': (
            d_out['region'] == 12 and d_out['regionFlags'] == '$C000' and d_out['carriedStack'] == [104, 103, 135]
            and d_throat['region'] == 2 and d_throat['doorway'] == '$250'
            and d_in['region'] == 1 and d_in['regionFlags'] == '$8000' and d_in['doorway'] == '$250'
            and d_in['structure'] == 141 and d_in['keyStates'] == {'31': '$05', '32': '$05'}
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
    evidence = ROOT / 'runs' / 'g-land-evidence'
    route = json.loads((evidence / 'route.json').read_text())
    for n in ('g-repro-a', 'g-repro-b'):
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
        'nearest Body is GAEA (offset 32)': land.long(0x6FB2) == GAEA,
        'range float high word 9, the arrival limit for size word 17': land.long(0x6FAE) >> 16 == 9,
        'the guard sees the longitude stored at $5A178 in d0': ERIS.guard_registers(evidence / 'hatari.log')['d0'] == lon,
        'X cell = 4 * (longitude - R) mod 4096': eye_x >> 16 == (4 * (lon - r_high)) % 4096,
        'Z cell = 8 * (latitude - 256) mod 4096': eye_z >> 16 == (8 * (lat - 256)) % 4096,
        'Y = $1800000 after the landing': top.long(0x714A) == 0x1800000,
        'bound to GAEA, aboard (selector 0), group 7': after.word(0x715C) == GAEA and after.word(0x7142) == 0 and after.word(0x6FDE) == LANDING_GROUP,
        'space position reset to the Body centre': [after.slong(0x702A), after.slong(0x702E), after.slong(0x7032)] == [-360000, 64, 240000],
        'sky draw-list pointer $6FAA = $000078CF (DIALIS, DAMOCLES, CRONUS, CYCLOPES)': (
            after.long(0x6FAA) == 0x78CF and sky_list_bytes(after, 0x78CF) == [0, 116, 36, 40]
        ),
        'no encounter request ($6FF48 = 0, $7271 = 0)': after.word(0x6FF48) == 0 and after.byte(0x7271) == 0,
        'encounter block writes nothing ($5A208 = $5A246 capture)': caps['pc-5a208-encounter'].data == after.data,
        'GAEA turns 690 a tick': (top.long(ROTATION) - before.long(ROTATION)) == 690 * (top.long(0x53094) - before.long(0x53094)),
        'no ground contact in the 300 frames after the landing': max(s['contact'] for f, s in track.items() if int(f) >= LANDING_FRAME) == 0,
        'KEY181 still held': after.byte(0x66F2) == 0x84,
    }
    repro = {}
    for n in ('g-repro-a', 'g-repro-b'):
        for f in (LANDING_FRAME - 1, LANDING_FRAME):
            r = Ram.load(ROOT / 'runs' / n / f'f{f}.ram')
            e = caps[f'f{f}']
            differing = [x for x in range(0x1000, 0x7FF00) if r.data[x] != e.data[x] and x not in (0x3ADB, 0x4145)]
            repro[f'{n}/f{f}'] = {
                'ramSha256': r.sha256, 'tick': r.long(0x53094), 'gaeaRotation': f'${r.long(ROTATION):08X}',
                'eye': [f'${r.long(0x7146):08X}', f'${r.long(0x714E):08X}'], 'frame': r.word(0x7180),
                'rawBytesDifferingFromEvidence': sum(1 for x in range(len(r.data)) if r.data[x] != e.data[x]),
                'gameBytesDifferingFromEvidence': len(differing),
                'differingByOwner': classify(differing),
            }
    frames = sorted(map(int, track))
    landing = {
        'evidenceRun': str(evidence.relative_to(REPOSITORY)),
        'captures': {n: c.sha256 for n, c in caps.items()},
        'atLandingEntry': {**ERIS.landing_fields(land), 'gaeaRotation': f'${land.long(ROTATION):08X}'},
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
    census = {g: Ram.load(CENSUS / f'group-{g:02d}.ram') for g in GROUPS}
    body_record = body_records(m, d, after)
    assertions['terminator $7052 = $0160 differs from Damocles gaea $79BE = $0246'] = (
        body_record['terminator']['mercenaryIII']['value'] == '$0160'
        and body_record['terminator']['damocles']['value'] == '$0246'
        and body_record['terminator']['same'] is False
    )
    return {
        'issue': 1152,
        'kind': 'dion-gaea-manual-body-landing',
        'limits': [
            'Debugger-fed original mailboxes ($56726 key, $7056 stick), not physical IKBD',
            'Route inputs are written at the main-loop top $5A41A of a numbered game frame ($7180); only the boot Enter is VBL-timed',
            'Hatari seeds the IKBD clock from the host, so a clock byte or tick can differ between replays; the pose and landing point do not',
            'Hatari 2.6.1 is a Homebrew rebuild, not the pinned build (the #835 deviation)',
            'The EXPLOSIVE 78 Take and PYROTECH SUPPLIES 1 door runs stand the player on GAEA through the game object-destination path '
            '(interior_scenes.destination_commands and scene.pose_pokes), as #1084, #1110 and #1134 did; Take and walk stick are ordinary VBL-timed inputs',
        ],
        'pins': {
            'programSha256': '4e8b74122910bcaa109b944eebb6f0ec18fdeb1175c34eea3c932d0e1b18b62c',
            'tosSha256': '154803e3ff4851f3dc358b91b16d6b6110d187a81d8132ecb665af49878939d5',
            'hatariPinnedSha256': '05723606c75a1f0642395974abdce2cbbe48b0a09a747f65cdfca7ef9201e11a',
            'hatariUsedSha256': route['hatariSha256'],
            'probe': {f: ERIS.sha((ROOT / 'probe' / f).read_bytes()) for f in PROBE_FILES},
            'censusSha256': {str(g): census[g].sha256 for g in GROUPS},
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
        'bodyRecord': body_record,
        'workspaces': workspaces_info(m, d, census),
        'explosives': explosives_and_doors(m, d, census[15]),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    ledger = build()
    for name in ('landing', 'crossing', 'workspaces', 'explosives'):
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

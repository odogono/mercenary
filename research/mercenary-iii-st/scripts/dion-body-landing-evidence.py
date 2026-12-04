#!/usr/bin/env python3
"""Write or check the portable ledger for the manual Body Landing on DION, its three islands
(BIRMINGHAM ISLAND, DION NORTH, DION EAST), Location Triggers, Trading Post purchases
(EXPLOSIVEs 81 & 75, JULES TROPHY 129), VERDANT PARTY HQ (TRANSPORTER a 72), and group 27
mine sites (#1161).

The runs are Restricted Material under `restricted/mercenary-iii-1161/` in the main checkout:
the probe that drove Hatari (`probe/`), the evidence run (`runs/d-land-evidence/`), two repeat
replays (`runs/d-repro-a/`, `runs/d-repro-b/`), the crossing trace (`runs/d-cross/`), and the
Trading Post / door witnesses (`runs/trading/`). This script reads those captures, checks their
hashes, decodes the fields the report cites and writes `dion-body-landing-evidence.json` beside
the lab README. `--check` regenerates the ledger in memory and fails if it differs from the
tracked one. It does not run Hatari, and it copies no code, RAM or screen into the ledger: only
inputs, hashes and decoded numbers.

It reuses `m3lab.body_records` and the field readers of #1065's ERIS ledger,
`eris-body-landing-evidence.py`.

    python3 research/mercenary-iii-st/scripts/dion-body-landing-evidence.py [--check]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

LAB = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB))
from m3lab import census_locations, head, scripts, snapshot_owners, tourcraft_export, world  # noqa: E402
from m3lab.body_records import D_IMAGE, M_IMAGE, compare_body_records, sky_list_bytes  # noqa: E402
from m3lab.ram import Ram  # noqa: E402

_spec = importlib.util.spec_from_file_location('eris_ledger', Path(__file__).with_name('eris-body-landing-evidence.py'))
ERIS = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ERIS)

REPOSITORY = LAB.parents[1]
ROOT = REPOSITORY / 'restricted' / 'mercenary-iii-1161'
LEDGER = LAB / 'dion-body-landing-evidence.json'
CENSUS = REPOSITORY / 'restricted' / 'mercenary-iii-647' / 'runs' / 'location-census-334983y7' / 'all-groups'
DAMOCLES_ARRIVAL_POSES = REPOSITORY / 'payload' / 'damocles' / 'arrival-poses.json'

DION = 16
GROUPS = (2, 27, 28)
LANDING_GROUP = 2
ERIS_LANDING_FRAME = 1043
LANDING_FRAME = 1951
ROTATION = 0x575A + DION  # Body Rotation accumulators, by table offset
EXPLOSIVE_1 = 81
EXPLOSIVE_2 = 75
JULES_TROPHY = 129
TRANSPORTER_A = 72
M3_RATE_TABLE = 0x20C84
DAMOCLES_RATE_TABLE = 0x239C0
RATE_TABLE_LEN = 52
PROBE_FILES = ('d_route.json', 'd_evidence.py', 'd_repro.py', 'd_cross.py', 'd_trading.py')
CAPTURES = ('pc-5a15e-landing', 'pc-4ef3c-rotation', 'pc-5a178-point', 'pc-5a1e6-posecopy',
            'pc-5a208-encounter', 'pc-5a246-after', f'f{LANDING_FRAME - 1}', f'f{LANDING_FRAME}')


def body_records(m: Ram, d: Ram, after: Ram) -> dict:
    record = compare_body_records(DION, m, d, include_sky_draw_list=True)
    poses = json.loads(DAMOCLES_ARRIVAL_POSES.read_text())['poses']
    d_23 = next(p for p in poses if p['id'] == 'dion-2-3')
    d_tr = next(p for p in poses if p['id'] == 'dion-transporter')
    m_term = after.word(0x7052)
    d_term = d_23['subStellarLongitude']
    record['terminator'] = {
        'mercenaryIII': {'address': '$07052', 'source': 'pc-5a246-after', 'value': f'${m_term:04X}', 'decimal': m_term},
        'damocles': {
            'address': '$079BE',
            'sources': [
                {'id': 'dion-2-3', 'ramSha256': d_23['evidence']['ramSha256'],
                 'value': f'${d_23["subStellarLongitude"]:04X}', 'decimal': d_23['subStellarLongitude']},
                {'id': 'dion-transporter', 'ramSha256': d_tr['evidence']['ramSha256'],
                 'value': f'${d_tr["subStellarLongitude"]:04X}', 'decimal': d_tr['subStellarLongitude']},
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
    """All three DION groups (2, 27, 28): census pins, services, Location Trigger tables & script
    opcode/hostility check, and Damocles cell-diff summaries."""
    residents = [s for s in range(256) if m.byte(0x681C + 4 * s) == DION]
    svcs_by_group = {
        g['group']: g
        for g in tourcraft_export.island_services({'scope': {'workspaceGroups': list(GROUPS)}}, m)['groups']
    }
    diff_note_path = ROOT / 'notes' / 'dion-cells-diff.json'
    trig_note_path = ROOT / 'notes' / 'dion-location-triggers.json'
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
                'passengers': [
                    {
                        'slot': p['slot'],
                        'cell': f'${p["cell"]:02X}',
                        'zone': p['zone'],
                        'fare': p['fare'],
                        'message': p['message'],
                        'source': p['source'],
                        'poseSource': p['poseSource'],
                    }
                    for p in sv['passengers']
                ],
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
    g2, g27, g28 = groups_out['2'], groups_out['27'], groups_out['28']
    out['assertions'] = {
        'group 2 (BIRMINGHAM ISLAND) holds 142 placements, 2 passenger rows, 9 buses, 0 taxis': (
            g2['placements'] == 142 and len(g2['services']['passengers']) == 2
            and g2['services']['buses'] == 9 and g2['services']['taxis'] == 0
        ),
        'group 27 (DION NORTH) holds 25 placements, 1 passenger row, 1 bus, 0 taxis': (
            g27['placements'] == 25 and len(g27['services']['passengers']) == 1
            and g27['services']['buses'] == 1 and g27['services']['taxis'] == 0
        ),
        'group 28 (DION EAST) holds 25 placements, 1 passenger row, 1 bus, 0 taxis': (
            g28['placements'] == 25 and len(g28['services']['passengers']) == 1
            and g28['services']['buses'] == 1 and g28['services']['taxis'] == 0
        ),
        'all three static streams match their built $4CF0 workspaces': all(
            groups_out[str(g)]['m3StaticEqualsBuilder'] is True for g in GROUPS
        ),
        'DION holds 45 residents': len(residents) == 45,
        'trigger tables match (group 2: 6 rows, group 27: 0 rows, group 28: 1 row)': (
            g2['triggers']['rows'] == 6 and g27['triggers']['rows'] == 0 and g28['triggers']['rows'] == 1
        ),
        'scripts 114, 151, 152, 156 are non-hostile; scripts 142 and 143 request hostile encounters (24 and 20)': (
            all(trigger_scripts[str(s)]['hostile'] is False for s in (114, 151, 152, 156))
            and trigger_scripts['142']['hostile'] is True
            and trigger_scripts['142']['encounterRequests'][0]['programme'] == 24
            and trigger_scripts['143']['hostile'] is True
            and trigger_scripts['143']['encounterRequests'][0]['programme'] == 20
        ),
    }
    return out


def run_dir(parent: Path, prefix: str) -> Path:
    found = sorted(parent.glob(f'{prefix}-*'))
    if len(found) != 1:
        raise SystemExit(f'expected one {prefix} run in {parent}, found {len(found)}')
    return found[0]


def crossing() -> dict:
    """The whole crossing from ERIS, traced at every loop top (`runs/d-cross`), with full RAM
    every 100 frames for the encounter request."""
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
        samples.append({'frame': int(ram.stem[1:]), 'ramSha256': r.sha256,
                        'encounterRequest': f'${r.word(0x6FF48):04X}',
                        'encounterBits7271': f'${r.byte(0x7271):02X}',
                        'hold': r.word(0x71A2), 'nearest': r.long(0x6FB6)})
    out = {
        'run': str(run.relative_to(REPOSITORY)), 'traceSha256': ERIS.sha((run / 'track.json').read_bytes()),
        'frames': [frames[0], frames[-1]], 'holdFrames': [holds[0], holds[-1]],
        'holdAtLeaving': track[str(holds[0])]['hold'], 'nearest': nearest, 'samples': samples,
    }
    space_flight = [n for n in nearest if holds[0] <= n['frame'] < nearest[-1]['frame']]
    out['assertions'] = {
        'leaving ERIS arms the 50-scan arrival hold, which runs out': out['holdAtLeaving'] == 50 and holds[-1] - holds[0] == 49,
        'no encounter request at any sample': all(x['encounterRequest'] == '$0000' and x['encounterBits7271'] == '$00' for x in samples),
        'no arrival before DION, no playback': {track[str(f)]['arrival'] for f in frames} == {0} and {track[str(f)]['playback'] for f in frames} == {0},
        'the scan clears CLOTHO (24), LACHESIS (28) and ATROPOS (20) with no intervening Body Entry and locks on DION (16)': (
            all(n['selector'] == 2 for n in space_flight)
            and 24 in {n['nearest'] for n in space_flight}
            and 28 in {n['nearest'] for n in space_flight}
            and 20 not in {n['nearest'] for n in space_flight}
            and [(n['selector'], n['nearest']) for n in nearest[-2:]] == [(2, DION), (0, DION)]
        ),
    }
    return out


def trading_and_buildings(m: Ram, d: Ram, census: dict[int, Ram]) -> dict:
    """Static verification of the three Chapter 8 Trading Posts (2:E9, 27:25, 27:52),
    VERDANT PARTY HQ (2:E3, TRANSPORTER a 72 Floor 2), Trading Post rate table ($20C84),
    and group 27 mine sites, plus live witnesses for all three purchases and 2:E9's keyless door."""
    trading_root = ROOT / 'runs' / 'trading'
    diff_notes = json.loads((ROOT / 'notes' / 'dion-cells-diff.json').read_text())

    # Trading Post rate table ($20C84..$20CB8 vs Damocles $239C0..$239F4)
    m_rates = m.bytes(M3_RATE_TABLE, M3_RATE_TABLE + RATE_TABLE_LEN)
    d_rates = d.bytes(DAMOCLES_RATE_TABLE, DAMOCLES_RATE_TABLE + RATE_TABLE_LEN)
    rate_table = {
        'mercenaryIIIRange': [f'${M3_RATE_TABLE:05X}', f'${M3_RATE_TABLE + RATE_TABLE_LEN:05X}'],
        'damoclesRange': [f'${DAMOCLES_RATE_TABLE:05X}', f'${DAMOCLES_RATE_TABLE + RATE_TABLE_LEN:05X}'],
        'sha256': ERIS.sha(m_rates),
        'damoclesIdentical': m_rates == d_rates,
        'chapter8Rates': {
            f'${sel:02X}': {'sell': m.byte(M3_RATE_TABLE + (sel - 0x20)),
                            'buy': m.byte(M3_RATE_TABLE + (sel - 0x20) + 1)}
            for sel in (0x24, 0x26, 0x48)
        },
    }

    # Resolve each Damocles cell independently from Damocles's own workspace and slice each
    # building's own provenance.range. Derive Trading Post Base Prices from `m3lab.head.pawn_prices`
    # and rates from `$20C84 + (cell.key - $20)` rather than emitting literals.
    pawn_rows = head.pawn_prices(m)['prices']
    base_price_by_slot = {
        slot: (int(row['digits']), row['provenance'])
        for row in pawn_rows
        for slot in row['entries']
    }
    buildings = {}
    specs = (
        ('bilsFarmMachinery', 2, 0xE9, EXPLOSIVE_1, True),
        ('companyStoreExp75', 27, 0x25, EXPLOSIVE_2, True),
        ('companyStoreJules129', 27, 0x52, JULES_TROPHY, True),
        ('verdantPartyHq', 2, 0xE3, TRANSPORTER_A, False),
    )
    for label, g, cell, slot, is_trading_post in specs:
        gr = census[g]
        ce = world.cell_entry(gr, cell)
        g_diff = {c['raw']: c for c in diff_notes[str(g)]['cells']}
        d_ce = g_diff[cell]['damocles']
        m_rs = world.resolve_structure(m, ce['slot'])
        d_rs = world.resolve_structure(d, d_ce['slot'])
        st = world.decode_structure(m, m_rs['record'], m_rs['scale'])
        m_lo, m_hi = (int(x[1:], 16) for x in st['provenance']['range'])
        d_st = world.decode_structure(d, d_rs['record'], d_rs['scale'])
        d_lo, d_hi = (int(x[1:], 16) for x in d_st['provenance']['range'])
        m_rec_bytes = m.bytes(m_lo, m_hi)
        d_rec_bytes = d.bytes(d_lo, d_hi)
        entry = {
            'group': g,
            'cell': f'${cell:02X}',
            'alias': ce['slot'],
            'keyByte': ce['key'],
            'keyByteHex': f'${ce["key"]:02X}',
            'dx': ce['dx'],
            'dz': ce['dz'],
            'scale': m_rs['scale'],
            'record': f'${m_rs["record"]:05X}',
            'recordRange': st['provenance']['range'],
            'recordSha256': ERIS.sha(m_rec_bytes),
            'floors': census_locations.structure_floors(m, ce['slot']),
            'damoclesAlias': d_ce['slot'],
            'damoclesKeyByte': d_ce['key'],
            'damoclesRecord': f'${d_rs["record"]:05X}',
            'damoclesRecordRange': d_st['provenance']['range'],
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
            'resident': {
                'slot': slot,
                'slotHex': f'${slot:02X}',
                'state': f'${m.byte(0x641E + 4 * slot):02X}',
                'residence': list(m.bytes(0x681C + 4 * slot, 0x6820 + 4 * slot)),
                'position': [m.slong(0x581C + 4 * slot), m.slong(0x5C1C + 4 * slot), m.slong(0x601C + 4 * slot)],
            },
        }
        if is_trading_post:
            base_p, base_prov = base_price_by_slot[slot]
            sell_r = m.byte(M3_RATE_TABLE + (ce['key'] - 0x20))
            buy_r = m.byte(M3_RATE_TABLE + (ce['key'] - 0x20) + 1)
            entry['pricing'] = {
                'basePriceHundredths': base_p,
                'basePriceProvenance': base_prov,
                'buyRate': buy_r,
                'sellRate': sell_r,
                'purchasePriceHundredths': base_p * buy_r,
            }
        buildings[label] = entry

    def buy_witness(prefix: str, slot: int) -> dict:
        run = run_dir(trading_root, prefix)
        plan = json.loads((run / 'plan.json').read_text())
        caps = {}
        for v in ('v6650', 'v6800', 'v7400', 'v8000'):
            r = Ram.load(run / f'{v}.ram')
            caps[v] = {
                'ramSha256': r.sha256, 'frame': r.word(0x7180), 'body': r.word(0x715C), 'group': r.word(0x6FDE),
                'cell': f'${r.word(0x71F4):02X}', 'floor': r.word(0x7158),
                'buyRate6FF0': r.word(0x6FF0), 'sellRate6FF2': r.word(0x6FF2),
                'state': f'${r.byte(0x641E + 4 * slot):02X}',
                'residence': list(r.bytes(0x681C + 4 * slot, 0x6820 + 4 * slot)),
                'carriedStack': snapshot_owners.observe(r)['carriedStack'],
                'cashBcd': r.bytes(0x72DE, 0x72E4).hex(),
                'scriptPc': f'${r.long(0x6EDA):05X}',
                'pickupResponseAvailability': {str(s): r.byte(0x7352 + s) for s in (24, 28, 115)},
            }
        return {'run': str(run.relative_to(REPOSITORY)), 'inputs': plan['inputs'], 'captures': caps}

    buy81 = buy_witness('buy-explosive-81', EXPLOSIVE_1)
    buy75 = buy_witness('buy-explosive-75', EXPLOSIVE_2)
    buy129 = buy_witness('buy-jules-129', JULES_TROPHY)

    door_run = run_dir(trading_root, 'trading-post-door')
    door_plan = json.loads((door_run / 'plan.json').read_text())
    door_caps = {}
    for f in sorted(door_run.glob('v*.ram'), key=lambda p: int(p.stem[1:])):
        r = Ram.load(f)
        door_caps[f.stem] = {
            'ramSha256': r.sha256, 'frame': r.word(0x7180), 'body': r.word(0x715C), 'group': r.word(0x6FDE),
            'cell': f'${r.word(0x71F4):02X}', 'floor': r.word(0x7158), 'structure': r.word(0x7188),
            'region': r.word(0x7194), 'regionFlags': f'${r.word(0x71CC):04X}',
            'doorway': f'${r.word(0x717E):03X}',
            'local': [r.long(0x7146) - 213743474, r.long(0x714E) - 87064276],
            'keyStates': {'31': f'${r.byte(0x641E + 4 * 31):02X}', '32': f'${r.byte(0x641E + 4 * 32):02X}'},
            'carriedStack': snapshot_owners.observe(r)['carriedStack'],
        }

    # Pickup-response table at $555EE, reading the zero-word terminator (including both zero bytes)
    table, q = [], 0x555EE
    while m.word(q):
        table.append({'script': m.byte(q), 'slot': m.byte(q + 1)})
        q += 2

    # Group 27 mine sites summary for Chapters 9-10
    mine_sites = []
    for idx, cell in enumerate((0x34, 0x53, 0x62, 0x45, 0x46, 0x26), start=1):
        ce = world.cell_entry(census[27], cell)
        rs = world.resolve_structure(m, ce['slot'])
        mine_sites.append({
            'site': idx, 'cell': f'${cell:02X}', 'coord': f'{ce["x"]:02d}-{ce["z"]:02d}',
            'alias': ce['slot'], 'scale': rs['scale'], 'record': f'${rs["record"]:05X}',
        })

    out = {
        'pickupResponseTable': {'range': ['$555EE', f'${q + 2:05X}'], 'sha256': ERIS.sha(m.bytes(0x555EE, q + 2)),
                                'entries': table},
        'rateTable': rate_table,
        'buildings': buildings,
        'purchases': {
            'explosive81': buy81,
            'explosive75': buy75,
            'jules129': buy129,
        },
        'door': {'run': str(door_run.relative_to(REPOSITORY)), 'inputs': door_plan['inputs'],
                 'captures': door_caps},
        'group27MineSites': mine_sites,
    }
    d_out, d_in = door_caps['v6590'], door_caps['v6700']
    out['assertions'] = {
        'Trading Post rate table $20C84..$20CB8 matches Damocles $239C0..$239F4 byte-for-byte': (
            rate_table['damoclesIdentical'] is True
            and rate_table['chapter8Rates'] == {
                '$24': {'sell': 3, 'buy': 12},
                '$26': {'sell': 3, 'buy': 15},
                '$48': {'sell': 15, 'buy': 25},
            }
        ),
        'all three Chapter 8 Trading Posts use keyless structure-013D42 (alias 182 -> slot 82); 2:E9 matches Damocles while 27:25 & 27:52 differ': (
            all(
                buildings[k]['record'] == '$13D42'
                and all(a['key'] is None for a in buildings[k]['doorAttachments'])
                for k in ('bilsFarmMachinery', 'companyStoreExp75', 'companyStoreJules129')
            )
            and buildings['bilsFarmMachinery']['damoclesGeometryIdentical'] is True
            and buildings['companyStoreExp75']['damoclesGeometryIdentical'] is False
            and buildings['companyStoreJules129']['damoclesGeometryIdentical'] is False
        ),
        'VERDANT PARTY HQ (2:E3) matches Damocles $12B7A and holds Heavy TRANSPORTER a (72) on Floor 2': (
            buildings['verdantPartyHq']['record'] == '$11504'
            and buildings['verdantPartyHq']['damoclesGeometryIdentical'] is True
            and buildings['verdantPartyHq']['resident']['state'] == '$20'
            and buildings['verdantPartyHq']['resident']['residence'] == [DION, 4, 2, 0xE3]
        ),
        'EXPLOSIVE 81, EXPLOSIVE 75 and JULES TROPHY 129 have assoc 9, state $05 and no pickup-response match': (
            buildings['bilsFarmMachinery']['resident']['state'] == '$05'
            and buildings['bilsFarmMachinery']['resident']['residence'] == [DION, 9, 0, 0xE9]
            and buildings['companyStoreExp75']['resident']['state'] == '$05'
            and buildings['companyStoreExp75']['resident']['residence'] == [DION, 9, 0, 0x25]
            and buildings['companyStoreJules129']['resident']['state'] == '$05'
            and buildings['companyStoreJules129']['resident']['residence'] == [DION, 9, 0, 0x52]
            and all(e['slot'] not in (EXPLOSIVE_1, EXPLOSIVE_2, JULES_TROPHY) for e in table)
        ),
        'live purchase of EXPLOSIVE 81 at 2:E9 debits 5,625.00 (rate 25) and leaves pickup-response $A0': (
            buy81['captures']['v6650']['buyRate6FF0'] == 25
            and buy81['captures']['v6650']['sellRate6FF2'] == 15
            and buy81['captures']['v6650']['cashBcd'] == '005100900000'
            and buy81['captures']['v6800']['cashBcd'] == '005100337500'
            and buy81['captures']['v6800']['state'] == '$85'
            and buy81['captures']['v6800']['residence'] == [120, 1, 0, 16]
            and buy81['captures']['v6800']['carriedStack'] == [EXPLOSIVE_1, 104, 103, 135]
            and buy81['captures']['v8000']['pickupResponseAvailability'] == {'24': 160, '28': 160, '115': 160}
        ),
        'live purchase of EXPLOSIVE 75 at 27:25 debits 2,700.00 (rate 12) and leaves pickup-response $A0': (
            buy75['captures']['v6650']['buyRate6FF0'] == 12
            and buy75['captures']['v6650']['sellRate6FF2'] == 3
            and buy75['captures']['v6650']['cashBcd'] == '005100900000'
            and buy75['captures']['v6800']['cashBcd'] == '005100630000'
            and buy75['captures']['v6800']['state'] == '$85'
            and buy75['captures']['v6800']['residence'] == [120, 1, 0, 16]
            and buy75['captures']['v6800']['carriedStack'] == [EXPLOSIVE_2, 104, 103, 135]
            and buy75['captures']['v8000']['pickupResponseAvailability'] == {'24': 160, '28': 160, '115': 160}
        ),
        'live purchase of JULES TROPHY 129 at 27:52 debits 37,500.00 (rate 15) and leaves pickup-response $A0': (
            buy129['captures']['v6650']['buyRate6FF0'] == 15
            and buy129['captures']['v6650']['sellRate6FF2'] == 3
            and buy129['captures']['v6650']['cashBcd'] == '005100900000'
            and buy129['captures']['v6800']['cashBcd'] == '005097150000'
            and buy129['captures']['v6800']['state'] == '$85'
            and buy129['captures']['v6800']['residence'] == [120, 1, 0, 16]
            and buy129['captures']['v6800']['carriedStack'] == [JULES_TROPHY, 104, 103, 135]
            and buy129['captures']['v8000']['pickupResponseAvailability'] == {'24': 160, '28': 160, '115': 160}
        ),
        'derived Trading Post pricing matches live $6FF0/$6FF2 rates and BCD cash debits': all(
            buildings[label]['pricing']['buyRate'] == buy['captures']['v6650']['buyRate6FF0']
            and buildings[label]['pricing']['sellRate'] == buy['captures']['v6650']['sellRate6FF2']
            and buildings[label]['pricing']['purchasePriceHundredths'] == (
                int(buy['captures']['v6650']['cashBcd']) - int(buy['captures']['v6800']['cashBcd'])
            )
            for label, buy in (
                ('bilsFarmMachinery', buy81),
                ('companyStoreExp75', buy75),
                ('companyStoreJules129', buy129),
            )
        ),
        'BIL FARM MACHINERY (2:E9, keyByte 72) ground door (attachment $254 = 596) admits the player with no keys held': (
            d_out['region'] == 17 and d_out['regionFlags'] == '$C000' and d_out['carriedStack'] == [104, 103, 135]
            and d_in['region'] == 2 and d_in['regionFlags'] == '$8000' and d_in['doorway'] == '$254'
            and d_in['structure'] == 82 and d_in['keyStates'] == {'31': '$05', '32': '$05'}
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
        'nearest Body is DION (offset 16)': land.long(0x6FB2) == DION,
        'range float high word 9, the arrival limit for size word 17': land.long(0x6FAE) >> 16 == 9,
        'the guard sees the longitude stored at $5A178 in d0': ERIS.guard_registers(evidence / 'hatari.log')['d0'] == lon,
        'X cell = 4 * (longitude - R) mod 4096': eye_x >> 16 == (4 * (lon - r_high)) % 4096,
        'Z cell = 8 * (latitude - 256) mod 4096': eye_z >> 16 == (8 * (lat - 256)) % 4096,
        'Y = $1800000 after the landing': top.long(0x714A) == 0x1800000,
        'bound to DION, aboard (selector 0), group 2': after.word(0x715C) == DION and after.word(0x7142) == 0 and after.word(0x6FDE) == LANDING_GROUP,
        'space position reset to the Body centre': [after.slong(0x702A), after.slong(0x702E), after.slong(0x7032)] == [72000, 64, -300000],
        'sky draw-list pointer $6FAA = $000078B7 (DIALIS, DAMOCLES, LACHESIS, CLOTHO, ATROPOS)': (
            after.long(0x6FAA) == 0x78B7 and sky_list_bytes(after, 0x78B7) == [0, 116, 28, 24, 20]
        ),
        'no encounter request ($6FF48 = 0, $7271 = 0)': after.word(0x6FF48) == 0 and after.byte(0x7271) == 0,
        'encounter block writes nothing ($5A208 = $5A246 capture)': caps['pc-5a208-encounter'].data == after.data,
        'DION turns 2,302 a tick': (top.long(ROTATION) - before.long(ROTATION)) == 2302 * (top.long(0x53094) - before.long(0x53094)),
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
                'ramSha256': r.sha256, 'tick': r.long(0x53094), 'dionRotation': f'${r.long(ROTATION):08X}',
                'eye': [f'${r.long(0x7146):08X}', f'${r.long(0x714E):08X}'], 'frame': r.word(0x7180),
                'rawBytesDifferingFromEvidence': sum(1 for x in range(len(r.data)) if r.data[x] != e.data[x]),
                'gameBytesDifferingFromEvidence': len(differing),
                'differingByOwner': classify(differing),
            }
    frames = sorted(map(int, track))
    landing = {
        'evidenceRun': str(evidence.relative_to(REPOSITORY)),
        'captures': {n: c.sha256 for n, c in caps.items()},
        'atLandingEntry': {**ERIS.landing_fields(land), 'dionRotation': f'${land.long(ROTATION):08X}'},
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
    assertions['terminator $7052 = $03DA differs from Damocles dion $79BE = $00DA'] = (
        body_record['terminator']['mercenaryIII']['value'] == '$03DA'
        and body_record['terminator']['damocles']['value'] == '$00DA'
        and body_record['terminator']['same'] is False
    )
    return {
        'issue': 1161,
        'kind': 'dion-dion-manual-body-landing',
        'limits': [
            'Debugger-fed original mailboxes ($56726 key, $7056 stick), not physical IKBD',
            'Route inputs are written at the main-loop top $5A41A of a numbered game frame ($7180); only the boot Enter is VBL-timed',
            'Hatari seeds the IKBD clock from the host, so a clock byte or tick can differ between replays; the pose and landing point do not',
            'Hatari 2.6.1 is a Homebrew rebuild, not the pinned build (the #835 deviation)',
            'The three Trading Post Purchase runs and 2:E9 door run stand the player on DION through the game object-destination path '
            '(interior_scenes.destination_commands and scene.pose_pokes), as #1084, #1110, #1134 and #1152 did; Take and walk stick are ordinary VBL-timed inputs',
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
        'trading': trading_and_buildings(m, d, census),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    ledger = build()
    for name in ('landing', 'crossing', 'workspaces', 'trading'):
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

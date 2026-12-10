"""The reviewed selection is the only dependency between Catalogue and play."""
import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from m3lab.tourcraft_export import (select_catalogue, digest, content_identity, legacy_document, pickup_scripts,
                                   floor_tables, admit_bodies, body_records, admit_tokens, sky_draw_list,
                                   admit_sky, passenger_rows, service_list, island_services, driver_records,
                                   location_triggers, location_trigger_scripts, KEYMAP,
                                   ADMITTED_ENCOUNTER_PROGRAMMES, BALLOT_SCRIPTS, ENDGAME_SCRIPTS,
                                   LOCATION_TRIGGER_HANDLER_PINS,
                                   build_export, script_graph, static_strings, tourcraft_flight,
                                   TOURCRAFT_FLIGHTS)

from m3lab.geometry import resolve_structure
from m3lab.ram import Ram, RAM_SIZE
from m3lab.scripts import BASE, ENTRY_TABLE

ROOT = Path(__file__).resolve().parents[3]


class TourcraftExportTests(unittest.TestCase):
    @staticmethod
    def load(key):
        return json.loads((ROOT / f'payload/dion/catalogue/geometry/{key}.json').read_text())

    @classmethod
    def setUpClass(cls):
        cls.spec = json.loads((ROOT / 'research/mercenary-iii-st/tourcraft-promotion-manifest.json').read_text())
        cls.catalogue = json.loads((ROOT / 'payload/dion/catalogue/catalogue.json').read_text())
        cls.support = json.loads((ROOT / 'payload/dion/catalogue/render-support.json').read_text())
        cls.reviewed = copy.deepcopy(cls.spec)
        admit_bodies(cls.spec, cls.catalogue, cls.support, cls.load)
        floor_tables(cls.spec, cls.catalogue, cls.support, cls.load)
        cls.geometry = {g['id']: json.loads((ROOT / f"payload/dion/catalogue/geometry/{g['id']}.json").read_text())
                        for g in cls.spec['geometry']}

    def test_pickup_graph_keeps_both_branches_calls_and_repeating_timed_edges(self):
        data = bytearray(RAM_SIZE)
        def put(at, value):
            data[at:at+len(value)] = value
        for script, offset in ((28, 0x100), (115, 0x120), (24, 0x140)):
            put(ENTRY_TABLE + 2*script, offset.to_bytes(2, 'big'))
        # CHILD has an inverted branch with both return successors.
        put(BASE + 0x100, bytes([0x92, 10, 1, 0x60, 5]))
        put(BASE + 0x160, bytes([5]))
        # PCB's timed continuation points to itself; ORE calls CHILD's target.
        put(BASE + 0x120, bytes([0x26, 0x0B, 0xB8, 1, 0x20, 5]))
        put(BASE + 0x140, bytes([4, 1, 0x60, 5]))
        put(0x75C01, bytes([5]))
        routine = pickup_scripts(Ram(bytes(data)), {})
        sites = {i['address']: i for i in routine['instructions']}
        self.assertEqual(len(sites), 8)
        self.assertEqual(sites[f'${BASE+0x100:05X}']['branch'], {'invert': True, 'call': False})
        self.assertIn(f'${BASE+0x104:05X}', sites)
        self.assertIn(f'${BASE+0x160:05X}', sites)
        self.assertIn(f'${BASE+0x125:05X}', sites)
        put(BASE + 0x140, bytes([0x2C]))
        with self.assertRaisesRegex(ValueError, 'unknown instruction'):
            pickup_scripts(Ram(bytes(data)), {})

    def test_exact_reviewed_forms_and_complete_workspaces(self):
        unchanged = copy.deepcopy(self.catalogue)
        metadata, geometry, support = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        self.assertEqual(len(geometry), 355)
        self.assertEqual(sum(len(g['geometry']['variants']) for g in geometry.values()), 604)
        self.assertEqual(len(metadata['surfaceCells']), 11008)
        self.assertEqual(len(metadata['placements']), 793)
        self.assertEqual(len(support['glyphs']), 385)
        self.assertEqual(len(support['palettes']), 129)
        self.assertNotIn('ledgerSha256', metadata['sources']['catalogue-immutable'])
        self.assertNotIn('catalogueFileSha256', metadata['geometry'][0])
        self.assertNotIn('surfaceYaw', support)
        self.assertEqual(self.catalogue, unchanged)

    def test_every_floor_a_lift_reaches_is_selected(self):
        metadata, geometry, support = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        slot = next(s for s in metadata['structures'] if s['slot'] == 154)
        self.assertEqual([f['floor'] for f in slot['floors']], list(range(10)))
        self.assertEqual([f['baseY'] for f in slot['floors']], [150 * n for n in range(10)])
        self.assertEqual({f['geometry'] for f in slot['floors'][1:]}, {'structure-0116b8'})
        slot14 = next(s for s in metadata['structures'] if s['slot'] == 14)
        self.assertEqual(slot14['floors'][0]['geometrySlot'], 54)
        self.assertEqual({f['geometrySlot'] for f in slot14['floors'][1:10]}, {55})
        self.assertEqual(slot14['floors'][10]['geometrySlot'], 13)
        slot274 = next(s for s in metadata['structures'] if s['slot'] == 274)
        self.assertEqual(slot274['floors'][0]['geometrySlot'], 82)
        for s in metadata['structures']:
            for f in s['floors']:
                self.assertIn(f['variant'], geometry[f['geometry']]['geometry']['variants'])
                self.assertIn(str(f['palette']), support['palettes'])
                self.assertTrue(1 <= f['geometrySlot'] <= 255)
        opening = ROOT / 'restricted/mercenary-iii-708/presentation/exact2/start.ram'
        if opening.is_file():
            ram = Ram.load(opening)
            mismatches = [
                (s['slot'], resolve_structure(ram, s['slot'])['geometrySlot'], s['floors'][0]['geometrySlot'])
                for s in metadata['structures']
                if resolve_structure(ram, s['slot'])['geometrySlot'] != s['floors'][0]['geometrySlot']
            ]
            self.assertEqual(mismatches, [])
        spec = copy.deepcopy(self.spec)
        spec['geometry'] = [g for g in spec['geometry'] if g['id'] != 'structure-0116b8']
        with self.assertRaises(KeyError):
            select_catalogue(spec, self.catalogue, self.geometry, self.support)

    def test_the_body_rule_rebuilds_the_reviewed_metis_and_tolosa_selection(self):
        # METIS and TOLOSA were reviewed record by record (R7); the rule that admits Eris
        # must reproduce them, so the reviewed lists are the rule's fixture (#1066).
        r = self.reviewed
        rows = [body_records(self.catalogue, self.support, self.load, b) for b in ('body-15', 'body-25')]
        self.assertEqual([x['bodyPlacement'] for x in rows], r['bodyPlacements'])
        self.assertEqual([g for x in rows for g in x['groups']], r['groups'])
        self.assertEqual(sorted((p for x in rows for p in x['placements']), key=lambda p: p['id']), r['placements'])
        self.assertEqual(sorted({s['slot']: s for x in rows for s in x['structures']}.values(),
                                key=lambda s: s['slot']), r['structures'])
        self.assertEqual([c for x in rows for c in x['surfaceCells']], r['surfaceCells'])
        self.assertEqual([x['bodySupport'] for x in rows], r['renderSupportSelection']['bodySupportRecords'])
        self.assertEqual([g for x in rows for g in x['groupSupport']], r['renderSupportSelection']['groupSupportRecords'])
        self.assertEqual(sorted({i for x in rows for i in x['palettes']}),
                         [p['index'] for p in r['renderSupportSelection']['palettes']])
        reviewed = {g['id']: g for g in r['geometry']}
        for x in rows:
            for key, g in x['geometry'].items():
                if not g['variants']:
                    # A selected piece only overridden cells name: R7 served it forms anyway.
                    self.assertIn(key, reviewed)
                    continue
                for field in ('catalogueRecordSha256', 'disposition', 'family', 'record', 'source'):
                    self.assertEqual(g[field], reviewed[key][field], f'{key}.{field}')
                # Reviewed grounds 01b256 and 01c2b0 also carry forms no cell draws.
                self.assertLessEqual(set(g['variants']), set(reviewed[key]['variants']), key)
                self.assertLessEqual(set(g['selectionReasons']), set(reviewed[key]['selectionReasons']), key)

    def test_eris_is_admitted_whole(self):
        eris = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-11')
        self.assertEqual((eris['name'], eris['offset']), ('ERIS', 44))
        groups = [i['group'] for i in eris['islands']]
        self.assertEqual(sorted(groups), [16, 17, 18, 20, 21])
        self.assertEqual(self.spec['scope']['workspaceGroups'], [0, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 50, 51, 52, 53, 54, 55, 56])
        self.assertEqual(sorted(p['group'] for p in self.spec['workspaceSourcePins']), [0, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 50, 51, 52, 53, 54, 55, 56])
        self.assertEqual(sum(c['group'] in groups for c in self.spec['surfaceCells']), 1280)
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-11']
        self.assertEqual(len(placements), 221)
        # Capital City numbers structure slots past 255.
        self.assertIn(274, {p['slot'] for p in placements})
        selected = {g['id']: g for g in self.spec['geometry']}
        for c in self.spec['surfaceCells']:
            form = f"transform={c['transform']}"
            self.assertIn(form, selected[c['ground']]['variants'])
            self.assertIn(c['selected'], selected)
            if 'override' not in c:
                self.assertEqual(c['selected'], c['ground'])

    def test_overridden_selected_piece_needs_no_form_its_cell_never_draws(self):
        # Velos City cell $63 overrides class 59's ground; that piece has no transform-7 form.
        cell = next(c for c in self.spec['surfaceCells'] if c['group'] == 17 and c['cell'] == 99)
        self.assertEqual((cell['selected'], cell['transform']), ('ground-01c2b0', 7))
        self.assertIn('override', cell)
        self.assertNotIn('transform=7', self.load('ground-01c2b0')['geometry']['variants'])

    def test_body_admission_refuses_a_mismatched_or_repeated_body(self):
        spec = copy.deepcopy(self.reviewed)
        spec['bodyAdmissions'][0]['offset'] = 48
        with self.assertRaisesRegex(ValueError, 'body-11.offset'):
            admit_bodies(spec, self.catalogue, self.support, self.load)
        spec = copy.deepcopy(self.reviewed)
        spec['bodyAdmissions'][0]['workspaceSourcePins'].pop()
        with self.assertRaisesRegex(ValueError, 'workspaceSourcePins'):
            admit_bodies(spec, self.catalogue, self.support, self.load)
        spec = copy.deepcopy(self.reviewed)
        spec['bodyAdmissions'][0]['body'] = 'body-15'
        with self.assertRaisesRegex(ValueError, 'already admitted'):
            admit_bodies(spec, self.catalogue, self.support, self.load)

    def test_tokens_any_selected_form_draws_are_admitted_from_the_pointer_table(self):
        # Eris's structure-013d42 draws live $8A; resident 218's model-036fcc draws static $9C.
        data = bytearray(RAM_SIZE)
        data[0xB258:0xB25C] = (0xB2E5).to_bytes(4, 'big')
        data[0xB2A0:0xB2A4] = (0xB484).to_bytes(4, 'big')
        data[0xB484:0xB486] = bytes([48, 0])
        spec = copy.deepcopy(self.reviewed)
        spec['geometry'] = [{'id': 'structure-013d42', 'variants': ['scale=2,3']}, {'id': 'model-036fcc', 'variants': ['form=default']}]
        admit_tokens(spec, Ram(bytes(data)), self.catalogue, self.support, self.load)
        rows = {t['token']: t for t in spec['renderSupportSelection']['tokens']}
        self.assertEqual((rows['$8A']['kind'], rows['$8A']['pointerSourceRange']['range']), ('live', ['$0B258', '$0B25C']))
        self.assertEqual(rows['$8A']['sourceRecordSha256'], digest(self.catalogue['lettering']['tokens']['$8A']))
        self.assertNotIn('opening', rows['$8A'])
        self.assertEqual((rows['$9C']['kind'], rows['$9C']['stringSourceRanges'][0]['range']), ('static', ['$0B484', '$0B486']))
        # The gameplay opening holds a space where the Catalogue capture holds '0': a written buffer.
        data[0xB484] = 32
        spec['renderSupportSelection'] = copy.deepcopy(self.reviewed['renderSupportSelection'])
        admit_tokens(spec, Ram(bytes(data)), self.catalogue, self.support, self.load)
        row = next(t for t in spec['renderSupportSelection']['tokens'] if t['token'] == '$9C')
        self.assertEqual((row['kind'], row['operands']), ('live', []))
        self.assertNotIn('stringSourceRanges', row)
        catalogue = copy.deepcopy(self.catalogue)
        catalogue['lettering']['tokens']['$9C']['kind'] = 'placement'
        spec['renderSupportSelection'] = copy.deepcopy(self.reviewed['renderSupportSelection'])
        with self.assertRaisesRegex(ValueError, r'\$9C: a placement token'):
            admit_tokens(spec, Ram(bytes(data)), catalogue, self.support, self.load)

    def test_a_tourcraft_flight_reads_its_header_and_used_actions(self):
        # #1254: the header `$52742` loads, then (low frame byte, control) pairs; a low byte
        # that falls starts the next page, and the last used action is the recorded Leave.
        data = bytearray(RAM_SIZE)
        at = 0x66E4E
        data[at:at+22] = bytes.fromhex('0ab29555' '062389eb' 'fd7a' '00196bd0' '00000040' '001bbc00')
        data[at+22:at+28] = bytes.fromhex('f081' '0539' '0726')
        flight = {'row': 0x51AEE, 'group': 23, 'stream': at, 'end': at + 28, 'used': 3, 'last': 263,
                  'script': 0x2A, 'lands': 60}
        record = tourcraft_flight(Ram(bytes(data)), flight)
        self.assertEqual(record['header'], {'x': 0x0AB29555, 'z': 0x062389EB, 'yaw': 0xFD7A,
                                            'systemEye': [1666000, 64, 1817600], 'eyeY': 63})
        self.assertEqual([(a['frame'], a['kind'], a['value']) for a in record['actions']],
                         [(240, 'stick', 1), (261, 'key', 0x39), (263, 'key', 0x26)])
        self.assertEqual((record['row'], record['group'], record['script'], record['lands']),
                         ('$51AEE', 23, 0x2A, 60))
        self.assertEqual(record['source']['range'], ['$66E4E', '$66E6C'])
        data[at+27] = 0x72
        with self.assertRaisesRegex(ValueError, 'leave'):
            tourcraft_flight(Ram(bytes(data)), flight)
        with self.assertRaisesRegex(ValueError, 'actions.length'):
            tourcraft_flight(Ram(bytes(data)), {**flight, 'used': 2})
        # The two rows: outward from METIS's group, the return from TOLOSA's.
        self.assertEqual([(f['row'], f['group'], f['script'], f['lands']) for f in TOURCRAFT_FLIGHTS],
                         [(0x51ADE, 3, 0x29, 100), (0x51AEE, 23, 0x2A, 60)])

    def test_island_passenger_rows_follow_the_row_placer(self):
        # $51B82: rows of $51A4E with the group word, poses from $663B2 (#1067).
        data = bytearray(RAM_SIZE)
        def put(at, value):
            data[at:at+len(value)] = value
        put(0x51A4E, bytes.fromhex('00120030120500000020000011110222'))
        put(0x51A5E, bytes.fromhex('001500307003010e0021000011110222'))
        put(0x51A6E, bytes.fromhex('0012003487000b96002b00001111023a'))
        put(0x663B2, bytes.fromhex('00428c2d008179a30c03'))
        put(0x663B2 + 0xB96, bytes.fromhex('004770f10088755705f9'))
        rows = passenger_rows(Ram(bytes(data)), 18)
        self.assertEqual([(r['slot'], r['cell'], r['zone'], r['x'], r['z'], r['yaw'], r['head'], r['fare'], r['message'])
                          for r in rows],
                         [(12, 0x12, 5, 0x00428C2D, 0x008179A3, 0, 273, 0x1111, 0x20),
                          (13, 0x87, 0, 0x004770F1, 0x00887557, 126, 285, 0x1111, 0x2B)])
        self.assertEqual(rows[1]['source']['range'], ['$51A6E', '$51A7E'])
        self.assertEqual(rows[1]['poseSource']['range'], ['$66F48', '$66F52'])
        self.assertEqual(passenger_rows(Ram(bytes(data)), 16), [])
        put(0x51A4E + 2, (0x40).to_bytes(2, 'big'))
        with self.assertRaisesRegex(ValueError, 'slots 12..15'):
            passenger_rows(Ram(bytes(data)), 18)

    def test_vesta_is_admitted_whole(self):
        # One island, POLITBURO CITY (group 5), pinned to #1084's census capture (#1085).
        vesta = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-14')
        self.assertEqual((vesta['name'], vesta['offset']), ('VESTA', 56))
        self.assertEqual([i['group'] for i in vesta['islands']], [5])
        self.assertEqual(sum(c['group'] == 5 for c in self.spec['surfaceCells']), 256)
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-14']
        self.assertEqual(len(placements), 22)
        # The ELECTION REGISTRAR (255) at 05-04 and VESTA PARLIAMENT (70) at 04-06.
        slots = {p['slot'] for p in placements}
        self.assertTrue({70, 255} <= slots)
        metadata, _, _ = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        registrar = next(s for s in metadata['structures'] if s['slot'] == 255)
        self.assertEqual([f['floor'] for f in registrar['floors']], list(range(9)))

    def test_damocles_is_admitted_whole(self):
        # No workspace: one island record in the bare group 0, no placements, and the PULVIN ORE
        # and RED BEACON's models among the residents' (#1111; mercenary-iii-damocles-body-landing.md).
        damocles = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-29')
        self.assertEqual((damocles['name'], damocles['offset']), ('DAMOCLES', 116))
        self.assertEqual([(i['group'], i['origin']) for i in damocles['islands']], [(0, [3991, 2101])])
        self.assertEqual(sum(c['group'] == 0 for c in self.spec['surfaceCells']), 256)
        self.assertEqual([p for p in self.spec['placements'] if p['body'] == 'body-29'], [])
        pin = next(p for p in self.spec['workspaceSourcePins'] if p['group'] == 0)
        self.assertEqual(pin['cells'], 0)

    def test_aurora_jason_sapphire_are_admitted_with_shared_group_0(self):
        # Barren rocky Bodies sharing bare workspace group 0 with DAMOCLES (#1225;
        # docs/research/mercenary-iii-remaining-bodies.md).
        expected = [
            ('body-18', 'AURORA', 72, [1214, 683]),
            ('body-24', 'JASON', 96, [366, 2187]),
            ('body-28', 'SAPPHIRE', 112, [3444, 2273]),
        ]
        for body_id, name, offset, origin in expected:
            rec = next(b for b in self.spec['bodyPlacements'] if b['id'] == body_id)
            self.assertEqual((rec['name'], rec['offset']), (name, offset))
            self.assertEqual([(i['group'], i['origin']) for i in rec['islands']], [(0, origin)])
            self.assertEqual([p for p in self.spec['placements'] if p['body'] == body_id], [])
        # Shared group 0 workspace is deduplicated across all four bare-island Bodies.
        self.assertEqual(self.spec['scope']['workspaceGroups'].count(0), 1)
        self.assertEqual(sum(g['group'] == 0 for g in self.spec['groups']), 1)
        self.assertEqual(sum(p['group'] == 0 for p in self.spec['workspaceSourcePins']), 1)
        self.assertEqual(
            sum(g['group'] == 0 for g in self.spec['renderSupportSelection']['groupSupportRecords']),
            1,
        )
        group0_cells = [c['cell'] for c in self.spec['surfaceCells'] if c['group'] == 0]
        self.assertEqual(len(group0_cells), 256)
        self.assertEqual(sorted(group0_cells), list(range(256)))

    def test_triton_and_juno_are_admitted_with_shared_group_0(self):
        # Gas-giant Bodies sharing bare workspace group 0 with DAMOCLES (#1226;
        # docs/research/mercenary-iii-remaining-bodies.md).
        expected = [
            ('body-19', 'TRITON', 76, [3337, 3213]),
            ('body-22', 'JUNO', 88, [3475, 854]),
        ]
        for body_id, name, offset, origin in expected:
            rec = next(b for b in self.spec['bodyPlacements'] if b['id'] == body_id)
            self.assertEqual((rec['name'], rec['offset']), (name, offset))
            self.assertEqual([(i['group'], i['origin']) for i in rec['islands']], [(0, origin)])
            self.assertEqual([p for p in self.spec['placements'] if p['body'] == body_id], [])
        # Shared group 0 workspace remains deduplicated across all six bare-island Bodies.
        self.assertEqual(self.spec['scope']['workspaceGroups'].count(0), 1)
        self.assertEqual(sum(g['group'] == 0 for g in self.spec['groups']), 1)
        self.assertEqual(sum(p['group'] == 0 for p in self.spec['workspaceSourcePins']), 1)
        self.assertEqual(
            sum(g['group'] == 0 for g in self.spec['renderSupportSelection']['groupSupportRecords']),
            1,
        )
        group0_cells = [c['cell'] for c in self.spec['surfaceCells'] if c['group'] == 0]
        self.assertEqual(len(group0_cells), 256)
        self.assertEqual(sorted(group0_cells), list(range(256)))

    def test_clotho_is_admitted_whole(self):
        # One island, CLOTHO NEW TOWN (group 50), pinned to #1134's census capture (#1135).
        clotho = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-06')
        self.assertEqual((clotho['name'], clotho['offset']), ('CLOTHO', 24))
        self.assertEqual([(i['group'], i['origin']) for i in clotho['islands']], [(50, [2421, 300])])
        self.assertEqual(sum(c['group'] == 50 for c in self.spec['surfaceCells']), 256)
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-06']
        self.assertEqual(len(placements), 22)
        # BIL INDUSTRIES (244) at 01-00, PCB POWERGEN (242) at 01-01, CLOTHO SPACEPORT (239) at 03-07.
        slots = {p['slot'] for p in placements}
        self.assertTrue({239, 242, 244} <= slots)
        metadata, _, _ = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        bil = next(s for s in metadata['structures'] if s['slot'] == 244)
        self.assertEqual([f['floor'] for f in bil['floors']], list(range(9)))
        pcb = next(s for s in metadata['structures'] if s['slot'] == 242)
        self.assertEqual([(f['floor'], f['geometry'], f['geometrySlot']) for f in pcb['floors']],
                         [(0, 'structure-013464', 77)])
        pin = next(p for p in self.spec['workspaceSourcePins'] if p['group'] == 50)
        self.assertEqual(pin['cells'], 22)

    def test_gaea_is_admitted_whole(self):
        # Three islands: UR CITY (group 7), VULCAN ISLAND (group 14), CHALDEA METROPOLIS (group 15),
        # pinned to #1152's census captures (#1153).
        gaea = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-08')
        self.assertEqual((gaea['name'], gaea['offset']), ('GAEA', 32))
        self.assertEqual([(i['group'], i['origin']) for i in gaea['islands']],
                         [(7, [512, 1792]), (14, [3072, 256]), (15, [256, 768])])
        groups = [i['group'] for i in gaea['islands']]
        self.assertEqual(sum(c['group'] in groups for c in self.spec['surfaceCells']), 768)
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-08']
        self.assertEqual(len(placements), 135)
        census = {7: 22, 14: 1, 15: 112}
        self.assertEqual({g: sum(p['group'] == g for p in placements) for g in groups}, census)
        # PYROTECH SUPPLIES 1 (138) at 15:B3, PYROTECH SUPPLIES 2 (204) at 15:3B,
        # BANK OF GAEA HQ (31) at 15:66, C ROOKE AGENCIES (155) at 15:86,
        # TRADE COMMISSION (155) at 15:88, VULCAN ISLAND (46) at 14:88.
        by_cell = {(p['group'], p['cell']): p['slot'] for p in placements}
        for key, slot in (((15, 0xB3), 138), ((15, 0x3B), 204), ((15, 0x66), 31),
                          ((15, 0x86), 155), ((15, 0x88), 155), ((14, 0x88), 46)):
            self.assertEqual(by_cell[key], slot)
        metadata, _, _ = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        for slot in (138, 204):
            pyro = next(s for s in metadata['structures'] if s['slot'] == slot)
            self.assertEqual([(f['floor'], f['geometry'], f['geometrySlot']) for f in pyro['floors']],
                             [(0, 'structure-019610', 141), (1, 'structure-019ad4', 142)])
        bank = next(s for s in metadata['structures'] if s['slot'] == 31)
        self.assertEqual([f['floor'] for f in bank['floors']], [0, 1, 2, 10])
        pins = {p['group']: p['cells'] for p in self.spec['workspaceSourcePins'] if p['group'] in groups}
        self.assertEqual(pins, census)
        # All 22 GAEA residents (including EXPLOSIVE 78/79, DODGE + key, DART III + key,
        # four DOOR KEY As, TRANSPORTER a 70, LAND PROSPECTUS 90, DOCUMENT IN-TRAY 91,
        # OPINION POLE 92) are bound to models in the exported promotion.
        promotion = json.loads((ROOT / 'payload/dion/tourcraft/promotion.json').read_text())
        bound = {m['slot'] for m in promotion['residentModels']}
        gaea_residents = {2, 4, 33, 35, 36, 38, 60, 70, 78, 79, 90, 91, 92,
                          121, 156, 180, 182, 196, 212, 226, 229, 232}
        self.assertTrue(gaea_residents <= bound)

    def test_dion_is_admitted_whole(self):
        # Three islands: BIRMINGHAM ISLAND (group 2), DION NORTH (group 27), DION EAST (group 28),
        # pinned to #1161's census captures (#1162).
        dion = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-04')
        self.assertEqual((dion['name'], dion['offset']), ('DION', 16))
        self.assertEqual([(i['group'], i['origin']) for i in dion['islands']],
                         [(2, [3252, 1314]), (27, [3316, 1378]), (28, [3316, 1298])])
        groups = [i['group'] for i in dion['islands']]
        self.assertEqual(sum(c['group'] in groups for c in self.spec['surfaceCells']), 768)
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-04']
        self.assertEqual(len(placements), 192)
        census = {2: 142, 27: 25, 28: 25}
        self.assertEqual({g: sum(p['group'] == g for p in placements) for g in groups}, census)
        # BIL'S FARM MACHINERY (182) at 2:E9, COMPANY STORE (182) at 27:25 and 27:52,
        # VERDANT PARTY HQ (56) at 2:E3.
        by_cell = {(p['group'], p['cell']): p['slot'] for p in placements}
        for key, slot in (((2, 0xE9), 182), ((27, 0x25), 182), ((27, 0x52), 182), ((2, 0xE3), 56)):
            self.assertEqual(by_cell[key], slot)
        metadata, _, _ = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        trading = next(s for s in metadata['structures'] if s['slot'] == 182)
        self.assertEqual([(f['floor'], f['geometry'], f['geometrySlot']) for f in trading['floors']],
                         [(0, 'structure-013d42', 82)])
        verdant = next(s for s in metadata['structures'] if s['slot'] == 56)
        self.assertEqual([f['floor'] for f in verdant['floors']], list(range(10)))
        self.assertEqual(verdant['floors'][0]['geometrySlot'], 57)
        self.assertEqual({f['geometrySlot'] for f in verdant['floors'][1:]}, {58})
        pins = {p['group']: p['cells'] for p in self.spec['workspaceSourcePins'] if p['group'] in groups}
        self.assertEqual(pins, census)
        # All 45 DION residents (44 with models, plus fixed surface NULL slot 114)
        # including EXPLOSIVE 75/80/81, JULES TROPHY 129, TRANSPORTER a 72, BRIEFCASE 108,
        # SUPERPERSON SUIT 1, CONCORD III 6, ZIMMER-WALKER 8 are bound in promotion.json.
        promotion = json.loads((ROOT / 'payload/dion/tourcraft/promotion.json').read_text())
        gameplay = json.loads((ROOT / 'payload/dion/tourcraft/presentation/gameplay.json').read_text())
        bound = {m['slot'] for m in promotion['residentModels']}
        dion_residents = {1, 6, 8, 12, 15, 30, 32, 39, 48, 61, 72, 75, 80, 81, 85, 86,
                          102, 108, 109, 111, 113, 114, 120, 129, 132, 142, 150, 151,
                          159, 160, 178, 184, 186, 188, 189, 190, 192, 197, 207, 208,
                          209, 222, 237, 245, 246}
        self.assertEqual(len(dion_residents), 45)
        self.assertEqual({r['slot'] for r in gameplay['initial']['residents'] if r['bodyOffset'] == 16},
                         dion_residents)
        self.assertTrue((dion_residents - {114}) <= bound)
        slot114 = next(r for r in gameplay['initial']['residents'] if r['slot'] == 114)
        self.assertFalse(slot114['hasModel'])

    def test_admitted_body_floor0_geometry_slots_match_resolve_structure(self):
        opening = ROOT / 'restricted/mercenary-iii-708/presentation/exact2/start.ram'
        if not opening.is_file():
            self.skipTest('requires restricted exact2/start.ram')
        ram = Ram.load(opening)
        metadata, _, _ = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        for body_id in ('body-08', 'body-04'):
            body_slots = {p['slot'] for p in self.spec['placements'] if p['body'] == body_id}
            mismatches = [
                (s['slot'], resolve_structure(ram, s['slot'])['geometrySlot'], s['floors'][0]['geometrySlot'])
                for s in metadata['structures']
                if s['slot'] in body_slots
                and resolve_structure(ram, s['slot'])['geometrySlot'] != s['floors'][0]['geometrySlot']
            ]
            self.assertEqual(mismatches, [], f'{body_id} Floor 0 geometrySlot mismatches')

    def test_island_service_lists_follow_the_installer(self):
        # $51BEE: $41800 + word[$41802 + 2*group]; a bus has rate > 0 and a route number.
        data = bytearray(RAM_SIZE)
        def put(at, value):
            data[at:at+len(value)] = value
        put(0x41802 + 2*17, (0x127A).to_bytes(2, 'big'))
        put(0x42A7A, bytes.fromhex('0200 3137 0400 0501 0522 ffff 0200 3234 0603 0613 ffff 0000'.replace(' ', '')))
        listed = service_list(Ram(bytes(data)), 17)
        self.assertEqual(listed['list'], '$42A7A')
        self.assertEqual(listed['pointerSource']['range'], ['$41824', '$41826'])
        self.assertEqual(listed['source']['range'], ['$42A7A', '$42A92'])
        self.assertEqual([(b['slot'], b['rate'], b['routeNumber']) for b in listed['buses']],
                         [(16, 512, 0x3137), (17, 512, 0x3234)])
        self.assertEqual(listed['buses'][0]['route'], [{'x': 4, 'z': 0, 'control': 0}, {'x': 5, 'z': 1, 'control': 0},
                                                       {'x': 5, 'z': 2, 'control': 2}])
        self.assertEqual(listed['buses'][1]['source']['range'], ['$42A86', '$42A90'])
        self.assertEqual(listed['taxis'], [])
        # A taxi (rate < 0) has a metadata long and a fare long in place of the route number (#1085, #1259).
        put(0x42A7A, bytes.fromhex('fc00 272a020a 00011111 0400 0501 0522 ffff 0000'.replace(' ', '')))
        listed = service_list(Ram(bytes(data)), 17)
        self.assertEqual(listed['buses'], [])
        self.assertEqual([(t['slot'], t['rate'], t['metadata'], t['fare']) for t in listed['taxis']],
                         [(16, -1024, 0x272A020A, 0x11111)])
        self.assertEqual(listed['taxis'][0]['source']['range'], ['$42A7A', '$42A8C'])
        self.assertEqual(listed['source']['range'], ['$42A7A', '$42A8E'])
        put(0x42A7A, bytes.fromhex('0200313714000501'))
        with self.assertRaisesRegex(ValueError, 'high nibble'):
            service_list(Ram(bytes(data)), 17)

    def test_location_triggers_read_each_group_table_to_its_zero_cell(self):
        # `[$70FC]` in each group's census capture: cell, region, Floor, script (#1086).
        census = ROOT / 'restricted/mercenary-iii-647/runs/location-census-334983y7/all-groups/group-05.ram'
        if not census.is_file():
            self.skipTest('Restricted Material is not linked')
        tables = {t['group']: t for t in location_triggers(self.spec, ROOT)}
        self.assertEqual(sorted(tables), [0, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 50, 51, 52, 53, 54, 55, 56])
        for empty_group in (11, 12, 22):
            self.assertEqual(tables[empty_group]['rows'], [])
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in tables[24]['rows']],
                         [(0x31, 0, 0, 0x3F), (0x30, 0, 0, 0x3E), (0x31, 255, 0, 0x8D)])
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in tables[8]['rows']],
                         [(0x32, 255, 0, 0x8A), (0x32, 3, 0, 0x78), (0x52, 0, 2, 0x96)])
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in tables[2]['rows']],
                         [(0xEF, 0, 1, 0x9C), (0xEF, 0, 9, 0x72), (0x70, 0, 0, 0x98), (0xB1, 7, 0, 0x97),
                          (0xAB, 255, 0, 0x8E), (0x9D, 255, 0, 0x8E)])
        self.assertEqual(tables[2]['source']['range'], ['$213F7', '$21410'])
        self.assertEqual(tables[27]['rows'], [])
        self.assertEqual(tables[27]['source']['range'], ['$232E8', '$232E9'])
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in tables[28]['rows']],
                         [(0x44, 255, 0, 0x8F)])
        self.assertEqual(tables[28]['source']['range'], ['$234DB', '$234E0'])
        vesta = tables[5]
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in vesta['rows']],
                         [(0x45, 0, 0, 0x16), (0x45, 0, 1, 0x17), (0x40, 11, 0, 0x1B), (0x64, 10, 2, 0x6F),
                          (0x64, 8, 2, 0x70), (0x13, 0, 0, 0x97), (0x46, 0, 0, 0x98), (0x52, 255, 0, 0x87),
                          (0x55, 255, 0, 0x87)])
        # Four bytes a row, and the zero cell that ends the table.
        self.assertEqual(vesta['source']['range'], ['$216DD', '$21702'])
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in tables[7]['rows']],
                         [(0x39, 255, 0, 0x89)])
        self.assertEqual(tables[7]['source']['range'], ['$219D3', '$219D8'])
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in tables[14]['rows']],
                         [(0x88, 255, 0, 0x89)])
        self.assertEqual(tables[14]['source']['range'], ['$21D69', '$21D6E'])
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in tables[15]['rows']],
                         [(0x86, 0, 0, 0x84), (0x66, 7, 0, 0x97), (0x95, 255, 0, 0x89),
                          (0x59, 255, 0, 0x89), (0x77, 255, 0, 0x89)])
        self.assertEqual(tables[15]['source']['range'], ['$22182', '$22197'])
        clotho = tables[50]
        self.assertEqual([(r['cell'], r['region'], r['floor'], r['script']) for r in clotho['rows']],
                         [(0x01, 0, 0, 0x8C)])
        self.assertEqual(clotho['source']['range'], ['$238B7', '$238BC'])
        self.assertEqual(tables[16]['rows'], [])
        self.assertEqual(len(tables[16]['source']['range']), 2)

    def test_registration_keymap_is_the_st_main_keyboard(self):
        # `$56AA2..$56ADC`: an ST scancode `$00..$39` to a character, 8 for Backspace (#1086).
        opening = ROOT / 'restricted/mercenary-iii-708/presentation/exact2/start.ram'
        if not opening.is_file():
            self.skipTest('Restricted Material is not linked')
        ram = Ram.load(opening)
        keymap = ram.bytes(*KEYMAP)
        self.assertEqual(len(keymap), 0x3A)
        self.assertEqual(chr(keymap[0x1E]) + chr(keymap[0x2E]) + chr(keymap[0x1E]) + chr(keymap[0x13]), 'ACAR')
        # Return's 13 is never typed: `$567BC` takes Return before the keymap.
        self.assertEqual((keymap[0x0E], keymap[0x39], keymap[0x1C], keymap[0x01]), (8, 0x20, 13, 0))

    def test_location_trigger_scripts_export_by_rule_and_gate_hostile_encounters(self):
        # All 13 encounter programmes (`0..48` step 4) are admitted (#1201), so every Location
        # Trigger script on admitted Bodies exports by rule (ADR 0075) and `gatedLocationTriggers`
        # is empty.
        opening = ROOT / 'restricted/mercenary-iii-708/presentation/exact2/start.ram'
        if not opening.is_file():
            self.skipTest('Restricted Material is not linked')
        ram = Ram.load(opening)
        for role, lo, hi, sha in LOCATION_TRIGGER_HANDLER_PINS:
            ram.require(lo, hi, sha, role)
        spec = copy.deepcopy(self.spec)
        from m3lab.tourcraft_export import workspace_pins
        workspace_pins(spec, ROOT)
        triggers = location_triggers(spec, ROOT)
        admitted, gated, graph = location_trigger_scripts(ram, static_strings(ram), triggers)
        self.assertEqual(admitted, [
            4, 5, 6, 14, 16, 20, 21, 22, 23, 27, 30, 62, 63, 111, 112, 113, 114, 117, 120, 126, 130, 131,
            132, 133, 135, 136, 137, 138, 140, 141, 142, 143, 150, 151, 152, 153, 154, 155, 156, 157,
            158, 159
        ])
        self.assertEqual(gated, [])
        ops = {i['name'] for i in graph['instructions']}
        self.assertLessEqual({
            'if_key', 'add_account', 'set_account', 'if_account_at_least', 'timed_script',
            'set_71FA', 'model_swap_a', 'model_swap_b', 'if_6B84', 'set_6FF48'
        }, ops)
        self.assertEqual(ADMITTED_ENCOUNTER_PROGRAMMES, (0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48))
        encounters = {0xFF ^ int(i['operands'][0][1:], 16)
                      for i in graph['instructions'] if i['op'] == '$2A'}
        self.assertEqual(encounters, {20, 24, 28, 32, 36, 40, 44, 48})
        self.assertLessEqual(encounters, set(ADMITTED_ENCOUNTER_PROGRAMMES))
        # Every account op in the admitted Location Trigger closure targets cash `$F8`.
        accounts = {i['operands'][0] for i in graph['instructions']
                    if i['name'] in ('add_account', 'set_account', 'if_account_at_least')}
        self.assertEqual(accounts, {'$F8'})
        self.assertEqual(BASE + ram.word(ENTRY_TABLE + 2 * 0x9D), 0x762C2)
        self.assertEqual(ram.byte(0x71FB), 0)
        self.assertEqual([ram.byte(0x7352 + s) for s in (0x10, 0x97, 0x98, 0x9D, 0x75, 0x04)],
                         [160, 160, 160, 160, 160, 224])

    def test_endgame_exports_mine_sites_damage_hostile_tables_and_scripts(self):
        # Endgame content (#1173): mineSites, opening $57DA structureDamage, hostile encounter
        # pairs/trajectories/actor lists, endgame scripts ($11, $79, $7A), and models 53/257/321.
        opening = ROOT / 'restricted/mercenary-iii-708/presentation/exact2/start.ram'
        if not opening.is_file():
            self.skipTest('Restricted Material is not linked')
        ram = Ram.load(opening)
        docs = build_export(ROOT, opening)
        gameplay = json.loads(docs['/payload/dion/tourcraft/presentation/gameplay.json'])
        initial = gameplay['initial']
        self.assertEqual(initial['mineSites']['group'], 27)
        self.assertEqual(initial['mineSites']['cells'], [0x34, 0x53, 0x62, 0x45, 0x46, 0x26])
        self.assertEqual(initial['mineSites']['remaining'], 6)
        self.assertEqual(initial['structureDamage'], [{
            'group': 8, 'cell': 0x32, 'word': 0, 'level': 0, 'door': 0,
        }])
        self.assertEqual(gameplay['modelBindings']['50'], 'model-030f8e')
        self.assertEqual(gameplay['modelBindings']['53'], 'model-031002')
        self.assertEqual(gameplay['modelBindings']['257'], 'model-031864')
        self.assertEqual(gameplay['modelBindings']['321'], 'model-031140')

        programmes = json.loads(docs['/payload/dion/tourcraft/presentation/programmes.json'])
        enc = programmes['encounter']
        self.assertEqual(len(enc['pairs']), 13)
        self.assertEqual(len(enc['hostilePairs']), 13)
        self.assertEqual(sum(p['count'] for p in enc['pairs']), 30)
        self.assertEqual(sum(p['count'] for p in enc['hostilePairs']), 60)
        self.assertEqual(
            [(p['address'], p['count'], p['request']) for p in enc['hostilePairs']],
            [
                ('$06E52', 7, 0xFF),
                ('$06E56', 5, 0xFE),
                ('$06E5A', 8, 0xFD),
                ('$06E5E', 12, 0xFE),
                ('$06E62', 5, 0xFE),
                ('$06E66', 3, 0xFD),
                ('$06E6A', 6, 0xFF),
                ('$06E6E', 4, 0xFE),
                ('$06E72', 3, 0xFE),
                ('$06E76', 4, 0xFD),
                ('$06E7A', 0, 0xFE),
                ('$06E7E', 0, 0xFF),
                ('$06E82', 3, 0xFE),
            ],
        )
        self.assertEqual([t['address'] for t in enc['hostileTrajectories']],
                         ['$5232E', '$52354', '$5237A'])
        self.assertTrue(all(len(t['records']) == 4 for t in enc['hostileTrajectories']))
        self.assertTrue(any(r['fire'] for t in enc['hostileTrajectories'] for r in t['records']))
        self.assertEqual(set(enc['hostileActorLists'].keys()), {'$FF', '$FE', '$FD'})
        self.assertEqual(
            [(a['slot'], a['trajectory']) for a in enc['hostileActorLists']['$FE']],
            [(56, '$5232E'), (57, '$52354')],
        )

        # Endgame scripts ($11, $12, $76, $79, $7A, $81) export cleanly with zero unknown opcodes.
        self.assertEqual(ENDGAME_SCRIPTS, (0x11, 0x12, 0x76, 0x79, 0x7A, 0x81))
        endgame_graph = script_graph(ram, static_strings(ram), list(ENDGAME_SCRIPTS), [], 'endgame')
        self.assertTrue(all(r['unknownOpcodes'] == [] for r in programmes['scripts']))
        for script_id in ENDGAME_SCRIPTS:
            self.assertIn(str(script_id), programmes['entries'])
            self.assertIn(str(script_id), programmes['availability'])
        self.assertEqual(programmes['availability'][str(0x11)], 0xA0)
        self.assertEqual(programmes['availability'][str(0x12)], 0xA0)
        self.assertEqual(programmes['availability'][str(0x76)], 0xE0)
        self.assertEqual(programmes['availability'][str(0x79)], 0xE0)
        self.assertEqual(programmes['availability'][str(0x7A)], 0xA0)
        self.assertEqual(programmes['availability'][str(0x81)], 0xA0)
        head = json.loads(docs['/payload/dion/tourcraft/presentation/head.json'])
        self.assertEqual(head['casinoBankroll']['value'], 150)
        self.assertEqual(head['wheelText']['value'], ' 0')
        endgame_ops = {i['name'] for i in endgame_graph['instructions']}
        self.assertIn('set_6FF48', endgame_ops)
        self.assertIn('model_swap_b', endgame_ops)
        enc_requests = {0xFF ^ int(i['operands'][0][1:], 16)
                        for i in endgame_graph['instructions'] if i['op'] == '$2A'}
        self.assertEqual(enc_requests, {16})

        # BALLOT PAPER scripts ($02, $03) export cleanly in vesta-election (#1182).
        self.assertEqual(BALLOT_SCRIPTS, (0x02, 0x03))
        for script_id in BALLOT_SCRIPTS:
            self.assertIn(str(script_id), programmes['entries'])
            self.assertIn(str(script_id), programmes['availability'])
        self.assertEqual(programmes['availability'][str(0x02)], 0xA0)
        self.assertEqual(programmes['availability'][str(0x03)], 0xE0)
        vesta_election = next(r for r in programmes['scripts'] if r['id'] == 'vesta-election')
        self.assertEqual(vesta_election['unknownOpcodes'], [])
        vesta_addrs = {i['address'] for i in vesta_election['instructions']}
        for script_id in BALLOT_SCRIPTS:
            self.assertIn(programmes['entries'][str(script_id)], vesta_addrs)

    def test_driver_records_follow_the_start_lookup(self):
        # #1262: `$4DBF4` scans `$41800 + word[$41800]`; each Dion taxi key's records are kept
        # in table order with origin and destination un-swapped.
        with self.assertRaisesRegex(ValueError, 'start lookup'):
            driver_records(self.spec, Ram(bytes(RAM_SIZE)))
        opening = ROOT / 'restricted/mercenary-iii-708/presentation/exact2/start.ram'
        if not opening.is_file():
            self.skipTest('Restricted Material is not linked')
        drivers = driver_records(self.spec, Ram.load(opening))
        self.assertEqual(drivers['source']['range'], ['$4187C', '$41AA5'])
        self.assertEqual(sorted({r['key'] for r in drivers['records']}),
                         [0x06, 0x0A, 0x0E, 0x12, 0x16, 0x1A, 0x1E, 0x42])
        self.assertEqual([r for r in drivers['records'] if r['key'] == 0x12], [
            {'key': 0x12, 'origin': 0x01, 'destination': 0x12, 'script': 0x35},
            {'key': 0x12, 'origin': 0, 'destination': 0, 'script': 0x43}])
        self.assertEqual([r['script'] for r in drivers['records'] if r['key'] == 0x0E],
                         [0x33, 0x34, 0x40, 0x41, 0x42])
        # Key `$46`'s block belongs to no taxi Dion offers.
        self.assertNotIn(0x46, {r['key'] for r in drivers['records']})

    def test_island_services_export_every_group_and_pin_their_routines(self):
        with self.assertRaisesRegex(ValueError, 'passenger rows'):
            island_services(self.spec, Ram(bytes(RAM_SIZE)))
        opening = ROOT / 'restricted/mercenary-iii-708/presentation/exact2/start.ram'
        if not opening.is_file():
            self.skipTest('Restricted Material is not linked')
        services = island_services(self.spec, Ram.load(opening))
        self.assertEqual([g['group'] for g in services['groups']], [0, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 50, 51, 52, 53, 54, 55, 56])
        self.assertEqual([len(g['buses']) for g in services['groups']], [0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 12, 2, 4, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0])
        self.assertEqual([len(g['taxis']) for g in services['groups']], [0, 0, 1, 0, 3, 0, 0, 1, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
        self.assertEqual([len(g['passengers']) for g in services['groups']], [0, 2, 1, 0, 2, 0, 1, 1, 0, 0, 0, 0, 4, 0, 1, 2, 1, 1, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
        # METIS's group 3, exported like every other (#1263), is the reviewed METIS taxi of
        # payload/dion/service.json: its list, rate, metadata, route and destinations.
        reviewed = json.loads((ROOT / 'payload/dion/service.json').read_text())
        metis = next(g for g in services['groups'] if g['group'] == 3)
        [taxi] = metis['taxis']
        self.assertEqual(metis['list'], reviewed['taxi']['lookup']['definitions'])
        self.assertEqual(taxi['source'], reviewed['taxi']['source'])
        self.assertEqual((taxi['slot'], taxi['rate'], taxi['fare']), (16, reviewed['taxi']['rate'], 0))
        self.assertEqual(f"${taxi['metadata']:08X}", reviewed['taxi']['metadata'])
        self.assertEqual([[p['x'], p['z'], p['control']] for p in taxi['route']],
                         [[*p['cell'], p['control']] for p in reviewed['taxi']['points']])
        cells = [f"${p['z']:X}{p['x']:X}" for p in taxi['route']]
        self.assertEqual([cells.index(d['code']) for d in reviewed['destinations']],
                         [d['routeIndex'] for d in reviewed['destinations']])
        self.assertEqual([d['code'] for d in reviewed['destinations']], ['$62', '$60', '$02'])
        clotho_bus = next(g for g in services['groups'] if g['group'] == 50)['buses'][0]
        self.assertEqual((clotho_bus['slot'], clotho_bus['rate'], clotho_bus['routeNumber'], len(clotho_bus['route'])),
                         (16, 512, 13616, 28))
        tolosa = next(g for g in services['groups'] if g['group'] == 23)['taxis']
        self.assertEqual([(t['slot'], t['rate'], t['metadata'], t['fare'], len(t['route'])) for t in tolosa],
                         [(16, -1024, 0x00280212, 0, 14)])
        chaldea = next(g for g in services['groups'] if g['group'] == 15)
        self.assertEqual([t['fare'] for t in chaldea['taxis']], [0x21151] * 10)
        self.assertEqual([len(t['route']) for t in chaldea['taxis']], [96, 96, 48, 48, 48, 48, 48, 48, 48, 48])
        self.assertEqual(services['heights']['descent'], [25, 20, 16, 13, 10, 7, 5, 3, 2, 1] + [0] * 10)
        self.assertEqual(services['heights']['rise'], [5, 10, 20, 35, 45, 45, 40, 30, 20, 20, 22, 26, 25])
        self.assertEqual(len(services['pins']), 10)

    def test_catalogue_drift_in_an_admitted_body_is_refused(self):
        catalogue = copy.deepcopy(self.catalogue)
        eta = next(p for p in catalogue['placements'] if p['id'] == 'placement-18-38')
        eta['origin'] = [eta['origin'][0] + 1, eta['origin'][1]]
        with self.assertRaisesRegex(ValueError, 'body-11.recordsSha256'):
            admit_bodies(copy.deepcopy(self.reviewed), catalogue, self.support, self.load)

    def test_sky_lists_follow_the_body_entry_pointer_and_keep_reviewed_lists(self):
        data = bytearray(RAM_SIZE)
        for offset, at, items in ((16, 0x78B7, [0, 116, 28, 24, 20]),
                                  (24, 0x78C3, [0, 116, 28, 20, 16]),
                                  (32, 0x78CF, [0, 116, 36, 40]),
                                  (44, 0x78DE, [0, 48, 52, 56, 60, 64, 116]),
                                  (60, 0x78FE, [0, 116, 44, 48, 52, 56, 64]),
                                  (100, 0x793A, [0, 116, 88, 92, 96, 104])):
            data[0x782A + offset:0x782A + offset + 4] = at.to_bytes(4, 'big')
            data[at:at + len(items) + 1] = bytes(items + [0xFF])
        ram = Ram(bytes(data))
        self.assertEqual(sky_draw_list(ram, 16), {'bodyIndices': [0, 29, 7, 6, 5], 'pointer': '$78B7'})
        self.assertEqual(sky_draw_list(ram, 24), {'bodyIndices': [0, 29, 7, 5, 4], 'pointer': '$78C3'})
        self.assertEqual(sky_draw_list(ram, 32), {'bodyIndices': [0, 29, 9, 10], 'pointer': '$78CF'})
        self.assertEqual(sky_draw_list(ram, 44), {'bodyIndices': [0, 12, 13, 14, 15, 16, 29], 'pointer': '$78DE'})
        spec = copy.deepcopy(self.spec)
        admit_sky(spec, ram)
        self.assertEqual(spec['skyDrawLists']['dion'], {'bodyIndices': [0, 29, 7, 6, 5], 'pointer': '$78B7'})
        self.assertEqual(spec['skyDrawLists']['clotho'], {'bodyIndices': [0, 29, 7, 5, 4], 'pointer': '$78C3'})
        self.assertEqual(spec['skyDrawLists']['gaea'], {'bodyIndices': [0, 29, 9, 10], 'pointer': '$78CF'})
        self.assertEqual(spec['skyDrawLists']['eris']['pointer'], '$78DE')
        data[0x78FE + 1] = 4
        with self.assertRaisesRegex(ValueError, 'skyDrawLists.metis'):
            admit_sky(copy.deepcopy(self.spec), Ram(bytes(data)))

    def test_unused_catalogue_records_and_tables_do_not_change_output(self):
        before = select_catalogue(self.spec, self.catalogue, self.geometry, self.support)
        catalogue, support = copy.deepcopy(self.catalogue), copy.deepcopy(self.support)
        catalogue['objects'][100]['name'] = 'unselected inspection change'
        support['glyphs']['3:20']['points'] = [[4, 5]]
        support['groups']['3']['roads']['corners'][0] = 123
        after = select_catalogue(self.spec, catalogue, self.geometry, support)
        self.assertEqual(before, after)

    def test_historical_dependency_survives_a_new_current_d1_export(self):
        data = b'historical D1 dependency\n'
        row = {'kind': 'world', 'path': 'payload/dion/world.json',
               'sha256': hashlib.sha256(data).hexdigest()}
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            current = root / row['path']
            retained = root / 'payload/dion/tourcraft/world.json'
            retained.parent.mkdir(parents=True)
            current.write_bytes(b'new D1 road export\n')
            retained.write_bytes(data)
            self.assertEqual(legacy_document(root, row), data)
            retained.write_bytes(b'altered retained dependency\n')
            with self.assertRaisesRegex(ValueError, 'world.json.*sha256'):
                legacy_document(root, row)

    def test_altered_selected_record_is_refused(self):
        geometry = copy.deepcopy(self.geometry)
        geometry['model-03005c']['geometry']['record'] = '$3005E'
        with self.assertRaisesRegex(ValueError, 'model-03005c.*sha256'):
            select_catalogue(self.spec, self.catalogue, geometry, self.support)

    def test_binding_or_selected_support_change_is_refused(self):
        catalogue = copy.deepcopy(self.catalogue)
        next(p for p in catalogue['placements'] if p['id'] == 'placement-03-02')['slot'] = 1
        with self.assertRaisesRegex(ValueError, 'placement-03-02.*sourceRecordSha256'):
            select_catalogue(self.spec, catalogue, self.geometry, self.support)
        support = copy.deepcopy(self.support)
        support['glyphs']['0:20']['code'] = 33
        with self.assertRaisesRegex(ValueError, '0:20.*sourceRecordSha256'):
            select_catalogue(self.spec, self.catalogue, self.geometry, support)

    def test_changed_decoded_placement_string_is_refused(self):
        support = copy.deepcopy(self.support)
        support['tokens']['$89']['default'] = [65]
        with self.assertRaisesRegex(ValueError, r'\$89.*string'):
            select_catalogue(self.spec, self.catalogue, self.geometry, support)

    def test_missing_dependency_and_foreign_program_are_refused(self):
        geometry = dict(self.geometry)
        del geometry['model-03005c']
        with self.assertRaisesRegex(ValueError, 'model-03005c.*missing'):
            select_catalogue(self.spec, self.catalogue, geometry, self.support)
        catalogue = copy.deepcopy(self.catalogue)
        catalogue['source']['programSha256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'source.programSha256'):
            select_catalogue(self.spec, catalogue, self.geometry, self.support)

    def test_logos_is_admitted_whole(self):
        logos = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-17')
        self.assertEqual((logos['name'], logos['offset']), ('LOGOS', 68))
        self.assertEqual([i['group'] for i in logos['islands']], [8])
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-17']
        self.assertEqual(len(placements), 24)
        prison = next(p for p in placements if p['id'] == 'placement-08-32')
        self.assertEqual((prison['geometry'], prison['variant'], prison['detail'], prison['key'], prison['state']),
                         ('structure-018dda', 'scale=6,3', 'detail-023e3e', 16, 'initially-absent'))
        selected = {g['id']: g for g in self.spec['geometry']}
        self.assertIn('scale=6,3', selected['structure-018dda']['variants'])
        self.assertIn('detail-023e3e', selected)

    def test_bacchus_is_admitted_whole(self):
        bacchus = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-23')
        self.assertEqual((bacchus['name'], bacchus['offset']), ('BACCHUS', 92))
        self.assertEqual([i['group'] for i in bacchus['islands']], [24])
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-23']
        self.assertEqual(len(placements), 19)
        boshers = next(p for p in placements if p['id'] == 'placement-24-30')
        uncles = next(p for p in placements if p['id'] == 'placement-24-31')
        self.assertEqual((boshers['geometry'], boshers['variant'], boshers['detail'], boshers['state']),
                         ('structure-00d5a6', 'scale=-10,-10', 'detail-0254c0', 'present'))
        self.assertEqual((uncles['geometry'], uncles['variant'], uncles['detail'], uncles['state']),
                         ('structure-00d5a6', 'scale=-12,-12', 'detail-0254c0', 'present'))
        selected = {g['id']: g for g in self.spec['geometry']}
        self.assertIn('scale=-10,-10', selected['structure-00d5a6']['variants'])
        self.assertIn('scale=-12,-12', selected['structure-00d5a6']['variants'])

    def test_batch_3_bodies_are_admitted_whole(self):
        expected = [
            ('body-01', 'ICARUS', 4, 51, 5),
            ('body-05', 'ATROPOS', 20, 55, 8),
            ('body-09', 'CRONUS', 36, 54, 0),
            ('body-12', 'SOLON', 48, 4, 1),
            ('body-13', 'THEON', 52, 9, 5),
        ]
        for body_id, name, offset, group, count in expected:
            body = next(b for b in self.spec['bodyPlacements'] if b['id'] == body_id)
            self.assertEqual((body['name'], body['offset']), (name, offset))
            self.assertEqual([i['group'] for i in body['islands']], [group])
            placements = [p for p in self.spec['placements'] if p['body'] == body_id]
            self.assertEqual(len(placements), count)

    def test_batch_4_bodies_are_admitted_whole(self):
        expected = [
            ('body-03', 'ACHERON', 12, [6], 28),
            ('body-07', 'LACHESIS', 28, [52, 0, 0, 0, 0, 0, 0, 0, 0, 0], 5),
            ('body-10', 'CYCLOPES', 40, [53, 0, 0, 0, 0], 15),
            ('body-16', 'LUCAN', 64, list(range(29, 41)), 0),
            ('body-27', 'MENTOR', 108, [26], 23),
        ]
        for body_id, name, offset, groups, count in expected:
            body = next(b for b in self.spec['bodyPlacements'] if b['id'] == body_id)
            self.assertEqual((body['name'], body['offset']), (name, offset))
            self.assertEqual([i['group'] for i in body['islands']], groups)
            placements = [p for p in self.spec['placements'] if p['body'] == body_id]
            self.assertEqual(len(placements), count)

    def test_midas_is_admitted_whole(self):
        midas = next(b for b in self.spec['bodyPlacements'] if b['id'] == 'body-02')
        self.assertEqual((midas['name'], midas['offset']), ('MIDAS', 8))
        self.assertEqual([i['group'] for i in midas['islands']], [56])
        placements = [p for p in self.spec['placements'] if p['body'] == 'body-02']
        self.assertEqual(len(placements), 1)
        self.assertEqual((placements[0]['cell'], placements[0]['slot']), (0, 68))

    def test_identity_uses_paths_and_unambiguous_lengths(self):
        self.assertEqual(content_identity([('a', b'bc'), ('d', b'e')]),
                         'adfbc36f7a52dbc748b6832a1c449671d1513fe055dbd799cd15a265f91b9565')
        self.assertNotEqual(content_identity([('a', b'bc')]), content_identity([('ab', b'c')]))
        self.assertNotEqual(content_identity([('a', b'bc')]), content_identity([('a', b'bd')]))
        self.assertEqual(digest({'é': [1, 'λ']}),
                         '7620d26612a161d00cc2f3218e0f7449526bedbae43309256de1a9e03e74eb6a')


if __name__ == '__main__':
    unittest.main()

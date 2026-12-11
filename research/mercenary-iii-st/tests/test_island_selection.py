"""#1291: Mercenary III keeps its Selected Island while the player stays in its outer box.

The committed evidence (`dion-island-selection-path-evidence.json`) is checked
without captures. With the run's captures under `restricted/mercenary-iii-1291/`,
the evidence must also regenerate from them exactly.
"""

import json
import unittest

from m3lab import island_selection as probe

EVIDENCE = json.loads(probe.EVIDENCE.read_text())
SCENARIO = json.loads(probe.SCENARIO.read_text())
BIRMINGHAM, DION_NORTH, DION_EAST = '$63072', '$6307C', '$63086'


def target(point_id: str) -> dict:
    row = next(r for r in EVIDENCE['observations'] if r['id'] == point_id)
    return row['path'][-1]


class KeepRuleTests(unittest.TestCase):
    record = {'outer': {'x': [-26, 40], 'z': [-16, 32]}, 'origin': [3252, 1314]}

    def test_outer_box_is_half_open(self):
        self.assertTrue(probe.inside_outer(self.record, -26, -16))
        self.assertTrue(probe.inside_outer(self.record, 39, 31))
        self.assertFalse(probe.inside_outer(self.record, 40, 0))
        self.assertFalse(probe.inside_outer(self.record, 0, -17))

    def test_held_record_wins_inside_its_box_even_when_another_is_nearer(self):
        found = [self.record, {'outer': {'x': [-16, 40], 'z': [-16, 32]}, 'origin': [3316, 1298]}]
        x, z = 3289 << 16, 1324 << 16
        self.assertEqual(probe.select(found, 0, x, z, sums=[2, 1]), 0)
        self.assertEqual(probe.select(found, None, x, z, sums=[2, 1]), 1)

    def test_nearest_is_signed_and_keeps_the_earlier_on_a_tie(self):
        self.assertEqual(probe.nearest([5, 5, 7]), 0)
        self.assertEqual(probe.nearest([5, 0xFFFFFFFF]), 1)


class EvidenceTests(unittest.TestCase):
    def test_run_is_aboard_on_dion(self):
        before = EVIDENCE['before']
        self.assertEqual((before['selector7142'], before['bodyOffset715C']), (0, 16))
        self.assertGreater(before['altitude'], 0)
        self.assertEqual([r['record'] for r in EVIDENCE['records']], [BIRMINGHAM, DION_NORTH, DION_EAST])
        self.assertEqual([r['group'] for r in EVIDENCE['records']], [2, 27, 28])

    def test_every_point_was_read_at_the_strip_where_dion_east_is_nearer(self):
        for point in SCENARIO['points']:
            with self.subTest(point=point['id']):
                step = target(point['id'])
                self.assertEqual(step['nearestByFloatSum'], DION_EAST)
                self.assertTrue(probe.inside_outer(EVIDENCE['records'][0],
                                                   int(step['body'][0]) - 3252,
                                                   int(step['body'][1]) - 1314))

    def test_direct_selects_dion_east_and_reads_sea(self):
        for point_id in ('birmingham-strip-1325-direct', 'birmingham-strip-1328-direct'):
            with self.subTest(point=point_id):
                step = target(point_id)
                self.assertEqual(step['heldBefore6F44'], DION_NORTH)
                self.assertTrue(step['bestSumChanged'])
                for seen in (step, step['settled']):
                    self.assertEqual((seen['selected6F44'], seen['answer6F56'], seen['group6FDE']),
                                     (DION_EAST, '$FFFF', 28))

    def test_via_core_keeps_birmingham_island_and_reads_land(self):
        for point_id in ('birmingham-strip-1325-via-core', 'birmingham-strip-1328-via-core'):
            with self.subTest(point=point_id):
                via = next(r for r in EVIDENCE['observations'] if r['id'] == point_id)['path'][-2]
                self.assertEqual((via['role'], via['settled']['selected6F44'], via['settled']['answer6F56']),
                                 ('via', BIRMINGHAM, '$0000'))
                step = target(point_id)
                self.assertEqual(step['heldBefore6F44'], BIRMINGHAM)
                self.assertTrue(step['insideHeldOuterBox'])
                self.assertFalse(step['bestSumChanged'])
                for seen in (step, step['settled']):
                    self.assertEqual((seen['selected6F44'], seen['answer6F56'], seen['group6FDE']),
                                     (BIRMINGHAM, '$0001', 2))

    def test_the_same_position_reads_differently_by_path(self):
        for strip in ('1325', '1328'):
            with self.subTest(strip=strip):
                direct, via = target(f'birmingham-strip-{strip}-direct'), target(f'birmingham-strip-{strip}-via-core')
                self.assertEqual(direct['body'], via['body'])
                self.assertNotEqual(direct['selected6F44'], via['selected6F44'])

    def test_the_keep_rule_predicts_every_capture(self):
        for row in EVIDENCE['observations']:
            for step in row['path']:
                for seen in (step, step['settled']):
                    with self.subTest(point=row['id'], role=step['role'], frame=seen['frame']):
                        self.assertEqual(
                            (seen['predicted']['record'], seen['predicted']['group'], seen['predicted']['answer']),
                            (seen['selected6F44'], seen['group6FDE'], seen['answer']))


class RegenerationTests(unittest.TestCase):
    def test_evidence_regenerates_from_the_captures(self):
        run_dir = probe.RESULTS / EVIDENCE['run']
        if not (run_dir / 'route.json').exists():
            self.skipTest(f'{run_dir} is not present')
        observed = probe.observe(SCENARIO, run_dir)
        self.assertEqual({k: EVIDENCE[k] for k in observed}, json.loads(json.dumps(observed)))


if __name__ == '__main__':
    unittest.main()

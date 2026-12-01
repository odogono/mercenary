"""m3lab.route's pure parts; running the route itself needs the pinned media and Hatari."""
import tempfile
import unittest
from unittest import mock
from pathlib import Path

from m3lab import route


class RouteTests(unittest.TestCase):
    def test_parse_tops_reads_each_loop_top_dump(self):
        log = '\n'.join([
            '= VBL: $1f4 (hex)',
            '00007180: 00 2a ',
            '0000715E: 00 01 ',
            '= VBL: $1f5 (hex)',
            '00007180: 00 2b ',
        ])
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'hatari.log'
            path.write_text(log)
            track = route.parse_tops(path)
        self.assertEqual(sorted(track), [0x1F4, 0x1F5])
        self.assertEqual((track[0x1F4]['frame'], track[0x1F4]['contact']), (42, 1))
        self.assertEqual((track[0x1F5]['frame'], track[0x1F5]['contact']), (43, 0))

    def test_heading_error_wraps(self):
        self.assertEqual(route.heading_error(1020, 4), -8)
        self.assertEqual(route.heading_error(4, 1020), 8)

    def test_planner_spec_orders_inputs_by_frame(self):
        p = route.Planner('t', Path('/nonexistent'), inputs=[[90, 'key', 1]], cursor=60)
        p.press(0x72)
        self.assertEqual(p.spec([[70, 'stick', 2]])['inputs'],
                         [[60, 'key', 0x72], [70, 'stick', 2], [90, 'key', 1]])
        self.assertEqual(p.cursor, 63)


    def test_run_refuses_a_previous_runs_end_capture(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            (out / 'end.ram').write_bytes(bytes(0x100000))
            with mock.patch.object(route, '_pins', return_value={}), \
                    mock.patch.object(route, 'hatari_args', return_value=[]), \
                    mock.patch.object(route, '_hatari'):
                with self.assertRaises(SystemExit):
                    route.run(out, {'inputs': []}, end_frame=456)


if __name__ == '__main__':
    unittest.main()

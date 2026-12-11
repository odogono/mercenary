"""The served panel's logo PNG (#701), from the tracked documents alone.

    PYTHONPATH=.:tests python3 -m unittest tests.test_logo_png
"""

from __future__ import annotations

import hashlib
import json
import unittest
from pathlib import Path

from m3lab.panel import logo_mark, logo_png, playable_panel, read_logo_png

ROOT = Path(__file__).resolve().parents[3]


class LogoPngTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.legacy = json.loads((ROOT / 'payload/dion/panel.json').read_text())
        cls.served = json.loads((ROOT / 'payload/dion/tourcraft/panel.json').read_text())
        cls.png = (ROOT / 'payload/dion/tourcraft/logo.png').read_bytes()
        cls.rows = cls.legacy['centre']['logo']['pixels']

    def test_the_served_png_reads_back_as_the_pinned_logo(self):
        self.assertEqual(read_logo_png(self.png), self.rows)
        image = self.served['centre']['logo']['image']
        self.assertEqual(hashlib.sha256(self.png).hexdigest(), image['sha256'])
        self.assertEqual(hashlib.sha256(logo_mark(self.rows)).hexdigest(), image['markSha256'])

    def test_the_served_panel_is_the_pinned_panel_with_its_logo_moved(self):
        panel, png = playable_panel(self.legacy)
        self.assertEqual(read_logo_png(png), self.rows)
        # The file hash depends on the zlib build; everything else is exact.
        strip = lambda doc: {**doc, 'centre': {**doc['centre'], 'logo': {
            **doc['centre']['logo'], 'image': {k: v for k, v in doc['centre']['logo']['image'].items()
                                               if k != 'sha256'}}}}
        self.assertEqual(strip(panel), strip(self.served))
        self.assertEqual(panel['schemaVersion'], 2)
        self.assertNotIn('pixels', panel['centre']['logo'])
        self.assertEqual(panel['centre']['logo']['provenance'], self.legacy['centre']['logo']['provenance'])

    def test_only_a_schema_1_panel_is_transformed(self):
        with self.assertRaisesRegex(ValueError, 'schema 1 panel'):
            playable_panel(self.served)

    def test_refuses_a_filtered_row_and_a_wrong_size(self):
        colours = [0] * 16
        png = bytearray(logo_png(self.rows, colours))
        self.assertEqual(png[24:26], b'\x04\x03')
        png[24] = 8
        with self.assertRaisesRegex(ValueError, '4-bit indexed'):
            read_logo_png(bytes(png))
        with self.assertRaisesRegex(ValueError, '64 by 32'):
            logo_mark(self.rows[:31])


if __name__ == '__main__':
    unittest.main()

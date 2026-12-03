"""Targ ST lift table and trigger facts (#1100)."""
import shutil
import tempfile
import unittest
from pathlib import Path

from targlab import disk, lift
from test_title import PRESENT


class LiftFacts(unittest.TestCase):
    @unittest.skipUnless(PRESENT, 'pinned STX disk not present')
    def test_pinned_disk_decodes_all_seven_surface_lifts_and_colony_craft(self):
        e1 = disk.pinned_floppy().read('E1')
        decoded = lift.check_code(e1)
        self.assertEqual(decoded['factsChecked'], len(lift.FACTS))
        self.assertEqual(
            decoded['entrances'],
            [
                {'site': 1, 'room': 1, 'cell': [9, 6]},
                {'site': 2, 'room': 2, 'cell': [9, 5]},
                {'site': 3, 'room': 3, 'cell': [3, 0]},
                {'site': 4, 'room': 4, 'cell': [11, 13]},
                {'site': 5, 'room': 5, 'cell': [3, 15]},
                {'site': 6, 'room': 6, 'cell': [81, 35]},
                {'site': 7, 'room': 7, 'cell': [136, 136]},
            ],
        )
        self.assertEqual(decoded['colonyCraft'], {'site': 8, 'room': 8, 'cell': [8, 8]})
        self.assertEqual(decoded['pad'], {'shift': 2, 'x': 28, 'z': 28})
        self.assertEqual(decoded['submergeMiddle'], 0x08)
        self.assertEqual(decoded['surfaceMiddle'], 0x72)
        self.assertEqual(decoded['descendingInitPosition'], 0x84)
        self.assertEqual(len(decoded['motionRates']), 28)
        self.assertEqual(decoded['motionRates'][:5], [2, 2, 2, 4, 8])
        self.assertEqual(decoded['motionRates'][-4:], [5, 3, 2, 1])
        self.assertEqual(len(decoded['pitchHighBytes']), 28)
        self.assertEqual(decoded['pitchHighBytes'][:5], [96, 96, 96, 88, 80])
        self.assertEqual(decoded['pitchHighBytes'][-4:], [88, 96, 112, 128])
        self.assertEqual(
            decoded['stStageColours'],
            [0, 0, 0, 0, 0, 0, 0, 0, 0x333, 0x310, 0x010, 0x320, 0x111, 0x777],
        )
        self.assertEqual(
            decoded['timing'],
            {'down': {'sceneAt': 228, 'stopAt': 412}, 'up': {'sceneAt': 236, 'stopAt': 412}},
        )
        self.assertEqual(
            decoded['access'],
            {'restrictedRoom': 5, 'passSlot': 46, 'refusalMessage': 57},
        )

    @unittest.skipUnless(PRESENT, 'pinned STX disk not present')
    def test_mutated_table_fails_loudly(self):
        e1 = bytearray(disk.pinned_floppy().read('E1'))
        e1[lift.ENTRANCE_TABLE_OFFSET + 32] ^= 0xFF
        with self.assertRaises(ValueError):
            lift.check_code(bytes(e1))

    @unittest.skipUnless(PRESENT, 'pinned STX disk not present')
    def test_export_lifts_reproduces_tracked_payload_and_manifest(self):
        e1 = disk.pinned_floppy().read('E1')
        tracked_payload = disk.REPOSITORY / 'payload'
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            shutil.copy2(tracked_payload / 'underground.json', tmp_dir / 'underground.json')
            shutil.copy2(tracked_payload / 'manifest.json', tmp_dir / 'manifest.json')
            ug_path, manifest_path = lift.export_lifts(e1, tmp_dir)
            self.assertEqual(ug_path.read_bytes(), (tracked_payload / 'underground.json').read_bytes())
            self.assertEqual(manifest_path.read_bytes(), (tracked_payload / 'manifest.json').read_bytes())


if __name__ == '__main__':
    unittest.main()

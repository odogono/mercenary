"""Targ ST lift table and trigger facts (#1100)."""
import unittest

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


if __name__ == '__main__':
    unittest.main()

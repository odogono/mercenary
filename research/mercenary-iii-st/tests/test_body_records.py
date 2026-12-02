"""Unit tests for `m3lab.body_records` using synthetic RAM images (no Restricted captures)."""
from __future__ import annotations

import hashlib
import struct
import unittest

from m3lab.body_records import BODY_ROWS, ISLAND_TABLE_POINTER, compare_body_records, island_records, sky_list_bytes
from m3lab.ram import RAM_SIZE, Ram


def make_ram(writes: list[tuple[int, bytes]]) -> Ram:
    buf = bytearray(RAM_SIZE)
    for address, data in writes:
        buf[address:address + len(data)] = data
    return Ram(bytes(buf))


class BodyRecordsTest(unittest.TestCase):
    def test_island_records_decodes_fields_and_hashes_without_raw_hex(self) -> None:
        body = 24
        base = 0x63000
        record_addr = 0x6309E
        record_bytes = struct.pack('>hhHHH', 2421, 300, 0x060E, 50, 0x0555)
        ram = make_ram([
            (ISLAND_TABLE_POINTER, struct.pack('>I', base)),
            (base + body // 2, struct.pack('>h', record_addr - base)),
            (record_addr, record_bytes + struct.pack('>H', 0x8000)),
        ])
        result = island_records(ram, body)
        self.assertEqual(result['listAddress'], '$6309E')
        self.assertEqual(result['count'], 1)
        self.assertEqual(result['sha256'], hashlib.sha256(record_bytes).hexdigest())
        self.assertEqual(result['records'], [{
            'address': '$6309E',
            'length': 10,
            'sha256': hashlib.sha256(record_bytes).hexdigest(),
            'origin': [2421, 300],
            'outline': '$060E',
            'group': 50,
            'landColour': '$0555',
        }])
        self.assertNotIn(record_bytes.hex(), str(result))

    def test_compare_body_records_reads_both_tables_and_sky_list(self) -> None:
        body = 24
        m_writes = [
            (0x5350 + body, struct.pack('>i', 65600)),
            (0x54D2 + body, struct.pack('>H', 0xF322)),
            (0x782A + body, struct.pack('>I', 0x78C3)),
            (0x78C3, bytes([0, 116, 28, 20, 16, 0xFF])),
            (ISLAND_TABLE_POINTER, struct.pack('>I', 0x63000)),
            (0x63000 + body // 2, struct.pack('>h', 0x9E)),
            (0x6309E, struct.pack('>hhHHHH', 2421, 300, 0x060E, 50, 0x0555, 0x8000)),
        ]
        d_writes = [
            (0x5F40 + body, struct.pack('>i', -293600)),
            (0x60C2 + body, struct.pack('>H', 0x0322)),
            (0x809C + body, struct.pack('>I', 0x8135)),
            (0x8135, bytes([0, 116, 28, 20, 16, 0xFF])),
            (ISLAND_TABLE_POINTER, struct.pack('>I', 0x63100)),
            (0x63100 + body // 2, struct.pack('>h', 0xA0)),
            (0x631A0, struct.pack('>hhHHHH', 2421, 300, 0x060E, 50, 0x0555, 0x8000)),
        ]
        m, d = make_ram(m_writes), make_ram(d_writes)
        res = compare_body_records(body, m, d, include_sky_draw_list=True)
        self.assertEqual(len(res['fields']), len(BODY_ROWS))
        self.assertFalse(res['fields']['centreX']['same'])
        self.assertTrue(res['fields']['colour']['same'])
        self.assertEqual(res['fields']['colour']['mercenaryIII']['value'], '$00000322')
        self.assertTrue(res['skyDrawList']['same'])
        self.assertEqual(res['skyDrawList']['mercenaryIII']['bodyIndices'], [0, 29, 7, 5, 4])
        self.assertTrue(res['islands']['same'])
        self.assertEqual(sky_list_bytes(m, 0x78C3), [0, 116, 28, 20, 16])


if __name__ == '__main__':
    unittest.main()

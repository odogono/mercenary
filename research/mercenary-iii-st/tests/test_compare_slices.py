"""scripts/compare-slices.py's classification, on hand-built instructions; needs no capstone."""
import importlib.util
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/compare-slices.py'
spec = importlib.util.spec_from_file_location('compare_slices', SCRIPT)
cs = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = cs  # @dataclass resolves annotations through sys.modules
spec.loader.exec_module(cs)


def ins(address, raw, mnemonic, op_str):
    return cs.Ins(address, bytes.fromhex(raw), mnemonic, op_str)


class CompareSlicesTests(unittest.TestCase):
    def test_classify_pairs(self):
        a = ins(0x5A000, '4a786ee4', 'tst.w', '$6ee4.w')
        self.assertEqual(cs.classify(a, ins(0x59000, '4a786ee4', 'tst.w', '$6ee4.w')), 'identical')
        self.assertEqual(cs.classify(a, ins(0x59000, '4a78753c', 'tst.w', '$753c.w')), 'address-only')
        self.assertEqual(cs.classify(a, ins(0x59000, '4a3871fe', 'tst.b', '$71fe.w')), 'differs')

    def test_by_position_counts_and_lists_differences(self):
        M = [ins(0, '7001', 'moveq', '#$1, d0'), ins(2, '4e75', 'rts', '')]
        D = [ins(0, '7002', 'moveq', '#$2, d0'), ins(2, '4e73', 'rte', '')]
        t, lines = cs.pair_by_position(M, D)
        self.assertEqual((t.identical, t.address_only, t.differs), (0, 1, 1))
        self.assertEqual(len(lines), 1)

    def test_align_survives_an_inserted_instruction(self):
        body = [ins(2 * k, f'70{k:02x}', 'moveq', f'#${k:x}, d{k % 8}') for k in range(1, 6)]
        extra = ins(0x100, '4e71', 'nop', '')
        t, _ = cs.pair_by_position(body, [extra] + body)
        self.assertGreater(t.differs, 0)
        t, _ = cs.pair_aligned(body, [extra] + body)
        self.assertEqual((t.identical, t.differs, t.m_only, t.d_only), (5, 0, 0, 1))

    def test_best_counterpart_finds_the_shifted_start(self):
        body = [ins(2 * k, f'70{k:02x}', 'moveq', f'#${k:x}, d{k % 8}') for k in range(1, 6)]
        noise = [ins(0, '4e71', 'nop', '')] * 4
        score, start = cs.best_counterpart(body, noise + body + noise)
        self.assertEqual((score, start), (5, 4))


if __name__ == '__main__':
    unittest.main()

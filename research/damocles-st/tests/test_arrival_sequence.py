"""The opening Arrival probe's pure parts (#1210).

Synthetic RAM only, so no Restricted Material is needed: the sample decode from the
three saved windows, the transition and script-timeline reductions, the hand-over RAM
diff, and the decoder's reading of an arrival-shaped stream (duration write, message,
call into a timed-wait subroutine, jump to self).
"""

import importlib.util
import struct
import sys
import unittest
from pathlib import Path

LAB_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(LAB_ROOT))

from damocleslab.script import decode_scripts  # noqa: E402

_spec = importlib.util.spec_from_file_location(
    'arrival_sequence_probe', LAB_ROOT / 'scripts' / 'arrival-sequence-probe.py')
probe = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(probe)


def _window(**fields: int) -> bytes:
    data = bytearray(probe.WINDOW_LENGTH)
    for name, value in fields.items():
        address, fmt = probe.FIELDS[name]
        offset = address - probe.WINDOW_BASE
        struct.pack_into(fmt, data, offset, value)
    return bytes(data)


def _sample(index: int, **fields: int) -> dict:
    bank = struct.pack('>HH', fields.pop('bankFlag', 0), fields.pop('messageDuration', 0xC8)) + bytes(12)
    sound = bytes(4) + struct.pack('>II', 0x4C220, 0x4C1EE) + bytes(4)
    return probe.decode_sample(_window(**fields), bank, sound, index=index, vbl=index)


class DecodeSampleTest(unittest.TestCase):
    def test_reads_the_named_fields(self):
        sample = _sample(3, clock=-10048, walk=1, scriptPc=0x0703FC, noisePointer=0x077822,
                         bankFlag=0x8000, messageDuration=0x96)
        self.assertEqual(sample['clock'], -10048)
        self.assertEqual(sample['readout'], '02-47-28')
        self.assertEqual(sample['walk'], 1)
        self.assertEqual(sample['scriptPc'], 0x0703FC)
        self.assertEqual(sample['noisePointer'], 0x077822)
        self.assertEqual(sample['bankFlag'], 0x8000)
        self.assertEqual(sample['messageDuration'], 0x96)
        self.assertEqual(sample['channelB'], 0x4C220)
        self.assertEqual(sample['channelC'], 0x4C1EE)

    def test_title_deadline_reads_as_the_start_readout(self):
        self.assertEqual(probe.readout(-15560), '04-19-20')
        self.assertIsNone(probe.readout(0x025E8120))


class ReductionTest(unittest.TestCase):
    def test_transitions_report_each_changed_field(self):
        samples = [_sample(0, walk=0, gate=0), _sample(1, walk=0, gate=1), _sample(2, walk=1, gate=1)]
        events = [(e['vbl'], e['field'], e['from'], e['to']) for e in probe.transitions(samples)]
        self.assertEqual(events, [(1, 'gate', 0, 1), (2, 'walk', 0, 1)])

    def test_script_timeline_names_the_delay_a_pc_rests_in(self):
        samples = [_sample(0, scriptPc=0x070166), _sample(1, scriptPc=0x072CD8),
                   _sample(2, scriptPc=0x072CD8), _sample(3, scriptPc=0x07016A)]
        timeline = probe.script_timeline(samples)
        self.assertEqual([(t['pc'], t['vbls'], t['delay']) for t in timeline],
                         [(0x070166, 1, None), (0x072CD8, 2, 0x32), (0x07016A, 1, None)])

    def test_diff_regions_reports_runs_inside_regions_only(self):
        first = bytes(32)
        second = bytearray(32)
        second[4:6] = b'\x01\x02'
        second[20] = 9
        runs = probe.diff_regions(first, bytes(second), [(0, 16)])
        self.assertEqual(runs, [{'start': '$000004', 'length': 2, 'a': '0000', 'b': '0102'}])


class MarksTest(unittest.TestCase):
    def test_marks_are_counted_from_sample_zero(self):
        log = "\n".join([
            "- 'VBL+1400' -> $a00",
            "- 'VBL+0' -> $a02",
            "CPU=$68582, VBL=2563, FrameCycles=1",
            "CPU=$51052, VBL=3341, FrameCycles=1",
            "- 'VBL+1' -> $d0e",
            "CPU=$51052, VBL=4000, FrameCycles=1",
        ])
        hits = probe.parse_marks(log, {0x051052: 'New Game'})
        self.assertEqual(hits, [{'pc': '$051052', 'hatariVbl': 3341, 'what': 'New Game', 'sample': 779}])


class ArrivalStreamDecodeTest(unittest.TestCase):
    def test_arrival_shaped_stream_parks_in_its_jump_to_self(self):
        ram = bytearray(0x080000)
        stream = (
            struct.pack('>HHH', 0x0019, 0x0102, 0x0096)      # bank.write $0102 $0096
            + struct.pack('>H', 0x0001) + b'GOOD MORNING\x00\x00'  # message, word-aligned
            + struct.pack('>HH', 0x0004, 0x2CD6)              # call the 50-tick wait
            + struct.pack('>HH', 0x0014, 0x0032)              # message.indexed slot 50
            + struct.pack('>HH', 0x0003, 0x012E)              # jump to self
        )
        ram[0x070110:0x070110 + len(stream)] = stream
        wait = struct.pack('>HHHHH', 0x0002, 0x0007, 0x0032, 0x2CD8, 0x0005)
        ram[0x072CD6:0x072CD6 + len(wait)] = wait

        decode = decode_scripts(bytes(ram), start=0x070100, end=0x072D2E, entries=(0x070110,))
        names = [decode.ops[a].op.name for a in sorted(decode.ops)]
        self.assertEqual(names, ['bank.write', 'message', 'call', 'message.indexed', 'jump',
                                 'reset.wait', 'if.wait', 'return'])
        self.assertEqual(decode.ops[0x070116].text, 'GOOD MORNING')
        self.assertEqual(decode.ops[0x07012E].target, 0x07012E)
        self.assertEqual(decode.unknown, {})


if __name__ == '__main__':
    unittest.main()

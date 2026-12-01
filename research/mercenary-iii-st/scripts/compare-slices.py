#!/usr/bin/env python3
"""Compare Mercenary III code windows with their Damocles counterparts.

The method of docs/research/mercenary-iii-transporter.md: disassemble the same
slice from both RAM images, classify each instruction pair, and hash both
slices so a report can pin them. Needs capstone, like m68dis.py:

    python3 -m venv /tmp/m68 && /tmp/m68/bin/pip install capstone
    P=/tmp/m68/bin/python S=research/mercenary-iii-st/scripts/compare-slices.py
    M=restricted/mercenary-iii-708/presentation/exact2/start.ram
    D=restricted/mercenary-iii-1006/damocles-first-world.ram
    $P $S compare $M $D 5A15E:5A208=58E2A:58ED4          # pair by position
    $P $S compare --align -v $M $D 4EF02:4F01C=4E936:4EA48
    $P $S find $M $D 4CC46:4CD08                          # locate the counterpart

Windows are LO:HI in hex, HI exclusive; `compare` takes MLO:MHI=DLO:DHI, with
an optional `:label` after DHI.

Classification of a pair:
  identical     the bytes match
  address-only  the mnemonic matches and the operands differ only in hex
                numbers (addresses, displacements, immediates)
  differs       anything else
Without --align, instructions pair by position, as the transporter report did.
With --align, difflib pairs them on normalised text, so one inserted or removed
instruction does not shift every later pair; the unpaired ones are counted as
M-only and D-only.

`find` sweeps Damocles code ($4A000..$5B800 by default) for the start whose
normalised instructions best match the Mercenary III window, and prints a
window to pass to `compare`.
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import re
from dataclasses import dataclass
from typing import Iterable, Sequence


@dataclass(frozen=True)
class Ins:
    address: int
    raw: bytes
    mnemonic: str
    op_str: str


HEX = re.compile(r'-?\$[0-9a-f]+')


def norm(i: Ins) -> str:
    """The instruction with every hex number replaced by A."""
    return f'{i.mnemonic} {HEX.sub("A", i.op_str)}'


def classify(x: Ins, y: Ins) -> str:
    if x.raw == y.raw:
        return 'identical'
    if norm(x) == norm(y):
        return 'address-only'
    return 'differs'


@dataclass
class Tally:
    identical: int = 0
    address_only: int = 0
    differs: int = 0
    m_only: int = 0
    d_only: int = 0


def pair_by_position(M: Sequence[Ins], D: Sequence[Ins]) -> tuple[Tally, list[str]]:
    t, lines = Tally(), []
    for x, y in zip(M, D):
        kind = classify(x, y)
        if kind == 'identical':
            t.identical += 1
        elif kind == 'address-only':
            t.address_only += 1
        else:
            t.differs += 1
            lines.append(f'  DIFF {x.address:06X} {x.mnemonic} {x.op_str} | {y.address:06X} {y.mnemonic} {y.op_str}')
    return t, lines


def pair_aligned(M: Sequence[Ins], D: Sequence[Ins]) -> tuple[Tally, list[str]]:
    t, lines = Tally(), []
    sm = difflib.SequenceMatcher(None, [norm(i) for i in M], [norm(i) for i in D], autojunk=False)
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == 'equal':
            for x, y in zip(M[i1:i2], D[j1:j2]):
                if x.raw == y.raw:
                    t.identical += 1
                else:
                    t.address_only += 1
            continue
        pairs = min(i2 - i1, j2 - j1) if op == 'replace' else 0
        for k in range(pairs):
            x, y = M[i1 + k], D[j1 + k]
            t.differs += 1
            lines.append(f'  DIFF   {x.address:06X} {x.mnemonic} {x.op_str} | {y.address:06X} {y.mnemonic} {y.op_str}')
        for x in M[i1 + pairs:i2]:
            t.m_only += 1
            lines.append(f'  M-ONLY {x.address:06X} {x.mnemonic} {x.op_str}')
        for y in D[j1 + pairs:j2]:
            t.d_only += 1
            lines.append(f'  D-ONLY {y.address:06X} {y.mnemonic} {y.op_str}')
    return t, lines


def best_counterpart(M: Sequence[Ins], D: Sequence[Ins]) -> tuple[int, int | None]:
    """(score, index into D) of the start whose normalised run best matches M."""
    Mn, Dn = [norm(i) for i in M], [norm(i) for i in D]
    index: dict[tuple[str, ...], list[int]] = {}
    for k in range(len(Dn) - 2):
        index.setdefault(tuple(Dn[k:k + 3]), []).append(k)
    best: tuple[int, int | None] = (0, None)
    for s in range(max(1, len(Mn) - 2)):
        for k in index.get(tuple(Mn[s:s + 3]), []):
            start = k - s
            if start < 0:
                continue
            score = sum(1 for j, n in enumerate(Mn) if start + j < len(Dn) and Dn[start + j] == n)
            if score > best[0]:
                best = (score, start)
    return best


def window(text: str) -> tuple[int, int]:
    lo, hi = (int(x, 16) for x in text.split(':')[:2])
    return lo, hi


def sweep(ram: bytes, lo: int, hi: int) -> list[Ins]:
    """Linear disassembly; undecodable words are skipped two bytes at a time."""
    from capstone import CS_ARCH_M68K, CS_MODE_BIG_ENDIAN, CS_MODE_M68K_000, Cs

    md = Cs(CS_ARCH_M68K, CS_MODE_BIG_ENDIAN | CS_MODE_M68K_000)
    out, at = [], lo
    while at < hi:
        for i in md.disasm(ram[at:hi], at):
            out.append(Ins(i.address, bytes(i.bytes), i.mnemonic, i.op_str))
            at = i.address + i.size
        if at < hi:
            at += 2
    return out


def compare(args: argparse.Namespace) -> None:
    m, d = open(args.m3, 'rb').read(), open(args.damocles, 'rb').read()
    for spec in args.windows:
        a, b = spec.split('=')
        parts = b.split(':')
        label = parts[2] if len(parts) == 3 else ''
        (ml, mh), (dl, dh) = window(a), window(b)
        M, D = sweep(m, ml, mh), sweep(d, dl, dh)
        sha_m, sha_d = hashlib.sha256(m[ml:mh]).hexdigest(), hashlib.sha256(d[dl:dh]).hexdigest()
        name = f'{label} ' if label else ''
        if args.align:
            t, lines = pair_aligned(M, D)
            print(f'{name}M {ml:X}:{mh:X} ({len(M)}) vs D {dl:X}:{dh:X} ({len(D)}): identical {t.identical}, '
                  f'address-only {t.address_only}, differ {t.differs}, M-only {t.m_only}, D-only {t.d_only}; '
                  f'sha M {sha_m} D {sha_d}')
        else:
            t, lines = pair_by_position(M, D)
            print(f'{name}{ml:X}:{mh:X} ({len(M)}) vs {dl:X}:{dh:X} ({len(D)}): identical {t.identical}, '
                  f'address-only {t.address_only}, differ {t.differs}; sha M {sha_m} D {sha_d}')
        if args.verbose or not args.align:
            for line in lines:
                print(line)


def find(args: argparse.Namespace) -> None:
    m, d = open(args.m3, 'rb').read(), open(args.damocles, 'rb').read()
    D = sweep(d, *window(args.range))
    for spec in args.windows:
        M = sweep(m, *window(spec))
        score, start = best_counterpart(M, D)
        if start is None:
            print(f'{spec}: no counterpart')
            continue
        last = D[min(start + len(M), len(D)) - 1]
        print(f'{spec} ({len(M)} ins) -> Damocles {D[start].address:X}:{last.address + len(last.raw):X}, '
              f'{score}/{len(M)} normalised matches')


def main(argv: Iterable[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest='command', required=True)
    c = sub.add_parser('compare', help='classify each instruction of paired windows')
    c.add_argument('m3', help='Mercenary III RAM image')
    c.add_argument('damocles', help='Damocles RAM image')
    c.add_argument('windows', nargs='+', metavar='MLO:MHI=DLO:DHI[:label]')
    c.add_argument('--align', action='store_true', help='pair with difflib instead of by position')
    c.add_argument('-v', '--verbose', action='store_true', help='with --align, list every unmatched instruction')
    c.set_defaults(run=compare)
    f = sub.add_parser('find', help='locate the Damocles counterpart of Mercenary III windows')
    f.add_argument('m3')
    f.add_argument('damocles')
    f.add_argument('windows', nargs='+', metavar='LO:HI')
    f.add_argument('--range', default='4A000:5B800', help='Damocles code to sweep (default %(default)s)')
    f.set_defaults(run=find)
    args = p.parse_args(argv)
    args.run(args)


if __name__ == '__main__':
    main()

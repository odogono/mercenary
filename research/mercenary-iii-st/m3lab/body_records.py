"""Compare a Body's static entry-table fields and island descriptor list between
Mercenary III's opening image and Damocles's first world (#1110, #1134).

Both Title images hold parallel tables indexed by Body offset (Mercenary III at $5A15E
and its callees; Damocles at $59268) and an island list reached through [$4BD1E].
The helpers here return only addresses, SHA-256 digests, equality flags and interpreted
fields — never raw source record bytes — so ledgers stay within `docs/publication-policy.md`.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

from .ram import Ram

REPOSITORY = Path(__file__).resolve().parents[3]
M_IMAGE = REPOSITORY / 'restricted' / 'mercenary-iii-708' / 'presentation' / 'exact2' / 'start.ram'
D_IMAGE = REPOSITORY / 'restricted' / 'mercenary-iii-1006' / 'damocles-first-world.ram'
ISLAND_TABLE_POINTER = 0x4BD1E

# (field name, Mercenary III table base, Damocles table base, width in bytes)
BODY_ROWS = (
    ('centreX', 0x5350, 0x5F40, 4), ('centreY', 0x56DA, 0x626A, 4), ('centreZ', 0x53D0, 0x5FC0, 4),
    ('extent', 0x5450, 0x6040, 4), ('colour', 0x54D2, 0x60C2, 2), ('rotationRate', 0x7AEA, 0x835C, 4),
    ('selectedLong', 0x782A, 0x809C, 4), ('skyNight', 0x7B6A, 0x85DC, 2), ('skyDay', 0x7B6C, 0x85DE, 2),
    ('environment', 0x7BEA, 0x865C, 4),
)


def sky_list_bytes(r: Ram, pointer: int) -> list[int]:
    """Read the `$FF`-terminated Body-offset sky draw list at `pointer`."""
    end = r.data.index(0xFF, pointer)
    return list(r.bytes(pointer, end))


def _island_record_slices(r: Ram, body_offset: int) -> tuple[int, list[tuple[int, bytes]]]:
    """Locate a Body's 10-byte island descriptors: `[$4BD1E]` plus the signed word at
    `body_offset // 2`, ending at a negative first word."""
    base = r.long(ISLAND_TABLE_POINTER)
    start = base + r.sword(base + body_offset // 2)
    p, out = start, []
    while not r.word(p) & 0x8000 and len(out) < 12:
        out.append((p, r.bytes(p, p + 10)))
        p += 10
    return start, out


def island_records(r: Ram, body_offset: int) -> dict:
    """Decode a Body's island descriptors into hashes and interpreted fields (no raw hex)."""
    start, slices = _island_record_slices(r, body_offset)
    records = []
    combined = bytearray()
    for address, raw in slices:
        combined.extend(raw)
        records.append({
            'address': f'${address:05X}',
            'length': len(raw),
            'sha256': hashlib.sha256(raw).hexdigest(),
            'origin': [r.sword(address), r.sword(address + 2)],
            'outline': f'${r.word(address + 4):04X}',
            'group': r.word(address + 6),
            'landColour': f'${r.word(address + 8):04X}',
        })
    return {
        'listAddress': f'${start:05X}',
        'count': len(records),
        'sha256': hashlib.sha256(bytes(combined)).hexdigest(),
        'records': records,
    }


def compare_body_records(
    body_offset: int,
    m: Ram | None = None,
    d: Ram | None = None,
    *,
    include_sky_draw_list: bool = False,
) -> dict:
    """Compare one Body's table fields and island descriptors across Mercenary III and Damocles."""
    m = Ram.load(M_IMAGE) if m is None else m
    d = Ram.load(D_IMAGE) if d is None else d
    fields = {}
    for name, ma, da, width in BODY_ROWS:
        read = (lambda r, a: r.long(a)) if width == 4 else (lambda r, a: r.word(a))
        mv, dv = read(m, ma + body_offset), read(d, da + body_offset)
        if name == 'colour':
            mv, dv = mv & 0xFFF, dv & 0xFFF
        fields[name] = {
            'mercenaryIII': {'address': f'${ma + body_offset:05X}', 'value': f'${mv:08X}'},
            'damocles': {'address': f'${da + body_offset:05X}', 'value': f'${dv:08X}'},
            'same': mv == dv,
        }
    _, m_slices = _island_record_slices(m, body_offset)
    _, d_slices = _island_record_slices(d, body_offset)
    same_islands = [raw for _, raw in m_slices] == [raw for _, raw in d_slices]
    out = {
        'images': {
            'mercenaryIII': {'path': str(M_IMAGE.relative_to(REPOSITORY)), 'sha256': m.sha256},
            'damocles': {'path': str(D_IMAGE.relative_to(REPOSITORY)), 'sha256': d.sha256},
        },
        'decoder': 'm3lab.body_records.compare_body_records',
        'fields': fields,
    }
    if include_sky_draw_list:
        m_ptr = m.long(0x782A + body_offset)
        d_ptr = d.long(0x809C + body_offset)
        m_sky = sky_list_bytes(m, m_ptr)
        d_sky = sky_list_bytes(d, d_ptr)
        out['skyDrawList'] = {
            'mercenaryIII': {'pointer': f'${m_ptr:05X}', 'bodyOffsets': m_sky,
                             'bodyIndices': [b // 4 for b in m_sky]},
            'damocles': {'pointer': f'${d_ptr:05X}', 'bodyOffsets': d_sky,
                         'bodyIndices': [b // 4 for b in d_sky]},
            'same': m_sky == d_sky,
        }
    out['islands'] = {
        'mercenaryIII': island_records(m, body_offset),
        'damocles': island_records(d, body_offset),
        'same': same_islands,
    }
    return out

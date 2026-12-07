"""Mercenary III's Open table, document bank and centre-box art (#756 Open).

Keypad Enter (`$4D63C`) looks the Carried Stack head up in the **Open table** at
`$4D6EA`: eight bytes a row, object slot, mode, index, 0, then the colour words
the centre box takes (the first to colour 1 from row 152, the second to colour
4), ended by a zero slot. It is the same table Damocles keeps at `$04D2C4`.

Mode 2 rows are documents. The index is a word offset into the **document
bank** at `$76C00` (`$4E102`). A document is a chain of items: each is an
eight-character name and packed message rows, and the byte before an item is
the distance to the next one, zero after the last. A Read (`$4DD50`) points
the message routine at the item's first row; `$52860` then shows rows one after
another until a zero byte follows a row, and only that last one scrolls out
(`$55A86..$55AD6`).

The centre art for each mode is at `$3BA00 + word[mode]` (`$59C2C`), 32 lines
of four bitplanes, 64 pixels wide. Modes 2, 5 and 6 stamp a five-line title
strip from `art + $400 + index * $14` into line 1, plane 0 set and planes 1 to
3 the strip; mode 5 also stamps the next 20 words into line 26. The item name
is drawn by `$4E17A` at `$7EA84` through layout `$4E0E8`.
"""

from __future__ import annotations

from .panel import _nibble_rows
from .census_locations import read_inventory
from .geometry import model_record, model_name
from .ram import Ram, hexaddr
from .text import decode_packed, describe, static_strings

OPEN_TABLE = 0x4D6EA
OPEN_ROW = 8
DOCUMENT_BANK = 0x76C00
ART_TABLE = 0x3BA00
STRIPPED_MODES = (2, 5, 6)
TRADING_POST_RATES = 0x20C84
# `$5603A..$56060` guards selectors `$20..$9E` (64 pairs, `$20C84..$20D04`), reading past the
# 26 authored pairs (`$20..$52`) for cells such as ERIS `18:$3C` (`$54` -> sell 10, buy 45).
TRADING_POST_RATE_PAIRS = 64


def pawn_prices(ram: Ram) -> dict:
    """`$4E61E/$562C8`: the four BCD bytes before each named model's label,
    plus `$5603A..$56060`'s 128-byte Trading Post rate window (`$20C84..$20D04`,
    64 `(sell, buy)` pairs for cell selectors `$20..$9E`).

    Interior/driver-only model entries have no label/price header. They are
    not price records. Include BIL'S CHAIR and standing P C BIL model-swap entries as well.
    """
    prices = {}
    for entry in [*range(247), 316, 317]:
        if model_name(ram, entry) is None:
            continue
        address = model_record(ram, entry) - 20
        raw = ram.bytes(address, address + 4)
        if any(b >> 4 > 9 or b & 15 > 9 for b in raw):
            raise ValueError(f'model {entry}: invalid pawn price BCD')
        digits = raw.hex()
        row = prices.setdefault(address, {'entries': [], 'digits': digits,
                                         'provenance': ram.slice(address, address + 4)})
        row['entries'].append(entry)
    rate_end = TRADING_POST_RATES + 2 * TRADING_POST_RATE_PAIRS
    return {
        'buyMultiplier': ram.word(0x6FF0),
        'sellMultiplier': ram.word(0x6FF2),
        'initial': {'previous': ram.word(0x6FEE),
                    'price': ram.bytes(0x6FE6, 0x6FEC).hex(),
                    'slot': ram.word(0x6FEC)},
        'provenance': ram.slice(0x6FE6, 0x6FF4),
        'prices': list(prices.values()),
        'rates': {
            'firstSelector': 0x20,
            'pairs': [
                {'buy': ram.byte(TRADING_POST_RATES + 2 * i + 1),
                 'selector': 0x20 + 2 * i,
                 'sell': ram.byte(TRADING_POST_RATES + 2 * i)}
                for i in range(TRADING_POST_RATE_PAIRS)
            ],
            'provenance': ram.slice(TRADING_POST_RATES, rate_end),
        },
    }


def open_rows(ram: Ram) -> list[dict]:
    rows = []
    address = OPEN_TABLE
    while ram.byte(address):
        if ram.byte(address + 3):
            raise ValueError(f'Open row {hexaddr(address)} has a non-zero fourth byte')
        rows.append({'slot': ram.byte(address), 'mode': ram.byte(address + 1),
                     'index': ram.byte(address + 2), 'colour1From152': ram.word(address + 4),
                     'colour4': ram.word(address + 6)})
        address += OPEN_ROW
    return rows


def document(ram: Ram, index: int, statics: dict) -> dict:
    """`$4E102`: walk one document's item chain."""
    offset = ram.word(DOCUMENT_BANK + index)
    items = []
    while True:
        start = DOCUMENT_BANK + offset
        name = ram.bytes(start, start + 8)
        if not all(32 <= b < 127 for b in name):
            raise ValueError(f'document {index}: item at {hexaddr(start)} has no name')
        rows = []
        pointer = start + 8
        while True:
            rows.append(describe(ram, pointer, statics)['text'])
            pointer = decode_packed(ram, pointer)['end']
            if ram.byte(pointer) == 0:
                break
        items.append({'name': name.decode('ascii'), 'rows': rows,
                      'provenance': ram.slice(start, pointer + 1)})
        step = ram.byte(start - 1)
        if step == 0:
            return {'index': index, 'items': items}
        offset += step


def art(ram: Ram, mode: int) -> dict:
    base = ART_TABLE + ram.word(ART_TABLE + 2 * mode)
    return {'address': hexaddr(base), 'pixels': _nibble_rows(ram.bytes(base, base + 0x400), 4),
            'provenance': ram.slice(base, base + 0x400)}


def strip(ram: Ram, mode: int, index: int, line: int) -> dict:
    base = ART_TABLE + ram.word(ART_TABLE + 2 * mode) + 0x400 + index * 0x14 + (40 if line == 26 else 0)
    words = [ram.word(base + 2 * i) for i in range(20)]
    return {'line': line,
            'rows': [''.join(format(words[4 * r + g], '016b') for g in range(4)) for r in range(5)],
            'provenance': ram.slice(base, base + 40)}


def extract_head(ram: Ram) -> dict:
    rows = open_rows(ram)
    statics = static_strings(ram)
    documents = []
    for row in rows:
        if row['mode'] == 2 and row['index'] not in {d['index'] for d in documents}:
            documents.append(document(ram, row['index'], statics))
    strips = {}
    for row in rows:
        if row['mode'] in STRIPPED_MODES:
            lines = (1, 26) if row['mode'] == 5 else (1,)
            strips[f"{row['mode']}:{row['index']}"] = [strip(ram, row['mode'], row['index'], line) for line in lines]
    return {
        'pawn': pawn_prices(ram),
        'casinoBankroll': {'value': ram.word(0x731E),
                           'provenance': ram.slice(0x731E, 0x7320)},
        'fruitReels': {'values': [ram.byte(0xB330 + i) for i in range(3)],
                       'provenance': ram.slice(0xB330, 0xB333)},
        'wheelText': {'value': ram.bytes(0xB334, 0xB336).decode('ascii'),
                      'provenance': ram.slice(0xB334, 0xB336)},
        # `$4DE54` copies two words into plane 2 at x144..175, y175..179.
        'switchField': {
            'off': [format(ram.long(0x4DE2C + 4 * i), '032b') for i in range(5)],
            'on': [format(ram.long(0x4DE40 + 4 * i), '032b') for i in range(5)],
            'provenance': ram.slice(0x4DE2C, 0x4DE54)},
        'locationLabels': [
            {'group': g['id'],
             'header': ram.bytes(int(g['labelAddress'][1:], 16), int(g['labelAddress'][1:], 16) + 20).decode('ascii') if g['area'] else '',
             'records': [{'cell': label['cell'],
                          'text': ram.bytes(int(label['address'][1:], 16) + 1, int(label['address'][1:], 16) + 21).decode('ascii')}
                         for label in g['labels']],
             'provenance': g['provenance']}
            for g in read_inventory(ram)['groups']],
        'random': {'words': [ram.word(0x3DC00 + 2 * i) for i in range(512)],
                   'provenance': ram.slice(0x3DC00, 0x3E000)},
        'openTable': {'rows': rows, 'provenance': ram.slice(OPEN_TABLE, OPEN_TABLE + OPEN_ROW * len(rows) + 1)},
        'documents': documents,
        'art': {str(mode): art(ram, mode) for mode in sorted({row['mode'] for row in rows})},
        'strips': strips,
        # Cells and box from `$4ED9A` over layout `$4E0E8` (m3lab emulation, checked
        # against the inventory and location fields' known cells).
        'itemField': {'writer': '$4E17A', 'layoutTable': '$4E0E8', 'y': 170, 'rows': 5, 'plane': 2,
                      'font': 'panel', 'cells': [136 + 6 * i for i in range(8)], 'box': [[136, 183]]},
        # The REGISTRATION CARD's name `$759A`, drawn by `$4DF82` over layout `$4DE96` (#1086).
        # Cells and box measured from the framebuffers of restricted/mercenary-iii-1084/runs/
        # register (ACAR left-aligned at x 130, 136, 142, 148; colour-4 box x 130..189).
        'nameField': {'writer': '$4DF82', 'layoutTable': '$4DE96', 'y': 170, 'rows': 5, 'plane': 2,
                      'font': 'panel', 'cells': [130 + 6 * i for i in range(10)], 'box': [[130, 189]]},
    }

"""ADR 0065's bounded export. Catalogue audit pins never become play identity.

The six D1 documents remain explicitly historical immutable dependencies. Their
incidental opening state is not the expanded initial state. Production activation
and the Save migration belong to I4; this export has its own strict loader.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import struct
from pathlib import Path

from .boot import BASELINE, REPOSITORY
from .ram import Ram, hexaddr
from .geometry import model_record, resolve_structure
from .world import TOKEN_TABLE, extract_world, log_float
from .census_objects import extract_objects
from .head import extract_head
from .panel import LOGO_IMAGE, playable_panel
from .scripts import AVAILABILITY, decode_range, decode_instruction, BASE, ENTRY_TABLE, _summarise
from .text import static_strings
from .snapshot_owners import observe, FIELDS
from .__main__ import camel

KINDS = ('world', 'panel', 'messages', 'scripts', 'sound', 'service')
PROGRAM = BASELINE['programImage']['sha256']
DOMAIN = b'dion-play-content-v1\x00'


def digest(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()


def content_identity(documents: list[tuple[str, bytes]]) -> str:
    h = hashlib.sha256(DOMAIN)
    for path, data in documents:
        name = path.encode('utf-8')
        h.update(struct.pack('>I', len(name)))
        h.update(name)
        h.update(struct.pack('>Q', len(data)))
        h.update(data)
    return h.hexdigest()


def encoded(value) -> bytes:
    return (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=True) + '\n').encode('utf-8')


def require_equal(actual, expected, path):
    if actual != expected:
        raise ValueError(f'{path}: disagrees with reviewed binding')


def checked_record(value, expected, path):
    require_equal(digest(value), expected, f'{path}.sourceRecordSha256')
    return copy.deepcopy(value)


def source_pin(source: dict) -> dict:
    # Whole-export hashes/timestamps/path names are audit inputs, not selected content.
    return {'title': 'dion', **{k: copy.deepcopy(source[k]) for k in
            ('title', 'programSha256', 'run', 'openingRamSha256', 'ramSha256',
             'tosSha256', 'emulatorSha256', 'emulatorVersion', 'capturePc', 'armedAtVbl', 'recipe')
            if k in source}}


def select_catalogue(spec: dict, catalogue: dict, geometry: dict, support: dict) -> tuple[dict, dict, dict]:
    require_equal(spec['kind'], 'dion-tourcraft-promotion-specification', 'specification.kind')
    require_equal(spec['schemaVersion'], 1, 'specification.schemaVersion')
    require_equal(spec['blockingResearchGaps'], [], 'specification.blockingResearchGaps')
    require_equal(catalogue['kind'], 'dion-catalogue', 'catalogue.kind')
    require_equal(catalogue['schemaVersion'], 1, 'catalogue.schemaVersion')
    for label, source in [('catalogue', catalogue['source']), ('support', support['source']),
                          *[(g, d['source']) for g, d in geometry.items()]]:
        require_equal(source['title'], 'dion', f'{label}.source.title')
        require_equal(source['programSha256'], PROGRAM, f'{label}.source.programSha256')
        require_equal(source_pin(source), source_pin(spec['sources']['catalogue-immutable']), f'{label}.source')
    require_equal(support['kind'], 'dion-catalogue-render-support', 'support.kind')
    require_equal(support['schemaVersion'], 1, 'support.schemaVersion')
    exported = {}
    for selected in spec['geometry']:
        key = selected['id']
        if key not in geometry:
            raise ValueError(f'{key}: missing required geometry')
        document = geometry[key]
        require_equal(document['kind'], 'dion-catalogue-geometry', f'{key}.kind')
        require_equal(document['schemaVersion'], 1, f'{key}.schemaVersion')
        row = document['geometry']
        require_equal(digest({k: v for k, v in row.items() if k != 'sha256'}),
                      selected['catalogueRecordSha256'], f'{key}.sha256')
        for field in ('id', 'family', 'record'):
            require_equal(row[field], selected[field], f'{key}.{field}')
        require_equal(row['sha256'], selected['catalogueRecordSha256'], f'{key}.sha256')
        variants = {v: copy.deepcopy(row['variants'][v]) for v in selected['variants']}
        require_equal(digest(variants), selected['selectedVariantsSha256'], f'{key}.selectedVariantsSha256')
        # Retain the whole source-record hash, plus the independently hashed actual subset.
        exported[key] = {'kind': 'dion-play-geometry', 'schemaVersion': 1, 'source': selected['source'],
                         'geometry': {**copy.deepcopy(row), 'variants': variants}}
    placements = {p['id']: p for p in catalogue['placements']}
    for p in spec['placements']:
        checked_record(placements[p['id']], p['sourceRecordSha256'], p['id'])
    cells = {(int(group), row['cell']): row for group, rows in catalogue['surfaceCells'].items() for row in rows}
    for cell in spec['surfaceCells']:
        checked_record(cells[cell['group'], cell['cell']], cell['sourceRecordSha256'],
                       f"surfaceCells.{cell['group']}.{cell['cell']}")
    structures = {s['slot']: s for s in catalogue['structures']}
    for s in spec['structures']:
        for k, v in s.items():
            require_equal(structures[s['slot']][k], v, f"structures.{s['slot']}.{k}")
    for p in spec['placements']:
        s = structures[p['slot']]
        floor = next(f for f in s['floorBindings'] if f['floor'] == 0)
        for k in ('geometry', 'variant', 'palette'):
            require_equal(p[k], floor[k], f"{p['id']}.{k}")
        require_equal(p['detail'], s['detail'], f"{p['id']}.detail")
        if p['variant'] not in exported[p['geometry']]['geometry']['variants']:
            raise ValueError(f"{p['id']}.variant: missing required form")
    selection = spec['renderSupportSelection']
    selected_support = {'kind': 'dion-play-support', 'schemaVersion': 1, 'source': 'catalogue-immutable'}
    for field, rows, id_key, record_key in [
        ('glyphs', selection['glyphs'], 'id', 'id'),
        ('palettes', selection['palettes'], 'index', 'index'),
        ('bodies', selection['bodySupportRecords'], 'body', 'body'),
        ('groups', selection['groupSupportRecords'], 'group', 'group')]:
        # The additive road grid was recovered after R7. It is outside this
        # reviewed selection; retain and check R7's original group record.
        selected_support[field] = {str(r[id_key]): checked_record(
                                  {k: v for k, v in support[field][str(r[record_key])].items() if k != 'roads'}
                                  if field == 'groups' else support[field][str(r[record_key])],
                                  r['sourceRecordSha256'], str(r[id_key])) for r in rows}
    for r in selection['sharedTableRecords']:
        selected_support[r['name']] = checked_record(support[r['name']], r['sourceRecordSha256'], r['name'])
    tokens = {}
    for token in selection['tokens']:
        key = token['token']
        checked_record(catalogue['lettering']['tokens'][key], token['sourceRecordSha256'], key)
        if token['kind'] == 'placement':
            strings = {r['range'][0]: r for r in token['stringSourceRanges']}
            decoded = support['tokens'][key]
            values = [('default', token['default'], decoded['default'])]
            require_equal(len(decoded['bindings']), len(token['bindings']), f'{key}.bindings.length')
            values.extend((f'bindings.{i}', pointer, value)
                          for i, (pointer, value) in enumerate(zip(token['bindings'], decoded['bindings'])))
            for name, pointer, value in values:
                pin = strings[pointer]
                encoded_string = bytes(value) + b'\0'
                lo, hi = (int(a[1:], 16) for a in pin['range'])
                require_equal(len(encoded_string), hi-lo, f'{key}.{name}.string.length')
                require_equal(hashlib.sha256(encoded_string).hexdigest(), pin['sha256'], f'{key}.{name}.string.sha256')
        # Frozen inspection text is deliberately excluded for live/animated buffers.
        tokens[key] = {**copy.deepcopy(token), **(copy.deepcopy(support['tokens'][key])
                      if token['kind'] in ('static', 'placement') else {})}
    selected_support['tokens'] = tokens
    keys = ('scope', 'groups', 'bodyPlacements', 'placements', 'structures', 'surfaceCells',
            'legacyModels', 'residents', 'services', 'postArrivalServiceBinding', 'workspaceSourcePins',
            'reachableScriptEntries', 'nonGeometryClosure', 'presentationGeometry', 'presentationSources',
            'skyBodies', 'skyDrawLists', 'spaceScan', 'renderSupportSelection', 'fieldDispositions', 'dispositionRules')
    metadata = {'kind': 'dion-play-promotion', 'schemaVersion': 1,
                **{k: copy.deepcopy(spec[k]) for k in keys},
                # Set by resident_models from the gameplay RAM; empty without it.
                'residentModels': copy.deepcopy(spec.get('residentModels', [])),
                'sources': {k: source_pin(v) for k, v in spec['sources'].items() if k != 'presentationInventory'},
                'geometry': [{k: copy.deepcopy(v) for k, v in g.items() if k != 'catalogueFileSha256'} for g in spec['geometry']]}
    for slot in metadata['structures']:
        original = structures[slot['slot']]
        binding = next(b for b in original['floorBindings'] if b['floor'] == 0)
        floor_rows = {f['floor']: f for f in original['floors']}
        require_equal(len(floor_rows), len(original['floorBindings']),
                      f"structures.{slot['slot']}.floors.length")
        floors = []
        for b in original['floorBindings']:
            f = floor_rows[b['floor']]
            require_equal(f['geometry'], b['geometry'],
                          f"structures.{slot['slot']}.floors.{b['floor']}.geometry")
            floors.append({**{k: copy.deepcopy(b[k]) for k in
                              ('floor', 'geometry', 'variant', 'palette', 'baseY', 'provenance')},
                           'geometrySlot': f['geometrySlot']})
        slot.update({'geometry': binding['geometry'], 'variant': binding['variant'],
                     'resolvedRecord': exported[binding['geometry']]['geometry']['record'],
                     'sourceRecordSha256': digest(original),
                     # `$560F4..$5614C`: the Floor Table the lift steps through, by Floor.
                     'floors': floors})
        for b in original['floorBindings']:
            if b['variant'] not in exported[b['geometry']]['geometry']['variants']:
                raise ValueError(f"slot {slot['slot']} Floor {b['floor']}: missing required form")
    return metadata, exported, selected_support


def require_range(ram: Ram, row: dict, label: str):
    lo, hi = (int(v[1:], 16) for v in row['range'])
    ram.require(lo, hi, row['sha256'], label)


def gameplay_records(spec: dict, ram: Ram, selected: dict, promoted_structures: list[dict] | None = None) -> dict:
    require_equal(ram.sha256, spec['sources']['gameplay-opening']['ramSha256'], 'gameplay-opening.ramSha256')
    for g in spec['geometry']:
        for r in g['sourceRanges']:
            require_range(ram, r, f"{g['id']}.sourceRanges")
    for row in spec['nonGeometryClosure']:
        if 'sourceRange' in row:
            require_range(ram, row['sourceRange'], row['id'])
    for rows in spec['presentationSources'].values():
        for row in rows:
            require_range(ram, row['sourceRange'], row['role'])
    for r in spec['initialStateRequirements']['ranges']:
        require_range(ram, r, 'initialStateRequirements')
    promoted_by_slot = {s['slot']: s for s in promoted_structures} if promoted_structures is not None else {}
    for s in spec['structures']:
        actual = resolve_structure(ram, s['slot'])
        for k in ('scale', 'palette', 'detail'):
            require_equal(actual[k], s['detailIndex'] if k == 'detail' else s[k], f"structures.{s['slot']}.{k}")
        if s['slot'] in promoted_by_slot:
            floor0 = next(f for f in promoted_by_slot[s['slot']]['floors'] if f['floor'] == 0)
            require_equal(actual['geometrySlot'], floor0['geometrySlot'], f"structures.{s['slot']}.geometrySlot")
        for p in spec['placements']:
            if p['slot'] == s['slot']:
                require_equal(hexaddr(actual['record']), selected[p['geometry']]['geometry']['record'],
                              f"structures.{s['slot']}.record")
    census = extract_objects(ram)
    reviewed = {r['slot']: r for r in spec['residents']}
    # Take and Drop can move any object into play, so every resident record is exported
    # whole (#756). The reviewed ones keep their record pins.
    residents = []
    for actual in census['objects']:
        r = reviewed.get(actual['slot'])
        if r is not None:
            checked_record(actual, r['initialRecordSha256'], f"residents.{r['slot']}.initial")
            require_equal(actual['modelRecord'], r['initialModelRecord'], f"residents.{r['slot']}.modelRecord")
        residents.append(actual)
    require_equal(sorted(set(reviewed) - {r['slot'] for r in residents}), [], 'residents.reviewed')
    bindings = {r['entry']: r['geometry'] for r in spec['legacyModels']}
    bindings.update({r['slot']: r['geometry'] for r in spec['residents'] if r['geometry'] is not None})
    bindings.update({r['slot']: r['geometry'] for r in spec['residentModels']})
    for cell in spec['surfaceCells']:
        for entry in cell['templates']:
            matching = [g['geometry']['id'] for g in selected.values()
                        if g['geometry']['family'] == 'model' and entry in g['geometry'].get('entries', [])]
            if len(matching) != 1:
                raise ValueError(f'template entry {entry}: missing or ambiguous Geometry Identity')
            bindings[entry] = matching[0]
    bindings[257] = 'model-031864'
    bindings[316] = 'model-032822'
    bindings[317] = 'model-036e00'
    if spec.get('busModel'):
        bindings[319] = spec['busModel']
    bindings.update({
        50: 'model-030f8e',
        53: 'model-031002',
        279: 'model-0381de',
        280: 'model-038282',
        320: 'model-03108a',
        321: 'model-031140',
    })
    for entry, geometry in bindings.items():
        selection_row = next(g for g in spec['geometry'] if g['id'] == geometry)
        require_equal(hexaddr(model_record(ram, entry)), selection_row['record'], f'modelBindings.{entry}.record')
    # Geometry is served only once, through the admitted selected forms. Model
    # selections are gameplay bindings, not a second copy of decoded geometry.
    # All mutable fields below read this RAM, never the inspection capture.
    initial_world = extract_world(ram, ram, pinned=False)
    initial = {'source': 'gameplay-opening', 'opening': initial_world['opening'], 'residents': residents,
               'carriedStack': census['carriedStack'], 'carry': carry_records(ram),
               'labels': {str(o['slot']): label for o in census['objects']
                          if (label := object_label(ram, o['slot'])) is not None},
               'bodyPhases': [ram.long(0x575A + 4*i) for i in range(32)],
               'flags': [ram.long(0x7270), ram.long(0x7274)],
               'availability': {str(i): ram.byte(0x7352+i) for i in spec['reachableScriptEntries']['ordinary']},
               # The REGISTRATION CARD's name `$759A`, its cursor `$6EC2` and the location
               # trigger's last candidate `$7282` (#1086).
               'registration': {'name': ram.bytes(0x759A, 0x75A4).decode('ascii'),
                                'cursor': ram.long(0x6EC2) - 0x759A, 'triggerCandidate': ram.byte(0x7282),
                                'sources': {'name': ram.slice(0x759A, 0x75A4), 'cursor': ram.slice(0x6EC2, 0x6EC6),
                                            'triggerCandidate': ram.slice(0x7282, 0x7283)}},
               # The last key the input routine took from the mailbox (`$56844`), which `if_key`
               # reads (#1099).
               'keyLatch': {'value': ram.byte(0x71FB), 'source': ram.slice(0x71FB, 0x71FC)},
               'vm': {'pc': hexaddr(ram.long(0x6EDA)), 'queue': ram.word(0x711C), 'wait': ram.word(0x7236),
                      'timer': ram.word(0x727E), 'timedTarget': ram.word(0x7280),
                      'busy': ram.word(0x723A), 'continuation': ram.word(0x7230), 'hold': ram.word(0x6FF46)},
               'view': {'eye': [ram.slong(a) for a in (0x7126, 0x712A, 0x712E)],
                        'roll': ram.word(0x7132), 'pitch': ram.word(0x7134), 'yaw': ram.word(0x7136),
                        'longitude': ram.word(0x70B4), 'latitude': ram.word(0x70B8),
                        'headSelector': ram.word(0x6FF4A), 'headCount': ram.word(0x6EA2),
                        'headProfile': ram.word(0x6EA4), 'headCursor': hexaddr(ram.long(0x6EA6))},
               'faceTokens': {key: {'output': ram.word(a), 'baseCursor': ram.word(a+2), 'alternateCursor': ram.word(b)}
                              for key, a, b in [('$A1', 0xB4FA, 0xB51E), ('$A5', 0xB602, 0xB61C)]},
               'liveTokens': {t['token']: cstring(ram, int(t['pointer'][1:], 16))
                              for t in spec['renderSupportSelection']['tokens'] if t['kind'] == 'live'}}
    # R8b supplies the coherent mutable-owner seed, including inactive carries.
    # It is exported from this already pinned RAM, not copied from a later flight.
    initial['playerZone'] = ram.word(0x70CE)
    initial['owners'] = observe(ram)
    initial['ownerWidths'] = {group: {name: width for name, (_, width) in fields.items()}
                              for group, fields in FIELDS.items()}
    initial['soundRegisters'] = [1, 0, 1, 0, 1, 0, 31, 254, 0, 0, 0, 0, 0, 0]
    initial['beaconGates'] = {str(value): bool(ram.byte(at) & 128) for value, at in [(5, 0x64BE), (4, 0x64C2)]}
    # `$4D05C..$4D061` DION NORTH mine-site cells (group 27), `$6E90` remaining count (6),
    # and `$57DA` opening structure-damage entry 0 (`8:$32`, #1173).
    initial['mineSites'] = {
        'group': 27,
        'cells': list(ram.bytes(0x4D05C, 0x4D062)),
        'remaining': ram.word(0x6E90),
        'source': ram.slice(0x4D05C, 0x4D062),
        'remainingSource': ram.slice(0x6E90, 0x6E92),
    }
    # `$4D2D8..$4D358` 64-entry ST RGB444 explosion debris fade ramp and `$6EEE` particle count
    # (read by `$4D0F0` `move.w ($6EEE).w, d6`, #1224).
    initial['debris'] = {
        'colours': [ram.word(0x4D2D8 + 2 * i) for i in range(64)],
        'coloursSource': ram.slice(0x4D2D8, 0x4D358),
        'particles': ram.word(0x6EEE),
        'particlesSource': ram.slice(0x6EEE, 0x6EF0),
    }
    initial['structureDamage'] = [{
        'group': ram.byte(0x57DA),
        'cell': ram.byte(0x57DB),
        'word': ram.word(0x57DC),
        'level': ram.byte(0x57DE),
        'door': ram.byte(0x57DF),
    }]
    initial['structureDamageSource'] = ram.slice(0x57DA, 0x57E0)
    return {'initial': initial, 'modelBindings': bindings,
            'modelBindingSources': {str(e): ram.slice(ram.long(0x4BD10)+2*e, ram.long(0x4BD10)+2*e+2) for e in sorted(bindings)},
            'blinkPhase': {entry: ram.word(0x54400 + 4*int(entry)) for entry, key in bindings.items()
                           if (selected[key]['geometry'].get('header') or {}).get('op') == 3}}


def object_label(ram: Ram, slot: int) -> str | None:
    """The sixteen characters before a model record, which the panel shows for the head object."""
    record = model_record(ram, slot)
    name = ram.bytes(record - 16, record)
    return name.decode('ascii') if all(32 <= b < 127 for b in name) else None


def carry_records(ram: Ram) -> dict:
    """The Carried Stack's other owners: capacity `$7098`, the BRIEFCASE store count `$563A`
    and the label scroll `$4E394`."""
    return {'capacity': ram.word(0x7098), 'store': ram.word(0x563A), 'scroll': ram.word(0x4E394)}


def palette_row(support: dict, index: int) -> dict:
    """A palette's selection row, as R7 selected Floor 0's palettes."""
    record = support['palettes'][str(index)]
    return {'address': record['address'], 'disposition': 'recovered', 'entries': len(record['day']),
            'index': index, 'source': 'catalogue-immutable', 'sourceRange': copy.deepcopy(record['provenance']),
            'sourceRecordSha256': digest(record)}


def empty_forms(row: dict, variants) -> bool:
    return not any(isinstance(v, list) and v for name in variants
                   for k, v in row['variants'][name].items() if k in ('primitives', 'walls', 'vertices', 'plan'))


def body_records(catalogue: dict, support: dict, load, body: str) -> dict:
    """Every record a Body's admission selects from the Catalogue, by the rule METIS's and
    TOLOSA's reviewed selection follows (#1066): the Body and its islands, each island's group
    and its 256 cells, each placement at Floor 0 and its structure slot, and the geometry,
    forms and palettes these draw. Lift Floors and resident models are added later, by
    `floor_tables` and `resident_models`."""
    record = next(b for b in catalogue['bodies'] if b['id'] == body)
    islands = {i['id'] for i in record['islands']}
    groups = sorted({i['group'] for i in record['islands']})
    structures = {s['slot']: s for s in catalogue['structures']}
    reasons: dict[str, list[str]] = {}
    forms: dict[str, set[str]] = {}

    def select(key, reason, names=None):
        reasons.setdefault(key, []).append(reason)
        forms.setdefault(key, set()).update(names or [])

    for island in record['islands']:
        select(island['geometry'], island['id'], ['base'])
    placements, palettes = [], set()
    for p in sorted((p for p in catalogue['placements'] if p['body'] == body), key=lambda p: p['id']):
        s = structures[int(p['structure'].removeprefix('slot-'))]
        floor = next(f for f in s['floorBindings'] if f['floor'] == 0)
        placements.append({**copy.deepcopy(p), 'detail': s['detail'], 'disposition': 'recovered', 'floor': 0,
                           'geometry': floor['geometry'], 'palette': floor['palette'],
                           'sourceRecordSha256': digest(p), 'variant': floor['variant']})
        select(floor['geometry'], f"{p['id']} Floor 0", [floor['variant']])
        select(s['detail'], f"{p['id']} detail", ['base'])
        palettes.add(floor['palette'])
    cells, templates = [], {}
    for group in groups:
        for c in catalogue['surfaceCells'][str(group)]:
            cells.append({**copy.deepcopy(c), 'disposition': 'recovered', 'group': group,
                          'sourceRecordSha256': digest(c)})
            # `ground` is drawn in the cell's transform. `selected` is the class's choice before
            # an authored override and is drawn only when no override replaces it, so it is
            # served a form only then (Eris overrides pieces in transforms 5 and 7, which the
            # original never draws).
            form = f"transform={c['transform']}"
            select(c['ground'], f'group {group} surfaceCells ground', [form])
            select(c['selected'], f'group {group} surfaceCells selected', [] if 'override' in c else [form])
            for entry in c['templates']:
                templates.setdefault(entry, set()).add(group)
    models = {g['id']: load(g['id'])['geometry'].get('entries', [])
              for g in catalogue['geometryIndex'] if g['family'] == 'model'} if templates else {}
    for entry, by in sorted(templates.items()):
        matching = [key for key, entries in models.items() if entry in entries]
        if len(matching) != 1:
            raise ValueError(f'{body} template entry {entry}: missing or ambiguous Geometry Identity')
        for group in sorted(by):
            select(matching[0], f'group {group} surfaceCells template models', ['base'])
    geometry = {}
    for key in sorted(reasons):
        row = load(key)['geometry']
        names = sorted(forms[key])
        geometry[key] = {
            'catalogueRecordSha256': row['sha256'],
            'disposition': 'recovered-empty' if empty_forms(row, names) else 'recovered',
            'family': row['family'], 'id': key, 'record': row['record'],
            'selectedVariantsSha256': digest({v: row['variants'][v] for v in names}),
            'selectionReasons': sorted(set(reasons[key])), 'source': 'catalogue-immutable',
            'sourceRanges': [json.loads(r) for r in sorted({json.dumps(row['variants'][v]['provenance'], sort_keys=True)
                                                           for v in names})],
            'variants': names}
    pins = lambda record, sources: [{'source': source, 'sourceRange': copy.deepcopy(r)}
                                    for r, source in zip(record['provenance'], sources)]
    group_support = []
    for group in groups:
        g = {k: v for k, v in support['groups'][str(group)].items() if k != 'roads'}
        group_support.append({'disposition': 'recovered', 'group': group,
                              'sourceRanges': pins(g, ['catalogue-immutable'] * 3 + [f'catalogue-workspace-group-{group}']),
                              'sourceRecordSha256': digest(g),
                              'usage': 'own recovered group land/road/sky binding; do not copy workspace mutable residence/state into play'})
    b = support['bodies'][body]
    return {
        'bodyPlacement': {k: copy.deepcopy(v) for k, v in record.items() if k != 'geometry'},
        'groups': [copy.deepcopy(a) for a in catalogue['areas'] if a['group'] in groups and set(a['islands']) & islands],
        'placements': placements,
        'structures': [{k: copy.deepcopy(v) for k, v in structures[slot].items()
                        if k not in ('floorBindings', 'floors', 'pitch')}
                       for slot in sorted({int(p['structure'].removeprefix('slot-')) for p in placements})],
        'surfaceCells': cells, 'geometry': geometry, 'palettes': sorted(palettes),
        'bodySupport': {'body': body, 'disposition': 'recovered', 'sourceRanges': pins(b, ['catalogue-immutable'] * 3),
                        'sourceRecordSha256': digest(b),
                        'usage': 'own sky/sea data and setup-reader evidence; land/road composition uses selected group binding'},
        'groupSupport': group_support}


def admit_bodies(spec: dict, catalogue: dict, support: dict, load) -> None:
    """Admit each Body in `bodyAdmissions` whole, by `body_records`' rule (ADR 0075, #1066).

    A record already selected for an earlier Body is shared, with its forms and reasons merged."""
    for admission in spec.get('bodyAdmissions', []):
        body = admission['body']
        if any(b['id'] == body for b in spec['bodyPlacements']):
            raise ValueError(f'{body}: already admitted')
        r = body_records(catalogue, support, load, body)
        # The rule's output is reviewed once and pinned, so Catalogue drift fails the export.
        require_equal(digest(r), admission['recordsSha256'], f'{body}.recordsSha256')
        require_equal(r['bodyPlacement']['offset'], admission['offset'], f'{body}.offset')
        require_equal(sorted(p['group'] for p in admission['workspaceSourcePins']),
                      sorted(g['group'] for g in r['groups']), f'{body}.workspaceSourcePins')
        def merge_keyed(existing: list[dict], incoming: list[dict], key_fn, label: str) -> list[dict]:
            by_key = {key_fn(row): row for row in existing}
            for row in incoming:
                k = key_fn(row)
                if k in by_key:
                    require_equal(by_key[k], row, f'{body}.{label}.{k}')
                else:
                    by_key[k] = row
            return [by_key[k] for k in sorted(by_key)]

        spec['bodyPlacements'] = sorted([*spec['bodyPlacements'], r['bodyPlacement']], key=lambda b: b['offset'])
        spec['groups'] = merge_keyed(spec['groups'], r['groups'], lambda g: g['group'], 'groups')
        spec['placements'] = sorted([*spec['placements'], *r['placements']], key=lambda p: p['id'])
        spec['structures'] = merge_keyed(spec['structures'], r['structures'], lambda s: s['slot'], 'structures')
        spec['surfaceCells'] = merge_keyed(
            spec['surfaceCells'], r['surfaceCells'], lambda c: (c['group'], c['cell']), 'surfaceCells'
        )
        spec['workspaceSourcePins'] = merge_keyed(
            spec['workspaceSourcePins'],
            copy.deepcopy(admission['workspaceSourcePins']),
            lambda p: p['group'],
            'workspaceSourcePins',
        )
        scope = spec['scope']
        scope['drawableBodies'] = sorted([*scope['drawableBodies'], body])
        scope['workspaceGroups'] = sorted(set(scope['workspaceGroups']) | {g['group'] for g in r['groups']})
        selected = {g['id']: g for g in spec['geometry']}
        for key, row in r['geometry'].items():
            old = selected.get(key)
            if old is None:
                if not row['variants']:
                    raise ValueError(f'{key}: selected by {body} but drawn by no admitted cell')
                selected[key] = row
                continue
            names = sorted(set(old['variants']) | set(row['variants']))
            if names != old['variants']:
                full = load(key)['geometry']
                old['variants'] = names
                old['selectedVariantsSha256'] = digest({v: full['variants'][v] for v in names})
                old['sourceRanges'] = [json.loads(x) for x in sorted({json.dumps(full['variants'][v]['provenance'], sort_keys=True)
                                                                     for v in names})]
                old.pop('catalogueFileSha256', None)
            old['selectionReasons'] = sorted(set(old['selectionReasons']) | set(row['selectionReasons']))
        spec['geometry'] = [selected[k] for k in sorted(selected)]
        selection = spec['renderSupportSelection']
        have = {p['index'] for p in selection['palettes']}
        for index in r['palettes']:
            if index in have:
                continue
            selection['palettes'].append(palette_row(support, index))
        selection['palettes'].sort(key=lambda p: p['index'])
        selection['bodySupportRecords'] = sorted([*selection['bodySupportRecords'], r['bodySupport']], key=lambda b: b['body'])
        selection['groupSupportRecords'] = merge_keyed(
            selection['groupSupportRecords'], r['groupSupport'], lambda g: g['group'], 'groupSupport'
        )


def sky_draw_list(ram: Ram, offset: int) -> dict:
    """The sky list that Body entry `$5A15E..$5A27C` copies from long `$782A + offset` into
    `$6FAA` ([world frontier](../../../docs/research/mercenary-iii-object-interaction-r3-world-frontier.md)):
    Body offsets, ending at `$FF` ([presentation](../../../docs/research/mercenary-iii-tourcraft-presentation.md))."""
    at = ram.long(0x782A + offset)
    end = ram.data.index(0xFF, at)
    return {'bodyIndices': [b // 4 for b in ram.bytes(at, end)], 'pointer': hexaddr(at, 4)}


def admit_sky(spec: dict, ram: Ram) -> None:
    """Each admitted Body's sky list, by the rule that reproduces R7's METIS and TOLOSA lists."""
    for b in spec['bodyPlacements']:
        name = b['name'].lower()
        if name in spec['skyDrawLists']:
            require_equal(sky_draw_list(ram, b['offset']), spec['skyDrawLists'][name], f'skyDrawLists.{name}')
        else:
            spec['skyDrawLists'][name] = sky_draw_list(ram, b['offset'])


def workspace_pins(spec: dict, root: Path) -> None:
    """Each admitted group's builder result `$4CF0..$50F0`, in the census capture its source names."""
    for pin in spec['workspaceSourcePins']:
        source = spec['sources'][f"catalogue-workspace-group-{pin['group']}"]
        require_equal(source['ramSha256'], pin['ramSha256'], f"workspaceSourcePins.{pin['group']}.ramSha256")
        ram = Ram.load(root / source['path'])
        require_equal(ram.sha256, pin['ramSha256'], f"{source['path']}.sha256")
        require_range(ram, pin, f"workspaceSourcePins.{pin['group']}")


def lettering_tokens(value) -> set[int]:
    """Every token (`$80..`) a form's lettering draws, which the reader `$55188..$55204` looks up
    through the table `$B230` (`world.TOKEN_TABLE`)."""
    if isinstance(value, dict):
        found = {t for t in value['text'] if isinstance(t, int) and t >= 0x80} if isinstance(value.get('text'), list) else set()
        return found.union(*(lettering_tokens(v) for v in value.values()))
    if isinstance(value, list):
        return set().union(*(lettering_tokens(v) for v in value))
    return set()


def admit_tokens(spec: dict, ram: Ram, catalogue: dict, support: dict, load) -> None:
    """Select every token a selected form draws that the reviewed selection lacks (#1066), as R7
    selected its tokens: the Catalogue record, and the pointer word at `$B230 + 4·(token − $80)`
    in the gameplay opening. A live token keeps no opening text: play reads it from the opening.
    A static token's string is pinned in the opening when it equals the Catalogue's; where the
    opening holds other text (`$9C`, `$A6`), the game writes that buffer, so it is selected as
    live, with its writers unrecovered. Placement and animated tokens need review."""
    selection = spec['renderSupportSelection']
    have = {t['token'] for t in selection['tokens']}
    used = set()
    for g in spec['geometry']:
        used |= lettering_tokens([load(g['id'])['geometry']['variants'][v] for v in g['variants']])
    for token in sorted(used):
        key = f'${token:02X}'
        if key in have:
            continue
        record = catalogue['lettering']['tokens'][key]
        at = TOKEN_TABLE + 4 * (token - 0x80)
        require_equal(hexaddr(ram.long(at)), record['pointer'], f'{key}.pointer')
        row = {'disposition': 'recovered', 'kind': record['kind'], 'pointer': record['pointer'],
               'pointerSource': 'gameplay-opening', 'pointerSourceRange': ram.slice(at, at + 4),
               'source': 'catalogue-immutable', 'sourceRecordSha256': digest(record), 'token': key}
        pointer = int(record['pointer'][1:], 16)
        if record['kind'] == 'static' and cstring(ram, pointer) == support['tokens'][key]['default']:
            row.update({'stringSource': 'gameplay-opening',
                        'stringSourceRanges': [ram.slice(pointer, pointer + len(record['text']) + 1)]})
        elif record['kind'] in ('live', 'static'):
            row.update({'kind': 'live', 'operands': copy.deepcopy(record.get('operands', [])),
                        'mutableValueSource': 'gameplay state through evidenced header/placement/live writers, '
                                              'not frozen Catalogue opening text' if record['kind'] == 'live' else
                                              'gameplay opening; the Catalogue capture holds other text, writers unrecovered'})
        else:
            raise ValueError(f'{key}: a {record["kind"]} token needs a reviewed selection')
        selection['tokens'].append(row)
    selection['tokens'].sort(key=lambda t: t['token'])


def resident_models(spec: dict, ram: Ram, catalogue: dict, load) -> None:
    """Bind the opening model of every object resident on an admitted Body, and of every carried
    object, since Take and Drop can bring any of them into view (#756). The Catalogue record's
    own digest and its source ranges in the pinned RAM stand in for a reviewed row."""
    bodies = {b['offset'] for b in spec['bodyPlacements']}
    bound = {r['slot'] for r in spec['residents'] if r['geometry'] is not None}
    # The island binds place these service slots on an admitted Body (#1067), wherever the
    # opening leaves them: each admitted group's passenger rows and bus slots.
    services = set()
    for g in spec['scope']['workspaceGroups']:
        listed = service_list(ram, g)
        services |= {row['slot'] for row in passenger_rows(ram, g) + listed['buses'] + listed['taxis']}
    objects = {o['slot']: o for o in catalogue['objects']}
    selected = {g['id'] for g in spec['geometry']}
    rows = []
    for o in extract_objects(ram)['objects']:
        if not o['hasModel'] or o['slot'] in bound:
            continue
        if o['bodyOffset'] not in bodies and o['residence'] != 'carried' and o['slot'] not in services:
            continue
        key = objects[o['slot']]['geometry']
        row = load(key)['geometry']
        require_equal(row['record'], o['modelRecord'], f"residentModels.{o['slot']}.record")
        rows.append({'slot': o['slot'], 'geometry': key})
        if key in selected:
            continue
        selected.add(key)
        spec['geometry'].append({
            'catalogueRecordSha256': row['sha256'], 'disposition': 'recovered', 'family': row['family'],
            'id': key, 'record': row['record'], 'selectedVariantsSha256': digest(row['variants']),
            'selectionReasons': [f"resident {o['slot']} model"], 'source': 'catalogue-immutable',
            'sourceRanges': copy.deepcopy(row['provenance']), 'variants': sorted(row['variants'])})
    # `$51BEE` gives each installed bus the model word `($4BD10)+$27E`, entry 319 (BUS), which
    # is slot 16's own TAXI model only on METIS and TOLOSA.
    if services:
        row = load(BUS_MODEL)['geometry']
        require_equal(row['record'], hexaddr(model_record(ram, 319)), 'busModel.record')
        if BUS_MODEL not in selected:
            raise ValueError(f'{BUS_MODEL}: the bus model is not selected by a bus slot')
    spec['busModel'] = BUS_MODEL if services else None
    for key, reason in (
        ('model-030f8e', 'player projectile 50'),
        ('model-031002', 'hostile encounter incoming shot 53'),
        ('model-031140', 'hostile encounter ATTACK SHIP 321'),
        ('model-031864', 'timed detonator armed explosive 257'),
        ('model-032822', 'pickup model-swap-B replacement 316'),
        ('model-036e00', 'location-trigger model-swap-A replacement 317'),
    ):
        if key not in selected:
            row = load(key)['geometry']
            spec['geometry'].append({
                'catalogueRecordSha256': row['sha256'], 'disposition': 'recovered', 'family': row['family'],
                'id': key, 'record': row['record'], 'selectedVariantsSha256': digest(row['variants']),
                'selectionReasons': [reason], 'source': 'catalogue-immutable',
                'sourceRanges': copy.deepcopy(row['provenance']), 'variants': sorted(row['variants'])})
    spec['residentModels'] = rows


def floor_tables(spec: dict, catalogue: dict, support: dict, load) -> None:
    """Select every Floor each promoted structure's Floor Table binds, since a lift can carry
    the player to any of them (#835): the Floor's structure in its bound scale, and its palette
    when the alias record leaves its own palette zero (`$56DB4`)."""
    slots = {s['slot'] for s in spec['structures']}
    variants: dict[str, set[str]] = {}
    palettes = set()
    for s in catalogue['structures']:
        if s['slot'] in slots:
            for b in s['floorBindings']:
                variants.setdefault(b['geometry'], set()).add(b['variant'])
                palettes.add(b['palette'])
    for g in spec['geometry']:
        if g['id'] in variants and not variants.pop(g['id']) <= set(g['variants']):
            raise ValueError(f"{g['id']}: a Floor needs a variant the selection lacks")
    for key, names in sorted(variants.items()):
        row = load(key)['geometry']
        spec['geometry'].append({
            'catalogueRecordSha256': row['sha256'], 'disposition': 'recovered', 'family': row['family'],
            'id': key, 'record': row['record'],
            'selectedVariantsSha256': digest({v: row['variants'][v] for v in sorted(names)}),
            'selectionReasons': ['Floor above 0'], 'source': 'catalogue-immutable',
            'sourceRanges': [json.loads(r) for r in sorted({json.dumps(row['variants'][v]['provenance'],
                                                                    sort_keys=True) for v in names})],
            'variants': sorted(names)})
    selected = {r['index'] for r in spec['renderSupportSelection']['palettes']}
    for index in sorted(palettes - selected):
        spec['renderSupportSelection']['palettes'].append(palette_row(support, index))


def cstring(ram: Ram, at: int) -> list[int]:
    end = ram.data.index(0, at)
    if end - at > 256:
        raise ValueError(f'{hexaddr(at)}: invalid selected token length')
    return list(ram.bytes(at, end))


def pickup_scripts(ram: Ram, statics: dict) -> dict:
    """Close pickup graphs over calls, both branches and direct timed continuations (#794).

    ORE sets flag22, admitting the previously excluded mining continuation as well.
    Each site is decoded once, including PCB's repeating timed edge.
    """
    return script_graph(ram, statics, (28, 115, 24), (0x75C01,), 'pickup-responses')


# Registration (`$0F`) is started by the REGISTRATION CARD (`$567AE`), not a location-trigger row;
# its flag 10 makes the election result's candidate branch `$75BA6` reachable (#1086).
VESTA_REGISTRATION_SCRIPTS = (0x0F,)
# BALLOT PAPER (`162`/`190`) vote dispatch (`$55AD8..$55AFC`, #1182): `$02` (vote for Bil, -15%)
# and `$03` (other choices, or second-vote `BALLOT FRAUD` disqualification).
BALLOT_SCRIPTS = (0x02, 0x03)
# Endgame scripts (#1173, #1195, #1201): `$11` (Timed Detonator detonation newsflash), `$12`
# (Gun Crazy Candidate shoot-out penalty), `$76` (Bankrupt Bil / Bacchus Casino ending), `$79`
# (DION NORTH mine-site destruction & Bil's pursuit), `$7A` (Blow it up game-won ending), `$81`
# (Blast Bil's Battle Craft Fleet ending).
ENDGAME_SCRIPTS = (0x11, 0x12, 0x76, 0x79, 0x7A, 0x81)
# All 13 encounter pair programmes (`$6E50..$6E83`, 90 total craft) are admitted (#1201):
# Body-Entry programmes 0 (TOLOSA), 4 (PAN), 8 (THALIA), 12 (PERSEUS), plus Script `$2A`
# programmes 16..48 (un-gating Location Triggers 136, 137, 140, 142, 143).
ADMITTED_ENCOUNTER_PROGRAMMES = (0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48)
# Base scripts whose availability bytes `$7352+n` are tracked alongside admitted Location Triggers.
BASE_AVAILABILITY_SCRIPTS = (25, 51, 52, 41, 42, 119, 19, 28, 115, 24, *VESTA_REGISTRATION_SCRIPTS, *BALLOT_SCRIPTS, *ENDGAME_SCRIPTS)
# 68000 handler pins for opcodes introduced by Location Trigger scripts (#1131, ADR 0002).
LOCATION_TRIGGER_HANDLER_PINS = (
    ('op $10 (set_flag)', 0x52CCA, 0x52D18, 'd15fdc2a62012949a825b87b8069ffebe9ba9b1f51fe4c01aca33c709af6c4af'),
    ('op $1C (set_71FA)', 0x52EB4, 0x52EC0, '3850b01403db23a08655268cc47eae168825b624f0a60dc39180bd02951cca35'),
    ('op $27 (model_swap_a)', 0x52F6A, 0x52F9A, '1ec130996e316ff6ebe72b5ec8b0fa817189015f0a5d0f858debea7882992ed7'),
)


def location_trigger_scripts(ram: Ram, statics: dict, triggers: list[dict]) -> tuple[list[int], list[int], dict]:
    """Export all Location Trigger scripts referenced by admitted groups by rule (#1131, ADR 0075).

    Any script whose closure executes `$2A` (`set_6FF48`) with an encounter programme outside
    `ADMITTED_ENCOUNTER_PROGRAMMES` is gated out so entering its cell stays inert instead of
    throwing `'Excluded encounter programme'`. When the admitted closure sets any advertising
    flag 0..5, `$52CCA` implicitly requests script `$10` once all six are set, so `$10` is
    included in the closure too."""
    admitted, gated = [], []
    for script in sorted({r['script'] for g in triggers for r in g['rows']}):
        graph = script_graph(ram, statics, (script,), (), f'trigger-{script}')
        hostile = any(
            ins['op'] == '$2A' and (0xFF ^ int(ins['operands'][0][1:], 16)) not in ADMITTED_ENCOUNTER_PROGRAMMES
            for ins in graph['instructions']
        )
        (gated if hostile else admitted).append(script)
    graph = script_graph(ram, statics, admitted, (), 'location-triggers')
    if any(
        ins['op'] == '$10' and int(ins['operands'][0][1:], 16) < 6
        for ins in graph['instructions']
    ) and 0x10 not in admitted:
        admitted = sorted([*admitted, 0x10])
        graph = script_graph(ram, statics, admitted, (), 'location-triggers')
    return admitted, gated, graph


def script_graph(ram: Ram, statics: dict, entries, seeds, name: str) -> dict:
    """Close the scripts from `entries` (and `seeds`) over fall-through, calls, both branches
    and direct timed continuations, decoding each site once."""
    pending = [BASE + ram.word(ENTRY_TABLE + 2*i) for i in entries] + list(seeds)
    instructions = {}
    while pending:
        at = pending.pop()
        if at in instructions:
            continue
        ins = decode_instruction(ram, at, statics)
        if ins.get('unknown'):
            raise ValueError(f'pickup script: unknown instruction at {hexaddr(at)}')
        instructions[at] = ins
        op = int(ins['op'][1:], 16)
        if op not in (0, 3, 5, 8, 9, 0x1A):
            pending.append(ins['end'])
        if op in (3, 4):
            pending.append(int(ins['operands'][0]['address'][1:], 16))
        if 'target' in ins:
            pending.append(int(ins['target'][1:], 16))
        if op == 0x26:
            pending.append(BASE + int(ins['operands'][1][1:], 16))
    ordered = []
    for at, ins in sorted(instructions.items()):
        ins.pop('end')
        ordered.append(ins)
    return {'id': name, 'aligned': True, 'unknown_opcodes': [],
            'instructions': ordered}


# The keymap the category-7 panel `$567DE` reads: an ST scancode `$00..$39` to a character,
# 0 for none and 8 for Backspace (#1086).
KEYMAP = (0x56AA2, 0x56ADC)


def location_triggers(spec: dict, root: Path) -> list[dict]:
    """Each admitted group's location-trigger table at `[$70FC]` in its census capture (#1086):
    four-byte rows of cell, region, Floor and script, to a zero cell. `$5B6BE` reads region 0
    as any indoor region and a negative Floor as any Floor; `$55FE4` reads region `$FF` rows
    on a surface cell change."""
    out = []
    for pin in spec['workspaceSourcePins']:
        source = spec['sources'][f"catalogue-workspace-group-{pin['group']}"]
        ram = Ram.load(root / source['path'])
        lo = p = ram.long(0x70FC)
        rows = []
        while ram.byte(p):
            cell, region, floor, script = ram.bytes(p, p + 4)
            rows.append({'cell': cell, 'region': region, 'floor': floor, 'script': script})
            p += 4
        out.append({'group': pin['group'], 'rows': rows, 'source': ram.slice(lo, p + 1)})
    return out


# The tables an island's services read, and the routines whose rules play reproduces
# (#1067; restricted/mercenary-iii-1067/notes/service-publisher.md "Pins", extended through
# `$42BD8` for group 50's bus 16 list per #1134,
# docs/research/mercenary-iii-clotho-body-landing.md#workspace-clotho-new-town-and-bus-16).
ISLAND_SERVICE_PINS = (
    ('passenger rows', 0x51A4E, 0x51B7E, 'b3c8ca5af2e5520ab7bfa5001e911748cb986f86752d6763d923477c957882ad'),
    ('group lists', 0x41800, 0x42BD8, '6eb32ac5e09628440e3d9400632bbc29e3ff3861091e05f55fb70a3f90b9efb6'),
    ('height sequences', 0x51CA2, 0x51CDA, '43c569b9d7c990bb58f7765aa315f488e7a5119960597f0b16b8624c774e5f52'),
    ('service pass', 0x518F0, 0x5191C, 'e432e00f16b6a3d77afac3ffb9f2a61be3b178b555c4490567a52dc5b2fffbaa'),
    ('row placer', 0x51B82, 0x51BEE, '7da0f8004bae45f4570cae5d8207ba46caf227b7024fb471139fc67f86b5c5f8'),
    ('list install', 0x51BEE, 0x51CA2, '6a0d07f0c41995a572eb5b7962fcf14086bb5a97e79193ecaab36246527bd26a'),
    ('dwell steps', 0x51CDE, 0x51DA8, '15092d9a383b224ae048b85b6fbf0710205860e539aa1a963014650bf2f98e8f'),
    ('bus step and move', 0x51DA8, 0x51E24, 'f166ca408fd450284eb62f4ed708a16714be4aea9b453352697e1471d00dae8d'),
    ('next point', 0x51F40, 0x52030, 'cd79fbdcb798d1f51c5b395d89a8b91dac7d7ddf28e99fa6c61dae8c59a9b419'),
    ('cell and zone', 0x59E90, 0x59EF0, 'a643c0e12e5e098686ad782e3584e24de908c610af6139b6bcf7d14e860379c3'))
PASSENGER_ROWS, POSE_RECORDS, GROUP_LISTS = 0x51A4E, 0x663B2, 0x41800
DESCENT, RISE, HEIGHTS_END = 0x51CA2, 0x51CB7, 0x51CC5
SERVICE_SLOTS = range(16, 28)
BUS_MODEL = 'model-02f5d0'


def passenger_rows(ram: Ram, group: int) -> list[dict]:
    """`$51B82`: every 16-byte row of `$51A4E` (to a zero word) whose group word is `group`.

    `+2` resident offset (slot×4), `+4` cell, `+5` zone, `+6` offset of a pose record from
    `$663B2` (X long, Z long, heading word; Y is cleared), `+8` word whose low byte is the
    message id (`$6D61+o`), `+$A` fare long (`$6DA0+o`), `+$E` descriptor (`$6D62+o`; head =
    descriptor / 2). The yaw byte `$6C1C+o` is `(heading >> 2) & $FF`."""
    out, at = [], PASSENGER_ROWS
    while ram.word(at):
        if ram.word(at) == group:
            offset, pose = ram.word(at + 2), POSE_RECORDS + ram.word(at + 6)
            if offset % 4 or not 12 <= offset // 4 <= 15:
                raise ValueError(f'{hexaddr(at)}: passenger row outside slots 12..15')
            if ram.byte(at + 8) or ram.word(at + 14) & 1:
                raise ValueError(f'{hexaddr(at)}: unexpected message or descriptor word')
            heading = ram.word(pose + 8)
            out.append({'slot': offset // 4, 'cell': ram.byte(at + 4), 'zone': ram.byte(at + 5),
                        'x': ram.long(pose), 'z': ram.long(pose + 4), 'heading': heading,
                        'yaw': (heading >> 2) & 0xFF, 'descriptor': ram.word(at + 14),
                        'head': ram.word(at + 14) >> 1, 'fare': ram.long(at + 10),
                        'message': ram.byte(at + 9), 'source': ram.slice(at, at + 16),
                        'poseSource': ram.slice(pose, pose + 10)})
        at += 16
    return out


def service_list(ram: Ram, group: int) -> dict:
    """`$51BEE`: the group's list at `$41800 + word[$41802 + 2·group]`, one record per slot from 16.

    A record is a rate word (0 ends the list), then for a bus (rate > 0) a route-number word,
    then route byte pairs (x = b0 & 15, z = b1 & 15, control = b1 >> 4) to a negative word.
    A taxi record (rate < 0) has a metadata long and a fare long in place of the route number:
    the fare is BCD hundredths of cash taken each tick the player is aboard (#1259).
    Eris's lists hold only buses, VESTA's Politburo City only taxis (#1085)."""
    pointer = GROUP_LISTS + 2 + 2 * group
    start = at = GROUP_LISTS + ram.word(pointer)
    buses, taxis = [], []
    for slot in SERVICE_SLOTS:
        rate = ram.sword(at)
        if rate == 0:
            at += 2
            break
        record = at
        if rate < 0:
            metadata, fare, at = ram.long(at + 2), ram.long(at + 6), at + 10
        else:
            number, at = ram.word(at + 2), at + 4
        route = []
        while ram.sword(at) >= 0:
            if ram.byte(at) >> 4:
                raise ValueError(f'{hexaddr(at)}: route x byte has a high nibble')
            route.append({'x': ram.byte(at) & 15, 'z': ram.byte(at + 1) & 15, 'control': ram.byte(at + 1) >> 4})
            at += 2
        at += 2
        if len(route) < 2:
            raise ValueError(f'{hexaddr(record)}: a route needs two points')
        if rate < 0:
            taxis.append({'slot': slot, 'rate': rate, 'metadata': metadata, 'fare': fare, 'route': route,
                          'source': ram.slice(record, at)})
        else:
            buses.append({'slot': slot, 'rate': rate, 'routeNumber': number, 'route': route,
                          'source': ram.slice(record, at)})
    return {'list': hexaddr(start), 'pointerSource': ram.slice(pointer, pointer + 2),
            'source': ram.slice(start, at), 'buses': buses, 'taxis': taxis}


# The taxis' Driver Scripts (#1262). At Start, `$4DBF4` scans the 4-byte records at
# `$41800 + word[$41800]` (to a zero key) for the ridden taxi's key `$6ECF` (its metadata's low
# byte), origin `$71F5` and destination `$6EBC`, each stored nibble-swapped, zero for any. It
# requests each match's script through `$55A1A` until one is available. Opcode `$2B`
# (`$52F3E`) tests that the player is a passenger (`$6EB3` bit 6) of a taxi (`$6CBC` < 0).
DRIVER_SCRIPT_PINS = (
    ('start lookup', 0x4DBF4, 0x4DC3C, '42edff16be360aa35896326a8671ea9cea2e1f20db4c7e167f2eee138e071ac2'),
    ('script request', 0x55A08, 0x55A7E, 'c3d767b89b67dcf80f6546c069558b614b37a5e854eaea55081fe2d77f5fa1bb'),
    ('op $2B (if_taxi_passenger)', 0x52F3E, 0x52F54, 'effaf5f2681bc7b974d2240db17726bfa46981c73bc5b1aab04872efce32163f'))

def nibble_swap(value: int) -> int:
    return ((value & 15) << 4) | (value >> 4)


def driver_records(spec: dict, ram: Ram) -> dict:
    """The narrative records of the keys Dion's taxis carry, in table order, with origin and
    destination as cell codes (0 for any)."""
    pins = [{'role': role, **ram.require(lo, hi, sha, role)} for role, lo, hi, sha in DRIVER_SCRIPT_PINS]
    keys = {t['metadata'] & 0xFF for g in spec['scope']['workspaceGroups'] for t in service_list(ram, g)['taxis']}
    start = at = GROUP_LISTS + ram.word(GROUP_LISTS)
    records = []
    while ram.byte(at):
        key, origin, destination, script = ram.bytes(at, at + 4)
        if key in keys:
            records.append({'key': key, 'origin': nibble_swap(origin), 'destination': nibble_swap(destination),
                            'script': script})
        at += 4
    if not records or keys - {r['key'] for r in records}:
        raise ValueError(f"driverScripts: keys without records {sorted(keys - {r['key'] for r in records})}")
    return {'pins': pins, 'records': records, 'source': ram.slice(start, at + 1)}


def island_services(spec: dict, ram: Ram) -> dict:
    """The services each admitted island's bind installs (#1067): `$51B82`'s passenger rows
    and `$51BEE`'s bus list, for every admitted workspace group, and
    the shared height sequences the bus step `$51DA8` writes: descent `$51CA2` and rise
    `$51CB7`, each ending at `$FF`."""
    pins = [{'role': role, **ram.require(lo, hi, sha, role)} for role, lo, hi, sha in ISLAND_SERVICE_PINS]
    groups = [{'group': g, 'passengers': passenger_rows(ram, g), **service_list(ram, g)}
              for g in spec['scope']['workspaceGroups']]
    descent, rise = list(ram.bytes(DESCENT, RISE)), list(ram.bytes(RISE, HEIGHTS_END))
    require_equal((descent[-1], rise[-1]), (0xFF, 0xFF), 'islandServices.heights.terminators')
    if any(b & 0x80 for b in descent[:-1] + rise[:-1]):
        raise ValueError('islandServices.heights: early terminator')
    return {'groups': groups, 'pins': pins,
            'heights': {'descent': descent[:-1], 'rise': rise[:-1], 'source': ram.slice(DESCENT, HEIGHTS_END)}}


def _hostile_actor_list(ram: Ram, addr: int) -> list[dict]:
    """`$523B4`/`$523BC`/`$523CA`: 6-byte `(word slotOffset, long trajectoryPtr)` rows to 0."""
    out, p = [], addr
    while (offset := ram.word(p)) != 0:
        out.append({'slot': offset // 4, 'trajectory': hexaddr(ram.long(p + 2))})
        p += 6
    return out


# The TOURCRAFT's two service rows in `$51A3E` (#1254): each plays its stream from the
# 22-byte header; the used actions run to the record the recorded Leave consumes, and the
# one after it (Enter) is never read. `lands` is the Body offset its Body Landing binds.
TOURCRAFT_FLIGHTS = (
    {'row': 0x51ADE, 'group': 3, 'stream': 0x66D2A, 'end': 0x66E4C, 'used': 134, 'last': 927,
     'script': 0x29, 'lands': 100},
    {'row': 0x51AEE, 'group': 23, 'stream': 0x66E4E, 'end': 0x66F46, 'used': 113, 'last': 856,
     'script': 0x2A, 'lands': 60},
)


def tourcraft_flight(ram: Ram, flight: dict) -> dict:
    """One TOURCRAFT Flight's stream: the header (`$52742` loads eye X/Z, yaw and System
    eye) and the actions playback consumes, each a low frame byte and a control byte."""
    at = flight['stream']
    actions, epoch, previous = [], 0, 0
    for a in range(at + 22, flight['end'], 2):
        low, control = ram.byte(a), ram.byte(a+1)
        if low < previous:
            epoch += 256
        actions.append({'frame': epoch+low, 'kind': 'stick' if control & 128 else 'key',
                        'value': control & 127, 'source': ram.slice(a, a+2)})
        previous = low
    require_equal(len(actions), flight['used'], f"flights.{hexaddr(at)}.actions.length")
    require_equal(actions[-1]['frame'], flight['last'], f"flights.{hexaddr(at)}.lastConsumedFrame")
    require_equal((actions[-1]['kind'], actions[-1]['value']), ('key', 0x26), f"flights.{hexaddr(at)}.leave")
    return {'row': hexaddr(flight['row']), 'group': flight['group'], 'script': flight['script'],
            'lands': flight['lands'], 'source': ram.slice(at, flight['end'] + 2),
            'header': {'x': ram.slong(at), 'z': ram.slong(at+4), 'yaw': ram.word(at+8),
                       'systemEye': [ram.slong(a) for a in (at+10, at+14, at+18)], 'eyeY': 63},
            'actions': actions, 'lastConsumedFrame': flight['last']}


def programme_records(spec: dict, ram: Ram, triggers: list[dict]) -> dict:
    for role, lo, hi, sha in LOCATION_TRIGGER_HANDLER_PINS:
        ram.require(lo, hi, sha, role)
    statics = static_strings(ram)
    scripts = []
    for row in spec['nonGeometryClosure']:
        if row['id'] in ('outward-script-29', 'return-script-2A', 'election-77', 'first-election-continuation', 'mining-13',
                         'mining-continuation', 'final-election-continuation'):
            lo, hi = (int(v[1:], 16) for v in row['sourceRange']['range'])
            routine = decode_range(ram, lo, hi, statics)
            if not routine['aligned'] or routine['unknown_opcodes']:
                raise ValueError(f"{row['id']}: malformed script region")
            scripts.append({'id': row['id'], **routine, 'summary': _summarise(routine)})
    scripts.append(pickup_scripts(ram, statics))
    # Registration sets flag 10, so the election result's candidate branch `$75BA6` is reachable.
    scripts.append(script_graph(ram, statics, (*VESTA_REGISTRATION_SCRIPTS, *BALLOT_SCRIPTS), (0x75BA6,), 'vesta-election'))
    scripts.append(script_graph(ram, statics, ENDGAME_SCRIPTS, (), 'dion-endgame'))
    admitted_triggers, gated_triggers, trigger_graph = location_trigger_scripts(ram, statics, triggers)
    scripts.append(trigger_graph)
    drivers = driver_records(spec, ram)
    driver_ids = sorted({r['script'] for r in drivers['records']})
    scripts.append(script_graph(ram, statics, driver_ids, (), 'taxi-drivers'))
    entry_ids = sorted({41, 42, 119, 19, 28, 115, 24, *VESTA_REGISTRATION_SCRIPTS, *BALLOT_SCRIPTS, *ENDGAME_SCRIPTS,
                        *admitted_triggers, *driver_ids})
    availability_ids = sorted({*BASE_AVAILABILITY_SCRIPTS, *admitted_triggers, *driver_ids})
    return {'availability': {str(i): ram.byte(AVAILABILITY + i) for i in availability_ids},
            'driverScripts': drivers,
            'gatedLocationTriggers': gated_triggers,
            'islandServices': island_services(spec, ram),
            'scripts': scripts,
            'poll': {'bytes': [ram.byte(0x6EAA), ram.byte(0x6EAB)], 'source': ram.slice(0x6EAA, 0x6EAC)},
            'entries': {str(i): hexaddr(BASE + ram.word(ENTRY_TABLE+2*i)) for i in entry_ids},
            'registrationKeymap': {'bytes': list(ram.bytes(*KEYMAP)), 'source': ram.slice(*KEYMAP)},
            'flights': {hexaddr(f['stream']): tourcraft_flight(ram, f) for f in TOURCRAFT_FLIGHTS},
            'headSequences': {hexaddr(a): list(ram.bytes(a, ram.data.index(0, a)+1))
                              for a in sorted({BASE+int(i['value'][1:], 16) for r in scripts for i in r['instructions']
                                               if i.get('name') == 'store2' and i['operands'][0]['address'] == '$6FF4A'})},
            'sharedReturn': decode_range(ram, 0x701DD, 0x701E0, statics),
            'faceSequences': {key: {'selector': ram.word(a), 'base': list(ram.bytes(lo, hi)),
                                    'alternate': list(ram.bytes(alo, ahi))}
                              for key, a, lo, hi, alo, ahi in [
                                  ('$A1', 0xB4F8, 0xB4FE, 0xB51E, 0xB520, 0xB54E),
                                  ('$A5', 0xB600, 0xB606, 0xB61C, 0xB61E, 0xB63E)]},
            'collisionTone': {'entry': '$4C8A0', 'channel': 'B', 'registers': [[9, 31], [11, 0x21], [12, 0x30], [13, 9]],
                              'periods': [ram.word(a) for a in range(0x7C90, 0x7CA2, 2)]},
            'encounter': {'pairs': [{'address': hexaddr(a), 'count': ram.byte(a), 'request': ram.byte(a+1)}
                                    for a in range(0x6E50, 0x6E84, 4)],
                          'hostilePairs': [{'address': hexaddr(a), 'count': ram.byte(a), 'request': ram.byte(a+1)}
                                           for a in range(0x6E52, 0x6E84, 4)],
                          'trajectories': [{'address': hexaddr(a), 'records': [
                              {'x': ram.sword(a+8*j), 'y': ram.sword(a+8*j+2), 'z': ram.sword(a+8*j+4),
                               'shift': ram.byte(a+8*j+6), 'count': ram.byte(a+8*j+7)}
                              for j in range(4)]} for a in (0x522BC, 0x522E2, 0x52308)],
                          'hostileTrajectories': [{'address': hexaddr(a), 'records': [
                              {'x': ram.sword(a+8*j), 'y': ram.sword(a+8*j+2), 'z': ram.sword(a+8*j+4),
                               'shift': ram.byte(a+8*j+6) & 0x7F, 'fire': bool(ram.byte(a+8*j+6) & 0x80),
                               'count': ram.byte(a+8*j+7)}
                              for j in range(4)]} for a in (0x5232E, 0x52354, 0x5237A)],
                          'hostileActorLists': {
                              key: _hostile_actor_list(ram, addr)
                              for key, addr in (('$FF', 0x523B4), ('$FE', 0x523BC), ('$FD', 0x523CA))
                          }}}


def system_records(spec: dict, ram: Ram) -> dict:
    bodies = []
    for b in spec['skyBodies']:
        offset = b['offset']
        bodies.append({'id': b['body'], 'name': b['name'], 'offset': offset,
                       'centre': [ram.slong(0x5350+offset), ram.slong(0x56DA+offset), ram.slong(0x53D0+offset)],
                       'size': log_float(ram.long(0x5450+offset)), 'encodedSize': ram.long(0x5450+offset),
                       'colour': ram.long(0x54D0+offset), 'rate': ram.long(0x7AEA+offset),
                       'skyNight': ram.word(0x7B6A+offset), 'skyDay': ram.word(0x7B6C+offset),
                       'flags': list(ram.bytes(0x7BEA+offset, 0x7BEE+offset))})
    return {'kind': 'dion-play-system', 'schemaVersion': 1, 'source': 'gameplay-opening', 'bodies': bodies,
            'drawLists': spec['skyDrawLists'], 'spaceScan': spec['spaceScan'],
            'spacePalette': {'background': 1, 'fixed': {'13': 0x333, '14': 0x411, '15': 0x777},
                             'provenance': ram.slice(0x5A8A2, 0x5A8BA)},
            'sine': [log_float(ram.long(0x64000+4*i)) for i in range(1024)]}


def craft_records(ram: Ram) -> dict:
    # R6's independently checked data windows, not Damocles records or code.
    pins = [('exp', 0x60000, 0x62000, 'f21d7cf049056a87abcb33d18af13b544a50daecb9087cd690f3c63f3698fb6d'),
            ('sine', 0x64000, 0x65000, '79831644423f32a0412588a994c5249b12abd39ceb23dc3130de7440e97495a6'),
            ('negativeLog', 0x62000, 0x63002, '79d066dd0f847caa73516119b3b3faaa189e01c18f42f9a23656a50bbaca9ab3'),
            ('positiveLog', 0x65000, 0x66000, '2e0d2944a6ed62a211dac1ce8d3acfcb907be0af51cf8f9bfd7527a47cc2ef63'),
            ('positiveLogEndpoint', 0x66000, 0x66002, 'cb48cb917df319f0bbbd3fc3f004ef8428f954bbcaf7f734d32357dd53875507'),
            ('arctan', 0x66002, 0x66103, '03ab75ced39a3c62580ab3e24c4e54867b63bbdd1135da55cdf6bd678f74f221'),
            ('octants', 0x4F0C6, 0x4F0D6, 'cc474c2af1aa232c500b06210171228cf07f9befa973e945d3c4b3b27c805149')]
    tables = {}
    for key, lo, hi, sha in pins:
        pin = ram.require(lo, hi, sha, key)
        step = 4 if key == 'sine' else 1 if key == 'arctan' else 2
        values = [ram.long(a) if step == 4 else ram.byte(a) if step == 1 else ram.word(a) for a in range(lo, hi, step)]
        tables[key] = {'values': values, 'provenance': pin}
    parameters = []
    for slot, at, routine, sha in [
        (0, 0x56ED6, 'space', '332c2a5bc5e3e436c4c4ef732923c4dda5f547cd0e3204f5e9bd895b716904d6'),
        (1, 0x56EF6, 'surface-common', '56415c9b810d61e817737ed7162384e17975408f0b1b3809134cca5028eb0588')]:
        parameters.append({'slot': slot, 'routine': routine, 'provenance': ram.require(at+4, at+32, sha, f'craft slot {slot}'),
                           'damping': ram.long(at+4), 'acceleration': ram.long(at+8),
                           'pitch': ram.word(at+12), 'rollPitchExponent': ram.word(at+14),
                           'retained10': ram.long(at+16), 'lag': ram.long(at+20),
                           'retained18': ram.word(at+24), 'ceiling': ram.word(at+26), 'gain': ram.long(at+28)})
    return {'kind': 'dion-play-craft', 'schemaVersion': 1, 'source': 'gameplay-opening', 'tables': tables, 'parameters': parameters}


def legacy_document(root: Path, row: dict) -> bytes:
    # D1 may advance independently. Keep the exact reviewed dependency rather
    # than substituting the new export or changing the TOURCRAFT identity.
    for path in (root / row['path'], root / 'payload/dion/tourcraft' / f"{row['kind']}.json"):
        if path.is_file():
            data = path.read_bytes()
            if hashlib.sha256(data).hexdigest() == row['sha256']:
                return data
    raise ValueError(f"{row['path']}.sha256: missing or altered historical dependency")


def build_export(root: Path, opening: Path) -> dict[str, bytes]:
    spec = json.loads((root / 'research/mercenary-iii-st/tourcraft-promotion-manifest.json').read_text())
    read = lambda p: json.loads((root / p).read_text())
    catalogue = read('payload/dion/catalogue/catalogue.json')
    ram = Ram.load(opening)
    load = lambda key: read(f'payload/dion/catalogue/geometry/{key}.json')
    support = read(spec['renderSupport']['path'])
    admit_bodies(spec, catalogue, support, load)
    workspace_pins(spec, root)
    resident_models(spec, ram, catalogue, load)
    floor_tables(spec, catalogue, support, load)
    admit_tokens(spec, ram, catalogue, support, load)
    admit_sky(spec, ram)
    geometry = {g['id']: read(f"payload/dion/catalogue/geometry/{g['id']}.json") for g in spec['geometry']}
    metadata, selected, support = select_catalogue(spec, catalogue, geometry, support)
    gameplay = gameplay_records(spec, ram, selected, metadata['structures'])
    triggers = location_triggers(spec, root)
    programmes = {**programme_records(spec, ram, triggers), 'locationTriggers': triggers}
    prefix = '/payload/dion/tourcraft'
    output = {}
    images = {}
    for row in spec['legacyDocuments']:
        data = legacy_document(root, row)
        if row['kind'] == 'panel':
            # The served panel carries its logo as a PNG (#701); everything else is the
            # immutable dependency's exact value.
            panel, logo = playable_panel(json.loads(data))
            data = (json.dumps(panel, indent=1, sort_keys=False) + '\n').encode('utf-8')
            images[f'{prefix}/{LOGO_IMAGE}'] = logo
        # Immutable historical dependency; retaining bytes also preserves the old Save audit.
        output[f"{prefix}/{row['kind']}.json"] = data
    output[f'{prefix}/promotion.json'] = encoded(metadata)
    for key, document in sorted(selected.items()):
        output[f'{prefix}/geometry/{key}.json'] = encoded(document)
    tail = spec['presentationGeometry'][0]
    require_range(ram, tail['sourceRange'], tail['id'])
    output[f"{prefix}/geometry/{tail['id']}.json"] = encoded({
        'kind': 'dion-play-geometry', 'schemaVersion': 1, 'source': 'gameplay-opening',
        'geometry': {'id': tail['id'], 'family': 'sky-tail', 'record': tail['record'],
                     'provenance': [tail['sourceRange']], 'variants': {'base': {
                         'vertices': [[0, 0, 0], [0, -250, 0], [0, 250, 0], [-250, 0, 0], [250, 0, 0]],
                         'faces': [[0, 1, 2], [0, 2, 1], [0, 3, 4], [0, 4, 3]], 'colour': 0x777}}}})
    extras = {'craft': craft_records(ram),
              'gameplay': {'kind': 'dion-play-gameplay', 'schemaVersion': 1, 'source': 'gameplay-opening', **camel(gameplay)},
              'programmes': {'kind': 'dion-play-programmes', 'schemaVersion': 1, 'source': 'gameplay-opening', **camel(programmes)},
              'head': {'kind': 'dion-play-head', 'schemaVersion': 1, 'source': 'gameplay-opening', **extract_head(ram)},
              'support': support, 'system': system_records(spec, ram)}
    for key in sorted(extras):
        output[f'{prefix}/presentation/{key}.json'] = encoded(extras[key])
    output[f'{prefix}/presentation/taxi.json'] = (root / 'web/dion/metis.json').read_bytes()
    ordered = [*[f'{prefix}/{kind}.json' for kind in KINDS], f'{prefix}/promotion.json',
               *sorted(p for p in output if p.startswith(f'{prefix}/geometry/')),
               *sorted(p for p in output if p.startswith(f'{prefix}/presentation/'))]
    output = {p: output[p] for p in ordered}
    manifest = {'kind': 'dion-play-manifest', 'schemaVersion': 1, 'title': 'dion', 'destination': 'metis',
                'programSha256': PROGRAM, 'mutableSource': 'gameplay-opening', 'sources': metadata['sources'],
                'playableDocuments': [{'path': p, 'sha256': hashlib.sha256(output[p]).hexdigest()} for p in ordered]}
    # The manifest is last in the digest and contains no derived self-referential hash.
    output[f'{prefix}/manifest.json'] = encoded(manifest)
    # Images are not playable documents: each is pinned by the document that names it, and
    # stays outside the content identity, which covers that document.
    return {**output, **images}


def write_export(output: Path, documents: dict[str, bytes]):
    if output.resolve() == (REPOSITORY / 'payload/dion').resolve() or 'catalogue' in output.resolve().parts:
        raise ValueError('export output must be independent of Catalogue and legacy playable documents')
    output.mkdir(parents=True, exist_ok=True)
    for path, data in documents.items():
        relative = path.removeprefix('/payload/dion/tourcraft/')
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    return content_identity([(p, d) for p, d in documents.items() if p.endswith('.json')])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--opening', type=Path, required=True)
    parser.add_argument('--root', type=Path, default=REPOSITORY)
    parser.add_argument('--out', type=Path, default=REPOSITORY / 'payload/dion/tourcraft')
    args = parser.parse_args()
    print(write_export(args.out, build_export(args.root, args.opening)))


if __name__ == '__main__':
    main()

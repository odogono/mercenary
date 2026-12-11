import type { CraftArithmetic } from '../craft/pass.ts';
import { sha256 } from '../hash/index.ts';
import type { PayloadDocument } from '../shell/title.ts';
import type { CatalogueGeometry } from './catalogue.ts';
import { readDionContent, type DionContent } from './content.ts';
import { DION_DEBRIS_PASSES, type DionDebrisSpec } from './debris.ts';
import { DION_DOCUMENTS, DION_PROGRAM_SHA256 } from './documents.ts';
import { readDionHead, type DionHead } from './head.ts';
import { DION_LOGO_IMAGE } from './logoPng.ts';
import { modelForm, playableModel } from './modelForms.ts';
import {
  address,
  fail,
  int,
  ints,
  list,
  provenance,
  record,
  text
} from './read.ts';
import { isValidEncounterProgramme } from './tourcraftEncounter.ts';
import {
  tourcraftFrameWorld,
  tourcraftOpeningFrameState
} from './tourcraftFrame.ts';
import { TOURCRAFT_OWNER_WIDTHS } from './tourcraftOwnerWidths.ts';
import {
  readDetail,
  readDionOpening,
  readGlyph,
  readGround,
  readStructure,
  type DionModel
} from './world.ts';

type Row = Record<string, unknown>;
export const TOURCRAFT_ROOT = '/payload/dion/tourcraft';
export const TOURCRAFT_MANIFEST = `${TOURCRAFT_ROOT}/manifest.json`;
const PROMOTION = `${TOURCRAFT_ROOT}/promotion.json`;
const PRESENTATION = [
  'craft',
  'gameplay',
  'head',
  'programmes',
  'support',
  'system',
  'taxi'
] as const;
const CAPTURES: Readonly<Record<string, string>> = {
  'catalogue-immutable':
    'cd697c802472a319fcd8fd5dd7193ad870cf4ff0a7f37cd6fda51893dd899fe4',
  'catalogue-workspace-group-0':
    'e51e0695c555bec16d60e9e3a3020aa3929035ed1ee18841a319135cbe40cb36',
  'catalogue-workspace-group-11':
    '6996f524d4af31ac391c43c5fc24b1129dfc4e7b5b2e9a44aa49624e1a50674d',
  'catalogue-workspace-group-12':
    'a13fe02d1c5a75cd7a8fe2b9b61c5d2eb09d150c4aa836397fc8cc171ecebf59',
  'catalogue-workspace-group-14':
    '445488de1a61b2b420945e2583a3c74422e7a101ecfd5ebbd5bf4ac05e548ba3',
  'catalogue-workspace-group-15':
    '28aa2b9745078d46e1d20c24816d2063c6a428e7a7d0433d2c2f946c9a1e6f1a',
  'catalogue-workspace-group-16':
    '36c8a805b7a828e7583fbe3bb68ec4f63e2ac8cb42db71e74743e6311887366e',
  'catalogue-workspace-group-17':
    '2878158d99418f3007cc07075d8ca4d6929b4b7ac888521619e572341760e7b2',
  'catalogue-workspace-group-18':
    'b6e03236ab57beb42920be293af202385983919377026a37f3cd6534d3067392',
  'catalogue-workspace-group-2':
    '2e456be1a5b05c0973a94aaf03c4739b18f2641323d5f3ff88dcebd1f0d73f1c',
  'catalogue-workspace-group-20':
    'e6f64ad3148d5f629980d7feb670474baa02bff418895c0cf42e27dad57595b1',
  'catalogue-workspace-group-21':
    'e6503df10716306413ca98a4756991d1af536cf6167fde2820509861fa0668bd',
  'catalogue-workspace-group-22':
    'a9f2c5e6620df085332728db38c81fa0db0410dc3488f13c6222520a35bb5d00',
  'catalogue-workspace-group-23':
    '7cade2a2c63b95925a4ed03f283b2d3b1fd9d1248b7c24f5cbd0ed1708f4d6e2',
  'catalogue-workspace-group-24':
    'bd09672322ee9b5529b9dde2b0c1c8e17526418e62b0cf203ecb6e74dc7010d0',
  'catalogue-workspace-group-26':
    '1f2490d3e98d8a70e8de433451af733b2bfa032fac9d845e53f9324c1e41c886',
  'catalogue-workspace-group-27':
    '730af73e20703c209ebf14338aca5e974bee14f2374a3f98a7eee3077d483f41',
  'catalogue-workspace-group-28':
    'cc69675f7340b239adc541f6d388681d40839ed2a7a862d33762fa894135b204',
  'catalogue-workspace-group-29':
    '1031529be0833e992ae317888332ea1e345d7ff36e6969a27a37e1536391d559',
  'catalogue-workspace-group-3':
    'eb324b2b354f70076b5dfe98d14ef09f700e99d323826aeeabb2e400e2dcbde0',
  'catalogue-workspace-group-30':
    'e7b98c658ff8f52c32935b2e66d17c074e9ff1861ca18357e0d1c49f1f97b9e8',
  'catalogue-workspace-group-31':
    '02f7ae6fbec99f95aef983f0839653f4c10444ccced6b394b3843608bf28725a',
  'catalogue-workspace-group-32':
    '92be78d889ee17bee83207ad6570348ff092f6feb808e55ae6f10082af6a3a98',
  'catalogue-workspace-group-33':
    '23210295fa7165972c0f98ed4721c05193489125bc4334e0e21ffbb898cdbf43',
  'catalogue-workspace-group-34':
    '784c4bf913dba6802ae3f537a7cfc8b01d2e8c6ab3746125224f4e0cf07d9713',
  'catalogue-workspace-group-35':
    'df0076d3219c3e322dcefdd57e2a94cca370aa4b64100c899586f6df9c337d4f',
  'catalogue-workspace-group-36':
    'fbd1fa4ec9d4dc50bf0835eac51f184d00331d154c30ffe1393d10ce9a015290',
  'catalogue-workspace-group-37':
    'c1ca61a520fd3539890ec0372f1c660d276fcf0f532ea2d9abd631981bc71cb2',
  'catalogue-workspace-group-38':
    'ed37146a7902153c8cd95ee7be4b57c93cb72772294078761aec6d275ce61fe2',
  'catalogue-workspace-group-39':
    'e7bc4c3f8ead0570fec86cd7a316ee3f49525a9803bf04df2d850240ce748379',
  'catalogue-workspace-group-4':
    '3801890665e9ca3b91f0c7f25d7be440898583945508e40c70bd77c295996bf5',
  'catalogue-workspace-group-40':
    '685fc131f7e5cbd22df65aa42ce2967ad38c0f7ea5e3f1507f9d0cf2d9f36322',
  'catalogue-workspace-group-5':
    'b73d35b56debb23590644eb99f2cf9b345d3dd6210fb2159961a1d87cb762836',
  'catalogue-workspace-group-50':
    '88d8e905d7bd6386708b394fb9b71e9e1555166f8cb2ff151e838209aebd578a',
  'catalogue-workspace-group-51':
    'b7596ec2bdebf4dfff05e83de8e5304b76872aefd77b9324e9befd8ab7c42d85',
  'catalogue-workspace-group-52':
    'ff6aa96c5cd61bb6655359356d92bdaeb181dc182e3babcfe70872c156fe36c4',
  'catalogue-workspace-group-53':
    '1d5247b62f4b7df7b0027f038a201c89b2768822736ead6aa84d912b744837b3',
  'catalogue-workspace-group-54':
    'fdc57d659b891fda062bc8b1b81b18bc0c0a0c9fb463aca4e18185175e5e93f0',
  'catalogue-workspace-group-55':
    '993f18c6db3bd905f13b3c9187240380c2846b76bb673167cb10a97998a42ad6',
  'catalogue-workspace-group-56':
    '3c39a6778dce5829f0b495fc4729e95ae5a2f403e4b5d0812f3ecefcc10f5217',
  'catalogue-workspace-group-6':
    '955c7e288151e949472e0600b27360dfeacd8094eb9b9157cbf0ea54692d515e',
  'catalogue-workspace-group-7':
    'b0f513cedda1f6f307f1b170b9efbf4455e906e4cf56198a1827e8b4e3c27f71',
  'catalogue-workspace-group-8':
    'd3456e86978dc67126d4e5fd1e1b3d88cb3df946779b766346d6b8fe43949ab0',
  'catalogue-workspace-group-9':
    'db9a864c6ec6f114c36392d88c113ba75d945a2d8a7ea37b680d7685a37b8259',
  'gameplay-opening':
    '71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170'
};
/// All 29 ROM-landable Gamma System Bodies (ICARUS, MIDAS, ACHERON, DION, ATROPOS, CLOTHO,
/// LACHESIS, GAEA, CRONUS, CYCLOPES, ERIS, SOLON, THEON, VESTA, METIS, LUCAN, LOGOS, AURORA,
/// TRITON, PAN, THALIA, JUNO, BACCHUS, JASON, TOLOSA, PERSEUS, MENTOR, SAPPHIRE, DAMOCLES)
/// and their islands' workspace groups, in island-list order (ADR 0065). DIALIS (star, offset
/// 0) and VOID (off-world limbo, offset 120) are non-landable in ROM.
const BODY_GROUPS: ReadonlyMap<number, readonly number[]> = new Map([
  [4, [51]],
  [8, [56]],
  [12, [6]],
  [16, [2, 27, 28]],
  [20, [55]],
  [24, [50]],
  [28, [52, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  [32, [7, 14, 15]],
  [36, [54]],
  [40, [53, 0, 0, 0, 0]],
  [44, [18, 16, 17, 20, 21]],
  [48, [4]],
  [52, [9]],
  [56, [5]],
  [60, [3]],
  [64, [29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40]],
  [68, [8]],
  [72, [0]],
  [76, [0]],
  [80, [12]],
  [84, [11]],
  [88, [0]],
  [92, [24]],
  [96, [0]],
  [100, [23]],
  [104, [22]],
  [108, [26]],
  [112, [0]],
  [116, [0]]
]);
const WORKSPACE_GROUPS = [...new Set([...BODY_GROUPS.values()].flat())].sort(
  (a, b) => a - b
);
const TOS = '154803e3ff4851f3dc358b91b16d6b6110d187a81d8132ecb665af49878939d5';

export interface PromotedGeometry {
  readonly family: string;
  readonly id: string;
  readonly name?: string;
  readonly provenance?: readonly unknown[];
  readonly record: string;
  readonly variants: Readonly<Record<string, Row>>;
}
export interface PromotedPlacement {
  readonly body: string;
  readonly cell: number;
  readonly detail: string;
  readonly geometry: string;
  readonly group: number;
  readonly id: string;
  readonly key: number;
  readonly origin: readonly [number, number];
  readonly palette: number;
  readonly slot: number;
  readonly variant: string;
}
/// One row of a structure's Floor Table (`$560F4..$5614C`): the structure the lift binds
/// on that Floor, in the placement's scale, its palette and its height above Floor 0.
export interface PromotedFloor {
  readonly baseY: number;
  readonly floor: number;
  readonly geometry: string;
  readonly geometrySlot: number;
  readonly palette: number;
  readonly variant: string;
}
export interface PromotedCell {
  readonly cell: number;
  readonly ground: string;
  readonly group: number;
  readonly orientation: number;
  readonly roadPoints: Readonly<Record<string, number>>;
  readonly selected: string;
  readonly templates: readonly number[];
  readonly transform: number;
}
export interface TourcraftPromotion {
  readonly bodyPlacements: readonly {
    readonly id: string;
    readonly islands: readonly {
      readonly geometry: string;
      readonly group: number;
      readonly id: string;
      readonly landColour: number;
      readonly origin: readonly [number, number];
    }[];
    readonly name: string;
    readonly offset: number;
  }[];
  /// Each promoted structure slot's bound Floors, in Floor order, Floor 0 first.
  readonly floors: ReadonlyMap<number, readonly PromotedFloor[]>;
  readonly placements: readonly PromotedPlacement[];
  readonly raw: Row;
  readonly surfaceCells: readonly PromotedCell[];
}
export interface TourcraftBody {
  readonly centre: readonly [number, number, number];
  readonly colour: number;
  readonly encodedSize: number;
  readonly flags: readonly number[];
  readonly id: string;
  readonly name: string;
  readonly offset: number;
  readonly rate: number;
  readonly size: number;
  readonly skyDay: number;
  readonly skyNight: number;
}
export interface TourcraftSystem {
  readonly bodies: readonly TourcraftBody[];
  readonly drawLists: ReadonlyMap<number, readonly number[]>;
  readonly sine: readonly number[];
  readonly spacePalette: {
    readonly background: number;
    readonly fixed: ReadonlyMap<number, number>;
  };
  readonly spaceScan: readonly number[];
}
export interface TourcraftMineSites {
  readonly cells: readonly number[];
  readonly group: number;
  readonly remaining: number;
}
export interface TourcraftGameplay {
  readonly debris: DionDebrisSpec;
  readonly initial: Row & { readonly source: 'gameplay-opening' };
  readonly initialStructureDamage: readonly import('../damocles/timedDetonator.ts').StructureDamage[];
  readonly mineSites: TourcraftMineSites;
  readonly modelBindings: ReadonlyMap<number, string>;
  readonly models: ReadonlyMap<number, DionModel>;
  readonly raw: Row;
}
/// One row of `$51A4E` that `$51B82` places when its island is bound (#1067): the slot's
/// cell and zone, its pose (`$663B2` record: X, Z and heading; Y is 0) and its fare, message
/// id and descriptor (head = descriptor / 2).
export interface IslandPassengerRow {
  readonly cell: number;
  readonly descriptor: number;
  readonly fare: number;
  readonly head: number;
  readonly heading: number;
  readonly message: number;
  readonly slot: number;
  readonly x: number;
  readonly yaw: number;
  readonly z: number;
  readonly zone: number;
}
/// A route byte pair: x = b0 & 15, z = b1 & 15, control = b1 >> 4.
export interface IslandRoutePoint {
  readonly control: number;
  readonly x: number;
  readonly z: number;
}
/// One bus record of a group's `$41800` list, installed in `slot` by `$51BEE`.
export interface IslandBusRecord {
  readonly rate: number;
  /// A closed loop of 4-adjacent island cells.
  readonly route: readonly IslandRoutePoint[];
  /// Two ASCII characters, high byte first ("15" is `$3135`).
  readonly routeNumber: number;
  readonly slot: number;
}
/// One TOURCRAFT Flight (#1254): its service row in `$51A3E`, the group whose bind installs
/// that row, the pilot script it starts, the Body offset its Body Landing binds, and its
/// stream: the header `$52742` loads and the actions playback consumes, the last being the
/// recorded Leave.
export interface TourcraftFlightRecord {
  readonly actions: readonly {
    readonly frame: number;
    readonly kind: 'key' | 'stick';
    readonly value: number;
  }[];
  readonly group: number;
  readonly header: {
    readonly systemEye: readonly [number, number, number];
    readonly x: number;
    readonly yaw: number;
    readonly z: number;
  };
  readonly lands: number;
  readonly lastConsumedFrame: number;
  readonly row: string;
  readonly script: number;
  readonly stream: string;
}
/// The outward flight's stream, which the opening's METIS binds.
export const OUTWARD_FLIGHT = '$66D2A';
/// The Body a flight is boarded on: the one whose island binds its service row's group.
export const flightBody = (
  content: TourcraftContent,
  flight: TourcraftFlightRecord
): number =>
  content.promotion.bodyPlacements.find(b =>
    b.islands.some(i => i.group === flight.group)
  )!.offset;
/// The flight boarded on `body`, if any.
export const flightBoardedOn = (
  content: TourcraftContent,
  body: number
): TourcraftFlightRecord | undefined =>
  [...content.flights.values()].find(f => flightBody(content, f) === body);
/// The resident TOURCRAFT's yaw byte that Body Entry on `body` gives it: from the stream
/// header of the service row that Body installs.
export const residenceYaw = (content: TourcraftContent, body: number): number =>
  (flightBoardedOn(content, body)!.header.yaw >>> 2) & 255;
/// The flight whose service row a group's bind installs, if any.
export const flightForGroup = (
  content: TourcraftContent,
  group: number
): TourcraftFlightRecord | undefined =>
  [...content.flights.values()].find(f => f.group === group);

/// One taxi record of a group's `$41800` list, installed in `slot` by `$51BEE`: VESTA's
/// Politburo City lists three (#1085). Its metadata goes to `$6D60+o` and its fare to `$6DA0+o`.
export interface IslandTaxiRecord {
  /// The Fare: BCD hundredths of cash taken each tick the player is aboard (#1259); 0 is free.
  readonly fare: number;
  /// `$6D60+o`: arrival message (high byte), boarding message, descriptor word.
  readonly metadata: number;
  /// Negative: a taxi's rate word.
  readonly rate: number;
  /// A closed loop of 4-adjacent island cells.
  readonly route: readonly IslandRoutePoint[];
  readonly slot: number;
}
export interface IslandServiceGroup {
  /// The bus records among slots 16.., in order; empty for Snow Island (16) and Politburo City (5).
  readonly buses: readonly IslandBusRecord[];
  readonly group: number;
  readonly passengers: readonly IslandPassengerRow[];
  /// The taxi records among slots 16.., in order; only Politburo City (5) has any.
  readonly taxis: readonly IslandTaxiRecord[];
}
/// The island services of every admitted workspace group, and the bus step's shared heights.
export interface TourcraftIslandServices {
  readonly groups: ReadonlyMap<number, IslandServiceGroup>;
  /// Descent `$51CA2` and rise `$51CB7`, each without its `$FF` terminator.
  readonly heights: {
    readonly descent: readonly number[];
    readonly rise: readonly number[];
  };
}
/// One narrative record `$4DBF4` scans at a Taxi's Start (#1262): the taxi's key (its
/// metadata's low byte), the origin and destination cells (0 for any) and the Driver Script.
export interface DriverScriptRecord {
  readonly destination: number;
  readonly key: number;
  readonly origin: number;
  readonly script: number;
}
/// An admitted expanded payload, deliberately distinct from the I2 session's content.
/// I4 constructs its own mutable session from `gameplay.initial`, never `legacy`'s opening.
export interface TourcraftContent {
  readonly arithmetic: CraftArithmetic;
  readonly contentSha256: string;
  readonly craft: Row;
  /// The Driver Script records of Dion's taxis, METIS's among them, in table order (#1262).
  readonly driverScripts: readonly DriverScriptRecord[];
  /// Each TOURCRAFT Flight by its stream (`$66D2A` outward, `$66E4E` return), #1254.
  readonly flights: ReadonlyMap<string, TourcraftFlightRecord>;
  readonly gameplay: TourcraftGameplay;
  readonly geometry: ReadonlyMap<string, PromotedGeometry>;
  readonly head: DionHead;
  readonly islandServices: TourcraftIslandServices;
  /// The New Game's last-key latch `$71FB` (#1099).
  readonly keyLatchSeed: number;
  readonly legacy: DionContent;
  /// Each admitted group's location-trigger rows (#1086), by group.
  readonly locationTriggers: ReadonlyMap<number, readonly LocationTrigger[]>;
  readonly programmes: Row;
  readonly promotion: TourcraftPromotion;
  /// The category-7 panel's keymap `$56AA2`: ST scancode `$00..$39` to a character code,
  /// 0 for none and 8 for Backspace.
  readonly registrationKeymap: readonly number[];
  /// The New Game's name `$759A`, cursor `$6EC2 − $759A` and trigger candidate `$7282`.
  readonly registrationSeed: {
    readonly cursor: number;
    readonly name: string;
    readonly triggerCandidate: number;
  };
  /// The New Game's availability bytes `$7352+n` for VESTA's banks `$97`/`$98` (#1099)
  /// and ERIS MINERAL TRADING `$9D` (#1130).
  readonly scriptAvailabilitySeed: readonly (readonly [number, number])[];
  readonly support: Row;
  readonly system: TourcraftSystem;
}

/// The account and key ops' operands (#1099): account `$F8` only, the cash; six BCD bytes for
/// a set or add; a BCD long and word for `if_account_at_least`; a scancode for `if_key`.
const ACCOUNT_OPERANDS: Readonly<Record<string, readonly RegExp[]>> = {
  add_account: [/^\$F8$/, /^\d{12}$/],
  if_account_at_least: [/^\$F8$/, /^\$\d{8}$/, /^\$\d{4}$/],
  if_key: [/^\$[\dA-F]{2}$/],
  set_account: [/^\$F8$/, /^\d{12}$/]
};
const accountOperands = (ins: Row): void => {
  const shape = ACCOUNT_OPERANDS[String(ins['name'])];
  if (shape === undefined) {
    return;
  }
  const operands = list(
    ins['operands'],
    `programmes.${ins['address']}.operands`
  );
  if (
    operands.length !== shape.length ||
    operands.some((v, i) => typeof v !== 'string' || !shape[i]!.test(v))
  ) {
    fail(`programmes.${ins['address']}.operands: malformed ${ins['name']}`);
  }
};

const same = (actual: unknown, expected: unknown, at: string): void => {
  if (
    actual === undefined ||
    expected === undefined ||
    canonical(actual) !== canonical(expected)
  ) {
    fail(`${at}: disagrees with its admitted binding`);
  }
};
const sha = (v: unknown, at: string): string => {
  const s = text(v, at);
  return /^[\da-f]{64}$/.test(s) ? s : fail(`${at}: not a SHA-256`);
};
const rows = (v: unknown, at: string): Row[] =>
  list(v, at).map((v, i) => record(v, `${at}[${i}]`));
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${canonical(k)}:${canonical(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value).replaceAll(
    /[\u007f-\uffff]/g,
    c => String.raw`\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
};
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const recordDigest = (v: unknown): Promise<string> => sha256(canonical(v));

/// Cross-language golden encoding: domain, then u32be path length/path,
/// u64be exact UTF-8 document length/bytes for each path in the manifest's order.
/// The unhashed-digest manifest itself is the last document. No NUL ambiguity.
export const tourcraftContentIdentity = async (
  documents: readonly { readonly path: string; readonly text: string }[]
): Promise<string> => {
  const chunks = [utf8('dion-play-content-v1\u0000')];
  for (const d of documents) {
    const path = utf8(d.path);
    const bytes = utf8(d.text);
    const pathLength = new Uint8Array(4);
    new DataView(pathLength.buffer).setUint32(0, path.length);
    const length = new Uint8Array(8);
    new DataView(length.buffer).setBigUint64(0, BigInt(bytes.length));
    chunks.push(pathLength, path, length, bytes);
  }
  const data = new Uint8Array(chunks.reduce((n, b) => n + b.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return sha256(data);
};

const parse = (d: PayloadDocument, at: string): Row => {
  try {
    // Admit the actual served bytes. A transport's separately parsed value cannot
    // smuggle a different record past the hash check.
    return record(JSON.parse(d.text), at);
  } catch (error) {
    return fail(
      `${at}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
};
const header = (v: Row, at: string, kind: string, source?: string): void => {
  same(v['kind'], kind, `${at}.kind`);
  same(v['schemaVersion'], 1, `${at}.schemaVersion`);
  if (source !== undefined) {
    same(v['source'], source, `${at}.source`);
  }
};
/// The arithmetic tables of `presentation/craft.json`, checked against its header and the
/// tables' declared sizes.
/// The Dion Catalogue reads them too, for the nearest-island search its coast previews make.
export const readCraftArithmetic = (craft: Row): CraftArithmetic => {
  header(craft, 'craft', 'dion-play-craft', 'gameplay-opening');
  const tables = record(craft['tables'], 'craft.tables');
  const table = (name: string, count: number, max: number) => {
    const r = record(tables[name], `craft.tables.${name}`);
    provenance(r['provenance'], `craft.tables.${name}.provenance`);
    return ints(r['values'], `craft.tables.${name}.values`, count, 0, max);
  };
  const arithmetic: CraftArithmetic = {
    arctan: new Uint8Array(table('arctan', 257, 255)),
    exp: new Uint16Array(table('exp', 4096, 65_535)),
    octants: table('octants', 8, 65_535),
    sine: new Uint32Array(table('sine', 1024, 0xff_ff_ff_ff))
  };
  table('negativeLog', 2049, 65_535);
  table('positiveLog', 2048, 65_535);
  table('positiveLogEndpoint', 1, 65_535);
  return arithmetic;
};
const sources = (v: unknown, at: string): Row => {
  const all = record(v, at);
  same(
    Object.keys(all).sort(),
    Object.keys(CAPTURES).sort(),
    `${at}.identities`
  );
  for (const [id, expected] of Object.entries(CAPTURES)) {
    const r = record(all[id], `${at}.${id}`);
    same(r['title'], 'dion', `${at}.${id}.title`);
    same(r['programSha256'], DION_PROGRAM_SHA256, `${at}.${id}.programSha256`);
    same(
      r[id === 'catalogue-immutable' ? 'openingRamSha256' : 'ramSha256'],
      expected,
      `${at}.${id}.ramSha256`
    );
    if (id === 'gameplay-opening') {
      same(r['tosSha256'], TOS, `${at}.${id}.tosSha256`);
      same(
        r['emulatorSha256'],
        '05723606c75a1f0642395974abdce2cbbe48b0a09a747f65cdfca7ef9201e11a',
        `${at}.${id}.emulatorSha256`
      );
      same(r['capturePc'], '$5A41A', `${at}.${id}.capturePc`);
    }
  }
  return all;
};
const unique = (
  values: readonly Row[],
  key: string,
  at: string
): Map<string, Row> => {
  const map = new Map<string, Row>();
  for (const r of values) {
    const id = String(r[key]);
    if (map.has(id)) {
      fail(`${at}.${key}: duplicate ${id}`);
    }
    map.set(id, r);
  }
  return map;
};
const selectedForm = (
  geometry: ReadonlyMap<string, PromotedGeometry>,
  id: unknown,
  form: unknown,
  at: string
): Row => {
  const g =
    geometry.get(text(id, `${at}.geometry`)) ??
    fail(`${at}.geometry: missing dependency ${id}`);
  return (
    g.variants[text(form, `${at}.variant`)] ??
    fail(`${at}.variant: missing dependency ${form}`)
  );
};

const readPromotion = (
  raw: Row,
  geometry: ReadonlyMap<string, PromotedGeometry>,
  support: Row
): TourcraftPromotion => {
  const placements = rows(raw['placements'], `${PROMOTION}.placements`);
  unique(placements, 'id', `${PROMOTION}.placements`);
  same(placements.length, 793, `${PROMOTION}.placements.length`);
  const structures = unique(
    rows(raw['structures'], `${PROMOTION}.structures`),
    'slot',
    `${PROMOTION}.structures`
  );
  same(structures.size, 196, `${PROMOTION}.structures.length`);
  const floors = new Map<number, readonly PromotedFloor[]>();
  const geometryBySlot = new Map<number, string>();
  for (const [slot, s] of structures) {
    const at = `${PROMOTION}.structures.${slot}.floors`;
    const slotNumber = int(
      s['slot'],
      `${PROMOTION}.structures.${slot}.slot`,
      0,
      511
    );
    const alias =
      typeof s['alias'] === 'boolean'
        ? s['alias']
        : fail(`${PROMOTION}.structures.${slot}.alias: not a boolean`);
    const table = rows(s['floors'], at).map((f, i) => {
      const floor = int(f['floor'], `${at}[${i}].floor`, 0, 10);
      const geometryId = text(f['geometry'], `${at}[${i}].geometry`);
      const geometrySlot = int(
        f['geometrySlot'],
        `${at}[${i}].geometrySlot`,
        1,
        255
      );
      const seenGeometry = geometryBySlot.get(geometrySlot);
      if (seenGeometry !== undefined && seenGeometry !== geometryId) {
        fail(`${at}[${i}].geometrySlot: disagrees with geometry binding`);
      }
      geometryBySlot.set(geometrySlot, geometryId);
      const form = selectedForm(geometry, geometryId, f['variant'], at);
      readStructure(form, `${at}[${i}]`);
      if (
        record(support['palettes'], 'support.palettes')[
          String(f['palette'])
        ] === undefined
      ) {
        fail(`${at}[${i}].palette: missing dependency`);
      }
      return {
        baseY: int(f['baseY'], `${at}[${i}].baseY`, 0, 32_767),
        floor,
        geometry: geometryId,
        geometrySlot,
        palette: int(f['palette'], `${at}[${i}].palette`, 0, 255),
        variant: text(f['variant'], `${at}[${i}].variant`)
      };
    });
    if (
      table[0]?.floor !== 0 ||
      table[0].baseY !== 0 ||
      table[0].geometry !== s['geometry'] ||
      table[0].variant !== s['variant'] ||
      (!alias && table[0].geometrySlot !== slotNumber) ||
      table.some((f, i) => i > 0 && f.floor <= table[i - 1]!.floor)
    ) {
      fail(`${at}: not a Floor Table bound from Floor 0`);
    }
    floors.set(slotNumber, table);
  }
  for (const p of placements) {
    const at = `${PROMOTION}.placements.${p['id']}`;
    // Mercenary III numbers structure slots past 255 (Capital City 272, 274).
    const slot = int(p['slot'], `${at}.slot`, 0, 511);
    const s =
      structures.get(String(slot)) ??
      fail(`${at}.slot: missing structure ${slot}`);
    same(p['floor'], 0, `${at}.floor`);
    int(p['cell'], `${at}.cell`, 0, 255);
    ints(p['origin'], `${at}.origin`, 2, 0, 65_535);
    same(p['geometry'], s['geometry'], `${at}.geometry`);
    same(p['variant'], s['variant'], `${at}.variant`);
    const structureGeometry =
      geometry.get(String(p['geometry'])) ??
      fail(`${at}.geometry: missing structure`);
    same(structureGeometry.family, 'structure', `${at}.geometry.family`);
    same(
      structureGeometry.record,
      s['resolvedRecord'],
      `${at}.geometry.record`
    );
    if (s['alias'] === false) {
      same(structureGeometry.record, s['record'], `${at}.structure.record`);
    }
    sha(s['sourceRecordSha256'], `${at}.structure.sourceRecordSha256`);
    same(p['detail'], s['detail'], `${at}.detail`);
    same(p['palette'], s['palette'], `${at}.palette`);
    same(
      p['variant'],
      `scale=${ints(s['scale'], `${at}.scale`, 2).join(',')}`,
      `${at}.variant`
    );
    const form = selectedForm(geometry, p['geometry'], p['variant'], at);
    readStructure(form, `${at}.structure`);
    readDetail(selectedForm(geometry, p['detail'], 'base', at), `${at}.detail`);
    const palette = record(support['palettes'], 'support.palettes')[
      String(p['palette'])
    ];
    if (palette === undefined) {
      fail(`${at}.palette: missing dependency`);
    }
  }
  const scope = record(raw['scope'], `${PROMOTION}.scope`);
  same(
    scope['workspaceGroups'],
    WORKSPACE_GROUPS,
    `${PROMOTION}.scope.workspaceGroups`
  );
  const workspaces = new Set<number>(WORKSPACE_GROUPS);
  const cells = rows(raw['surfaceCells'], `${PROMOTION}.surfaceCells`);
  same(cells.length, 256 * workspaces.size, `${PROMOTION}.surfaceCells.length`);
  const keys = new Set<string>();
  for (const c of cells) {
    const group = int(c['group'], 'surfaceCells.group', 0, 56);
    if (!workspaces.has(group)) {
      fail(`${PROMOTION}.surfaceCells.group: foreign workspace`);
    }
    const cell = int(c['cell'], 'surfaceCells.cell', 0, 255);
    const at = `${PROMOTION}.surfaceCells.${group}.${cell}`;
    if (keys.has(`${group}:${cell}`)) {
      fail(`${at}: duplicate cell`);
    }
    keys.add(`${group}:${cell}`);
    const transform = int(c['transform'], `${at}.transform`, 0, 7);
    int(c['orientation'], `${at}.orientation`, 0, 255);
    // Ground transform is applied by the existing planner; every selected and
    // actually drawn record must nevertheless be admitted before a session exists.
    // Only `ground` is drawn: an authored override replaces `selected`, whose form
    // in that transform the original may never draw (Eris, #1066).
    for (const field of ['selected', 'ground']) {
      const id = text(c[field], `${at}.${field}`);
      const g =
        geometry.get(id) ?? fail(`${at}.${field}: missing dependency ${id}`);
      const drawn = field === 'ground' || c['selected'] === c['ground'];
      if (
        g.family !== 'ground' ||
        (drawn && !g.variants[`transform=${transform}`])
      ) {
        fail(`${at}.${field}.transform: incompatible binding`);
      }
    }
    const road = record(c['roadPoints'], `${at}.roadPoints`);
    same(
      Object.keys(road).sort(),
      ['240', '244', '248', '252'],
      `${at}.roadPoints`
    );
    for (const [id, value] of Object.entries(road)) {
      int(value, `${at}.roadPoints.${id}`, 0, 255);
    }
    ints(c['templates'], `${at}.templates`, undefined, 0, 511);
  }
  const bodies = rows(raw['bodyPlacements'], `${PROMOTION}.bodyPlacements`);
  same(
    bodies.map(b => b['offset']),
    [...BODY_GROUPS.keys()],
    `${PROMOTION}.bodyPlacements.offset`
  );
  for (const b of bodies) {
    text(b['name'], `body.${b['id']}.name`);
    const islands = rows(b['islands'], `body.${b['id']}.islands`);
    same(
      islands.map(i => i['group']),
      BODY_GROUPS.get(b['offset'] as number),
      `body.${b['id']}.islands.group`
    );
    for (const i of islands) {
      selectedForm(geometry, i['geometry'], 'base', `island.${i['id']}`);
      // Island origins are signed 16-bit words (matching `catalogue.ts`, e.g. LUCAN's ring).
      ints(i['origin'], `island.${i['id']}.origin`, 2, -32_768, 32_767);
    }
  }
  const services = rows(raw['services'], `${PROMOTION}.services`);
  same(
    services.map(s => [s['group'], s['entry'], s['head'], s['route']]),
    [
      [3, 13, 279, '$66D2A'],
      [23, 13, 279, '$66E4E']
    ],
    `${PROMOTION}.services`
  );
  return {
    bodyPlacements: bodies as unknown as TourcraftPromotion['bodyPlacements'],
    floors,
    placements: placements as unknown as readonly PromotedPlacement[],
    raw,
    surfaceCells: cells as unknown as readonly PromotedCell[]
  };
};

const readSystem = (raw: Row): TourcraftSystem => {
  const bodies = rows(raw['bodies'], 'system.bodies');
  same(bodies.length, 31, 'system.bodies.length');
  for (const [i, b] of bodies.entries()) {
    same(b['offset'], i * 4, `system.bodies[${i}].offset`);
    text(b['id'], `system.bodies[${i}].id`);
    text(b['name'], `system.bodies[${i}].name`);
    ints(b['centre'], `system.bodies[${i}].centre`, 3);
    ints(b['flags'], `system.bodies[${i}].flags`, 4, 0, 255);
    for (const field of ['encodedSize', 'colour', 'rate']) {
      int(b[field], `system.bodies[${i}].${field}`, 0, 0xff_ff_ff_ff);
    }
    for (const field of ['skyDay', 'skyNight']) {
      int(b[field], `system.bodies[${i}].${field}`, 0, 0x7_77);
    }
    if (
      typeof b['size'] !== 'number' ||
      !Number.isFinite(b['size']) ||
      b['size'] < 0
    ) {
      fail(`system.bodies[${i}].size: invalid packed size`);
    }
  }
  unique(bodies, 'id', 'system.bodies');
  const sine = list(raw['sine'], 'system.sine');
  same(sine.length, 1024, 'system.sine.length');
  for (const [i, value] of sine.entries()) {
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      Math.abs(value) > 1
    ) {
      fail(`system.sine[${i}]: invalid sine`);
    }
  }
  const drawLists = new Map<number, readonly number[]>();
  const rawLists = record(raw['drawLists'], 'system.drawLists');
  for (const [name, offset] of [
    ['icarus', 4],
    ['midas', 8],
    ['acheron', 12],
    ['dion', 16],
    ['atropos', 20],
    ['clotho', 24],
    ['lachesis', 28],
    ['gaea', 32],
    ['cronus', 36],
    ['cyclopes', 40],
    ['eris', 44],
    ['solon', 48],
    ['theon', 52],
    ['vesta', 56],
    ['metis', 60],
    ['lucan', 64],
    ['logos', 68],
    ['aurora', 72],
    ['triton', 76],
    ['pan', 80],
    ['thalia', 84],
    ['juno', 88],
    ['bacchus', 92],
    ['jason', 96],
    ['tolosa', 100],
    ['perseus', 104],
    ['mentor', 108],
    ['sapphire', 112],
    ['damocles', 116]
  ] as const) {
    const row = record(rawLists[name], `system.drawLists.${name}`);
    drawLists.set(
      offset,
      ints(
        row['bodyIndices'],
        `system.drawLists.${name}.bodyIndices`,
        undefined,
        0,
        29
      )
    );
  }
  const scan = record(raw['spaceScan'], 'system.spaceScan');
  const spaceScan = ints(
    scan['bodyIndices'],
    'system.spaceScan.bodyIndices',
    30,
    0,
    29
  );
  same(
    spaceScan,
    Array.from({ length: 30 }, (_, i) => 29 - i),
    'system.spaceScan.bodyIndices'
  );
  const palette = record(raw['spacePalette'], 'system.spacePalette');
  provenance(palette['provenance'], 'system.spacePalette.provenance');
  const background = int(
    palette['background'],
    'system.spacePalette.background',
    0,
    65_535
  );
  const fixed = new Map(
    Object.entries(record(palette['fixed'], 'system.spacePalette.fixed')).map(
      ([k, v]) => [
        int(Number(k), 'system.spacePalette.index', 0, 15),
        int(v, `system.spacePalette.fixed.${k}`, 0, 0x7_77)
      ]
    )
  );
  return {
    bodies: bodies as unknown as readonly TourcraftBody[],
    drawLists,
    sine: sine as number[],
    spacePalette: { background, fixed },
    spaceScan
  };
};

/// No lazy fetch can bypass identity or admission: this resolves and validates the
/// entire reviewed closure before returning any content to a Gameplay Session.
export const loadTourcraftContent = async (
  fetch: (path: string) => Promise<PayloadDocument>,
  fetchBytes: (path: string) => Promise<Uint8Array>
): Promise<TourcraftContent> => {
  const manifestDocument = await fetch(TOURCRAFT_MANIFEST);
  const manifest = parse(manifestDocument, TOURCRAFT_MANIFEST);
  header(manifest, TOURCRAFT_MANIFEST, 'dion-play-manifest');
  same(manifest['title'], 'dion', `${TOURCRAFT_MANIFEST}.title`);
  same(manifest['destination'], 'metis', `${TOURCRAFT_MANIFEST}.destination`);
  same(
    manifest['programSha256'],
    DION_PROGRAM_SHA256,
    `${TOURCRAFT_MANIFEST}.programSha256`
  );
  same(
    manifest['mutableSource'],
    'gameplay-opening',
    `${TOURCRAFT_MANIFEST}.mutableSource`
  );
  const sourcePins = sources(
    manifest['sources'],
    `${TOURCRAFT_MANIFEST}.sources`
  );
  const entries = rows(
    manifest['playableDocuments'],
    `${TOURCRAFT_MANIFEST}.playableDocuments`
  );
  unique(entries, 'path', `${TOURCRAFT_MANIFEST}.playableDocuments`);
  const loaded = new Map<string, PayloadDocument>();
  await Promise.all(
    entries.map(async (entry, i) => {
      const path = text(
        entry['path'],
        `${TOURCRAFT_MANIFEST}.playableDocuments[${i}].path`
      );
      if (
        !/^\/payload\/dion\/tourcraft\/(?:[a-z]+|(?:geometry|presentation)\/[\da-z-]+)\.json$/.test(
          path
        ) ||
        path === TOURCRAFT_MANIFEST
      ) {
        fail(
          `${TOURCRAFT_MANIFEST}.playableDocuments[${i}].path: outside the bounded playable paths`
        );
      }
      const document = await fetch(path);
      same(
        await sha256(document.text),
        sha(entry['sha256'], `${path}.sha256`),
        `${path}.sha256`
      );
      loaded.set(path, document);
    })
  );
  const get = (path: string): Row =>
    parse(
      loaded.get(path) ?? fail(`${path}: missing playableDocuments dependency`),
      path
    );
  const promotionRaw = get(PROMOTION);
  header(promotionRaw, PROMOTION, 'dion-play-promotion');
  same(promotionRaw['sources'], sourcePins, `${PROMOTION}.sources`);
  const selected = rows(promotionRaw['geometry'], `${PROMOTION}.geometry`);
  same(selected.length, 498, `${PROMOTION}.geometry.length`);
  unique(selected, 'id', `${PROMOTION}.geometry`);
  const geometry = new Map<string, PromotedGeometry>();
  for (const s of [
    ...selected,
    ...rows(
      promotionRaw['presentationGeometry'],
      `${PROMOTION}.presentationGeometry`
    )
  ]) {
    const id = text(s['id'], 'geometry.id');
    const path = `${TOURCRAFT_ROOT}/geometry/${id}.json`;
    const expectedSource = selected.includes(s)
      ? 'catalogue-immutable'
      : 'gameplay-opening';
    same(s['source'], expectedSource, `${path}.selection.source`);
    const document = get(path);
    header(document, path, 'dion-play-geometry', expectedSource);
    const g = record(document['geometry'], `${path}.geometry`);
    for (const k of ['id', 'family', 'record']) {
      same(g[k], s[k], `${path}.geometry.${k}`);
    }
    address(g['record'], `${path}.geometry.record`);
    if (
      ![
        'model',
        'structure',
        'detail',
        'ground',
        'island',
        'sky-tail'
      ].includes(String(g['family']))
    ) {
      fail(`${path}.geometry.family: unsupported family`);
    }
    const pins = s['sourceRanges'] ?? [s['sourceRange']];
    for (const [i, p] of list(
      pins,
      `${path}.selection.sourceRanges`
    ).entries()) {
      provenance(p, `${path}.selection.sourceRanges.${i}`);
    }
    if (g['provenance'] !== undefined) {
      for (const [i, p] of list(
        g['provenance'],
        `${path}.geometry.provenance`
      ).entries()) {
        provenance(p, `${path}.geometry.provenance.${i}`);
      }
    }
    const variants = record(g['variants'], `${path}.geometry.variants`);
    const forms = list(s['variants'] ?? s['forms'], `${path}.selectedForms`);
    same(
      Object.keys(variants).sort(),
      [...forms].sort(),
      `${path}.geometry.variants`
    );
    if (s['selectedVariantsSha256'] !== undefined) {
      same(
        await recordDigest(variants),
        sha(s['selectedVariantsSha256'], `${path}.selectedVariantsSha256`),
        `${path}.selectedVariantsSha256`
      );
      same(
        g['sha256'],
        s['catalogueRecordSha256'],
        `${path}.catalogueRecordSha256`
      );
    }
    for (const [form, value] of Object.entries(variants)) {
      const at = `${path}.geometry.variants.${form}`;
      const v = record(value, at);
      if (g['family'] === 'structure') {
        readStructure(v, at);
      } else if (g['family'] === 'detail') {
        readDetail(v, at);
        // These lists also feed the numeric craft pass; the render decoder
        // intentionally does not consume them, so validate at this boundary.
        for (const name of ['supports', 'walls']) {
          for (const value of list(v[name], `${at}.${name}`)) {
            const box = record(value, `${at}.${name}.box`);
            for (const axis of ['x', 'y', 'z']) {
              const range = ints(
                box[axis],
                `${at}.${name}.${axis}`,
                2,
                -32_768,
                32_767
              );
              if (range[0]! > range[1]!) {
                fail(`${at}.${name}.${axis}: reversed box`);
              }
            }
            if (name === 'supports') {
              int(box['tag'], `${at}.support.tag`, 0, 65_535);
            }
          }
        }
      } else if (g['family'] === 'ground') {
        readGround(v, at);
      } else {
        if (g['family'] === 'sky-tail') {
          ints(
            Array.isArray(v['faces']) ? v['faces'].flat() : undefined,
            `${at}.faces`,
            12,
            0,
            4
          );
          int(v['colour'], `${at}.colour`, 0, 0x7_77);
        }
        if (g['family'] === 'model') {
          modelForm(
            g as unknown as CatalogueGeometry,
            form,
            0,
            [],
            undefined,
            true
          );
        }
        list(v['vertices'], `${at}.vertices`).forEach((p, i) =>
          ints(p, `${at}.vertices[${i}]`, g['family'] === 'island' ? 2 : 3)
        );
      }
    }
    geometry.set(id, g as unknown as PromotedGeometry);
  }
  same(geometry.size, 499, `${PROMOTION}.geometry.closure`);
  const expectedPaths = [
    ...DION_DOCUMENTS.map(kind => `${TOURCRAFT_ROOT}/${kind}.json`),
    PROMOTION,
    ...[...geometry.keys()]
      .sort()
      .map(id => `${TOURCRAFT_ROOT}/geometry/${id}.json`),
    ...PRESENTATION.map(kind => `${TOURCRAFT_ROOT}/presentation/${kind}.json`)
  ];
  same(
    entries.map(e => e['path']),
    expectedPaths,
    `${TOURCRAFT_MANIFEST}.playableDocuments order/closure`
  );
  // The panel's logo PNG is not a playable document: `panel.json` pins it (#701).
  const logoPath = `${TOURCRAFT_ROOT}/${DION_LOGO_IMAGE}`;
  const legacy = await readDionContent(
    new Map(
      DION_DOCUMENTS.map(kind => {
        const path = `${TOURCRAFT_ROOT}/${kind}.json`;
        return [kind, { text: loaded.get(path)!.text, value: get(path) }];
      })
    ),
    {
      text: loaded.get(`${TOURCRAFT_ROOT}/presentation/taxi.json`)!.text,
      value: get(`${TOURCRAFT_ROOT}/presentation/taxi.json`)
    },
    { bytes: await fetchBytes(logoPath), path: logoPath }
  );
  same(
    legacy.source.capture.opening,
    'c1476f479b6e4585b335c65890cb93312318d6e9b7d56cbe926ecf2e2bef8766',
    'legacy.source.capture.opening'
  );
  const support = get(`${TOURCRAFT_ROOT}/presentation/support.json`);
  const headRaw = get(`${TOURCRAFT_ROOT}/presentation/head.json`);
  header(headRaw, 'head', 'dion-play-head', 'gameplay-opening');
  header(support, 'support', 'dion-play-support', 'catalogue-immutable');
  const selection = record(
    promotionRaw['renderSupportSelection'],
    'renderSupportSelection'
  );
  for (const [section, selectors, key] of [
    ['glyphs', 'glyphs', 'id'],
    ['palettes', 'palettes', 'index'],
    ['groups', 'groupSupportRecords', 'group'],
    ['bodies', 'bodySupportRecords', 'body']
  ] as const) {
    const values = record(support[section], `support.${section}`);
    const wanted = rows(
      selection[selectors],
      `renderSupportSelection.${selectors}`
    );
    same(
      Object.keys(values).sort(),
      wanted.map(r => String(r[key])).sort(),
      `support.${section}.selection`
    );
    for (const r of wanted) {
      same(
        await recordDigest(values[String(r[key])]),
        r['sourceRecordSha256'],
        `support.${section}.${r[key]}.sourceRecordSha256`
      );
      if (section === 'glyphs') {
        readGlyph(values[String(r[key])], `support.glyphs.${r[key]}`);
      }
    }
  }
  for (const s of rows(selection['sharedTableRecords'], 'sharedTableRecords')) {
    same(
      await recordDigest(support[String(s['name'])]),
      s['sourceRecordSha256'],
      `support.${s['name']}.sourceRecordSha256`
    );
  }
  const promotion = readPromotion(promotionRaw, geometry, support);
  const gameplayRaw = get(`${TOURCRAFT_ROOT}/presentation/gameplay.json`);
  header(gameplayRaw, 'gameplay', 'dion-play-gameplay', 'gameplay-opening');
  const initial = record(gameplayRaw['initial'], 'gameplay.initial');
  same(initial['source'], 'gameplay-opening', 'gameplay.initial.source');
  validateInitial(initial);
  ints(
    initial['bodyPhases'],
    'gameplay.initial.bodyPhases',
    32,
    0,
    0xff_ff_ff_ff
  );
  const flags = ints(
    initial['flags'],
    'gameplay.initial.flags',
    2,
    0,
    0xff_ff_ff_ff
  );
  if ((flags[0]! & ((1 << 10) | (1 << 22))) !== 0) {
    fail('gameplay.initial.flags: excluded campaign alternatives');
  }
  const modelBindings = new Map<number, string>();
  for (const [entry, id] of Object.entries(
    record(gameplayRaw['modelBindings'], 'gameplay.modelBindings')
  )) {
    const key = int(Number(entry), 'gameplay.modelBindings.entry', 0, 511);
    const g =
      geometry.get(text(id, `gameplay.modelBindings.${entry}`)) ??
      fail(`gameplay.modelBindings.${entry}: missing geometry`);
    same(g.family, 'model', `gameplay.modelBindings.${entry}.family`);
    modelBindings.set(key, g.id);
  }
  const models = new Map<number, DionModel>();
  // 50: Player Projectile for slots 50..52 (#1201).
  // 53: incoming shot for hostile encounter slots 53..55 (#1173).
  // 257: EXPLOSIVE-ARMED! (#1173).
  // 319: the BUS model word `$51BEE` gives every bus an Eris island installs (#1067).
  // 316/317: BIL'S CHAIR and standing P C BIL model-swap entries (#1131).
  // 321: ATTACK SHIP hostile encounter craft (#1173).
  const expectedEntries = new Set([
    13, 50, 53, 257, 279, 280, 316, 317, 319, 320, 321
  ]);
  const colours = ints(
    record(support['modelColours'], 'support.modelColours')['words'],
    'support.modelColours.words',
    60,
    0,
    65_535
  );
  for (const [entry, id] of modelBindings) {
    const g = geometry.get(id)!;
    const prefix = g.variants['form=default']
      ? ''
      : g.variants['state=lamp-lit;form=default']
        ? 'state=lamp-lit;'
        : 'state=intact;';
    models.set(
      entry,
      playableModel(g as CatalogueGeometry, entry, colours, prefix)
    );
    provenance(
      record(
        gameplayRaw['modelBindingSources'],
        'gameplay.modelBindingSources'
      )[String(entry)],
      `gameplay.modelBindingSources.${entry}`
    );
  }
  for (const [e, id] of [
    [13, 'model-03005c'],
    [50, 'model-030f8e'],
    [53, 'model-031002'],
    [257, 'model-031864'],
    [279, 'model-0381de'],
    [280, 'model-038282'],
    [320, 'model-03108a'],
    [321, 'model-031140'],
    [316, 'model-032822'],
    [317, 'model-036e00'],
    [319, 'model-02f5d0']
  ] as const) {
    same(modelBindings.get(e), id, `gameplay.modelBindings.${e}`);
  }
  for (const r of rows(
    promotionRaw['legacyModels'],
    'promotion.legacyModels'
  )) {
    const entry = int(r['entry'], 'legacyModels.entry', 0, 511);
    expectedEntries.add(entry);
    same(
      modelBindings.get(entry),
      r['geometry'],
      `gameplay.modelBindings.${entry}`
    );
  }
  const initialResidents = rows(
    initial['residents'],
    'gameplay.initial.residents'
  );
  const requiredResidents = rows(
    promotionRaw['residents'],
    'promotion.residents'
  );
  // Every resident record is exported whole (#756); the reviewed ones keep their pins.
  same(
    initialResidents.map(r => r['slot']),
    Array.from({ length: 246 }, (_, i) => i + 1),
    'gameplay.initial.residents.selection'
  );
  for (const r of rows(
    promotionRaw['residentModels'],
    'promotion.residentModels'
  )) {
    const slot = int(r['slot'], 'residentModels.slot', 1, 246);
    expectedEntries.add(slot);
    same(
      modelBindings.get(slot),
      r['geometry'],
      `gameplay.modelBindings.${slot}`
    );
    same(
      initialResidents.find(a => a['slot'] === slot)!['hasModel'],
      true,
      `gameplay.initial.residents.${slot}.hasModel`
    );
  }
  for (const r of requiredResidents) {
    const slot = int(r['slot'], 'residents.slot', 0, 511);
    if (r['geometry'] !== null) {
      expectedEntries.add(slot);
    }
    const actual = initialResidents.find(a => a['slot'] === slot)!;
    same(
      modelBindings.get(slot) ?? null,
      r['geometry'],
      `gameplay.modelBindings.${slot}`
    );
    same(
      actual['modelRecord'],
      r['initialModelRecord'],
      `gameplay.initial.residents.${slot}.modelRecord`
    );
    same(
      actual['hasModel'],
      r['geometry'] !== null,
      `gameplay.initial.residents.${slot}.hasModel`
    );
    same(
      await recordDigest(actual),
      r['initialRecordSha256'],
      `gameplay.initial.residents.${slot}.initialRecordSha256`
    );
  }
  for (const c of promotion.surfaceCells) {
    for (const entry of c.templates) {
      expectedEntries.add(entry);
      const selected = [...geometry.values()].filter(
        g =>
          g.family === 'model' &&
          ints(
            (g as unknown as Row)['entries'] ?? [],
            `${g.id}.entries`
          ).includes(entry)
      );
      same(
        selected.length,
        1,
        `surfaceCells.${c.group}.${c.cell}.templates.${entry}`
      );
      same(
        modelBindings.get(entry),
        selected[0]!.id,
        `gameplay.modelBindings.${entry}`
      );
    }
  }
  same(
    [...modelBindings.keys()].sort((a, b) => a - b),
    [...expectedEntries].sort((a, b) => a - b),
    'gameplay.modelBindings.selection'
  );
  same(
    Object.keys(
      record(gameplayRaw['modelBindingSources'], 'gameplay.modelBindingSources')
    ).sort(),
    [...modelBindings.keys()].map(String).sort(),
    'gameplay.modelBindingSources.selection'
  );
  const programmes = get(`${TOURCRAFT_ROOT}/presentation/programmes.json`);
  header(programmes, 'programmes', 'dion-play-programmes', 'gameplay-opening');
  const locationTriggers = readLocationTriggers(programmes['locationTriggers']);
  const driverScripts = readDriverScripts(programmes['driverScripts']);
  validateProgrammes(
    programmes,
    promotionRaw,
    legacy,
    get(`${TOURCRAFT_ROOT}/scripts.json`),
    locationTriggers,
    driverScripts
  );
  const islandServices = readIslandServices(programmes['islandServices']);
  // `$4DBF4` finds a record for every taxi's key, its metadata long's low byte.
  same(
    [...new Set(driverScripts.map(r => r.key))].sort((a, b) => a - b),
    [
      ...new Set(
        [...islandServices.groups.values()].flatMap(g =>
          g.taxis.map(t => t.metadata & 0xff)
        )
      )
    ].sort((a, b) => a - b),
    'driverScripts.records.keys'
  );
  const flights = readFlights(programmes['flights']);
  const keymap = record(
    programmes['registrationKeymap'],
    'programmes.registrationKeymap'
  );
  same(
    provenance(keymap['source'], 'programmes.registrationKeymap.source').range,
    [0x5_6a_a2, 0x5_6a_dc],
    'programmes.registrationKeymap.source'
  );
  const registrationKeymap = ints(
    keymap['bytes'],
    'programmes.registrationKeymap.bytes',
    0x3a,
    0,
    255
  );
  // The New Game's REGISTRATION CARD name, cursor and trigger candidate (ADR 0073, #1086).
  const seed = record(initial['registration'], 'gameplay.initial.registration');
  const seedSources = record(seed['sources'], 'registration.sources');
  for (const [k, range] of [
    ['name', [0x75_9a, 0x75_a4]],
    ['cursor', [0x6e_c2, 0x6e_c6]],
    ['triggerCandidate', [0x72_82, 0x72_83]]
  ] as const) {
    same(
      provenance(seedSources[k], `registration.sources.${k}`).range,
      range,
      `registration.sources.${k}`
    );
  }
  const registrationSeed = {
    cursor: int(seed['cursor'], 'registration.cursor', 0, 10),
    name: text(seed['name'], 'registration.name'),
    triggerCandidate: int(
      seed['triggerCandidate'],
      'registration.triggerCandidate',
      0,
      255
    )
  };
  same(registrationSeed.name.length, 10, 'registration.name.length');
  const latch = record(initial['keyLatch'], 'gameplay.initial.keyLatch');
  same(
    provenance(latch['source'], 'keyLatch.source').range,
    [0x71_fb, 0x71_fc],
    'keyLatch.source'
  );
  const keyLatchSeed = int(latch['value'], 'keyLatch.value', 0, 255);
  const seededAvailability = record(
    programmes['availability'],
    'programmes.availability'
  );
  const scriptAvailabilitySeed = Object.keys(seededAvailability)
    .map(k => int(Number(k), 'programmes.availability.id', 0, 255))
    .sort((a, b) => a - b)
    .map(
      id =>
        [
          id,
          int(
            seededAvailability[String(id)],
            `programmes.availability.${id}`,
            0,
            255
          )
        ] as const
    );
  const systemRaw = get(`${TOURCRAFT_ROOT}/presentation/system.json`);
  header(systemRaw, 'system', 'dion-play-system', 'gameplay-opening');
  const system = readSystem(systemRaw);
  same(
    systemRaw['drawLists'],
    promotionRaw['skyDrawLists'],
    'system.drawLists'
  );
  same(systemRaw['spaceScan'], promotionRaw['spaceScan'], 'system.spaceScan');
  const craft = get(`${TOURCRAFT_ROOT}/presentation/craft.json`);
  const arithmetic = readCraftArithmetic(craft);
  const parameters = rows(craft['parameters'], 'craft.parameters');
  same(
    parameters.map(p => [p['slot'], p['routine']]),
    [
      [0, 'space'],
      [1, 'surface-common']
    ],
    'craft.parameters.routine'
  );
  for (const p of parameters) {
    provenance(p['provenance'], `craft.parameters.${p['slot']}.provenance`);
    for (const k of ['damping', 'acceleration', 'lag', 'gain', 'retained10']) {
      int(p[k], `craft.parameters.${p['slot']}.${k}`, 0, 0xff_ff_ff_ff);
    }
    for (const k of ['pitch', 'rollPitchExponent', 'retained18', 'ceiling']) {
      int(p[k], `craft.parameters.${p['slot']}.${k}`, 0, 65_535);
    }
  }
  const mineSitesRaw = record(
    initial['mineSites'],
    'gameplay.initial.mineSites'
  );
  provenance(mineSitesRaw['source'], 'gameplay.initial.mineSites.source');
  provenance(
    mineSitesRaw['remainingSource'],
    'gameplay.initial.mineSites.remainingSource'
  );
  const mineSites: TourcraftMineSites = {
    cells: ints(
      mineSitesRaw['cells'],
      'gameplay.initial.mineSites.cells',
      6,
      1,
      255
    ),
    group: int(
      mineSitesRaw['group'],
      'gameplay.initial.mineSites.group',
      0,
      56
    ),
    remaining: int(
      mineSitesRaw['remaining'],
      'gameplay.initial.mineSites.remaining',
      0,
      6
    )
  };
  const debrisRaw = record(initial['debris'], 'gameplay.initial.debris');
  provenance(
    debrisRaw['coloursSource'],
    'gameplay.initial.debris.coloursSource'
  );
  provenance(
    debrisRaw['particlesSource'],
    'gameplay.initial.debris.particlesSource'
  );
  const debris: DionDebrisSpec = {
    colours: ints(
      debrisRaw['colours'],
      'gameplay.initial.debris.colours',
      DION_DEBRIS_PASSES,
      0,
      0x7_77
    ),
    particles: int(
      debrisRaw['particles'],
      'gameplay.initial.debris.particles',
      1,
      256
    )
  };
  provenance(
    initial['structureDamageSource'],
    'gameplay.initial.structureDamageSource'
  );
  const initialStructureDamage = rows(
    initial['structureDamage'],
    'gameplay.initial.structureDamage'
  ).map((d, i) => ({
    cell: int(d['cell'], `structureDamage[${i}].cell`, 0, 255),
    door: int(d['door'], `structureDamage[${i}].door`, 0, 255),
    group: int(d['group'], `structureDamage[${i}].group`, 0, 56),
    level: int(d['level'], `structureDamage[${i}].level`, 0, 255),
    word: int(d['word'], `structureDamage[${i}].word`, 0, 65_535)
  }));
  const content: TourcraftContent = {
    arithmetic,
    contentSha256: await tourcraftContentIdentity([
      ...expectedPaths.map(path => ({ path, text: loaded.get(path)!.text })),
      { path: TOURCRAFT_MANIFEST, text: manifestDocument.text }
    ]),
    craft,
    driverScripts,
    flights,
    gameplay: {
      debris,
      initial: initial as TourcraftGameplay['initial'],
      initialStructureDamage,
      mineSites,
      modelBindings,
      models,
      raw: gameplayRaw
    },
    geometry,
    head: readDionHead(headRaw),
    islandServices,
    keyLatchSeed,
    legacy,
    locationTriggers,
    programmes,
    promotion,
    registrationKeymap,
    registrationSeed,
    scriptAvailabilitySeed,
    support,
    system
  };
  tourcraftFrameWorld(content, 3);
  tourcraftFrameWorld(content, 23);
  tourcraftOpeningFrameState(content);
  return content;
};

/// The tables and routines `islandServices` was read against (#1067), in export order.
const ISLAND_SERVICE_PINS = [
  [
    'passenger rows',
    '$51A4E',
    '$51B7E',
    'b3c8ca5af2e5520ab7bfa5001e911748cb986f86752d6763d923477c957882ad'
  ],
  [
    'group lists',
    '$41800',
    '$42BD8',
    '6eb32ac5e09628440e3d9400632bbc29e3ff3861091e05f55fb70a3f90b9efb6'
  ],
  [
    'height sequences',
    '$51CA2',
    '$51CDA',
    '43c569b9d7c990bb58f7765aa315f488e7a5119960597f0b16b8624c774e5f52'
  ],
  [
    'service pass',
    '$518F0',
    '$5191C',
    'e432e00f16b6a3d77afac3ffb9f2a61be3b178b555c4490567a52dc5b2fffbaa'
  ],
  [
    'row placer',
    '$51B82',
    '$51BEE',
    '7da0f8004bae45f4570cae5d8207ba46caf227b7024fb471139fc67f86b5c5f8'
  ],
  [
    'list install',
    '$51BEE',
    '$51CA2',
    '6a0d07f0c41995a572eb5b7962fcf14086bb5a97e79193ecaab36246527bd26a'
  ],
  [
    'dwell steps',
    '$51CDE',
    '$51DA8',
    '15092d9a383b224ae048b85b6fbf0710205860e539aa1a963014650bf2f98e8f'
  ],
  [
    'bus step and move',
    '$51DA8',
    '$51E24',
    'f166ca408fd450284eb62f4ed708a16714be4aea9b453352697e1471d00dae8d'
  ],
  [
    'next point',
    '$51F40',
    '$52030',
    'cd79fbdcb798d1f51c5b395d89a8b91dac7d7ddf28e99fa6c61dae8c59a9b419'
  ],
  [
    'cell and zone',
    '$59E90',
    '$59EF0',
    'a643c0e12e5e098686ad782e3584e24de908c610af6139b6bcf7d14e860379c3'
  ]
] as const;
/// The routines the Driver Script records are read against (#1262), in export order.
const DRIVER_SCRIPT_PINS = [
  [
    'start lookup',
    '$4DBF4',
    '$4DC3C',
    '42edff16be360aa35896326a8671ea9cea2e1f20db4c7e167f2eee138e071ac2'
  ],
  [
    'script request',
    '$55A08',
    '$55A7E',
    'c3d767b89b67dcf80f6546c069558b614b37a5e854eaea55081fe2d77f5fa1bb'
  ],
  [
    'op $2B (if_taxi_passenger)',
    '$52F3E',
    '$52F54',
    'effaf5f2681bc7b974d2240db17726bfa46981c73bc5b1aab04872efce32163f'
  ]
] as const;
const readDriverScripts = (v: unknown): readonly DriverScriptRecord[] => {
  const raw = record(v, 'driverScripts');
  same(
    raw['pins'],
    DRIVER_SCRIPT_PINS.map(([role, lo, hi, sha256]) => ({
      range: [lo, hi],
      role,
      sha256
    })),
    'driverScripts.pins'
  );
  const records = rows(raw['records'], 'driverScripts.records').map((r, i) => {
    const at = `driverScripts.records.${i}`;
    return {
      destination: int(r['destination'], `${at}.destination`, 0, 255),
      key: int(r['key'], `${at}.key`, 1, 255),
      origin: int(r['origin'], `${at}.origin`, 0, 255),
      script: int(r['script'], `${at}.script`, 0, 255)
    };
  });
  if (records.length === 0) {
    fail('driverScripts.records: empty');
  }
  // The table lies within the group lists `$41800..$42BD8`, after its records' four bytes each.
  if (
    span(raw['source'], 'driverScripts.source', ISLAND_LISTS) <
    4 * records.length + 1
  ) {
    fail('driverScripts.source: shorter than its records');
  }
  return records;
};
const SERVICE_SLOT_COUNT = 12;
const LONG = 0xff_ff_ff_ff;
/// A Fare long: eight BCD digits, the last two hundredths.
const bcdFare = (v: unknown, at: string): number => {
  const fare = int(v, at, 0, LONG);
  if (!/^\d{8}$/.test(fare.toString(16).padStart(8, '0'))) {
    fail(`${at}: not eight BCD digits`);
  }
  return fare;
};

/// A source range's length in bytes, after checking it lies inside `within`.
const span = (
  v: unknown,
  at: string,
  within: readonly [number, number]
): number => {
  const {
    range: [lo, hi]
  } = provenance(v, at);
  if (lo < within[0] || hi > within[1]) {
    fail(`${at}: outside its pinned table`);
  }
  return hi - lo;
};

const ISLAND_LISTS = [0x4_18_00, 0x4_2b_d8] as const;

/// One service record's route in a group's `$41800` list: a closed loop of 4-adjacent cells,
/// whose record starts at `start` and spans `head` bytes, the route pairs and a terminator.
const readRoute = (
  raw: Row,
  at: string,
  head: number,
  start: number
): {
  readonly length: number;
  readonly points: readonly IslandRoutePoint[];
} => {
  const points = rows(raw['route'], `${at}.route`).map(
    (p, j): IslandRoutePoint => ({
      control: int(p['control'], `${at}.route[${j}].control`, 0, 15),
      x: int(p['x'], `${at}.route[${j}].x`, 0, 15),
      z: int(p['z'], `${at}.route[${j}].z`, 0, 15)
    })
  );
  if (points.length < 2) {
    fail(`${at}.route: fewer than two points`);
  }
  // `$51F40` moves one cell per segment and never snaps the high words, so a
  // route that is not a closed loop of 4-adjacent cells would leave its island.
  for (const [j, p] of points.entries()) {
    const q = points[(j + 1) % points.length]!;
    if (Math.abs(q.x - p.x) + Math.abs(q.z - p.z) !== 1) {
      fail(`${at}.route[${j}]: next point is not a 4-adjacent cell`);
    }
  }
  const length = span(raw['source'], `${at}.source`, ISLAND_LISTS);
  same(length, head + 2 + 2 * points.length, `${at}.source.length`);
  same(
    provenance(raw['source'], `${at}.source`).range[0],
    start,
    `${at}.source.start`
  );
  return { length, points };
};

/// A row of a group's location-trigger table `[$70FC]`: cell, region, Floor, script. The
/// indoor reader `$5B6BE` reads region 0 as any indoor region and a negative Floor as any
/// Floor; the surface reader `$55FE4` reads region `$FF` rows on a surface cell change.
export interface LocationTrigger {
  readonly cell: number;
  readonly floor: number;
  readonly region: number;
  readonly script: number;
}

const readLocationTriggers = (
  v: unknown
): ReadonlyMap<number, readonly LocationTrigger[]> => {
  const groups = rows(v, 'programmes.locationTriggers');
  same(
    groups.map(g => g['group']),
    WORKSPACE_GROUPS,
    'programmes.locationTriggers.group'
  );
  return new Map(
    groups.map(g => {
      const group = int(g['group'], 'locationTriggers.group', 0, 255);
      const at = `locationTriggers.${group}`;
      const triggers = rows(g['rows'], `${at}.rows`).map(
        (r, i): LocationTrigger => ({
          cell: int(r['cell'], `${at}.rows[${i}].cell`, 1, 255),
          floor: int(r['floor'], `${at}.rows[${i}].floor`, 0, 255),
          region: int(r['region'], `${at}.rows[${i}].region`, 0, 255),
          script: int(r['script'], `${at}.rows[${i}].script`, 0, 255)
        })
      );
      const source = provenance(g['source'], `${at}.source`).range;
      // Four bytes a row and the zero cell that ends the table.
      same(source[1] - source[0], 4 * triggers.length + 1, `${at}.source`);
      return [group, triggers] as const;
    })
  );
};

const readIslandServices = (v: unknown): TourcraftIslandServices => {
  const raw = record(v, 'islandServices');
  same(
    raw['pins'],
    ISLAND_SERVICE_PINS.map(([role, lo, hi, sha256]) => ({
      range: [lo, hi],
      role,
      sha256
    })),
    'islandServices.pins'
  );
  const rowsTable = [0x5_1a_4e, 0x5_1b_7e] as const;
  const listsTable = ISLAND_LISTS;
  const groupRows = rows(raw['groups'], 'islandServices.groups');
  same(
    groupRows.map(g => g['group']),
    WORKSPACE_GROUPS,
    'islandServices.groups.group'
  );
  const groups = new Map<number, IslandServiceGroup>();
  for (const g of groupRows) {
    const group = int(g['group'], 'islandServices.group', 0, 255);
    const at = `islandServices.${group}`;
    const listAt = address(g['list'], `${at}.list`);
    if (listAt < listsTable[0] || listAt >= listsTable[1]) {
      fail(`${at}.list: outside its pinned table`);
    }
    same(
      span(g['pointerSource'], `${at}.pointerSource`, listsTable),
      2,
      `${at}.pointerSource.length`
    );
    // `$51BEE` reads the group's list offset at `$41802 + 2·group`.
    same(
      provenance(g['pointerSource'], `${at}.pointerSource`).range[0],
      listsTable[0] + 2 + 2 * group,
      `${at}.pointerSource.start`
    );
    const passengers = rows(g['passengers'], `${at}.passengers`).map(
      (p, i): IslandPassengerRow => {
        const pat = `${at}.passengers[${i}]`;
        same(
          span(p['source'], `${pat}.source`, rowsTable),
          16,
          `${pat}.source`
        );
        const pose = provenance(p['poseSource'], `${pat}.poseSource`).range;
        same(pose[1] - pose[0], 10, `${pat}.poseSource`);
        const heading = int(p['heading'], `${pat}.heading`, 0, 0xff_ff);
        const descriptor = int(
          p['descriptor'],
          `${pat}.descriptor`,
          0,
          0xff_ff
        );
        same(p['yaw'], (heading >> 2) & 0xff, `${pat}.yaw`);
        same(
          int(p['head'], `${pat}.head`, 0, 0x7f_ff) * 2,
          descriptor,
          `${pat}.head`
        );
        return {
          cell: int(p['cell'], `${pat}.cell`, 0, 255),
          descriptor,
          fare: int(p['fare'], `${pat}.fare`, 0, LONG),
          head: descriptor >> 1,
          heading,
          message: int(p['message'], `${pat}.message`, 0, 255),
          slot: int(p['slot'], `${pat}.slot`, 12, 15),
          x: int(p['x'], `${pat}.x`, 0, LONG),
          yaw: (heading >> 2) & 0xff,
          z: int(p['z'], `${pat}.z`, 0, LONG),
          zone: int(p['zone'], `${pat}.zone`, 0, 255)
        };
      }
    );
    if (new Set(passengers.map(p => p.slot)).size !== passengers.length) {
      fail(`${at}.passengers.slot: duplicate slot`);
    }
    const busRows = rows(g['buses'], `${at}.buses`);
    const taxiRows = rows(g['taxis'], `${at}.taxis`);
    const count = busRows.length + taxiRows.length;
    if (count > SERVICE_SLOT_COUNT) {
      fail(`${at}: more than ${SERVICE_SLOT_COUNT} service slots`);
    }
    let bytes = count < SERVICE_SLOT_COUNT ? 2 : 0;
    // The records follow one another from the list's start, one per slot from 16; a bus record
    // has a route number word, a taxi record a metadata long and a fare long (`$51BEE`).
    let next = listAt;
    const buses: IslandBusRecord[] = [];
    const taxis: IslandTaxiRecord[] = [];
    const ordered = [
      ...busRows.map(b => ({ kind: 'bus' as const, row: b })),
      ...taxiRows.map(t => ({ kind: 'taxi' as const, row: t }))
    ].sort((a, b) => Number(a.row['slot']) - Number(b.row['slot']));
    for (const [i, { kind, row }] of ordered.entries()) {
      const rat =
        kind === 'bus'
          ? `${at}.buses[${buses.length}]`
          : `${at}.taxis[${taxis.length}]`;
      same(row['slot'], 16 + i, `${rat}.slot`);
      const read = readRoute(row, rat, kind === 'bus' ? 4 : 10, next);
      next += read.length;
      bytes += read.length;
      if (kind === 'bus') {
        buses.push({
          rate: int(row['rate'], `${rat}.rate`, 1, 0x7f_ff),
          route: read.points,
          routeNumber: int(
            row['routeNumber'],
            `${rat}.routeNumber`,
            0,
            0xff_ff
          ),
          slot: 16 + i
        });
      } else {
        taxis.push({
          fare: bcdFare(row['fare'], `${rat}.fare`),
          metadata: int(row['metadata'], `${rat}.metadata`, 0, LONG),
          rate: int(row['rate'], `${rat}.rate`, -0x80_00, -1),
          route: read.points,
          slot: 16 + i
        });
      }
    }
    const source = provenance(g['source'], `${at}.source`);
    same(source.range[0], listAt, `${at}.source.start`);
    same(
      span(g['source'], `${at}.source`, listsTable),
      bytes,
      `${at}.source.length`
    );
    groups.set(group, { buses, group, passengers, taxis });
  }
  const heights = record(raw['heights'], 'islandServices.heights');
  const descent = ints(
    heights['descent'],
    'islandServices.heights.descent',
    undefined,
    0,
    127
  );
  const rise = ints(
    heights['rise'],
    'islandServices.heights.rise',
    undefined,
    0,
    127
  );
  const source = provenance(heights['source'], 'islandServices.heights.source');
  same(
    [source.range[0], source.range[1] - source.range[0]],
    [0x5_1c_a2, descent.length + rise.length + 2],
    'islandServices.heights.source'
  );
  return { groups, heights: { descent, rise } };
};

const validateProgrammes = (
  raw: Row,
  promotion: Row,
  legacy: DionContent,
  scripts: Row,
  locationTriggers: ReadonlyMap<number, readonly LocationTrigger[]>,
  driverScripts: readonly DriverScriptRecord[]
): void => {
  const opcodes = new Map(
    rows(scripts['opcodes'], 'scripts.opcodes').map(r => [r['op'], r['name']])
  );
  const boundaries = new Set(
    legacy.scripts.routines.flatMap(r => r.instructions.map(i => i.address))
  );
  const routines = rows(raw['scripts'], 'programmes.scripts');
  same(
    routines.map(r => r['id']),
    rows(promotion['nonGeometryClosure'], 'nonGeometryClosure')
      .filter(r =>
        [
          'outward-script-29',
          'return-script-2A',
          'election-77',
          'first-election-continuation',
          'mining-13',
          'mining-continuation',
          'final-election-continuation'
        ].includes(String(r['id']))
      )
      .map(r => r['id'])
      .concat(
        'pickup-responses',
        'vesta-election',
        'dion-endgame',
        'location-triggers',
        'taxi-drivers'
      ),
    'programmes.scripts.closure'
  );
  for (const r of routines) {
    same(r['aligned'], true, `programmes.${r['id']}.aligned`);
    same(r['unknownOpcodes'], [], `programmes.${r['id']}.unknownOpcodes`);
    if (
      rows(r['instructions'], `programmes.${r['id']}.instructions`).length === 0
    ) {
      fail(`programmes.${r['id']}: empty routine`);
    }
  }
  const instructions = [
    ...routines,
    record(raw['sharedReturn'], 'programmes.sharedReturn')
  ].flatMap(r => rows(r['instructions'], 'programmes.instructions'));
  for (const ins of instructions) {
    boundaries.add(address(ins['address'], 'programmes.instruction.address'));
    same(
      ins['name'],
      opcodes.get(ins['op']),
      `programmes.${ins['address']}.name/op`
    );
    provenance(ins['source'], 'programmes.instruction.source');
    accountOperands(ins);
    if (ins['op'] === '$2A') {
      const operands = list(
        ins['operands'],
        `programmes.${ins['address']}.operands`
      );
      const operand = address(
        operands[0],
        `programmes.${ins['address']}.operand`
      );
      const programme = 0xff ^ operand;
      if (operand > 0xff || !isValidEncounterProgramme(programme)) {
        fail(
          `programmes.${ins['address']}.encounter: unsupported programme ${programme}`
        );
      }
    }
  }
  const excluded = record(
    promotion['reachableScriptEntries'],
    'reachableScriptEntries'
  );
  // Registration (#1086) sets flag 10, so the election result's candidate branch is admitted.
  same(
    excluded['defaultFlag10MustRemainUnreachable'],
    false,
    'reachableScriptEntries.defaultFlag10MustRemainUnreachable'
  );
  same(
    excluded['excludedBranchTargets'],
    [],
    'reachableScriptEntries.excludedBranchTargets'
  );
  for (const ins of instructions) {
    const targets = [
      ins['target'],
      ...list(ins['operands'] ?? [], 'operands').flatMap(o =>
        typeof o === 'object' && o !== null
          ? [record(o, 'operand')['address']]
          : []
      )
    ].filter(v => v !== undefined);
    for (const t of targets) {
      // store2's destination is mutable state, not an executable dependency.
      if (ins['name'] === 'store2') {
        continue;
      }
      const target = address(t, 'programmes.target');
      if (!boundaries.has(target)) {
        fail(`programmes.${ins['address']}.target: missing dependency ${t}`);
      }
    }
  }
  const gated = ints(
    raw['gatedLocationTriggers'],
    'programmes.gatedLocationTriggers',
    undefined,
    0,
    255
  );
  const gatedSet = new Set(gated);
  const triggerScripts = new Set(
    [...locationTriggers.values()].flatMap(rows => rows.map(r => r.script))
  );
  for (const id of gated) {
    if (!triggerScripts.has(id)) {
      fail(`programmes.gatedLocationTriggers: ${id} is not a location trigger`);
    }
  }
  const setsAdvertisingFlag = instructions.some(
    ins =>
      ins['op'] === '$10' &&
      address(
        list(ins['operands'], `programmes.${ins['address']}.operands`)[0],
        `programmes.${ins['address']}.flag`
      ) < 6
  );
  const expectedEntries = [
    ...new Set(
      [
        2,
        3,
        15,
        ...(setsAdvertisingFlag ? [16] : []),
        17,
        18,
        19,
        24,
        28,
        41,
        42,
        115,
        118,
        119,
        121,
        122,
        129,
        ...triggerScripts,
        ...driverScripts.map(r => r.script)
      ].filter(id => !gatedSet.has(id))
    )
  ]
    .map(String)
    .sort();
  const entries = record(raw['entries'], 'programmes.entries');
  same(
    Object.keys(entries).sort(),
    expectedEntries,
    'programmes.entries.closure'
  );
  const availability = record(raw['availability'], 'programmes.availability');
  same(
    Object.keys(availability).sort(),
    [...new Set([25, 51, 52, ...Object.keys(entries).map(Number)])]
      .map(String)
      .sort(),
    'programmes.availability.closure'
  );
  for (const [entry, target] of Object.entries(
    record(raw['entries'], 'programmes.entries')
  )) {
    if (!boundaries.has(address(target, `programmes.entries.${entry}`))) {
      fail(`programmes.entries.${entry}: missing instruction`);
    }
  }
  const poll = record(raw['poll'], 'programmes.poll');
  ints(poll['bytes'], 'programmes.poll.bytes', 2, 0, 255);
  provenance(poll['source'], 'programmes.poll.source');
  const faces = record(raw['faceSequences'], 'programmes.faceSequences');
  same(
    Object.keys(faces).sort(),
    ['$A1', '$A5'],
    'programmes.faceSequences.closure'
  );
  const tokens = rows(
    record(promotion['renderSupportSelection'], 'renderSupportSelection')[
      'tokens'
    ],
    'renderSupportSelection.tokens'
  );
  for (const [key, value] of Object.entries(faces)) {
    const face = record(value, `programmes.faceSequences.${key}`);
    int(
      face['selector'],
      `programmes.faceSequences.${key}.selector`,
      0,
      65_535
    );
    const selected = tokens.find(t => t['token'] === key)!;
    const animation = record(selected['animation'], `token.${key}.animation`);
    const sequences = record(animation['sequences'], `token.${key}.sequences`);
    for (const name of ['base', 'alternate']) {
      const sequence = record(sequences[name], `token.${key}.${name}`);
      const values = ints(
        face[name],
        `programmes.faceSequences.${key}.${name}`,
        int(sequence['glyphPositions'], 'glyphPositions') + 1,
        0,
        255
      );
      same(
        values.at(-1),
        0,
        `programmes.faceSequences.${key}.${name}.terminator`
      );
      const permitted = ints(sequence['glyphCodes'], 'glyphCodes');
      if (values.slice(0, -1).some(code => !permitted.includes(code))) {
        fail(`programmes.faceSequences.${key}.${name}: unsupported glyph`);
      }
    }
  }
  const heads = record(raw['headSequences'], 'programmes.headSequences');
  for (const ins of instructions.filter(i => i['name'] === 'store2')) {
    const operands = list(ins['operands'], 'store2.operands');
    if (record(operands[0], 'store2.destination')['address'] === '$6FF4A') {
      const target = address(ins['value'], 'store2.value') + 0x6_fd_44;
      const key = '$' + target.toString(16).toUpperCase().padStart(5, '0');
      const sequence = ints(
        heads[key],
        `programmes.headSequences.${key}`,
        undefined,
        0,
        255
      );
      same(sequence.at(-1), 0, `programmes.headSequences.${key}.terminator`);
    }
  }
  const tone = record(raw['collisionTone'], 'programmes.collisionTone');
  same(tone['entry'], '$4C8A0', 'programmes.collisionTone.entry');
  same(tone['channel'], 'B', 'programmes.collisionTone.channel');
  same(
    tone['registers'],
    [
      [9, 31],
      [11, 33],
      [12, 48],
      [13, 9]
    ],
    'programmes.collisionTone.registers'
  );
  ints(tone['periods'], 'programmes.collisionTone.periods', 9, 0, 65_535);
  const encounter = record(raw['encounter'], 'programmes.encounter');
  const pairs = rows(encounter['pairs'], 'programmes.encounter.pairs');
  same(
    pairs.map(p => p['address']),
    [
      '$06E50',
      '$06E54',
      '$06E58',
      '$06E5C',
      '$06E60',
      '$06E64',
      '$06E68',
      '$06E6C',
      '$06E70',
      '$06E74',
      '$06E78',
      '$06E7C',
      '$06E80'
    ],
    'programmes.encounter.pairs.address'
  );
  for (const p of pairs) {
    int(p['count'], 'programmes.encounter.pairs.count', 0, 255);
    int(p['request'], 'programmes.encounter.pairs.request', 0, 255);
  }
  const paths = rows(
    encounter['trajectories'],
    'programmes.encounter.trajectories'
  );
  same(
    paths.map(p => p['address']),
    ['$522BC', '$522E2', '$52308'],
    'programmes.encounter.trajectories.address'
  );
  for (const p of paths) {
    const records = rows(
      p['records'],
      `programmes.encounter.${p['address']}.records`
    );
    same(
      records.length,
      4,
      `programmes.encounter.${p['address']}.records.length`
    );
    for (const r of records) {
      for (const axis of ['x', 'y', 'z']) {
        int(r[axis], `trajectory.${axis}`, -32_768, 32_767);
      }
      int(r['shift'], 'trajectory.shift', 0, 127);
      int(r['count'], 'trajectory.count', 0, 255);
    }
  }
  const hostilePairs = rows(
    encounter['hostilePairs'],
    'programmes.encounter.hostilePairs'
  );
  same(
    hostilePairs.map(p => p['address']),
    [
      '$06E52',
      '$06E56',
      '$06E5A',
      '$06E5E',
      '$06E62',
      '$06E66',
      '$06E6A',
      '$06E6E',
      '$06E72',
      '$06E76',
      '$06E7A',
      '$06E7E',
      '$06E82'
    ],
    'programmes.encounter.hostilePairs.address'
  );
  for (const p of hostilePairs) {
    int(p['count'], 'programmes.encounter.hostilePairs.count', 0, 255);
    int(p['request'], 'programmes.encounter.hostilePairs.request', 0, 255);
  }
  const hostilePaths = rows(
    encounter['hostileTrajectories'],
    'programmes.encounter.hostileTrajectories'
  );
  same(
    hostilePaths.map(p => p['address']),
    ['$5232E', '$52354', '$5237A'],
    'programmes.encounter.hostileTrajectories.address'
  );
  for (const p of hostilePaths) {
    const records = rows(
      p['records'],
      `programmes.encounter.${p['address']}.records`
    );
    same(
      records.length,
      4,
      `programmes.encounter.${p['address']}.records.length`
    );
    for (const r of records) {
      for (const axis of ['x', 'y', 'z']) {
        int(r[axis], `hostileTrajectory.${axis}`, -32_768, 32_767);
      }
      int(r['shift'], 'hostileTrajectory.shift', 0, 127);
      if (typeof r['fire'] !== 'boolean') {
        fail('hostileTrajectory.fire: not a boolean');
      }
      int(r['count'], 'hostileTrajectory.count', 0, 255);
    }
  }
  const hostileLists = record(
    encounter['hostileActorLists'],
    'programmes.encounter.hostileActorLists'
  );
  same(
    Object.keys(hostileLists).sort(),
    ['$FD', '$FE', '$FF'],
    'programmes.encounter.hostileActorLists.keys'
  );
  for (const [key, value] of Object.entries(hostileLists)) {
    for (const row of rows(
      value,
      `programmes.encounter.hostileActorLists.${key}`
    )) {
      int(row['slot'], `hostileActorLists.${key}.slot`, 56, 58);
      address(row['trajectory'], `hostileActorLists.${key}.trajectory`);
    }
  }
};

/// The two TOURCRAFT Flights, each pinned to its row, group, script, landing Body and the
/// length of its used stream; the last action is the recorded Leave `$26`.
const FLIGHTS = [
  ['$66D2A', '$51ADE', 3, 0x29, 100, 134, 927],
  ['$66E4E', '$51AEE', 23, 0x2a, 60, 113, 856]
] as const;
const readFlights = (
  v: unknown
): ReadonlyMap<string, TourcraftFlightRecord> => {
  const raw = record(v, 'programmes.flights');
  same(
    Object.keys(raw).sort(),
    FLIGHTS.map(f => f[0]),
    'programmes.flights'
  );
  return new Map(
    FLIGHTS.map(([stream, row, group, script, lands, used, last]) => {
      const at = `programmes.flights.${stream}`;
      const f = record(raw[stream], at);
      same(
        [f['row'], f['group'], f['script'], f['lands'], f['lastConsumedFrame']],
        [row, group, script, lands, last],
        at
      );
      provenance(f['source'], `${at}.source`);
      const h = record(f['header'], `${at}.header`);
      same(h['eyeY'], 63, `${at}.header.eyeY`);
      const actions = rows(f['actions'], `${at}.actions`);
      same(actions.length, used, `${at}.actions.length`);
      let previous = 0;
      const read = actions.map((action, i) => {
        previous = int(
          action['frame'],
          `${at}.actions[${i}].frame`,
          previous,
          last
        );
        const kind = action['kind'];
        if (kind !== 'key' && kind !== 'stick') {
          return fail(`${at}.actions[${i}].kind: invalid control`);
        }
        return {
          frame: previous,
          kind,
          value: int(action['value'], `${at}.actions[${i}].value`, 0, 127)
        } as const;
      });
      same(
        [read.at(-1)?.frame, read.at(-1)?.kind, read.at(-1)?.value],
        [last, 'key', 0x26],
        `${at}.leave`
      );
      const systemEye = ints(h['systemEye'], `${at}.header.systemEye`, 3);
      return [
        stream,
        {
          actions: read,
          group,
          header: {
            systemEye: [systemEye[0]!, systemEye[1]!, systemEye[2]!],
            x: int(h['x'], `${at}.header.x`),
            yaw: int(h['yaw'], `${at}.header.yaw`, 0, 65_535),
            z: int(h['z'], `${at}.header.z`)
          },
          lands,
          lastConsumedFrame: last,
          row,
          script,
          stream
        }
      ] as const;
    })
  );
};

const validateInitial = (initial: Row): void => {
  readDionOpening(initial['opening']);
  int(initial['playerZone'], 'gameplay.initial.playerZone', 0, 8);
  same(
    initial['ownerWidths'],
    TOURCRAFT_OWNER_WIDTHS,
    'gameplay.initial.ownerWidths'
  );
  const owners = record(initial['owners'], 'gameplay.initial.owners');
  for (const [group, fields] of Object.entries(TOURCRAFT_OWNER_WIDTHS)) {
    const values = record(owners[group], `owners.${group}`);
    for (const [name, width] of Object.entries(fields)) {
      int(
        values[name],
        `owners.${group}.${name}`,
        0,
        width === 1 ? 255 : width === 2 ? 65_535 : 0xff_ff_ff_ff
      );
    }
  }
  ints(initial['soundRegisters'], 'soundRegisters', 14, 0, 255);
  const gates = record(initial['beaconGates'], 'gameplay.initial.beaconGates');
  same(
    Object.keys(gates).sort(),
    ['4', '5'],
    'gameplay.initial.beaconGates.selection'
  );
  for (const [k, v] of Object.entries(gates)) {
    if (typeof v !== 'boolean') {
      fail(`gameplay.initial.beaconGates.${k}: not a boolean`);
    }
  }
  ints(
    initial['carriedStack'],
    'gameplay.initial.carriedStack',
    undefined,
    0,
    255
  );
  const vm = record(initial['vm'], 'gameplay.initial.vm');
  address(vm['pc'], 'gameplay.initial.vm.pc');
  for (const k of [
    'queue',
    'wait',
    'timer',
    'timedTarget',
    'busy',
    'continuation',
    'hold'
  ]) {
    int(vm[k], `gameplay.initial.vm.${k}`, 0, 65_535);
  }
  for (const [k, v] of Object.entries(
    record(initial['availability'], 'gameplay.initial.availability')
  )) {
    int(v, `gameplay.initial.availability.${k}`, 0, 255);
  }
  const view = record(initial['view'], 'gameplay.initial.view');
  for (const k of [
    'roll',
    'pitch',
    'yaw',
    'longitude',
    'latitude',
    'headSelector',
    'headCount',
    'headProfile'
  ]) {
    int(view[k], `gameplay.initial.view.${k}`, 0, 65_535);
  }
  address(view['headCursor'], 'gameplay.initial.view.headCursor');
  const faces = record(initial['faceTokens'], 'gameplay.initial.faceTokens');
  same(
    Object.keys(faces).sort(),
    ['$A1', '$A5'],
    'gameplay.initial.faceTokens'
  );
  for (const [k, v] of Object.entries(faces)) {
    const face = record(v, `gameplay.initial.faceTokens.${k}`);
    for (const field of ['output', 'baseCursor', 'alternateCursor']) {
      int(face[field], `gameplay.initial.faceTokens.${k}.${field}`, 0, 65_535);
    }
  }
  const residents = rows(initial['residents'], 'gameplay.initial.residents');
  same(residents.length, 246, 'gameplay.initial.residents.length');
  const carry = record(initial['carry'], 'gameplay.initial.carry');
  for (const k of ['capacity', 'store', 'scroll']) {
    int(carry[k], `gameplay.initial.carry.${k}`, 0, 65_535);
  }
  for (const [k, v] of Object.entries(
    record(initial['labels'], 'gameplay.initial.labels')
  )) {
    int(Number(k), `gameplay.initial.labels.${k}`, 1, 246);
    if (!/^[ -~]{16}$/.test(text(v, `gameplay.initial.labels.${k}`))) {
      fail(`gameplay.initial.labels.${k}: not sixteen printable characters`);
    }
  }
  unique(residents, 'slot', 'gameplay.initial.residents');
  for (const r of residents) {
    if (typeof r['hasModel'] !== 'boolean') {
      fail(`gameplay.initial.residents.${r['slot']}.hasModel: not a boolean`);
    }
    rows(
      r['provenance'],
      `gameplay.initial.residents.${r['slot']}.provenance`
    ).forEach((p, i) =>
      provenance(p, `gameplay.initial.residents.${r['slot']}.provenance.${i}`)
    );
    address(
      r['modelRecord'],
      `gameplay.initial.residents.${r['slot']}.modelRecord`
    );
  }
};

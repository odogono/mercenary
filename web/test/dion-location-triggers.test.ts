import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import type { TourcraftScriptState } from '../src/dion/tourcraftNarrative.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { frames } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1131: Location Trigger scripts exported by rule across all admitted Bodies (ADR 0075):
/// opcodes `$1C` (`set_71FA`) and `$27` (`model_swap_a`), representative METIS / TOLOSA /
/// ERIS scripts, rule-derived availability bytes, Save/Resume round trips, and gated
/// hostile `$2A` encounters (`$88`, `$8C`).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const Y = 0x15;

class TriggerSession extends TourcraftSession {
  /// Run `$5B6BE` (`locationTrigger`) against a specific admitted group's trigger table.
  triggerAt(
    group: number,
    at: {
      readonly cell: number;
      readonly floor: number;
      readonly region: number;
      readonly regionFlags?: number;
    }
  ): number | null {
    const rows = this.promoted.locationTriggers.get(group) ?? [];
    const unported = this.narrative.locationTrigger(rows, {
      ...at,
      regionFlags: at.regionFlags ?? 0
    });
    this.state = { ...this.state, narrative: this.narrative.state };
    return unported;
  }
  /// Run `$55FE4` (`surfaceTrigger`) against a specific admitted group's trigger table.
  surfaceTriggerAt(group: number, cell: number): number | null {
    const rows = this.promoted.locationTriggers.get(group) ?? [];
    const unported = this.narrative.surfaceTrigger(rows, cell);
    this.state = { ...this.state, narrative: this.narrative.state };
    return unported;
  }
  /// Seed flags, cash, and optional held resident bits, as earlier play would have.
  given(
    flags: readonly number[],
    cash: string,
    heldSlots: readonly number[] = []
  ): void {
    const set = [...this.narrative.state.flags];
    for (const f of flags) {
      set[f] = true;
    }
    this.narrative.state = { ...this.narrative.state, flags: set };
    const held = new Set(heldSlots);
    const stack = [...this.state.tourcraft!.carry.stack, ...heldSlots];
    this.state = {
      ...this.state,
      cash,
      gauges: {
        ...this.state.gauges,
        inventory: stack.includes(108) ? stack.length : stack.length * 2
      },
      narrative: this.narrative.state,
      tourcraft: {
        ...this.state.tourcraft!,
        carry: {
          ...this.state.tourcraft!.carry,
          stack
        },
        residents: this.state.tourcraft!.residents.map(r =>
          held.has(r.slot)
            ? { ...r, body: 30, bodyOffset: 0x78, state: r.state | 0x80 }
            : r
        )
      }
    };
  }
  /// Latch a key into `$71FB`, as an earlier key press before entering a room would.
  latch(scancode: number): void {
    this.narrative.latchKey(scancode);
    this.state = { ...this.state, narrative: this.narrative.state };
  }
}

const restore = async (s: TourcraftSession) =>
  TriggerSession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );

const messages = (s: TourcraftSession, count: number): string[] => {
  const seen: string[] = [];
  let serial = s.snapshot.narrative.message.serial;
  for (let i = 0; i < count; i += 1) {
    frames(s);
    s.drainSound();
    s.deliverEvents(() => true);
    if (s.snapshot.narrative.message.serial !== serial) {
      serial = s.snapshot.narrative.message.serial;
      seen.push(s.snapshot.narrative.message.text);
    }
  }
  return seen;
};

const until = (s: TourcraftSession, text: string, limit = 1500): string[] => {
  const seen: string[] = [];
  while (!seen.includes(text)) {
    if (seen.length > 40 || limit-- <= 0) {
      throw new Error(`never showed ${text}: ${seen.join(' | ')}`);
    }
    seen.push(...messages(s, 1));
  }
  return seen;
};

// Play the opening once. Each trigger starts with its own copy of the
// simulation and NorthTalk continuation at the first foreground release.
const idleResume = await (async () => {
  const s = await TriggerSession.create(content);
  for (let i = 0; i < 950; i += 1) {
    messages(s, 1);
    if (!s.snapshot.narrative.flags[6]) {
      break;
    }
  }
  expect(s.snapshot.narrative.flags[6]).toBe(false);
  return s.captureResume();
})();

const idleSession = async () =>
  TriggerSession.create(content, structuredClone(idleResume));

const scriptState = (s: TourcraftSession) =>
  s.snapshot.narrative as TourcraftScriptState;

const availability = (s: TourcraftSession, id: number) =>
  new Map(scriptState(s).availabilityBytes).get(id);

test('availability table is exported by rule and all Location Triggers are admitted', async () => {
  const s = await TriggerSession.create(content);
  const table = new Map(scriptState(s).availabilityBytes);
  // 41 admitted Location Triggers + implicit script $10 (16) + 11 base/opening/trip/return/pickup/registration scripts + 2 ballot scripts ($02, $03) + 6 endgame scripts ($11, $12, $76, $79, $7A, $81) + 61 further taxi Driver Scripts (#1262) = 122.
  expect(table.size).toBe(122);
  expect(table.get(4)).toBe(0xe0);
  expect(table.get(16)).toBe(0xa0);
  expect(table.get(18)).toBe(0xa0);
  expect(table.get(30)).toBe(0xa0);
  expect(table.get(114)).toBe(0xe0);
  expect(table.get(117)).toBe(0xa0);
  expect(table.get(129)).toBe(0xa0);
  expect(table.get(130)).toBe(0x80);
  expect(table.get(153)).toBe(0xa0);
  expect(table.get(156)).toBe(0xa0);
  expect(table.get(157)).toBe(0xa0);
  // All formerly-gated `$2A` triggers (`136` ERIS ATC Alert, `137` GAEA Air Activity,
  // `140` CLOTHO Bil Industries, `142`/`143` DION Bil guards) are now admitted (#1201).
  expect(table.get(136)).toBe(0xe0);
  expect(table.get(137)).toBe(0xe0);
  expect(table.get(140)).toBe(0xe0);
  expect(table.get(142)).toBe(0xe0);
  expect(table.get(143)).toBe(0xe0);
  expect(content.programmes['gatedLocationTriggers']).toEqual([]);
});

test('op $1C clears the key latch $71FB before ERIS TELEVISION asks (OK?), and Y accepts after Save/Resume', async () => {
  const s = await idleSession();
  // Candidate (flag 10) with 20 million cash, and 'Y' already latched in `$71FB` before entry.
  s.given([10], '002000000000');
  s.latch(Y);
  expect(scriptState(s).lastKey).toBe(Y);

  // Group 17 cell 20 Floor 9 -> script 4 (`$04`, ERIS TELEVISION).
  expect(s.triggerAt(17, { cell: 20, floor: 9, region: 0 })).toBeNull();
  const prompt = "THAT'S THE SPEND - 18 MILLION? - (OK?)";
  const asked = until(s, prompt);
  expect(asked).toContain('18 MILLION IS THE BILLING - RESULTS GUARANTEED');

  // `$1C` (`set_71FA`) ran right before the prompt, clearing `$71FB` to `$FF` so the
  // pre-latched 'Y' did not auto-accept.
  expect(scriptState(s).lastKey).toBe(0xff);
  expect(s.snapshot.cash).toBe('002000000000');
  expect(s.snapshot.narrative.flags[2]).toBe(false);

  // Save/Resume while waiting on `if_key`, then press Y to accept.
  const resumed = await restore(s);
  expect(scriptState(resumed).lastKey).toBe(0xff);
  resumed.latch(Y);
  const reply = until(resumed, 'EXCELLENT -  - WELL DONE!');
  expect(reply.length).toBeGreaterThan(0);
  messages(resumed, 40);

  expect(resumed.snapshot.cash).toBe('000200000000');
  expect(resumed.snapshot.narrative.flags[2]).toBe(true);
  // Poll byte `$6EAA` starts at `$27` (27%) and `adjust_6EAA $06` raises it to `$33` (33%).
  expect(scriptState(resumed).poll).toEqual([0x33, 0x67]);
});

test('op $27 (script 117) skips swap without key 32, and with key 32 swaps 97/218 and clears fixed bits across Save/Resume', async () => {
  // Without key 32 (`$20`): script 117 consumes availability and branches over `$27`.
  const withoutKey = await idleSession();
  expect(
    withoutKey.triggerAt(23, { cell: 18, floor: 10, region: 11 })
  ).toBeNull();
  messages(withoutKey, 20);
  expect(availability(withoutKey, 117)).toBe(0x20);
  const checkPreSwap = (s: TourcraftSession) => {
    const residents = new Map(
      s.snapshot.tourcraft!.residents.map(r => [r.slot, r])
    );
    expect(residents.get(97)!.model).toBeNull();
    expect(residents.get(97)!.state).toBe(20);
    expect(residents.get(218)!.model).toBe(218);
    expect(residents.get(224)!.state).toBe(30);
  };
  checkPreSwap(withoutKey);
  checkPreSwap(await restore(withoutKey));

  // Refuses an incoherent partial swap after no-key script 117 (only table 224 unfixed).
  const partialNoKey = encodeTourcraftRecord(
    content,
    withoutKey.captureResume(),
    tourcraftWhere(withoutKey)
  );
  const partialParsed = JSON.parse(partialNoKey) as {
    snapshot: {
      snapshot: {
        tourcraft: {
          residents: { model: number | null; slot: number; state: number }[];
        };
      };
    };
  };
  const table224 = partialParsed.snapshot.snapshot.tourcraft.residents.find(
    r => r.slot === 224
  )!;
  table224.state = 14;
  expect(() =>
    decodeTourcraftRecord(JSON.stringify(partialParsed), content)
  ).toThrow('Wrong HQ model-swap resident state');

  // With key 32 (`$20`) held: script 117 executes `$27` (`model_swap_a`).
  const withKey = await idleSession();
  withKey.given([], '000000000000', [32]);
  expect(withKey.triggerAt(23, { cell: 18, floor: 10, region: 11 })).toBeNull();
  messages(withKey, 20);
  expect(availability(withKey, 117)).toBe(0x20);

  const checkSwapped = (s: TourcraftSession) => {
    const residents = new Map(
      s.snapshot.tourcraft!.residents.map(r => [r.slot, r])
    );
    // Chair 97 -> entry 316 (`BIL'S CHAIR`), fixed bit 4 cleared (20 -> 4).
    expect(residents.get(97)!.model).toBe(316);
    expect(residents.get(97)!.state).toBe(4);
    // PCB 218 -> entry 317 (`P C BIL`), state unchanged (4).
    expect(residents.get(218)!.model).toBe(317);
    expect(residents.get(218)!.state).toBe(4);
    // Table 224 -> fixed bit 4 cleared (30 -> 14).
    expect(residents.get(224)!.state).toBe(14);
  };

  checkSwapped(withKey);
  checkSwapped(await restore(withKey));

  // Later Model-B swap after Model-A (flag 22 set, PCB 218 model -> null, chair 97 and table 224 stay unfixed).
  const afterAB = encodeTourcraftRecord(
    content,
    withKey.captureResume(),
    tourcraftWhere(withKey)
  );
  const abParsed = JSON.parse(afterAB) as {
    snapshot: {
      snapshot: {
        narrative: { flags: boolean[] };
        tourcraft: {
          residents: { model: number | null; slot: number; state: number }[];
        };
      };
    };
  };
  abParsed.snapshot.snapshot.narrative.flags[22] = true;
  abParsed.snapshot.snapshot.tourcraft.residents.find(
    r => r.slot === 218
  )!.model = null;
  const restoredAB = await TriggerSession.create(
    content,
    decodeTourcraftRecord(JSON.stringify(abParsed), content).snapshot
  );
  const resAB = new Map(
    restoredAB.snapshot.tourcraft!.residents.map(r => [r.slot, r])
  );
  expect(resAB.get(97)!.model).toBe(316);
  expect(resAB.get(97)!.state).toBe(4);
  expect(resAB.get(218)!.model).toBeNull();
  expect(resAB.get(224)!.state).toBe(14);
});

test('buying all six ERIS advertising campaigns queues script $10 and drops the poll by 20%', async () => {
  const s = await idleSession();
  // Candidate (flag 10) with ample cash so all six ERIS advertising agencies succeed.
  s.given([10], '010000000000');

  const agencies = [
    { cell: 233, floor: 1, group: 18, region: 0 }, // flag 0 -> script 20
    { cell: 84, floor: 1, group: 17, region: 0 }, // flag 1 -> script 21
    { cell: 20, floor: 9, group: 17, region: 0 }, // flag 2 -> script 4
    { cell: 114, floor: 1, group: 21, region: 0 }, // flag 3 -> script 14
    { cell: 132, floor: 0, group: 21, region: 10 }, // flag 4 -> script 154
    { cell: 133, floor: 0, group: 21, region: 4 } // flag 5 -> script 155
  ] as const;

  let queuedAfterSixth = false;
  const newsflashSeen: string[] = [];
  for (const [index, agency] of agencies.entries()) {
    expect(
      s.triggerAt(agency.group, {
        cell: agency.cell,
        floor: agency.floor,
        region: agency.region
      })
    ).toBeNull();
    // Advance until the agency asks for confirmation (`$1C` clears `$71FB` to `$FF`).
    for (let step = 0; step < 800; step += 1) {
      messages(s, 1);
      if (scriptState(s).lastKey === 0xff) {
        break;
      }
    }
    expect(scriptState(s).lastKey).toBe(0xff);
    s.latch(Y);
    // Run until the ad script completes (and for the 6th ad, observe script `$10` queuing).
    for (let step = 0; step < 800; step += 1) {
      newsflashSeen.push(...messages(s, 1));
      if (index === 5 && scriptState(s).queued === 0x10) {
        queuedAfterSixth = true;
      }
      if (!s.snapshot.narrative.flags[6] && scriptState(s).queued === null) {
        break;
      }
    }
    expect(s.snapshot.narrative.flags[index]).toBe(true);
  }

  expect(queuedAfterSixth).toBe(true);
  // After all 6 ads (+29% total from 27% -> 56%), script `$10` runs and drops the poll by 20% to 36%.
  for (let step = 0; step < 1200; step += 1) {
    newsflashSeen.push(...messages(s, 1));
    if (
      !s.snapshot.narrative.flags[6] &&
      availability(s, 0x10) === 0x20 &&
      scriptState(s).poll[0] === 0x36
    ) {
      break;
    }
  }
  expect(newsflashSeen).toContain('NEWSFLASH - BIL STANDING ADVAVCES 20%');
  expect(
    newsflashSeen.some(m => m.includes('PUBLIC BORED WITH EXCESSIVE'))
  ).toBe(true);
  expect(scriptState(s).poll).toEqual([0x36, 0x64]);
  expect(availability(s, 0x10)).toBe(0x20);
  expect(scriptState(await restore(s)).poll).toEqual([0x36, 0x64]);
});

test('representative METIS, TOLOSA, ERIS, GAEA, and DION Location Triggers run and survive Save/Resume', async () => {
  // METIS group 3 cell 96 Floor 1 -> script 30 (`$1E`, Dooberrys Solicitors).
  const metis = await idleSession();
  expect(metis.triggerAt(3, { cell: 96, floor: 1, region: 0 })).toBeNull();
  const metisSeen = until(metis, "HELLO: I'M YOUNG MR DOOBERRY'S CHIEF CLERK");
  expect(metisSeen).toContain("HELLO: I'M YOUNG MR DOOBERRY'S CHIEF CLERK");
  expect(availability(metis, 30)).toBe(0x20);
  expect(availability(await restore(metis), 30)).toBe(0x20);

  // TOLOSA group 23 cell 18 Floor 10 region 14 -> script 153 (`$99`, P C Bil HQ).
  const tolosa = await idleSession();
  expect(tolosa.triggerAt(23, { cell: 18, floor: 10, region: 14 })).toBeNull();
  const tolosaSeen = messages(tolosa, 60);
  expect(tolosaSeen.length).toBeGreaterThan(0);
  expect(availability(tolosa, 153)).toBe(0x20);
  expect(availability(await restore(tolosa), 153)).toBe(0x20);

  // ERIS group 18 cell 233 Floor 0 -> script 130 (`$82`, reception/direction notice).
  const eris = await idleSession();
  expect(eris.triggerAt(18, { cell: 233, floor: 0, region: 0 })).toBeNull();
  const erisSeen = messages(eris, 60);
  expect(erisSeen.length).toBeGreaterThan(0);
  // Script 130 starts at `$80` (bit 6 clear, bit 5 clear), so it clears bit 7 to `$00`.
  expect(availability(eris, 130)).toBe(0x00);
  expect(availability(await restore(eris), 130)).toBe(0x00);

  // GAEA CHALDEA METROPOLIS (group 15) cell $86 Floor 0 -> script 132 (`$84`, C ROOKE AGENCIES).
  const gaea132 = await idleSession();
  expect(gaea132.triggerAt(15, { cell: 0x86, floor: 0, region: 1 })).toBeNull();
  expect(until(gaea132, 'PLEASE GO TO RECEPTION ON THE NINTH FLOOR')).toContain(
    'PLEASE GO TO RECEPTION ON THE NINTH FLOOR'
  );
  expect((await restore(gaea132)).snapshot).toEqual(gaea132.snapshot);

  // GAEA CHALDEA METROPOLIS (group 15) cell $66 Floor 0 region 7 -> script 151 (`$97`, BANK OF GAEA HQ).
  const gaea151 = await idleSession();
  expect(gaea151.triggerAt(15, { cell: 0x66, floor: 0, region: 7 })).toBeNull();
  expect(until(gaea151, 'WELCOME TO THE BANK OF GAEA')).toContain(
    'WELCOME TO THE BANK OF GAEA'
  );
  expect((await restore(gaea151)).snapshot).toEqual(gaea151.snapshot);

  // DION BIRMINGHAM ISLAND (group 2) cell $EF Floor 1 -> script 156 (`$9C`, LAND REGISTRY polling station).
  const dion156 = await idleSession();
  expect(dion156.triggerAt(2, { cell: 0xef, floor: 1, region: 0 })).toBeNull();
  const dion156Seen = until(dion156, 'THE LAND REGISTRY IS ON THE TOP FLOOR');
  expect(dion156Seen).toContain('THIS FIRST FLOOR ROOM IS A POLLING STATION');
  expect(availability(dion156, 156)).toBe(0x20);
  expect((await restore(dion156)).snapshot).toEqual(dion156.snapshot);

  // DION BIRMINGHAM ISLAND (group 2) cell $EF Floor 9 -> script 114 (`$72`, LAND REGISTRY registrar).
  const dion114 = await idleSession();
  expect(dion114.triggerAt(2, { cell: 0xef, floor: 9, region: 0 })).toBeNull();
  const dion114Seen = until(
    dion114,
    'WE REQUIRE SIGHT OF DEEDS TO REGISTER TITLE'
  );
  expect(dion114Seen).toContain("THIS IS THE LAND REGISTRAR'S OFFICE");
  // Script 114 keeps bit 6 set (`$E0`), remaining re-enterable until deeds are registered.
  expect(availability(dion114, 114)).toBe(0xe0);
  expect((await restore(dion114)).snapshot).toEqual(dion114.snapshot);

  // DION BIRMINGHAM ISLAND (group 2) cell $70 Floor 0 -> script 152 (`$98`, LAWSON BANK).
  const dion152 = await idleSession();
  expect(dion152.triggerAt(2, { cell: 0x70, floor: 0, region: 0 })).toBeNull();
  const dion152Seen = until(
    dion152,
    "I'M AFRAID WE ARE NOT TAKING ON NEW ACCOUNTS"
  );
  expect(dion152Seen).toContain('WELCOME TO LAWSON BANK');
  expect(availability(dion152, 152)).toBe(0x20);
  expect((await restore(dion152)).snapshot).toEqual(dion152.snapshot);

  // DION BIRMINGHAM ISLAND (group 2) cell $B1 Floor 0 region 7 -> script 151 (`$97`, GAEA BANK).
  const dion151 = await idleSession();
  expect(dion151.triggerAt(2, { cell: 0xb1, floor: 0, region: 7 })).toBeNull();
  const dion151Seen = until(
    dion151,
    'WOULD AN ADVANCE OF 8 MILLION HELP? (OK?)'
  );
  expect(dion151Seen).toContain('WELCOME TO THE BANK OF GAEA');
  expect(availability(dion151, 151)).toBe(0x20);
  expect((await restore(dion151)).snapshot).toEqual(dion151.snapshot);
});

test('formerly gated $2A triggers ($88 ERIS, $89 GAEA, $8C CLOTHO, $8E/$8F DION) now execute and request their encounter programmes', async () => {
  // ERIS group 18 surface cell 169 -> script 136 (`$88`), programme 40 (`$FFD7`, ATC Alert).
  const s136 = await idleSession();
  expect(s136.surfaceTriggerAt(18, 169)).toBeNull();
  const m136 = messages(s136, 80);
  expect(m136).toContain('NEWSFLASH - AIR TRAFFIC CONTROL ALERT!');
  expect(s136.snapshot.tourcraft!.encounter.programme).toBe(40);
  expect(s136.snapshot.narrative.flags[0x23]).toBe(true);

  // GAEA UR CITY (7:39) -> script 137 (`$89`), programme 44 (`$FFD3`, Air Activity).
  const s137 = await idleSession();
  expect(s137.surfaceTriggerAt(7, 0x39)).toBeNull();
  const m137 = messages(s137, 80);
  expect(m137).toContain('NEWSFLASH - EXCEPTIONAL AIR ACTIVITY OVER GAEA');
  expect(s137.snapshot.tourcraft!.encounter.programme).toBe(44);
  expect(s137.snapshot.narrative.flags[0x24]).toBe(true);

  // CLOTHO group 50 indoor cell 1 Floor 0 -> script 140 (`$8C`), programme 28 (`$FFE3`).
  const s140 = await idleSession();
  expect(s140.triggerAt(50, { cell: 1, floor: 0, region: 0 })).toBeNull();
  messages(s140, 20);
  expect(s140.snapshot.tourcraft!.encounter.programme).toBe(28);

  // DION BIRMINGHAM ISLAND (2:AB) -> script 142 (`$8E`), programme 24 (`$FFE7`).
  const s142 = await idleSession();
  expect(s142.surfaceTriggerAt(2, 0xab)).toBeNull();
  messages(s142, 20);
  expect(s142.snapshot.tourcraft!.encounter.programme).toBe(24);

  // DION EAST (28:44) -> script 143 (`$8F`), programme 20 (`$FFEB`).
  const s143 = await idleSession();
  expect(s143.surfaceTriggerAt(28, 0x44)).toBeNull();
  messages(s143, 20);
  expect(s143.snapshot.tourcraft!.encounter.programme).toBe(20);
});

import { expect, test } from '@playwright/test';

import { Chapter, type SolutionStep } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { structureAt, world, type Place } from './places.ts';
import {
  attribute,
  awaitMessage,
  carried,
  drop,
  listenToMessages,
  number
} from './session.ts';
import { startFrom } from './starts.ts';
import { walk, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Evidence Playthrough for Mercenary III's *Discredit / Tax Swindle* ending (Script `$78` / `120`,
/// `docs/research/mercenary-iii-tax-swindle-ending.md`):
///
/// 1. Start on `LOGOS · LOGOS CITY · 02-03` (`8:$32`, `BUILDING SITE`) carrying `POWERGLOVE`
///    (`157`), `P C BIL REPORT` (`188`), `RED TAPE` (`126`), `DOOR KEY H` (`37`), `INSTANT PRISON`
///    (`213`), `DOOR KEY B` (`31`), `DOOR KEY C` (`32`), and `PCB SEATED` (`218`, taken from
///    `TOLOSA · P C BIL HQ` `23:$12` Floor `10` firing Script `$73`), already deputised by
///    `ERIS · EXCHEQUER DISTRICT A` (`18:$11` Floor `4`, Script `$9F` → `flag $18`), with
///    `flag $16`, `flag $13`, `flag $0B`, `flag $0C` clear and `8:$32` still unbuilt.
/// 2. Walk into `8:$32`'s valid construction coordinate window (`$757E < X_lo <= $77FE`,
///    `$7B28 < Z_lo <= $7DA8`), Drop `INSTANT PRISON` (`213`) while carrying `RED TAPE` (`126`),
///    step back to exterior Region `3` while the 50-pass `$6EDE` countdown runs, and observe
///    `8:$32` construct (`instantPrisonBuilt === 'true'`).
/// 3. Walk through `8:$32`'s keyed door (`att[0]`, unlocked by `DOOR KEY H` slot `37`) into
///    prison cell Region `1` and Drop `PCB SEATED` (`218`).
/// 4. Walk back out through the doorway into exterior Region `3`, firing Location Trigger
///    Script `$78` (`120`) → `flag $13` (`taxSwindle === 'true'`), `flag $16` (`won === 'true'`),
///    `NEWSFLASH - P C BIL DISCREDITED` / `IMPRISONED FOR MASSIVE TAX SWINDLE` and the Hero
///    epilogue (`MERCENARY DECLARED STATE HERO` / `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`).

const BUS_PASS = 103;
const TAXICARD = 104;
const ACME_UNIVERSAL = 135;
const POWERGLOVE = 157;
const PC_BIL_REPORT = 188;
const RED_TAPE = 126;
const DOOR_KEY_H = 37;
const INSTANT_PRISON = 213;
const DOOR_KEY_B = 31;
const DOOR_KEY_C = 32;
const PCB_SEATED = 218;
/// Surface object on `LOGOS` (`8:$06`, `LOGOS SPACEPORT`), used only as a `place` anchor to switch
/// to `LOGOS` before moving to `8:$32` — the `RED TAPE` route does not use `LAND DEED`.
const BLACK_BEACON_LOGOS = 164;

const LOGOS_OFFSET = 0x44;

/// `INSTANT PRISON` / `BUILDING SITE`, `LOGOS · LOGOS CITY · 02-03` (group `8`, cell `$32`).
const PRISON: Place = { cell: 0x32, floor: 0, group: 8 };

/// Centre of `8:$32`'s valid Instant Prison drop window relative to `8:$32`'s authored origin
/// `[30518 ($7736), 31568 ($7B50)]`:
/// `X_lo ∈ (0x757E, 0x77FE]` → `dx ∈ (-440, +200]` (centre `-120`),
/// `Z_lo ∈ (0x7B28, 0x7DA8]` → `dz ∈ (-40, +600]` (centre `+280`).
const BUILD_SITE_DROP: Point = { x: -120, z: 280 };

/// Structure-local point inside `8:$32`'s prison cell (1-based region `1`,
/// `x ∈ [-1080, +1080], z ∈ [-840, +840]`).
const CELL_INTERIOR: Point = { x: 0, z: 0 };

/// Structure-local point outside `8:$32`'s front door (1-based region `3`,
/// `x ∈ [-1200, +1200], z ∈ [+900, +4500]`, Location Trigger for Script `$78`).
const CELL_FRONTAGE: Point = { x: 0, z: 1200 };

/// Opening `51,009,000.00` minus EXCHEQUER back taxes (`6,000,000.00` during Script `$9F`) = `45,009,000.00`.
const START_CASH = '004500900000';

const TAX_SWINDLE_NOTE = 'mercenary-iii-tax-swindle-ending.md';

const STEP = {
  constructPrison: {
    cite: {
      note: TAX_SWINDLE_NOTE,
      section:
        '2. Constructing the LOGOS Instant Prison ($5591E..$55928, $515DC..$516AC)'
    },
    id: 'T.1',
    proves:
      'dropping INSTANT PRISON inside 8:$32’s coordinate window while carrying RED TAPE runs the 50-pass $6EDE build and constructs the LOGOS Instant Prison',
    says: 'Walk into 8:$32’s build window on LOGOS, Drop INSTANT PRISON with RED TAPE carried, stand back and wait for construction to finish.',
    target: {
      body: 'LOGOS',
      cell: '02-03',
      floor: 0,
      island: 'LOGOS CITY'
    }
  },
  discreditBil: {
    cite: {
      note: TAX_SWINDLE_NOTE,
      section: '3. Script $78 (120, $75FA1) and the authority check (flag $18)'
    },
    id: 'T.3',
    proves:
      'walking out of 8:$32 into Region 3 triggers Script $78’s deputised win branch, setting flag $13 (taxSwindle) and flag $16 (won) and playing the Discredit / State Hero newsflash',
    says: 'Walk out of the Instant Prison into exterior Region 3 to trigger Script $78 and discredit P C Bil.',
    target: {
      body: 'LOGOS',
      cell: '02-03',
      floor: 0,
      island: 'LOGOS CITY'
    }
  },
  imprisonBil: {
    cite: {
      note: TAX_SWINDLE_NOTE,
      section:
        '2. Constructing the LOGOS Instant Prison ($5591E..$55928, $515DC..$516AC)'
    },
    id: 'T.2',
    proves:
      'the player entered the constructed Instant Prison through its DOOR KEY H (slot 37) doorway into Region 1 and dropped PCB SEATED inside the cell',
    says: 'Enter the constructed Instant Prison (8:$32) using DOOR KEY H (slot 37) into Region 1 and Drop PCB SEATED.',
    target: {
      body: 'LOGOS',
      cell: '02-03',
      floor: 0,
      island: 'LOGOS CITY'
    }
  }
} as const satisfies Record<string, SolutionStep>;

test('Evidence Playthrough: Discredit / Tax Swindle ending ($78)', async ({
  page
}, testInfo) => {
  test.setTimeout(1_200_000);
  const setup = await startFrom(page, {
    actions: [
      // Drop opening items on METIS so the 10-slot carried stack holds all 8 required items.
      { action: 'rotate', slot: BUS_PASS },
      { action: 'drop' },
      { action: 'rotate', slot: TAXICARD },
      { action: 'drop' },
      { action: 'rotate', slot: ACME_UNIVERSAL },
      { action: 'drop' },
      // 1. POWERGLOVE (`157`, ERIS Snow Isle `16:$43`).
      { action: 'place', slot: POWERGLOVE },
      { action: 'take', slot: POWERGLOVE },
      // 2. P C BIL REPORT (`188`, DION EAST `28:$15` ARTHUR'S COTTAGE).
      { action: 'place', slot: PC_BIL_REPORT },
      { action: 'take', slot: PC_BIL_REPORT },
      { action: 'settle' },
      // 3. RED TAPE (`126`, ERIS BARE ISLAND `20:$66`), DOOR KEY H (`37`, ERIS `18:$BE` Floor 8),
      //    and INSTANT PRISON (`213`, ERIS `18:$BE` Floor 9).
      { action: 'place', slot: RED_TAPE },
      { action: 'take', slot: RED_TAPE },
      { action: 'place', slot: DOOR_KEY_H },
      { action: 'take', slot: DOOR_KEY_H },
      { action: 'place', slot: INSTANT_PRISON },
      { action: 'take', slot: INSTANT_PRISON },
      { action: 'settle' },
      // 4. ERIS EXCHEQUER DISTRICT A (`18:$11`, Floor 4) carrying P C BIL REPORT (`188`):
      //    Script `$9F` deputises the player (`flag $18`) and deducts 6M back taxes.
      { action: 'cell', x: 1, z: 1 },
      { action: 'floor', floor: 4 },
      { action: 'region', region: 3 },
      { action: 'walk', heading: 256, into: 4 },
      { action: 'settle', timed: true },
      // 5. P C BIL HQ keys: DOOR KEY B (`31`, CLOTHO `50:$01`) and DOOR KEY C (`32`, DION EAST `28:$44`).
      { action: 'place', slot: DOOR_KEY_B },
      { action: 'take', slot: DOOR_KEY_B },
      { action: 'place', slot: DOOR_KEY_C },
      { action: 'take', slot: DOOR_KEY_C },
      // 6. Take PCB SEATED (`218`) in TOLOSA P C BIL HQ (`23:$12` Floor 10), firing Script `$73`.
      { action: 'place', slot: PCB_SEATED },
      { action: 'take', slot: PCB_SEATED },
      { action: 'settle' },
      // 7. Stand on LOGOS at `8:$32` (`BUILDING SITE`, cell `02-03`), using BLACK BEACON (`164`)
      //    only as a placement anchor to switch to LOGOS.
      { action: 'place', slot: BLACK_BEACON_LOGOS },
      { action: 'cell', x: 2, z: 3 },
      { action: 'settle' }
    ],
    assumes: [
      'the BUS PASS, TAXICARD and ACME UNIVERSAL dropped on METIS at the start so the 10-slot carried stack holds the Tax Swindle items',
      'POWERGLOVE (slot 157), P C BIL REPORT (slot 188, DION EAST 28:$15), RED TAPE (slot 126, ERIS BARE ISLAND 20:$66), DOOR KEY H (slot 37, ERIS 18:$BE Floor 8) and INSTANT PRISON (slot 213, ERIS 18:$BE Floor 9) acquired via real Take actions',
      'deputised at ERIS EXCHEQUER DISTRICT A (18:$11 Floor 4) carrying P C BIL REPORT via Script $9F (flag $18 set, 6,000,000.00 back taxes paid leaving 45,009,000.00 credits, flag $16 clear)',
      'DOOR KEY B (slot 31, CLOTHO 50:$01), DOOR KEY C (slot 32, DION EAST 28:$44) and PCB SEATED (slot 218, TOLOSA P C BIL HQ 23:$12 Floor 10, firing Script $73) acquired via real Take actions',
      'standing on LOGOS at BUILDING SITE 02-03 (8:$32, unbuilt with $57DA entry 0 still present, flag $0B and flag $0C clear)'
    ]
  });

  expect(setup.cash, '45,009,000.00 credits after Exchequer back taxes').toBe(
    START_CASH
  );
  expect(await number(page, 'location'), 'standing on LOGOS ($44)').toBe(
    LOGOS_OFFSET
  );
  expect(await number(page, 'cell'), 'in cell 02-03 ($32)').toBe(0x32);
  expect(
    await attribute(page, 'deputised'),
    'deputised by Exchequer Script $9F (flag $18)'
  ).toBe('true');
  expect(
    await attribute(page, 'instant-prison-built'),
    '8:$32 Instant Prison not yet constructed'
  ).toBe('false');
  expect(
    await attribute(page, 'land-title'),
    'flag $0B clear (using RED TAPE bypass)'
  ).toBe('false');
  expect(
    await attribute(page, 'planning-permission'),
    'flag $0C clear (using RED TAPE bypass)'
  ).toBe('false');
  expect(
    setup.flags[0x0a],
    'flag $0A clear so Script $78 takes the Hero epilogue branch'
  ).toBe(false);
  expect(
    await attribute(page, 'registered-candidate'),
    'not registered as election candidate (flag $0A clear)'
  ).toBe('false');
  expect(
    await attribute(page, 'tax-swindle'),
    'flag $13 clear before imprisoning Bil'
  ).toBe('false');
  expect(await attribute(page, 'won'), 'universal win flag $16 clear').toBe(
    'false'
  );
  expect(await attribute(page, 'dead'), 'alive at start').toBe('false');

  const initialStack = await carried(page);
  for (const item of [
    'POWERGLOVE',
    'P C BIL REPORT',
    'RED TAPE',
    'DOOR KEY H',
    'INSTANT PRISON',
    'PCB SEATED'
  ]) {
    expect(initialStack, `${item} is carried at start`).toContain(item);
  }

  await listenToMessages(page);

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'ending-tax-swindle',
    'Discredit / Tax Swindle ending ($78)',
    setup
  );

  const prison = await structureAt(page, PRISON);

  await chapter.step(STEP.constructPrison, async () => {
    await walk(page, [
      {
        name: '8:$32 Instant Prison drop window',
        radius: 40,
        to: world(prison, BUILD_SITE_DROP)
      }
    ]);
    await drop(page, 'INSTANT PRISON');
    await awaitMessage(
      page,
      'DANGER!   BUILDERS AT WORK   STAND WELL BACK',
      30_000
    );
    // Step clear of 8:$32's footprint into exterior Region 3 before the 50-pass build finishes.
    await walk(page, [
      {
        name: 'clear of Instant Prison footprint (Region 3)',
        radius: 60,
        to: world(prison, CELL_FRONTAGE)
      }
    ]);
    await expect
      .poll(async () => attribute(page, 'instant-prison-built'), {
        intervals: [250],
        timeout: 60_000
      })
      .toBe('true');
    expect(
      await carried(page),
      'INSTANT PRISON consumed from carried stack'
    ).not.toContain('INSTANT PRISON');
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.imprisonBil, async () => {
    expect(
      prison.doorKeys,
      'LOGOS INSTANT PRISON Floor 0 door requires DOOR KEY H (slot 37)'
    ).toContain(DOOR_KEY_H);
    const stackBefore = await carried(page);
    expect(stackBefore, 'DOOR KEY H is carried').toContain('DOOR KEY H');
    expect(stackBefore, 'PCB SEATED is carried').toContain('PCB SEATED');

    await walkThrough(page, prison, CELL_INTERIOR, 'INSTANT PRISON cell');
    expect(await number(page, 'region'), 'inside prison cell Region 1').toBe(1);

    await drop(page, 'PCB SEATED');
    expect(
      await carried(page),
      'PCB SEATED dropped inside prison cell'
    ).not.toContain('PCB SEATED');
    expect(
      await attribute(page, 'tax-swindle'),
      'Script $78 does not fire until exiting to Region 3'
    ).toBe('false');
    expect(await attribute(page, 'won')).toBe('false');
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.discreditBil, async () => {
    await walkThrough(
      page,
      prison,
      CELL_FRONTAGE,
      'INSTANT PRISON exterior frontage'
    );
    expect(await number(page, 'region'), 'outside in exterior Region 3').toBe(
      3
    );

    await expect
      .poll(async () => attribute(page, 'tax-swindle'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBe('true');
    await expect
      .poll(async () => attribute(page, 'won'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBe('true');

    await awaitMessage(page, 'NEWSFLASH - P C BIL DISCREDITED', 30_000);
    await awaitMessage(page, 'IMPRISONED FOR MASSIVE TAX SWINDLE', 30_000);
    await awaitMessage(page, 'MERCENARY DECLARED STATE HERO', 60_000);
    await awaitMessage(page, 'MERCENARY WINS FREEDOM OF GAMMA SYSTEM', 60_000);

    expect(await attribute(page, 'tax-swindle')).toBe('true');
    expect(await attribute(page, 'won')).toBe('true');
    expect(await attribute(page, 'deputised')).toBe('true');
    expect(await attribute(page, 'instant-prison-built')).toBe('true');
    expect(await attribute(page, 'dead')).toBe('false');

    // `$20 object_bit $DA $84` sets fixed bit 4 (`0x10`) on slot 218 so Bil cannot be taken back out.
    await expect
      .poll(async () => attribute(page, 'script-active'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBe('false');
    await page.keyboard.press('Backquote');
    await page.locator('#console-input').fill(`get ${PCB_SEATED}`);
    await page.locator('#console-input').press('Enter');
    await expect(page.locator('#console-log')).toContainText(
      `object ${PCB_SEATED} is fixed in place`
    );
    await page.keyboard.press('Backquote');
  });

  await chapter.finish();
});

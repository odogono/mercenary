import { expect, test } from '@playwright/test';

import { Chapter, KnownGapError } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { CHAPTER_1 as STEP } from './route.ts';
import {
  attribute,
  carried,
  head,
  newGame,
  number,
  pressUntil,
  rotateTo
} from './session.ts';
import { face, walk } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 1 of ACAR’s solution: from the METIS prison at New Game to airborne in the Eagle 9SE.
///
/// Where things stand comes from the Dion Catalogue's residents: the opening eye, KEY - EAGLE 9SE
/// (slot 181) inside the prison near its back wall, and EAGLE NINE S E (slot 3) outside behind it.
/// The way round is the original's own walk from the #772 route evidence: out of the prison door
/// to the south, east, north past the prison and back west to the craft, since Board takes a
/// craft only from outdoors.

const START: Point = { x: 165_773_321, z: 70_289_576 };
const KEY: Point = { x: 165_773_421, z: 70_290_456 };
const EAGLE: Point = { x: 165_773_187, z: 70_290_566 };

const at = (dx: number, dz: number): Point => ({
  x: START.x + dx,
  z: START.z + dz
});

test('Chapter 1: the METIS prison to airborne in the Eagle 9SE', async ({
  page
}, testInfo) => {
  await newGame(page);
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-1',
    'METIS: the prison to airborne in the Eagle 9SE',
    { assumes: [], how: 'a New Game: /dion with no Session Resume record' }
  );
  expect(await number(page, 'cell')).toBe(98);

  await chapter.step(STEP.busPass, async () => {
    const before = await carried(page);
    if (!before.includes('BUS PASS')) {
      // The original's opening carries it (slot 103), so its absence here is the session's or
      // the harness's until established otherwise.
      throw new KnownGapError(
        'unconfirmed lead',
        `the New Game shows no BUS PASS carried: ${before.join(', ')}`
      );
    }
    await rotateTo(page, 'BUS PASS');
    const dropped = async () => (await head(page)) !== 'BUS PASS';
    let refused: string | null = null;
    try {
      await pressUntil(page, 'KeyD', dropped, 'Drop the BUS PASS', 5000);
    } catch {
      // Where the game starts, the nearest drawn resident is NULL (slot 10), close enough to be
      // the support a Drop lands on, and it supports nothing. The original's opening has the same
      // candidate (#772's key-back route), so a player steps clear of it and drops again.
      refused = await attribute(page, 'message');
      await walk(page, [{ name: 'clear of NULL', radius: 40, to: at(0, 250) }]);
      await pressUntil(page, 'KeyD', dropped, 'Drop the BUS PASS');
    }
    const after = await carried(page);
    expect(after).not.toContain('BUS PASS');
    expect([...after].sort()).toEqual(
      before.filter(name => name !== 'BUS PASS').sort()
    );
    // Noted only once the Drop away from the start has held.
    if (refused !== null) {
      chapter.note(
        `Drop where the game starts did not take within 5 s (message "${refused}"); dropped a few steps away, clear of the NULL object there.`
      );
    }
  });

  await chapter.step(STEP.key, async () => {
    // Where the original stood to take it, square in front of the back wall.
    await walk(page, [{ name: 'to the key', radius: 60, to: at(0, 712) }]);
    await face(page, KEY);
    await pressUntil(
      page,
      'KeyT',
      async () => (await head(page)) === 'KEY - EAGLE 9SE',
      'Take the Eagle 9SE’s key'
    );
  });

  await chapter.step(STEP.board, async () => {
    // The door shut behind the walker once it left the door's box at the back of the room; it
    // reopens as the walker, holding DOOR KEY A, comes back into the box, so the first leg may
    // wait at the doorway.
    await walk(
      page,
      [
        { name: 'out of the prison door', radius: 80, to: at(0, -2648) },
        { name: 'east of the prison', radius: 80, to: at(1920, -2648) },
        { name: 'north past the prison', radius: 80, to: at(1920, 952) },
        { name: 'beside the craft', radius: 60, to: at(0, 952) }
      ],
      { stallSeconds: 20 }
    );
    await face(page, EAGLE);
    await pressUntil(
      page,
      'KeyB',
      async () => (await attribute(page, 'pilot')) === 'eagle',
      'Board the Eagle 9SE'
    );
  });

  await chapter.step(STEP.takeOff, async () => {
    const grounded = await number(page, 'y');
    // Full throttle, then pull back until the craft leaves the ground and climbs clear of it.
    await page.keyboard.press('Digit0');
    await page.keyboard.down('ArrowDown');
    try {
      await expect
        .poll(
          async () =>
            (await attribute(page, 'contact')) === '0' &&
            (await number(page, 'y')) > grounded + 64,
          { intervals: [250], timeout: 30_000 }
        )
        .toBe(true);
    } finally {
      await page.keyboard.up('ArrowDown');
    }
    expect(await attribute(page, 'pilot')).toBe('eagle');
  });

  await chapter.finish();
});

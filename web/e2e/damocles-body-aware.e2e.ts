import { expect, test } from '@playwright/test';

import {
  APPROACH_LOCAL,
  FACING_EAST,
  WALK_FROM_LOCAL,
  bootAt,
  closeConsole,
  damoclesSaveSlot,
  displayRow,
  holdUntilFrame,
  inventory,
  rowReaches,
  run,
  watchErrors
} from './damocles-play.ts';

/// Browser verification for the body-aware Damocles contract (#320).
///
/// The unit suites assert the rules; this asserts that a real browser session obeys them through
/// the ordinary controls and the development console, in one continuous session, with no page
/// errors. Everything here is driven by keys and console lines, never by reaching into the
/// session. The shared route and helpers live in `damocles-play.ts`.

const SAVE_SLOT_1 = damoclesSaveSlot(1);

test('the limo key is taken by walking up to it and pressing take', async ({
  page
}, testInfo) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await bootAt(page, WALK_FROM_LOCAL, FACING_EAST);
  const frame = page.locator('#frame');
  await expect(frame).toHaveAttribute('data-structure-instance', /./);
  await expect(inventory(page)).toHaveText('EMPTY');
  await expect(frame).toHaveAttribute('data-drawn', /\bobject-slot-183\b/);

  // Out of reach to begin with: the take control does nothing until the player walks up.
  await page.keyboard.press('t');
  await expect(inventory(page)).toHaveText('EMPTY');

  // Walk the last stretch with the ordinary control, then take with the ordinary control.
  const startX = Number(await frame.getAttribute('data-x'));
  await holdUntilFrame(page, 'ArrowUp', {
    attribute: 'x',
    comparison: 'above',
    value: startX + 300
  });
  await page.keyboard.press('t');

  // The inventory window scrolls the label in over 16 frames, so poll rather than read once.
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO', {
    timeout: 5000
  });
  // Taking it removes it from the drawn world.
  await expect(frame).not.toHaveAttribute('data-drawn', /\bobject-slot-183\b/);

  // Trigger 2's response presents its three inline records on the Damocles Display, in order.
  await rowReaches(page, 'PROCEED BY CAR');
  await testInfo.attach('taken', {
    body: await page.screenshot(),
    contentType: 'image/png'
  });
  await rowReaches(page, 'STATE PRESIDENTS OFFICE');
  await rowReaches(page, 'FIRST ROAD JUNCTION');
  // Then the response's own clearing line, and the row is left blank.
  await expect.poll(async () => displayRow(page), { timeout: 30_000 }).toBe('');

  expect(errors).toEqual([]);
});

test('the key drops where it is put and is taken again', async ({ page }) => {
  const errors = watchErrors(page);
  await bootAt(page, APPROACH_LOCAL);
  const frame = page.locator('#frame');
  const drawn = Number(await frame.getAttribute('data-triangles'));
  await page.keyboard.press('t');
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO');
  await page.keyboard.press('d');
  await expect(inventory(page)).toHaveText('EMPTY');
  // Dropped in front of the player, so it is drawn again -- at a different place, which is why
  // the triangle count returns rather than the position.
  await expect
    .poll(async () => Number(await frame.getAttribute('data-triangles')))
    .toBe(drawn);
  // The drop sets the label scroll counter, and both handlers refuse until it settles.
  await expect
    .poll(
      async () => {
        await page.keyboard.press('t');
        return inventory(page).textContent();
      },
      { timeout: 5000 }
    )
    .toBe('KEY- V.I.P. LIMO');
  expect(errors).toEqual([]);
});

test('the console body switch moves Body, Pose and cell together', async ({
  page
}) => {
  const errors = watchErrors(page);
  await bootAt(page, APPROACH_LOCAL);
  const frame = page.locator('#frame');
  await expect(frame).toHaveAttribute('data-cell', '7-8');

  expect(await run(page, 'switch vesta-parliament-4-6')).toContain(
    'switched to vesta-parliament-4-6'
  );
  await closeConsole(page);
  await expect(frame).toHaveAttribute('data-cell', '4-6');
  expect(await run(page, 'where')).toContain('VESTA 04-06');
  await closeConsole(page);
  // The panel's location readout names the Body too, not the presentation document's.
  await expect(
    page.locator('#panel-damocles [data-field=locationName]')
  ).toHaveText('VESTA');

  // Gaea has two admitted Poses since #390 recovered the transporter's workspace, so the switch
  // names the Pose rather than the Body.
  expect(await run(page, 'switch gaea-ur-city-4-2')).toContain(
    'switched to gaea-ur-city-4-2'
  );
  await closeConsole(page);
  await expect(frame).toHaveAttribute('data-cell', '4-2');

  expect(errors).toEqual([]);
});

/// The absolute counterpart to the relative assertions above (#379).
///
/// Everything else here compares a triangle count either side of a take, a drop or a switch,
/// and all of it passed while the browser drew empty sky on every Body but Eris: the planner
/// was handed the presentation document's Eris surface whatever Body the Session stood on. Only
/// the geometry of the Body stood on catches that, so this reads it absolutely. The counts are
/// the ones `damocles-body-switch.test.ts` pins at each admitted arrival Pose.
test('a switched Body draws its own workspace', async ({ page }) => {
  const errors = watchErrors(page);
  await bootAt(page, APPROACH_LOCAL);
  const frame = page.locator('#frame');
  // Eris has no gaps: its empty surface records each bind a structure selector (#1022).
  await expect(frame).toHaveAttribute('data-body', 'body-11');
  await expect(frame).toHaveAttribute('data-unresolved', '0');

  expect(await run(page, 'switch dion-2-3')).toContain('switched');
  await closeConsole(page);
  await expect(frame).toHaveAttribute('data-cell', '2-3');
  // Dion's workspace: its own draw and its own island's colour underfoot, and like every Body
  // no gaps (#1022). Eris's surface at this Pose would draw no ground at all, every Eris placement
  // being millions of units away (#394). The Pose is on BIRMINGHAM ISLAND's core, where no
  // island is filled (#578).
  // Line strokes are counted (#806), and objects past their reach are not (#817).
  await expect(frame).toHaveAttribute('data-triangles', '378');
  await expect(frame).toHaveAttribute('data-unresolved', '0');

  expect(await run(page, 'switch gaea-ur-city-4-2')).toContain('switched');
  await closeConsole(page);
  await expect(frame).toHaveAttribute('data-triangles', '351');
  // Gaea has no gaps either, once its islands have streamed in (#1022).
  await expect(frame).toHaveAttribute('data-unresolved', '0');

  // MIDAS stores no copy where its Pose stands: the pyramid bound there is the uniform
  // field's, built for the cell (#172).
  expect(await run(page, 'switch midas')).toContain('switched');
  await closeConsole(page);
  await expect(frame).toHaveAttribute(
    'data-structure-instance',
    'midas-the-midas-project-surface-358-3493'
  );

  expect(errors).toEqual([]);
});

test('a declined switch leaves live play exactly as it was', async ({
  page
}) => {
  const errors = watchErrors(page);
  await bootAt(page, APPROACH_LOCAL);
  const frame = page.locator('#frame');
  const before = {
    cell: await frame.getAttribute('data-cell'),
    heading: await frame.getAttribute('data-heading'),
    x: await frame.getAttribute('data-x'),
    z: await frame.getAttribute('data-z')
  };

  // A Body with more than one admitted Pose, a Pose with no recovered origin, and a name that
  // is neither. Each declines with a reason that names the problem. DAMOCLES stands in for the
  // missing origin now that #172 anchored MIDAS to its uniform field.
  expect(await run(page, 'switch eris')).toContain(
    'eris-spaceport-onfoot, eris-transporter-11-8'
  );
  expect(await run(page, 'switch damocles')).toContain(
    'damocles has no recovered workspace origin'
  );
  expect(await run(page, 'switch tharsis')).toContain(
    "no Body or Pose named 'tharsis'"
  );
  await closeConsole(page);

  expect({
    cell: await frame.getAttribute('data-cell'),
    heading: await frame.getAttribute('data-heading'),
    x: await frame.getAttribute('data-x'),
    z: await frame.getAttribute('data-z')
  }).toEqual(before);
  expect(errors).toEqual([]);
});

test('a carried object and a dropped one survive a round trip between Bodies', async ({
  page
}) => {
  const errors = watchErrors(page);
  await bootAt(page, APPROACH_LOCAL);
  const frame = page.locator('#frame');

  // Take on Eris.
  await page.keyboard.press('t');
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO');

  // Carry it to Vesta and drop it there.
  expect(await run(page, 'switch vesta-parliament-4-6')).toContain('switched');
  await closeConsole(page);
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO');
  const key = /\bobject-slot-183\b/;
  await expect(frame).not.toHaveAttribute('data-drawn', key);
  await page.keyboard.press('d');
  await expect(inventory(page)).toHaveText('EMPTY');
  await expect(frame).toHaveAttribute('data-drawn', key);
  const savedKey = async (number: 1 | 2) => {
    expect(await run(page, `save ${number}`)).toContain(`saved slot ${number}`);
    await closeConsole(page);
    return page.evaluate(slot => {
      const record = JSON.parse(localStorage.getItem(slot)!) as {
        snapshot: { residence: { instance: string; residence: unknown }[] };
      };
      return record.snapshot.residence.filter(
        item => item.instance === 'object-slot-183'
      );
    }, damoclesSaveSlot(number));
  };
  const dropped = await savedKey(1);
  expect(dropped).toMatchObject([{ residence: { body: 'body-14' } }]);

  // Track the key itself. Other geometry can change between frames.
  expect(await run(page, 'switch dion-2-3')).toContain('switched');
  await closeConsole(page);
  await expect(frame).not.toHaveAttribute('data-drawn', key);
  expect(await run(page, 'switch vesta-parliament-4-6')).toContain('switched');
  await closeConsole(page);
  await expect(frame).toHaveAttribute('data-drawn', key);
  expect(
    (await frame.getAttribute('data-drawn'))
      ?.split(' ')
      .filter(id => id === 'object-slot-183')
  ).toHaveLength(1);
  expect(await savedKey(2)).toEqual(dropped);
  await expect(inventory(page)).toHaveText('EMPTY');
  expect(errors).toEqual([]);
});

test('a Save taken on one Body restores onto it from another', async ({
  page
}) => {
  const errors = watchErrors(page);
  await bootAt(page, APPROACH_LOCAL);
  const frame = page.locator('#frame');

  await page.keyboard.press('t');
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO');
  expect(await run(page, 'save 1')).toContain('saved slot 1');

  // Leave: another Body, and the key dropped there.
  expect(await run(page, 'switch vesta-parliament-4-6')).toContain('switched');
  await closeConsole(page);
  await page.keyboard.press('d');
  await expect(inventory(page)).toHaveText('EMPTY');

  expect(await run(page, 'load 1')).toContain('restored slot 1');
  await closeConsole(page);
  await expect(frame).toHaveAttribute('data-cell', '7-8');
  // The restore rebuilds the surface in the constructor rather than through a switch, so the
  // Body it lands on is read absolutely here as well (#379).
  await expect(frame).toHaveAttribute('data-body', 'body-11');
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO');
  expect(await run(page, 'where')).toContain('ERIS 07-08');
  expect(errors).toEqual([]);
});

test('an incompatible Save record is refused and live play is untouched', async ({
  page
}) => {
  const errors = watchErrors(page);
  await bootAt(page, APPROACH_LOCAL);
  const frame = page.locator('#frame');
  await page.keyboard.press('t');
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO');
  expect(await run(page, 'save 1')).toContain('saved slot 1');
  await closeConsole(page);

  // Corrupt the stored record's Body to one the Catalogue knows but no arrival Pose anchors.
  await page.evaluate(key => {
    const raw = window.localStorage.getItem(key)!;
    window.localStorage.setItem(key, raw.replace('body-11', 'body-1'));
  }, SAVE_SLOT_1);

  const before = await frame.getAttribute('data-x');
  const refusal = await run(page, 'load 1');
  expect(refusal).toContain('load refused');
  await closeConsole(page);
  // Live play carries on: same place, same Carried Stack.
  expect(await frame.getAttribute('data-x')).toBe(before);
  await expect(inventory(page)).toHaveText('KEY- V.I.P. LIMO');
  expect(errors).toEqual([]);
});

test('the body switch survives a narrow viewport and the Targ rendition', async ({
  page
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ height: 720, width: 420 });
  await bootAt(page, APPROACH_LOCAL);
  await expect(page.locator('#panel-damocles')).toBeVisible();
  expect(await run(page, 'panel targ')).toBeTruthy();
  await closeConsole(page);
  expect(await run(page, 'switch dion-2-3')).toContain('switched');
  await closeConsole(page);
  await expect(page.locator('#frame')).toHaveAttribute('data-cell', '2-3');
  expect(errors).toEqual([]);
});

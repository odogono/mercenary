import { expect, type Page } from '@playwright/test';

/// Reading and pressing a Dion session in the player's terms. Everything here reads what `#screen`
/// and the panel publish; nothing writes play.

export const screen = (page: Page) => page.locator('#screen');

export const attribute = async (page: Page, name: string): Promise<string> =>
  (await screen(page).getAttribute(`data-${name}`)) ?? '';

export const number = async (page: Page, name: string): Promise<number> =>
  Number(await attribute(page, name));

const headNow = async (page: Page): Promise<string> =>
  (
    (await page
      .locator('#dion-panel-controls [data-panel-control=inventory]')
      .textContent()) ?? ''
  ).trim();

/// The carried stack's head, as the panel's inventory control names it once it has settled: the
/// label scrolls from one object to the next after a rotation, Take or Drop, so a reading mid
/// scroll joins the ends of two names.
export const head = async (page: Page): Promise<string> => {
  const deadline = Date.now() + 8000;
  let last = await headNow(page);
  let since = Date.now();
  while (Date.now() - since < 600) {
    if (Date.now() > deadline) {
      throw new Error(`the carried label never settled; it reads "${last}"`);
    }
    await page.waitForTimeout(100);
    const now = await headNow(page);
    if (now !== last) {
      last = now;
      since = Date.now();
    }
  }
  return last;
};

/// Rotate the stack one place, as `[` does, and read the head it settles on.
const rotate = async (page: Page): Promise<string> => {
  await page.keyboard.press('BracketLeft');
  await page.waitForTimeout(200);
  return head(page);
};

/// A New Game: a fresh browser context has no Session Resume record to restore.
export const newGame = async (page: Page): Promise<void> => {
  await page.goto('/dion');
  await expect(screen(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
};

/// Press a key until a published value says the session took it. Take and Drop are refused while
/// the carried label scrolls, so a player presses again.
export const pressUntil = async (
  page: Page,
  key: string,
  done: () => Promise<boolean>,
  what: string,
  timeout = 15_000
): Promise<void> => {
  try {
    await expect
      .poll(
        async () => {
          if (await done()) {
            return true;
          }
          await page.keyboard.press(key);
          await page.waitForTimeout(250);
          return done();
        },
        { intervals: [250], timeout }
      )
      .toBe(true);
  } catch {
    throw new Error(
      `${what}: pressing ${key} never took; carrying "${await head(page)}", message "${await attribute(page, 'message')}"`
    );
  }
};

/// Every carried object's name, read by rotating the stack once round as a player would; it ends
/// as it started. `capacity` bounds the rotation if the head never comes back round.
export const carried = async (
  page: Page,
  capacity = 10
): Promise<readonly string[]> => {
  const first = await head(page);
  if (first === '') {
    return [];
  }
  const names = [first];
  for (let turn = 0; turn < capacity; turn++) {
    const now = await rotate(page);
    // Rotating a stack of one leaves its head where it was.
    if (now === first) {
      return names;
    }
    names.push(now);
  }
  throw new Error(
    `the carried stack never came back round to ${first}: ${names.join(', ')}`
  );
};

/// Rotate the stack until the named object is its head.
export const rotateTo = async (page: Page, name: string): Promise<void> => {
  for (let turn = 0; turn < 10; turn++) {
    if ((await head(page)) === name) {
      return;
    }
    await rotate(page);
  }
  throw new Error(`${name} is not carried; the head is "${await head(page)}"`);
};

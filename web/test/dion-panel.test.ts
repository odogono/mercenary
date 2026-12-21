import { describe, expect, test } from 'bun:test';

import { PANEL_ROWS, PANEL_TOP, drawDionPanel } from '../src/dion/panel.ts';
import {
  TourcraftSession,
  tourcraftPanelView
} from '../src/dion/tourcraftSession.ts';
import { loadTestTourcraftContent, until } from './dion-journey.ts';

/// The panel is the recovered artwork with each readout written by its plane rule; the
/// values alone come from the session.

const differingRows = (a: Uint8Array, b: Uint8Array): number[] => {
  const rows = new Set<number>();
  a.forEach((value, index) => {
    if (value !== b[index]) {
      rows.add(PANEL_TOP + Math.floor(index / 320));
    }
  });
  return [...rows].sort((x, y) => x - y);
};

/// TOURCRAFT opens with the centre box revealing the logo; it settles a few frames in.
const settled = (session: TourcraftSession): TourcraftSession => {
  until(session, () => session.snapshot.tourcraft!.head.box.steps === 0);
  return session;
};

const pixelHash = (pixels: Uint8Array): string =>
  new Bun.CryptoHasher('sha256').update(pixels).digest('hex');

describe('the Mercenary III panel', () => {
  test('preserves pixels across the shared writer extraction (#741)', async () => {
    const content = await loadTestTourcraftContent();
    const view = tourcraftPanelView(
      (await TourcraftSession.create(content)).snapshot,
      content
    );
    // The opening view, its centre box mid-reveal (#1280); D1's opened on the settled logo.
    expect(pixelHash(drawDionPanel(content.legacy.panel, view).pixels)).toBe(
      '25307fd043b2b5d90cdca456cf35e455992a1c1e40b413b9eaa79bf3c29b1567'
    );
    expect(
      pixelHash(
        drawDionPanel(content.legacy.panel, {
          ...view,
          centre: { kind: 'card', lines: ['PRESS *', 'TO CALL'], reveal: 16 },
          heading: 0x2_f0,
          pitch: 0x2_90
        }).pixels
      )
    ).toBe('7baf10eb34f90b1bbf654e9048a94142bad9575ba412baf968377e8042a29536');
  });
  test('names METIS, the grid cell and the opening cash', async () => {
    const content = await loadTestTourcraftContent();
    const view = tourcraftPanelView(
      (await TourcraftSession.create(content)).snapshot,
      content
    );
    expect(view.location).toBe('METIS');
    expect(view.grid).toEqual([2, 6]);
    expect(view.cash).toBe('005100900000');
    expect(view.inventory.trim()).toBe('TAXICARD');
    expect(view.centre).toMatchObject({ kind: 'panel', reveal: 49 });
    const session = settled(await TourcraftSession.create(content));
    expect(tourcraftPanelView(session.snapshot, content).centre).toEqual({
      kind: 'logo'
    });
  });

  test('changes the clock and opening message as game time passes', async () => {
    const content = await loadTestTourcraftContent();
    const session = settled(await TourcraftSession.create(content));
    const start = session.snapshot.clock.seconds;
    const before = drawDionPanel(
      content.legacy.panel,
      tourcraftPanelView(session.snapshot, content)
    );
    expect(before.pixels).toHaveLength(320 * PANEL_ROWS);
    session.advance(62);
    expect(session.snapshot.clock.seconds - start).toBe(62);
    const after = drawDionPanel(
      content.legacy.panel,
      tourcraftPanelView(session.snapshot, content)
    );
    const rows = differingRows(before.pixels, after.pixels);
    expect(rows.length).toBeGreaterThan(0);
    // Clock at 186 and the tick-paced opening message at 144.
    expect(
      rows.every(row => (row >= 186 && row < 193) || (row >= 144 && row < 150))
    ).toBe(true);
  });

  test('shows the card text over the TAXICARD art when a card is up', async () => {
    const content = await loadTestTourcraftContent();
    const view = tourcraftPanelView(
      (await TourcraftSession.create(content)).snapshot,
      content
    );
    const logo = drawDionPanel(content.legacy.panel, view);
    const card = drawDionPanel(content.legacy.panel, {
      ...view,
      centre: {
        kind: 'card',
        lines: content.legacy.panel.strings.card.get('pressToCall')!
      }
    });
    const rows = differingRows(logo.pixels, card.pixels);
    expect(rows[0]).toBeGreaterThanOrEqual(160);
    expect(rows.at(-1)).toBeLessThan(192);
    expect(card.palette.upper[4]).toBe(
      content.legacy.panel.centre.taxicard.colour4
    );
  });
});

test('keeps logo colours during scroll-out, swaps on the black midpoint, then reveals the card', async () => {
  const content = await loadTestTourcraftContent();
  const view = tourcraftPanelView(
    (await TourcraftSession.create(content)).snapshot,
    content
  );
  const draw = (remaining: number) =>
    drawDionPanel(content.legacy.panel, {
      ...view,
      centre: { kind: 'card', lines: ['PRESS *', 'TO CALL'], reveal: remaining }
    });
  expect(draw(64).palette.upper[4]).toBe(
    content.legacy.panel.centre.logo.colour4
  );
  expect(draw(33).palette.lower[1]).toBe(
    content.legacy.panel.centre.logo.colour1From152
  );
  const halfway = draw(32);
  expect(halfway.palette.upper[4]).toBe(
    content.legacy.panel.centre.taxicard.colour4
  );
  const { box } = content.legacy.panel.centre;
  const centre = (image: ReturnType<typeof draw>) =>
    Array.from({ length: box.height }, (_, row) =>
      image.pixels.slice(
        (box.y + row - PANEL_TOP) * 320 + box.x,
        (box.y + row - PANEL_TOP) * 320 + box.x + box.width
      )
    );
  expect(centre(halfway).every(row => row.every(value => value === 0))).toBe(
    true
  );
  expect(centre(draw(16)).some(row => row.some(value => value !== 0))).toBe(
    true
  );
});

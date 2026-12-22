import type { TourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';

/// Use the production input pass with a settled label and an explicit target
/// so service movement and label scrolling stay outside the command timings.
class InputSession extends TourcraftSession {
  prepare(action: 'take' | 'drop') {
    const e = this.state.tourcraft!;
    this.state = {
      ...this.state,
      candidate:
        action === 'drop' ? null : { distance: 0, exponent: 0, slot: 104 },
      pending: action,
      tourcraft: {
        ...e,
        carry: { ...e.carry, label: e.carry.incoming, scroll: 0 }
      }
    };
  }
  input() {
    this.handleInput();
  }
}

export const dionCommands = async (content: TourcraftContent) => {
  const session = await InputSession.create(content);
  try {
    const frames = (n: number) => session.advance((n * 11) / 50);
    frames(19);
    session.press('activate');
    frames(60);
    session.intent = { ...IDLE, walk: 1 };
    frames(44);
    session.intent = IDLE;
    frames(37);
    session.drainSound();
    const slots = session.snapshot
      .tourcraft!.residents.filter(
        r => r.slot >= 90 && r.bodyOffset !== 0x78 && !(r.state & 0x10)
      )
      .slice(0, 16)
      .map(r => r.slot);
    if (slots.length !== 16) {
      throw new Error('Expected sixteen movable Residents');
    }
    const head = () => session.snapshot.tourcraft!.carry.stack[0];
    const batches = [];
    for (let i = 0; i < 35; i++) {
      let takeMs = 0;
      let dropMs = 0;
      const count = 32;
      for (let n = 0; n < count; n++) {
        session.prepare('drop');
        const beforeDrop = performance.now();
        session.input();
        dropMs += performance.now() - beforeDrop;
        if (head() !== 103) {
          throw new Error('Drop refused');
        }
        session.prepare('take');
        const beforeTake = performance.now();
        session.input();
        takeMs += performance.now() - beforeTake;
        if (head() !== 104) {
          throw new Error('Take refused');
        }
      }
      session.prepare('drop');
      const start = performance.now();
      for (const slot of slots) {
        if (session.fetchObject(slot).kind !== 'fetched') {
          throw new Error(`Placement refused for ${slot}`);
        }
      }
      const bulkPlacementMs = performance.now() - start;
      if (i >= 5) {
        batches.push({
          bulkPlacementMs,
          dropMs: dropMs / count,
          takeMs: takeMs / count
        });
      }
    }
    return batches;
  } finally {
    await session.close();
  }
};

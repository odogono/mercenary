import {
  damoclesSaveIdentity,
  decodeDamoclesSave
} from '../src/damocles/save.ts';
import type { DamoclesContent } from '../src/damocles/session.ts';
import { damoclesTitle } from '../src/damocles/title.ts';

/// Take and Drop the SUNSHADE by proximity. Exclude the label scroll,
/// pose changes, setup and validation from each command's timing.
export const residentCommands = async (content: DamoclesContent) => {
  const session = await damoclesTitle.create(content);
  try {
    session.teleportToCell(0, 0);
    if (session.fetchObject(92).kind !== 'fetched') {
      throw new Error('Missing SUNSHADE');
    }
    const batches = [];
    for (let i = 0; i < 35; i++) {
      let takeMs = 0;
      let dropMs = 0;
      let bulkPlacementMs = 0;
      const count = 16;
      for (let n = 0; n < count; n++) {
        const start = performance.now();
        const taken = session.take();
        takeMs += performance.now() - start;
        if (
          taken.kind !== 'took' ||
          session.snapshot.carried[0] !== 'object-slot-92'
        ) {
          throw new Error('Take refused');
        }
        session.advance(17 / 50);
        const beforeDrop = performance.now();
        const dropped = session.drop();
        dropMs += performance.now() - beforeDrop;
        if (dropped.kind !== 'dropped') {
          throw new Error('Drop refused');
        }
        session.advance(17 / 50);
        session.drainEffects();
      }
      for (let x = count - 1; x >= 0; x--) {
        session.teleportToCell(x, 0);
        const start = performance.now();
        const moved = session.fetchObject(92);
        bulkPlacementMs += performance.now() - start;
        if (moved.kind !== 'fetched') {
          throw new Error(`Placement refused at ${x}`);
        }
      }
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

/// Alternate Leave and Boarding from a stationary limo with its key held.
export const occupancyCommands = async (
  content: DamoclesContent,
  text: string
) => {
  const identity = damoclesSaveIdentity(
    content.catalogue,
    content.presentationSha256
  );
  const saved = decodeDamoclesSave(text, identity, content).snapshot;
  const session = await damoclesTitle.create(content, saved);
  try {
    const batches = [];
    const count = 16;
    for (let i = 0; i < 35; i++) {
      let leaveMs = 0;
      let boardMs = 0;
      for (let n = 0; n < count; n++) {
        const start = performance.now();
        const left = session.leave();
        leaveMs += performance.now() - start;
        const before = performance.now();
        const boarded = session.board();
        boardMs += performance.now() - before;
        if (
          left.kind !== 'left' ||
          boarded.kind !== 'boarded' ||
          session.occupancy.kind !== 'aboard' ||
          session.occupancy.instance !== 'object-slot-5'
        ) {
          throw new Error('Expected to Leave and reboard the limo');
        }
        session.drainEffects();
      }
      if (i >= 5) {
        batches.push({ boardMs: boardMs / count, leaveMs: leaveMs / count });
      }
    }
    return batches;
  } finally {
    await session.close();
  }
};

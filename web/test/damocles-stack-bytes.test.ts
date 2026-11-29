import { describe, expect, test } from 'bun:test';

import {
  STACK_BYTES_LENGTH,
  dropFromStack,
  newGameStackBytes,
  removeFromStack,
  stackBytesAgree,
  stackBytesUnder,
  takeBriefcaseIntoStack,
  takeIntoStack,
  withLiveSlots
} from '../src/damocles/stackBytes.ts';
import { loadCatalogue } from './fixtures/catalogue.ts';

/// The Carried Stack's bytes `$61CE`-`$61E2` (#1035): each writer shifts them as the original's
/// does, so the head byte the quote reads with empty hands is the Stale Head.

const GOLD = 155;
const EXPLOSIVE = 75;
const BRIEFCASE = 108;

const NEW_GAME_STACK_BYTES = newGameStackBytes(await loadCatalogue());

describe('the Carried Stack bytes', () => {
  test('start with EXPLOSIVE at the head and nothing carried', () => {
    expect(NEW_GAME_STACK_BYTES).toHaveLength(STACK_BYTES_LENGTH);
    expect(NEW_GAME_STACK_BYTES[0]).toBe(EXPLOSIVE);
  });

  test('stale-head-after-last-sale: dropping the last object leaves it at the head', () => {
    const taken = takeIntoStack(NEW_GAME_STACK_BYTES, 0, GOLD);
    // Into empty hands only the head is written; the byte after it is the fresh start's.
    expect(taken.slice(0, 3)).toEqual([GOLD, 0x4c, 0x83]);
    expect(dropFromStack(taken, 1)).toEqual(taken);
  });

  test('a Take moves the carried bytes up one, and a Drop moves them back over the head', () => {
    const one = takeIntoStack(NEW_GAME_STACK_BYTES, 0, 10);
    const two = takeIntoStack(one, 1, 20);
    expect(two.slice(0, 4)).toEqual([20, 10, 0x83, 0x6f]);
    // The byte past the stack is copied into its last place.
    expect(dropFromStack(two, 2).slice(0, 4)).toEqual([10, 0x83, 0x83, 0x6f]);
  });

  test('a scripted removal of the only object shifts the stale second byte into the head', () => {
    const one = takeIntoStack(NEW_GAME_STACK_BYTES, 0, 10);
    expect(removeFromStack(one, 1, 10)[0]).toBe(0x4c);
    // One not carried leaves the bytes alone.
    expect(removeFromStack(one, 1, 99)).toEqual(one);
  });

  test('a scripted removal closes the gap over the object it names', () => {
    const stack = withLiveSlots(NEW_GAME_STACK_BYTES, [1, 2, 3]);
    expect(removeFromStack(stack, 3, 2).slice(0, 4)).toEqual([
      1, 3, 0x6f, 0x6f
    ]);
  });

  test('the BRIEFCASE leaves its contents from byte 10 and takes them back behind the carried', () => {
    const slots = [BRIEFCASE, 1, 2, 3, 4, 5, 6, 7, 8, 9, 30, 31];
    const carried = withLiveSlots(NEW_GAME_STACK_BYTES, slots);
    // `$05465A` counts a BRIEFCASE dropped from twelve as ten.
    const dropped = dropFromStack(carried, 10);
    expect(stackBytesAgree(dropped, slots.slice(1, 10), [30, 31])).toBe(true);
    const taken = takeBriefcaseIntoStack(withLiveSlots(dropped, [1, 2]), 2, 2);
    expect(taken.slice(0, 5)).toEqual([BRIEFCASE, 1, 2, 30, 31]);
  });

  test('a Save from before schema 29 resumes with its slots over the fresh start', () => {
    const bytes = stackBytesUnder(NEW_GAME_STACK_BYTES, [GOLD], [30]);
    expect(bytes.slice(0, 2)).toEqual([GOLD, 0x4c]);
    expect(bytes[10]).toBe(30);
    expect(stackBytesAgree(bytes, [GOLD], [30])).toBe(true);
    expect(stackBytesAgree(bytes, [EXPLOSIVE], [])).toBe(false);
    expect(stackBytesAgree(bytes.slice(1), [], [])).toBe(false);
  });
});

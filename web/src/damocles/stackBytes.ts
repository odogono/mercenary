import type { Catalogue } from '../catalogue/data.ts';
import { BASE_STACK_CAPACITY } from '../interaction/carriedStack.ts';

export const BRIEFCASE = 'object-slot-108';

export const stackCapacity = (carried: readonly string[]) =>
  carried.includes(BRIEFCASE) ? 2 * BASE_STACK_CAPACITY : BASE_STACK_CAPACITY;

/// The Carried Stack's byte buffer `$61CE`-`$61E2` (#1035,
/// docs/research/damocles-trading-post-prices.md#the-stale-head).
///
/// The original keeps the Carried Stack as one slot byte per object from `$61CE`, its count in
/// `$61CC`, and while the BRIEFCASE is down its contents from `$61D8`, ten bytes in. Its writers
/// shift bytes rather than clear them, so the bytes past the count keep slots the stack held
/// earlier. The quote reads `$61CE` without testing the count, so with empty hands it prices the
/// Stale Head (CONTEXT.md): the object the last Drop left there, or whatever a scripted removal
/// shifted in. Residents retain the historical bytes and overlay the live slots from the
/// Carried Stack and BRIEFCASE Store before each shift or Save.
export type StackBytes = readonly number[];

/// Twenty live bytes at most (ten carried and ten in the BRIEFCASE) and the byte after them,
/// `$61E2`, which a Drop from a full stack shifts down and no writer of the stack writes.
export const STACK_BYTES_LENGTH = 21;

/// Where the BRIEFCASE's contents start while it is down: `$61D8`.
export const BRIEFCASE_STORE_OFFSET = BASE_STACK_CAPACITY;

/// The buffer at a fresh start, with nothing carried: the Data Payload's `newGameStackBytes`,
/// read from the first-world capture `observe-first-world-20260818T101013Z-c5a32b7d`, whose head
/// is slot 75, EXPLOSIVE. A synthetic document without them starts from zeros.
export const newGameStackBytes = (
  catalogue: Pick<Catalogue, 'newGameStackBytes'>
): StackBytes =>
  catalogue.newGameStackBytes ?? new Array<number>(STACK_BYTES_LENGTH).fill(0);

/// `$04DCE4`, a Take: bytes 0 to `count` - 1 move up one and the slot is written at the head.
/// Into empty hands only the head is written; the byte after it is left.
export const takeIntoStack = (
  bytes: StackBytes,
  count: number,
  slot: number
): StackBytes => {
  const next = [...bytes];
  for (let index = count; index >= 1; index -= 1) {
    next[index] = bytes[index - 1]!;
  }
  next[0] = slot;
  return next;
};

/// `$054266`-`$05429E`, taking the BRIEFCASE: its `stored` contents are copied from byte 10 to
/// follow the `count` carried bytes, then the BRIEFCASE is taken at the head.
export const takeBriefcaseIntoStack = (
  bytes: StackBytes,
  count: number,
  stored: number
): StackBytes => {
  const next = [...bytes];
  for (let index = 0; index < stored; index += 1) {
    next[count + index] = next[BRIEFCASE_STORE_OFFSET + index]!;
  }
  return takeIntoStack(next, count + stored, 108);
};

/// `$04DC40`, a Drop: bytes 1 to `count` move down one, so the byte past the stack is copied into
/// its last place. Dropping the last object moves nothing, and the head keeps naming it.
/// Dropping the BRIEFCASE from a stack of more than ten first sets the count to ten
/// (`$05465A`), which leaves its contents from byte 10.
export const dropFromStack = (bytes: StackBytes, count: number): StackBytes => {
  if (count <= 1) {
    return bytes;
  }
  const next = [...bytes];
  for (let index = 0; index < count; index += 1) {
    next[index] = bytes[index + 1]!;
  }
  return next;
};

/// `$04CAF4`, the scripted removal: the first of the `count` live bytes equal to `slot` is closed
/// over by the bytes after it, the byte past the stack included. Removing the only object
/// therefore shifts the stale second byte into the head. A slot not carried leaves the buffer.
export const removeFromStack = (
  bytes: StackBytes,
  count: number,
  slot: number
): StackBytes => {
  const found = bytes.slice(0, count).indexOf(slot);
  if (found === -1) {
    return bytes;
  }
  const next = [...bytes];
  for (let index = found; index < count; index += 1) {
    next[index] = bytes[index + 1]!;
  }
  return next;
};

/// The rotations `$04DC74` and `$04DCF6` permute the live bytes and touch nothing past them, so
/// the buffer follows the Carried Stack's own order.
export const withLiveSlots = (
  bytes: StackBytes,
  slots: readonly number[]
): StackBytes => [...slots, ...bytes.slice(slots.length)];

/// `bytes` with the Carried Stack `carried` as its live bytes and, when given, the BRIEFCASE's
/// `stored` contents from byte 10; every other byte is kept. A Save from before schema 29, which
/// kept only the live slots, resumes on the fresh start's bytes under them, and a fixture that
/// edits a captured Carried Stack stands it on that capture's bytes.
export const stackBytesUnder = (
  bytes: StackBytes,
  carried: readonly number[],
  stored: readonly number[] = []
): StackBytes => {
  const next = [...bytes];
  stored.forEach((slot, index) => {
    next[BRIEFCASE_STORE_OFFSET + index] = slot;
  });
  carried.forEach((slot, index) => {
    next[index] = slot;
  });
  return next;
};

/// Whether `bytes` is a buffer the Carried Stack `carried` and BRIEFCASE contents `stored` can
/// stand on: the live bytes are the carried slots, and the contents follow byte 10.
export const stackBytesAgree = (
  bytes: StackBytes,
  carried: readonly number[],
  stored: readonly number[]
): boolean =>
  bytes.length === STACK_BYTES_LENGTH &&
  bytes.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 0xff) &&
  carried.every((slot, index) => bytes[index] === slot) &&
  stored.every((slot, index) => bytes[BRIEFCASE_STORE_OFFSET + index] === slot);

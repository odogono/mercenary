import { describe, expect, test } from 'bun:test';

import {
  digitHop,
  insideTransporterCube,
  parkedPosition,
  ringAvailability,
  ringHop,
  ringStep,
  ringStepsUp
} from '../src/structure/transporter.ts';

// The Transporter rules Damocles and Mercenary III share (ADR 0096,
// docs/research/mercenary-iii-transporter.md).
const allSurface = () => 'surface' as const;

describe('the ring rules', () => {
  test('a step moves one slot and wraps at both ends', () => {
    expect(ringStep(69, true)).toBe(70);
    expect(ringStep(69, false)).toBe(68);
    expect(ringStep(73, true)).toBe(64);
    expect(ringStep(64, false)).toBe(73);
  });

  test('the hop passes unavailable slots, noting it, and refuses only back at the entry', () => {
    expect(ringHop(69, true, false, allSurface)).toEqual({
      kind: 'hop',
      skipped: false,
      slot: 70
    });
    expect(
      ringHop(73, true, false, slot => (slot === 64 ? 'carried' : 'surface'))
    ).toEqual({ kind: 'hop', skipped: true, slot: 65 });
    expect(ringHop(69, false, false, () => 'none')).toEqual({ kind: 'none' });
  });

  test('the ring passes no residence and a carried one, and aboard a structure’s', () => {
    for (const aboard of [false, true]) {
      expect(ringAvailability('none', aboard)).toBe('unavailable');
      expect(ringAvailability('carried', aboard)).toBe('unavailable');
      expect(ringAvailability('surface', aboard)).toBe('available');
    }
    expect(ringAvailability('structure', false)).toBe('available');
    expect(ringAvailability('structure', true)).toBe('unavailable');
  });

  test('the compass halves split in world yaw, and inversion swaps them', () => {
    // Facing $300 round to $0FF steps up; $100 to $2FF steps down.
    for (const yaw of [0x3_00, 0x3_ff, 0, 0xc8, 0xff]) {
      expect(ringStepsUp(yaw, false)).toBe(true);
      expect(ringStepsUp(yaw, true)).toBe(false);
    }
    for (const yaw of [0x1_00, 0x2_00, 0x2_ff]) {
      expect(ringStepsUp(yaw, false)).toBe(false);
      expect(ringStepsUp(yaw, true)).toBe(true);
    }
  });

  test('a digit names slot 64 + n and refuses only an unclaimed slot', () => {
    expect(digitHop(3, () => 'structure')).toEqual({ kind: 'hop', slot: 67 });
    expect(digitHop(7, () => 'carried')).toEqual({ kind: 'hop', slot: 71 });
    expect(digitHop(0, () => 'surface')).toEqual({ kind: 'hop', slot: 64 });
    expect(digitHop(9, () => 'none')).toEqual({ kind: 'refused' });
  });

  test('a carried object is parked on VOID’s column by its stack index, wrapping at 10', () => {
    expect(parkedPosition(0)).toEqual({ x: 33_237, y: 0, z: 99_100 });
    expect(parkedPosition(2)).toEqual({ x: 33_237, y: 600, z: 99_100 });
    expect(parkedPosition(10)).toEqual({ x: 33_237, y: 0, z: 164_636 });
    expect(parkedPosition(13)).toEqual({ x: 33_237, y: 900, z: 164_636 });
  });

  test('the cube is (−50, 50] on X and Z and (0, 128] above the slot', () => {
    const slot = { x: 0, y: 0, z: 0 };
    // Damocles `object-038820`'s and Mercenary III `model-0316f8`'s region box.
    const cube = [
      [-50, 50],
      [-128, 0],
      [-50, 50]
    ] as const;
    expect(insideTransporterCube({ x: 50, y: 128, z: 50 }, slot, cube)).toBe(
      true
    );
    expect(insideTransporterCube({ x: -50, y: 63, z: 0 }, slot, cube)).toBe(
      false
    );
    expect(insideTransporterCube({ x: 0, y: 0, z: 0 }, slot, cube)).toBe(false);
    expect(insideTransporterCube({ x: 0, y: 129, z: 0 }, slot, cube)).toBe(
      false
    );
  });
});

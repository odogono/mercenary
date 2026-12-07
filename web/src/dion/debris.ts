/// Mercenary III's explosion debris burst (`$4CF6E`, `$6EE2 ← $03FF`, `$4D2C8`, `$4D2D8..$4D358`).
///
/// On encounter craft destruction (`$51110..$51196`), `$4CF6E` copies the destroyed craft's
/// `(X, Y, Z, body)` into debris slot 74, sets velocity mask `$6EE2 ← $03FF`, shift `d4 = 5`,
/// zero gravity `$6EE6 ← 0`, and `$4D2C8` arms `$6EE4 ← 64` passes fading through the 64 Atari ST
/// RGB444 colours at `$4D2D8..$4D358` (loaded from the Data Payload, ADR 0029), drawing `$6EEE`
/// (`64` in opening RAM, read by `$4D0F0` `move.w ($6EEE).w, d6`) particles.

export const DION_DEBRIS_PASSES = 64;
export const DION_DEBRIS_MASK = 0x03_ff;

/// Payload-backed debris parameters (`presentation/gameplay.json`, `initial.debris`).
export interface DionDebrisSpec {
  /// 64-entry Atari ST RGB444 colour fade ramp at `$4D2D8..$4D358`.
  readonly colours: readonly number[];
  /// Opening particle count at `$6EEE` (`64`, read by `$4D0F0`).
  readonly particles: number;
}

export interface DionDebrisState {
  /// Body offset (`$6944`) where the explosion occurred, or `65_535` in space.
  readonly body: number;
  /// `$6EE4`: remaining passes (`1..64`); cleared to `null` once it reaches `0`.
  readonly passes: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const startDebris = (
  body: number,
  position: readonly [number, number, number]
): DionDebrisState => ({
  body,
  passes: DION_DEBRIS_PASSES,
  x: position[0] >>> 0,
  y: position[1] >>> 0,
  z: position[2] >>> 0
});

export const stepDebris = (
  state: DionDebrisState | null
): DionDebrisState | null =>
  state === null || state.passes <= 1
    ? null
    : { ...state, passes: state.passes - 1 };

export const debrisColour = (
  passes: number,
  colours: readonly number[]
): number => {
  const index = Math.max(
    0,
    Math.min(colours.length - 1, DION_DEBRIS_PASSES - passes)
  );
  return colours[index]!;
};

/// Deterministic 3D particle displacements from `(debris.x, debris.y, debris.z)` at the current
/// pass (`step = 65 - debris.passes`).
///
/// Approximation until `$4D0BA` and `$4D2C8` are fully recovered from ROM: uses a deterministic
/// xorshift32 spread masked by `$6EE2` (`$03FF`) and scaled by `d4 = 5` (`>> 5`) under zero
/// gravity (`$6EE6 = 0`) rather than the exact 68000 PRNG and velocity-shift loop in `$4D0BA`.
export const debrisParticleOffsets = (
  debris: DionDebrisState,
  particles: number
): readonly (readonly [number, number, number])[] => {
  const step = Math.max(1, DION_DEBRIS_PASSES - debris.passes + 1);
  let seed =
    (debris.x ^
      Math.imul(debris.y, 0x9e_37_79_b1) ^
      Math.imul(debris.z, 0x85_eb_ca_6b) ^
      0x04_cf_6e) >>>
    0;
  if (seed === 0) {
    seed = 0x04_cf_6e;
  }
  const next = (): number => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return seed >>> 0;
  };
  const offsets: (readonly [number, number, number])[] = [];
  for (let i = 0; i < particles; i += 1) {
    // Approximate signed velocity components in `[-512, 511]` scaled by `d4 = 5` (`>> 5` ->
    // `[-16, 15.97]` units/pass), giving an expanding burst up to ~1024 units across 64 passes.
    const vx = ((next() & DION_DEBRIS_MASK) - 512) / 32;
    const vy = ((next() & DION_DEBRIS_MASK) - 512) / 32;
    const vz = ((next() & DION_DEBRIS_MASK) - 512) / 32;
    offsets.push([vx * step, vy * step, vz * step]);
  }
  return offsets;
};

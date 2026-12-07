import { craftAdd, craftFixed, craftMultiply } from '../craft/pass.ts';
import { list, record } from './read.ts';
import type { TourcraftContent } from './tourcraftContent.ts';

export interface TourcraftActor {
  readonly association: number;
  readonly bodyOffset: number;
  readonly cell: number;
  readonly flags: number;
  readonly floor: number;
  readonly group: number;
  readonly incrementX: number;
  readonly incrementY: number;
  readonly incrementZ: number;
  readonly objectState: number;
  readonly slot: number;
  readonly state: number;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly z: number;
  readonly zone: number;
}
export interface TourcraftEncounter {
  readonly actors: readonly TourcraftActor[];
  /// `$6ECC`: Player Projectile fire cooldown (`0` ready, `1` cooling down — at most 1 shot per 2 passes).
  readonly fireCooldown: number;
  readonly pairBytes: readonly number[];
  readonly priorEye: readonly [number, number, number];
  readonly programme: number;
  readonly request: number;
  readonly spawnBudget: number;
  readonly timer: number;
  readonly trajectories: readonly number[];
}

export const HOSTILE_PERMANENT_TIMER = 0xff_ff;
export const HOSTILE_FIRE_RANGE = 0x30_00;
export const HOSTILE_HIT_BOX = 0x40;
export const HOSTILE_SHOT_LIFESPAN = 32;
export const PLAYER_PROJECTILE_FIRST_SLOT = 50;
export const PLAYER_PROJECTILE_LAST_SLOT = 52;
export const PLAYER_PROJECTILE_LIFESPAN = 6;
export const PLAYER_PROJECTILE_SPEED_BIAS = 0x00_0a_1f_00;
export const PLAYER_PROJECTILE_HIT_BOX = 0x1_80;
/// Total craft across all 13 encounter programmes in `$6E50..$6E83` (`30` passive + `60` hostile).
export const FLEET_TOTAL = 90;
export const PLAYER_PROJECTILE_GROUND_BOUNCE_Y = 200;
export const DION_KILL_FLASH = 0xaa_00;

export const isValidEncounterProgramme = (programme: number): boolean =>
  Number.isInteger(programme) &&
  programme >= 0 &&
  programme <= 48 &&
  programme % 4 === 0;

export const isValidEncounterRequest = (request: number): boolean =>
  request === 0 ||
  request === 1 ||
  (request >= 0x00_fd && request <= 0x00_ff) ||
  (request >= 0xff_cf &&
    request <= 0xff_ff &&
    isValidEncounterProgramme(~request & 0xff_ff));

export const isHostileRequest = (request: number): boolean =>
  request >= 0x00_fd && request <= 0x00_ff;

/// `$52964`: sum of all 26 pair count bytes at `$6E50, $6E52, ..., $6E82` (mod 256).
/// Reaching `0` triggers Script `$81` (Blast Bil's Battle Craft Fleet ending).
export const fleetRemaining = (pairBytes: readonly number[]): number => {
  let total = 0;
  for (let i = 0; i < 52; i += 2) {
    total = (total + (pairBytes[i] ?? 0)) & 0xff;
  }
  return total;
};

/// Whether the live encounter request (`$6FF48`) is hostile or will immediately activate as hostile.
/// Note: in the ST ROM, passive timer expiry (`$520B6..$520CA`) clears `$6FF48` without touching
/// `pairBytes` (`$6E50..$6E83`); only shooting down an encounter craft (`$51130..$51158`,
/// `destroyEncounterCraft`) decrements `pairBytes[programme]` and advances to the hostile pair.
export const isHostileEncounter = (state: TourcraftEncounter): boolean => {
  if (isHostileRequest(state.request)) {
    return true;
  }
  if (state.request >= 0x80_00) {
    const programme = ~state.request & 0xff_ff;
    if (isValidEncounterProgramme(programme)) {
      return (
        (state.pairBytes[programme] ?? 0) === 0 &&
        (state.pairBytes[programme + 2] ?? 0) > 0
      );
    }
  }
  return false;
};

/// `$51130..$51158`: an encounter craft (slots `56..59`) is destroyed by a Player Projectile.
/// Always clears the actor slot (`$51174`); when `state.request !== 0`, also decrements the
/// active pair count in `$6E50..$6E83` and when that count hits 0 either clears `$6FF48` (if
/// hostile, `$51152`) or immediately advances to the hostile pair at `programme + 2`
/// (`$51140..$5114A`, updating `spawnBudget` and `request`).
export const destroyEncounterCraft = (
  state: TourcraftEncounter,
  slot: number
): TourcraftEncounter => {
  if (slot < 56 || slot > 59) {
    return state;
  }
  const target = state.actors.find(a => a.slot === slot);
  if (!target || target.state === 0) {
    return state;
  }
  const actors = state.actors.map(a =>
    a.slot === slot
      ? { ...a, bodyOffset: 0, cell: 0, floor: 0, group: 0, state: 0 }
      : a
  );
  if (state.request === 0) {
    return { ...state, actors };
  }
  const hostile = isHostileRequest(state.request);
  const pairIndex = hostile ? state.programme + 2 : state.programme;
  const pairBytes = [...state.pairBytes];
  const remaining = Math.max(0, (pairBytes[pairIndex] ?? 0) - 1);
  pairBytes[pairIndex] = remaining;
  if (remaining > 0) {
    return { ...state, actors, pairBytes };
  }
  if (hostile) {
    return { ...state, actors, pairBytes, request: 0 };
  }
  const hostileCount = pairBytes[state.programme + 2] ?? 0;
  const hostileType = pairBytes[state.programme + 3] ?? 0;
  return {
    ...state,
    actors,
    pairBytes,
    request: hostileType,
    spawnBudget: (state.spawnBudget & 0xff_00) | hostileCount
  };
};

export const activeHostileCraftCount = (state: TourcraftEncounter): number =>
  isHostileRequest(state.request)
    ? state.actors.filter(
        a => a.slot >= 56 && a.slot <= 59 && a.state !== 0 && a.bodyOffset !== 0
      ).length
    : 0;

export const activeEncounterCraftCount = (state: TourcraftEncounter): number =>
  state.actors.filter(
    a => a.slot >= 56 && a.slot <= 59 && a.state !== 0 && a.bodyOffset !== 0
  ).length;

export const activePlayerProjectileCount = (
  state: TourcraftEncounter
): number =>
  state.actors.filter(
    a =>
      a.slot >= PLAYER_PROJECTILE_FIRST_SLOT &&
      a.slot <= PLAYER_PROJECTILE_LAST_SLOT &&
      a.state !== 0
  ).length;

export interface PlayerFireInputs {
  readonly body: number;
  readonly canFire: boolean;
  readonly eye: TourcraftEncounter['priorEye'];
  readonly firing: boolean;
  readonly group: number;
  readonly pitch: number;
  readonly speed: number;
  readonly yaw: number;
}

export interface PlayerFireResult {
  readonly encounter: TourcraftEncounter;
  readonly fired: boolean;
}

/// `$511D2..$513E8`: Mercenary III Player Projectile launcher.
/// Called outdoors (`$7142 == 0`) and in space (`$7142 == 2`), never indoors (`$7142 == 1`).
/// Allocates the first free slot among `50..52` (`$C8, $CC, $D0`) with `life = 6` and cooldown `1`.
export const launchPlayerProjectile = (
  content: TourcraftContent,
  state: TourcraftEncounter,
  inputs: PlayerFireInputs
): PlayerFireResult => {
  if (state.fireCooldown > 0) {
    return {
      encounter: { ...state, fireCooldown: state.fireCooldown - 1 },
      fired: false
    };
  }
  if (!inputs.firing || !inputs.canFire) {
    return { encounter: state, fired: false };
  }
  const freeIndex = state.actors.findIndex(
    a =>
      a.slot >= PLAYER_PROJECTILE_FIRST_SLOT &&
      a.slot <= PLAYER_PROJECTILE_LAST_SLOT &&
      a.state === 0
  );
  if (freeIndex < 0) {
    return { encounter: state, fired: false };
  }
  const sine = (angle: number) => content.arithmetic.sine[angle & 1023]!;
  const scale =
    ((craftAdd(inputs.speed, PLAYER_PROJECTILE_SPEED_BIAS) >>> 0) &
      0xff_ff_00_00) >>>
    0;
  const cosPitch = sine(inputs.pitch + 256);
  const sinPitch = sine(inputs.pitch);
  const cosYaw = sine(inputs.yaw + 256);
  const sinYaw = sine(inputs.yaw);
  const vx =
    craftFixed(
      (craftMultiply(content.arithmetic, cosPitch, sinYaw) + scale) >>> 0
    ) >>> 0;
  const vy = craftFixed((sinPitch + scale) >>> 0) >>> 0;
  const vz =
    craftFixed(
      (craftMultiply(content.arithmetic, cosPitch, cosYaw) + scale) >>> 0
    ) >>> 0;
  const actors = [...state.actors];
  actors[freeIndex] = {
    ...actors[freeIndex]!,
    association: 0,
    bodyOffset: inputs.body,
    cell: 0,
    floor: 0,
    group: inputs.group,
    incrementX: vx,
    incrementY: vy,
    incrementZ: vz,
    state: PLAYER_PROJECTILE_LIFESPAN,
    x: inputs.eye[0] >>> 0,
    y: inputs.eye[1] >>> 0,
    z: inputs.eye[2] >>> 0
  };
  return {
    encounter: { ...state, actors, fireCooldown: 1 },
    fired: true
  };
};

export const initialEncounter = (
  content: TourcraftContent,
  eye: TourcraftEncounter['priorEye']
): TourcraftEncounter => {
  const owners = record(content.gameplay.initial['owners'], 'owners');
  const seed = record(owners['encounter'], 'encounter');
  return {
    actors: structuredClone(
      list(owners['actors'], 'actors')
    ) as TourcraftActor[],
    fireCooldown: 0,
    pairBytes: list(seed['pairBytes'], 'pairs') as number[],
    priorEye: eye,
    programme: 0,
    request: 0,
    spawnBudget: 5,
    timer: 0,
    trajectories: [0, 0, 0]
  };
};
/// `$5A208..$5A242`: Body Entry's per-Body encounter request written to `$6FF48`.
/// TOLOSA (`$64`) publishes `$FFFF` (OBSERVER); `$68`, `$54`, `$50` publish their
/// own requests; all other Bodies leave `$6FF48` clear.
export const bodyEntryEncounterRequest = (bodyOffset: number): number => {
  switch (bodyOffset) {
    case 0x64:
      return 0xff_ff;
    case 0x68:
      return 0xff_f3;
    case 0x54:
      return 0xff_f7;
    case 0x50:
      return 0xff_fb;
    default:
      return 0;
  }
};

/// `$511A8`: clear `$6FF48` and despawn encounter slots `56..59` (plus any incoming shots
/// in `53..55`) while leaving `pairBytes` (`$6E62`) intact so subsequent mine sites re-trigger.
export const clearEncounter = (
  state: TourcraftEncounter
): TourcraftEncounter => ({
  ...state,
  actors: state.actors.map(a =>
    a.slot >= 53 && a.slot <= 59
      ? {
          ...a,
          bodyOffset: 0,
          cell: 0,
          floor: 0,
          group: 0,
          state: 0
        }
      : a
  ),
  request: 0
});

export const resetEncounter = (
  state: TourcraftEncounter,
  bodyOffset: number
): TourcraftEncounter => ({
  ...clearEncounter(state),
  request: bodyEntryEncounterRequest(bodyOffset)
});

export interface EncounterStepOptions {
  readonly cloaked?: boolean;
  readonly indoors?: boolean;
  readonly won?: boolean;
}

export interface EncounterStepResult {
  readonly encounter: TourcraftEncounter;
  readonly killPosition: readonly [number, number, number] | null;
  readonly kills: number;
  readonly zapped: boolean;
}

/// 24-bit wrapped surface separation (256 cells × 65536 units), matching `$52590 -> $5532E`.
const wrappedAxis = (a: number, b: number): number => (((a - b) << 8) >> 8) | 0;

const withinAxisBox = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  limit: number
): boolean =>
  Math.abs((a[0] - b[0]) | 0) <= limit &&
  Math.abs((a[1] - b[1]) | 0) <= limit &&
  Math.abs((a[2] - b[2]) | 0) <= limit;

const withinWrappedBox = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  limit: number
): boolean =>
  Math.abs(wrappedAxis(a[0], b[0])) <= limit &&
  Math.abs((a[1] - b[1]) | 0) <= limit &&
  Math.abs(wrappedAxis(a[2], b[2])) <= limit;

/// The deferred post-wait tail. Pool motion (`$51062`), Player Projectile hit detection
/// (`$510EC..$511A6`), incoming shots (`$524B8`), and programme spawning (`$523E0`) across all
/// 13 encounter programmes (`0..48` step 4), plus `flag $16` encounter suppression (`$523E8`).
export const encounterTail = (
  content: TourcraftContent,
  state: TourcraftEncounter,
  eye: TourcraftEncounter['priorEye'],
  pitch: number,
  yaw: number,
  body: number,
  group: number,
  space: boolean,
  relativeView: TourcraftEncounter['priorEye'] = eye,
  options: EncounterStepOptions = {}
): EncounterStepResult => {
  // `$51062..$510AA`: move active pool slots (Player Projectiles `50..52`, incoming shots
  // `53..55`, encounter craft `56..59`). Ground bounce at `Y <= 200` (`$C8 -> $C9`) on Bodies.
  let actors = state.actors.map(a => {
    if (a.state === 0 || a.state === 32_767) {
      return a;
    }
    const count = (a.state - 1) & 65_535;
    if (count === 0) {
      return { ...a, bodyOffset: 0, cell: 0, floor: 0, group: 0, state: 0 };
    }
    let y = (a.y + a.incrementY) >>> 0;
    let incrementY = a.incrementY;
    if (
      !space &&
      (a.slot >= 56 ||
        (a.slot >= PLAYER_PROJECTILE_FIRST_SLOT &&
          a.slot <= PLAYER_PROJECTILE_LAST_SLOT)) &&
      (y | 0) <= PLAYER_PROJECTILE_GROUND_BOUNCE_Y
    ) {
      y = PLAYER_PROJECTILE_GROUND_BOUNCE_Y + 1;
      incrementY = -incrementY >>> 0;
    }
    return {
      ...a,
      incrementY,
      state: count,
      x: (a.x + a.incrementX) >>> 0,
      y,
      z: (a.z + a.incrementZ) >>> 0
    };
  });

  // `$510EC..$51196`: test active Player Projectiles (`52, 51, 50`) against encounter craft
  // (`56..59`) on the same Body within the inclusive `$180` (`384`-unit) axis box.
  let working: TourcraftEncounter = { ...state, actors };
  let killPosition: readonly [number, number, number] | null = null;
  let kills = 0;
  for (
    let projectileSlot = PLAYER_PROJECTILE_LAST_SLOT;
    projectileSlot >= PLAYER_PROJECTILE_FIRST_SLOT;
    projectileSlot -= 1
  ) {
    const projectile = working.actors.find(a => a.slot === projectileSlot);
    if (
      !projectile ||
      projectile.state === 0 ||
      projectile.bodyOffset !== body
    ) {
      continue;
    }
    const hitTarget = working.actors.find(
      a =>
        a.slot >= 56 &&
        a.slot <= 59 &&
        a.state !== 0 &&
        a.bodyOffset === body &&
        withinWrappedBox(
          [projectile.x, projectile.y, projectile.z],
          [a.x, a.y, a.z],
          PLAYER_PROJECTILE_HIT_BOX
        )
    );
    if (hitTarget) {
      const next = destroyEncounterCraft(working, hitTarget.slot);
      const cleared = next.actors.some(
        a => a.slot === hitTarget.slot && a.state === 0
      );
      if (cleared) {
        killPosition = [hitTarget.x, hitTarget.y, hitTarget.z];
        kills += 1;
        working = {
          ...next,
          actors: next.actors.map(a =>
            a.slot === projectileSlot
              ? { ...a, bodyOffset: 0, cell: 0, floor: 0, group: 0, state: 0 }
              : a
          )
        };
      }
    }
  }
  actors = [...working.actors];

  // `$523E8`: universal win `flag $16` calls `$511A8` and permanently suppresses encounters
  // (while still allowing Player Projectiles in slots `50..52` to finish flying above).
  if (options.won) {
    return {
      encounter:
        working.request !== 0 ||
        working.actors.some(a => a.slot >= 53 && a.slot <= 59 && a.state !== 0)
          ? clearEncounter(working)
          : working,
      killPosition,
      kills,
      zapped: false
    };
  }

  // `$524B8..$52544`: check active incoming shots (slots 53..55) against player `$40` box
  // via `$552E2` (`relativeView`); non-hitting shots follow `$524D6 -> $52030` (eye delta).
  let zapped = false;
  if (!space && !options.indoors) {
    actors = actors.map(a => {
      if (a.slot < 53 || a.slot > 55 || a.state <= 0 || a.bodyOffset !== body) {
        return a;
      }
      if (
        !zapped &&
        withinAxisBox([a.x, a.y, a.z], relativeView, HOSTILE_HIT_BOX)
      ) {
        zapped = true;
        return { ...a, bodyOffset: 0, cell: 0, floor: 0, group: 0, state: 0 };
      }
      return {
        ...a,
        x: (a.x + eye[0] - state.priorEye[0]) >>> 0,
        y: (a.y + eye[1] - state.priorEye[1]) >>> 0,
        z: (a.z + eye[2] - state.priorEye[2]) >>> 0
      };
    });
  }

  let next: TourcraftEncounter = {
    ...working,
    actors,
    priorEye: space ? working.priorEye : eye
  };
  if (space || working.request === 0) {
    return { encounter: next, killPosition, kills, zapped };
  }
  if (working.request >= 32_768) {
    const programme = ~working.request & 65_535;
    if (!isValidEncounterProgramme(programme)) {
      throw new Error('Excluded encounter programme');
    }
    const passiveCount = working.pairBytes[programme]!;
    // `$52424`: when the passive half's count is 0 (e.g. `$6E60` for programme 16, or Body-Entry
    // programmes `4, 8, 12`), immediately advance to the hostile pair (`+2`), set permanent timer
    // `$FFFF`, and publish the hostile actor-list byte (`$FD..$FF`). If both halves are 0 (already
    // wiped out), clear the request instead of looping with zero budget.
    if (passiveCount === 0) {
      const hostileCount = working.pairBytes[programme + 2]!;
      const hostileType = working.pairBytes[programme + 3]!;
      if (hostileCount === 0) {
        return {
          encounter: { ...next, programme, request: 0 },
          killPosition,
          kills,
          zapped
        };
      }
      return {
        encounter: {
          ...next,
          programme,
          request: hostileType,
          spawnBudget: (working.spawnBudget & 0xff_00) | hostileCount,
          timer: HOSTILE_PERMANENT_TIMER
        },
        killPosition,
        kills,
        zapped
      };
    }
    return {
      encounter: {
        ...next,
        programme,
        request: 1,
        spawnBudget: (working.spawnBudget & 0xff_00) | passiveCount,
        timer: 1000
      },
      killPosition,
      kills,
      zapped
    };
  }

  const hostile = isHostileRequest(working.request);
  // `$523FA`: negative timer (`$FFFF`) never decrements.
  const timer =
    working.timer === HOSTILE_PERMANENT_TIMER
      ? HOSTILE_PERMANENT_TIMER
      : Math.max(0, working.timer - 1);
  let budget = working.spawnBudget;
  const trajectories = [...working.trajectories];
  const encounterDoc = record(content.programmes['encounter'], 'encounter');
  const passivePaths = list(encounterDoc['trajectories'], 'trajectories');
  const hostilePaths = list(
    encounterDoc['hostileTrajectories'],
    'hostileTrajectories'
  );
  const hostileByAddress = new Map(
    hostilePaths.map(p => {
      const row = record(p, 'hostilePath');
      return [String(row['address']), row] as const;
    })
  );
  const hostileSlots = new Map<number, Record<string, unknown>>();
  if (hostile) {
    const key = `$${working.request.toString(16).toUpperCase().padStart(2, '0')}`;
    const actorLists = record(
      encounterDoc['hostileActorLists'],
      'hostileActorLists'
    );
    for (const entry of list(
      actorLists[key] ?? [],
      `hostileActorLists.${key}`
    )) {
      const row = record(entry, 'hostileActor');
      const path = hostileByAddress.get(String(row['trajectory']));
      if (path !== undefined) {
        hostileSlots.set(Number(row['slot']), path);
      }
    }
  }

  const sine = (angle: number) => content.arithmetic.sine[angle & 1023]!;
  const forward = [
    craftFixed(
      (craftMultiply(content.arithmetic, sine(pitch + 256), sine(yaw)) +
        0xc_00_00) >>>
        0
    ),
    craftFixed((sine(pitch) + 0xc_00_00) >>> 0),
    craftFixed(
      (craftMultiply(content.arithmetic, sine(pitch + 256), sine(yaw + 256)) +
        0xc_00_00) >>>
        0
    )
  ];

  const pendingShots: {
    readonly position: readonly [number, number, number];
  }[] = [];

  actors = actors.map(a => {
    const path = a.slot - 56;
    if (path < 0 || path > 2) {
      return a;
    }
    if (hostile && !hostileSlots.has(a.slot)) {
      return a;
    }
    if (a.state >= 32_768 || (a.state === 0 && (timer === 0 || budget === 0))) {
      return a.state >= 32_768
        ? {
            ...a,
            x: (a.x + eye[0] - state.priorEye[0]) >>> 0,
            y: (a.y + eye[1] - state.priorEye[1]) >>> 0,
            z: (a.z + eye[2] - state.priorEye[2]) >>> 0
          }
        : a;
    }
    if (timer === 0) {
      return a.state === 32_767 ? { ...a, incrementX: 0x8_00, state: 200 } : a;
    }
    if (a.state === 0) {
      budget--;
    }
    const pathRecord = hostile
      ? hostileSlots.get(a.slot)!
      : record(passivePaths[path], 'path');
    const records = list(pathRecord['records'], 'records');
    const cursor = trajectories[path] === 4 ? 0 : trajectories[path]!;
    const r = record(records[cursor], 'trajectory');
    trajectories[path] = cursor + 1;
    // `$520CC..$522B8`: both passive and hostile slots share the same trajectory stepper.
    // `$52104 -> $552E2` measures the slot's existing position relative to `relativeView`,
    // subtracts `forward`, adds the record's `(x, y, z)` once, shifts into increments
    // (`$52576`), optionally fires (`$522A8 -> $52448`), and offsets by eye delta (`$52030`).
    const relative = [
      a.x - relativeView[0] - forward[0]! + Number(r['x']),
      a.y - relativeView[1] - forward[1]! + Number(r['y']),
      a.z - relativeView[2] - forward[2]! + Number(r['z'])
    ];
    const increments = relative.map(v => -(v >> Number(r['shift'])) >>> 0);
    // `$522A8 -> $52448`: hostile trajectory records with `fire` (bit 7 of shift) fire an
    // incoming shot when the player is outdoors, uncloaked, and within `$3000` per axis.
    if (
      hostile &&
      r['fire'] === true &&
      !options.indoors &&
      !options.cloaked &&
      withinAxisBox([a.x, a.y, a.z], relativeView, HOSTILE_FIRE_RANGE)
    ) {
      pendingShots.push({ position: [a.x, a.y, a.z] });
    }
    // `$522B4 -> $52030`: offset the actor slot by `eye - priorEye`.
    const nextX = (a.x + eye[0] - state.priorEye[0]) >>> 0;
    const nextY = (a.y + eye[1] - state.priorEye[1]) >>> 0;
    const nextZ = (a.z + eye[2] - state.priorEye[2]) >>> 0;
    return {
      ...a,
      bodyOffset: body,
      group,
      incrementX: increments[0]!,
      incrementY: increments[1]!,
      incrementZ: increments[2]!,
      state: 32_768 | Number(r['count']),
      x: nextX,
      y: nextY,
      z: nextZ
    };
  });

  // `$52468..$524B4`: allocate pending incoming shots in slots 53..55 (`$D4..$DC`, lifespan 32,
  // aimed at `relativeView` via `$552E2` + `$52576` with shift 4).
  for (const shot of pendingShots) {
    const freeIndex = actors.findIndex(
      a => a.slot >= 53 && a.slot <= 55 && a.state === 0
    );
    if (freeIndex < 0) {
      break;
    }
    const target = actors[freeIndex]!;
    const dx = (shot.position[0] - relativeView[0]) | 0;
    const dy = (shot.position[1] - relativeView[1]) | 0;
    const dz = (shot.position[2] - relativeView[2]) | 0;
    actors[freeIndex] = {
      ...target,
      bodyOffset: body,
      group,
      incrementX: -(dx >> 4) >>> 0,
      incrementY: -(dy >> 4) >>> 0,
      incrementZ: -(dz >> 4) >>> 0,
      state: HOSTILE_SHOT_LIFESPAN,
      x: shot.position[0],
      y: shot.position[1],
      z: shot.position[2]
    };
  }

  next = { ...next, actors };
  return {
    encounter: {
      ...next,
      request:
        timer === 0 &&
        actors
          .filter(a => a.slot >= 56 && a.slot <= 58)
          .every(a => a.state === 0)
          ? 0
          : working.request,
      spawnBudget: budget,
      timer,
      trajectories
    },
    killPosition,
    kills,
    zapped
  };
};

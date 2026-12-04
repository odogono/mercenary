import { craftFixed, craftMultiply } from '../craft/pass.ts';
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
  readonly pairBytes: readonly number[];
  readonly priorEye: readonly [number, number, number];
  readonly programme: 0 | 16 | 36;
  readonly request: number;
  readonly spawnBudget: number;
  readonly timer: number;
  readonly trajectories: readonly number[];
}

export const HOSTILE_PERMANENT_TIMER = 0xff_ff;
export const HOSTILE_FIRE_RANGE = 0x30_00;
export const HOSTILE_HIT_BOX = 0x40;
export const HOSTILE_SHOT_LIFESPAN = 32;

export const isHostileRequest = (request: number): boolean =>
  request >= 0x00_fd && request <= 0x00_ff;

export const isHostileEncounter = (state: TourcraftEncounter): boolean =>
  state.programme === 16 ||
  state.request === 0xff_ef ||
  isHostileRequest(state.request);

export const activeHostileCraftCount = (state: TourcraftEncounter): number =>
  isHostileRequest(state.request)
    ? state.actors.filter(
        a => a.slot >= 56 && a.slot <= 58 && a.state !== 0 && a.bodyOffset !== 0
      ).length
    : 0;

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
  readonly zapped: boolean;
}

const withinAxisBox = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  limit: number
): boolean =>
  Math.abs((a[0] - b[0]) | 0) <= limit &&
  Math.abs((a[1] - b[1]) | 0) <= limit &&
  Math.abs((a[2] - b[2]) | 0) <= limit;

/// The deferred post-wait tail. Pool motion always runs; programme time/spawning
/// only runs on a surface. Also handles hostile programme `16` (`$FFEF` -> `$00FE`),
/// incoming shots in slots `53..55`, and `flag $16` encounter suppression (`$523E8`).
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
  // `$523E8`: universal win `flag $16` calls `$511A8` and permanently suppresses encounters.
  if (options.won) {
    return {
      encounter:
        state.request !== 0 ||
        state.actors.some(a => a.slot >= 53 && a.slot <= 59 && a.state !== 0)
          ? clearEncounter(state)
          : state,
      zapped: false
    };
  }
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
    if (!space && a.slot >= 56 && (y | 0) <= 200) {
      y = 201;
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

  // `$524B8..$52544`: check active incoming shots (slots 53..55) against player `$40` box.
  let zapped = false;
  if (!space && !options.indoors) {
    actors = actors.map(a => {
      if (
        !zapped &&
        a.slot >= 53 &&
        a.slot <= 55 &&
        a.state > 0 &&
        a.bodyOffset === body &&
        withinAxisBox([a.x, a.y, a.z], eye, HOSTILE_HIT_BOX)
      ) {
        zapped = true;
        return { ...a, bodyOffset: 0, cell: 0, floor: 0, group: 0, state: 0 };
      }
      return a;
    });
  }

  let next = { ...state, actors, priorEye: space ? state.priorEye : eye };
  if (space || state.request === 0) {
    return { encounter: next, zapped };
  }
  if (state.request >= 32_768) {
    const programme = ~state.request & 65_535;
    if (programme !== 0 && programme !== 16 && programme !== 36) {
      throw new Error('Excluded encounter programme');
    }
    const passiveCount = state.pairBytes[programme]!;
    // `$52424`: when the passive half's count is 0 (e.g. `$6E60` for programme 16),
    // immediately advance to the hostile pair (`+2`), set permanent timer `$FFFF`,
    // and publish the hostile actor-list byte (`$FE` = 254).
    if (passiveCount === 0) {
      const hostileCount = state.pairBytes[programme + 2]!;
      const hostileType = state.pairBytes[programme + 3]!;
      return {
        encounter: {
          ...next,
          programme,
          request: hostileType,
          spawnBudget: (state.spawnBudget & 0xff_00) | hostileCount,
          timer: HOSTILE_PERMANENT_TIMER
        },
        zapped
      };
    }
    return {
      encounter: {
        ...next,
        programme,
        request: 1,
        spawnBudget: (state.spawnBudget & 0xff_00) | passiveCount,
        timer: 1000
      },
      zapped
    };
  }

  const hostile = isHostileRequest(state.request);
  // `$523FA`: negative timer (`$FFFF`) never decrements.
  const timer =
    state.timer === HOSTILE_PERMANENT_TIMER
      ? HOSTILE_PERMANENT_TIMER
      : Math.max(0, state.timer - 1);
  let budget = state.spawnBudget;
  const trajectories = [...state.trajectories];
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
    const key = `$${state.request.toString(16).toUpperCase().padStart(2, '0')}`;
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
    const spawning = a.state === 0;
    if (spawning) {
      budget--;
    }
    const pathRecord = hostile
      ? hostileSlots.get(a.slot)!
      : record(passivePaths[path], 'path');
    const records = list(pathRecord['records'], 'records');
    const cursor = trajectories[path] === 4 ? 0 : trajectories[path]!;
    const r = record(records[cursor], 'trajectory');
    trajectories[path] = cursor + 1;
    // When spawning a fresh hostile craft from an idle slot (x=0,y=0,z=0), place it
    // relative to the player's eye so it approaches from nearby on DION NORTH.
    const basePos: readonly [number, number, number] =
      hostile && spawning
        ? [
            (eye[0] + Number(r['x'])) >>> 0,
            Math.max(201, (eye[1] + Number(r['y'])) | 0) >>> 0,
            (eye[2] + Number(r['z'])) >>> 0
          ]
        : [a.x, a.y, a.z];
    const relative = [
      basePos[0] - relativeView[0] - forward[0]! + Number(r['x']),
      basePos[1] - relativeView[1] - forward[1]! + Number(r['y']),
      basePos[2] - relativeView[2] - forward[2]! + Number(r['z'])
    ];
    const increments = relative.map(v => -(v >> Number(r['shift'])) >>> 0);
    const nextX =
      (basePos[0] + (spawning ? 0 : eye[0] - state.priorEye[0])) >>> 0;
    const nextY =
      (basePos[1] + (spawning ? 0 : eye[1] - state.priorEye[1])) >>> 0;
    const nextZ =
      (basePos[2] + (spawning ? 0 : eye[2] - state.priorEye[2])) >>> 0;
    // `$522A4 -> $52448`: hostile trajectory records with `fire` (bit 7 of shift) fire an
    // incoming shot when the player is outdoors, uncloaked, and within `$3000` per axis.
    if (
      hostile &&
      r['fire'] === true &&
      !options.indoors &&
      !options.cloaked &&
      withinAxisBox([nextX, nextY, nextZ], eye, HOSTILE_FIRE_RANGE)
    ) {
      pendingShots.push({ position: [nextX, nextY, nextZ] });
    }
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

  // Allocate pending incoming shots in slots 53..55 (`$D4..$DC`, lifespan 32, aimed at eye).
  for (const shot of pendingShots) {
    const freeIndex = actors.findIndex(
      a => a.slot >= 53 && a.slot <= 55 && a.state === 0
    );
    if (freeIndex < 0) {
      break;
    }
    const target = actors[freeIndex]!;
    const dx = (shot.position[0] - eye[0]) | 0;
    const dy = (shot.position[1] - eye[1]) | 0;
    const dz = (shot.position[2] - eye[2]) | 0;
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
          : state.request,
      spawnBudget: budget,
      timer,
      trajectories
    },
    zapped
  };
};

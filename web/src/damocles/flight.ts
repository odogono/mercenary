import { defineComponent, s } from '@odgn/ecs/component';

import type { Catalogue } from '../catalogue/data.ts';
import {
  STICK_DOWN,
  STICK_LEFT,
  STICK_RIGHT,
  STICK_UP,
  launch,
  throttleDown,
  throttleForEntry,
  throttleNotchKey,
  throttleUp,
  type CraftProgram,
  type CraftState
} from '../craft/pass.ts';
import type { SpaceMemory, SpaceState } from '../craft/space.ts';
import type { Intent } from '../gameCore/index.ts';
import type { GameplayState } from '../session/gameplayWorld.ts';
import type { DamoclesPlayer } from './player.ts';
import type { DamoclesResidents } from './residents.ts';
import type { DamoclesWorld } from './sessionState.ts';
import type { Pose } from './world.ts';

/// The Mover's unsigned longs and latched sines travel as one immutable record.
/// On a Body only three words survive the last space pass, even after Leave.
export const flightState = defineComponent({
  id: 'flightState',
  schema: {
    craft: s.json<CraftState | false>(),
    navigation: s.json<SpaceMemory | SpaceState>(),
    passes: s.int(),
    ticks: s.int()
  }
});

const memory = ({ nearest, pitchRate, range }: SpaceMemory): SpaceMemory =>
  Object.freeze({ nearest, pitchRate, range });
export const initialFlight = (
  catalogue: Catalogue,
  saved?: SpaceMemory | null
) => {
  const boot = catalogue.craft?.boot;
  return {
    craft: false as const,
    navigation: memory(
      saved ?? {
        nearest: boot?.nearest.value ?? 0,
        pitchRate: boot?.pitchRate.value ?? 0xff_00_10_00,
        range: boot?.range.value ?? 0
      }
    ),
    passes: 0,
    ticks: 0
  };
};

const immutable = (craft: CraftState) =>
  Object.freeze({ ...craft, trig: Object.freeze({ ...craft.trig }) });

/// The joystick byte $79C2. Stick up is nose down.
export const stick = ({ pitch, turn }: Intent) =>
  (pitch < 0 ? STICK_UP : 0) |
  (pitch > 0 ? STICK_DOWN : 0) |
  (turn < 0 ? STICK_LEFT : 0) |
  (turn > 0 ? STICK_RIGHT : 0);

type Flight = ReturnType<DamoclesWorld['create']>['flightState'];

export class DamoclesFlight {
  constructor(
    private readonly state: GameplayState<DamoclesWorld>,
    private readonly row: Flight,
    private readonly player: DamoclesPlayer,
    private readonly program: CraftProgram | null,
    private readonly residents: DamoclesResidents
  ) {}

  get craft() {
    return this.state.access(() => this.row.craft || null);
  }
  get slot() {
    return this.residents.occupiedSlot;
  }
  get ticks() {
    return this.state.access(() => this.row.ticks);
  }
  get passes() {
    return this.state.access(() => this.row.passes);
  }
  get space() {
    return this.state.access(() => {
      const nav = this.row.navigation;
      return 'hold' in nav ? nav : null;
    });
  }
  get memory() {
    return this.state.access(() => memory(this.row.navigation));
  }
  get held(): 'unrecovered' | null {
    const entry = this.program?.slots[this.slot];
    return entry === undefined ||
      (entry.class !== 'flying' && entry.class !== 'wheeled')
      ? 'unrecovered'
      : null;
  }

  seat(craft: CraftState, ticks: number, space: SpaceState | null = null) {
    this.state.commit(() => {
      this.row.ticks = ticks;
      this.row.craft = immutable(craft);
      this.navigate(space);
    });
  }

  leave() {
    this.state.commit(() => {
      this.row.craft = false;
      this.row.ticks = 0;
      this.navigate(null);
    });
  }

  private navigate(space: SpaceState | null) {
    if (space !== null) {
      this.row.navigation = Object.freeze({ ...space });
    } else if (this.space !== null) {
      this.row.navigation = this.memory;
    }
  }

  move(craft: CraftState, pose: Pose, space: SpaceState | null = null) {
    this.state.commit(() => {
      this.row.craft = immutable(craft);
      this.navigate(space);
      this.player.move(pose);
    });
  }

  /// A partial pass advances only the clock. The last tick commits with the
  /// Mover result, after any emergency launch at the main-loop join.
  tick(period: number) {
    if (this.craft === null || this.held !== null) {
      return false;
    }
    const next = this.ticks + 1;
    if (next >= period) {
      return true;
    }
    this.state.commit(() => {
      this.row.ticks = next;
    });
    return false;
  }

  /// The Enhanced view counts passes across seat changes, but starts over on Load.
  finishPass(craft: CraftState, pose: Pose, space: SpaceState | null = null) {
    this.state.commit(() => {
      this.row.ticks = 0;
      this.row.passes += 1;
      this.move(craft, pose, space);
    });
  }

  launch() {
    const program = this.program;
    const craft = this.craft;
    if (program === null || craft === null || this.held !== null) {
      return 'ignored';
    }
    const result = launch(
      program,
      program.slots[this.slot]!,
      craft,
      this.space !== null
    );
    if (result.outcome === 'launched') {
      this.change(result.state);
    }
    return result.outcome;
  }

  private change(next: CraftState | undefined) {
    if (next === undefined) {
      return false;
    }
    this.state.commit(() => {
      this.row.craft = immutable(next);
    });
    return true;
  }

  /// $0556AA clears the launch swing only when the key changes the throttle.
  throttleKey(scancode: number) {
    const program = this.program;
    const craft = this.craft;
    if (program === null || craft === null) {
      return false;
    }
    const entry = program.throttleKeys.find(
      key => key.scancode === scancode
    )?.entry;
    if (entry === undefined) {
      return false;
    }
    const throttle = throttleForEntry(craft, entry, program.constants);
    return (
      throttle !== undefined &&
      this.change({ ...craft, swing: false, throttle })
    );
  }

  throttleNotch(direction: -1 | 1) {
    const craft = this.craft;
    if (this.program === null || craft === null) {
      return false;
    }
    const key = throttleNotchKey(this.program, craft, direction);
    return key !== undefined && this.throttleKey(key);
  }

  throttleScale(direction: -1 | 1) {
    const program = this.program;
    const craft = this.craft;
    if (program === null || craft === null) {
      return false;
    }
    return this.change(
      direction < 0 ? throttleDown(program, craft) : throttleUp(program, craft)
    );
  }
}

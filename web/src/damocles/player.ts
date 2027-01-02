import { defineComponent, s } from '@odgn/ecs/component';

import { freeLook, type Intent } from '../gameCore/index.ts';
import { walk, type WalkRules } from '../onFoot/index.ts';
import type { GameplayState } from '../session/gameplayWorld.ts';
import type { DamoclesSaveSnapshot } from './save.ts';
import type { DamoclesWorld } from './sessionState.ts';
import { inIslandFrame, type ErisSurface, type Pose } from './world.ts';

/// A Pose with its X and Z in the frame of the island nearest it (ADR 0095).
export const inFrame = (pose: Pose, surface: ErisSurface): Pose => {
  const position = inIslandFrame(pose.position, surface);
  return position === pose.position ? pose : { ...pose, position };
};

export const playerMotion = defineComponent({
  id: 'playerMotion',
  schema: {
    footTicks: s.int(),
    levelPitch: s.float(),
    look: s.float(),
    pose: s.json<Pose>(),
    /// `$5A647` remembers the previous clamp refusal for this session only.
    refused: s.boolean(),
    /// `$7B3A` is the saved run toggle. Controls fold it into the Intent.
    running: s.boolean()
  }
});

/// JSON values are stored by reference. Neither a restore caller nor a reader
/// of an earlier frame can change the World through the position.
const immutable = (pose: Pose): Pose =>
  Object.freeze({ ...pose, position: Object.freeze({ ...pose.position }) });
const same = (a: Pose, b: Pose) =>
  a === b ||
  (a.body === b.body &&
    Object.is(a.heading, b.heading) &&
    Object.is(a.pitch, b.pitch) &&
    Object.is(a.roll, b.roll) &&
    Object.is(a.position.x, b.position.x) &&
    Object.is(a.position.y, b.position.y) &&
    Object.is(a.position.z, b.position.z));

export const initialMotion = (
  pose: Pose,
  saved?: DamoclesSaveSnapshot<unknown>
) => ({
  footTicks: saved?.footTicks ?? 0,
  levelPitch: pose.pitch,
  look: 0,
  pose: immutable(pose),
  refused: false,
  running: saved?.running ?? false
});

type Motion = ReturnType<DamoclesWorld['create']>['playerMotion'];

/// One view on foot and aboard. The craft Mover supplies the seated view.
/// Free Look (ADR 0059) affects drawing and picking, never the saved pitch.
export class DamoclesPlayer {
  constructor(
    private readonly state: GameplayState<DamoclesWorld>,
    private readonly motion: Motion
  ) {}

  get pose() {
    return this.state.access(() => this.motion.pose);
  }
  get level() {
    return this.state.access(() =>
      this.motion.look === 0
        ? this.motion.pose
        : { ...this.motion.pose, pitch: this.motion.levelPitch }
    );
  }
  get running() {
    return this.state.access(() => this.motion.running);
  }
  get footTicks() {
    return this.state.access(() => this.motion.footTicks);
  }

  toggleRunning() {
    this.state.commit(() => {
      this.motion.running = !this.running;
    });
  }

  /// Body and Floor changes, seating and recentring discard the look offset.
  move(pose: Pose) {
    if (
      this.state.access(
        () => this.motion.look === 0 && same(this.motion.pose, pose)
      )
    ) {
      return;
    }
    this.state.commit(() => {
      this.motion.pose = immutable(pose);
      this.motion.look = 0;
    });
  }

  /// Doors see the proposed step before the region clamp (ADR 0049).
  approach(
    intent: Intent,
    seconds: number,
    rules: WalkRules,
    surface: ErisSurface
  ) {
    return inFrame(walk(this.pose, intent, seconds, rules), surface);
  }

  /// Commit the accepted position, view and contact edge together. The
  /// dispatcher plays the thud after the VBL work, once on entering contact
  /// (`$05958A`–`$0595B2`).
  step(pose: Pose, look: Intent['look'], seconds: number, refused: boolean) {
    const m = this.motion;
    const previous = this.state.access(() => m.refused);
    const priorLook = this.state.access(() => m.look);
    const thud = refused && !previous;
    const offset = freeLook(priorLook, look, seconds);
    if (same(this.pose, pose) && offset === priorLook && refused === previous) {
      return false;
    }
    this.state.commit(() => {
      let next = pose;
      if (offset !== priorLook) {
        if (priorLook === 0) {
          m.levelPitch = pose.pitch;
        }
        m.look = offset;
        next = { ...pose, pitch: m.levelPitch + offset };
      }
      if (!same(m.pose, next)) {
        m.pose = immutable(next);
      }
      if (previous !== refused) {
        m.refused = refused;
      }
    });
    return thud;
  }

  /// ADR 0054. The noise pointer advances only at the main-loop pass.
  tick(period: number) {
    const ticks = this.footTicks + 1;
    const pass = ticks >= period;
    this.state.commit(() => {
      this.motion.footTicks = pass ? 0 : ticks;
    });
    return pass;
  }
}

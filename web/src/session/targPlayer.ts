import {
  step,
  throttle,
  throttleStep,
  type EndgameRules,
  type FlightModel,
  type GameState,
  type Intent,
  type PlayerState
} from '../gameCore/index.ts';
import type { Containment } from '../navigation/index.ts';
import type { TargResidents } from './residents.ts';
import type { Entity, TargState } from './targWorld.ts';

/// The pose is one value, including the dynamics needed to continue it.
/// The World retains JSON by reference. Detach caller-owned positions too.
const pose = (player: PlayerState): PlayerState =>
  Object.freeze({ ...player, position: Object.freeze({ ...player.position }) });

/// The Mover can return a fresh pose even while stationary. Preserve
/// signed zeros just as the Save codec does.
const samePose = (a: PlayerState, b: PlayerState): boolean =>
  a === b ||
  (Object.is(a.position.x, b.position.x) &&
    Object.is(a.position.z, b.position.z) &&
    Object.is(a.position.y, b.position.y) &&
    Object.is(a.heading, b.heading) &&
    Object.is(a.pitch, b.pitch) &&
    Object.is(a.roll, b.roll) &&
    Object.is(a.speed, b.speed) &&
    Object.is(a.yawVelocity, b.yawVelocity));

/// Replace the whole component to clear an installed Mover on touchdown.
/// Block zero is distinct from using the occupied craft's own block.
const vehicle = ({ mode, mover, poweramp, throttle }: GameState) => ({
  mode,
  ...(mover === undefined ? {} : { mover }),
  poweramp,
  throttle
});

/// The session entity carries the player independently of any occupied craft.
/// The Mover and presentation share one immutable view until the next commit.
export class TargPlayer {
  private readonly motion: Entity['playerMotion'];
  private projected: GameState;

  constructor(
    private readonly state: TargState,
    private readonly residents: TargResidents,
    game: GameState
  ) {
    state.session.vehicle = vehicle(game);
    state.session.playerMotion = {
      player: pose(game.player),
      stepInterlock: game.stepInterlock,
      transitionCooldown: game.transitionCooldown,
      wallContact: game.wallContact,
      wallContactLatch: game.wallContactLatch
    };
    state.world.flush();
    this.motion = state.session.playerMotion;
    this.projected = this.project(game);
  }

  get game(): GameState {
    return this.projected;
  }

  private project(next: GameState): GameState {
    const controls = this.state.session.vehicle;
    const motion = this.motion;
    return Object.freeze({
      ...next,
      craft: this.residents.boarded,
      mode: controls.mode,
      mover: controls.mover ?? undefined,
      player: motion.player,
      poweramp: controls.poweramp,
      stepInterlock: motion.stepInterlock,
      throttle: controls.throttle,
      transitionCooldown: motion.transitionCooldown,
      wallContact: motion.wallContact,
      wallContactLatch: motion.wallContactLatch
    });
  }

  /// Boarding, ejection and hostile hits can change Residents and flight together.
  /// Publish only after the outer savepoint has flushed successfully.
  publish(next: GameState, changeResidents?: () => void): void {
    if (this.state.isWriting) {
      throw new Error('Player publication requires the outermost savepoint');
    }
    const before = this.projected;
    const moved = !samePose(next.player, before.player);
    const walking =
      !Object.is(next.stepInterlock, before.stepInterlock) ||
      !Object.is(next.transitionCooldown, before.transitionCooldown) ||
      !Object.is(next.wallContact, before.wallContact) ||
      !Object.is(next.wallContactLatch, before.wallContactLatch);
    const vehicleChanged =
      next.mode !== before.mode ||
      !Object.is(next.mover, before.mover) ||
      next.poweramp !== before.poweramp ||
      !Object.is(next.throttle, before.throttle);
    if (!moved && !walking && !vehicleChanged && !changeResidents) {
      this.projected = Object.freeze({
        ...next,
        craft: before.craft,
        player: before.player
      });
      return;
    }
    this.projected = this.state.commit(() => {
      changeResidents?.();
      const motion = this.motion;
      if (moved) {
        motion.player = pose(next.player);
      }
      if (walking) {
        motion.stepInterlock = next.stepInterlock;
        motion.transitionCooldown = next.transitionCooldown;
        motion.wallContact = next.wallContact;
        motion.wallContactLatch = next.wallContactLatch;
      }
      if (vehicleChanged) {
        this.state.session.vehicle = vehicle(next);
      }
      return this.project(next);
    });
  }

  selectNotch(notch: number, flight: FlightModel | undefined): void {
    if (flight && this.game.craft !== undefined) {
      this.publish(throttle(this.game, notch, flight.rules));
    }
  }

  stepThrottle(delta: number, flight: FlightModel | undefined): void {
    if (flight && this.game.craft !== undefined) {
      this.publish(throttleStep(this.game, delta, flight.rules));
    }
  }

  shutThrottle(): void {
    if (this.game.craft !== undefined) {
      this.publish({ ...this.game, throttle: 0 });
    }
  }

  throttleNotch(flight: FlightModel | undefined): number {
    const notches = flight?.rules.throttleNotches;
    if (notches === undefined) {
      return 0;
    }
    return (
      notches.findIndex(notch => Math.abs(notch - this.game.throttle) < 0.5) + 1
    );
  }

  /// The Reference Build reads the carried flag each frame. Dropping the
  /// poweramp in flight changes both throttle and ceiling on the next Step.
  private withPoweramp(slot: number | undefined): GameState {
    if (slot === undefined) {
      return this.game;
    }
    const poweramp = this.residents.carries(slot);
    return poweramp === this.game.poweramp
      ? this.game
      : { ...this.game, poweramp };
  }

  /// A journey can suspend the Mover while the carried flag still changes.
  refreshPoweramp(slot: number | undefined): void {
    const next = this.withPoweramp(slot);
    if (next !== this.game) {
      this.publish(next);
    }
  }

  advance(
    input: Intent,
    seconds: number,
    flight: FlightModel,
    walls: Containment | undefined,
    endgame: EndgameRules | undefined,
    powerampSlot: number | undefined
  ): void {
    // A mirrored world mirrors a sidestep as it does a turn.
    const steered = this.game.worldFlipped
      ? { ...input, strafe: -input.strafe, turn: -input.turn }
      : input;
    const game = this.withPoweramp(powerampSlot);
    this.publish(step(game, steered, seconds, flight, walls, endgame));
  }
}

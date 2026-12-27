import {
  leave,
  step,
  throttle,
  throttleStep,
  type EndgameRules,
  type FlightModel,
  type GameState,
  type Intent,
  type PlayerState
} from '../gameCore/index.ts';
import { SURFACE_ROOM } from '../interaction/index.ts';
import type { Containment } from '../navigation/index.ts';
import { locationFromHost } from '../world/index.ts';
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
const vehicle = ({
  colonyCraftFlag,
  mode,
  mover,
  poweramp,
  throttle,
  touchdown
}: GameState) => ({
  colonyCraftFlag,
  mode,
  ...(mover === undefined ? {} : { mover }),
  poweramp,
  throttle,
  ...(touchdown === undefined ? {} : { touchdown })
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
      colonyCraftFlag: controls.colonyCraftFlag,
      craft: this.residents.boarded,
      mode: controls.mode,
      mover: controls.mover ?? undefined,
      player: motion.player,
      poweramp: controls.poweramp,
      stepInterlock: motion.stepInterlock,
      throttle: controls.throttle,
      touchdown: controls.touchdown ?? undefined,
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
      !Object.is(next.colonyCraftFlag, before.colonyCraftFlag) ||
      next.touchdown !== before.touchdown ||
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

  /// Leaves a boarded craft where the player stands, as stepping out or
  /// crashing does: the craft stays put and the player goes on foot beside it.
  private park(slot: number, game: GameState): void {
    const position = game.player.position;
    // On the Colony Craft deck the player's low altitude byte is eye height,
    // not part of the surface under the parked craft. Clear it as the Reference
    // Build does at `$993E-$994A`; ordinary leaving retains the accepted Golden
    // Trace's full position.
    const at = {
      x: position.x,
      y:
        game.colonyCraftFlag !== 0
          ? Math.floor(position.y / 0x1_00) * 0x1_00
          : position.y,
      z: position.z
    };
    // Left where the player stands: in the current Room when underground,
    // on the surface otherwise. The recovered route boards craft 7 in room 5
    // and must be able to step out without teleporting it away.
    const location = locationFromHost(game.room ?? SURFACE_ROOM);
    this.residents.park(
      slot,
      location.kind === 'room'
        ? {
            at,
            heading: game.player.heading,
            id: location.id,
            kind: 'room'
          }
        : { at, heading: game.player.heading, kind: 'surface' }
    );
  }

  /// Park at the craft's final pose before Leave changes the player's height.
  /// A walker tumbling off the deck has no craft to park.
  private disembark(game: GameState, flight: FlightModel): void {
    const slot = game.craft;
    this.publish(
      leave(game, flight),
      slot === undefined ? undefined : () => this.park(slot, game)
    );
  }

  leaveCraft(flight: FlightModel): number | undefined {
    const slot = this.game.craft;
    if (slot === undefined || this.game.mode !== 'grounded') {
      return undefined;
    }
    this.disembark(this.game, flight);
    return slot;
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
    const next = step(game, steered, seconds, flight, walls, endgame);
    if (next.touchdown === 'crashed') {
      this.disembark(next, flight);
    } else {
      this.publish(next);
    }
  }
}

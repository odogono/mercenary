import {
  step,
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
    const motion = this.motion;
    return Object.freeze({
      ...next,
      craft: this.residents.boarded,
      player: motion.player,
      stepInterlock: motion.stepInterlock,
      transitionCooldown: motion.transitionCooldown,
      wallContact: motion.wallContact,
      wallContactLatch: motion.wallContactLatch
    });
  }

  /// Boarding and ejection change placement, Occupancy and pose together.
  /// Publish only after the outer savepoint has flushed successfully.
  publish(next: GameState, changeOccupancy?: () => void): void {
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
    if (!moved && !walking && !changeOccupancy) {
      this.projected = Object.freeze({
        ...next,
        craft: before.craft,
        player: before.player
      });
      return;
    }
    this.projected = this.state.commit(() => {
      changeOccupancy?.();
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
      return this.project(next);
    });
  }

  advance(
    input: Intent,
    seconds: number,
    flight: FlightModel,
    walls: Containment | undefined,
    endgame: EndgameRules | undefined
  ): void {
    // A mirrored world mirrors a sidestep as it does a turn.
    const steered = this.game.worldFlipped
      ? { ...input, strafe: -input.strafe, turn: -input.turn }
      : input;
    this.publish(step(this.game, steered, seconds, flight, walls, endgame));
  }
}

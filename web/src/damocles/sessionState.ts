import { createWorld } from '@odgn/ecs/world';

import type { Catalogue } from '../catalogue/data.ts';
import type { CraftProgram } from '../craft/pass.ts';
import { carriedStack, type GameplayState } from '../session/gameplayWorld.ts';
import { DamoclesFlight, flightState, initialFlight } from './flight.ts';
import { DamoclesPlayer, initialMotion, playerMotion } from './player.ts';
import {
  DamoclesResidents,
  prepareResidents,
  residentComponents
} from './residents.ts';
import type { DamoclesSaveSnapshot } from './save.ts';
import type { Pose } from './world.ts';

export const openDamoclesWorld = () =>
  createWorld([...residentComponents, playerMotion, flightState, carriedStack]);
export type DamoclesWorld = Awaited<ReturnType<typeof openDamoclesWorld>>;

/// Resolve Resident references before creating the shared session entity.
export class DamoclesState {
  readonly residents: DamoclesResidents;
  readonly player: DamoclesPlayer;
  readonly flight: DamoclesFlight;

  constructor(
    state: GameplayState<DamoclesWorld>,
    catalogue: Catalogue,
    opening: Pose,
    program: CraftProgram | null,
    saved?: DamoclesSaveSnapshot<unknown>,
    order?: 'reverse'
  ) {
    const { components, index } = prepareResidents(
      state,
      catalogue,
      saved,
      order
    );
    const session = state.world.create({
      ...components,
      flightState: initialFlight(catalogue, saved?.spaceMemory),
      playerMotion: initialMotion(opening, saved)
    });
    state.world.flush();
    this.residents = new DamoclesResidents(state, catalogue, index, session);
    this.player = new DamoclesPlayer(state, session.playerMotion);
    this.flight = new DamoclesFlight(
      state,
      session.flightState,
      this.player,
      program,
      this.residents
    );
  }
}

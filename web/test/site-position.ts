import type { GameplaySession } from '../src/session/index.ts';

const CELL = 0x1_00_00;

export const cellPosition = (cell: number, altitude = 0) => ({
  x: (cell & 0x0f) * CELL + 0x70_00,
  y: altitude,
  z: (cell >> 4) * CELL + 0x70_00
});

export const positionOverCell = (
  session: GameplaySession,
  cell: number
): void => {
  const position = cellPosition(cell, 0);
  session.game = {
    ...session.game,
    player: {
      ...session.game.player,
      heading: Math.PI,
      pitch: 0,
      position,
      roll: 0,
      speed: 0,
      yawVelocity: 0
    }
  };
};

/// Named capabilities for Dion. The Gameplay Session owns the account, flag
/// bytes, registration card, inventory, vehicles and encounter requests.
import {
  bool,
  nothing,
  num,
  shape,
  text,
  type TsCore
} from '@northtalk/ts/lean';

import { turns } from './scripts.ts';

export interface DionWorld {
  changePoll(delta: number): void;
  click(): void;
  closeBilOffice(): void;
  credit(amount: number): void;
  detainBil(): void;
  dropCandidacy(): void;
  emptyAccount(): void;
  encounter(patrol: string): void;
  has(fact: string): boolean;
  held(item: string): boolean;
  issueKey(): void;
  mark(fact: string): void;
  pay(amount: number): boolean;
  playerName(): string;
  rating(): number;
  replaceBil(): void;
  revealBil(): void;
  unlockCell(): void;
}

const action = (run: () => void) => ({
  cost: { fuel: 1 },
  do: () => {
    run();
    return nothing;
  },
  mode: 'immediate' as const
});
const named = (run: (value: string) => void) => ({
  args: [shape.text] as const,
  cost: { fuel: 1 },
  do: (_: unknown, value: string) => {
    run(value);
    return nothing;
  },
  mode: 'immediate' as const
});
export const grants = (
  core: TsCore,
  turnDriver: (selector: number) => void,
  session: DionWorld
) => {
  const world = core.defineCapability('world', {
    bilRating: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => num(100 - session.rating()),
      mode: 'immediate',
      result: shape.number
    },
    click: action(() => session.click()),
    closeBilOffice: action(() => session.closeBilOffice()),
    credit: {
      args: [shape.number],
      cost: { fuel: 1 },
      do: (_, amount) => {
        session.credit(Number(amount.toBigInt()));
        return nothing;
      },
      mode: 'immediate'
    },
    detainBil: action(() => session.detainBil()),
    dropCandidacy: action(() => session.dropCandidacy()),
    emptyAccount: action(() => session.emptyAccount()),
    encounter: named(patrol => session.encounter(patrol)),
    gain: {
      args: [shape.number],
      cost: { fuel: 1 },
      do: (_, amount) => {
        session.changePoll(Number(amount.toBigInt()));
        return nothing;
      },
      mode: 'immediate'
    },
    has: {
      args: [shape.text],
      ask: 'for',
      cost: { fuel: 1 },
      do: (_, fact) => bool(session.has(fact)),
      mode: 'immediate',
      result: shape.bool
    },
    held: {
      args: [shape.text],
      ask: 'for',
      cost: { fuel: 1 },
      do: (_, name) => bool(session.held(name)),
      mode: 'immediate',
      result: shape.bool
    },
    issueKey: action(() => session.issueKey()),
    lose: {
      args: [shape.number],
      cost: { fuel: 1 },
      do: (_, amount) => {
        session.changePoll(-Number(amount.toBigInt()));
        return nothing;
      },
      mode: 'immediate'
    },
    mark: named(fact => session.mark(fact)),
    pay: {
      args: [shape.number],
      ask: 'for',
      cost: { fuel: 1 },
      do: (_, amount) => bool(session.pay(Number(amount.toBigInt()))),
      mode: 'immediate',
      result: shape.bool
    },
    playerName: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => text(session.playerName()),
      mode: 'immediate',
      result: shape.text
    },
    rating: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => num(session.rating()),
      mode: 'immediate',
      result: shape.number
    },
    replaceBil: action(() => session.replaceBil()),
    revealBil: action(() => session.revealBil()),
    turnDriver: named(name => {
      const selector = turns.get(name);
      if (selector === undefined) {
        throw new Error(`Unknown driver head turn ${name}`);
      }
      turnDriver(selector);
    }),
    unlockCell: action(() => session.unlockCell())
  });
  return { world: world.grant('all', undefined) };
};

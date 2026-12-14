/// Targ's NorthTalk vocabulary, World Port, Surface Region owners and sound.
/// The shared TalkHost owns the Group and the dialogue queue.
import {
  bool,
  defineObjectKind,
  nothing,
  num,
  shape,
  text,
  type Decimal,
  type Message,
  type TsCore,
  type Value
} from '@northtalk/ts/lean';

import type { BensonChannel } from '../benson/channel.ts';
import type { BensonEffect } from '../benson/effect.ts';
import type { WorldEvent } from '../session/worldEvents.ts';
import { SURFACE, room, type Location } from '../world/index.ts';
import { TalkHost, type TalkScript } from './host.ts';
import {
  locationName,
  objectName,
  objectSlot,
  roomId,
  siteName
} from './names.ts';
import type { ReactionLimits } from './reactionBudget.ts';
import type { TalkSaveSnapshot } from './save.ts';
import type { WorldPort } from './worldPort.ts';

/// One Targ Talk Script, and the Benson Scripts it replaces.
export interface TargTalkScript extends TalkScript {
  readonly replaces: readonly number[];
}

export interface TargTalkHostOptions {
  /// The next random byte; the World Port's by default.
  readonly random?: () => number;
  readonly reactionLimits?: ReactionLimits;
  /// The world's Surface Regions, each with the Talk Script that answers for
  /// it (ADR 0084).
  readonly regions?: readonly RegionScript[];
}

/// A Surface Region and the Talk Script its placement names.
export interface RegionScript {
  readonly name: string;
  readonly script: string;
}

/// The Site cell of the author's advert.
const ADVERT_BLOCK = 50;
const whole = (value: Decimal): number => Number(value.toBigInt());

/// A Surface Region as a Host Object, the `me` of the Talk Script that answers
/// for it. Its id is that script's name, not the region's, so a Save still
/// finds it after the region is renamed.
const SURFACE_REGION = defineObjectKind<string>({
  name: 'surface region',
  props: {}
});

/// An operation done for its effect, answering nothing.
const done = (act: () => void): Value => {
  act();
  return nothing;
};

/// The Location a Talk Script names: `surface`, or a Room.
const locationNamed = (name: string): Location => {
  const id = roomId(name);
  return id === 0 ? SURFACE : room(id);
};

/// A World Event as Talk Scripts hear it: a message naming its subjects.
const message = (event: Exclude<WorldEvent, { region: string }>): Message => {
  switch (event.kind) {
    case 'entered':
      return { args: [text(locationName(event.location))], name: 'entered' };
    case 'boarded':
    case 'left':
      return { args: [text(objectName(event.craft))], name: event.kind };
    case 'took':
    case 'dropped':
    case 'struck':
      return { args: [text(objectName(event.object))], name: event.kind };
    case 'destroyed':
      return {
        args: [
          text(siteName(event.site)),
          text(event.faction),
          bool(event.reacting)
        ],
        name: 'destroyed:by:reacting:'
      };
    case 'gratitude':
      return { args: [text(event.faction)], name: 'gratitude' };
    case 'hit':
      return { args: [bool(event.aboard)], name: 'hit' };
  }
};

export class TargTalkHost extends TalkHost<WorldEvent> {
  readonly replaces: ReadonlySet<number>;
  private readonly effects: BensonEffect[];

  /// Loads the Talk Scripts, or restores them from a save.
  constructor(
    scripts: readonly TargTalkScript[],
    benson: BensonChannel,
    world: WorldPort,
    options: TargTalkHostOptions = {},
    saved?: TalkSaveSnapshot
  ) {
    const effects: BensonEffect[] = [];
    const regions = new Map(
      (options.regions ?? []).map(region => [region.name, region.script])
    );
    const owners = new Set(regions.values());
    super(
      {
        name: 'targ',
        // Keep the library identity used by the scripts and existing Saves.
        dialogueName: 'benson',
        // In Phase 1, Benson's own messages can still interrupt a prompt.
        display: benson,
        scripts,
        ...(options.reactionLimits === undefined
          ? {}
          : { reactionLimits: options.reactionLimits }),
        deliver(group, event) {
          if (!('region' in event)) {
            group.broadcast(message(event));
            return;
          }
          const script = regions.get(event.region);
          if (script === undefined) {
            return;
          }
          const to = group.objectById(SURFACE_REGION.name, script);
          if (to !== undefined) {
            group.deliver(
              to,
              'object' in event
                ? { args: [text(objectName(event.object))], name: event.kind }
                : { name: event.kind }
            );
          }
        },
        grants: core =>
          targGrants(
            core,
            world,
            benson,
            effects,
            options.random ?? (() => world.random())
          ),
        objects: {
          owner(group, script) {
            if (!owners.has(script)) {
              return undefined;
            }
            return (
              group.objectById(SURFACE_REGION.name, script) ??
              group.object(SURFACE_REGION, script, script)
            );
          },
          resolve: (kind, id) =>
            kind === SURFACE_REGION.name ? { native: id } : undefined
        }
      },
      saved
    );
    this.effects = effects;
    this.replaces = new Set(scripts.flatMap(script => script.replaces));
  }

  takeEffects(): BensonEffect[] {
    return this.effects.splice(0);
  }
}

const targGrants = (
  core: TsCore,
  world: WorldPort,
  benson: BensonChannel,
  effects: BensonEffect[],
  random: () => number
) => {
  const worldCapability = core.defineCapability('world', {
    advertIntact: {
      ask: 'for',
      cost: { fuel: 1 },
      description: "Whether the author's advert on block 50 still stands.",
      do: () => bool(!world.destroyed(ADVERT_BLOCK)),
      mode: 'immediate',
      result: shape.bool
    },
    arm: {
      args: [shape.text],
      cost: { fuel: 1 },
      description: 'Makes boarding or taking the object start its Talk.',
      do: (_call, item) => done(() => world.arm(objectSlot(item))),
      mode: 'immediate'
    },
    armed: {
      args: [shape.text],
      ask: 'for',
      cost: { fuel: 1 },
      description: 'Whether boarding or taking the object starts its Talk.',
      do: (_call, item) => bool(world.armed(objectSlot(item))),
      mode: 'immediate',
      result: shape.bool
    },
    boarded: {
      ask: 'for',
      cost: { fuel: 1 },
      description: 'The craft the player is in, or nothing on foot.',
      do: () => {
        const craft = world.boarded();
        return craft === undefined ? nothing : text(objectName(craft));
      },
      mode: 'immediate',
      result: shape.optional(shape.text)
    },
    carries: {
      args: [shape.text],
      ask: 'for',
      cost: { fuel: 1 },
      do: (_call, item) => bool(world.carries(objectSlot(item))),
      mode: 'immediate',
      result: shape.bool
    },
    credits: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => num(world.credits()),
      mode: 'immediate',
      result: shape.number
    },
    disarm: {
      args: [shape.text],
      cost: { fuel: 1 },
      description:
        "Takes the Talk away from the object, as the Dart's sale does: boarding it starts nothing more.",
      do: (_call, item) => done(() => world.disarm(objectSlot(item))),
      mode: 'immediate'
    },
    escape: {
      cost: { fuel: 1 },
      description: 'Accepts the Escape: the Ending begins.',
      do: () => done(() => world.escape()),
      mode: 'immediate'
    },
    fix: {
      args: [shape.text],
      cost: { fuel: 1 },
      description: 'Fixes the object where it lies.',
      do: (_call, item) => done(() => world.fix(objectSlot(item))),
      mode: 'immediate'
    },
    fixed: {
      args: [shape.text],
      ask: 'for',
      cost: { fuel: 1 },
      description: 'Whether the object is fixed where it lies.',
      do: (_call, item) => bool(world.fixed(objectSlot(item))),
      mode: 'immediate',
      result: shape.bool
    },
    here: {
      ask: 'for',
      cost: { fuel: 1 },
      description: 'The name of the Room the player is in.',
      do: () => text(locationName(world.here())),
      mode: 'immediate',
      result: shape.text
    },
    lies: {
      args: [shape.text],
      ask: 'for',
      cost: { fuel: 1 },
      description:
        'The name of the Room the object lies in, or nothing while carried or gone.',
      do: (_call, item) => {
        const where = world.lies(objectSlot(item));
        return where === undefined ? nothing : text(locationName(where));
      },
      mode: 'immediate',
      result: shape.optional(shape.text)
    },
    move: {
      args: [shape.text, shape.text],
      cost: { fuel: 1 },
      description: 'Moves a loose object to the named Room.',
      do: (_call, item, destination) =>
        done(() => world.move(objectSlot(item), locationNamed(destination))),
      mode: 'immediate'
    },
    pay: {
      args: [shape.number],
      cost: { fuel: 1 },
      description: 'Adds to the credits.',
      do: (_call, amount) => done(() => world.pay(whole(amount))),
      mode: 'immediate'
    },
    roll: {
      args: [shape.number],
      cost: { fuel: 1 },
      description: 'A random whole number from 1 to the given count.',
      do: (_call, count) => num((random() % whole(count)) + 1),
      mode: 'immediate',
      result: shape.number
    },
    sendAttacker: {
      cost: { fuel: 1 },
      description: 'Sends a hostile ship after the player.',
      do: () => done(() => world.sendAttacker()),
      mode: 'immediate'
    },
    sendShip: {
      cost: { fuel: 1 },
      description: 'Starts the Ship Delivery: the hired ship lands at 8-8.',
      do: () => done(() => world.sendShip()),
      mode: 'immediate'
    },
    setMessageWait: {
      args: [shape.number],
      cost: { fuel: 1 },
      description:
        "The Benson Display's silent wait between bursts, in milliseconds, for the messages that follow.",
      do: (_call, ms) =>
        done(() => {
          benson.messageWaitSeconds = whole(ms) / 1000;
        }),
      mode: 'immediate'
    },
    spend: {
      args: [shape.number],
      cost: { fuel: 1 },
      do: (_call, amount) => done(() => world.spend(whole(amount))),
      mode: 'immediate'
    }
  });

  const sound = core.defineCapability('sound', {
    silence: {
      args: [shape.text],
      cost: { fuel: 1 },
      description: 'Silences a voice, as a Benson Script writes 0 to it.',
      fire: (_call, voice) => {
        effects.push({
          sound: { symbol: `${voice}.control`, value: 0 }
        });
      },
      mode: 'fire-and-forget'
    }
  });

  return {
    sound: sound.grant('all', undefined),
    world: worldCapability.grant('all', undefined)
  };
};

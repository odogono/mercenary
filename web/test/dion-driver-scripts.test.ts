import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { taxiKey } from '../src/dion/buses.ts';
import { SessionNarrative } from '../src/dion/talk/engine.ts';
import {
  DION_TALK_SCRIPTS,
  DionTalk,
  type DionTalkSnapshot
} from '../src/dion/talk/host.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  TourcraftNarrative,
  tourcraftNarrativeContent
} from './dion-original/tourcraftNarrative.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1262: at a Taxi's Start, `$4DBF4` looks the taxi's key, origin and destination up in the
/// narrative records and requests the first available Driver Script
/// (docs/research/mercenary-iii-services-census.md). CHALDEA's robot drivers chatter on a
/// timed ring while the player stays aboard (opcode `$2B`).

const promoted = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);
const content = tourcraftNarrativeContent(promoted);
/// METIS's taxi key, read from its group's exported list like every other (#1263).
const METIS_TAXI_KEY = taxiKey(promoted, 3, 16);

const TOLOSA_KEY = 0x12;
const VESTA_SLOT_17_KEY = 0x06;
const VESTA_SLOT_16_KEY = 0x0a;
const CHALDEA_KEY = 0x1e;

/// A narrative as a New Game seeds it, idle, with flag 10 (election registration) as given.
const narrative = (
  { aboard = () => true, registered = false } = {} as {
    aboard?: () => boolean;
    registered?: boolean;
  }
) => {
  const vm = new TourcraftNarrative(
    content,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    promoted.scriptAvailabilitySeed,
    undefined,
    undefined,
    aboard
  );
  run(vm, 900);
  expect(vm.state.flags[6]).toBe(false);
  const flags = [...vm.state.flags];
  flags[10] = registered;
  vm.state = { ...vm.state, flags };
  return vm;
};

/// Run `count` frames of eleven ticks each, returning the texts the message bar was asked
/// for, the blank between lines left out.
const run = (vm: TourcraftNarrative, count: number): string[] => {
  const texts: string[] = [];
  for (let frame = 0; frame < count; frame++) {
    for (let tick = 0; tick < 11; tick++) {
      vm.tick();
    }
    vm.top(0);
    const serial = vm.state.message.serial;
    vm.frame();
    if (vm.state.message.serial !== serial && vm.state.message.text.trim()) {
      texts.push(vm.state.message.text);
    }
  }
  return texts;
};

/// The scripts a Start asks the narrative to run.
const startsOf = (
  vm: TourcraftNarrative,
  key: number,
  origin: number,
  destination: number
): number[] => {
  const started: number[] = [];
  const start = vm.start.bind(vm);
  vm.start = (id: number) => {
    started.push(id);
    return start(id);
  };
  vm.startDriverScript(promoted.driverScripts, key, origin, destination);
  vm.start = start;
  return started;
};

const availability = (vm: TourcraftNarrative, id: number) =>
  new Map(vm.state.availabilityBytes).get(id);

describe('the Driver Script records', () => {
  test("are exported for every key Dion's taxis carry, METIS's among them", () => {
    const keys = new Set(promoted.driverScripts.map(r => r.key));
    expect([...keys].sort((a, b) => a - b)).toEqual([
      0x06, 0x0a, 0x0e, 0x12, 0x16, 0x1a, 0x1e, 0x42
    ]);
    // TOLOSA's two records (`$41934..$4193C`), origin and destination un-swapped.
    expect(promoted.driverScripts.filter(r => r.key === TOLOSA_KEY)).toEqual([
      { destination: 0x12, key: TOLOSA_KEY, origin: 0x01, script: 0x35 },
      { destination: 0, key: TOLOSA_KEY, origin: 0, script: 0x43 }
    ]);
    // Every record's script has an entry and an availability byte.
    for (const { script } of promoted.driverScripts) {
      expect(content.scripts.entries.has(script)).toBe(true);
      expect(availability(narrative(), script)).toBeDefined();
    }
  });
});

describe('TOLOSA', () => {
  test('the first trip to P C BIL HQ BUILDING plays $35 once; later trips play $43', () => {
    const vm = narrative();
    expect(availability(vm, 0x35)).toBe(0x80);
    expect(startsOf(vm, TOLOSA_KEY, 0x01, 0x12)).toEqual([0x35]);
    expect(run(vm, 600).at(-1)).toBe('DO PLEASE GO STRAIGHT INTO RECEPTION');
    expect(vm.state.flags[6]).toBe(false);
    expect(availability(vm, 0x35)).toBe(0);
    for (const [origin, destination] of [
      [0x01, 0x12],
      [0x12, 0x01]
    ] as const) {
      expect(startsOf(vm, TOLOSA_KEY, origin, destination)).toEqual([0x43]);
      expect(run(vm, 600)[0]).toBe('HELLO AGAIN MERCENARY');
      expect(availability(vm, 0x43)).toBe(0xc0);
    }
  });
});

const comparison = (
  turn: (selector: number) => void,
  snapshot?: DionTalkSnapshot
) =>
  new DionTalk(
    promoted,
    turn,
    snapshot,
    new SessionNarrative(promoted.legacy).worldPort()
  );
const restoreTalk = (
  talk: DionTalk,
  turnDriver: (selector: number) => void = () => {}
) => {
  const encoded = JSON.stringify(talk.captureSaveSnapshot());
  return comparison(turnDriver, JSON.parse(encoded));
};

const cadence = content.presentation.ticksPerFrame.value;
const drive = (talk: DionTalk, count: number): string[] => {
  const lines: string[] = [];
  for (let i = 0; i < count; i++) {
    const serial = talk.message.serial;
    for (let tick = 0; tick < cadence; tick++) {
      talk.tick();
    }
    talk.frame();
    if (talk.message.serial !== serial) {
      lines.push(talk.message.text);
    }
  }
  return lines;
};

test('a document row cannot split a report between the last scroll tick and the next frame', () => {
  const talk = comparison(() => {});
  talk.deliver({ kind: 'story', topic: 'Dooberry' });
  expect(talk.message.text).toContain('CHIEF CLERK');
  for (let i = 0; i < 300 && talk.message.busy; i++) {
    talk.tick();
  }
  expect(talk.message.busy).toBe(false);
  for (const current of [talk, restoreTalk(talk)]) {
    expect(current.present('DOCUMENT ROW', 200, false)).toBe(false);
    current.frame();
    expect(current.message.text).toBe(
      'WE ONLY HEARD THIS MORNING OF YOUR PRESENCE'
    );
  }
});

describe('TOLOSA Talk Script', () => {
  const outbound = {
    destination: 0x12,
    key: TOLOSA_KEY,
    kind: 'taxiStarted',
    origin: 1
  } as const;
  const inbound = { ...outbound, destination: 1, origin: 0x12 };
  test('covers exactly the TOLOSA entries from the promoted Driver Script records', () => {
    const entries = promoted.driverScripts
      .filter(r => r.key === TOLOSA_KEY)
      .map(r => r.script);
    expect(DION_TALK_SCRIPTS.find(s => s.name === 'tolosa')?.replaces).toEqual(
      entries
    );
  });

  test('matches every message frame, clear and head turn on the first, repeat and reverse rides', () => {
    const vm = narrative();
    let selector = 0;
    const talk = comparison(turn => {
      selector = turn;
    });
    // Start with the same idle bar, without replaying the opening in NorthTalk.
    vm.state = { ...vm.state, message: talk.message };
    for (const ride of [outbound, outbound, inbound]) {
      vm.startDriverScript(
        promoted.driverScripts,
        ride.key,
        ride.origin,
        ride.destination
      );
      talk.deliver(ride);
      for (let f = 0; f < 270; f++) {
        run(vm, 1);
        drive(talk, 1);
        expect(talk.message).toEqual(vm.state.message);
        expect(talk.speaking).toBe(
          vm.state.message.busy && Boolean(vm.state.flags[13])
        );
        expect(selector).toBe(vm.state.cabin);
        if (selector !== 0) {
          expect(content.service.headTurns.has(selector)).toBe(true);
          vm.state = { ...vm.state, cabin: 0 };
          selector = 0;
        }
      }
      talk.deliver({ kind: 'left' });
    }
  });

  test('restores the delay, scroll, end of hold between frames and one-time welcome', () => {
    const expectedTurns: number[] = [];
    const resumedTurns: number[] = [];
    const recordTurn = (selector: number) => resumedTurns.push(selector);
    const uninterrupted = comparison(selector => expectedTurns.push(selector));
    uninterrupted.deliver(outbound);
    let resumed = restoreTalk(uninterrupted, recordTurn);
    let uninterruptedTicks = 0;
    // At 201 ticks the hold ends, before the next eleven-tick frame releases the bar.
    for (const ticks of [
      35,
      15 * cadence + 12,
      15 * cadence + 201,
      108 * cadence
    ]) {
      while (uninterruptedTicks < ticks) {
        uninterrupted.tick();
        resumed.tick();
        uninterruptedTicks++;
        if (uninterruptedTicks % cadence === 0) {
          uninterrupted.frame();
          resumed.frame();
          expect(resumedTurns).toEqual(expectedTurns);
          expect(resumed.message).toEqual(uninterrupted.message);
        }
      }
      resumed = restoreTalk(resumed, recordTurn);
      expect(resumed.message).toEqual(uninterrupted.message);
    }
    for (let frame = 0; frame < 170; frame++) {
      expect(drive(resumed, 1)).toEqual(drive(uninterrupted, 1));
      expect(resumedTurns).toEqual(expectedTurns);
    }
    const next = restoreTalk(resumed);
    next.deliver(outbound);
    expect(drive(next, 30)).toEqual(['HELLO AGAIN MERCENARY']);
  });

  test('refuses a started line paired with an idle bar', () => {
    const talk = comparison(() => {});
    const idle = talk.captureSaveSnapshot();
    talk.deliver(outbound);
    drive(talk, 15);
    const talkState = talk.captureSaveSnapshot().talk;
    expect(() => comparison(() => {}, { ...idle, talk: talkState })).toThrow(
      'invalid display position'
    );
  });

  test('leaving before speech preserves the new welcome while the original spends it at Start', () => {
    let aboard = true;
    const vm = narrative({ aboard: () => aboard });
    const talk = comparison(() => {});
    expect(startsOf(vm, TOLOSA_KEY, 1, 0x12)).toEqual([0x35]);
    talk.deliver(outbound);
    expect(availability(vm, 0x35)).toBe(0);
    aboard = false;
    talk.deliver({ kind: 'left' });
    expect(run(vm, 15)).toEqual(["HELLO - YOU'RE MR BIL'S GUEST"]);
    expect(drive(talk, 15)).toEqual([]);
    aboard = true;
    expect(startsOf(vm, TOLOSA_KEY, 1, 0x12)).toEqual([0x43]);
    talk.deliver(outbound);
    expect(run(vm, 270)).not.toContain('HELLO AGAIN MERCENARY');
    expect(drive(talk, 15)).toEqual(["HELLO - YOU'RE MR BIL'S GUEST"]);
  });

  test('another taxi cannot trigger either TOLOSA conversation', () => {
    const talk = comparison(() => {});
    talk.deliver({ ...outbound, key: METIS_TAXI_KEY });
    expect(drive(talk, 270)[0]).toBe('OK - COURTESY OF MR P C BIL');
  });

  test('leaving while queued expires the greeting even across a Save and reboarding', () => {
    const talk = comparison(() => {});
    talk.deliver(inbound);
    expect(drive(talk, 15)).toEqual(['HELLO AGAIN MERCENARY']);
    talk.deliver({ kind: 'left' });
    talk.deliver(outbound);
    expect(drive(talk, 16)).toEqual([]);
    expect(talk.captureSaveSnapshot().talk.dialogue).toHaveLength(2);
    // Staying aboard releases the queued greeting as soon as the old line finishes.
    expect(drive(restoreTalk(talk), 3)).toEqual([
      "HELLO - YOU'RE MR BIL'S GUEST"
    ]);
    const resumed = restoreTalk(talk);
    resumed.deliver({ kind: 'left' });
    resumed.deliver(outbound);
    // The expired greeting cannot take the one-time exchange from this passenger.
    expect(drive(resumed, 14)).toEqual([]);
    expect(drive(resumed, 1)).toEqual(["HELLO - YOU'RE MR BIL'S GUEST"]);
    resumed.deliver({ kind: 'left' });
    expect(drive(resumed, 270)).toEqual([]);
    resumed.deliver(outbound);
    expect(drive(resumed, 20)).toEqual(['HELLO AGAIN MERCENARY']);
  });
});

describe('VESTA', () => {
  test("slot 17's Start from (7,4) to ELECTION REGISTRAR plays $6D, whose second line waits for flag 10", () => {
    const clear = narrative();
    expect(startsOf(clear, VESTA_SLOT_17_KEY, 0x47, 0x45)).toEqual([0x6d]);
    expect(run(clear, 600)).toEqual(["OK - WE'RE ON OUR WAY"]);
    const registered = narrative({ registered: true });
    startsOf(registered, VESTA_SLOT_17_KEY, 0x47, 0x45);
    expect(run(registered, 600)).toEqual([
      "OK - WE'RE ON OUR WAY",
      // The line ends with the player's name, empty here.
      'PLEASED TO BE OF SERVICE '
    ]);
  });

  test('with flag 10 clear, $07 and $08 play and $0B to $0D say nothing', () => {
    // `$07` is slot 17's (key `$06`) to ELECTION REGISTRAR from ERIS LINK SPACEPORT, `$08`
    // slot 16's (key `$0A`).
    const vm = narrative();
    expect(startsOf(vm, VESTA_SLOT_17_KEY, 0x04, 0x45)).toEqual([0x07]);
    expect(run(vm, 900)).toContain("REGISTRAR'S OFFICE IT IS THEN");
    expect(startsOf(vm, VESTA_SLOT_16_KEY, 0x04, 0x45)).toEqual([0x08]);
    expect(run(vm, 900).length).toBeGreaterThan(0);
    for (const [key, destination, script] of [
      [VESTA_SLOT_17_KEY, 0x40, 0x0b],
      [VESTA_SLOT_16_KEY, 0x46, 0x0c],
      [VESTA_SLOT_16_KEY, 0x37, 0x0d]
    ] as const) {
      expect(startsOf(vm, key, 0x45, destination)).toEqual([script]);
      expect(run(vm, 600)).toEqual([]);
    }
  });
});

describe('CHALDEA', () => {
  test('the Start to VESTA LINK SPACEPORT plays $59, then the robot chatter on its ring while aboard', () => {
    let aboard = true;
    const vm = narrative({ aboard: () => aboard });
    expect(startsOf(vm, CHALDEA_KEY, 0x43, 0x70)).toEqual([0x59]);
    // The lab's decoder reads this line's packed text without VESTA's A.
    expect(run(vm, 60)).toEqual([
      'VEST LINK SPACEPORT - CONFIRMED - THERE SHORTLY'
    ]);
    expect(vm.state.timedTarget).not.toBeNull();
    const ring = [
      "I'M ASSURED IT'S THIS WAY",
      'NOT TOO LONG NOW',
      'CONTROL IS VERY BUSY TODAY',
      "WE'RE ALMOST THERE",
      'NOT TOO FAR TO GO',
      'COMPUTING ROUTE'
    ];
    expect(run(vm, 1160)).toEqual([...ring, ...ring]);
    // Each line follows the last by 750 to 1,250 ticks: a continuation is always armed.
    expect(vm.state.timedTarget).not.toBeNull();
    aboard = false;
    expect(run(vm, 200)).toEqual([]);
    expect(vm.state.timedTarget).toBeNull();
    expect(vm.state.flags[6]).toBe(false);
  });

  test('a Save during robot chatter keeps the next remark and its deadline across the wrap', () => {
    const talk = comparison(() => {});
    talk.deliver({
      destination: 0x70,
      key: CHALDEA_KEY,
      kind: 'taxiStarted',
      origin: 0x43
    });
    let lastLine = '';
    for (let frame = 0; frame < 500; frame++) {
      const [line] = drive(talk, 1);
      if (line?.trim()) {
        lastLine = line;
      }
      if (lastLine === 'NOT TOO LONG NOW' && talk.deferred) {
        break;
      }
    }
    expect(lastLine).toBe('NOT TOO LONG NOW');
    expect(talk.deferred).toBe(true);
    const restored = restoreTalk(talk);
    const lines = [];
    for (let frame = 0; frame < 350; frame++) {
      const current = drive(talk, 1);
      expect(drive(restored, 1)).toEqual(current);
      lines.push(...current);
    }
    expect(lines.filter(line => line.trim()).slice(0, 3)).toEqual([
      'CONTROL IS VERY BUSY TODAY',
      "WE'RE ALMOST THERE",
      'NOT TOO FAR TO GO'
    ]);
  });

  test('leaving during a robot delay survives a Save and stops the chatter', () => {
    const { destination, key, origin } = promoted.driverScripts.find(
      r => r.script === 0x55
    )!;
    const talk = comparison(() => {});
    talk.deliver({ destination, key, kind: 'taxiStarted', origin });
    for (let i = 0; i < 500 && !talk.deferred; i++) {
      drive(talk, 1);
    }
    expect(talk.deferred).toBe(true);
    talk.deliver({ kind: 'left' });
    const restored = restoreTalk(talk);
    expect(drive(restored, 300)).toEqual([]);
    expect(restored.deferred).toBe(false);
    expect(restored.active).toBe(false);
  });
});

describe('METIS', () => {
  test('the shared lookup plays $33 from the prison to the spaceport once, then $40', () => {
    const vm = narrative();
    expect(startsOf(vm, METIS_TAXI_KEY, 0x62, 0x02)).toEqual([0x33]);
    expect(run(vm, 4000)[0]).toBe(
      'THANKYOU - MR P C BIL HAS PRE-PAID FOR THIS TRIP'
    );
    expect(vm.state.flags[6]).toBe(false);
    expect(startsOf(vm, METIS_TAXI_KEY, 0x62, 0x02)).toEqual([0x40]);
    run(vm, 4000);
    // To the prison from anywhere, `$41`; any other trip, `$42`.
    expect(startsOf(vm, METIS_TAXI_KEY, 0x02, 0x62)).toEqual([0x41]);
    run(vm, 4000);
    expect(startsOf(vm, METIS_TAXI_KEY, 0x02, 0x60)).toEqual([0x42]);
  });

  test('a Start while a script runs requests only the first available match', () => {
    const vm = narrative();
    vm.start(0x29);
    expect(startsOf(vm, METIS_TAXI_KEY, 0x62, 0x60)).toEqual([0x34]);
    // `$34` is not queueable (availability bit 5 clear), so the request is dropped.
    expect(vm.state.queued).toBeNull();
    expect(availability(vm, 0x34)).toBe(0x80);
  });
});

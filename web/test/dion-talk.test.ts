/// Compare each admitted entry with the original in a fresh world. No
/// Gameplay Session runs two engines or uses one to choose the other's route.
import { expect, test } from 'bun:test';

import { SessionNarrative, sessionContent } from '../src/dion/talk/engine.ts';
import { DION_TALK_SCRIPTS } from '../src/dion/talk/scripts.ts';
import { loadTestTourcraftContent } from './dion-journey.ts';
import {
  TourcraftNarrative,
  tourcraftNarrativeContent,
  type TourcraftScriptEffect
} from './dion-original/tourcraftNarrative.ts';

const promoted = await loadTestTourcraftContent();
const content = tourcraftNarrativeContent(promoted);
const ids = promoted.scriptAvailabilitySeed.map(([id]) => id);

test('every admitted entry belongs to exactly one Talk Script', () => {
  const replacements = DION_TALK_SCRIPTS.flatMap(s => s.replaces);
  expect(replacements.sort((a, b) => a - b)).toEqual(ids.sort((a, b) => a - b));
  expect(new Set(replacements)).toEqual(
    new Set(content.scripts.entries.keys())
  );
});

const advance = (vm: TourcraftNarrative | SessionNarrative) => {
  for (let i = 0; i < content.presentation.ticksPerFrame.value; i++) {
    vm.tick();
  }
  vm.top(0);
  vm.frame();
};
const create = (
  candidate: boolean,
  held: readonly number[] = [],
  aboard = false
): TourcraftNarrative | SessionNarrative => {
  const args: ConstructorParameters<typeof TourcraftNarrative> = [
    candidate ? sessionContent(promoted) : content,
    undefined,
    slot => held.includes(slot),
    undefined,
    { cursor: 4, name: 'ACAR      ', triggerCandidate: 0 },
    undefined,
    () => '090000000000',
    promoted.scriptAvailabilitySeed,
    undefined,
    () => true,
    () => aboard
  ];
  return candidate
    ? new SessionNarrative(...args)
    : new TourcraftNarrative(...args);
};

// The opening releases flag 6 before its full-length trailing blank.
const openingBlank = (vm: TourcraftNarrative | SessionNarrative) =>
  vm.state.message.text === ' ' && vm.state.message.hold === 200;
const finished = (vm: TourcraftNarrative | SessionNarrative, opening = false) =>
  !vm.state.flags[6] &&
  !vm.hasTimedContinuation &&
  !vm.state.message.busy &&
  (!opening || openingBlank(vm));

const idle = (candidate: boolean) => {
  const vm = create(candidate);
  if ('initialize' in vm) {
    vm.initialize(promoted);
  }
  for (let f = 0; f < 800 && !finished(vm, true); f++) {
    advance(vm);
  }
  expect(finished(vm, true)).toBe(true);
  return {
    state: vm.state,
    story: 'initialize' in vm ? vm.continuation().story : undefined
  };
};

test('rejects an unknown Driver Script before the first ride', () => {
  const unknown = { ...promoted.driverScripts[0]!, script: 999 };
  expect(() =>
    new SessionNarrative(sessionContent(promoted)).initialize({
      ...promoted,
      driverScripts: [unknown]
    })
  ).toThrow('Unknown Dion Driver Script 999');
});

const original = idle(false);
const port = idle(true);

const exercise = (id: number, candidate: boolean) => {
  const record = promoted.driverScripts.find(r => r.script === id);
  const vm = create(candidate, [32, 89, 123, 127, 138, 188], !!record);
  if (id === 0x19) {
    if ('initialize' in vm) {
      vm.initialize(promoted);
    }
  } else {
    const seed = candidate ? port : original;
    const flags = [...seed.state.flags];
    flags[10] = ![7, 8, 0x17].includes(id);
    flags[18] = [0x6f, 0x70].includes(id);
    vm.state = { ...seed.state, flags };
    if ('initialize' in vm) {
      vm.initialize(
        { ...promoted, driverScripts: record ? [record] : [] },
        seed.story
      );
    }
    if (record) {
      vm.startDriverScript(
        [record],
        record.key,
        record.origin,
        record.destination
      );
    } else {
      expect(vm.start(id)).toBe(true);
    }
  }
  const lines: string[] = [];
  const turns: number[] = [];
  const effects: TourcraftScriptEffect[] = [];
  const messageFrames: number[] = [];
  const speaking: boolean[] = [];
  const releases: { afterLines: number; openingFrame?: number }[] = [];
  let released = false;
  const robot = id >= 0x55 && id <= 0x5e;
  for (let f = 0; f < 1600; f++) {
    const serial = vm.state.message.serial;
    advance(vm);
    if ((id === 0x29 && f + 2 === 139) || (id === 0x2a && f + 2 === 100)) {
      vm.frame();
    }
    if (vm.state.message.serial !== serial && [0x19, 0x29, 0x2a].includes(id)) {
      messageFrames.push(f + 2);
    }
    if (vm.state.cabin) {
      turns.push(vm.state.cabin);
      vm.state = { ...vm.state, cabin: 0 };
    }
    effects.push(...vm.drainEffects());
    if (vm.state.message.serial !== serial && vm.state.message.text.trim()) {
      speaking.push(Boolean(vm.state.flags[13]));
      lines.push(vm.state.message.text);
      vm.latchKey(0x15);
    }
    const deferred =
      !vm.state.flags[6] &&
      (vm.hasTimedContinuation || (id === 0x19 && !openingBlank(vm)));
    if (deferred && !released) {
      releases.push({
        afterLines: lines.length,
        ...(id === 0x19 ? { openingFrame: f + 2 } : {})
      });
    }
    released = deferred;
    if (robot && lines.length === 7) {
      break;
    }
    if (!robot && finished(vm, id === 0x19)) {
      break;
    }
  }
  const { flags, keyA, poll } = vm.state;
  expect(
    robot ? lines.length === 7 : finished(vm, id === 0x19),
    'completed ' + id
  ).toBe(true);
  return {
    effects,
    // The driver reads the speaking bit only while the bar is busy.
    flags: flags.map((flag, i) =>
      i === 13 ? flag && vm.state.message.busy : flag
    ),
    keyA,
    lines,
    messageFrames,
    poll,
    releases,
    speaking,
    turns
  };
};
for (const subject of DION_TALK_SCRIPTS) {
  test(`${subject.name} preserves lines, turns, effects and gameplay flags`, () => {
    for (const id of subject.replaces) {
      const actual = exercise(id, true);
      const expected = exercise(id, false);
      expect(actual, '$' + id.toString(16)).toEqual(expected);
    }
  }, 60_000);
}

const resume = (vm?: SessionNarrative, held: readonly number[] = []) => {
  const saved = structuredClone(
    vm ? { state: vm.state, ...vm.continuation() } : port
  );
  const next = create(true, held);
  if (!('initialize' in next)) {
    throw new Error('Expected NorthTalk');
  }
  next.state = saved.state;
  next.initialize(promoted, saved.story);
  return next;
};

test('a second pickup replaces the waiting response across a Save', () => {
  const vm = resume();
  expect(vm.start(0x29)).toBe(true);
  advance(vm);
  expect(vm.start(0x1c)).toBe(false);
  expect(vm.state.queued).toBe(0x1c);
  const restored = resume(vm);
  expect(restored.start(0x18)).toBe(false);
  expect(restored.state.queued).toBe(0x18);
  expect(restored.state.available).toContain(0x1c);
});

test('an election announcement resumes with the face idle', () => {
  const vm = resume();
  expect(vm.start(0x77)).toBe(true);
  for (
    let i = 0;
    i < 100 && !vm.state.message.text.includes('NEWSFLASH');
    i++
  ) {
    advance(vm);
  }
  expect(vm.state.message.text).toContain('ELECTION RESULT DECLARED');
  const restored = resume(vm);
  advance(vm);
  advance(restored);
  expect(restored.state.message).toEqual(vm.state.message);
  expect(restored.state.flags[13]).toBe(false);
});

test('registration restores the card cursor and announces the completed name', () => {
  const card = resume();
  card.state = { ...card.state, name: ' '.repeat(10), nameCursor: 0 };
  const keys = [65, 67, 82];
  card.registrationKey(0, keys);
  card.registrationKey(1, keys);
  const restored = resume(card);
  expect(restored.state.nameCursor).toBe(2);
  restored.registrationKey(0, keys);
  restored.registrationKey(2, keys);
  expect(restored.registrationKey(0x1c, keys)).toBe(true);
  expect(restored.state.flags[10]).toBe(true);
  const pending = resume(restored);
  for (
    let f = 0;
    f < 300 && !pending.state.message.text.includes('NEW ELECTION CANDIDATE');
    f++
  ) {
    advance(pending);
  }
  expect(pending.state.message.text).toBe('NEW ELECTION CANDIDATE - ACAR');
});

for (const [answer, code, accepted] of [
  ['O', 24, true],
  ['N', 49, false],
  ['timeout', null, false]
] as const) {
  test('the bank restores a scrolling offer and honours ' + answer, () => {
    const bank = resume();
    expect(bank.start(0x97)).toBe(true);
    for (
      let f = 0;
      f < 200 && !bank.state.message.text.includes('ADVANCE OF');
      f++
    ) {
      advance(bank);
    }
    expect(bank.state.message.text).toContain('ADVANCE OF');
    if (code !== null) {
      bank.latchKey(code);
    }
    const restored = resume(bank);
    for (let f = 0; f < 200 && restored.state.flags[6]; f++) {
      advance(restored);
    }
    expect(restored.state.flags[6]).toBe(false);
    expect(Boolean(restored.state.flags[31])).toBe(accepted);
    expect(
      restored.drainEffects().filter(effect => effect.kind === 'cashAdd')
    ).toEqual(accepted ? [{ kind: 'cashAdd', value: '000800000000' }] : []);
  });
}

test('carrying Bil leaves the bar free between his repeated calls for help', () => {
  const held = [218];
  const vm = resume(undefined, held);
  expect(vm.start(0x73)).toBe(true);
  const lines: string[] = [];
  for (let f = 0; f < 1100; f++) {
    const serial = vm.state.message.serial;
    advance(vm);
    if (vm.state.message.serial !== serial && vm.state.message.text.trim()) {
      lines.push(vm.state.message.text);
      expect(vm.state.flags[6]).toBe(true);
    }
    if (f === 90) {
      expect(vm.state.flags[6]).toBe(false);
    }
    if (lines.length === 5) {
      held.pop();
    }
  }
  expect(lines).toHaveLength(5);
  expect(lines[3]).toContain('HELP!');
  expect(lines[4]).toBe(lines[3]);
  expect(vm.state.flags[6]).toBe(false);
});

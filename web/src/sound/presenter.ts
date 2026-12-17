import type { SoundDocument } from '../payload/documents.ts';
import {
  doorwayTransitionSeconds,
  type DoorwayTransitionState,
  type DoorwayWipeDirection
} from '../session/doorwayTransition.ts';
import type { PresentationEvent, SessionSnapshot } from '../session/index.ts';
import { CueCursor } from '../shell/presentationTimeline.ts';
import { SoundLifecycle } from './lifecycle.ts';
import {
  DOOR_OFF,
  TARG_DOOR_SOUND,
  doorCommands,
  type DoorChord,
  type DoorWrites
} from './targDoorSound.ts';
import { LIFT_SOUND_STOP_WRITES, liftMotorWrites } from './targLiftSound.ts';

export type SoundCommand =
  | { readonly kind: 'play'; readonly selector: number; readonly voice: 1 | 2 }
  | {
      readonly kind: 'write';
      readonly register: number;
      readonly value: number;
    }
  /// A write to the ST's YM2149, which Targ carries only for ST presentation (ADR 0091).
  | {
      readonly kind: 'ym';
      readonly register: number;
      readonly value: number;
    }
  | { readonly kind: 'reset'; readonly registers: readonly number[] }
  | { readonly kind: 'mute'; readonly value: boolean }
  | { readonly kind: 'volume'; readonly value: number };

export interface SoundBatch<Command = SoundCommand> {
  readonly at: number;
  readonly commands: readonly Command[];
  readonly replacePending?: boolean;
}

export interface SoundTransport<Command = SoundCommand> {
  readonly dispose: () => void;
  readonly resume: () => void;
  readonly send: (batch: SoundBatch<Command>) => void;
  readonly suspend: () => void;
  readonly unlock: () => Promise<void>;
}

export interface PresentSoundStep {
  readonly events: readonly PresentationEvent[];
  readonly snapshot: SessionSnapshot;
  readonly suppressTransient?: boolean;
}

/// Benson's voice 3 frequency high byte for the character the display last shifted in, or the
/// silence byte when no burst is shifting.
export const bensonFrequencyHigh = (
  rule: SoundDocument['bensonDisplay'],
  character: string | undefined
): number => {
  if (character === undefined) {
    return rule.stopFrequencyHigh;
  }
  const code = character.charCodeAt(0) & rule.characterMask;
  return (
    ((code === rule.spaceCode ? rule.spaceFrequencyHigh : code) +
      rule.frequencyHighBias) &
    0xff
  );
};

const scriptCommand = (
  event: Extract<PresentationEvent, { readonly script: unknown }>
): SoundCommand | undefined => {
  const effect = event.script;
  if (effect === 'keyAcknowledged') {
    return { kind: 'play', selector: 0, voice: 1 };
  }
  if (typeof effect !== 'object' || !('sound' in effect)) {
    return undefined;
  }
  const match = /^voice([1-3])\.control$/.exec(effect.sound.symbol);
  if (match === null) {
    return undefined;
  }
  return {
    kind: 'write',
    register: (Number(match[1]) - 1) * 7 + 4,
    value: effect.sound.value
  };
};

/// Translates ordered presentation steps into the bounded command vocabulary
/// understood by the AudioWorklet. It never owns or mutates Session State.
export class SoundPresenter {
  private readonly lifecycle: SoundLifecycle<SoundCommand>;
  private refreshPersistent = false;
  private lastDisplay = '';
  private liftActive = false;
  private lastLiftPitch: number | undefined;
  private craftActive = false;
  private lastCraft:
    | { readonly frequencyHigh: number; readonly sustainRelease: number }
    | undefined;
  /// Track the session's position even when the audio context is still opening.
  private crossing: DoorwayTransitionState | undefined;
  private elapsed = 0;
  private door:
    | {
        readonly cursor: CueCursor<DoorChord>;
        readonly direction: DoorwayWipeDirection;
        readonly start: number;
      }
    | undefined;

  constructor(
    private readonly document: SoundDocument,
    transport: SoundTransport
  ) {
    this.lifecycle = new SoundLifecycle<SoundCommand>(transport);
  }

  async unlock(): Promise<void> {
    if (this.lifecycle.phase !== 'locked') {
      return;
    }
    this.liftActive = false;
    this.lastLiftPitch = undefined;
    this.lastDisplay = '';
    this.lastCraft = undefined;
    this.craftActive = false;
    this.door = undefined;
    await this.lifecycle.unlock();
    this.presentDoorSound();
  }

  present(step: PresentSoundStep): void {
    this.crossing = step.snapshot.doorwayTransition;
    this.elapsed = step.snapshot.elapsed;
    if (this.lifecycle.phase === 'disposed' || this.lifecycle.suspended) {
      return;
    }
    const commands: SoundCommand[] = [];
    if (!step.suppressTransient) {
      for (const event of step.events) {
        if (event === 'tone') {
          if (
            step.snapshot.location.kind === 'surface' &&
            step.snapshot.occupancy.kind === 'aboard'
          ) {
            commands.push({ kind: 'play', selector: 0, voice: 1 });
          }
        } else if ('lift' in event) {
          this.liftActive = true;
          this.lastLiftPitch = undefined;
        } else if ('fire' in event) {
          commands.push({ kind: 'play', selector: event.fire.sound, voice: 1 });
        } else if ('impact' in event) {
          commands.push({
            kind: 'play',
            selector: event.impact.sound,
            voice: 1
          });
        } else if ('wall' in event) {
          commands.push({ kind: 'play', selector: event.wall.sound, voice: 1 });
        } else if ('script' in event) {
          const command =
            event.script === 'keyAcknowledged' &&
            !(
              step.snapshot.location.kind === 'surface' &&
              step.snapshot.occupancy.kind === 'aboard'
            )
              ? undefined
              : scriptCommand(event);
          if (command !== undefined) {
            commands.push(command);
          }
        } else if ('arrived' in event) {
          if (
            !step.events.some(
              item => typeof item === 'object' && 'lift' in item
            )
          ) {
            if (this.liftActive) {
              for (const [register, value] of LIFT_SOUND_STOP_WRITES) {
                commands.push({ kind: 'ym', register, value });
              }
            }
            this.liftActive = false;
            this.lastLiftPitch = undefined;
            this.craftActive = false;
            this.lastCraft = undefined;
            commands.push(...this.restoreSceneVoices());
            if (step.snapshot.core.transitionCooldown > 0) {
              commands.push(
                { kind: 'play', selector: 28, voice: 1 },
                { kind: 'play', selector: 32, voice: 2 }
              );
            }
          }
        } else if ('touchdown' in event && event.touchdown === 'crashed') {
          commands.push({ kind: 'play', selector: 24, voice: 1 });
        }
      }
    }
    commands.push(...this.persistentCommands(step.snapshot));
    if (commands.length > 0) {
      // In the locked state every audible event is deliberately discarded. The
      // first trusted gesture changes the state to unlocking before its action.
      this.lifecycle.send({ at: step.snapshot.elapsed, commands });
    }
    this.presentDoorSound();
  }

  private presentDoorSound(): void {
    if (this.lifecycle.phase !== 'unlocked' || this.lifecycle.suspended) {
      return;
    }
    const crossing = this.crossing;
    const playing = this.door;
    if (playing !== undefined) {
      const same =
        crossing?.startedAt === playing.start &&
        crossing.direction === playing.direction;
      const end = playing.start + doorwayTransitionSeconds(playing.direction);
      if (!same && this.elapsed + 1e-9 < end) {
        // Teleport can cancel a freeze. Discard the rest of its programme.
        this.sendDoorWrites(this.elapsed, DOOR_OFF[playing.direction]);
      } else {
        // A normal step can cross both the chord change and the end of the freeze.
        playing.cursor.through(same ? crossing.elapsedSeconds : Infinity, cue =>
          this.sendDoorWrites(playing.start + cue.at, cue.value.writes)
        );
        if (same) {
          return;
        }
      }
      this.door = undefined;
    }
    if (crossing === undefined) {
      return;
    }
    const { direction, elapsedSeconds } = crossing;
    const cursor = new CueCursor(TARG_DOOR_SOUND[direction]);
    // A late first observation joins the current chord at the session's time.
    let chord: DoorWrites = [];
    cursor.through(elapsedSeconds, cue => {
      chord = cue.value.join;
    });
    this.sendDoorWrites(this.elapsed, chord);
    this.door = { cursor, direction, start: crossing.startedAt };
  }

  private sendDoorWrites(at: number, writes: DoorWrites): void {
    this.lifecycle.send({
      at,
      commands: doorCommands(writes)
    });
  }

  setMuted(value: boolean, at = 0): void {
    this.lifecycle.setMuted(value, at);
  }

  setVolume(value: number, at = 0): void {
    this.lifecycle.setVolume(value, at);
  }

  suspend(): void {
    this.lifecycle.suspend();
  }

  resume(): void {
    const suspended = this.lifecycle.suspended;
    this.lifecycle.resume();
    if (suspended) {
      this.refreshPersistent = true;
      // The transport drops queued commands on resume. Restore only what is
      // current, including silence if the crossing finished while suspended.
      if (this.door !== undefined && this.crossing === undefined) {
        this.sendDoorWrites(this.elapsed, DOOR_OFF[this.door.direction]);
      }
      this.door = undefined;
      this.presentDoorSound();
    }
  }

  resetFromSnapshot(snapshot: SessionSnapshot): void {
    this.lifecycle.clearPending();
    // A reset clears voice 2, so an in-progress restored journey must start
    // its continuous program again before applying the retained pitch.
    this.liftActive = false;
    this.lastLiftPitch = undefined;
    this.craftActive = false;
    this.lastCraft = undefined;
    this.lastDisplay = '';
    this.door = undefined;
    this.lifecycle.send({
      at: snapshot.elapsed,
      commands: [{ kind: 'reset', registers: this.document.initialRegisters }]
    });
    this.present({ events: [], snapshot, suppressTransient: true });
  }

  dispose(): void {
    this.lifecycle.dispose();
  }

  private persistentCommands(snapshot: SessionSnapshot): SoundCommand[] {
    const commands: SoundCommand[] = [];
    const refresh = this.refreshPersistent;
    this.refreshPersistent = false;
    const display = snapshot.bensonMessage?.soundCharacter ?? '';
    if (refresh || display !== this.lastDisplay) {
      this.lastDisplay = display;
      const rule = this.document.bensonDisplay;
      commands.push({
        kind: 'write',
        register: rule.frequencyHighRegister,
        value: bensonFrequencyHigh(rule, display.at(-1))
      });
    }

    if (snapshot.liftJourney !== undefined) {
      if (this.craftActive) {
        commands.push({
          kind: 'write',
          register: this.document.stopRules.secondVoiceControlRegister,
          value: this.document.stopRules.stoppedValue
        });
        this.craftActive = false;
        this.lastCraft = undefined;
      }
      const pitch = snapshot.liftJourney.pitchHighByte;
      if (!this.liftActive || refresh || pitch !== this.lastLiftPitch) {
        this.liftActive = true;
        this.lastLiftPitch = pitch;
        for (const [register, value] of liftMotorWrites(pitch)) {
          commands.push({ kind: 'ym', register, value });
        }
      }
      return commands;
    }
    if (this.liftActive) {
      this.liftActive = false;
      this.lastLiftPitch = undefined;
      this.craftActive = false;
      this.lastCraft = undefined;
      for (const [register, value] of LIFT_SOUND_STOP_WRITES) {
        commands.push({ kind: 'ym', register, value });
      }
    }
    const craftActive =
      snapshot.location.kind === 'surface' &&
      snapshot.occupancy.kind === 'aboard';
    if (!craftActive) {
      if (
        this.craftActive ||
        (refresh && snapshot.core.transitionCooldown === 0)
      ) {
        commands.push({
          kind: 'write',
          register: this.document.stopRules.secondVoiceControlRegister,
          value: this.document.stopRules.stoppedValue
        });
      }
      this.craftActive = false;
      this.lastCraft = undefined;
    } else {
      // $26/$27 are speed's mantissa and signed exponent, not throttle bytes.
      const speed = Math.max(2 ** -32, Math.abs(snapshot.player.speed));
      const exponent = Math.max(
        -32,
        Math.min(31, Math.floor(Math.log2(speed)))
      );
      const mantissa = Math.min(
        255,
        Math.max(0, Math.floor((speed / 2 ** exponent - 1) * 256))
      );
      const exponentByte =
        (exponent * 4 + (snapshot.player.speed < 0 ? 1 : 0)) & 255;
      const adjusted = exponentByte - this.document.craft.throttleSubtract;
      const envelope =
        (exponentByte & 128) !== 0
          ? 0
          : (((adjusted <= 0 ? this.document.craft.throttleFloor : adjusted) <<
              2) |
              this.document.craft.sustainReleaseOr) &
            255;
      const next = {
        frequencyHigh:
          (envelope & 0xf0) | (mantissa >> this.document.craft.speedHighShift),
        sustainRelease: envelope
      };
      if (
        refresh ||
        !this.craftActive ||
        this.lastCraft?.frequencyHigh !== next.frequencyHigh ||
        this.lastCraft?.sustainRelease !== next.sustainRelease
      ) {
        if (next.sustainRelease > (this.lastCraft?.sustainRelease ?? 0)) {
          commands.push({
            kind: 'play',
            selector: this.document.craft.programSelector,
            voice: 2
          });
        }
        commands.push(
          {
            kind: 'write',
            register: this.document.craft.frequencyHighRegister,
            value: next.frequencyHigh
          },
          {
            kind: 'write',
            register: this.document.craft.sustainReleaseRegister,
            value: next.sustainRelease
          }
        );
        this.lastCraft = next;
      }
      this.craftActive = true;
    }
    return commands;
  }

  private restoreSceneVoices(): SoundCommand[] {
    return this.document.initialRegisters
      .slice(0, 14)
      .map((value, register) => ({
        kind: 'write',
        register,
        value
      }));
  }
}

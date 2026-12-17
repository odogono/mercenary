import { SoundLifecycle } from '../sound/lifecycle.ts';
import type { SoundTransport } from '../sound/presenter.ts';
import type { ArrivalEffect, DronePosition } from './arrival.ts';
import type { DamoclesMusicData, DamoclesRequest } from './psg.ts';
import type { Effect } from './story.ts';

/// What the Damocles processor needs to know: how often its VBL runs, and the
/// GHETTOBLASTER's tune, which the sound board and a carried, switched-on GHETTOBLASTER play.
export interface DamoclesSoundDocument {
  readonly music?: DamoclesMusicData;
  readonly vblHertz: number;
}

/// A session sends its Sound Cues, the text of each message it begins and the GHETTOBLASTER's
/// music gate. The sound board also sends the driver's other programmes and the state the ST's
/// own code would feed it, such as the craft's speed.
export type DamoclesSoundCommand =
  | { readonly cue: DamoclesRequest; readonly kind: 'cue' }
  | { readonly kind: 'descent'; readonly steps: number }
  | { readonly exponent: number; readonly kind: 'speed' }
  | { readonly kind: 'message'; readonly text: string }
  | { readonly kind: 'music'; readonly playing: boolean }
  | { readonly kind: 'reset' }
  | { readonly kind: 'mute'; readonly value: boolean }
  | { readonly kind: 'volume'; readonly value: number };

export type DamoclesSoundState =
  'locked' | 'unlocking' | 'running' | 'suspended' | 'disposed';

/// One audio effect presented to the Damocles YM2149 driver: either a session Effect or a
/// recovered pre-handover Arrival programme cue (`descent-start`, `descent-step`, `descent-end`).
export type DamoclesSoundEffect =
  Effect | { readonly cue: DamoclesRequest; readonly type: 'sound-request' };

/// Presents a Damocles Gameplay Session's Sound Cues and message tone through the Browser Shell's audio
/// transport (#508), through the lifecycle it shares with Targ's `SoundPresenter` (#513): nothing
/// sounds before a trusted gesture unlocks audio, cues drained while locked are dropped rather
/// than played late, and mute and volume are the shared preferences. It only reads effects the session has already
/// drained; it never touches Session State.
export class DamoclesSoundPresenter {
  private descent: DronePosition | null = null;
  private readonly lifecycle: SoundLifecycle<DamoclesSoundCommand>;

  constructor(transport: SoundTransport<DamoclesSoundCommand>) {
    this.lifecycle = new SoundLifecycle<DamoclesSoundCommand>(transport);
  }

  get state(): DamoclesSoundState {
    const phase = this.lifecycle.phase;
    if (phase === 'unlocked') {
      return this.lifecycle.suspended ? 'suspended' : 'running';
    }
    return phase;
  }

  async unlock(): Promise<void> {
    if (this.lifecycle.phase !== 'locked') {
      return;
    }
    await this.lifecycle.unlock();
    this.joinDescent();
  }

  /// Only the sustained drone survives locked audio. Retain its current field, never a
  /// backlog of register writes or message tones, even while unlock is in progress.
  presentArrival(
    effects: readonly ArrivalEffect[],
    descent: DronePosition | null
  ): void {
    this.descent = descent;
    for (const effect of effects) {
      // A blurred window can keep advancing while the audio context is suspended.
      // Resume discards queued cues, but a reset silences the chip immediately.
      if (
        this.state === 'suspended' &&
        effect.type === 'sound-request' &&
        effect.cue === 'descent-end'
      ) {
        this.reset(effect.at);
        continue;
      }
      this.present([effect], effect.at);
    }
  }

  private joinDescent(): void {
    if (this.state === 'running' && this.descent !== null) {
      const { at, steps } = this.descent;
      this.lifecycle.send({ at, commands: [{ kind: 'descent', steps }] });
    }
  }

  /// The effects one session step drained, in the order it made them, at its elapsed time: its
  /// Sound Cues, and the messages whose scroll-in the driver sounds. Effects drained while audio
  /// is still unlocking are dropped along with the locked ones.
  present(effects: readonly DamoclesSoundEffect[], at: number): void {
    if (
      this.lifecycle.phase !== 'unlocked' ||
      this.lifecycle.suspended ||
      effects.length === 0
    ) {
      return;
    }
    this.lifecycle.send({
      at,
      commands: effects.map((effect): DamoclesSoundCommand => {
        switch (effect.type) {
          case 'message':
            return { kind: 'message', text: effect.text };
          case 'music':
            return { kind: 'music', playing: effect.playing };
          case 'sound-request':
            return { cue: effect.cue, kind: 'cue' };
        }
      })
    });
  }

  setMuted(value: boolean): void {
    this.lifecycle.setMuted(value);
  }

  setVolume(value: number): void {
    this.lifecycle.setVolume(value);
  }

  /// Silence every channel and forget the timebase: a session replaced, a Save loaded, or the
  /// session lost to another tab. No tone the old session started outlives it. `at` is the
  /// elapsed time of the session that follows, which the transport takes as its new timebase.
  reset(at: number): void {
    this.descent = null;
    if (this.lifecycle.phase === 'unlocked') {
      this.lifecycle.send({ at, commands: [{ kind: 'reset' }] });
    }
  }

  suspend(): void {
    this.lifecycle.suspend();
  }

  resume(): void {
    const suspended = this.lifecycle.suspended;
    this.lifecycle.resume();
    if (suspended) {
      this.joinDescent();
    }
  }

  dispose(): void {
    this.lifecycle.dispose();
  }
}

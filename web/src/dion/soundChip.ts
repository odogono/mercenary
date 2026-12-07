import type { ChipProgram } from '../sound/workletHost.ts';
import { Ym2149 } from '../sound/ym2149.ts';
import type { DionSoundState } from './sound.ts';

export type DionSoundCommand =
  | {
      readonly kind: 'registers';
      readonly registers: readonly (readonly [number, number])[];
    }
  | { readonly kind: 'reset'; readonly state: DionSoundState }
  | { readonly kind: 'mute'; readonly value: boolean }
  | { readonly kind: 'volume'; readonly value: number };

export const createDionChip = (
  sampleRate: number
): ChipProgram<DionSoundCommand> => {
  const chip = new Ym2149(sampleRate);
  return {
    apply: command => {
      if (command.kind === 'registers') {
        for (const [register, value] of command.registers) {
          chip.write(register, value);
        }
      }
    },
    chip,
    reset: command => {
      chip.reset();
      // Shape 9's 32-step one-shot decay expires after period*32/250000 seconds
      // (key_click uses $1F00 = 7936; $4CA40 shot uses $0F00 = 3840).
      // Power-on already holds the envelope at zero: leave it there for an
      // expired effect, avoiding seconds of discarded audio on the worklet thread.
      const period =
        ((command.state.registers[12] ?? 0) << 8) |
        (command.state.registers[11] ?? 0);
      const active =
        period > 0 && command.state.clickAge / 50 < (period * 32) / 250_000;
      command.state.registers.forEach((value, index) => {
        if (index !== 13 || active) {
          chip.write(index, value);
        }
      });
      if (active) {
        chip.render(Math.round((command.state.clickAge * sampleRate) / 50));
      }
    }
  };
};

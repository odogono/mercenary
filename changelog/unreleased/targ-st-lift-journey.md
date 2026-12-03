---
type: feat
scope: targ
section: changed
---

**Targ's Lift Journey now uses the Atari ST Reference Build's timing, surface exit offset, palette, and YM2149 motor audio (ADR 0098).** All eight lift entrances run the `$42FAC` / `$43034` 412-VBL (~8.24 s) motion track, exit at `$7200` (`surfaceMiddle = 114`), render the ST 9-bit `0RGB` shaft wall colours at the ST Timer B split row (`position + 2`), play the ST's dual-channel YM2149 motor hum on channels B and C, and bump Targ's Save schema version to 25 for the updated lift timeline (#1115).

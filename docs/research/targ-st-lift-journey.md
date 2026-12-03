# Escape from Targ ST: Lift Journey timing, exit offset, and presentation

Investigated 2026-12-03 for [#1115](https://github.com/odogono/mercenary/issues/1115) under [ADR 0098](../adr/0098-adopt-the-atari-st-edition-as-targs-reference-build.md), from the pinned Atari ST Reference Build (`research/targ-st/config/baseline.json`, Hatari 2.6.1 / EmuTOS 2.06), following [#1100](https://github.com/odogono/mercenary/issues/1100) (`docs/research/targ-st-remote-lifts.md`).

**The Atari ST Lift Journey runs on a 28-entry table at `$42FAC` stepped every 50 Hz VBL at `$43034`.** Its 16-bit `cmpi.w #$42, d0` phase-index check selects the odd half-stage entry for every stage `>= 1`, producing exact 412-VBL (~8.24 s) journeys in both directions (`sceneAt = 228` descending, `236` ascending), uniform `$7200` (`surfaceMiddle = 114`) surface exits across all entrances, ST 9-bit `0RGB` shaft wall colours, and a dual-channel YM2149 motor hum on channels B and C.

## Reproduction

```sh
cd research/targ-st
python3 -m targlab lift-facts       # byte-check $42FAC table, VBL stepper, YM2149 audio, and $47FFA
python3 -m targlab export-lifts     # deterministically update payload/underground.json & manifest.json
python3 -m targlab confirm-lifts    # Hatari round-trip probe (evidence under restricted/targ-st-lifts-1100/)
PYTHONPATH=. python3 -m unittest discover -s tests
```

## Static facts in `E1` (`$40000`)

| Fact | Value | Address |
| --- | --- | --- |
| Lift table | 28 × 4-byte entries (`colour: u16 ST 0RGB`, `rate: u8`, `pitch: u8`) for stages `0..13`, halves `0..1`. | `$42FAC–$4301B` |
| Phase index | `((d0 >> 5) & $F8) \| (d0 >= $42 ? 4 : 0)` — full 16-bit word compare against `$0042`, so only `stage = 0, pos < $42` uses `half = 0`; every stage `>= 1` uses `half = 1`. | `$43034–$4304C` |
| YM2149 motor hum | Channel B period `= pitch << 4` (regs `2/3`), Channel C period `= (pitch << 4) + $400` (regs `4/5`), mixer `reg 7 = $F8`, volumes `reg 9 = reg 10 = $0B` (11). | `$4305E–$430BA`, `$43180–$431DC` |
| YM2149 stop | Silences channels B and C (`reg 9 = 0`, `reg 10 = 0`) on ascent stop (`$0E00`) and descent stop (`alt <= $80`). No ding plays on start. | `$4314A–$4317E`, `$48176–$481A6` |
| Ascent advance | Adds `rate` to `pos`, wraps `pos >= $84` (132) to `pos = 0, stage += 1`, stops at `$0E00` (stage 14) on VBL `412` (`sceneAt = 236`). | `$430BC–$430D6` |
| Descent advance | Starts at `$0D84` (`stage = 13, pos = 132`), subtracts `rate`, wraps `pos < 0` to `pos = $83` (131), `stage -= 1`; main loop stops at `alt <= $80` on VBL `412` (`sceneAt = 228`). | `$47FF0`, `$431DE–$431F2`, `$48176` |
| Camera altitude | `((pos * $F83E) >> 16) + $40 + ((d0 >> 1) & $FF80)`; wraps `>= $600` by `-$700`; adds `$40FF00` when Colony Craft flag (`$624A4`) is set. No separate camera offsets. | `$48058–$48094` |
| Surface exit | Writes `$7200` (`surfaceMiddle = 114`) to both X and Z sub-cells at stage 12 (`$600 >> 1`) for every entrance (Rooms 1–8). | `$480AE–$480D8` |
| Shaft palette & split | Loads ST `0RGB` stage colours from `$42FAC` (`$0000` stages 0–7, `$0333`, `$0310`, `$0010`, `$0320`, `$0111`, `$0777` stages 8–13) and drives Timer B (`$FFFA21`) at `pos + 2` for `stage >= 7`. | `$430D8–$43140`, `$431F6–$4324E`, `$47FA0–$47FEE` |

## `$42FAC` table & VBL simulation vs Hatari

Simulating `$43034` + `$48058` from the `$42FAC` rates (`[2, 2, 2, 4, 8×20, 5, 3, 2, 1]`) gives `down: sceneAt=228, stopAt=412` and `up: sceneAt=236, stopAt=412`, matching the Hatari round-trip measurements in `restricted/targ-st-lifts-1100/report.json` (`down: 228–229 / 413–414`, `up: 236–237 / 412`, where the +1 VBL on descent is main-loop polling phase).

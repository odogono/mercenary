# Damocles remaining Open-table devices and SIGHTS

Working-Authority Evidence for [#1208](https://github.com/odogono/mercenary/issues/1208), part of
[#1206](https://github.com/odogono/mercenary/issues/1206), recovered 2026-12-07. This note settles
the panel, state, and runtime rules for the four remaining unported devices and special items in
Damocles: **`GHETTOBLASTER`** (slot 121), **`GEIGER COUNTER`** (slot 149), **`A TO Z COMPUTER`**
(slot 56), and **`SIGHTS`** (slot 57). It builds on
[the Head Commands note](damocles-head-commands.md),
[the sound programmes note](damocles-sound-programmes.md),
[the noise-table draws note](damocles-noise-draws.md), and
[the carry-capacity note](damocles-carry-capacity.md).

Authoritative Evidence remains bound to the C64 Reference Build. This note records decoded Atari ST
facts only ([ADR 0002](../adr/0002-separate-rom-research-from-implementation.md)). RAM dumps,
screenshots, and Hatari logs stay ignored Restricted Material under `research/damocles-st/work/`.

## What was found

1. **`GHETTOBLASTER` (slot 121, mode-6 switch, band 2) persists its switch state across drops, and
   switching off or dropping does _not_ leave message tones permanently muted.**
   - Open-table row at `$04D37C`: slot `121` (`$79`), mode `6`, band `2` (`$7872` bit `1`),
     colours `$0404` (colour 15 / paper) and `$0737` (colour 3 / field), category-6 title strip
     `GHETTOBLASTER` (already extracted in `payload/damocles/panel.json`).
   - Keypad `+` (`$04D442`) sets `$7872` bit 1 and writes `$7A62 ← $FFFF`, skipping the key click
     `$054848` (`$04D4A0`) because `$7A62 ≠ 0`. Keypad `-` (`$04D4BE`) clears `$7872` bit 1,
     clears `$7A62 ← 0`, redraws the switch indicator (`$04D992`), and branches to `$054848` (key
     click).
   - Once per main-loop pass (`$0594A4`), the music gate starts the player (`$033F68 ← $0100`) iff
     `$7A62 ≠ 0` **and** slot 121 is carried (`$718E` bit 7 set); otherwise, if `$033F68 ≠ 0`, it
     requests stop (`$033F68 ← $0001`).
   - Dropping `GHETTOBLASTER` while switched on closes the centre box (`$785E ← 0`) and stops the
     music on the next pass, **without** clearing `$7872` bit 1 or `$7A62`. Re-taking slot 121
     immediately resumes playback on the next pass without re-opening the panel or pressing `+`.
   - **Correction to [damocles-sound-programmes.md](damocles-sound-programmes.md#the-music-player):**
     the earlier static listing noted that music stop leaves YM2149 `R7` bit 0 set (channel A tone
     off) and predicted that message tones stay silent until the next load. Live Hatari traces show
     that the music player never modifies the shadow mixer `$7C04` (which stays `$D8`, bit 0 clear).
     Both dropping the `GHETTOBLASTER` and switching it off via keypad `-` invoke `$054848` (key
     click), which writes `$7C04` (`$D8`) back to `R7` and immediately re-enables channel A tone.
     Pressing `Help` after stopping music produced `R7 = $D8`, `R0 = $8A`, `R8 = $0C` (channel A
     active at level 12).
2. **`GEIGER COUNTER` (slot 149, mode-6 switch, band 14) persists its switch bit across drops, is
   silent while `NOVABOMB` is carried, and overwrites the music mixer when both run together.**
   - Open-table row at `$04D3A4`: slot `149` (`$95`), mode `6`, band `14` (`$7872` bit `7`, i.e.
     `$7875` bit 7), colours `$0640` and `$0760`, category-6 title strip `GEIGER COUNTER` (already
     in `payload/damocles/panel.json`).
   - Every main-loop pass, `$04D90E` calls `$04C814`, which sets `$7A74 ← 0` unless all three hold:
     slot 149 carried (`$71FE` bit 7), `$7875` bit 7 set, **and** current Body byte `$7AA8.b` equals
     `NOVABOMB`'s Association B byte 0 (`$7634.b`).
   - Because carrying an object sets its Association B to `$78010010` (Void body `$78`) and
     detonating `NOVABOMB` clears `$7634` to `0`, `GEIGER COUNTER` is silent (`$7A74 = 0`) when
     `NOVABOMB` is carried on any non-Void Body, on another Body, or destroyed, as well as when
     `GEIGER COUNTER` itself is dropped (though `$7872` bit 7 remains set across drops, so re-taking
     resumes ticking).
   - **Live confirmation of the music-mixer clash:** when `GHETTOBLASTER` (`$033F68 = $FFFF`) and
     `GEIGER COUNTER` (`$7A74 = 3`) run simultaneously, `$051D26` is not gated by `$033F68`; each
     Geiger click (`$04C6B2`) writes `$7C04 & $FD | $10` (`$D8`) directly to YM2149 `R7`,
     overwriting the music player's `R7 = $F1`.
3. **`A TO Z COMPUTER` (slot 56, mode 5) is a live two-row location readout, not a static panel.**
   - Open-table row at `$04D36C`: slot `56` (`$38`), mode `5`, band `0`, colours `$0036` and
     `$0257`. Category-5 artwork at `$67406` (already in `payload/damocles/panel.json`) reads
     `A TO Z COMPUTER` above the recessed field and `LOCATION` below it.
   - All non-Enter keypad keys (`+`, `-`, `*`, digits) are ignored while mode 5 is open (`$04D3FA`
     dispatches only modes 2, 3, 4, and 6).
   - `$04DA06` draws two 10-character rows (`fields.centre5Text`: `y = [170, 177]`, `x = 130..189`,
     plane 2, panel font) from the 20-byte ASCII buffer pointed to by `$7A70`; if the first byte at
     `($7A70)` is `0`, it substitutes `$04D9F2`: `['  OUT OF  ', '  RANGE   ']`.
   - `$04DA06` has exactly three callers:
     1. `$0529F4`: end of the 64-VBL centre-box scroll transition when mode 5 finishes opening.
     2. `$054C82` (inside `$054BF8`, called on every cell update from `$054BA6`): walks the active
        structure group's `$7A6C` place-name table (`20-byte header + N × (1-byte cell + 20-byte
        name) + $00`). On a cell match, `$7A70` points to that cell's 20-byte name (e.g.
        `CAPITAL   ` / `SPACEPORT `); otherwise `$7A70` points to the group's 20-byte header (or a
        zero byte on empty tables). Whenever `$7A70` changes, `$054BF8` also mirrors the two rows to
        `$CD4C`/`$CD58` (or spaces on fallback) and calls `$04DA06` if `$785F == 5` and `$52938 == 0`.
     3. `$04E236` (inside `$04E21E`, called from `$0558A6` on leaving a Body into space and from
        `$05591A` on pause-menu `F10`): sets `$7A70 ← $04D9F2` (`OUT OF RANGE`) and calls `$04DA06`
        if `$785F == 5` and `$52938 == 0`.
   - Across all 42 structure groups, 23 have non-empty `$7A6C` tables (78 named cells total) and 19
     are empty (`[0, 1, 10, 13, 19, 25, 29..41]`, displaying `OUT OF RANGE`). Because
     `payload/damocles/catalogue.json` joins the two 10-character rows into one normalised string,
     `damocleslab.panel_writers.a_to_z` now exports the exact 2×10-character lines and `$04D9F2`
     fallback under `aToZ` in `payload/damocles/panel.json`.
4. **`SIGHTS` (slot 57) draws a centred 3D-viewport crosshair, not a panel indicator.**
   - `$051902` checks slot 57's handling byte (`$708E` bit 7, carried). If clear, it also checks a
     second `tst.b` whose operand at `$05190A` defaults to `$6FAA` (slot 0) and is patched by
     `$05526C` during Mercenary I / Second City Save import for source ID 40 (out of scope for
     base-game Damocles per #1206).
   - When carried, `$051912` reads the current back-buffer pointer at `$42C00` (`$068000` or
     `$078000`) and executes eight `movep.w` instructions (`$2A28`, `$2A31`, `$2AC8`, `$2AD1` ← 0;
     `$2A2C`, `$2A35`, `$2ACC`, `$2AD5` ← `$FF`). In 320×200 4-plane interleaved layout, that draws
     two **8×2 pixel horizontal bars** at **`x = 144..151`** and **`x = 168..175`**, **`y = 67..68`**
     (a 16-pixel centre gap around `x = 160` at the vertical midpoint of the 320×136 viewport), with
     planes 0–1 clear and planes 2–3 set (**palette index 12**).
   - `$051902` is called from all three main-loop render passes right before screen swap (`$059932`):
     `$0595E2` (on foot), `$0597C0` (aboard on surface), and `$0598BE` (in space). Because it draws
     directly into the back buffer every pass, dropping `SIGHTS` (or removing it by script) clears
     the crosshair automatically on the very next rendered frame—no separate clear routine exists.

## Reproduce

| Item | Value |
| --- | --- |
| Pinned first-world RAM | `observe-first-world-20260818T101013Z-c5a32b7d/observed.ram`, SHA-256 `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967` |
| Program SHA-256 | `8d512ac60792eeae7b18afdc724ff27ac6028a1e08f7647e62842bea08e9a2ef` |
| Probe | [`research/damocles-st/scripts/devices-and-sights-probe.py`](../../research/damocles-st/scripts/devices-and-sights-probe.py) |

```sh
python3 research/damocles-st/scripts/devices-and-sights-probe.py decode \
  --run research/damocles-st/work/observe-first-world-20260818T101013Z-c5a32b7d
python3 research/damocles-st/scripts/devices-and-sights-probe.py live \
  --roms roms --case CASE
```

`decode` verifies 21 instruction sequences without Hatari, hashes the 12 source ranges below, and
prints the 42-group `$7A6C` census. `live` runs against the tracked `eris-spaceport-onfoot.sav` and
`boarded-limo.sav` memstates (staging each snapshot's embedded TOS path into the run directory).

### Live Hatari runs

| Case | Snapshot | Run ID | Verified outcome |
| --- | --- | --- | --- |
| `ghettoblaster` | `eris-spaceport-onfoot.sav` | `devices-ghettoblaster-20261207T131850Z-f7fc0c6d` | `Enter` → `79060200`; `+` → `$7872=$02`, `$7A62=$FFFF`, `$033F68=$FFFF`, `R7=$F1`; `Down` → panel closes, music stops, `$7A62=$FFFF` persists, key click restores `R7=$D8`; `Help` → `R7=$D8`, `R8=$0C` (tones audible); re-carry → music resumes (`$033F68=$FFFF`, `R7=$F1`); `Enter` + `-` → `$7872=$00`, `$7A62=$0000`, `R7=$D8`. |
| `geiger-lifecycle` | `eris-spaceport-onfoot.sav` | `devices-geiger-lifecycle-20261207T132028Z-fee3430e` | `Enter` → `95060e00`, rate `0`; `+` → `$7872=$80`, rate `3`, click `R2=$30/R11=$40/R13=$09`; `NOVABOMB` carried / on Dion / destroyed → rate `0`; restored → rate `3`; `Down` → panel closes, `$7872=$80` persists, rate `0`. |
| `geiger-music-clash` | `eris-spaceport-onfoot.sav` | `devices-geiger-music-clash-20261207T132302Z-181f30e2` | Both active (`$033F68=$FFFF`, rate `3`): Geiger click overwrites YM2149 `R7` from `$F1` to `$D8` (`$7C04`). |
| `a-to-z-spaceport` | `eris-spaceport-onfoot.sav` | `devices-a-to-z-spaceport-20261207T132327Z-a5214867` | `Enter` → `38050000`, `$7A70=$025043` (`CAPITAL   ` / `SPACEPORT `), plane-2 ink `77`/`114` pixels in both buffers; `+`, `-`, `*`, `1` all ignored. |
| `a-to-z-f10-out-of-range` | `eris-spaceport-onfoot.sav` | `devices-a-to-z-f10-out-of-range-20261207T132357Z-1b97101d` | `Enter` → `CAPITAL   ` / `SPACEPORT `; `Help` + `F10` → space (`$7AAE=2`), `$7A70=$04D9F2` (`  OUT OF  ` / `  RANGE   `), live-redrawn in both buffers (`57`/`72` pixels). |
| `sights-onfoot` | `eris-spaceport-onfoot.sav` | `devices-sights-onfoot-20261207T132426Z-a26f6f99` | Carried → both 8×2 bars (`x=144..151`, `168..175`, `y=67..68`) are palette index `12` on `$68000` and `$78000` with 16-pixel centre gap clear; `Down` → both buffers cleared. |
| `sights-aboard` | `boarded-limo.sav` | `devices-sights-aboard-20261207T132453Z-1b40ae8d` | Carried aboard (`$7AAE=0`) → identical 8×2 bars in palette index `12` on both `$68000` and `$78000`. |

## Source ranges

Half-open ranges in the pinned first-world RAM, hashed by `devices-and-sights-probe.py decode`:

| Range | Purpose | SHA-256 |
| --- | --- | --- |
| `$04C6B2`–`$04C700` | Geiger click (`$7C04` → `R7`) | `6b62f4a8fe478cd8cd558575f142490fd7ab225200b8a980c06bc313567eebf8` |
| `$04C814`–`$04C8D2` | Geiger rate | `b208c21c06afa16e55dc37a182aa337863067a3bfddc5696eb3766ef311f19ae` |
| `$04D2C4`–`$04D3AE` | Open table | `dab478903c040ebe5c8bf1c81c84b3254fdb7d21ebc64396c398a81c1511b704` |
| `$04D420`–`$04D4D0` | Switch handler | `bf7ffce3067f363b32abe0dafcee52e42dbe75e0e193b9c95276069714d88714` |
| `$04D90E`–`$04D96A` | Per-pass panel refresh (`$04C814` caller) | `054df314e905e1cbd350bad2bb3bf4702b69c3472a5a93a767573e7ff52317d8` |
| `$04D992`–`$04D9D4` | Switch ON/OFF indicator drawer | `a5695ecdaf5b613397af5a553d87d654cae2ba952f281f9e49b32d1032d53299` |
| `$04D9D4`–`$04DA42` | A TO Z layout, `$04D9F2` fallback, `$04DA06` drawer | `52a7d011cb24525bb86f36386831e6c0b55cd6875b00c5bad1ede990940c5e8a` |
| `$04E21E`–`$04E23A` | A TO Z `OUT OF RANGE` reset | `1a6afcf3b270f4c53ebb286872b23293e6fdb276cd515851310516157bf52a3f` |
| `$051902`–`$05193E` | SIGHTS test and crosshair drawer | `79363f0886b622d01ec30499778cbd473080979296f861d6e8cf44200e578086` |
| `$051D26`–`$051D74` | Geiger tick | `14a39ee31750f1c5a88fd4882955be2e04cb58aadbfa56a046bd7a2ecc20b38a` |
| `$054BF8`–`$054C88` | Cell-change `$7A70` updater | `2202928d257763eaea3998999c287581ba50e1fe64b7931a7f90c7dc0d1d3739` |
| `$0594A4`–`$0594D2` | GHETTOBLASTER music gate | `52f69e1a1f4f1d1476f5a7cd836d24e9488fa3ac3e13dac6eeced8fbeed271bc` |

## What this means for the port (#1213)

These are recommendations for `#1213`, not decisions this note makes:

1. **Mode-6 switch rows (`web/src/damocles/headCommands.ts`, `session.ts`):** add `GHETTOBLASTER`
   (slot `121`, index `0x02`, colours `0x404`/`0x737`, title `GHETTOBLASTER`) and `GEIGER COUNTER`
   (slot `149`, index `0x0E`, colours `0x640`/`0x760`, title `GEIGER COUNTER`) to `SWITCH_ROWS`.
   Persist both switch bits in `$7872` across drop/re-take and Save/Resume (migrating forward from
   the previous schema with both bits clear). Gate `GHETTOBLASTER` music playback on both switch bit
   1 and slot 121 carried; gate `GEIGER COUNTER` rate on switch bit 7, slot 149 carried, and
   `NOVABOMB` placed (not carried, not destroyed) on the player's current Body.
2. **Audio interactions (`psg.ts`):** `psg.ts` already implements the music player and Geiger click.
   On the ST, both dropping and switching off `GHETTOBLASTER` restore `R7` via the key click, so
   message tones continue working normally; during simultaneous music + Geiger playback, the Geiger
   click's `R7` write matches the ST's `$7C04` overwrite behaviour if driven through the same PSG
   sink.
3. **`A TO Z COMPUTER` (mode 5):** add slot `56` (`mode 5`, colours `0x036`/`0x257`) to
   `headCommands.ts` with all non-Enter keypad keys ignored. Drive its two 10-character centre-box
   rows (`centre5Text`) from `payload/damocles/panel.json`'s `aToZ` table: the current workspace
   group's matching cell entry, falling back to the group's header, and to `aToZ.fallback`
   (`['  OUT OF  ', '  RANGE   ']`) on empty groups or in space.
4. **`SIGHTS` (slot 57):** render the two centred 8×2 crosshair bars (`x = 144..151` and
   `168..175`, `y = 67..68` in 320×136 viewport coordinates, palette index 12) as a viewport
   overlay whenever slot 57 is carried (on foot, aboard, and in space) in both Authentic and
   Enhanced views (ADR 0082).

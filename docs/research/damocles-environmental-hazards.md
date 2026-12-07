# Damocles Environmental Hazards, protective suits, and live Temperature/Pressure gauges

Working-Authority Evidence recovered 2026-12-07 for [#1209](https://github.com/odogono/mercenary/issues/1209) (part of [#1206](https://github.com/odogono/mercenary/issues/1206)).
This note establishes Damocles's per-Body temperature and pressure formulas, the Environmental Hazard evaluator (`$0543FA`) and its four callers, the 500-VBL survival countdown and **Damocles Death State** (`$050F0E`), high-pressure emergency escape (`$05581C`), protective item checks, indoor/aboard shielding, and the live **Benson Panel** Temperature (`T`, `$787E`) and Pressure (`P`, `$7880`) gauges (`$0527CC`).

## Evidence and method

Primary inputs:

- Pinned first-world RAM `research/damocles-st/work/observe-first-world-20260818T101013Z-c5a32b7d/observed.ram` (SHA-256 `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967`).
- All 28 rehosted ordinary-route memstates under `research/damocles-st/snapshots/rehosted/`.
- Probe script `research/damocles-st/scripts/environmental-hazard-probe.py` (`decode`, `checkpoint`, `timeline`).
- Pinned evidence logs in main-checkout-linked `restricted/damocles-1209/`:
  - `restricted/damocles-1209/decode.json` (`5123d965c9706aac92cad5a165d1587cb60ba1f53131e1b9620f48f4e411248f`)
  - `restricted/damocles-1209/checkpoint-result.json` (`e7787bfae4fced3656106c3e6df21a4ba984a891a3de72366dca91df0639628d`, 22/22 passing 68000 cases, run `env-hazard-checkpoint-20261207T181652Z-94ae1362`)
  - `restricted/damocles-1209/timeline-result.json` (`95386710f9fee2d270c1ba7434381e895b10aad9bbbfef1b0043a88f2fe01f50`, 3/3 passing live-interrupt Hatari runs, run `env-hazard-timeline-20261207T165115Z-c78f5723`)

Code and table window hashes in `observed.ram`:

| Window | Address range | SHA-256 |
| --- | --- | --- |
| Per-Body environmental table (31 × 4 bytes) | `$00865C..$0086D8` | `b7905a19407e6207b2648386fb78677e6b9566a68364568295b89e07025791f6` |
| Hazard evaluator (`$0543FA`) | `$0543FA..$05449C` | `ecbaf1d1f192eb48d12b9a6ecd6ee3512edfdb58dfafc32d5f7c6f4050bb79df` |
| Temperature/pressure calculator (`$058F2C`) | `$058F2C..$058F64` | `2ac0ae2caba454eb845575f318736669fb77c45c3e301d43406c6c907c18d97f` |
| Hazard ticker & death loop (`$050F0E`) | `$050F0E..$051036` | `91d69500da7a5070a43d1bf20698df8d302e17e18c95360f405a9ac0715bdc37` |
| High-pressure emergency escape (`$05581C`) | `$05581C..$055868` | `26bc3e9b36b26c9445ba541c0d9a27edf4a4ce805225c19fe98ed10a3dfcc5cd` |
| Per-VBL gauge writer (`$0527CC`) | `$0527CC..$052938` | `9c32c3a5aed27d46bbc4ea09eb02e5c5412e56536c0fb568823e9db5276a8552` |

## Per-Body environmental table (`$00865C`)

On Body Entry (`$05929E..$0592DC`), with `a0 = 4 × sourceIndex` and `a1 = $5F40 + a0`, the instruction `move.l $271c(a1), $794a.w` loads four bytes from `$00865C + 4 × sourceIndex` into `$794A..$794D`:

- `$794A` (byte 0): **sea flag** (`$FF` = sea present / splash on sea touchdown, `$00` = no sea). Only `DION`, `GAEA`, `ERIS`, `VESTA`, and `PERSEUS` carry `$FF`.
- `$794B` (byte 1): **day temperature** (used when `$7A4E ≠ 0`).
- `$794C` (byte 2): **night temperature** (used when `$7A4E = 0`).
- `$794D` (byte 3): **surface pressure** (also tested by `$050592`/`$0505B8` for atmosphere/starfield visibility).

Entering space (`$05587A`) executes `clr.l $794a.w`, zeroing all four bytes so space always reads `T = 0`, `P = 0`. All 30 physical Bodies are now exported into `payload/damocles/system.json` (`bodies[].environment` and top-level `environment`) by `damocleslab/system.py`.

| Index | Body | Sea (`$794A`) | Day T (`$794B`) | Night T (`$794C`) | Surface P (`$794D`) | Hazards at surface |
| ---: | --- | :---: | ---: | ---: | ---: | --- |
| 0 | DIALIS | — | 22 | 22 | 0 | No air |
| 1 | ICARUS | — | 64 | 39 | 0 | No air, Too hot (day & night) |
| 2 | MIDAS | — | 43 | 35 | 0 | No air, Too hot (day & night) |
| 3 | ACHERON | — | 43 | 35 | 0 | No air, Too hot (day & night) |
| 4 | DION | `$FF` | 26 | 25 | 24 | None |
| 5 | ATROPOS | — | 31 | 27 | 0 | No air |
| 6 | CLOTHO | — | 31 | 27 | 0 | No air |
| 7 | LACHESIS | — | 31 | 27 | 0 | No air |
| 8 | GAEA | `$FF` | 26 | 26 | 16 | None |
| 9 | CRONUS | — | 29 | 22 | 0 | No air |
| 10 | CYCLOPES | — | 29 | 22 | 0 | No air |
| 11 | ERIS | `$FF` | 24 | 23 | 36 | None |
| 12 | SOLON | — | 24 | 22 | 3 | No air |
| 13 | THEON | — | 27 | 18 | 0 | No air, Too cold (night) |
| 14 | VESTA | `$FF` | 24 | 23 | 12 | None |
| 15 | METIS | — | 25 | 23 | 3 | No air |
| 16 | LUCAN | — | 27 | 18 | 0 | No air, Too cold (night) |
| 17 | LOGOS | — | 23 | 20 | 11 | Too cold (night) |
| 18 | AURORA | — | 22 | 6 | 0 | No air, Too cold (night) |
| 19 | TRITON | — | 14 | 14 | 120 | Pressure > 64 (escape), Too cold |
| 20 | PAN | — | 18 | 14 | 2 | No air, Too cold |
| 21 | THALIA | — | 18 | 15 | 3 | No air, Too cold |
| 22 | JUNO | — | 4 | 4 | 180 | Pressure > 64 (escape), Too cold |
| 23 | BACCHUS | — | 17 | 16 | 11 | Too cold (day & night) |
| 24 | JASON | — | 8 | 4 | 0 | No air, Too cold |
| 25 | TOLOSA | — | 17 | 12 | 5 | No air, Too cold |
| 26 | PERSEUS | `$FF` | 6 | 5 | 7 | No air, Too cold |
| 27 | MENTOR | — | 9 | 2 | 0 | No air, Too cold |
| 28 | SAPPHIRE | — | 6 | 2 | 0 | No air, Too cold |
| 29 | DAMOCLES | — | 22 | 22 | 0 | No air |
| 30 | VOID *(sentinel)* | — | 0 | 0 | 0 | *(always indoors)* |

## Temperature (`$787E`) and Pressure (`$7880`) formulas (`$058F2C`)

`$058F2C` is called from two sites:

1. `$0594D2`: the main loop's common tail (`$05948C`), reached on **every pass** whether on foot (`$7AAE = 1`), aboard on a Body (`$7AAE = 0`), or in space (`$7AAE = 2`).
2. `$054404`: inside the hazard evaluator `$0543FA`, right before testing thresholds.

Exact arithmetic:

- **Pressure (`$7880`)**:
  - `altHi = u16($7AB6)` (the high word of the player's 32-bit Y coordinate `$7AB6..$7AB9`).
  - `$058F32..$058F3A` computes `d1 = (0x0100 - altHi) & 0xFFFF` (16-bit wrapped `SUB.W`) and branches on `BMI` (bit 15 of `d1` set, i.e. `d1 >= 0x8000`, which corresponds to `257 <= altHi <= 0x8100` unsigned, or signed `altHi > 256`).
  - When `BMI` is taken, `d0` stays `surfacePressure` in its low word (`0` in its high word), so `SWAP` yields `P = 0`.
  - Otherwise `mulu.w d1, d0; asl.l #8, d0; swap d0` computes `P = (surfacePressure * d1) >> 8` (unsigned 16×16 multiply, shifted left 8 and swapped). Because `SUB.W` wraps in 16 bits, negative signed `altHi` values (such as `altHi = $FFFF`) produce `d1 = 257` (positive), yielding `(36 * 257) >> 8 = 36` on ERIS rather than `0`.
  - Stored in `$7880`.
  - If `P > 64` (`cmpi.w #$40, d0; bgt.w $5581c`), jumps to **Emergency Escape** (`$05581C`) and returns from there (note: temperature `$787F` is not updated on the escape path).
- **Temperature (`$787E`)**:
  - Day/night selector `$7A4E` is written by the sky pass (`$050586` sets `$FFFF` for day, `$0505A0` clears to `$0000` for night). There are no interior or altitude temperature modifiers.
  - `$058F54`/`$058F5C` writes `$794B` (when `$7A4E ≠ 0`) or `$794C` (when `$7A4E = 0`) into the low byte `$787F` of word `$787E` (high byte stays `0`).

Confirmed by Hatari checkpoints `calc-altitude-halves-pressure` (`36 * (256 - 128) >> 8 = 18`), `calc-altitude-above-256-zero` (`altHi = 257 -> 0`), `calc-altitude-wrap-ffff` (`altHi = $FFFF -> d1 = 257 -> 36` on ERIS), and `calc-triton-alt-118-safe` (`120 * 138 >> 8 = 64`).

## High-pressure emergency escape (`$05581C`)

When `$058F2C` computes `P > 64` (possible on **TRITON**, surface pressure 120, at `altHi <= 117` — at `118`, `120 * 138 >> 8 = 64` is safe; and **JUNO**, surface pressure 180, at `altHi <= 163` — at `164`, `180 * 92 >> 8 = 64` is safe):

1. Requests system string `8` (`moveq #$8, d1; bsr.w $54808`): `PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED`. (System string slots `7` and `8` share the same offset in the `$070000` table; nothing in resident code passes `7`.) When `$7BA0` is clear, `$054808` accepts string `8` and immediately sets `$7BA0 = 1`.
2. Returns immediately if not aboard (`$7AAE ≠ 0`) or if on the ground (`$7ACA ≠ 0`).
3. Looks up the boarded craft's record at `$055C80 + craftSlot * 32` and tests `word[$1A] >= $64` (space-flight capability).
   - If `< $64`: branches to `$055862` (`moveq #$15, d1; bra.w $54808`), **requesting** system string `21` (`$15`: `VEHICLE NOT EQUIPPED FOR SPACE TRAVEL`) and returning without launching. Because `$054808` gates on `$7BA0 = 0` and step 1 just set `$7BA0 = 1` when accepting string `8`, that second request returns immediately without overwriting the **visible** string `8` (unless `$7BA0` was cleared between the two calls).
   - If `>= $64`: engages automatic space launch (`$7B0C = $FFFF`, `$7BAC = $000EF000`, `$797A = $F000`, `$7A1C = 0`, sound `$054848`).

Confirmed by Hatari checkpoints `calc-triton-alt-118-safe` (`P = 64`, no escape) and `calc-pressure-65-aboard-space-capable`, `calc-pressure-65-aboard-non-space`, and `calc-pressure-65-onfoot-no-launch` (all at TRITON `altHi = 117`, `P = 65`; note the non-space checkpoint stops at `$055862`, confirming the branch to request string `21` after string `8` raised `$7BA0`).

## Hazard evaluator (`$0543FA`), its four callers, and protective items

`$0543FA` has **exactly four callers** in resident code:

| Caller | Context |
| --- | --- |
| `$0544DA` | Leave craft (`$05449C`), right after setting `$7AAE = 1`, `$7AB0 = $8000` |
| `$054696` | Drop object (`$054520`), after clearing the dropped item's carried bit |
| `$058EC0` | Save-load / main-loop start (`$058E90`), after confirming `$7A64 ≠ 1` |
| `$059264` | Transporter arrival (`$059230`), tail-call (`bra.w $543fa`) |

Notably, **taking an object (`$0541F0`) does not call `$0543FA`**, and **day/night transitions (`$050562`) do not call `$0543FA`** (the `T` gauge updates immediately via `$058F2C`, but a standing hazard state is only re-evaluated on one of the four callers above).

When `$0543FA` runs:

1. If `$7AAE ≠ 1` (aboard craft or in space): branches to `$054458` — silences channel C (`$04C1EE`) if `$7A64` was negative (`$8000`), and clears `$7A64 = 0`, `$7A7C = 0`.
2. Calls `$058F2C` to refresh `$7880` and `$787E`.
3. Tests carried flags (bit 7 of byte `$6FAA + slot * 4`, tested via `tst.w` / `bmi`) in strict priority order:

| Priority | Condition | Countering carried slots | Warning code (`$7A7C`) | System string |
| :---: | --- | --- | :---: | --- |
| 0 | Any condition | **135** (`ACME UNIVERSAL`, `$71C6`) | *(safe — clears)* | — |
| 1 | `P <= 10` (`$7880 <= $0A`) | **134** (`$71C2`) or **144** (`$71EA`) (`PRESSURE SUIT`) | `6` | `NO AIR! YOU CAN SURVIVE FOR TEN SECONDS` |
| 2 | `T <= 20` (`$787E <= $14`) | **137** (`$71CE`, `THERMAL UNDIES`) or **124** (`$719A`, `ELECTRIC FIRE`) | `4` | `TOO COLD! YOU CAN SURVIVE FOR TEN SECONDS` |
| 3 | `T > 34` (`$787E > $22`, i.e. `>= 35`) | **136** (`$71CA`, `HEAT RESIST SUIT`) or **92** (`$711A`, `SUNSHADE`) | `5` | `TOO HOT! YOU CAN SURVIVE FOR TEN SECONDS` |
| — | None triggered | — | `0` *(clears)* | — |

On a triggered hazard (`$05447A`): stores the code in `$7A7C`, silences channel C (`$04C1EE`) if `$7A64` was already negative (`$8000`), and arms `$7A64 = 2`.

### Original Atari ST bug at `$054434` / `$05443A` (cold-protection infinite loop)

In the Working Authority binary, the two cold-protection branches at `$054434` (`6b da`) and `$05443A` (`6b d4`) are `bmi.b $54410` — branching **backward** to the pressure check (`$054410`) instead of forward to `$054440`/`$054458`:

```m68k
054428: cmpi.w #$14, $787e.w
05442E: bgt.b  $54440
054430: tst.w  $71ce.w      ; THERMAL UNDIES (slot 137)
054434: bmi.b  $54410       ; BUG: loops back to $054410!
054436: tst.w  $719a.w      ; ELECTRIC FIRE (slot 124)
05443A: bmi.b  $54410       ; BUG: loops back to $054410!
```

When `T <= 20`, no `ACME UNIVERSAL` is carried, `NO AIR` does not fire (either `P > 10` as on **BACCHUS** or **LOGOS** at night, or a `PRESSURE SUIT` is carried), and either `THERMAL UNDIES` or `ELECTRIC FIRE` is carried, the original 68000 loops `$054410 -> $054428 -> $054434/$05443A -> $054410` forever. Confirmed on Hatari in checkpoints `eval-cold-thermal-undies-loop` and `eval-cold-electric-fire-loop` (both hit `$054410` a second time). Implementation issue #1214 should treat this as a documented original bug and advance to the safe/heat check rather than hanging the browser.

## Survival countdown, indoor/aboard shielding, and Death State (`$050F0E`)

Every main-loop pass at `$0594E0`, if `$7A64 ≠ 0`, the game calls `$050F0E`:

- **`$7A64 = 1`**: jumps straight to the **Damocles Death State** (`$050F9E`), fading the palette (8 steps × 8 ticks), setting Body to `VOID` (`$7AA8 = $78`), clearing `$7880 = 0` and `$787E = 0`, setting the pause gate `$7A26 = 1`, presenting string `33` (`$21`: `YOU'RE A BIT DEAD - TO QUIT OR LOAD PRESS HELP`), and looping on HELP (`$62`) until Load or Quit.
- **Indoors shielding (`$7B34` bit 14 = 0)**:
  - `$050F18` tests `btst.b #$e, $7b34.w` (bit 6 of byte `$7B34` = bit 14 of word `$7B34`, which is `1` outdoors and `0` inside an enclosed structure region).
  - When **indoors** (`0`), if `$7A64 ≠ 2`, it sets `$7A64 = 2` (paused) and silences channel C (`$04C1EE`). Confirmed by live Hatari run `metis-indoor-pause` (12 seconds indoors on airless METIS: `$7A64` stays `2`, `$7A7C = 6`, player survives).
- **Outdoors (`$7B34` bit 14 = 1)**:
  - If `$7A64` is positive (`2`, armed/paused): starts the hazard alarm sound (`$04C16E`), presents warning string `$7A7C` (`4`, `5`, or `6`), sets `$7A64 = $8000`, and latches `$7A66 = u16($51D98)` (current VBL counter). Stepping indoors and back outdoors therefore restarts a fresh 500-VBL countdown.
  - While `$7A64` is negative (`$8000`): checks `($51D98 - $7A66) >= 500` (`$1F4`, 10 seconds at 50 Hz).
  - At 500 VBLs (`$050F7C`): silences channel C (`$04C1EE`), sets `$7A64 = 1`, presents death string `$7A7C + 26` (`$1A`):
    - `4 + 26 = 30`: `YOU'VE BEEN FROZEN` (slots `23..29` in the string table are unused aliases pointing to the same text)
    - `5 + 26 = 31`: `YOU'VE BEEN FRIED`
    - `6 + 26 = 32`: `YOU'VE BEEN SUFFOCATED`
    and falls directly into `$050F9E` (**Damocles Death State**). Confirmed by live Hatari run `bacchus-cold-death` (natural countdown from `bacchus-transporter.sav` unpaused with Space -> reaches `$7A64 = 1`, Body `$78` VOID, `$787E = 0`, `$7880 = 0`).
- **Boarding shielding (`$054368`)**:
  - Boarding a craft executes `bclr.b #7, $7a64.w` (clearing bit 15 of `$7A64`, turning an active `$8000` countdown into `$0000` safe). Boarding itself requires `$7B34` bit 14 = 1 (outdoors), where any armed hazard has already transitioned from `2` to `$8000`.

## Live Temperature (`T`) and Pressure (`P`) panel gauges (`$0527CC`)

The `P` gauge on the **Benson Panel** is **purely atmospheric pressure (`$7880`)** — never craft power (every reference to `$7880` in resident code is `$058F44`, `$054414`, `$05285A`, and `$051004`). The authored placeholder values `t: 23, p: 36` in `web/src/damocles/panelWriter.ts` were simply Eris's night temperature (23) and surface pressure (36).

`$0527CC` runs each VBL (while `$7A26 = 0`) and steps each drawn cache (`$527C6` for `T`, `$527C8` for `P`, `$527CA` for Inventory `$787C`) by one row per VBL toward its target in both screen buffers (`$7D8C2`/`$6D8C2` for `T`, `$7D95B`/`$6D95B` for `P`):

- **`T` (`$787E`)**: unsigned clamp to `0..48` (`cmpi.w #$31, d0; bcs; move.w #$30, d0`), column `x = 6`, rows `142..189`, planes 1 & 2 (bit 1 of byte `+0` and `+2`).
- **`P` (`$7880`)**: unsigned clamp to `0..48`, column `x = 313`, rows `142..189`, plane 1 (bit 6).
- **Death State freeze**: `$051002..$05100A` zeroes `$7880` and `$787E` and immediately sets `$7A26 = 1`, which halts the VBL gauge stepper, so the panel keeps its last drawn bar heights in the frozen death screen (observed in `bacchus-cold-death`: `$787E = 0, $7880 = 0`, drawn rows remain `T = 17, P = 11`).

Dual-buffer pixel verification:

- Offline `decode` verified exact bottom-aligned filled and unfilled rows in both screen buffers for all three gauges — `T` (48 rows), `P` (48 rows), and `Inventory` (`$787C`, 20 rows, drawn cache `$527CA`) — across all 28 rehosted memstates (including ICARUS clamped from `T = 64` to `48`, ERIS day `24/36` vs night `23/36`, BACCHUS `17/11`, MENTOR `2/0`).
- Live Hatari timeline `eris-gauge-step-to-48` poked `$794B = $794C = $794D = 48` on ERIS and confirmed `$0527CC` stepped both `$527C6`/`$527C8` and both screen buffers to 48 exact filled rows.

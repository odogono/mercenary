# Mercenary III: Timed Detonator, DION NORTH mine-site destruction, Bil's hostile pursuit and the *Blow it up* ending

Research for [#1172](https://github.com/odogono/mercenary/issues/1172), part of [#1171](https://github.com/odogono/mercenary/issues/1171), 2026-12-04. It recovers from the Mercenary III Atari ST ROM (`restricted/mercenary-iii-708/presentation/exact2/start.ram`, SHA-256 `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170`) and live Hatari runs on `almere` the exact mechanics needed for Chapter 10 (*Dion North: the six mine sites*, steps `10.1`–`10.5`):

1. **Timed Detonator** (slot `145` / `$91`, `openTable` mode `3`): arming, disarming, countdown, display/sound/flash feedback, reusability, the `move.l` model-table bug, and carried / too-close player death.
2. **Mine-site destruction on `DION NORTH`**: the six `structure-01a3b0` / `detail-024bcc` mine sites (`27:34`, `27:53`, `27:62`, `27:45`, `27:46`, `27:26`), outdoor `regionBlast` placement rules, the `$57DA` structure damage table, workspace rebuild, deduplication, and the `$6E90` remaining-site counter.
3. **Bil's hostile pursuit after the 2nd mine site**: Script `$79` (`121`), `flag $19`, encounter request `$2A $EF` (programme `16` / `$00FE` at `$6E62`), permanent hostile timer (`$6E86 = $FFFF`), two simultaneous `ATTACK SHIP` craft (slots `56`–`57`) and incoming shots (slots `53`–`55`), and what launching off `DION` into space clears (`$56B66` → `$511A8`).
4. ***Blow it up* game-won ending**: Script `$7A` (`122`) when `$6E90` reaches `0`, its flags (`$11`, `$16`, `$09`/`$0A`), `model_swap_b` (vacating `BIL'S CHAIR`), both the State Hero and Election Default branches, encounter suppression (`$523E8`), and the absence of any game-over / rank screen.
5. **Comparison with Damocles and export/runtime checklist for #1173**.

Each static finding was cross-checked against Damocles (`restricted/mercenary-iii-1006/damocles-first-world.ram`, [Damocles endgame](damocles-endgame.md)) under [ADR 0097](../adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md) and [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md). The Hatari probe script (`restricted/mercenary-iii-1172/endgame-probe.py`) and raw RAM captures (`restricted/mercenary-iii-1172/runs/`, synced from `almere`) stay ignored under `restricted/` in the main checkout per `research/mercenary-iii-st/README.md`.

## Outcome

- **Timed Detonator (`$4DAA6..$4DB78`, `$4E022..$4E0E4`).** Mechanically identical to Damocles's `$04D69C..$04D762` / `$04DACC` with three Mercenary III specifics:
  1. `EXPLOSIVE` slots are **`75..81`** (`$4B..$51`, 7 items total, vs Damocles's `75..83`).
  2. When the countdown reaches `0` (`$4E028..$4E050`), Mercenary III additionally fires **Script `$11` (`17`)** (`NEWSFLASH - VANDAL CANDIDATE SHOCK HORROR` / `BIL REPORTS <player> IS BOMB BLAST FREAK`, gated on election candidate `flag $0A`, one-shot `avail = $A0`) and returns before updating `$6F1A`, leaving the fuse display at `1` (`0.01`).
  3. **Original ST ROM bug (`$4DB40`, `$4DB66`):** when Mercenary III shrank the model-offset table at `[$4BD10]` (`$2EAB8`) from 32-bit longs to 16-bit words, arming (`move.l $202(a0), (a0, d0.w)`) and disarming (`move.l $200(a0), (a0, d0.w)`) kept `move.l` (`$21A8`) instead of `move.w` (`$31A8`), corrupting the adjacent `slot + 1` model word (confirmed live on Hatari: arming slot `76` turns slot `77` into `$0308` `NULL`; disarming turns slot `77` into `$2DAC` `EXPLOSIVE-ARMED!`).
- **Mine-site destruction (`$4CEF4..$4D094`, `$5B910..$5B9BE`).** All six mine sites on `DION NORTH` (`structure-01a3b0`, `detail-024bcc`) are **exterior-only** structures with no rooms, walls, or doors. To destroy one, the player must drop an armed `EXPLOSIVE` outdoors in the mine site's cell with **`charge >= 4`** and within **`gap < $10 << charge`** (`256` units at charge `4`, `512` at `5`, …, `8,192` at `9`) of `detail-024bcc`'s extent rectangle, then move farther than **`blastRadius = $40 << charge`** (`1,024` units at charge `4`) before detonation. On detonation, `$4D046..$4D088` checks `group == $1B` (`27`) against the 6-byte table at `$4D05C..$4D061` (`$34, $53, $62, $45, $46, $26`), deduplicates against `$57DA`, decrements `$6E90` (seeded to `6`), and fires Script `$79` (`121`) while `$6E90 > 0` or Script `$7A` (`122`) when `$6E90 == 0`.
- **Bil's hostile pursuit (`$76025..$76093`, `$523E0..$52552`, `$56B66` → `$511A8`).** Script `$79` (`avail = $E0`, repeatable) sets `flag $19` on the 1st mine site (newsflash only, no pursuit). On the 2nd through 5th mine sites (`flag $19` already set), it displays `BIL'S EQUIPMENT UNDER SIEGE!` and executes `$2A $EF` (`$6FF48 ← $FFEF`, programme `16`). Because passive count `$6E60 = 0`, `$52424` immediately advances to hostile pair `$6E62` (`count = 5`, `type = $FE`), sets permanent timer `$6E86 = $FFFF`, sets `$6FF48 = $00FE`, swaps slots `56..58` to `ATTACK SHIP` (`$31140`), and spawns two simultaneous hostile craft (slots `56` and `57`, trajectories `$5232E` and `$52354`). Launching off `DION` into space (`$56B28`) calls `$511A8`, which clears `$6FF48 = 0` and despawns slots `56..59`, while leaving `$6E62` and `flag $19` intact so subsequent mine sites `3..5` re-trigger pursuit.
- ***Blow it up* game-won ending (`$76094..$76102` → `$75F0A..$75FA0` → `$75C53..$75D24`).** Destroying the 6th mine site decrements `$6E90` to `0` and fires Script `$7A` (`122`, `avail = $A0`). It announces `NEWSFLASH - BOMBS BLAST BIL'S PLANS` / `DION NORTH MINING EQUIPMENT TOTALLY DESTROYED`, sets `flag $11` and universal win `flag $16`, disables scripts `$05`/`$06`, runs `$28 model_swap_b` (slot `97` → `BIL'S CHAIR`, slot `218` → `NULL`), and branches on `flag $0A` (election candidate) between `MERCENARY DECLARED STATE HERO` / `MERCENARY WINS FREEDOM OF GAMMA SYSTEM` (confirmed live) and `<player> WINS ELECTION ON BIL'S DEFAULT` + Ex-President Margaret's congratulations (from static ROM disassembly; the live candidate capture ended at `NEWSFLASH CONTINUES:` before the branch completed). Setting `flag $16` (`$7271` bit 6) causes `$523E8` to call `$511A8` and permanently suppress all encounters (static ROM disassembly; neither win capture had an active pursuit). As in Damocles, there is **no game-over or rank/score screen** — play continues normally.

---

## 1. Timed Detonator (slot `145` / `$91`, `openTable` mode `3`)

### Panel input and arming (`$4DAA6..$4DB78`)

`TIMED DETONATOR` (slot `145` = `$91`, initially at `ERIS · CAPITAL CITY · 14-05`) has an `openTable` row (`$4D6EA`, exported in `payload/dion/tourcraft/presentation/head.json`) with `mode = 3`. Its key handler lives at `$4DAA6..$4DB78` (counterpart of Damocles `$04D69C..$04D762`):

| Input (ST scancode) | Guard | Effect | ROM address |
| --- | --- | --- | --- |
| Keypad `0`–`9` (`$67..$70` via `$4D80C`) | `$70EA == 0` (disarmed) | Writes charge digit `0..9` to byte `$6F16`, refreshes charge display (`$4E0CA`), key click (`$55B6A`) | `$4DAB8..$4DAD3` |
| Keypad `+` (`$4E`) | `$70EA == 0` (disarmed) | Adds `5` s to word `$6F1A`, clamped to `595` (`$0253` = `9.55`), refreshes `M.SS` fuse display (`$4E022`), key click | `$4DAAC..$4DAEE` |
| Keypad `-` (`$4A`) | `$70EA == 0` (disarmed) | Subtracts `5` s from word `$6F1A`, clamped to `0` (`0.00`), refreshes fuse display (`$4E022`), key click | `$4DAB2..$4DB03` |
| Keypad `*` (`$66`) | `$4E394 == 0` (inventory scroll idle) and carried head `$563E` in `$4B..$51` (`75..81`) | **If disarmed (`$70EA == 0`):** sets `$70F4 ← slot * 4`, `$70EA ← 1`, sets deadline `$6F18 ← ($6FD0 + $6F1A) & $FFFF`, swaps model to index `257` (`EXPLOSIVE-ARMED!`, `$31864`), refreshes inventory (`$4E45E`), key click.<br>**If armed (`$70EA != 0`) and head matches `$70F4`:** clears `$70EA ← 0`, restores model to index `256` (`EXPLOSIVE`, `$3180C`), refreshes inventory, key click.<br>**Otherwise** (head not an `EXPLOSIVE`, or another `EXPLOSIVE` while one is already armed, or inventory scrolling): displays system message `$0D` (`SELECT EXPLOSIVE IN INVENTORY WINDOW TO ARM`) via `$55B00`. | `$4DB04..$4DB78` |

The detonator does **not** require dropping an `EXPLOSIVE` first: the player arms the `EXPLOSIVE` while it is at the head of the Carried Stack (`$563E`), then drops it (`$50`) at the target and moves to a safe distance.

### Original ST `move.l` model-table bug (`$4DB40`, `$4DB66`)

In Damocles, the model offset table at `[$4BD10]` uses 32-bit longs (`+$400` / `+$404`). Mercenary III compacted the table at `$2EAB8` to 16-bit words (`+$200` = `$2D54` `EXPLOSIVE` at `$3180C`, `+$202` = `$2DAC` `EXPLOSIVE-ARMED!` at `$31864`, `+$204` = `$0308` `NULL` at `$2EDC0`) and added `lsr.w #1, d0` at `$4DB34`/`$4DB64`, but left the writes as `move.l` (`$21A8`):

- `$4DB66`: `21A8 0202 0000` (`move.l $202(a0), (a0, d0.w)`) writes `$2DAC` into `slot` **and `$0308` (`NULL`) into `slot + 1`**.
- `$4DB40`: `21A8 0200 0000` (`move.l $200(a0), (a0, d0.w)`) writes `$2D54` into `slot` **and `$2DAC` (`EXPLOSIVE-ARMED!`) into `slot + 1`**.
- By contrast, the post-Load restore at `$59BC6` correctly uses `31A8 0202 0000` (`move.w $202(a0), (a0, d0.w)`).

This bug was confirmed live in `detonator-and-site1` (`v6970` and `v7030`): arming slot `76` changed `models[76..77]` from `($2D54, $2D54)` to `($2DAC, $0308)`; disarming changed them to `($2D54, $2DAC)`.

### Countdown, expiry, audio/visual feedback, and reusability (`$5322E`, `$4E028..$4E0BC`, `$4D35A`)

- **1-second tick (`$5322E` → `$4E028`):** once per second while `$70EA != 0`, `$4E028` computes `d0 = ($6F18 - $6FD0)` (signed 16-bit seconds left).
  - While `d0 > 0`: stores `d0` into `$6F1A`, formats `M.SS` into `$4E01E` and `$B2E0`, and redraws the centre-panel fuse digits when mode `3` is open (`$6F0F == 3` and `$53950 == 0`).
  - When `d0 <= 0` (`$4E032..$4E050`):
    1. Clears `$70EA ← 0` (disarms — the detonator is immediately **reusable** across all 6 mine sites; `$6F16` keeps its charge digit and `$6F1A` stays at `1` because `$4E050` jumps out before `$4E058`).
    2. Starts detonation sound programme **`$4C9D8`** at priority **`3`** (`$7110 ← 3`, `$4BF54 ← $4C9D8`).
    3. Arms blast execution for the next main-loop pass: **`$6EE4 ← $FFFF`**.
    4. Fires **Script `$11` (`17`)** via `jmp $55A1A` (if election candidate `flag $0A` is set, displays `NEWSFLASH - VANDAL CANDIDATE SHOCK HORROR` / `BIL REPORTS <player> IS BOMB BLAST FREAK`, adjusts `$6EAA` by `$93`, and schedules `$754C9` poll update `$07` after `$0BB8` = 3,000 ticks; one-shot `avail = $A0`).
- **Main-loop blast dispatch (`$5A480` → `$4D35A` → `$4CEF4`):** on the next pass, `$6EE4 < 0` branches to `$4CEF4` (detonation). Afterwards, `$4D0AC..$4D11E` starts the 3D explosion debris particle burst (`$6EE2 ← $FF`, `$6EE4` counts down debris passes at `$4D35E`).
- **Screen flash (`$4CFA8`):** when the blast occurs on the player's current Body (`$713C == $681C(a0)`), `$4CFA8` writes a flash word to `$53020`. Like Damocles (`$04CBEC`), Mercenary III suffers from an 8-bit PC-relative displacement truncation (`+$36` instead of `-$CA`), reading code words at `$4CFE0 + 2 * charge` instead of the intended flash table at `$4CEE0..$4CEF3`:

| Charge | Intended (`$4CEE0 + 2c`) | Actual ST read (`$4CFE0 + 2c`) | `blastRadius` (`$40 << c`) | Outdoor `regionBlast` gap (`$10 << c`) |
| ---: | :---: | :---: | ---: | ---: |
| `0` | `$8000` | `$FE84` | `64` | — (`charge < 4`) |
| `1` | `$A000` | `$11F8` | `128` | — |
| `2` | `$A800` | `$6844` | `256` | — |
| `3` | `$AA00` | `$7112` | `512` | — (keyed door only) |
| `4` | `$CCAA` | `$42B8` | `1,024` | `256` |
| `5` | `$ECAA` | `$6844` | `2,048` | `512` |
| `6` | `$ECCA` | `$4238` | `4,096` | `1,024` |
| `7` | `$EECA` | `$6445` | `8,192` | `2,048` |
| `8` | `$EEEA` | `$0C38` | `16,384` | `4,096` |
| `9` | `$EEEE` | `$0003` | `32,768` | `8,192` |

### Player death when carrying or too close (`$4CEFA..$4CF6C`)

1. **Carried at detonation (`$4CEFE`, bit 7 of `$641E(a0)` set):** removes the `EXPLOSIVE` from the Carried Stack (`$4CE82`), computes `regionBlast` at the player's pose (`$5B910`), displays system message **`$22`** (`OOPS! - YOU'VE BLOWN YOURSELF UP`) via `$55B18`, plays death sound **`$4CB32`** (`$7110 ← 3`), and **still falls through to `$4CF3A`** (so the blast destroys nearby objects/structures and sets `$70F8 ← 1`).
2. **Dropped, player caught in blast (`$4CFE2`, `$4CF3C..$4CF68`):** `$4CEF4` first copies the player's pose into slot `10` (`$0A`, `$5844/$5C44/$6044/$6844`) via `$59DD2`. During `$4CDB0`, if slot `10` is on the same Body and either (a) within `blastRadius = $40 << charge` on all three axes (`$5532E`), or (b) indoors (`$681D != 0`) in the same cell (`$681F == $6947`) with `regionBlast` (`$70F0`) set, `$4CDB0` clears `$6844` to `0`. `$4CFE2` copies `$6844` into `$7112`; when `$7112 == 0`, `$4CF42` displays system message **`$23`** (`YOU WERE TOO CLOSE - YOU'VE BEEN BLOWN UP`), plays death sound **`$4CB32`**, sets **`$70F8 ← 1`** (dead, entering the `YOU'RE A BIT DEAD - TO QUIT OR LOAD PRESS HELP` loop), writes flash `$AAAA` to `$53020`, and clears `$6EE4`.

---

## 2. Mine-site destruction on `DION NORTH`

### The six mine sites (group `27` / `$1B`, `DION NORTH`)

Verified against `payload/dion/tourcraft/promotion.json`, `geometry/structure-01a3b0.json`, `geometry/detail-024bcc.json`, and the 6-byte ROM target table at **`$4D05C..$4D061`** (`34 53 62 45 46 26`):

| # | Name | Group:Cell | `bodyCell` | `origin` | Structure slot / variant | Detail | Workspace word (`$4CF0 + 4c`) |
| ---: | --- | :---: | :---: | :---: | --- | --- | :---: |
| 1 | `BIL'S MINE SITE NO 1` | `27:$34` (`52`) | `[3320, 1381]` | `[32768, 32018]` | `slot-122` (`scale=-3,-3`) | `detail-024bcc` | `$007A` |
| 2 | `BIL'S MINE SITE NO 2` | `27:$53` (`83`) | `[3319, 1383]` | `[32768, 33518]` | `slot-205` (`scale=3,3`) | `detail-024bcc` | `$00CD` |
| 3 | `BIL'S MINE SITE NO 3` | `27:$62` (`98`) | `[3318, 1384]` | `[32768, 33518]` | `slot-205` (`scale=3,3`) | `detail-024bcc` | `$00CD` |
| 4 | `BIL'S MINE SITE NO 4` | `27:$45` (`69`) | `[3321, 1382]` | `[32768, 33518]` | `slot-205` (`scale=3,3`) | `detail-024bcc` | `$00CD` |
| 5 | `BIL'S MINE SITE NO 5` | `27:$46` (`70`) | `[3322, 1382]` | `[32768, 33518]` | `slot-205` (`scale=3,3`) | `detail-024bcc` | `$00CD` |
| 6 | `BIL'S MINE SITE NO 6` | `27:$26` (`38`) | `[3322, 1380]` | `[32768, 32018]` | `slot-122` (`scale=-3,-3`) | `detail-024bcc` | `$007A` |

There are **no other mine sites or destructible targets** involved in the *Blow it up* path: `$4D046..$4D05A` matches exclusively `group == $1B` and those 6 cell bytes.

### Where the `EXPLOSIVE` must be dropped (`$559C6` → `$5B910..$5B9BE`)

`structure-01a3b0` has **no interior rooms, no walls, and no doors** — all four of its regions carry `flags = $C000` (exterior-only) around the mine headframe. Dropping an armed `EXPLOSIVE` (`$559C6`: `$70EA != 0` and dropped slot `== $70F2`) calls `$5B910`:

- **Indoors (`d0 = $681D != 0`):** `$70F0` (`regionBlast`) is set to `$FF00` iff `charge >= 4`.
- **Outdoors (`d0 == 0`, the case for all six mine sites):** requires **`charge >= 4`** (`$5B928: cmpi.b #3, d6; ble $5B974`) AND measures `gap = max(gapX, gapZ)` between the player's `(X, Z)` (`$7148`, `$7150`) and the bound Building detail's extent rectangle at `[$6FA2]` (`detail-024bcc`: base `x ∈ [-150, 150], z ∈ [50, 450]`, scaled by `±3` around `origin`). `$70F0` is set to **`$FF00`** iff **`gap < $10 << charge`** (`256` at charge `4`, `512` at charge `5`, …, `8,192` at charge `9`).
- **Drop-time cell binding:** `$5599A` writes `group` (`$6FDF`) to `$641D(a0)` and `$559C0` writes `cell` (`$71F5`) to `$681F(a0)`. The blast matches the mine site purely via those `(group, cell)` bytes + `$70F0 < 0`.

### State changes on detonation (`$4CFB0..$4D094`)

1. **Object consumption (`$4CFD2..$4CFD6`):** the armed `EXPLOSIVE`'s `$681C(a0)` and `$641D(a0)` are cleared to `0` (permanently removed from play).
2. **Resident sweep (`$4CDB0..$4CE62`):** clears every resident on the same Body within `blastRadius = $40 << charge` (or same cell if indoor + `regionBlast`). Note: `$4CE4E..$4CE5C` retains Damocles's stacked-explosive Body-killer check (`charge == 9` and `>= 7` other `EXPLOSIVE`s in `$4B..$51` cleared), which is unreachable in Mercenary III because only 7 `EXPLOSIVE`s exist in total (1 armed + at most 6 others). `NOVAGEN SAFE` (slot `$66`) at `charge <= 3` sets `$70F6 ← $FFFF` as in Damocles.
3. **Structure damage table (`$57DA`, `$4CFF0..$4D044`):** requires `charge >= 3`, `group != 0`, `cell != 0`. Scans up to **9** six-byte entries starting at `$57DA` (`$57D4 + 6`, overwriting entry 8 if full). Entry 0 is **pre-populated at game start** with `08 32 00 00 00 00` (group `8`, cell `$32` — leaving 8 free entries for play). With `$70F0 < 0` (`regionBlast`), writes `(group, cell, $0000, $00, $00)`. (With `$70F0 >= 0` and `$70EC != 0`, writes a keyed-door unkey entry `(group, cell, $8000 | key, floor, doorSlot)` applied at `$5AF26`.)
4. **Mine-site counter & deduplication (`$4D046..$4D088`):**
   - Checks `group == $1B` (`27`) and `cell ∈ {$34, $53, $62, $45, $46, $26}` (`$4D05C..$4D061`).
   - Walks backwards from the newly written `$57DA` entry to `$57DA` comparing the `(group, cell)` word (`$4D062..$4D074`); if already present, skips counting/scripting.
   - Otherwise: loads `d1 = $79` (`121`), executes **`subi.w #1, $6E90.l`** (`$6E90` starts at `6` in `start.ram`), replaces `d1 = $7A` (`122`) if `$6E90 == 0`, and calls `$55A1A` to fire script `d1`.
5. **Immediate workspace removal (`$4D08A..$4D094`):** calls `$4F0F2` (workspace builder, whose tail `$4F2DC..$4F302` replays every `$57DA` entry with `word >= 0` by zeroing `(a3, cell * 4)` in `$4CF0`), then `$55E48` and `$53C2A`. The mine site disappears immediately from the scene (no rubble model; cell structure word becomes `$0000`, ground remains).

---

## 3. Bil's hostile pursuit forces (after the 2nd mine site)

### Exact trigger: Script `$79` (`121`, `$76025`, `avail = $E0`)

Script `$79` is repeatable (`avail = $E0`, bit 6 set) and is fired by `$4D076` on mine sites `1..5`:

- **1st mine site (`flag $19` clear):**
  - `$76029`: `set_flag $19`
  - `$7602D`: `NEWSFLASH - EXPLOSION REPORTED DION NORTH`
  - `$76046`: `AWAIT FURTHER DEVELOPMENTS`
  - `$7605C`: jumps to shared epilogue `$766BF`. **No encounter is requested.**
- **2nd, 3rd, 4th, and 5th mine sites (`flag $19` already set):**
  - `$76061`: `NEWSFLASH - FURTHER EXPLOSION REPORTED`
  - `$76078`: `BIL'S EQUIPMENT UNDER SIEGE!`
  - `$7608F`: **`$2A $EF`** → writes **`$FFEF`** into encounter request word `$6FF48` (`$52FF2..$52FFC`).
  - `$76091`: jumps to shared epilogue `$766BF`.

### Hostile encounter activation and behaviour (`$523E0..$52552`, `$52056..$52102`)

On the next encounter tick (`$523E0`):

1. **`$5240A..$52446`:** `$6FF48 = $FFEF < 0` → `not.w d0` gives programme offset **`16`** (`$10`). Reads pair table `$6E50 + 16 = $6E60`:
   - `$6E60` (passive half) has **`count = 0`**, `byte1 = $01`.
   - Because `count == 0`, `$52424` sets **`$6E86 ← $FFFF`** (permanent hostile timer — `$523FA: ble $52400` never decrements a negative timer!) and advances `a0 += 2` to **`$6E62`** (hostile half): **`count = 5`**, **`byte1 = $FE`** (`-2`).
   - Writes **`$6FF49 ← $FE`** (`$6FF48 = $00FE`), **`$6E8D ← 5`** (`spawnBudget`), and **`$6E88 ← $6E62`** (pair cursor).
2. **Spawning (`$52056..$5209C`):** `$6FF48 = $00FE` (`d0` low byte `= -2`) selects hostile actor list **`$523BC`**:
   - **2 simultaneous hostile craft:** slot `56` (`$E0`, trajectory **`$5232E`**) and slot `57` (`$E4`, trajectory **`$52354`**).
   - Copies hostile model **`$282(a2)`** (`$2688` → **`$31140`**, `  ATTACK SHIP   `) into slots `56..58` (`$70/$72/$74` of `$2EAB8`).
   - Spawns up to `5` craft total (`$6E8D`), keeping 2 active at once (live `site2-and-pursuit` at `v8000`: `encBudget` drops `5 → 3`, slots `56` and `57` both active with `body = 16`).
3. **Hostile firing and damage (`$52448..$52544`):**
   - When the player is outdoors (`$7142 == 0`) and not cloaked (`$6682` bit 7 clear) and an `ATTACK SHIP` is within **`$3000`** (`12,288` units per axis, `$5245C`), it allocates an incoming shot in slots **`53..55`** (`$D4..$DC`) with lifespan **`32`** (`$20`), aimed at the player's eye (`$52576`), and plays shot sound **`$4CA62`** (`$7110 ← 3`).
   - Each tick (`$524B8`), active shots check an inclusive **`$40`** (`64`-unit) box against the player (`$524CA`). On hit (`$524E2`): plays hit sound **`$4CA84`**, flashes `$AAAA` / palette `$110`:
     - If carrying `SHIELD` (`$6722` bit 7 set) with charges remaining (`$6ECA > 0`): decrements `$6ECA` and displays system message **`$34`** (`YOU'VE BEEN ZAPPED   -   ^3 SHIELDS LEFT`).
     - Otherwise: displays system message **`$30`** (`YOU'VE BEEN ZAPPED`), sets **`$70F8 ← 1`** (dead), and clears `$6FF48 ← 0`.

### What happens when launching off `DION` into space (`$56B28..$56B6A`, static ROM disassembly)

*Note: this subsection is derived from static 68000 ROM disassembly and was not exercised in a live mid-pursuit launch capture in §5.*

Pressing `Escape` (`$01`) in flight runs `$56B28`, which transitions to space (`$7142 ← 2`, `$715A ← $FFFFFFFF`, arrival hold `$71A2 ← 50`) and at **`$56B66`** calls **`bsr.w $511A8`**:

- `$511A8` clears **`$6FF48 ← 0`** and zeroes `$5492` (life), `$681C` (assocB), and `$641D` (assocA) for all four encounter actor slots **`56..59`** (`$E0..$EC`).
- It does **not** clear `$6E62` (the remaining spawn count stays `5` unless craft were shot down) and does **not** clear `flag $19`.
- Therefore, launching into space immediately ends the active pursuit; returning to `DION NORTH` and destroying mine site `3`, `4`, or `5` fires Script `$79` again (`$2A $EF`), re-triggering Bil's hostile pursuit until either all `5` craft in `$6E62` are destroyed or mine site `6` wins the game.

---

## 4. *Blow it up* game-won ending (all 6 mine sites destroyed)

### Exact trigger and full ROM script: Script `$7A` (`122`, `$76094`, `avail = $A0`)

When the 6th distinct `DION NORTH` mine site is destroyed, `$4D078` decrements `$6E90` from `1` to `0`, switches `d1` from `$79` to **`$7A`** (`122`), and calls `$55A1A` immediately on detonation (no landing or exit delay; if Script `$11` is running for an election candidate, `$7A` queues behind it because `avail = $A0`).

Complete decoded flow from ROM (`$76094` → `$75F0A` → `$75C53`, zero hand-typed strings):

| Address | Opcode / Action | Exact ROM text / effect |
| --- | --- | --- |
| `$76094` | `clear_flag $0D`; `if_flag $16 → $760DB` | If already won (`flag $16` set): prints `NOT MUCH POINT REALLY - YOU'VE WON ALREADY`, waits `150` ticks, epilogue `$766BF`. |
| `$7609A` | `packed_text` | `NEWSFLASH - BOMBS BLAST BIL'S PLANS` |
| `$760AF` | `packed_text` | `DION NORTH MINING EQUIPMENT TOTALLY DESTROYED` |
| `$760D3..$760D8` | `call $766ED` (wait `150`); `set_flag $11`; `jump $75F0A` | Marks *Blow it up* win (`flag $11`) and enters shared game-won epilogue `$75F0A`. |
| `$75F0A..$75F12` | `set_availability $05 $00`, `$06 $00`; **`set_flag $16`**; `if_flag $17 → $75EE8` | Disables scripts `$05`/`$06`, sets universal **Game Won** `flag $16`. Checks `flag $17` (whether Bil already won the election). |
| `$75F16` / `$75EE8` | `packed_text` | `P C BIL FLEES AS CREDITORS MOVE IN` (if `flag $17` clear) **or** `PRESIDENT BIL FLEES AS CREDITORS MOVE IN` (if `flag $17` set). |
| `$75F2E` / `$75F06` | **`$28 model_swap_b`** (`$52FC8`) | Copies `$278(a0)` (`BIL'S CHAIR`, `$32822`) into slot `97` (`$C2`) and `$0(a0)` (`NULL`, `$2EDC0`) into slot `218` (`$1B4`, replacing `PCB SEATED`). |
| `$75F32..$75F3A` | `set_availability $05/$06 $00`; `clear_flag $0D`; `packed_text` | `NEWSFLASH CONTINUES:` |
| `$75F4B` | `if_flag $0A → $75F84` | Branches on whether the player registered as an election candidate (`flag $0A`). |
| `$75F4F..$75F81` | **Hero branch** (`flag $0A` clear) | `MERCENARY DECLARED STATE HERO` → wait `100` (`$766E6`) → `MERCENARY WINS FREEDOM OF GAMMA SYSTEM` → wait `150` (`$766ED`) → epilogue `$766BF`. |
| `$75F84..$75F9E` | **Candidate branch** (`flag $0A` set, static ROM) | `<player> WINS ELECTION ON BIL'S DEFAULT`, `clear_flag $0A`, **`set_flag $09`** (player is President), jumps to Ex-President Margaret's message at `$75C53`: `MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:` / `MY DEAR MERCENARY - CONGRATULATIONS` / `WE KNEW YOU COULD DO IT!`. At `$75C9F`, inverted opcode `$92` (`if_flag_clear $16 → $75CE2`) sees `flag $16` is set and skips the "foil Bil" lines, falling straight through to `$75CA3`: `DO REMEMBER - WE SHALL BE KEENLY INTERESTED` / `IN EVERYTHING YOU DO FROM NOW ON` → epilogue `$766BF`. |

- **Encounter suppression on win (`$523E8`, static ROM):** `btst.b #$6, $7271.w; bne.w $511A8` tests `flag $16` (`$7270` bit `22` = `$7271` bit `6`) on every encounter tick and immediately calls `$511A8`, clearing any active hostile pursuit and preventing future encounters (not observed live because neither win run had an active pursuit).
- **No game-over, rank, or score screen:** once Script `$7A` reaches `$766BF`, `flag $0D` is restored and `flag $06` is cleared, returning normal control to the player. All ending strings live inside the standard packed script stream (`$75C53..$76102`), so `m3lab.tourcraft_export.script_graph(ram, statics, [0x11, 0x79, 0x7A], [], ...)` exports every single string cleanly from the ROM with zero hand-typed text.

---

## 5. Live Hatari probe results (`almere`)

Five live runs were executed on `almere` via `restricted/mercenary-iii-1172/endgame-probe.py` and synced to `restricted/mercenary-iii-1172/runs/` in the main checkout:

| Run directory | Setup | Key live observations |
| --- | --- | --- |
| `detonator-and-site1-j3yld_wd` | `27:34` (`BIL'S MINE SITE NO 1`), carrying `[145, 75, 76]`, `rem=6`, `f19=0` | `v6810`: `charge=4`, `fuse=10`, `*` on slot `145` → `SELECT EXPLOSIVE IN INVENTORY WINDOW TO ARM`. `v6970`: `*` on slot `76` → `armed=1`, `deadline=54`, `models[76]=$2DAC`, **`models[77]=$0308`** (`move.l` bug). `v7030`: `*` disarm → `armed=0`, `models[76]=$2D54`, **`models[77]=$2DAC`**. `v7150`: re-armed & dropped → `regionBlast=$FF00`. Walked safe (> 1,024 units) → `v7650..v7800`: `rem: 6→5`, `f19: 0→1`, `damage` gains `27:$34`, `mineCellsWs[$34]: $007A→$0000`, `encReq=$0000` (no pursuit), `NEWSFLASH - EXPLOSION REPORTED DION NORTH` / `AWAIT FURTHER DEVELOPMENTS`. |
| `too-close-fct3_jzh` | `27:34`, carrying `[145, 75]`, `charge=4`, `fuse=5`, stayed in `blastRadius` | `v6980`: dropped (`regionBlast=$FF00`). `v7250`: `dead=1`, `rem=5` (`27:$34` still destroyed), `YOU WERE TOO CLOSE - YOU'VE BEEN BLOWN UP`. `v7350`: `YOU'RE A BIT DEAD - TO QUIT OR LOAD PRESS HELP`. |
| `site2-and-pursuit-_do4p44e` | `27:53` (`BIL'S MINE SITE NO 2`), site 1 already destroyed (`rem=5`, `f19=1`), carrying `[145, 76]` | `v7550..v7750`: `rem: 5→4`, `damage` gains `27:$53`, `mineCellsWs[$53]: $00CD→$0000`, `NEWSFLASH - FURTHER EXPLOSION REPORTED` / `BIL'S EQUIPMENT UNDER SIEGE!`. `v8000..v8300`: `encReq=$00FE`, `encTimer=$FFFF`, `encCursor=$006E62`, `encBudget: 5→3`, `models[56..58]: $25D2→$2688` (`ATTACK SHIP`), slots `56` and `57` both active (`body=16`, `life=32777→32770`). |
| `site6-win-hero-ntovk8kp` | `27:26` (`BIL'S MINE SITE NO 6`), sites 1–5 destroyed (`rem=1`, `f19=1`, `f0A=0`), carrying `[145, 80]` | `v7450..v9100`: `rem: 1→0`, all 6 `mineCellsWs` = `$0000`, `exp80Body=0`, `f11: 0→1`, `f16: 0→1`, `models[97]: $0308→$3D6A` (`BIL'S CHAIR`), `models[218]: $8514→$0308` (`NULL`), `NEWSFLASH - BOMBS BLAST BIL'S PLANS` → `DION NORTH MINING EQUIPMENT TOTALLY DESTROYED` → `MERCENARY DECLARED STATE HERO` → `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`, game stays alive (`dead=0`). |
| `site6-win-president-57beeov6` | Same as above with `flag $0A = 1` (registered candidate) | `v7650..v7950`: Script `$11` fires first (`NEWSFLASH - VANDAL CANDIDATE SHOCK HORROR` / `BIL REPORTS  IS BOMB BLAST FREAK`). `v8300..v9100`: Script `$7A` runs next (`NEWSFLASH - BOMBS BLAST BIL'S PLANS` → `DION NORTH MINING EQUIPMENT TOTALLY DESTROYED` → `f11=1`, `f16=1`, `models[97]=$3D6A`, `models[218]=$0308`, `NEWSFLASH CONTINUES:`). Capture stopped at `v9100` with `flag $0A` still set; the subsequent candidate-win lines, `clear_flag $0A`, `set_flag $09`, and Margaret's message in §4 are from static ROM disassembly. |

---

## 6. Comparison with Damocles & implementation checklist for #1173

### Shared vs. Dion-specific mechanics

| Mechanic | Damocles ([`web/src/damocles/`](../../web/src/damocles/)) | Mercenary III (Dion) |
| --- | --- | --- |
| Detonator panel (mode `3`), charge `0..9`, fuse `0..595` s (`±5` s), `M.SS`, `*` arm/disarm, `blastRadius = $40 << c`, `regionBlast` (`c >= 4`, indoor or `gap < $10 << c`), `$57DA`/`$636A` 9-entry damage table, carried `$22` / too-close `$23` death | [`timedDetonator.ts`](../../web/src/damocles/timedDetonator.ts), [`session.ts`](../../web/src/damocles/session.ts) | **Same algorithm.** Differences: `EXPLOSIVE` slots `75..81` (vs `75..83`), opening `$57DA` entry 0 = `8:$32`, detonation fires Script `$11`, fuse retains `1` on expiry, flash table reads `$4CFE0 + 2c`, and ST ROM has the `move.l` bug on `$4DB40`/`$4DB66` (browser should use clean single-slot `EXPLOSIVE-ARMED!` swap unless strict bug parity is desired). |
| Mine-site destruction & counter | Nearest equivalent: Body destruction (`destroyedBodies` in [`session.ts`](../../web/src/damocles/session.ts), [`save.ts`](../../web/src/damocles/save.ts), [`sky.ts`](../../web/src/damocles/sky.ts)), which removes whole Bodies rather than per-cell structures | **Dion-specific:** per-cell structure removal on `DION NORTH` (group `27` cells `{$34, $53, $62, $45, $46, $26}` at `$4D05C`), deduplicated against `$57DA`, counter `$6E90` (`6 → 0`), fires Script `$79` (`121`) or `$7A` (`122`). |
| Hostile pursuit | [`encounter.ts`](../../web/src/damocles/encounter.ts) (single-ship TOLOSA pool, slots `8/11/15`) | **Dion-specific:** pair table `$6E50..$6E83`, programme `16` (`$FFEF` → `$00FE` at `$6E62`), `timer = $FFFF`, 2 simultaneous `ATTACK SHIP` craft (slots `56`–`57`) on trajectories `$5232E`/`$52354`, incoming shots in slots `53`–`55`, `SHIELD` `$6ECA`, cleared on space launch (`$511A8`) and permanently suppressed by `flag $16` (`$523E8`). |
| Game-won ending | `ENDING_TRIGGERS` (`[18, 21, 22, 23, 24, 25, 60]`) in [`scripts.ts`](../../web/test/damocles-original/scripts.ts) (one-shot `avail = $A0` script triggers, no game-over screen; [`damocles-endgame.md`](damocles-endgame.md)) | **Same pattern:** one-shot `avail = $A0` Script `$7A` → `$75F0A` (sets `flag $11`, `flag $16`, `model_swap_b`, hero vs candidate branch), no game-over screen; #1173 mirrors Damocles's script-driven ending model. |

### Export checklist for #1173 (`m3lab/tourcraft_export.py` → `payload/dion/tourcraft/`)

- [ ] **Scripts `$11` (`17`), `$79` (`121`), `$7A` (`122`):** add to `tourcraft_export.py` script closure (`presentation/programmes.json` `entries` + `scripts`). All strings (`NEWSFLASH - ...`, `P C BIL FLEES...`, `MERCENARY DECLARED STATE HERO`, `<player> WINS ELECTION...`, Margaret's congratulations) export directly from ROM via `script_graph`. Update `ADMITTED_ENCOUNTER_PROGRAMMES` to include programme `16` (`$EF`).
- [ ] **Models:** export `EXPLOSIVE-ARMED!` (`$31864`, index `257`), `ATTACK SHIP` (`$31140`, `$282(a0)`), and `NULL` (`$2EDC0`, index `0`) in `promotion.json` / `geometry/`. (`EXPLOSIVE` `model-03180c`, `OBSERVER` `model-03108a`, `BIL'S CHAIR` `model-032822`, `structure-01a3b0`, `detail-024bcc`, and all 64 system strings in `messages.json` are already exported.)
- [ ] **Hostile encounter tables:** export hostile trajectories `$5232E`, `$52354`, `$5237A` and hostile actor lists `$523B4` (`$FF`), `$523BC` (`$FE`), `$523CA` (`$FD`) into `presentation/programmes.json` `encounter`.
- [ ] **Mine-site destruction table & opening damage:** export `$4D05C..$4D061` (`[$34, $53, $62, $45, $46, $26]` in group `27`), initial `$6E90 = 6`, and opening `$57DA` entry 0 (`group: 8, cell: 0x32, word: 0`) into `presentation/gameplay.json`.
- [ ] **Sound programmes (optional):** export `$4C9D8` (detonation blast), `$4CB32` (death), `$4CA62` (hostile shot launch), `$4CA84` (incoming hit) into `sound.json`.
- [ ] **Repin identity:** update `tourcraftContent.ts` counts/pins and run `bun run dion:identity --ref HEAD --write`.

### Runtime checklist for #1173 (`web/src/dion/`)

- [ ] **Timed Detonator:** wire `openTable` mode `3` (`web/src/dion/head.ts` already maps `3: 'timedDetonator'`) in `tourcraftSession.ts`, sharing or mirroring `web/src/damocles/timedDetonator.ts` with `EXPLOSIVE_FIRST_SLOT = 75`, `EXPLOSIVE_LAST_SLOT = 81`, `M.SS` + charge display in `tourcraftFrame.ts`/`panel.ts`, 1-second tick countdown, and Script `$11` trigger on expiry.
- [ ] **Blast, structure damage, and mine-site counter:** compute `regionBlast` and `blastDoor` on armed `EXPLOSIVE` Drop (`$5B910`); on detonation execute resident sweep, player death (`$22`/`$23`, `$70F8 = 1`), `$57DA` update (9-entry cap, seeded with `8:$32`), immediate workspace/cell structure removal (`$4F2DC`), and deduplicated `DION NORTH` mine-site decrement (`$6E90`: `6 → 0`) firing Script `$79` or `$7A`.
- [ ] **Hostile pursuit:** extend `tourcraftEncounter.ts` to run programme `16` (`$FFEF` → `$00FE`, `timer = $FFFF`, slots `56`–`57` `ATTACK SHIP` on `$5232E`/`$52354`), hostile incoming shots (slots `53`–`55`, range `<= $3000`, hit box `<= $40`, `SHIELD` `$6ECA` / death `$30`), space-launch clear (`$56B66` → `$511A8` preserving `$6E62` and `flag $19`), and `flag $16` encounter suppression (`$523E8`).
- [ ] **Ending & `model_swap_b`:** ensure `tourcraftNarrative.ts` handles `$28 model_swap_b` (slot `97` → `BIL'S CHAIR`, slot `218` → `NULL`) and `flag $11` / `flag $16` / `flag $09` / `flag $0A`.
- [ ] **Persistence & playthrough harness:** add `timedDetonator`, `structureDamage`, `mineSitesRemaining`, `dead`, and hostile shot state to `tourcraftState.ts` / `tourcraftSave.ts` / `tourcraftRestore.ts`, and expose detonator, `mineSitesRemaining`, `won` (`flag $16`), `dead`, and hostile craft state in `dion/boot.ts` `canvas.dataset` for Chapter 10 playthrough tests.

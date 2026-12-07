# Mercenary III: `BACCHUS` (`body-23`), Casino Minigames (`FRUIT MACHINE` `146`, `WHEEL OF FORTUNE` `147`), and the *Bankrupt Bil / Bacchus Casino* Ending (Script `$76`)

Research for [#1194](https://github.com/odogono/mercenary/issues/1194), part of [#1185](https://github.com/odogono/mercenary/issues/1185), 2026-12-06. It recovers from the Mercenary III Atari ST ROM (`restricted/mercenary-iii-708/presentation/exact2/start.ram`, SHA-256 `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170`), the Damocles first-world image (`restricted/mercenary-iii-1006/damocles-first-world.ram`, SHA-256 `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967`), the full 57-group location census (`restricted/mercenary-iii-647/runs/full-location-census-bzjd9ifm/all-groups/group-24.ram`), and five live Hatari runs on `almere` the exact mechanics needed to play the *Bankrupt Bil / Bacchus Casino* ending end-to-end in `/dion`:

1. **Unoffered Body `BACCHUS` (`body-23`, offset `$5C`, group `24`):** full Body-landing parameters (`m3lab.body_records.compare_body_records(0x5C, ...)`), island descriptor, sky draw list (`$792C`), key structures (`BOSHERS BAR` `24:$30`, `UNCLES CASINO` `24:$31`, `EAST STRIP SPACEPORT` `24:$81`, `WESTSIDE SPACEPORT` `24:$82`), `island_services`, Location Triggers (`$3E`, `$3F`, `$8D`), and all five residents (`FRUIT MACHINE` `146`, `WHEEL OF FORTUNE` `147`, `SPACE INVADER` `49`, `TRANSPORTER a` `65`, `BLACK BEACON` `166`).
2. **Casino minigames (`$56894..$568BE`, `$515CC..$51832`, `$513EC..$5157C`) & rigging items:**
   - `FRUIT MACHINE` (`146` / `$92`, `BOSHERS BAR` `24:$30`, `1M IGC` stake) + **`ELECTROMAGNET` (`131` / `$83`, mode `6`, `CLOTHO · AMPLIN ELECTONICS` `50:$56`)** reel-stop cheat (`$4D898 → $517CE`).
   - `WHEEL OF FORTUNE` (`147` / `$93`, `UNCLES CASINO` `24:$31`, `2M IGC` stake) + **`LUCKY CHARM` (`192` / `$C0`, `DION NORTH · OLD JOAN'S COTTAGE` `27:$15`)** losing-sector nudge (`$514AA..$514BA`).
   - Shared casino bankroll word **`$731E`** (initialised to **`150` / `$0096`** in `start.ram`, not `0`) and shared payout stage `5` (`$51714..$51746`), which fires **Script `$76` (`118`)** when `$731E` goes negative (`-1` / `$FFFF`) while at least one payout tick remains in `$6EA0` (if the last payout tick takes `$731E` to `-1` with `$6EA0 == 0`, the next stake brings `$731E` back `>= 0` before stage `5` runs again).
3. **Complete flow of Script `$76` (`118`, `$75E9D`):**
   - Guard against `flag $17` (Bil already President → `$75E77` `WE REGRET TO ANNOUNCE YOU'VE BROKEN THE BANK`).
   - Win path sets **`flag $10`** (`flag 16`), reuses the shared `$75EE8` tail (`PRESIDENT BIL FLEES AS CREDITORS MOVE IN`, even when `flag $17 == 0`), executes `$28 model_swap_b`, and jumps to `$75F32` — **Script `$76` never sets `flag $16`** (leaving universal win `flag $16 == 0`, confirmed live on both Hero and Candidate-default branches).
4. **Actionable export, runtime, Save/Resume, and Solution Playthrough checklist for `#1195` & `#1196`.**

Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), the Hatari probe script (`restricted/mercenary-iii-1194/casino-probe.py`) and raw RAM captures (`restricted/mercenary-iii-1194/runs/`, synced from `almere`) stay ignored under `restricted/` in the main checkout per [`research/mercenary-iii-st/README.md`](../../research/mercenary-iii-st/README.md). Throughout this report, **live Hatari observations** (§4) are explicitly distinguished from **static 68000 ROM disassembly** where a branch or link was not exercised live.

## Outcome

- **How the player plays both casino machines (`$56894..$568BE`, confirmed live).**
  - On foot (`$7122 == 1`), facing the machine within distance exponent `< 9` (`$71DA < 9`), pressing **Space (`$39` / `57`)** starts a play:
    - **`FRUIT MACHINE` (`146` / `$92`, `$71E0 == $248`) → `$5177A`:** deducts **`1M IGC`** (`$000100000000` in 12-digit BCD with 2 decimal places), increments the shared casino bankroll **`$731E` by `+1`**, sets stage `$6E9A = 1`, and spins the 3 reels at `$B330..$B332` (glyphs `$22..$27` = `34..39`, where `$22` = `34` is the Bell).
    - **`WHEEL OF FORTUNE` (`147` / `$93`, `$71E0 == $24C`) → `$5153A`:** deducts **`2M IGC`** (`$000200000000`), increments **`$731E` by `+2`**, adds `$1000` to wheel speed `$6E94` (after masking a random word `&$0FFF` in `d0`, though `$5156C` uses the immediate `#$1000`, so every pull adds a fixed `$1000`), and spins wheel angle `$6E96` (rendered on 3D model `147` via header mode `$FE` at `$5458A` and 2-char payout readout `$B334..$B335`).
- **Both machines share one bankroll (`$731E`, initial value `150` / `$0096`) and one payout/bankruptcy stage (`$6E9A == 5`, `$51714..$51746`).**
  - In `start.ram`, **`$731E` starts at `$0096` (`150`)** — representing a `150M IGC` casino bankroll (`web/src/dion/devices.ts:31` currently initialises `credit: 0`, a bug to fix in `#1195`).
  - Each payout tick in stage `5` (`$51722..$5173E`) pays **`1M IGC`** (`$4E700`), decrements `$731E` by `1`, and decrements remaining payout `$6EA0` by `1`.
  - When `$731E` goes negative (`tst.w $731e.l; bmi.b $51740`, i.e. **`-1` / `$FFFF`**), `$51740` executes `moveq #$76, d1; bsr.w $55a1a` → **fires Script `$76` (`118`)** and clears `$6E9A = 0`.
  - **Both `FRUIT MACHINE` and `WHEEL OF FORTUNE` can bankrupt the casino** (confirmed live in `fruit-machine-bankrupt-z032g7zs` and `wheel-bankrupt-candidate-w1wk7vbe`).
- **Two authentic rigging items — both already on admitted Bodies (and no `POWERGLOVE` cheat):**
  - **`ELECTROMAGNET` (`131` / `$83`, `CLOTHO · CLOTHO NEW TOWN · AMPLIN ELECTONICS` `50:$56`, Floor `1`, keyless building, shop state `$0D`, base price `00070000`):** open in Head panel (`openTable` mode `6`, index `0`) and press **`+` (`$4E`)** (`$4D898 → $517CE`) while `FRUIT MACHINE` is in stage `1..3` to stop the active reel immediately (`stopReel` at `$517EA`), letting a player align three `$22` Bells for `50M` payouts (confirmed live in `fruit-machine-play-nfcy0df6`). Does **not** affect `WHEEL OF FORTUNE`.
  - **`LUCKY CHARM` (`192` / `$C0`, `DION · DION NORTH · OLD JOAN'S COTTAGE` `27:$15`, Floor `0`, keyless building, state `$05` = free Take):** simply **carrying** `LUCKY CHARM` (`$671E` bit 7 set) activates `$514AA..$514BA` during `WHEEL OF FORTUNE` settling (`$6E94 < 0`): whenever the wheel would settle on a losing (`$6EA0 == 0`) sector, `$514A0` nudges `$6E96 += $0200` forward until it lands on a winning sector (`1M`, `3M`, `5M`, or `10M`, confirmed live in `wheel-of-fortune-play-r5m7fofh`).
  - **`POWERGLOVE` has no casino handler** in `$513EC..$51832` or `$4D880..$4D8A0` (static ROM); only `ELECTROMAGNET` and `LUCKY CHARM` affect the machines.
- **Two key behaviours in Script `$76` (`118`, `$75E9D`, confirmed live):**
  1. **Script `$76` never sets universal win `flag $16`:** `$75F0A..$75F2F` (where `set_flag $16` lives) is the shared epilogue entered by other endings; Script `$76` sets **`flag $10`** (`$7271` bit 0, flag `16`) at `$75EA3`, runs into the shared `$75EE8` tail, and jumps at `$75F07` straight to **`$75F32`**, so it never sets `flag $16`. Confirmed live in both `fruit-machine-bankrupt-z032g7zs` (`f10_bankrupt=true, f16_won=false`) and `wheel-bankrupt-candidate-w1wk7vbe` (`f10_bankrupt=true, f16_won=false`, causing Margaret's message at `$75C9F` to still branch to `NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:`).
  2. **Shared `$75EE8` tail (`PRESIDENT BIL FLEES AS CREDITORS MOVE IN`):** when `flag $17 == 0` (Bil is *not* President), `$75EE5` (`call $76710`) runs straight into the shared `$75EE8` tail (`^8 BIL FLEES AS CREDITORS MOVE IN`, where `^8` = `PRESIDENT`), so the ROM prints `PRESIDENT BIL FLEES AS CREDITORS MOVE IN` even though `flag $17 == 0` (confirmed live in both runs). Conversely, if **`flag $17 == 1`** (Bil *is* already President), `$75E9F` branches to **`$75E77`** (`WE REGRET TO ANNOUNCE YOU'VE BROKEN THE BANK`) and returns without setting `flag $10` or swapping Bil's model (confirmed live in `bankrupt-bil-president-8l_oi3tb`).
- **Two minor ROM announcement-vs-payout discrepancies (static ROM):**
  - `BOSHERS BAR` (`Script $3E`, `$76662`) announces `MATCH REELS 1 AND 2 - PAYS YOU TO - PAYS 2`, but `$51750` actually pays **`3M`** (`move.w #$3, $6ea0.w`).
  - `UNCLES CASINO` (`Script $3F`, `$7654E`) announces `EVENS ON THE BLUE FOR 2`, but `$51522` actually pays **`3M`** (`move.w #$3, $6ea0.w`).
- **One unoffered Body is required for `#1195`: `BACCHUS` (`body-23`, offset `$5C`, group `24`).**
  - Both rigging items live on Bodies **already admitted** in `/dion` (`CLOTHO` group `50` and `DION` group `27`). `SPACE INVADER` (`49` / `$31`, `WESTSIDE SPACEPORT` `24:$82`) has no special ROM handler — it is a free-Take prop (pawn base `00000005`).

---

## 1. Unoffered Body: `BACCHUS` (`body-23`, offset `$5C`, group `24`)

### `BACCHUS` Body-landing parameters (`m3lab.body_records.compare_body_records(0x5C, start.ram, damocles-first-world.ram)`)

| Field | Mercenary III ROM address | Mercenary III value | Same as Damocles? |
| --- | :---: | :---: | :---: |
| `centreX` | `$053AC` | `$00192D50` (`+1,650,000`) | No (`$00200B20`) |
| `centreY` | `$05736` | `$00000000` (`0`) | Yes |
| `centreZ` | `$0542C` | `$001BDB40` (`+1,825,600`) | No (`$FFED4C80`) |
| `extent` | `$054AC` | `$00101400` (`1,053,696`) | Yes |
| `colour` | `$0552E` | `$00000333` | Yes |
| `rotationRate` | `$07B46` | `$00006AFF` (`27,391`) | Yes |
| `selectedLong` (sky draw list) | `$07886` | `$0000792C` (`242` bytes via `sky_list_bytes(ram, 0x792C)`) | Offset differs (`$0000819E`) |
| `skyNight` / `skyDay` | `$07BC6` / `$07BC8` | `$0010` / `$0040` | Yes |
| `environment` | `$07C46` | `$0011100B` | Yes |
| Island list (`1` island) | `$63296` | `BACCHUS WAYSTATION`: `group = 24`, `origin = [1661, 1586]`, `outline = $0074`, `landColour = $0333` | Yes |

### `BACCHUS WAYSTATION` (group `24`) layout, services, triggers, and residents

`BACCHUS` has a single island (`BACCHUS WAYSTATION`, group `24`, `19` occupied cells in `group-24.ram`):

- **Key structures:**
  - `24:$30` (`00-03`): **`BOSHERS BAR`** (`alias 235 → slot 4`, `$0D5A6`, `scale = [-10, -10]`, `palette = 132`, `detail = 28`, `origin = [108890164, 104167372]`, Floor `0`, **keyless** — `att[0].key = None` despite workspace upper byte `$A0`). Houses **`FRUIT MACHINE` (`146`)**.
  - `24:$31` (`01-03`): **`UNCLES CASINO`** (`alias 236 → slot 4`, `$0D5A6`, `scale = [-12, -12]`, `palette = 131`, `detail = 28`, `origin = [108955700, 104169472]`, Floor `0`, **keyless** — `att[0].key = None` despite workspace upper byte `$A8`). Houses **`WHEEL OF FORTUNE` (`147`)**.
  - `24:$81` (`01-08`): **`EAST STRIP SPACEPORT`** (`alias 238 → slot 150`, `$19D6A`, `scale = [4, 4]`, `palette = 133`, `detail = 36`, Floor `0`, keyless). Surface hosts **`TRANSPORTER a` (`65` / `$41`)**.
  - `24:$82` (`02-08`): **`WESTSIDE SPACEPORT`** (`alias 238 → slot 150`, `$19D6A`, Floor `0`, keyless). Houses **`SPACE INVADER` (`49`)** indoors (Region `1`, Floor `0`) and **`BLACK BEACON` (`166`)** on the surface.
  - Other named buildings: `24:$10` `GABRIELS PLACE` (`alias 234 → 4`), `24:$12` `MOTHER MERCURYS` (`alias 234 → 4`), plus `24:$21` (`alias 198 → 141`, Floors `0..1`), six `alias 237 → 4` blocks (`24:$32`, `$41`, `$42`, `$51`, `$52`, `$61`, `$62`), and five `slot 206` blocks (`24:$11`, `$20`, `$22`, `$71`, `$72`).
- **All five group-24 residents (`start.ram`):**

| Slot | Hex | Name | Cell | Floor / Reg | State (`$641E`) | Position `(X, Y, Z)` | Role |
| ---: | :---: | --- | :---: | :---: | :---: | --- | --- |
| `49` | `$31` | `SPACE INVADER` | `24:$82` | `0` / `1` | `$04` | `(109021488, 0, 104496683)` | Free-Take prop (`WESTSIDE SPACEPORT`); no ROM code handler (`pawn` base `00000005`). |
| `65` | `$41` | `TRANSPORTER a` | `24:$81` | `0` / `0` (surf) | `$20` | `(108955322, 0, 104496646)` | Surface transporter pad outside `EAST STRIP SPACEPORT`. |
| `146` | `$92` | `FRUIT MACHINE` | `24:$30` | `0` / `1` | `$10` | `(108890165, 0, 104167312)` | Fixed (`bit 4`). Space bar plays (`1M`, `$5177A`). |
| `147` | `$93` | `WHEEL OF FORTUNE` | `24:$31` | `0` / `1` | `$10` | `(108955539, 0, 104169314)` | Fixed (`bit 4`). Space bar plays (`2M`, `$5153A`). |
| `166` | `$A6` | `BLACK BEACON` | `24:$82` | `0` / `0` (surf) | `$04` | `(109025348, 0, 104500184)` | Free-Take beacon on `WESTSIDE SPACEPORT` surface. |

- **Island services (`m3lab.tourcraft_export.island_services(spec, ram)` for group `24`):** `0` buses, `0` passengers, `1` taxi (`slot 16`, `$42AF2..$42B26`, `rate = -1024`, `price = 332049`, 20-waypoint loop covering `01-08`, `01-03`, `00-03`, `00-01`, `02-01`, `02-08`).
- **Location Triggers (`group-24.ram` at `$2303D`):**
  - `24:$30` (`BOSHERS BAR`), `region = 0` (any indoor), `floor = 0` → **Script `$3E` (`62`, `avail = $E0`, `$765AD`)**: introduces the `50M` jackpot and Space bar play; if `flag $0A == 1` (registered candidate), branches at `$766B8` to **`$757E2`** (waits `500` VBL, `adjust_6EAA $90` = **`-10%`**, prints `NEWSFLASH - ] IN VICE SCANDAL` / `ELECTION CANDIDATE SEEN IN GAMBLING DEN` / `] POLL PLUMMETS TO [%`).
  - `24:$31` (`UNCLES CASINO`), `region = 0` (any indoor), `floor = 0` → **Script `$3F` (`63`, `avail = $E0`, `$76495`)**: introduces the Wheel of Fortune (`2M` stake, Space bar play); if `flag $0A == 1`, branches at `$765A6` to the same **`$757E2`** `-10%` vice-scandal penalty.
  - `24:$31` (`UNCLES CASINO`), `region = $FF` (surface), `floor = 0` → **Script `$8D` (`141`, `avail = $E0`, `$761D1`)**: if `flag $16 == 0`, executes **`$2A $DF`** (`$6FF48 ← $FFDF`, encounter programme `~$DF = $20 = 32` at **`$6E70`**: passive `(6 × $01)` → hostile `$6E72` `(3 × $FE)`; when the hostile count reaches `0`, `$51152` clears `$6FF48` and ends the encounter).

---

## 2. Casino Minigames & Rigging Mechanics (ROM Disassembly)

### Main-loop dispatch (`$5A422 → $515CC..$515DC`) and Space-key entry (`$56894..$568BE`)

- Every main-loop pass, `$5A422` calls `$515CC`:
  - If **`$6E9A != 0`**, branches to **`$516AE`** (Fruit Machine stepper & shared Stage `5` payout/bankruptcy).
  - Else if **`$6E94 != 0`**, branches to **`$513EC`** (Wheel of Fortune stepper).
- Pressing **Space (`$39`)** while on foot (`$7122 == 1`) with a target within distance exponent `< 9` (`$71DA < 9`):
  - `$71E0 == $24C` (`147 * 4`, `WHEEL OF FORTUNE`) → **`$5153A`**.
  - `$71E0 == $248` (`146 * 4`, `FRUIT MACHINE`) → **`$5177A`**.

### `FRUIT MACHINE` (`146`, `$516AE..$51832`) & `ELECTROMAGNET` (`131`, `$4D898 → $517CE`)

1. **Start (`$5177A..$517CC`):** writes `$000100000000` (`1M IGC`) to `$6FE6..$6FEB`, calls `$4E71C` (BCD subtract from cash `$72DE..$72E3`; on underflow branches to `$5544C` = ID message `12`, insufficient funds). On success: sets `$6E9A = 1`, draws one rotated random word from `($75A6)` (`$DC00..$DFFE`), sets `$6E9D = (r & $0F) + $1F` (`31..46`), `$6E9C = 1`, increments **`$731E += 1`**, and clicks (`$55B6A`).
2. **Spinning stages `1..3` (`$516B2..$51712`, `$517E4..$51832`):**
   - Active reel `stage - 1` decrements delay `$6E9C`; on zero, decrements `$6E9D` (advancing `stage` via `$517EA` when `$6E9D == 0`), recomputes slowdown delay (`count < 7 ? ((count >> 1) ^ 3) + 1 : 1`), and increments reel byte `$B330[stage - 1]` (wrapping `$28 → $22`, i.e., `34..39`).
   - All reels to the right (`i >= stage`) increment every frame (`$22..$27`).
   - 3D model `146` (`$34852`, text face at `$34908`, text index `153`) renders `$B330..$B332` directly (initialised to `[$24, $26, $25]` = `[36, 38, 37]`).
3. **`ELECTROMAGNET` (`131` / `$83`) cheat (`$4D880..$4D8A0`, `$517CE..$517E2`):**
   - Acquired at `CLOTHO · CLOTHO NEW TOWN · AMPLIN ELECTONICS` (`50:$56`, Floor `1`, keyless building, shop state `$0D`, pawn base `00070000`).
   - Opening slot `131` (`openTable` mode `6`, index `0`) and pressing **`+` (`$4E`)** jumps to `$517CE`: if `1 <= $6E9A <= 3`, calls `$517EA` (`stage += 1`, reseeds `$6E9D`) and clicks — **never** touching the switch bitfield `$6F22`.
4. **Payout evaluation (`stage == 4`, `$5174A..$51778`):**
   - Compares reels `[a, b, c]` at `$B330..$B332`:
     - `a != b`: lose (`$6E9A = 0`).
     - `a == b && a != c`: **`$6EA0 = 3`** (`3M IGC`, despite Script `$3E` announcing `2`).
     - `a == b == c && a != $22`: **`$6EA0 = 10`** (`10M IGC`).
     - `a == b == c == $22` (3 Bells): **`$6EA0 = 50`** (`50M IGC` Magic Jackpot).
   - On any win, sets `$6E9A = 5` (note: `$6E9E` payout delay starts at `5` in `start.ram` and is reset to `1` per tick at `$51732`).

### `WHEEL OF FORTUNE` (`147`, `$513EC..$5157C`) & `LUCKY CHARM` (`192`, `$514AA..$514BA`)

1. **Start (`$5153A..$5157A`):** writes `$000200000000` (`2M IGC`) to `$6FE6..$6FEB`, calls `$4E71C` (insufficient funds → `$5544C`), rotates one random word from `($75A6)` (`andi.w #$0fff, d0`, discarded), adds **`#$1000` (`4096`) to `$6E94`**, increments **`$731E += 2`**, and clicks (`$55B6A`).
2. **Spinning (`$6E94 > 0`, `$513F0..$51486`):**
   - Subtracts `$30` (`48`) from `$6E94` and adds previous `d0` to 16-bit wheel angle `$6E96`.
   - Quantises sector `d0 = (($6E96 >> 8) + 8) & $F0` (from the high byte of `$6E96`, since `move.b $6e96.w, d0` reads the big-endian high byte). On sector change (`d0 != $6E98`), triggers tick sound (`$4CAE4`) and stores `$6E98 = d0`.
   - Updates 2-byte ASCII payout display at **`$B334..$B335`** (drawn on 3D model `147` via text face `$34A64`, text index `154`, while the wheel itself rotates by `$6E96` via header `mode = $FE` at `$5458A`):

| High-byte sector `($6E96 >> 8) & $F0` | Display (`$B334`) | Payout (`$6EA0`) | Script `$3F` colour |
| :---: | :---: | ---: | --- |
| `$80` | `"10"` | `10` (`10M IGC`) | White (`10M`) |
| `$C0` | `" 5"` | `5` (`5M IGC`) | Yellow (`5M`) |
| `$30`, `$60`, `$F0` | `" 3"` | `3` (`3M IGC`) | Blue (announced as `2M`) |
| `$10`, `$50`, `$A0`, `$E0` | `" 1"` | `1` (`1M IGC`) | Red (`1M`) |
| `$00`, `$20`, `$40`, `$70`, `$90`, `$B0`, `$D0` | `" 0"` | `0` (lose) | Losing sectors (7 of 16) |

3. **Settling & `LUCKY CHARM` (`192`) nudge (`$6E94 < 0`, `$51488..$514D0`):**
   - Reads `d0 = ($6E96 >> 8) & $0F`.
   - While `d0 != 0`:
     - If `bit 3` set (`d0 >= 8`): `$6E96 += $0100` (rolls forward to next sector boundary).
     - Else (`1 <= d0 <= 7`): tests **`tst.b $671e.l`** (`slot 192` / `$C0` **`LUCKY CHARM`** held bit 7, free Take from `DION · DION NORTH · OLD JOAN'S COTTAGE` `27:$15`, Floor `0`, keyless). If held, calls `$514D2` to evaluate `$6EA0`; **if `$6EA0 == 0`, jumps to `$514A0` (`$6E96 += $0200`)** to push the wheel past the losing sector! Otherwise decrements `$6E96 -= $0100` toward the boundary.
   - When `d0 == 0` (`$514C2`): clears `$6E94 = 0`, sets **`$6E9A = 5`** (enters shared payout stage `5`), writes `move.w #$1, $6fe6.w` (changing `$6FE6..$6FEB` from `2M` to `1M` per tick), and falls into `$514D2` to populate `$6EA0` (or clear `$6E9A = 0` on a `0` sector).

### Shared payout & bankruptcy trigger (`$6E9A == 5`, `$51714..$51746`)

```m68k
$51714: tst.w   $731e.l        ; casino bankroll < 0?
$5171A: bmi.b   $51740         ; YES -> bankrupt!
$5171C: subq.w  #$1, $6e9e.w   ; payout tick delay
$51720: bne.b   $51712
$51722: bsr.w   $4e700         ; cash += $6FE6..$6FEB (1M IGC)
$51726: jsr     $55b6a.l       ; click
$5172C: subq.w  #$1, $731e.l   ; casino bankroll -= 1
$51732: move.w  #$1, $6e9e.w   ; next tick in 1 pass
$51738: subq.w  #$1, $6ea0.w   ; remaining payout -= 1
$5173C: beq.b   $51774         ; done -> clr.w $6e9a
$5173E: rts
$51740: moveq   #$76, d1       ; Script $76 (118)
$51742: bsr.w   $55a1a         ; start Script $76
$51746: bra.b   $51774         ; clr.w $6e9a
```

Because `$731E` starts at `150` (`$0096`), draining `151M` net (so `$731E` transitions `0 → -1` while at least `1` payout tick remains in `$6EA0`) fires Script `$76` on the very next pass. With `ELECTROMAGNET` (`131`) rigged to 3 Bells (`+49M` net per pull), four jackpots (`4 × 49M = +196M`) bankrupt the casino from a fresh game.

---

## 3. Script `$76` (`118`, `$75E9D`, `avail = $E0`) — Complete Flow

| Address | Opcode / Action | Exact ROM text / effect | Verification |
| --- | --- | --- | --- |
| `$75E9D` | `clear_flag $0D` | Enters newsflash mode. | **Live Hatari** |
| `$75E9F` | `if_flag $17 -> $75E77` | **Bil already President (`flag $17 == 1`):** jumps to `$75E77` (`clear_flag $0D`; `WE REGRET TO ANNOUNCE YOU'VE BROKEN THE BANK`; `jump $766BF`). Leaves `flag $10 = 0`, `flag $16 = 0`, and Bil's model untouched. | **Live Hatari** (`bankrupt-bil-president-8l_oi3tb`) |
| `$75EA3` | **`set_flag $10`** | Sets *Bankrupt Bil* flag (`$7271` bit 0, flag `16`). Sole writer of `flag $10` in the entire ROM; no script or ROM routine ever reads `flag $10`. | **Live Hatari** (`fruit-machine-bankrupt-z032g7zs`, `wheel-bankrupt-candidate-w1wk7vbe`) |
| `$75EA5..$75EE7` | `packed_text` × 3; `call $766ED` (`150` VBL); `call $76710` | `NEWSFLASH - BIL BANKRUPT` / `BACCHUS CASINO'S CLEANED OUT` / `MERCENARY SCOOPS MAGIC JACKPOT PAYOUT`. | **Live Hatari** (both win runs) |
| `$75EE8..$75F07` | `packed_text`; `call $76710`; **`$28 model_swap_b`**; **`jump $75F32`** | Reuses the shared `$75EE8` tail printing **`PRESIDENT BIL FLEES AS CREDITORS MOVE IN`** (`^8` = `PRESIDENT`, even when `flag $17 == 0`), executes **`$28 model_swap_b`** (slot `97` → `$3D6A` `BIL'S CHAIR`, slot `218` → `$0308` `NULL`), and jumps straight to `$75F32` — **Script `$76` never sets `flag $16`**, so universal win `flag $16` remains `0`. | **Live Hatari** (both win runs) |
| `$75F32..$75F81` | **Hero branch (`flag $0A == 0`)** | Disables scripts `$05`/`$06`, prints `NEWSFLASH CONTINUES:`, `MERCENARY DECLARED STATE HERO`, `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`, returns via `$766BF` (`dead = 0`, `flag $10 = 1`, `flag $16 = 0`). | **Live Hatari** (`fruit-machine-bankrupt-z032g7zs`) |
| `$75F84..$75F9E` | **Candidate-default branch (`flag $0A == 1`)** | Prints `] WINS ELECTION ON BIL'S DEFAULT`, clears `flag $0A`, sets `flag $09`, and jumps to Margaret's message at `$75C53`. Because **`flag $16 == 0`**, `$75C9F` still prints `NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:` / `THAT AWFUL OUTSIDER - SUCH A BOUNDER!`. | **Live Hatari** (`wheel-bankrupt-candidate-w1wk7vbe`) |

---

## 4. Live Hatari Probe Results (`almere`)

Five live runs were executed on `almere` via `restricted/mercenary-iii-1194/casino-probe.py` and synced to `restricted/mercenary-iii-1194/runs/` in the main checkout:

| Run directory | Setup (including poked fields) | Key live observations |
| --- | --- | --- |
| `fruit-machine-play-nfcy0df6` | `BACCHUS` · `BOSHERS BAR` (`24:$30`, Floor `0`, Region `1`, facing `FRUIT MACHINE` `146`); poked `idle_script_pokes`, `cash = 10M`, carrying `ELECTROMAGNET` (`$83`, state `$8D`); pressed Open (`$72`) at `v6700`, Space (`$39`) at `v6780`, `+` (`$4E`) at `v6860` | `v6560`: `candSlot=146, candExp=7, bankroll731E=150, reels=[36,38,37]`. `v6750`: `openSlot=131, openMode=6`. `v6820` (after Space): **`cash: 10M → 9M`**, **`bankroll731E: 150 → 151`**, **`fruitStage=1`**, `reels=[38,34,39]`. `v6900..v6960` (after `+`): **`fruitStage: 1 → 2`**, reel 0 locks at `37` while reels 1..2 keep spinning (`[37,35,34] → [37,34,39]`). |
| `fruit-machine-bankrupt-z032g7zs` | `BOSHERS BAR` (`24:$30`); poked `idle_script_pokes`, Script `$3E` disabled, **`$731E = 1`**, `reels = [34,34,34]` (3 Bells), **`$6E9A = 4`**, `$6E9E = 1`, `flag $17 = 0`, `flag $0A = 0` | `v6530`: `fruitStage=5, payoutRem=49, bankroll731E=0` (evaluated `50M` payout). `v6580`: **`bankroll731E = -1`**, `fruitStage=0`, **`f10_bankrupt: false → true`**, **`f16_won = false`**, `NEWSFLASH - BIL BANKRUPT`. `v6900..v7100`: `BACCHUS CASINO'S CLEANED OUT` → `MERCENARY SCOOPS MAGIC JACKPOT PAYOUT`. `v7700`: **`PRESIDENT BIL FLEES AS CREDITORS MOVE IN`** (confirming `$75EE8` fall-through). `v8100..v8500`: **`models[97]: $0308 → $3D6A`**, **`models[218]: $8514 → $0308`**, `NEWSFLASH CONTINUES:` → `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`. `v9300`: idle (`$6FF54`), `dead=0`, `f10_bankrupt=true`, **`f16_won=false`**. |
| `bankrupt-bil-president-8l_oi3tb` | Same poked setup as `fruit-machine-bankrupt` with **`flag $17 = 1`** (Bil already President) | `v6530`: `fruitStage=5, payoutRem=50, bankroll731E=1, f17_bilPres=true`. `v6580..v6700`: `bankroll731E=-1`, branches to `$75E77`, prints **`WE REGRET TO ANNOUNCE YOU'VE BROKEN THE BANK`**. `v7200`: idle, **`f10_bankrupt=false`**, **`f16_won=false`**, `models[97]=$0308`, `models[218]=$8514` (unchanged). |
| `wheel-of-fortune-play-r5m7fofh` | `BACCHUS` · `UNCLES CASINO` (`24:$31`, Floor `0`, Region `1`, facing `WHEEL OF FORTUNE` `147`); poked `idle_script_pokes`, `cash = 10M`, carrying `LUCKY CHARM` (`$C0`, state `$85`); pressed Space (`$39`) at `v6640` | `v6560`: `candSlot=147, candExp=7, bankroll731E=150, wheelSpeed=0`. `v6680` (after Space): **`cash: 10M → 8M`**, **`bankroll731E: 150 → 152`**, **`wheelSpeed=3952`**, `wheelAngle=$2F70`, `wheelSector=$0030`, `wheelText=" 3"`. `v6750..v7600`: decelerates (`3664 → 2896 → 1744 → 448`), `wheelText` cycles (`" 0" → " 1" → " 3" → " 0"`). `v8000`: settles on **`$00C0` (`wheelText=" 5"`)**, enters `fruitStage=5`, pays `4M` so far (`cash: 8M → 12M`, `bankroll731E: 152 → 148`, `payoutRem=1`). |
| `wheel-bankrupt-candidate-w1wk7vbe` | `UNCLES CASINO` (`24:$31`); poked `idle_script_pokes` with **`flag $0A = 1`** (candidate), Script `$3F` disabled, **`$731E = 1`**, **`$6E94 = $FFD0`** (settling), **`$6E96 = $8000`** (`$80` White = `10M`), `$6E9E = 1` | `v6530`: enters `fruitStage=5, payoutRem=10`. `v6600`: pays `2M` (`cash: 10M → 12M`), **`bankroll731E = -1`**, `fruitStage=0`, `payoutRem=8`. `v6800..v7500`: **`f10_bankrupt: false → true`**, **`f16_won = false`**, `NEWSFLASH - BIL BANKRUPT` → `BACCHUS CASINO'S CLEANED OUT` → `MERCENARY SCOOPS MAGIC JACKPOT PAYOUT`. `v7900..v8300`: `PRESIDENT BIL FLEES AS CREDITORS MOVE IN`, **`models[97]: $0308 → $3D6A`**, **`models[218]: $8514 → $0308`**, **`MERCENARY WINS ELECTION ON BIL'S DEFAULT`**. `v8700..v10000`: **`f09_decl: false → true`**, **`f0A_cand: true → false`**, `MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:` → `WE KNEW YOU COULD DO IT!` → **`NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:`** → `THAT AWFUL OUTSIDER - SUCH A BOUNDER!` (confirming `flag $16` stays `false`). |

*Probe scope note:* `fruit-machine-bankrupt-z032g7zs` and `bankrupt-bil-president-8l_oi3tb` poke `$6E9A = 4` directly without first running `$5177A`, so `$6FE6` remained `0` (leaving `cashBcd` at `10M` during stage `5` ticks) while faithfully exercising `$5174A → $51714 → $51740 → Script $76`. The `1M` payout credit was confirmed live in `wheel-of-fortune-play-r5m7fofh` (`8M → 12M`) and `wheel-bankrupt-candidate-w1wk7vbe` (`10M → 12M`). Buying `ELECTROMAGNET` (`131`) from `AMPLIN ELECTONICS` (`50:$56`), taking `LUCKY CHARM` (`192`) from `OLD JOAN'S COTTAGE` (`27:$15`), and the `Script $3E`/`$3F` `-10%` vice-scandal penalty (`$757E2`) are verified from static ROM disassembly.

---

## 5. Actionable Export, Runtime & Playthrough Checklist for `#1195` & `#1196`

### What `/dion` already implements

- **Rigging items & their Bodies are already admitted:** `ELECTROMAGNET` (`131`, `CLOTHO` `50:$56`, `openTable` mode `6` index `0`) and `LUCKY CHARM` (`192`, `DION` `27:$15`).
- **`FRUIT MACHINE` (`146`) core logic is already implemented in `web/src/dion/devices.ts` & `tourcraftSession.ts`:** `startFruitMachine`, `stepFruitMachine`, `electromagnet` (`+` on slot `131`), and `throttleKey` Space-bar dispatch (`tourcraftSession.ts:1787-1811`), plus `$28 model_swap_b` (`tourcraftNarrative.ts:407`, `tourcraftSession.ts:3433`).

### Export checklist for `#1195` (`m3lab/tourcraft_export.py` → `payload/dion/tourcraft/`)

- [ ] **Admit `BACCHUS` (`body-23`, offset `$5C`, group `24`) whole** per [`docs/agents/dion.md`](../agents/dion.md#admit-a-body):
  - Add `body-23` (`BACCHUS`, group `24`, census pin `group-24.ram`) to `research/mercenary-iii-st/tourcraft-promotion-manifest.json` `bodyAdmissions`.
  - Export group `24` structures (`alias 234..238 → 4/150`, `198 → 141`, `206`), `island_services` (`slot 16` taxi, `0` buses, `0` passengers), and `BACCHUS` sky draw list (`$792C`, `242` bytes).
  - Exporting group `24`'s Location Triggers admits **Scripts `$3E` (`62`), `$3F` (`63`)**, and (once encounter `$DF` is admitted) **`$8D` (`141`)**.
- [ ] **Export Script `$76` (`118`, `$75E9D`) and encounter programme `$DF` (`$6E70`):**
  - Add `118` (`0x76`) to `ENDGAME_SCRIPTS` / `BASE_AVAILABILITY_SCRIPTS` in `m3lab/tourcraft_export.py` (ensuring `$75E77`, `$75E9D..$75F07`, and `$75F32..$75F9E` are in `presentation/programmes.json`).
  - Add encounter programme `32` (`$DF`, `$6E70`) to `ADMITTED_ENCOUNTER_PROGRAMMES` so `Script $8D` on `24:$31` surface runs authentically (or document if gated).
- [ ] **Export initial `$731E` bankroll (`150` / `$0096`) and `$B334` wheel readout (`" 0"`)** in `m3lab/head.py` → `presentation/head.json` (alongside existing `fruitReels` from `$B330`).
- [ ] **Update `tourcraftContent.ts` & repin identity:** add `body-23` (`BACCHUS`) to `BODY_GROUPS`, `CAPTURES`, `readSystem` sky draw-list names (`$792C`), and `ARRIVALS` in `tourcraftSession.ts`; update `test_tourcraft_export.py` and `dion-tourcraft-content.test.ts` counts; run `bun run dion:identity --ref HEAD --write` and review affected taxi audits.

### Runtime, Save/Resume & test checklist for `#1195` (`web/src/dion/`, `web/test/`)

- [ ] **Fix initial casino bankroll (`$731E = 150`) in `web/src/dion/devices.ts`:** initialise `machine.credit` from `head.json` (`150`, not `0`).
- [ ] **Wire Script `$76` bankruptcy trigger (`web/src/dion/tourcraftSession.ts:3044-3046`):** replace `this.notes.push('fruit-machine bankruptcy script $76 is not ported')` with `this.narrative.start(0x76)` (`118`).
- [ ] **Implement `WHEEL OF FORTUNE` (`147`) & `LUCKY CHARM` (`192`) in `web/src/dion/devices.ts` & `tourcraftSession.ts` (`$513EC..$5157C`):**
  - Add `wheel: { speed, angle, sector, text }` (`$6E94`, `$6E96`, `$6E98`, `$B334`) to `DionDevices` and implement `startWheelOfFortune` (`$5153A..$5157A`: `2M` stake, `credit += 2`, `speed += 0x1000`) and `stepWheelOfFortune` (`$513EC..$51538`, including the `$514AA` `LUCKY CHARM` slot `192` held-bit losing-sector nudge and `$514C2` handoff to shared payout stage `5`).
  - Wire Space bar (`key === 57`) for `candidate.slot === 147` (`exponent < 9`) in `tourcraftSession.ts:1788` (`throttleKey`).
  - **Bump `TOURCRAFT_SAVE_SCHEMA_VERSION` (`14 → 15`)** in `web/src/dion/tourcraftSave.ts` and persist the new `wheel` fields through `tourcraftState.ts`, `tourcraftSave.ts`, and `tourcraftRestore.ts`.
- [ ] **Render live casino visuals in `web/src/dion/frame.ts` / `tourcraftFrame.ts` / `enhancedScene.ts`:**
  - Model `146` (`FRUIT MACHINE`) text index `153` (`$B330..$B332` reels).
  - Model `147` (`WHEEL OF FORTUNE`) text index `154` (`$B334..$B335` readout) and header `mode === 254` (`$FE`) rotation by `$6E96` (`wheel.angle`).
- [ ] **Expose harness state in `web/src/dion/boot.ts` `canvas.dataset`:** add `bankruptBil` (`flags[16]` / `flag $10`) and `casinoBankroll` (`devices.machine.credit`) alongside `won` (`flags[22]` / `flag $16`) — critical because authentic Script `$76` sets `flag $10 = 1` while leaving `flag $16 = 0`!
- [ ] **Unit & Save/Resume tests (`web/test/`):**
  1. `BACCHUS` Body landing, `BACCHUS WAYSTATION` (group `24`), `BOSHERS BAR` (`24:$30`), `UNCLES CASINO` (`24:$31`), `TRANSPORTER a` (`65`), and `Script $3E`/`$3F` (including `-10%` vice-scandal penalty when `flag $0A == 1`).
  2. `FRUIT MACHINE` (`146`) + `ELECTROMAGNET` (`131`): initial `credit = 150`, `1M` stake, reel stop via `+`, payouts (`3M`/`10M`/`50M`), and bankruptcy firing Script `$76` (`flag $10 = 1`, `flag $16 = 0`, `model_swap_b`, Hero & Candidate-default branches, plus `flag $17 = 1` `BROKEN THE BANK` guard).
  3. `WHEEL OF FORTUNE` (`147`) + `LUCKY CHARM` (`192`): `2M` stake, spin/deceleration, `$B334` readout, `LUCKY CHARM` losing-sector nudge, shared stage `5` payout & bankruptcy, and Save/Resume round-trip mid-spin and mid-payout.

### Browser Solution Playthrough checklist for `#1196` (`web/playthrough/dion/`)

- [ ] **Add `web/playthrough/dion/ending-casino.playthrough.ts`** (and its CI job in `.github/workflows/playthrough.yml`) playing the *Bankrupt Bil / Bacchus Casino* ending end-to-end in the browser: acquire `ELECTROMAGNET` (`131`) from `CLOTHO · AMPLIN ELECTONICS` (`50:$56`) (and/or `LUCKY CHARM` `192` from `DION NORTH · OLD JOAN'S COTTAGE` `27:$15`), travel to `BACCHUS`, clean out `BOSHERS BAR` / `UNCLES CASINO` until `$731E < 0`, and assert Script `$76` completes (`bankruptBil === 'true'`, `NEWSFLASH - BIL BANKRUPT`, `BACCHUS CASINO'S CLEANED OUT`, `MERCENARY SCOOPS MAGIC JACKPOT PAYOUT`, `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`).

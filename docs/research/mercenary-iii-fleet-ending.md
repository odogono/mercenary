# Mercenary III: Player Projectiles, Hostile Encounters, Gated Location Triggers (`136, 137, 140, 142, 143`), and the *Blast Bil's Battle Craft Fleet* Ending (Script `$81`)

Research for [#1200](https://github.com/odogono/mercenary/issues/1200), part of [#1186](https://github.com/odogono/mercenary/issues/1186), 2026-12-07. It recovers from the Mercenary III Atari ST ROM (`restricted/mercenary-iii-708/presentation/exact2/start.ram`, SHA-256 `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170`), the Damocles first-world image (`restricted/mercenary-iii-1006/damocles-first-world.ram`, SHA-256 `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967`), the full 57-group location census (`restricted/mercenary-iii-647/runs/full-location-census-bzjd9ifm`), and five live Hatari runs on `almere` the exact mechanics needed to play the *Blast Bil's Battle Craft Fleet* ending end-to-end in `/dion`:

1. **Player Projectiles & hit detection (`$511D2..$513E8`, `$51062..$511A6`):** joystick-1 fire trigger (`$7056` bit 7), pilotable-craft guard (`$7144 >= 0`, `$6EB2 == 0`, no extra item required — `EAGLE 9SE` or any pilotable craft can fire immediately; cannot fire on foot or indoors), 3 Player Projectile slots (`50..52` / `$C8, $CC, $D0`), velocity/lifespan/ground-bounce, fire sound `$4CA40`, candidate shoot-out penalty (Script `$12`), `$180` (`384`-unit) axis-box collision against encounter craft (`slots 56..59`), debris/flash/message `$31`, and `$51130..$5116A` pair decrement and fleet-wipe check. *(Note: `CONTEXT.md`'s **Player Projectile** entry currently describes Damocles's single-shot surface-only limit and should be updated for Mercenary III's 3-in-flight, surface-and-space behaviour.)*
2. **Complete encounter pair table (`$6E50..$6E83`) & Battle Craft Fleet counter (`$52964`, `$52978`):** all 13 pair groups (`26` pairs = `30` passive `OBSERVER`s + `60` hostile `ATTACK SHIP`s = **`90` total craft**), all 4 Body-Entry triggers (`$5A208..$5A242`) and 9 Script `$2A` programmes (`10` scripts, since `$87` and `$77` both feed programme `36`), passive-to-hostile promotion, and why wiping out **all 90 craft** (`$52964 == 0`) fires **Script `$81` (`129`, `$761EC`)**.
3. **The 5 currently-gated Location Triggers (`136, 137, 140, 142, 143`):** every Body, group, cell, floor, region, script flow, encounter programme requested, and what un-gating all 5 requires.
4. **Script `$81` (`129`, `$761EC`) flow & unoffered Bodies required:** complete decoded flow (`flag $14`, universal win `flag $16`, shared `$75F0A` epilogue, `$28 model_swap_b`, Hero vs Candidate-default branches) and Body-landing parameters for the **four unoffered Bodies** required to reach all 90 fleet craft (`PAN` `body-20`, `THALIA` `body-21`, `PERSEUS` `body-26`, plus `BACCHUS` `body-23` documented in [`mercenary-iii-casino-ending.md`](mercenary-iii-casino-ending.md)).
5. **Actionable Export, Runtime, Save/Resume & Playthrough checklist for `#1201` & `#1202`.**

Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), the Hatari probe script (`restricted/mercenary-iii-1200/fleet-probe.py`) and raw RAM captures (`restricted/mercenary-iii-1200/runs/`, synced from `almere`) stay ignored under `restricted/` in the main checkout per [`research/mercenary-iii-st/README.md`](../../research/mercenary-iii-st/README.md). Throughout this report, **live Hatari observations** (§5) are explicitly distinguished from **static 68000 ROM disassembly** where a branch or link was not exercised live.

## Outcome

- **Player Projectile firing works in any pilotable vehicle (including `EAGLE 9SE`) with no extra item, and never on foot or indoors (`$511D2..$513E8`, confirmed live).**
  - The main loop calls `$511D8` (projectile launcher, with `$511D2..$511D7` handling cooldown decrement) only in **outdoors (`$7142 == 0`, `$5A832`)** and **space (`$7142 == 2`, `$5A8D4`)** — never indoors (`$7142 == 1`, `$5A66E` only steps existing projectiles via `$51062`).
  - `$511D8` checks: cooldown `$6ECC == 0`, joystick 1 fire button **`$7056` bit 7 set** (held level, written by IKBD packet `$FF` at `$56708`), **`$7144 >= 0`** (aboard a pilotable craft — `$7144 == $FFFF` on foot refuses firing, confirmed live), `$725A == 0`, and **`$6EB2 == 0`** (not riding a taxi or bus). There is **no extra item check** and no specific-ship check.
  - Firing while registered as an election candidate (**`flag $0A` set**, `$7272` bit 2) fires one-shot **Script `$12` (`18`, `$757A5`, `avail = $A0`)**: `NEWSFLASH - GUN CRAZY CANDIDATE` / `RELIABLE SOURCES REPORT <player> IN SHOOT-OUT`, `-6%` poll penalty (`adjust_6EAA $94`), and a `3,000`-tick `POLL UPDATE` continuation (confirmed live in `fleet-wiped-out-candidate-9ybyof6k`).
  - Up to **3 Player Projectiles** can be in flight simultaneously in **slots `50, 51, 52` (`$C8, $CC, $D0`)**, model `$30F8E` (`off = $24D6`). Each projectile spawns at the player's `(X, Y, Z)` (`$7146/$714A/$714E`) with `life = 6` (`$5492`, yielding 5 active movement/collision passes before expiry), cooldown `$6ECC = 1` (at most 1 shot every 2 passes), sound programme **`$4CA40`** (priority `3`), and velocity `playerSpeed ($700A) + $000A1F00` (`≈ 992` units/pass at rest, static ROM) along the player's look vector (`$716A, $716E, $7172, $7176`). On a Body (`$7142 != 2`), projectiles bounce off the ground at `Y <= $C8` (`200` → `Y = $C9`, `vy = -vy`, static ROM).
- **Hit detection & craft destruction (`$510EC..$511A6`, confirmed live).**
  - On every pass, `$51062` moves active Player Projectiles in slots `52, 51, 50` and calls `$510EC` to test each projectile against encounter craft in **slots `56..59` (`$E0, $E4, $E8, $EC`)** on the same Body (`$681C(a4) == $713D`) using an inclusive **`$180` (`384`-unit) per-axis box** (`$52590` → `$5532E`).
  - On hit (`$51110..$51196`): plays `$4CA40` (priority `3`), flashes `$53020 = $AA00`, triggers 3D explosion debris via `$4CF6E` (`$6EE2 ← $03FF`, `d4 = 5`), decrements the active pair count at `($6E88)` by `1` (`$51130..$51134`), clears both craft and projectile slots, and displays system message **`$31`** (`ENEMY SHIP DESTROYED    -    ^2 LEFT`), where `^2` formats `$52964` in decimal (`$52978`).
  - When a **passive pair** count hits `0` (`$51138..$51150`), `$6E88` advances `+2` to the paired hostile row immediately, loading `$6E8D` (`spawnBudget`) and `$6FF49` (switching slots `56..58` from `OBSERVER` `$25D2` to `ATTACK SHIP` `$2688`, confirmed live in `passive-to-hostile-v14n3u7z`). When a **hostile pair** count hits `0` (`$51152`), `$6FF48` is cleared to `0`.
- **The Battle Craft Fleet counter (`$52964`) sums ALL 26 pairs in `$6E50..$6E83` = `90` craft (30 passive + 60 hostile).**
  - `$52964` adds the 26 count bytes at `$6E50, $6E52, …, $6E82` (`dbra d2` from `$19` = `25` down to `0`, mod 256). There is **no separate fleet counter** — `$6E90` is strictly the 6 `DION NORTH` mine sites.
  - Because `$51158` calls `$52964` after every destroyed craft and fires **Script `$81` (`129`, `$761EC`)** iff `d0 == 0`, wiping out Bil's Battle Craft Fleet requires destroying **all 90 craft across all 13 encounter pair groups** (`30` passive `OBSERVER`s + `60` hostile `ATTACK SHIP`s).
  - **Mine-site prerequisite (static ROM, from [`mercenary-iii-endgame.md`](mercenary-iii-endgame.md)):** programme `16`'s `5` hostile craft (`$6E62`) only appear via Script `$79` on `DION NORTH` mine sites `2..5`, while destroying the 6th mine site fires Script `$7A` and sets universal win `flag $16` (which shuts off encounters at `$523E8` and all gated triggers). Therefore all `90` kills must happen **without reaching another ending first (`flag $16 == 0`)**, and the player must destroy **at least 2 and at most 5 `DION NORTH` mine sites** with armed `EXPLOSIVE`s.
  - **Four unoffered Bodies are required** to trigger all 13 pair groups: **`PAN`** (`body-20`, `$50`, group `12`, `5` hostile craft), **`THALIA`** (`body-21`, `$54`, group `11`, `8` hostile craft), **`PERSEUS`** (`body-26`, `$68`, group `22`, `12` hostile craft), and **`BACCHUS`** (`body-23`, `$5C`, group `24`, `6` passive + `3` hostile = `9` craft, already researched in [`mercenary-iii-casino-ending.md`](mercenary-iii-casino-ending.md)).
- **The 5 currently-gated Location Triggers (`136, 137, 140, 142, 143`)** live exclusively on **already-admitted Bodies** (`ERIS`, `GAEA`, `CLOTHO`, `DION`) and are gated solely because `ADMITTED_ENCOUNTER_PROGRAMMES = (0, 16, 36, 48)` in `tourcraft_export.py` does not yet admit programmes **`20, 24, 28, 40, 44`**. Un-gating those 5 triggers requires admitting programmes `20, 24, 28, 40, 44` (including passive-only programmes `40` and `44` whose hostile half has `count = 0`); reaching the full 90-craft fleet total additionally requires Body-Entry programmes `4, 8, 12` (`PAN`, `THALIA`, `PERSEUS`) and `BACCHUS` programme `32` (all 13 programmes `0..48`).
- **Script `$81` (`129`, `$761EC`, `avail = $A0`, confirmed live on both Hero and Candidate-default branches):** prints `NEWSFLASH - BIL'S BATTLERS BLASTED` / `BATTLE CRAFT FLEET TOTALLY WIPED OUT` / `MERCENARY DESTROYS P C BIL'S POWER BASE`, sets **`flag $14`** (`$7271` bit 4), and jumps to the shared **`$75F0A`** epilogue (setting universal win **`flag $16`**, disabling `$05`/`$06`, `P C BIL FLEES AS CREDITORS MOVE IN`, `$28 model_swap_b`, and Hero vs Candidate-default + Margaret's congratulations). Normal play continues (`dead = 0`).

---

## 1. Player Projectiles, Firing & Hit Detection (ROM Disassembly)

### Firing launcher (`$511D2..$513E8`) and main-loop dispatch (`$5A66E`, `$5A832`, `$5A8D4`)

Mercenary III's Player Projectile launcher at `$511D2..$513E8` is the direct counterpart of Damocles's `$050BE6` `encounterPass` launcher ([`web/src/damocles/encounter.ts`](../../web/src/damocles/encounter.ts#L198)):

| Check / Step | ROM address | Exact condition / effect |
| --- | :---: | --- |
| Main-loop dispatch | `$5A66E` / `$5A832` / `$5A8D4` | **Indoors (`$7142 == 1`):** calls `$51062` (projectile stepper), `$523E0`, `$524B8` — **never calls `$511D8`**. **Outdoors (`$7142 == 0`):** calls `$511D8`, `$51062`, `$523E0`, `$524B8`. **Space (`$7142 == 2`):** calls `$511D8`, `$51062`. |
| Fire cooldown | `$511D2..$511DC` | If `$6ECC != 0`, decrements `$6ECC -= 1` (`$511D2`) and returns. Set to `1` on fire (`$51220`), so the craft fires at most once every 2 main-loop passes. |
| Fire input | `$511DE..$511E2` | `move.b $7056.w, d0; bpl $511D6` — **held bit 7 of IKBD joystick 1 byte `$7056`** (written exclusively by IKBD packet `$FF` at `$56708`). There is no separate keyboard fire scancode in the ST ROM. |
| Vehicle / on-foot guard | `$511E4..$511F4` | Refuses if **`$7144 < 0`** (on foot: `$7144 == $FFFF`; aboard any pilotable craft such as `EAGLE 9SE` slot `0`, `$7144 == slot >= 0` set at `$555A0`), **`$725A != 0`**, or **`$6EB2 != 0`** (taxi/bus passenger). **No extra item or specific craft check exists** — `EAGLE 9SE` (and any other pilotable craft) fires out of the box. |
| Candidate shoot-out penalty | `$511F6..$51202` | If **`flag $0A`** (`$7272` bit 2, election candidate) is set, fires **Script `$12` (`18`, `$757A5`, `avail = $A0` one-shot)**: `adjust_6EAA $94` (`-6%` poll), `NEWSFLASH - GUN CRAZY CANDIDATE` / `RELIABLE SOURCES REPORT <player> IN SHOOT-OUT`, and schedules a `3,000`-tick `POLL UPDATE` at `$754C9`. |
| Projectile slot allocation | `$51204..$5121E` | Scans **3 Player Projectile slots: `50` (`$C8`), `51` (`$CC`), `52` (`$D0`)** for the first slot with `$5492(a0) == 0`. If all 3 are active, returns without firing. All 3 slots share model offset **`$24D6`** (`$30F8E` in `$2EAB8`). |
| Sound & lifespan | `$51220..$51246` | Sets `$6ECC ← 1`, plays sound **`$4CA40`** at priority `3` (`$7110 ← 3`, `$4BF54 ← $4CA40`), sets `$681C(a0) ← $715D` (current Body), clears `$681D(a0) ← 0` (outdoor), sets **`$5492(a0) ← 6`** (lifespan). |
| Aiming & velocity | `$51248..$513E8` | Adds player forward speed `$700A` and base projectile float **`#$000A1F00`** (`exp = 10`, `mant = $1F00`, `≈ 992`–`1024` units/pass at rest) via `$4BD34`. Projects onto the player's forward look vector: `vx = speed · cos(pitch) · sin(yaw)` (`$716A`, `$7176` → `$54CA`), `vy = speed · sin(pitch)` (`$716E` → `$5502`), `vz = speed · cos(pitch) · cos(yaw)` (`$716A`, `$7172` → `$553A`). Spawns projectile at player eye `($7146, $714A, $714E)` (`$581C/$5C1C/$601C`), then calls `$53C2A`. (There is no separate auto-aim; projectiles travel straight along the centre of the view.) |

### Bolt stepping, ground bounce & hit detection (`$51062..$511A6`)

1. **Bolt movement (`$51062..$510E8`):** loops `a0` from `$FC` (slot `63`) down to `$C8` (slot `50`) by `-4`. For each slot with `life != 0` and `life != $7FFF`:
   - Decrements `$5492(a0) -= 1`; if `0`, clears `$681C(a0)` and `$5492(a0)` and calls `$53C2A` (so a bolt seeded with `life = 6` executes **5 active movement & collision passes**, expiring on the 6th).
   - Adds `(vx, vy, vz)` to `($581C, $5C1C, $601C)`.
   - **Ground bounce (`$5108A..$510AA`):** if `Y <= $C8` (`200`) and `$7142 != 2` (not in space), undoes `vy`, negates `vy = -vy`, and clamps `Y = $C9` (`201`).
   - Only **player bolt slots `$D0` (`52`), `$CC` (`51`), and `$C8` (`50`)** (`$510B4..$510CA`) call the collision check `$510EC`.
2. **Collision against encounter craft (`$510EC..$5110E`):**
   - Loops `a4` over encounter craft slots **`56..59` (`$E0, $E4, $E8, $EC`)**.
   - Requires same Body (`$681C(a4) == $713D`), computes `(dx, dy, dz)` via `$52590` (with 16-bit-wrapped X/Z), and tests **`withinAxisBox(delta, $180)`** (`384` units inclusive on all three axes, via `$5532E`).
   - Note: player bolts collide **only** with encounter craft slots `56..59` — they cannot destroy structures, mine sites, or ground objects.
3. **On hit (`$51110..$51196`):**
   - Plays sound **`$4CA40`** (`$7110 ← 3`), writes screen flash **`$AA00`** to `$53020`.
   - Calls **`$4CF6E`**: spawns a 3D debris particle burst at the destroyed craft's `(X, Y, Z, assocB)` (`d4 = 5`, **`$6EE2 ← $03FF`**, `$6EE6 ← 0`, branches to `$4D0BA`).
   - **Encounter pair update (`$51130..$51156`):**
     - `a0 = [$6E88]`; decrements `(a0)` by `1`.
     - If `(a0)` reaches `0`:
       - If `$6FF49 < 0` (hostile): clears **`$6FF48 ← 0`** (`$51152`, ending the active encounter).
       - If `$6FF49 >= 0` (passive): advances `a0 += 2`, stores `$6E88 ← a0`, loads **`$6E8D ← (a0)+`** (`spawnBudget`) and **`$6FF49 ← (a0)+`** (`$51140..$51150`), immediately escalating to the hostile pair (or leaving `$6E8D = 0` on passive-only pairs `40`/`44`, which then clear when `$6E86` counts down to `0` at `$520B6`).
   - **Battle Craft Fleet wipe check (`$51158..$5116A`):** calls **`$52964`** (sum of all 26 pair count bytes `$6E50, $6E52, …, $6E82` mod 256). If `d0 == 0`, calls `$55A1A` with **`d1 = $81` (`129`)**!
   - **System message `$31` (`$5116E..$51170`):** displays `ENEMY SHIP DESTROYED    -    ^2 LEFT` (token `^2` calls `$52978` → `$52964` to print the remaining fleet total in decimal).
   - **Slot teardown (`$51174..$51196`):** clears target craft `a4` (`$5492 = 0`, `$681C = 0`, `$641D = 0`, `$581C += $400`) and bolt `a0` (`$5492 = 0`, `$681C = 0`, `$641D = 0`), then calls `$53C2A`.

*(Panel indicator note, static ROM: `$51000..$51060` reads `$6FF49` every pass and switches the dashboard warning lamp between green/passive when `$6FF49 >= 0` and red/hostile when `$6FF49 < 0`.)*

---

## 2. Complete Encounter Pair Table (`$6E50..$6E83`) & Battle Craft Fleet Counter (`$52964`)

### How `$52964` counts the Battle Craft Fleet (static ROM, confirmed live)

```m68k
$52964: lea.l  $6e50.l, a2     ; start of encounter pair table
$5296A: moveq  #$0, d0
$5296C: moveq  #$19, d2        ; 26 iterations (25..0): $6E50, $6E52, ..., $6E82
$5296E: add.b  (a2), d0        ; sums BOTH passive and hostile count bytes (mod 256)
$52970: addq.w #$2, a2
$52972: dbra   d2, $5296e
$52976: rts                    ; d0 == 0 -> Script $81 (129) at $51162
```

Every one of the **26 pairs** (`13` passive + `13` hostile) in `$6E50..$6E83` contributes to `$52964`. In `start.ram`, the opening sum is **`30` passive `OBSERVER`s + `60` hostile `ATTACK SHIP`s = `90` craft total**. Every craft must be shot down for `$52964` to reach `0` and trigger Script `$81`.

### All 13 encounter pair groups (`$6E50..$6E83`)

Every caller in the entire ROM (`$5A208..$5A242` Body-Entry table + exhaustive scan of all script entries `1..192` for opcode `$2A`):

| Prog | Offset | `$2A` opnd / `$6FF48` req | Passive pair (`addr`: count, type) | Hostile pair (`addr`: count, type) | Total craft | Triggered by | Body (status) |
| ---: | :---: | :---: | :---: | :---: | ---: | --- | --- |
| `0` | `$00` | `$FF` / `$FFFF` | `$6E50`: `3`, `$01` | `$6E52`: `7`, `$FF` | `10` | **Body Entry** (`$5A20E`) | `TOLOSA` (`$64`, **admitted**) |
| `4` | `$04` | `$FB` / `$FFFB` | `$6E54`: `0`, `$01` | `$6E56`: `5`, `$FE` | `5` | **Body Entry** (`$5A238`) | **`PAN`** (`$50`, **unoffered**) |
| `8` | `$08` | `$F7` / `$FFF7` | `$6E58`: `0`, `$01` | `$6E5A`: `8`, `$FD` | `8` | **Body Entry** (`$5A22A`) | **`THALIA`** (`$54`, **unoffered**) |
| `12` | `$0C` | `$F3` / `$FFF3` | `$6E5C`: `0`, `$01` | `$6E5E`: `12`, `$FE` | `12` | **Body Entry** (`$5A21C`) | **`PERSEUS`** (`$68`, **unoffered**) |
| `16` | `$10` | `$EF` / `$FFEF` | `$6E60`: `0`, `$01` | `$6E62`: `5`, `$FE` | `5` | Script `$79` (`121`, mine sites `2..5`) | `DION` (`$10`, **admitted**) |
| `20` | `$14` | `$EB` / `$FFEB` | `$6E64`: `0`, `$01` | `$6E66`: `3`, `$FD` | `3` | Script `$8F` (`143`, **gated**) | `DION` (`28:$44`, **admitted**) |
| `24` | `$18` | `$E7` / `$FFE7` | `$6E68`: `4`, `$01` | `$6E6A`: `6`, `$FF` | `10` | Script `$8E` (`142`, **gated**) | `DION` (`2:$AB`, `2:$9D`, **admitted**) |
| `28` | `$1C` | `$E3` / `$FFE3` | `$6E6C`: `0`, `$01` | `$6E6E`: `4`, `$FE` | `4` | Script `$8C` (`140`, **gated**) | `CLOTHO` (`50:$01`, **admitted**) |
| `32` | `$20` | `$DF` / `$FFDF` | `$6E70`: `6`, `$01` | `$6E72`: `3`, `$FE` | `9` | Script `$8D` (`141`) | **`BACCHUS`** (`24:$31`, **unoffered** / `#1195`) |
| `36` | `$24` | `$DB` / `$FFDB` | `$6E74`: `4`, `$01` | `$6E76`: `4`, `$FD` | `8` | Script `$87` (`135`) & `$77` (`119` edict) | `VESTA` (`5:$52`, `5:$55`, **admitted**) |
| `40` | `$28` | `$D7` / `$FFD7` | `$6E78`: `6`, `$01` | `$6E7A`: `0`, `$FE` | `6` | Script `$88` (`136`, **gated**) | `ERIS` (`18:*`, `20:*`, **admitted**) |
| `44` | `$2C` | `$D3` / `$FFD3` | `$6E7C`: `5`, `$01` | `$6E7E`: `0`, `$FF` | `5` | Script `$89` (`137`, **gated**) | `GAEA` (`7:$39`, `14:$88`, `15:*`, **admitted**) |
| `48` | `$30` | `$CF` / `$FFCF` | `$6E80`: `2`, `$01` | `$6E82`: `3`, `$FE` | `5` | Script `$8A` (`138`) | `LOGOS` (`8:$32`, **admitted**) |
| **Total** | | | **`30` passive** | **`60` hostile** | **`90`** | `4` Body-Entry + `9` Script `$2A` | **4 unoffered Bodies needed** |

Hostile type bytes select the simultaneous-craft actor lists at `$52056..$52072`: `$FF` (`-1`) → `$523B4` (**1** `ATTACK SHIP` at a time), `$FE` (`-2`) → `$523BC` (**2** simultaneous `ATTACK SHIP`s), `$FD` (`-3`) → `$523CA` (**3** simultaneous `ATTACK SHIP`s). Passive type `$01` selects `$523A0` (up to **3** `OBSERVER`s).

*(Note: `$6FF48` is also saved/restored across Save/Load at `$56494`/`$565A2` and cleared on space launch `$56B66 → $511A8`, Body Entry `$5A202 → $511A8`, and win flag `$16` `$523E8 → $511A8`. None of those modify `$6E50..$6E83` — only shooting down craft at `$51134` decrements the pair counts.)*

---

## 3. The 5 Currently-Gated Location Triggers (`136, 137, 140, 142, 143`)

In `payload/dion/tourcraft/presentation/programmes.json`, `gatedLocationTriggers = [136, 137, 140, 142, 143]` (`$88, $89, $8C, $8E, $8F`). Every single one lives on an **already-admitted Body** (`ERIS`, `GAEA`, `CLOTHO`, `DION`) and is gated solely by `ADMITTED_ENCOUNTER_PROGRAMMES = (0, 16, 36, 48)` in [`research/mercenary-iii-st/m3lab/tourcraft_export.py`](../../research/mercenary-iii-st/m3lab/tourcraft_export.py#L686):

| Script | Hex / Addr / Avail | Prog / `$2A` / Pairs | Trigger locations (Body · Group:Cell · Building · Reg / Floor) | Exact ROM flow & text |
| ---: | :---: | :---: | --- | --- |
| `136` | `$88` / `$7612F` / `$E0` | `40` / `$D7` / `$6E78`: `6` pass, `0` host | `ERIS` · `18:$A9` (`09-10`, `$FF`/0), `18:$C9` (`09-12`, `$FF`/0), `18:$3C` (`BARGAIN TRADERS`, `$FF`/0), `18:$5E` (`ERIS POWER GENERATION`, `0`/0 indoor), `20:$36` (`06-03`, `$FF`/0), `20:$46` (`06-04`, `$FF`/0) | If `flag $16 == 0`: `$2A $D7`; if `flag $23 == 0`, prints `NEWSFLASH - AIR TRAFFIC CONTROL ALERT!` / `P C BIL FORCES ON EXERCISE MANOUVRES` and sets `flag $23`. **Confirmed live** (`gated-trigger-136-nyhgevs0`). |
| `137` | `$89` / `$76170` / `$E0` | `44` / `$D3` / `$6E7C`: `5` pass, `0` host | `GAEA` · `7:$39` (`STELLAR FACTORS`, `$FF`/0), `14:$88` (`08-08`, `$FF`/0), `15:$95` (`05-09`, `$FF`/0), `15:$59` (`09-05`, `$FF`/0), `15:$77` (`07-07`, `$FF`/0) | If `flag $16 == 0`: `$2A $D3`; if `flag $24 == 0`, prints `NEWSFLASH - EXCEPTIONAL AIR ACTIVITY OVER GAEA` and sets `flag $24`. (Static ROM.) |
| `140` | `$8C` / `$761C8` / `$E0` | `28` / `$E3` / `$6E6C`: `0` pass, `4 × $FE` | `CLOTHO` · `50:$01` (`BIL INDUSTRIES`, `0`/0 indoor) | If `flag $16 == 0`: `$2A $E3` (silent — no newsflash). (Static ROM.) |
| `142` | `$8E` / `$761DA` / `$E0` | `24` / `$E7` / `$6E68`: `4` pass, `6 × $FF` | `DION` · `2:$AB` (`BIL'S COTTAGE`, `$FF`/0), `2:$9D` (`BIL'S FARM`, `$FF`/0) | If `flag $16 == 0`: `$2A $E7` (silent — no newsflash). (Static ROM.) |
| `143` | `$8F` / `$761E3` / `$E0` | `20` / `$EB` / `$6E64`: `0` pass, `3 × $FD` | `DION` · `28:$44` (`BIL'S MOTHERS`, `$FF`/0) | If `flag $16 == 0`: `$2A $EB` (silent — no newsflash). (Static ROM.) |

**What un-gating the 5 Location Triggers vs. completing the full fleet requires:**
1. **Un-gating the 5 triggers (`136, 137, 140, 142, 143`):** add programmes `20, 24, 28, 40, 44` to `ADMITTED_ENCOUNTER_PROGRAMMES` in `m3lab/tourcraft_export.py` — `location_trigger_scripts` will automatically move all 5 triggers out of `gatedLocationTriggers` (`[]`) and export Scripts `$88, $89, $8C, $8E, $8F` into `programmes.json`.
2. **Completing the full 90-craft fleet:** additionally admit Body-Entry programmes `4, 8, 12` (`PAN`, `THALIA`, `PERSEUS`) and `BACCHUS` programme `32` (`ADMITTED_ENCOUNTER_PROGRAMMES = (0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48)`), and generalise `TourcraftEncounter['programme']` in `web/src/dion/tourcraftEncounter.ts` to any 4-aligned programme `0..48` (`number`), ensuring `$52424` (0-passive immediate hostile activation with `timer = $FFFF`) and `$51140` (passive-to-hostile advance, including passive-only `40`/`44` where `hostileCount == 0` so no hostile craft spawn and the encounter clears once `timer` expires at `$520B6`) work uniformly across all 13 groups.

---

## 4. Script `$81` (`129`, `$761EC`) & Unoffered Bodies Required

### Complete decoded flow of Script `$81` (`129`, `$761EC`, `avail = $A0`)

| Address | Opcode / Action | Exact ROM text / effect | Verification |
| --- | --- | --- | --- |
| `$761EC` | `clear_flag $0D` | Enters newsflash mode. | **Live Hatari** (both runs) |
| `$761EE..$76237` | `packed_text` × 3; `call $76710` | `NEWSFLASH - BIL'S BATTLERS BLASTED` / `BATTLE CRAFT FLEET TOTALLY WIPED OUT` / `MERCENARY DESTROYS P C BIL'S POWER BASE`. | **Live Hatari** (both runs) |
| `$76238..$7623D` | `call $766ED` (`150` ticks); `call $76710` | Pause and banner reset. | **Live Hatari** (both runs) |
| `$7623E` | **`set_flag $14`** | Sets *Battle Craft Fleet* win flag (`$7271` bit 4, flag `20`). | **Live Hatari** (both runs) |
| `$76240` | **`jump $75F0A`** | Shared game-won epilogue: disables scripts `$05`/`$06`, sets universal win **`flag $16`** (`$7271` bit 6), prints `P C BIL FLEES AS CREDITORS MOVE IN` (or `PRESIDENT BIL FLEES AS CREDITORS MOVE IN` if `flag $17 == 1`), executes **`$28 model_swap_b`** (slot `97` → `$3D6A` `BIL'S CHAIR`, slot `218` → `$0308` `NULL`), prints `NEWSFLASH CONTINUES:`, and branches on `flag $0A`:<br>• **Hero branch (`flag $0A == 0`):** `MERCENARY DECLARED STATE HERO` → `MERCENARY WINS FREEDOM OF GAMMA SYSTEM` → `$766BF` (`dead = 0`).<br>• **Candidate-default branch (`flag $0A == 1`):** `<player> WINS ELECTION ON BIL'S DEFAULT`, `clear_flag $0A`, `set_flag $09`, jumps to Margaret's congratulations (`$75C53`, skipping the "foil Bil" lines at `$75C9F` because `flag $16 == 1`) → `$766BF` (`dead = 0`). | **Live Hatari** (both Hero & Candidate branches!) |

### Unoffered Bodies required to wipe out all 90 Battle Craft

Three previously-unresearched Bodies — **`PAN` (`body-20`)**, **`THALIA` (`body-21`)**, and **`PERSEUS` (`body-26`)** — plus **`BACCHUS` (`body-23`, researched in [`mercenary-iii-casino-ending.md`](mercenary-iii-casino-ending.md) for `#1195`)** are required because their Body-Entry / Location-Trigger encounter pairs hold `5 + 8 + 12 + 9 = 34` of the `90` Battle Craft.

Body-landing parameters from `m3lab.body_records.compare_body_records(offset, start.ram, damocles-first-world.ram)` and `full-location-census-bzjd9ifm`:

| Field | `PAN` (`body-20`, `$50`, group `12`) | `THALIA` (`body-21`, `$54`, group `11`) | `PERSEUS` (`body-26`, `$68`, group `22`) |
| --- | --- | --- | --- |
| `centreX` | `$053A0` = `$FFF68700` (differs from Damocles) | `$053A4` = `$FFF72340` (differs) | `$053B8` = `$00191A90` (differs) |
| `centreY` | `$0572A` = `$00000000` (same) | `$0572E` = `$00000000` (same) | `$05742` = `$00000000` (same) |
| `centreZ` | `$05420` = `$0013AF10` (differs) | `$05424` = `$00135150` (differs) | `$05438` = `$001B2C40` (differs) |
| `extent` | `$054A0` = `$00101B80` (same) | `$054A4` = `$000F1900` (same) | `$054B8` = `$001117C0` (same) |
| `colour` | `$05522` = `$00000222` (same) | `$05526` = `$00000246` (same) | `$0553A` = `$00000322` (same) |
| `rotationRate` | `$07B3A` = `$0000085C` (same) | `$07B3E` = `$000027B8` (same) | `$07B52` = `$0000044C` (same) |
| `selectedLong` (sky draw list) | `$0787A` = `$0000791B` (`254` bytes) | `$0787E` = `$00007920` (`250` bytes) | `$07892` = `$00007941` (`230` bytes) |
| `skyNight` / `skyDay` | `$07BBA`/`$07BBC` = `$0110` / `$0550` (same) | `$07BBE`/`$07BC0` = `$0110` / `$0660` (same) | `$07BD2`/`$07BD4` = `$0111` / `$0445` (same) |
| `environment` | `$07C3A` = `$00120E02` (same) | `$07C3E` = `$00120F03` (same) | `$07C52` = `$FF060507` (same) |
| Island descriptor (1 island each, same as Damocles) | `$63272`: `PAN HADES LABOURCAMP`, `group = 12`, `origin = [421, 1799]`, `outline = $0098`, `landColour = $0222` | `$6327E`: `THALIA BASE CAMP`, `group = 11`, `origin = [1999, 3256]`, `outline = $008C`, `landColour = $0246` | `$632BA`: `ALKANE BASE`, `group = 22`, `origin = [3834, 821]`, `outline = $04D0`, `landColour = $0000` |
| Occupied cells / Location Triggers | `8` cells (`$14` `PAN HADES ADMIN DEPT`), `0` triggers | `13` cells (unnamed camp), `0` triggers | `12` cells (`$25` `RESEARCH LABORATORY`, `$14`/`$64` `EMERGENCY FACILITY`), `0` triggers |
| Island services (`$41800` / `$51A4E`) | `0` buses, `0` taxis, `0` passengers (`$41AA6 = $0000`) | `0` buses, `0` taxis, `0` passengers (`$41AA6 = $0000`) | `0` passengers; group list at `$424C6` (`first_word = $0200`) |
| Residents (`start.ram`) | `149` `PULVIN DETECTOR` (`12:$14` Floor `10`), `195` `TABLE` (`12:$14` Floor `10`), `172` `BLUE BEACON` (`12:$04` surf) | `173` `BLUE BEACON` (`11:$36` surf) | `45` `CANINE`, `161` `LAB TABLE`, `191` `CENTRIFUGE` (`22:$25` `RESEARCH LABORATORY`, Floor `0`) |
| Body-Entry encounter (`$5A208..$5A242`) | `$FFFB` (`prog 4` hostile @ `$6E56`: `5 × $FE` `ATTACK SHIP`) | `$FFF7` (`prog 8` hostile @ `$6E5A`: `8 × $FD` `ATTACK SHIP`) | `$FFF3` (`prog 12` hostile @ `$6E5E`: `12 × $FE` `ATTACK SHIP`) |

---

## 5. Live Hatari Probe Results (`almere`)

Five live runs were executed on `almere` via `restricted/mercenary-iii-1200/fleet-probe.py` and synced to `restricted/mercenary-iii-1200/runs/` in the main checkout:

| Run directory | Setup (including poked fields) | Key live observations |
| --- | --- | --- |
| `player-fire-and-kill-tz4419jz` | `DION` (`$10`) `27:$34` surface, `idle_script_pokes`. Phase A (`v6540`): on foot (`$7144 = $FFFF`), poked `$7056 = $80` (fire held). Phase B (`v6600`): poked `EAGLE 9SE` hover (`$7144 = 0`, `$7122 = 0`, `$7142 = 0`, `$702A/$702E/$7032`, `yaw = pitch = 0`, `$6FF48 = $00FE`, `$6E88 = $6E62`, `budget = 5`, `timer = $FFFF`). At `v6640`: placed coasting `ATTACK SHIP` (`slot 56`, `life = $8010`, `vel = 0`) at `(X, Y, Z - 1024)` and poked `$7056 = $80` (released `v6655`). | `v6570` (on foot, `joy=$80`): **zero bolts spawned** (`bolts={}`, `$6ECC=0`). `v6610` (in Eagle): `encBudget: 5→3`, 2 `ATTACK SHIP`s (`$2688`) active in slots `56, 57`, `fleetTotal=90`. `v6650` (after fire): slot `56` destroyed, **`debris6EE2: $00FF→$03FF`**, **`pair[$6E62]: 5→4`**, **`fleetTotal: 90→89`**, `encBudget: 3→2` (replacement spawned), **`ENEMY SHIP DESTROYED    -    89 LEFT`**. |
| `passive-to-hostile-v14n3u7z` | `TOLOSA` (`$64`) `23:$12` surface, `idle_script_pokes`, poked `$6E50 = 1` (1 passive `OBSERVER` left; hostile `$6E52` unchanged at `7, $FF`), `EAGLE 9SE` hover (`$6FF48 = $0001`, `$6E88 = $6E50`, `budget = 1`, `timer = $03E8`, `models[56..58] = $25D2`). At `v6640`: placed coasting slot `56` at `Z - 1024` and poked `$7056 = $80`. | `v6610`: `pair6E50=[1, 7]`, `fleetTotal=88`, `models56_58=$25D2` (`OBSERVER`), `encReq=$0001`, `encCursor=$006E50`. `v6655`: **`pair6E50: [1, 7]→[0, 7]`**, **`encCursor: $006E50→$006E52`**, **`encReq: $0001→$00FF`**, **`encBudget: 1→6`** (loaded `7` and spawned 1 hostile craft), **`models56_58: $25D2→$2688` (`ATTACK SHIP`)**, `debris6EE2=$03FF`, `fleetTotal=87`, **`ENEMY SHIP DESTROYED    -    87 LEFT`**. |
| `fleet-wiped-out-hero-9nc6tyoc` | `DION` (`$10`) `27:$34`, `idle_script_pokes(flags_lo=0)` (`flag $0A = 0`), poked all 26 pair counts in `$6E50..$6E82` to `0` except `$6E62 = 1` (`fleetTotal = 1`), `EAGLE 9SE` hover (`$6FF48 = $00FE`, `$6E88 = $6E62`, `budget = 1`, `timer = $FFFF`). At `v6640`: placed last `ATTACK SHIP` at `Z - 1024` and poked `$7056 = $80`. | `v6670`: **`pair[$6E62]: 1→0`**, **`encReq: $00FE→$0000`**, **`fleetTotal: 1→0`**, `debris6EE2=$03FF`, **`ENEMY SHIP DESTROYED    -    0 LEFT`**, **`scriptPC: $6FF54→$761EC` (Script `$81`)**. `v7100..v7500`: **`NEWSFLASH - BIL'S BATTLERS BLASTED`** → **`MERCENARY DESTROYS P C BIL'S POWER BASE`**. `v7900`: **`f14_fleet: false→true`**. `v8400`: **`f16_won: false→true`**, **`models[97]: $0308→$3D6A` (`BIL'S CHAIR`)**, **`models[218]: $8514→$0308` (`NULL`)**, `NEWSFLASH CONTINUES:`. `v9000..v9600`: **`MERCENARY WINS FREEDOM OF GAMMA SYSTEM`**, returns idle (`$6FF54`), `dead=0`. |
| `fleet-wiped-out-candidate-9ybyof6k` | Same poked setup as `fleet-wiped-out-hero-9nc6tyoc` with **`flag $0A = 1`** (registered election candidate), `playerName = 'MERCENARY '`, Script `$12` enabled. | `v6670..v7300`: firing with `flag $0A = 1` immediately runs **Script `$12` (`$757A5`)** (`RELIABLE SOURCES REPORT MERCENARY IN SHOOT-OUT`, **`poll: $27→$21`**, `-6%`), while destroying the last craft (`fleetTotal: 1→0`, `ENEMY SHIP DESTROYED    -    0 LEFT`) queues **Script `$81` (`129`)** right behind it. `v7900..v8600`: Script `$81` runs (`BATTLE CRAFT FLEET TOTALLY WIPED OUT` → **`f14_fleet=true`**, **`f16_won=true`**, `P C BIL FLEES AS CREDITORS MOVE IN`). `v9300..v10800`: **`models[97]=$3D6A`**, **`models[218]=$0308`**, **`f0A_cand: true→false`**, **`f09_decl: false→true`**, **`MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:`** → **`DO REMEMBER - WE SHALL BE KEENLY INTERESTED`** (confirming `flag $16 == 1` skips the "foil Bil" lines), then `POLL UPDATE: P C BIL 79% - MERCENARY 21%`, idle (`$6FF54`), `dead=0`. |
| `gated-trigger-136-nyhgevs0` | `ERIS` (`$2C`) `CAPITAL CITY` (`18:$A9`, surface), `idle_script_pokes(flags_lo=0, flags_hi=0)` (`flag $16 = 0`, `flag $23 = 0`). | `v6530`: gated Location Trigger **Script `$88` (`136`, `$7612F`)** fires immediately, requests `$2A $D7` (`prog 40` @ `$6E78`: `6` passive, `0` hostile), sets `encReq=$0001`, `encCursor=$006E78`, `encBudget: 6→3`, spawns 3 `OBSERVER`s (`$25D2`, slots `56..58`). `v6600..v6750`: **`NEWSFLASH - AIR TRAFFIC CONTROL ALERT!`** → **`P C BIL FORCES ON EXERCISE MANOUVRES`**. `v7200`: **`f23_atc: false→true`**, returns idle (`$6FF54`). |

*Probe scope note:* The four combat probes poke `EAGLE 9SE` flight registers (`$7144/$7122/$7142/$702A..$7032`), target craft slot `56` (`life = $8010`, `vel = 0`, `Z - 1024`), and (for the two ending runs) zero the other 25 pair counts in `$6E50..$6E82` so a single hit reaches `fleetTotal = 0`. Natural Player Projectile velocity (`$51248..$513E8`), ground bounce at `Y <= $C8` (`$5108A..$510AA`), the remaining 4 gated triggers (`137, 140, 142, 143`), Body-Entry encounter requests on `PAN`/`THALIA`/`PERSEUS` (`$5A208..$5A242`), and the passive-only `40`/`44` zero-hostile timer expiry (`$520B6`) are verified from **static 68000 ROM disassembly**.

---

## 6. Actionable Export, Runtime, Save/Resume & Playthrough Checklist for `#1201` & `#1202`

### Comparison with Damocles ([`web/src/damocles/`](../../web/src/damocles/))

| Mechanic | Damocles (`encounter.ts`, `session.ts`) | Mercenary III (`/dion`) |
| --- | --- | --- |
| Player Projectile launcher & stepper | `encounterPass` (`$050BE6`, 3 projectiles, `life = 6`, cooldown `1`, `speed + $000A1F00`, ground bounce `Y <= $C8`, hit box `$180`, flash `$AA00`, sound `$4CA40`, system message `$31`) | **Same algorithm.** Dion additions: candidate shoot-out penalty **Script `$12`** (`flag $0A` at `$511F6`), debris burst `$4CF6E` (`$6EE2 = $03FF`), active pair decrement in `$6E50..$6E83` (`$51130..$51156`), and **`$52964 == 0` → Script `$81` (`129`)** (`$51158..$5116A`) + `^2` remaining-fleet decimal token in message `$31`. |
| Encounter pool & triggers | Single-Body TOLOSA pool (`slots 8/11/15`) | 13 pair groups (`$6E50..$6E83`, `90` total craft) driven by 4 Body-Entry rules (`TOLOSA`, `PAN`, `THALIA`, `PERSEUS`) and 9 Script `$2A` programmes (`10` scripts). |

### Export checklist for `#1201` (`m3lab/tourcraft_export.py` → `payload/dion/tourcraft/`)

- [ ] **Admit `PAN` (`body-20`, `$50`, group `12`), `THALIA` (`body-21`, `$54`, group `11`), and `PERSEUS` (`body-26`, `$68`, group `22`) whole** per [`docs/agents/dion.md`](../agents/dion.md#admit-a-body) (alongside `BACCHUS` `body-23` from `#1195` so all 13 encounter pair groups are reachable):
  - Add `body-20`, `body-21`, `body-26` to `bodyAdmissions` in `research/mercenary-iii-st/tourcraft-promotion-manifest.json` with census pins `group-12.ram`, `group-11.ram`, `group-22.ram`, sky draw lists `$791B` (`254` B), `$7920` (`250` B), `$7941` (`230` B), and `PERSEUS`'s group-22 service list (`$424C6`).
- [ ] **Admit all 13 encounter programmes & un-gate the 5 Location Triggers (`136, 137, 140, 142, 143`):**
  - Update `ADMITTED_ENCOUNTER_PROGRAMMES = (0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48)` in `m3lab/tourcraft_export.py` so `gatedLocationTriggers` becomes `[]` and Scripts `$88, $89, $8C, $8E, $8F` (plus `$8D` on `BACCHUS`) export automatically.
- [ ] **Export Scripts `$12` (`18`, `GUN CRAZY CANDIDATE`) and `$81` (`129`, `BIL'S BATTLERS BLASTED`):**
  - Add `0x12` and `0x81` to `ENDGAME_SCRIPTS` / `BASE_AVAILABILITY_SCRIPTS` in `m3lab/tourcraft_export.py`.
- [ ] **Export Player Projectile model & sound:**
  - Ensure Player Projectile model `$30F8E` (`off = $24D6`, slots `50..52`) is exported in `promotion.json` / `geometry/` and sound programme `$4CA40` (fire & craft destruction) is exported in `sound.json`.
- [ ] **Update `tourcraftContent.ts` & repin identity:** add `PAN`, `THALIA`, `PERSEUS` to `BODY_GROUPS`, `CAPTURES`, `readSystem` sky draw-list names, and `ARRIVALS` in `tourcraftSession.ts`; update counts in `test_tourcraft_export.py` and `dion-tourcraft-content.test.ts`; run `bun run dion:identity --ref HEAD --write` and review affected taxi audits.

### Runtime, Save/Resume & test checklist for `#1201` (`web/src/dion/`, `web/test/`)

- [ ] **Implement Player Projectile firing, stepping & hit detection (`web/src/dion/tourcraftEncounter.ts`, `tourcraftSession.ts`):**
  - Replace the `fire()` stub at `tourcraftSession.ts:1858` with the authentic `$511D2..$513E8` launcher (outdoors `$7142 == 0` or space `$7142 == 2`, aboard any pilotable craft `$7144 >= 0` with `$6EB2 == 0`, cooldown `1`, 3 Player Projectile slots `50..52`, `life = 6`, velocity `playerSpeed + $000A1F00`, sound `$4CA40`, and `flag $0A` → Script `$12`).
  - Implement `$51062..$511A6` projectile stepping (ground bounce at `Y <= $C8`, `$180` axis-box hit test against encounter craft `slots 56..59`, flash `$AA00`, debris `$6EE2 = $03FF`, `destroyEncounterCraft`, system message `$31` expanding `^2` from `fleetRemaining(pairBytes)`, and **`fleetRemaining === 0` → `this.narrative.start(0x81)`**).
  - Render active Player Projectiles (`slots 50..52`, model `$30F8E`) in Authentic (`tourcraftFrame.ts`) and Enhanced (`enhancedScene.ts`) views, plus wire `$51000` red/green encounter lamp in `panel.ts` if not already live.
- [ ] **Support all 13 encounter programmes in `tourcraftEncounter.ts`:**
  - Generalise `programme` from `0 | 16 | 36 | 48` to `0..48` (step `4`), wire `bodyEntryEncounterRequest` for `PAN` (`$50 → $FFFB`), `THALIA` (`$54 → $FFF7`), `PERSEUS` (`$68 → $FFF3`), and `TOLOSA` (`$64 → $FFFF`), and handle passive-only programmes `40`/`44` (`hostileCount === 0`) cleanly on last passive kill.
- [ ] **Persist new combat state & bump `TOURCRAFT_SAVE_SCHEMA_VERSION`:**
  - Persist `fireCooldown` (`$6ECC`) and active Player Projectiles (`slots 50..52`) through `tourcraftState.ts`, `tourcraftSave.ts`, and `tourcraftRestore.ts`.
- [ ] **Expose harness state in `web/src/dion/boot.ts` `canvas.dataset`:**
  - Expose `fleetRemaining` (sum of the 26 counts in `pairBytes`), `fleetWiped` (`flags[20]` / `flag $14`), `activeProjectiles`, and `activeEncounterCraft` alongside `won` (`flags[22]` / `flag $16`).
- [ ] **Unit & Save/Resume tests (`web/test/`):**
  1. Player Projectile firing: refused on foot and indoors, works in `EAGLE 9SE`, 3-projectile cap, cooldown `1`, ground bounce at `Y <= 200`, `flag $0A` triggers Script `$12` (`GUN CRAZY CANDIDATE`, `-6%` poll).
  2. Hit detection & encounters: `$180` hit box destroys craft, decrements `pairBytes`, prints `ENEMY SHIP DESTROYED - <N> LEFT`, passive-to-hostile promotion (`$6E50 → $6E52`), passive-only expiry (`prog 40/44`), re-triggering after space launch clears `$6FF48` while preserving `$6E50..$6E83`, and Save/Resume mid-combat with projectiles in flight.
  3. All 5 un-gated Location Triggers (`136, 137, 140, 142, 143`) and `PAN`/`THALIA`/`PERSEUS` Body-Entry encounters (`$FFFB`, `$FFF7`, `$FFF3`), plus the mine-site `2..5` prerequisite (`prog 16` via Script `$79` without hitting site 6's `flag $16`).
  4. Fleet wipe (`fleetRemaining: 1 → 0`): triggers Script `$81` (`129`), sets `flag $14` + `flag $16`, runs `model_swap_b`, and verifies both Hero and Candidate-default branches.

### Browser Solution Playthrough checklist for `#1202` (`web/playthrough/dion/`)

- [ ] **Add `web/playthrough/dion/ending-fleet.playthrough.ts`** (and its CI job in `.github/workflows/playthrough.yml`) verifying the *Blast Bil's Battle Craft Fleet* ending end-to-end in the browser:
  - **Full route & re-entry rule (from §2):** Reaching all `90` craft in an unbroken game visits `TOLOSA`, `PAN`, `THALIA`, `PERSEUS` (Body Entry), `BACCHUS` (`24:$31`), `ERIS`, `GAEA`, `CLOTHO`, `VESTA`, `LOGOS`, and `DION` (including destroying `2..5` `DION NORTH` mine sites — never all `6` — to trigger Script `$79` programme `16`, while keeping `flag $16 == 0`). Launching into space clears `$6FF48` without altering `$6E50..$6E83`, so Body-Entry and Location-Trigger encounters cleanly re-trigger on return whenever craft remain in their pair.
  - **Playthrough feasibility on `almere`:** Rather than flying 13 multi-Body crossings and shooting 90 craft in one CI job, `#1202` should use a documented Evidence Playthrough built start (keeping `flag $16 == 0`) that exercises real live Player Projectile combat (`EAGLE 9SE` fire, `ENEMY SHIP DESTROYED` countdown, passive-to-hostile promotion, and a final live kill taking `fleetRemaining` to `0` — either after a real built start that clears the remaining pairs via session actions or a documented pre-cleared pair state, with all 13 programmes and the full 90-craft sum covered in `#1201`'s unit tests) and asserts Script `$81` completes (`fleetWiped === 'true'`, `won === 'true'`, `NEWSFLASH - BIL'S BATTLERS BLASTED`, `BATTLE CRAFT FLEET TOTALLY WIPED OUT`, `MERCENARY DESTROYS P C BIL'S POWER BASE`, `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`).

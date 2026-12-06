# Mercenary III: Election win mechanics, `BIL'S BILL` (slot `123`), and the *Veto the Bill* ending (Script `$70`)

Research for [#1181](https://github.com/odogono/mercenary/issues/1181), part of [#1180](https://github.com/odogono/mercenary/issues/1180), 2026-12-06. It recovers from the Mercenary III Atari ST ROM (`restricted/mercenary-iii-708/presentation/exact2/start.ram`, SHA-256 `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170`), the full 57-group location census (`restricted/mercenary-iii-647/runs/full-location-census-bzjd9ifm`), and live Hatari runs on `almere` the exact mechanics needed to play the *Veto the Bill* ending end-to-end in `/dion`:

1. **Winning the election legitimately** (becoming President `flag $12` without setting universal win `flag $16`): poll bytes `$6EAA`/`$6EAB`, every positive and negative poll source, the 6-advert overspend trap (Script `$10`), `OPINION POLE` (slot `92`), `BALLOT PAPER` (slots `162`/`190`, Scripts `$02`/`$03`), the 9-hour election deadline (`$5A3D0..$5A3FA`), and Script `$77` (`119`).
2. **`BIL'S BILL` (slot `123` / `$7B`) and `VESTA PARLIAMENT` (`5:$64`)**: how the player enters `VESTA PARLIAMENT` (`key = 10` → `DOOR KEY A` slot `34`), acquires `BIL'S BILL` on Floor `3`, and triggers Script `$70` (`112`, *Veto the Bill*) or Script `$6F` (`111`, *Adopt the Bill*) on Floor `2`.
3. **Every branch of Script `$70` (`112`)**: silent returns (`flag $16`, `flag $27`, not carrying `BIL'S BILL`), non-President rejection (`flag $12 == 0`), and the full President *Veto the Bill* win sequence (two 750-tick timed continuations, `$28 model_swap_b`, shared game-won epilogue `$75F0A`, and encounter suppression).
4. **Gap analysis & actionable export/runtime checklist for [#1182](https://github.com/odogono/mercenary/issues/1182)**.

Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), the Hatari probe script (`restricted/mercenary-iii-1181/veto-probe.py`) and raw RAM captures (`restricted/mercenary-iii-1181/runs/`, synced from `almere`) stay ignored under `restricted/` in the main checkout per [`research/mercenary-iii-st/README.md`](../../research/mercenary-iii-st/README.md). Throughout this report, **live Hatari observations** (§4) are explicitly distinguished from **static 68000 ROM disassembly** where a branch was not exercised live.

## Outcome

- **Election flags disambiguated (`$7270..$7277`).**
  - **`flag $09`** (`$7272` bit 1) = **Election declared** (set at `$759D8` when Script `$77` starts, and at `$75F9C` in the *Blow it up* candidate-default branch) — it is *not* the presidential authority flag.
  - **`flag $0A`** (`$7272` bit 2) = **Registered candidate** (set when completing `CANDIDATE'S LOG` slot `89` at `$567C2`; cleared at `$75BA8` when the election is declared).
  - **`flag $12`** (`$7271` bit 2, flag `18`) = **Player is President** (set at `$75C26` on winning the election in Script `$77`, or at `$75063` in Script `$0F` if registering after Bil is already barred).
  - **`flag $17`** (`$7271` bit 7, flag `23`) = **P C Bil is President** (set at `$75A09` or `$75BF4` when Bil wins).
  - **`flag $16`** (`$7271` bit 6, flag `22`) = **Universal Game Won** — **not** set when winning the election in Script `$77`, so the newly elected President must still veto `BIL'S BILL` (or blow up the six `DION NORTH` mine sites) to win!
  - **`flag $27`** (`$7277` bit 7, flag `39`) = **Bill already decided** (set in both Script `$6F` and Script `$70`).
- **Winning the election legitimately (`$5A3D0..$5A3FA`, `$52DE8..$52E2B`, `$759D2..$75D24`).**
  - The game starts at BCD **`$6EAA = $27` (27% player)** vs **`$6EAB = $73` (73% Bil)**.
  - When the game clock `$6FCE` reaches **`$7E90` (`32,400` s = `9:00:00`)** while `flag $09 == 0`, `$5A3E2` fires **Script `$77` (`119`)**.
  - In the registered-candidate branch (`$75BA6`), `$75BAE` executes `if_below_6EAA $50 -> $75C22` (`cmp.b $6eaa.w, d0; bcs`, strictly `$50 < $6EAA`). The player must hold **at least `51%` (`$51`)** to win; **`50%` (`$50`) loses to Bil** (both boundaries confirmed live on Hatari).
  - On victory (`$75C22`), Script `$77` adds `+1%` (`$51 → $52`), sets **`flag $12`**, clears `flag $0A`, sets `flag $09`, leaves **`flag $16` clear**, and executes **`$20 object_bit $22 $87`** to silently set bit 7 (`$80`) on **`DOOR KEY A` (slot `34` / `$22`)** — unlocking `VESTA PARLIAMENT` (`5:$64`) without requiring a trip to `MARGARET'S RETREAT` (`18:$36`). Ex-President Margaret then congratulates the player and branches on `flag $16 == 0` (`$75CE2`) to `NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:` / `THAT AWFUL OUTSIDER - SUCH A BOUNDER!` (confirmed live).
  - **Raising `$6EAA` by `+24%`+:** Six advertising agencies on `ERIS` (`$14` `+6%`, `$15` `+7%`, `$04` `+6%`, `$0E` `+4%`, `$9A` `+3%`, `$9B` `+3%`, setting `flags $00..$05`), *Meet the People* on `VESTA` (`$1B` `+5%`), picking up `CHILD` / Alison on `VESTA` (`$1C` `+4%`, must drop before `1,500` ticks), and paying `6M` back taxes on `ERIS` (`$9F` `+6%`). Buying **all 6** advertising agencies (`flags $00..$05 == $3F`) triggers **Script `$10`** (`$52D06..$52D12`), slashing the poll by **`-20%`** (`adjust_6EAA $80`, confirmed live). Voting on `BALLOT PAPER` (`162`/`190`) never helps: voting for Bil (`CHOICE 1`) triggers Script `$02` (`-15%`), voting for anyone else triggers Script `$03` (sets `flag $08`, no poll change), and voting a second time disqualifies the candidate (`BALLOT FRAUD`, clears `flag $0A`).
- **`BIL'S BILL` (slot `123` / `$7B`) and Script `$70` (`112`, `$75DF3`).**
  - `BIL'S BILL` sits on top of `LECTERN` (slot `122`) on **Floor `3`** of **`VESTA PARLIAMENT`** (`VESTA` · `POLITBURO CITY` · `04-06`, group `5`, cell `$64`, `slot-070`), state byte `$04` (**free Take**, no interior keys). The outer ground-floor entrance door (`att[4]`, `key = $F0`) inherits placement `key = 10`, which resolves via `key / 2 + $1D` to **`DOOR KEY A` (slot `34`)** — already granted by Script `$77` (or physically collectable at `ERIS · CAPITAL CITY · MARGARET'S RETREAT`, `18:$36`, Floor `0`).
  - To veto the bill, the player does **not** Drop or Open `BIL'S BILL`: they simply **carry** slot `123` and walk into **Floor `2`, 1-based region `8` (`NO'S LOBBY`, `0-based reg[7]`)** of `VESTA PARLIAMENT` (`5:$64`), which fires Location Trigger **Script `$70` (`112`, `avail = $E0`)**. (Floor `2`, 1-based region `10`, `AYE'S LOBBY`, fires Script `$6F` *Adopt the Bill*.)
  - Without `flag $12`, Script `$70` prints `YOU HAVE NO AUTHORITY TO DEAL WITH BILLS` and changes no flags (confirmed live). With `flag $12 = 1`, Script `$70` immediately sets **`flag $27`** and **`flag $16`** (universal Game Won), prints `WE RECOGNISE YOUR AUTHORITY PRESIDENT ]` / `AND THAT YOU REJECT THE BILL YOU HOLD`, then runs two `750`-tick (`$02EE`) timed continuations: `$75E45` (`NEWSFLASH - DION NORTH SAVED!` / `PRESIDENT ] VETO'S BIL'S MINING BILL`) and `$75F0A` (`P C BIL FLEES AS CREDITORS MOVE IN`, `$28 model_swap_b` vacating `BIL'S CHAIR`, `NEWSFLASH CONTINUES:`, `MERCENARY DECLARED STATE HERO`, `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`, confirmed live).
- **Zero unoffered Bodies are required for `#1182`.** An exhaustive scan of all 57 groups in the full location census confirms every election campaign trigger, polling station, and parliament trigger lives on Bodies **already admitted** in `/dion` (`ERIS`, `VESTA`, `DION`, `GAEA`, `TOLOSA`). Nearly the entire *Veto the Bill* path is already exported and wired in `/dion`; `#1182` only needs to export and wire `BALLOT PAPER` Scripts `$02`/`$03`, expose election/president fields in `boot.ts` `canvas.dataset`, and add end-to-end test coverage.

---

## 1. Election poll, campaign mechanics, and winning legitimately

### Poll bytes and BCD arithmetic (`$52DE8..$52E2B`)

Two BCD bytes hold the election standing: `$6EAA` (player's percentage, seeded to `$27` = `27%` in `start.ram`) and `$6EAB` (Bil's percentage, seeded to `$73` = `73%`).

- **Script opcode `$16` (`adjust_6EAA`, `$52DE8..$52E1C`):** adds the inline operand byte `d0` to `$6EAA` using 68000 `abcd.b d0, d1`.
  - Positive operand (`bit 7 == 0`, e.g. `$06` = `+6%`): clamped to `$99` (`99%`) on BCD carry.
  - Negative operand (`bit 7 == 1`, ten's-complement BCD, e.g. `$99` = `-1%`, `$94` = `-6%`, `$93` = `-7%`, `$92` = `-8%`, `$90` = `-10%`, `$88` = `-12%`, `$85` = `-15%`, `$80` = `-20%`): clamped to `$01` (`1%`) when the result is zero or lacks carry.
  - Recomputes `$6EAB = sbcd.b($6EAA, 0)` (`100 - $6EAA` in BCD).
- **Script opcode `$17` (`if_below_6EAA`, `$52E1E..$52E2B`):** executes `cmp.b $6eaa.w, d0; bcs.w $52b9a` (`d0 - [$6EAA]`, branching when Carry is set, i.e., **unsigned `d0 < $6EAA`**). In Script `$77` at `$75BAE`, `d0 = $50`, so the win condition is strictly **`$6EAA >= $51` (`51%`)**.

### Complete inventory of positive poll sources (exhaustive scan of all 200 scripts `$00..$C7`)

Starting from `27%`, the player needs **at least `+24%`** to reach `51%`:

| Source | Body · Island · Building | Trigger | Script | Cost | Poll (`$6EAA`) | Flag / side effect |
| --- | --- | --- | :---: | ---: | :---: | --- |
| `WILMOT AD AGENCY` | `ERIS` · `CAPITAL CITY` · `09-14` (`18:$E9`) | Location Trigger (`reg 0, flr 1`) | `$14` (`20`) | `6M` | **`+6%`** (`$06`) | `set_flag $00`; timed `$754C9` (`6,000` ticks) |
| `EKMPV AD AGENCY` | `ERIS` · `VELOS CITY` · `04-05` (`17:$54`) | Location Trigger (`reg 0, flr 1`) | `$15` (`21`) | `5M` | **`+7%`** (`$07`) | `set_flag $01`; timed `$754C9` (`6,000` ticks) |
| `ERIS TELEVISION` | `ERIS` · `VELOS CITY` · `04-01` (`17:$14`) | Location Trigger (`reg 0, flr 9`) | `$04` (`4`) | `18M` | **`+6%`** (`$06`) | `set_flag $02`; timed `$754C9` (`9,000` ticks) |
| `FUTURE PUBLISHING` | `ERIS` · `KEY WEST` · `02-07` (`21:$72`) | Location Trigger (`reg 0, flr 1`) | `$0E` (`14`) | `3M` | **`+4%`** (`$04`) | `set_flag $03`; timed `$754C9` (`6,000` ticks) |
| `NEWS INTER GALACTIC` | `ERIS` · `KEY WEST` · `04-08` (`21:$84`) | Location Trigger (`reg 10, flr 0`) | `$9A` (`154`) | `4M` | **`+3%`** (`$03`) | `set_flag $04`; timed `$754C9` (`9,000` ticks) |
| `EUROPRESS PUBLISHING` | `ERIS` · `KEY WEST` · `05-08` (`21:$85`) | Location Trigger (`reg 4, flr 0`) | `$9B` (`155`) | `3M` | **`+3%`** (`$03`) | `set_flag $05`; timed `$754C9` (`6,000` ticks) |
| Meet the People (voter + Alison) | `VESTA` · `POLITBURO CITY` · `GALAXY SPACEPORT` (`5:$40`) | Location Trigger (`reg 11, flr 0`) | `$1B` (`27`) | Free | **`+5%`** (`$05`) | Timed `$75437` (`3,000` ticks) → `+5%` + `msg#7` |
| Pick up `CHILD` (Alison, slot `216`) | `VESTA` · `POLITBURO CITY` · `GALAXY SPACEPORT` (`5:$40` surface) | Pickup script (slot `$D8`) | `$1C` (`28`) | Free | **`+4%`** (`$04`) | `+4%` after `500` ticks; if still held `1,500` ticks later (`$7549E`), **`-15%`** (`CHILD KIDNAPPED`) |
| Pay back taxes | `ERIS` · `CAPITAL CITY` · `EXCHEQUER DISTRICT A` (`18:$11`) | Location Trigger (`reg 0, flr 4`) | `$9F` (`159`) | `6M` | **`+6%`** (`$06`) | `set_flag $20`; timed `$756D8` (`2,500` ticks) → `+6%` (`BOOSTS EXCHEQUER`). If cash `< 6M`, zeroes cash and clears `flag $0A` (`RULE 7`). |

**6-advert overspend penalty (`$52CCA..$52D16`, Script `$10` / `16`):**
When `set_flag` (`$10`) sets any flag `n < 6`, `$52CEA..$52D04` updates billboard string pointers (`$B47A` → `$7556 + 4n`, `$B33A` → `$7582 + 4n`) and `$52D06..$52D12` tests `(flags & $3F) == $3F`. Once **all six** ad agencies (`flags $00..$05`) have been bought, `$52D12` immediately starts **Script `$10`** (`avail = $A0`): after `500` ticks (`$76702`), it applies **`adjust_6EAA $80` (`-20%`)** and prints `NEWSFLASH - BIL STANDING ADVAVCES 20%` / `PUBLIC BORED WITH EXCESSIVE ] ADVERTS` + `msg#7` (`POLL UPDATE: P C BIL ^0% - ] [%`) — confirmed live in `ad-overspend-z2bvfbbs`. A player aiming for `>= 51%` must therefore buy **at most 5 of the 6** agencies (e.g. `EKMPV` `+7%` + `WILMOT` `+6%` + `FUTURE` `+4%` + `NEWS INTER GALACTIC` `+3%` + `EUROPRESS` `+3%` = `+23%` for `21M`, plus *Meet the People* `+5%` free → **`55%`**; or `ERIS TV` `+6%` + `EKMPV` `+7%` + `WILMOT` `+6%` + *Meet the People* `+5%` → **`51%`**).

### Negative poll penalties & disqualifications (static ROM disassembly)

| Script | Trigger | Poll / flag effect | Exact newsflash |
| :---: | --- | --- | --- |
| `$02` (`2`) | Reading `BALLOT PAPER` (`162`/`190`) item `0` (`CHOICE 1: P C BIL`) at `$55AFA` | **`-15%`** (`$85`), sets `flag $08` & `flag $21` (or if `flag $08` set: `BALLOT FRAUD`, clears `flag $0A`) | `] VOTES FOR P C BIL` / `POLL RATING SLASHED 15 POINTS TO [%` |
| `$03` (`3`) | Reading `BALLOT PAPER` (`162`/`190`) items `1..3` at `$55AF4` | 1st time: sets `flag $08` (no poll change). 2nd time: sets `flag $21`, **clears `flag $0A`** | `NEWSFLASH - ELECTION SCANDAL - BALLOT FRAUD` / `] DISQUALIFIED FOR MULTIPLE VOTE` |
| `$10` (`16`) | All 6 ad flags `0..5` set (`$52D06`) | **`-20%`** (`$80`) | `NEWSFLASH - BIL STANDING ADVAVCES 20%` / `PUBLIC BORED WITH EXCESSIVE ] ADVERTS` |
| `$11` (`17`) | Timed Detonator explosion while `flag $0A` set (`$4E050`) | **`-7%`** (`$93`) | `NEWSFLASH - VANDAL CANDIDATE SHOCK HORROR` / `BIL REPORTS ] IS BOMB BLAST FREAK` |
| `$12` (`18`) | Firing weapon while `flag $0A` set (`$511F6`) | **`-6%`** (`$94`) | `NEWSFLASH - GUN CRAZY CANDIDATE` |
| `$16` (`22`) | Leaving `ELECTION REGISTRAR` (`5:$45`, flr `0`) carrying `CANDIDATE'S LOG` (`89`) | **`-8%`** (`$92`), sets `flag $26` | `NEWSFLASH - ] STEALS ELECTION REGISTER!` |
| `$1C` (`28`) | Still holding `CHILD` (`$D8`) `1,500` ticks after pickup (`$7549E`) | **`-15%`** (`$85`) | `NEWSFLASH - CHILD KIDNAPPED` / `BIL ACCUSES ]` |
| `$3E`/`$3F` | Gambling while `flag $0A` set | **`-10%`** (`$90`) | `ELECTION CANDIDATE SEEN IN GAMBLING DEN` / `] POLL PLUMMETS TO [%` |
| `$85`/`$9C` | Carrying `BALLOT BOX` (`$6E`, slot `110`) `3,000` ticks after entering polling station (`$752F0`) | Sets `flag $21`, **clears `flag $0A`** | `NEWSFLASH - BALLOT BOX STOLEN` / `DISQUALIFIED FROM ELECTION` |
| `$1E`/`$9F` | Insufficient cash for Dooberry's `2M` (`3:$60`) or Exchequer's `6M` (`18:$11`) | Zeroes cash, **clears `flag $0A`** (`$756AC`) | `NEWSFLASH - ] GOES BROKE!` / `BARRED FROM ELECTION UNDER RULE 7` |

### `OPINION POLE` (slot `92`), `BALLOT PAPER` (slots `162`/`190`), and `openTable` gate (`$4D63C..$4D674`, `$55AD8..$55AFC`, static ROM)

- **Open gate (`$4D63C..$4D674`):** `OPINION POLE` (`$5C` = `92`, `GAEA · CHALDEA METROPOLIS · TRADE COMMISSION` `15:$88` Floor `1`, `openTable` mode `2`, doc `46`: `P C BIL ^0% - ] [%`) and the first `BALLOT PAPER` (`$A2` = `162`, `ERIS · CAPITAL CITY · ERIS POST OFFICE HQ` `18:$EC` Floor `1`, mode `2`, doc `44`) can only be opened while **`flag $0A == 1` and `flag $09 == 0`** (active candidate before election declaration). An original ST ROM typo at `$4D66C` repeats `cmpi.b #$5c, d1` instead of `#$be`, leaving the second `BALLOT PAPER` (`$BE` = `190`, `DION · BIRMINGHAM ISLAND · LAND REGISTRY` `2:$EF` Floor `1`) ungated.
- **Vote dispatch (`$4DD70..$4DD7C`, `$55AD8..$55AFC`):** reading a mode-2 document item stores the open slot (`$6F0E → $6F06`) and item index (`$6F05 → $6F07`). When the message finishes at `$55AD8`, if `$6F06` is `$A2` or `$BE`, `$55AEE` tests `$6F07`: item `0` (`CHOICE 1: P C BIL`) fires **Script `$02`**, while items `1..3` (`CHOICE 2..4`) fire **Script `$03`**.

### Election deadline timer (`$5A3D0..$5A418`) and Script `$77` (`119`, `$759D2`)

On every main-loop pass, `$5A3D0..$5A3FA` checks the 32-bit game clock `$6FCE` (seconds):

1. While **`flag $09 == 0`** (`$7272` bit 1 clear): once **`$6FCE >= $7E90` (`32,400` s = `9:00:00`)**, `$5A3E2` calls `$55A1A` to start **Script `$77` (`119`, `avail = $A0`)**.
2. Once **`flag $09 == 1`**: when **`$6FCE >= $EF10` (`61,200` s = `17:00:00`, 8 hours later)**, `$5A3F4` starts **Script `$13` (`19`, `DION MINING COMMENCED`)**, which immediately returns at `$75A75` if `flag $16` is set.

Complete decoded flow of **Script `$77`** (`$759D2..$75D24`):

| Address | Opcode / Action | Effect / exact ROM text |
| --- | --- | --- |
| `$759D2..$759ED` | `set_availability $05/$06 $00`; **`set_flag $09`**; `clear_flag $0D`; `packed_text`; `if_flag $0A -> $75BA6` | Marks election declared (`flag $09 = 1`), prints `NEWSFLASH - ELECTION RESULT DECLARED`, branches to `$75BA6` if player registered (`flag $0A`). (If unregistered: unopposed Bil victory `flag $17 = 1` unless `flag $16` set → `DAVID SUTCH - M R L P - ELECTED PRESIDENT`.) |
| `$75BA6..$75BAE` | `clear_flag $0D`; **`clear_flag $0A`**; `if_flag $16 -> $75C20`; **`if_below_6EAA $50 -> $75C22`** | Clears candidate status (`flag $0A = 0`). If already won (`flag $16`), jumps to `$75C20` (`+$49` + `+$01`). Otherwise branches to `$75C22` iff **`$6EAA >= $51` (`51%`)**. |
| `$75BB2..$75BFE` | **Candidate loses (`$6EAA <= $50`)** | `adjust_6EAA $99` (`-1%`, e.g. `50% → 49%` vs Bil `51%`), prints `CHALLENGE TO BIL DEFEATED` / `VICTORY FOR BIL WITH ^0% POLL` / `P C BIL APPOINTED PRESIDENT`, **`set_flag $17`**, schedules `$75A16` (`DION MINING TO PROCEED`) after `1,000` ticks (confirmed live in `election-loss-50pct-7s30nkz4`). |
| `$75C22..$75C50` | **Candidate wins (`$6EAA >= $51`)** | `adjust_6EAA $01` (`+1%`, e.g. `51% → 52%`), `clear_flag $0D`, **`set_flag $12`** (President), **`$20 object_bit $22 $87`** (silently sets held bit `$80` on **`DOOR KEY A` slot `34`** without adding a Carried Stack entry), prints `P C BIL DEFEATED` / `] POLLS [% - APPOINTED PRESIDENT` (confirmed live in `election-win-_9cp89_s`). **`flag $16` remains `0`.** |
| `$75C53..$75D22` | **Ex-President Margaret's message** | `MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:` / `MY DEAR MERCENARY - CONGRATULATIONS` / `WE KNEW YOU COULD DO IT!`. At `$75C9F`, `if_flag $16 !-> $75CE2` sees **`flag $16 == 0`** and prints `NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:` / `THAT AWFUL OUTSIDER - SUCH A BOUNDER!` before `DO REMEMBER - WE SHALL BE KEENLY INTERESTED` / `IN EVERYTHING YOU DO FROM NOW ON` (confirmed live through `$75CE5` in `election-win-_9cp89_s`). |

*(Note: there is also a secondary path to `flag $12` in Script `$0F` at `$75012..$75065` — if the player already won via another ending (`flag $16 == 1`) and then uses `CANDIDATE'S LOG`, it sets `flag $12`, but because `flag $16` is already set, Script `$70` silently returns at `$75DF3`. Winning the election via Script `$77` is therefore the sole path to `flag $12 == 1, flag $16 == 0`.)*

---

## 2. `BIL'S BILL` (slot `123`) and `VESTA PARLIAMENT` (`5:$64`)

### Building layout and acquisition

`VESTA PARLIAMENT` lives on **`VESTA` · `POLITBURO CITY` · `04-06`** (group `5`, cell `$64` = `100`, `bodyCell = [1087, 313]`, `origin = [32768, 34868]`, `slot-070`, `scale = 3,3`):

| Floor | `baseY` | Geometry | Doors / keys / lifts | Residents / Location Triggers |
| :---: | ---: | --- | --- | --- |
| `0` | `0` | `structure-015166` | Outer entrance `att[4]` (`leaves: [-150, 15, 150, 45]`, `key = $F0` → placement **`key = 10`** → `10 / 2 + $1D = 34 = $22` **`DOOR KEY A`**). Two keyless lifts (`att[0]` west `x ∈ [-2070, -1530]`, `att[1]` east `x ∈ [1530, 2070]`). | — |
| `1` | `317` | `structure-0159e4` | Keyless interior doors & lifts | — |
| `2` | `634` | `structure-0159e4` (`palette = 71`) | Keyless interior doors & lifts | **1-based region `8`** (`0-based reg[7]`, `x ∈ [-2040, -960], z ∈ [360, 1140]`): **`NO'S LOBBY`** → Location Trigger **Script `$70` (`112`, Veto the Bill)**.<br>**1-based region `10`** (`0-based reg[9]`, `x ∈ [960, 2040], z ∈ [360, 1140]`): **`AYE'S LOBBY`** → Location Trigger **Script `$6F` (`111`, Adopt the Bill)**. |
| `3` | `951` | `structure-015efa` | Keyless lifts | **`BIL'S BILL` (slot `123` / `$7B`)** at `[71270438, 1001, 20547560]` (`dx = +38, dz = -60` from origin), resting on `LECTERN` (slot `122` / `$7A`, `y = 951`). State byte **`$04`** = **free Take** (no purchase cost, no interior key). `openTable` mode `2`, doc `26` (`PROPOSAL`, `BILL`, `ADOPTION: PLEASE CARRY TO AYE'S LOBBY - SECOND FLOOR`). |
| `10` | `3170` | `structure-015726` | Keyless lifts | `TRANSPORTER a` (slot `68` / `$44`) |

**Key access:** Winning the election in Script `$77` (`$75C28`) silently sets bit 7 (`$80`) on `DOOR KEY A` (slot `34`), opening `VESTA PARLIAMENT`'s outer door immediately. A non-President can still enter by physically taking `DOOR KEY A` (slot `34`) from `ERIS · CAPITAL CITY · MARGARET'S RETREAT` (`18:$36`, Floor `0`, `06-03`) or arriving via `TRANSPORTER a` on Floor `10`.

---

## 3. Script `$70` (`112`, *Veto the Bill*) and Script `$6F` (`111`, *Adopt the Bill*)

### Complete decoded flow of Script `$70` (`$75DF3`, `avail = $E0`, repeatable)

The player triggers Script `$70` simply by **carrying** `BIL'S BILL` (`$7B`) into **`VESTA PARLIAMENT` (`5:$64`) Floor `2`, 1-based region `8` (`NO'S LOBBY`)** — no Drop or Open action is needed:

| Address | Opcode / Action | Exact ROM text / effect | Verification |
| --- | --- | --- | --- |
| `$75DF3` | `if_flag $16 -> $701DD` | Already won (`flag $16` set): silent return (`clear_flag $06; return`). | Static ROM |
| `$75DF7` | `if_flag $27 -> $701DD` | Bill already adopted/vetoed (`flag $27` set): silent return. | Static ROM |
| `$75DFB` | `if_object_held $7B !-> $701DD` | Not carrying `BIL'S BILL` (slot `123`): silent return. | Static ROM |
| `$75DFF` | `if_flag $12 !-> $75DD0` | **Non-President rejection (`flag $12 == 0`):** prints `YOU HAVE NO AUTHORITY TO DEAL WITH BILLS` → `$766BF`; leaves `flag $27 = 0`, `flag $16 = 0`. | **Live Hatari** (`veto-reject-non-president-f1phhay4`) |
| `$75E03..$75E05` | **`set_flag $27`**; **`set_flag $16`** | Marks bill decided and sets **Universal Game Won (`flag $16`)** immediately (which also permanently suppresses encounters via `$523E8` → `$511A8` and suppresses `DION MINING COMMENCED` Script `$13` at `$75A75`). | **Live Hatari** (`veto-win-president-jmh_vqhu`) |
| `$75E07..$75E3D` | `packed_text` × 2; `timed_script $02EE $6101`; `jump $766BF` | `WE RECOGNISE YOUR AUTHORITY PRESIDENT ]` / `AND THAT YOU REJECT THE BILL YOU HOLD`; schedules `$6FD44 + $6101 = $75E45` after `750` VBL ticks. | **Live Hatari** (`veto-win-president-jmh_vqhu`) |
| `$75E45..$75E74` | `clear_flag $0D`; `packed_text` × 2; `timed_script $02EE $61C6`; `jump $766BF` | `NEWSFLASH - DION NORTH SAVED!` / `PRESIDENT ] VETO'S BIL'S MINING BILL`; schedules `$6FD44 + $61C6 = $75F0A` after `750` VBL ticks. | **Live Hatari** (`veto-win-president-jmh_vqhu`) |
| `$75F0A..$75F81` | **Shared game-won epilogue** (`set_availability $05/$06 $00`; `set_flag $16`; `if_flag $17 -> $75EE8`; `packed_text`; **`$28 model_swap_b`**; `if_flag $0A -> $75F84`; `packed_text` × 2; `jump $766BF`) | `P C BIL FLEES AS CREDITORS MOVE IN`, **`$28 model_swap_b`** (slot `97` → `$3D6A` `BIL'S CHAIR`, slot `218` → `$0308` `NULL`), `NEWSFLASH CONTINUES:`, `MERCENARY DECLARED STATE HERO`, `MERCENARY WINS FREEDOM OF GAMMA SYSTEM` (takes the Hero branch because Script `$77` already cleared `flag $0A` at `$75BA8`). No game-over or rank screen; normal play continues (`dead = 0`). | **Live Hatari** (`veto-win-president-jmh_vqhu`) |

### Companion Script `$6F` (`111`, *Adopt the Bill*, `$75D25`, `avail = $E0`, static ROM)

Triggered in **`AYE'S LOBBY`** (`5:$64`, Floor `2`, 1-based region `10`). Shares the exact same four guards (`flag $16`, `flag $27`, `if_object_held $7B`, `if_flag $12 !-> $75DD0`). When the President carries `BIL'S BILL` into `AYE'S LOBBY`, it sets **`flag $27`** (permanently locking out Script `$70`!), does **not** set `flag $16`, prints `WE RECOGNISE YOUR AUTHORITY PRESIDENT ]` / `AND THAT THE BILL YOU HOLD IS ADOPTED AS LAW`, and schedules `$75D7A` (`$02EE` = `750` ticks): `NEWSFLASH - SHOCK FROM PRESIDENT ]` / `PASSES BIL'S MINING BILL` / `P C BIL PRAISES PRESIDENT` / `SAY'S MINING WILL BEGIN IN 8 HOURS TIME`.

---

## 4. Live Hatari probe results (`almere`)

Five live runs were executed on `almere` via `restricted/mercenary-iii-1181/veto-probe.py` and synced to `restricted/mercenary-iii-1181/runs/` in the main checkout:

| Run directory | Setup | Key live observations |
| --- | --- | --- |
| `election-win-_9cp89_s` | `VESTA` surface outside `5:$64`, `flag $0A = 1`, `flag $09 = 0`, `flag $16 = 0`, `poll = $51/$49` (`51%`), clock `$6FCE = $7E8E` (`32,398` s) | `v6550`: `clk=32399`, `f09=0`, `f0A=1`, `f12=0`, `f16=0`, `k34=$05`. `v6680`: `clk=32401`, `f09: 0→1`, `NEWSFLASH - ELECTION RESULT DECLARED`. `v6950..v7100`: **`poll: $51/$49 → $52/$48`**, `f0A: 1→0`, **`f12: 0→1`**, **`f16=0`**, **`k34: $05→$85`** (`DOOR KEY A` slot `34` held bit set), `P C BIL DEFEATED` → `MERCENARY POLLS 52% - APPOINTED PRESIDENT`. `v8200..v9100`: `MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:` → `MY DEAR MERCENARY - CONGRATULATIONS` → `WE KNEW YOU COULD DO IT!` → **`NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:`** (confirming `flag $16` stays `0`). |
| `election-loss-50pct-7s30nkz4` | Same as above with `poll = $50/$50` (`50%`) | `v6550`: `clk=32399`, `poll=$50/$50`. `v6700..v7450`: `f09: 0→1`, `f0A: 1→0`, `f12=0`, `k34=$05`, **`poll: $50/$50 → $49/$51`**, `CHALLENGE TO BIL DEFEATED` → `VICTORY FOR BIL WITH 51% POLL` → `P C BIL APPOINTED PRESIDENT` (proving `$50 < $6EAA` is strict). |
| `ad-overspend-z2bvfbbs` | `ERIS` · `KEY WEST` · `EUROPRESS PUBLISHING` (`21:$85`, Floor `0`, 1-based region `4`), `flag $0A = 1`, `ads = $1F` (`flags $00..$04`), `poll = $50/$50`, cash `50M`; pressed `Y` (`$15`) | `v7000..v7300`: Script `$9B` prompts `AT A COST OF JUST 3 MILLION - (OK?)`. `v7550..v7750`: after `Y`, `OH FINE MERCENARY - WE'LL HIT THE PRESS NOW`, **`ads: $1F→$3F`**, **`poll: $50/$50 → $53/$47`** (`+3%`). `v8700..v9000`: Script `$10` fires automatically, **`poll: $53/$47 → $33/$67`** (`-20%`), `PUBLIC BORED WITH EXCESSIVE MERCENARY ADVERTS` → `POLL UPDATE: P C BIL 67% - MERCENARY 33%`. |
| `veto-reject-non-president-f1phhay4` | `VESTA PARLIAMENT` (`5:$64`), Floor `2`, 1-based region `8` (`NO'S LOBBY`), carrying `BIL'S BILL` (`123`), `flag $12 = 0`, `flag $16 = 0`, `flag $27 = 0` | `v6560..v7000`: Script `$70` fires immediately on region `8`, prints **`YOU HAVE NO AUTHORITY TO DEAL WITH BILLS`**, and keeps `f12=0`, `f16=0`, `f27=0`. |
| `veto-win-president-jmh_vqhu` | `VESTA PARLIAMENT` (`5:$64`), Floor `2`, 1-based region `8` (`NO'S LOBBY`), carrying `BIL'S BILL` (`123`), `flag $09 = 1`, `flag $12 = 1`, `flag $16 = 0`, `flag $27 = 0` | `v6560..v6800`: **`f16: 0→1`**, **`f27: 0→1`**, `WE RECOGNISE YOUR AUTHORITY PRESIDENT MERCENARY` → `AND THAT YOU REJECT THE BILL YOU HOLD`. `v7000..v7400`: timed continuation `$6101` (`$75E45`) counts down `686→286`. `v7750..v7950`: `NEWSFLASH - DION NORTH SAVED!` → `PRESIDENT MERCENARY VETO'S BIL'S MINING BILL`. `v8200..v8600`: timed continuation `$61C6` (`$75F0A`) counts down `650→250`. `v8950..v9800`: `P C BIL FLEES AS CREDITORS MOVE IN`, **`models[97]: $0308→$3D6A`** (`BIL'S CHAIR`), **`models[218]: $8514→$0308`** (`NULL`), `NEWSFLASH CONTINUES:` → `MERCENARY DECLARED STATE HERO` → `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`, game stays alive (`dead=0`). |

---

## 5. Gap analysis & implementation checklist for [#1182](https://github.com/odogono/mercenary/issues/1182)

### What `/dion` already implements

- **All required Bodies & structures are already admitted:** `ERIS` (groups `17`, `18`, `21`), `VESTA` (group `5`), `DION` (group `2`), `GAEA` (group `15`), `TOLOSA` (group `3`). Exhaustive scanning of all 57 groups in `full-location-census-bzjd9ifm` confirms **no unoffered Body** (such as `LOGOS` or `PERSEUS`) is involved in the election or *Veto the Bill* ending.
- **All campaign, election, and parliament scripts & timed continuations are already exported** in `payload/dion/tourcraft/presentation/programmes.json`: `$04`, `$0E`, `$0F`, `$10`, `$14`, `$15`, `$16`, `$17`, `$1B`, `$1C`, `$6F`, `$70`, `$77`, `$85`, `$9A`, `$9B`, `$9C`, `$9E`, `$9F`, including `$75E45`, `$75F0A`, `$75D7A`, `$754C9`, `$756D8`, `$75437`, `$7549E`, `$75C53`, `$75CE2`, and all their Location Triggers.
- **All objects & Head documents are already exported:** `BIL'S BILL` (`123`, doc `26`), `CANDIDATE'S LOG` (`89`, mode `7`), `OPINION POLE` (`92`, doc `46`), `BALLOT PAPER` (`162`, `190`, doc `44`), `DOOR KEY A` (`34`), `CHILD` / Alison (`216`).
- **Core runtime mechanics are already wired:**
  - `tourcraftNarrative.ts:281-286` fires Script `$77` at `seconds >= 32_400` (`!flags[9]`) and Script `$13` at `seconds >= 61_200` (`flags[9]`).
  - `tourcraftNarrative.ts:231-236`, `353`, `375-395` implement `[`, `^0`, `]` token substitution (including via `present()` for `OPINION POLE` and `BALLOT PAPER`), `adjust_6EAA` (`$16`), `if_below_6EAA` (`$17`), and the 6-advert overspend trigger (`Script $10`).
  - `tourcraftSession.ts:3424-3440`, `3475-3482` implement `object_bit` (`$20`, granting `DOOR KEY A` slot `34` held bit) and `holdsKey(34)` (matching `VESTA PARLIAMENT` `5:$64`'s `dionDoorKey = 10 / 2 + $1D = 34`), plus `$28 model_swap_b`.
  - `head.ts:333-335` already enforces `$4D63C`'s candidate-only open gate on `OPINION POLE` (`92`) and `BALLOT PAPER` (`162`).

### Export checklist for [#1182](https://github.com/odogono/mercenary/issues/1182) (`m3lab/tourcraft_export.py` → `payload/dion/tourcraft/`)

- [ ] **Export `BALLOT PAPER` Scripts `$02` (`2`) and `$03` (`3`):** add `(2, 3)` to `tourcraft_export.py`'s script closure (`entries`, `scripts`, and `availability` in `presentation/programmes.json`) so voting for Bil (`-15%`) and multiple-vote disqualification (`BALLOT FRAUD`) execute from authentic ROM bytecode.
- [ ] **Repin identity & update tests:** update `tourcraftContent.ts` / `test_tourcraft_export.py` counts and run `bun run dion:identity --ref HEAD --write` (and review affected taxi audits if `programmes.json` hash changes).

### Runtime & test checklist for [#1182](https://github.com/odogono/mercenary/issues/1182) (`web/src/dion/`, `web/test/`)

- [ ] **Wire `BALLOT PAPER` vote dispatch (`web/src/dion/tourcraftSession.ts:1730-1732`):** replace the stub `this.notes.push('ballot vote script ...')` with `this.narrative.start(reading.item === 0 ? 2 : 3)` when the final row of `BALLOT PAPER` (`162` or `190`) finishes reading (`$55AD8..$55AFC`).
- [ ] **Expose election & president harness state (`web/src/dion/boot.ts` `canvas.dataset`):** add `electionDeclared` (`flags[9]`), `candidate` (`flags[10]`), `president` (`flags[18]` / `flag $12`), `bilPresident` (`flags[23]` / `flag $17`), `billDecided` (`flags[39]` / `flag $27`), and `poll` (`pollPlayer`/`pollBil`) alongside `won` (`flags[22]` / `flag $16`) for e2e and Solution Playthrough tests.
- [ ] **Optional visual fidelity (`$52CEA..$52CFE`):** updating ERIS billboard wall-text pointers (`$7556 + 4n` / `$7582 + 4n`) when ad flags `0..5` are set is not currently wired in `tourcraftNarrative.ts:375-385`; decide in `#1182` whether to include or defer it.
- [ ] **Unit & Save/Resume tests (`web/test/`):**
  1. Campaign poll rise (`$14`/`$15`/`$04`/`$0E`/`$9A`/`$9B`/`$1B`/`$1C`/`$9F`), 6-advert overspend (`Script $10` `-20%`), and `BALLOT PAPER` Scripts `$02`/`$03` (Bil vote `-15%`, normal vote `flag $08`, 2nd vote `BALLOT FRAUD`).
  2. Election deadline (`32,400` s): `50%` loses to Bil (`flag $17 = 1`, `flag $12 = 0`); `51%` wins (`flag $09 = 1`, `flag $0A = 0`, `flag $12 = 1`, `flag $16 = 0`, `DOOR KEY A` slot `34` held bit set, Margaret's `NOW YOU HAVE TO FOIL THE PLANS OF P C BIL` branch).
  3. `VESTA PARLIAMENT` (`5:$64`) end-to-end: outer door opens with granted `DOOR KEY A` (`34`), Take `BIL'S BILL` (`123`) on Floor `3`, Floor `2` `NO'S LOBBY` (`region 8`) rejects non-President (`YOU HAVE NO AUTHORITY TO DEAL WITH BILLS`) and wins for President (`flag $27 = 1`, `flag $16 = 1`, both `750`-tick continuations `$75E45` & `$75F0A`, `model_swap_b`, `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`), plus Save/Resume round-trip across the timed continuations.

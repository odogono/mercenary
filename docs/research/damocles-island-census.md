# Damocles island census: every record on every body

Working-Authority Evidence for
[#391](https://github.com/odogono/mercenary/issues/391), extending
[the Eris island note](damocles-eris-islands.md) to the whole Gamma System. That
note recovered the mechanism — a per-body list of ten-byte island records at
`$7A16`, each naming an origin, a coastline, a structure group and a land colour
— and documented Eris's five. This one is the complete inventory: **62 records
across 30 bodies**, with every origin, coastline and colour.

Authoritative Evidence remains bound to the C64 Reference Build. Observations
here are Working-Authority Evidence only. Nothing here re-derives the record
format, the classifier or the coordinate system; read the Eris note first.

## Working Authority

| Item | Value |
| --- | --- |
| Program SHA-256 | `8d512ac60792eeae7b18afdc724ff27ac6028a1e08f7647e62842bea08e9a2ef` |
| First-world RAM | `work/observe-first-world-20260818T101013Z-c5a32b7d/observed.ram` |
| RAM SHA-256 | `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967` |
| Per-body list table | `$4BD1E` → `$063104` |
| Record lists | `$063144`..`$0633E0` |

All coordinates are Surface Cells on the body's 4096 × 4096 wrapping surface,
printed in the 0..4095 range the engine's own mask produces. Several records
store a negative word — Lucan's ring is authored in signed coordinates — so the
raw word and the printed cell differ there; both are the same position.

**An extent whose upper bound is below its lower bound crosses the seam.** Four
of Lucan's twelve read `[4082,26)` — `$0632EA` and `$063326` on z, `$063308` and
`$063344` on x — and Eris's Snow Island reaches `[4088,56)`:
those are 40-cell and 64-cell spans straddling cell 0, not empty ranges. Any
consumer that treats an extent as `lo <= v < hi` will drop them.

## What the coastline-less records actually are

Twenty-one of the 62 records have an empty vertex list. They are not 21 separate
authorings: **all twenty-one point at one shared stub at `$06340C`**, and the two
boxes in front of it are

```
$063404  7fff 8000 7fff 8000    ; box 0: x [-32768,32767) z [-32768,32767)
$0633FC  7fff 8000 7fff 8000    ; box 1: x [-32768,32767) z [-32768,32767)
$0633FA  8000                   ; terminator
```

Box 0 is the island's extent and box 1 is its core, and here both are the whole
coordinate plane. `$0560F2` therefore answers `0` — core — for **every** position
on such a body: no sea, no coast, no edge scan. A body with no island is land
everywhere, in its own base colour.

Twenty-one bodies carry exactly this record and nothing else. Fifteen of them
appear in the snapshot set, and all fifteen read `$78A6` = `0`; the recovered
classifier predicts `0` for each.

It also corrects a decoding trap. The boxes are read backwards and the walk is
terminated by `$8000` in the xmin field — but `$05612A`–`$056188` reads box 0 and
box 1 **unconditionally**, and only the walk of boxes 2…n at `$05618A` tests the
sentinel. Because the stub's box 0 and box 1 both have xmin `$8000`, applying the
sentinel from box 0 loses them both and makes the record look boxless.

## The shape library

62 records draw on **17 distinct coastline definitions holding 9 distinct
shapes**, plus the no-island stub. A record's `+4` offset can point at a
definition another record already uses, so one definition — vertices, boxes and
edge words together — may serve several islands at several origins.

| Shape | Vertices | Extent (cells) | Island-local vertex list | Stored at |
| --- | ---: | --- | --- | --- |
| `A` | 7 | 66 × 48 | (-24,0) (-26,8) (-8,24) (32,32) (40,16) (32,-8) (-8,-16) | `$06344A` `$063946` `$06388C` |
| `B` | 6 | 64 × 36 | (-40,8) (-32,16) (0,20) (20,16) (24,-8) (8,-16) | `$0638E6` `$0634A4` |
| `C` | 6 | 56 × 48 | (0,24) (24,32) (40,28) (16,-8) (-8,-16) (-16,0) | `$0634FA` `$0639A0` |
| `D` | 8 | 40 × 40 | (-14,6) (-8,20) (6,26) (20,20) (26,6) (20,-8) (6,-14) (-8,-8) | `$0637AE` `$063A8C` `$063822` `$0636C2` |
| `E` | 4 | 144 × 8 | (136,-4) (-4,0) (0,4) (140,0) | `$06374A` |
| `F` | 4 | 280 × 8 | (136,-4) (-140,0) (-136,4) (140,0) | `$06370E` |
| `G` | 9 | 96 × 56 | (-28,-8) (-36,12) (-24,28) (8,36) (24,32) (48,20) (60,0) (52,-12) (12,-20) | `$063A14` |
| `H` | 11 | 84 × 44 | (28,12) (12,-12) (-4,-16) (-20,0) (-14,12) (16,26) (32,28) (56,20) (64,4) (48,-4) (40,-6) | `$06357A` |
| `I` | 14 | 80 × 108 | (-12,4) (-28,16) (-32,32) (-24,44) (-8,48) (24,32) (48,0) (32,-16) (8,-8) (4,-32) (20,-48) (0,-60) (-24,-32) (-8,-24) | `$063626` |
Shapes `A`, `B`, `C` and `D` each exist at more than one address: the same
polygon authored twice rather than shared. `A` is Capital City's outline, and it
is also Birmingham Island on Dion, Politburo City on Vesta and Alkane Base on
Perseus — four of the System's named places are the same 66 × 48 heptagon. `D`
is the 40 × 40 octagon, and it is the most reused shape in the game: all twelve
of Lucan's, all five of Cyclopes's, Clotho New Town and Gaea's unnamed island,
19 records in all.

Two definitions are shared by pointer across bodies: `$06344A` by Eris's Capital
City and Dion's Birmingham Island, and `$0634FA` by Gaea's Ur City and Dion East.

## The census

One row a record, in list order.

| Body | Record | Origin | Group | Colour | Shape | Coastline extent | Area name | Places |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: |
| DIALIS | `$063144` | 0,0 | `$00` | `$0777` | — | whole surface | — | 0 |
| ICARUS | `$063150` | 624,688 | `$33` | `$0222` | — | whole surface | TAKOUSHI BASE | 0 |
| MIDAS | `$06315C` | 1729,938 | `$38` | `$0540` | — | whole surface | THE MIDAS PROJECT | 0 |
| ACHERON | `$063168` | 3419,298 | `$06` | `$0444` | — | whole surface | ACHERON RETREAT | 8 |
| DION | `$063174` | 3252,1314 | `$02` | `$0030` | A | x [3226,3292) z [1298,1346) | BIRMINGHAM ISLAND | 7 |
|  | `$06317E` | 3316,1378 | `$1B` | `$0040` | B | x [3276,3340) z [1362,1398) | DION NORTH | 1 |
|  | `$063188` | 3316,1298 | `$1C` | `$0040` | C | x [3300,3356) z [1282,1330) | DION EAST | 1 |
| ATROPOS | `$063194` | 42,225 | `$37` | `$0444` | — | whole surface | ATROPOS WAYSTATION | 0 |
| CLOTHO | `$0631A0` | 2421,300 | `$32` | `$0555` | D | x [2407,2447) z [286,326) | CLOTHO NEW TOWN | 2 |
| LACHESIS | `$0631AC` | 2644,153 | `$34` | `$0211` | E | x [2640,2784) z [149,157) | PULVIN MINES | 0 |
|  | `$0631B6` | 2644,253 | `$00` | `$0211` | F | x [2504,2784) z [249,257) | — | 0 |
|  | `$0631C0` | 2644,353 | `$00` | `$0211` | F | x [2504,2784) z [349,357) | — | 0 |
|  | `$0631CA` | 2644,453 | `$00` | `$0211` | F | x [2504,2784) z [449,457) | — | 0 |
|  | `$0631D4` | 2644,553 | `$00` | `$0211` | F | x [2504,2784) z [549,557) | — | 0 |
|  | `$0631DE` | 2644,653 | `$00` | `$0211` | F | x [2504,2784) z [649,657) | — | 0 |
|  | `$0631E8` | 2644,753 | `$00` | `$0211` | F | x [2504,2784) z [749,757) | — | 0 |
|  | `$0631F2` | 2644,853 | `$00` | `$0211` | F | x [2504,2784) z [849,857) | — | 0 |
|  | `$0631FC` | 2644,953 | `$00` | `$0211` | F | x [2504,2784) z [949,957) | — | 0 |
|  | `$063206` | 2644,1053 | `$00` | `$0211` | F | x [2504,2784) z [1049,1057) | — | 0 |
| GAEA | `$063212` | 512,1792 | `$07` | `$0040` | C | x [496,552) z [1776,1824) | UR CITY | 4 |
|  | `$06321C` | 3072,256 | `$0E` | `$0322` | D | x [3058,3098) z [242,282) | — | 0 |
|  | `$063226` | 256,768 | `$0F` | `$0420` | G | x [220,316) z [748,804) | CHALDEA METROPOLIS | 5 |
| CRONUS | `$063232` | 2564,873 | `$36` | `$0322` | — | whole surface | CRONUS MUSEUM | 0 |
| CYCLOPES | `$06323E` | 3487,1445 | `$35` | `$0454` | D | x [3473,3513) z [1431,1471) | IDI CENTRE | 1 |
|  | `$063248` | 3287,1645 | `$00` | `$0454` | D | x [3273,3313) z [1631,1671) | — | 0 |
|  | `$063252` | 3287,1245 | `$00` | `$0454` | D | x [3273,3313) z [1231,1271) | — | 0 |
|  | `$06325C` | 3687,1245 | `$00` | `$0454` | D | x [3673,3713) z [1231,1271) | — | 0 |
|  | `$063266` | 3687,1645 | `$00` | `$0454` | D | x [3673,3713) z [1631,1671) | — | 0 |
| ERIS | `$063272` | 64,128 | `$12` | `$0030` | A | x [38,104) z [112,160) | CAPITAL CITY | 11 |
|  | `$06327C` | 32,1056 | `$10` | `$0777` | B | x [4088,56) z [1040,1076) | SNOW ISLAND | 4 |
|  | `$063286` | 1536,768 | `$11` | `$0420` | C | x [1520,1576) z [752,800) | VELOS CITY | 2 |
|  | `$063290` | 3072,512 | `$14` | `$0322` | H | x [3052,3136) z [496,540) | BARE ISLAND | 6 |
|  | `$06329A` | 2560,3584 | `$15` | `$0030` | I | x [2528,2608) z [3524,3632) | KEY WEST | 1 |
| SOLON | `$0632A6` | 3974,1396 | `$04` | `$0333` | — | whole surface | SOLON BASE | 1 |
| THEON | `$0632B2` | 2546,3334 | `$09` | `$0444` | — | whole surface | THEON BASE | 3 |
| VESTA | `$0632BE` | 1083,307 | `$05` | `$0426` | A | x [1057,1123) z [291,339) | POLITBURO CITY | 6 |
| METIS | `$0632CA` | 2527,1066 | `$03` | `$0411` | — | whole surface | METIS MOONBASE | 3 |
| LUCAN | `$0632D6` | 100,173 | `$1D` | `$0744` | D | x [86,126) z [159,199) | — | 0 |
|  | `$0632E0` | 173,100 | `$1E` | `$0744` | D | x [159,199) z [86,126) | — | 0 |
|  | `$0632EA` | 200,0 | `$1F` | `$0744` | D | x [186,226) z [4082,26) | — | 0 |
|  | `$0632F4` | 173,3996 | `$20` | `$0744` | D | x [159,199) z [3982,4022) | — | 0 |
|  | `$0632FE` | 100,3923 | `$21` | `$0744` | D | x [86,126) z [3909,3949) | — | 0 |
|  | `$063308` | 0,3896 | `$22` | `$0744` | D | x [4082,26) z [3882,3922) | — | 0 |
|  | `$063312` | 3996,3923 | `$23` | `$0744` | D | x [3982,4022) z [3909,3949) | — | 0 |
|  | `$06331C` | 3923,3996 | `$24` | `$0744` | D | x [3909,3949) z [3982,4022) | — | 0 |
|  | `$063326` | 3896,0 | `$25` | `$0744` | D | x [3882,3922) z [4082,26) | — | 0 |
|  | `$063330` | 3923,100 | `$26` | `$0744` | D | x [3909,3949) z [86,126) | — | 0 |
|  | `$06333A` | 3996,173 | `$27` | `$0744` | D | x [3982,4022) z [159,199) | — | 0 |
|  | `$063344` | 0,200 | `$28` | `$0744` | D | x [4082,26) z [186,226) | — | 0 |
| LOGOS | `$063350` | 1294,2648 | `$08` | `$0444` | — | whole surface | LOGOS CITY | 6 |
| AURORA | `$06335C` | 1214,683 | `$00` | `$0411` | — | whole surface | — | 0 |
| TRITON | `$063368` | 3337,3213 | `$00` | `$0214` | — | whole surface | — | 0 |
| PAN | `$063374` | 421,1799 | `$0C` | `$0222` | — | whole surface | PAN HADES LABOURCAMP | 1 |
| THALIA | `$063380` | 1999,3256 | `$0B` | `$0246` | — | whole surface | THALIA BASE CAMP | 0 |
| JUNO | `$06338C` | 3475,854 | `$00` | `$0246` | — | whole surface | — | 0 |
| BACCHUS | `$063398` | 1661,1586 | `$18` | `$0333` | — | whole surface | BACCHUS WAYSTATION | 4 |
| JASON | `$0633A4` | 366,2187 | `$00` | `$0444` | — | whole surface | — | 0 |
| TOLOSA | `$0633B0` | 2737,1571 | `$17` | `$0411` | — | whole surface | ERIS BANK REPOSITORY | 0 |
| PERSEUS | `$0633BC` | 3834,821 | `$16` | `$0000` | A | x [3808,3874) z [805,853) | ALKANE BASE | 3 |
| MENTOR | `$0633C8` | 2817,268 | `$1A` | `$0444` | — | whole surface | MENTOR WAYSTATION | 0 |
| SAPPHIRE | `$0633D4` | 3444,2273 | `$00` | `$0246` | — | whole surface | — | 0 |
| DAMOCLES | `$0633E0` | 3991,2101 | `$00` | `$0000` | — | whole surface | — | 0 |

## What the census shows

**41 records carry a coastline; 29 bind a named area; the two are independent.**
Every combination occurs, which is why island, settlement and workspace have to
be three separate concepts:

- **Settlement, no island** — 14 records on 14 bodies: Acheron, Atropos,
  Bacchus, Cronus, Icarus, Logos, Mentor, Metis, Midas, Pan, Solon, Thalia,
  Theon and Tolosa each carry one record with a named workspace and the
  no-island stub. Their whole surface is land in the body's base colour.
- **Island, no settlement** — 26 records on 4 bodies: Lucan's twelve, nine of
  Lachesis's ten, four of Cyclopes's five and one of Gaea's three carry a
  coastline and bind group `$00`, the empty workspace. They are landmasses with
  nothing on them, and they are the largest category by record count.
- **Both** — 15 records on 8 bodies: Eris's five, Dion's three, Gaea's other
  two, Lachesis's Pulvin Mines, Cyclopes's Idi Centre, Clotho, Vesta and
  Perseus.
- **Neither** — 7 records on 7 bodies: Aurora, Damocles, Dialis, Jason, Juno,
  Sapphire and Triton carry a record that is only an origin — the stub, group
  `$00`, no name.

**Three bodies are authored as geometric arrangements rather than as
geography.**

- **Lucan** is a ring: twelve copies of shape `D` at radius 200 from the body
  origin, every 30° — `(200,0)`, `(173,100)`, `(100,173)`, `(0,200)` and so on
  round, written as signed words and wrapping to the 3896–4095 range on two of
  the four quadrants. Each binds its own structure group `$1D`..`$28`, and none
  of those groups has a readable area name.
- **Lachesis** is a ladder: ten strips at x = 2644, spaced exactly 100 cells
  apart in z from 153 to 1053. The first is shape `E` (144 × 8) and binds
  `PULVIN MINES`; the other nine are shape `F` (280 × 8) and bind nothing.
- **Cyclopes** is a quincunx: `IDI CENTRE` at (3487,1445) with four unnamed
  copies of shape `D` at the corners of a 400-cell square, (3287,1245) to
  (3687,1645).

**A record has no name.** Every name in the census is the area name of the
*group* the record selects, so a record binding group `$00` is nameless by
construction. `ERIS BANK REPOSITORY` is on Tolosa; an area name never identifies
its body.

**Land colour is per record, not per body.** Clotho's island is `$0555` on a
`$322` surface; Gaea's three are `$0040`, `$0322` and `$0420` on a `$030`
surface; Dion's are `$0030`, `$0040`, `$0040` on `$055`.

**On an island-less body the two colours are the same,** which is what makes the
whole-plane core box invisible: 20 of the 21 stub records carry exactly their
body's base colour, so the surface reads uniform whichever of the two the frame
builder picks. **Triton is the single exception** — record colour `$0214` against
base colour `$740`. Live Hatari verification ([#1211](https://github.com/odogono/mercenary/issues/1211),
evidence at `restricted/damocles-1211/`) settles both halves of that prediction:

- **On any ordinary route, Triton is unlandable and always renders solid orange
  `$740` (`#ee8800`)** under its `$505` (`#aa00aa`) magenta day sky while
  `script50` prints `TRITON IS A GAS PLANET UNSUITABLE FOR HABITATION`. At
  `$058F2C`–`$058F4E`, the engine reads the per-body atmospheric pressure byte
  `$794D` (loaded from `$00865C + 4·body`, where Triton carries `$78` = 120 and
  Juno carries `$B4` = 180; every other body is ≤ 36), computes live pressure
  `$7880 = ($794D × (256 − Y.hi)) >> 8`, and above `$40` (64) branches to
  `$05581C`, which raises system string 8
  (`PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED`) and falls directly into
  the launch handler `$055822` (`$7B0C = $FFFF`, `$7BAC = $000EF000`). On
  Triton that cutoff fires at `Y.hi ≤ 117` (`$75`, ~7.73M units — observed live
  in `verify-triton-pressure-20261207T183538Z-49fef6e5`, flipping between pass
  601 at `Y = 7,999,825`, `$7880 = 62` and pass 602 at `Y = 7,601,233`,
  `$7880 = 66`), forcibly launching the craft back toward space more than 117×
  above the `Y.hi == 0` (`65,536`) colour-switch threshold.
- **Controlled checkpoint at `Y.hi == 0` (not an ordinary route):** restoring
  `triton-altitude.sav`, suppressing `$794D` to `0`, and poking `Y` across
  `65,536` (`verify-triton-colour-checkpoint-20261207T183542Z-abe500c3`)
  confirms the frame builder does switch at `Y.hi == 0` — `Y = 70,000` draws
  orange `#ee8800` (`$740`), while `Y = 50,000` and `Y = 63` draw **dark
  indigo-violet `#442288`** (`$0214`, ST RGB `R=2, G=1, B=4`).

### The base colour is #382's Body colour, and the engine masks it

The base colour is not a new table. `$0592AC`–`$0592B4` reads the **low word** of
the longword at `$0060C0 + 4·body` — the Body colour decoded in
[the Gamma System note](damocles-gamma-system.md) for
[#379](https://github.com/odogono/mercenary/issues/379) — and masks it to twelve
bits before publishing it to `$7C88` and `$7A1A`:

```
0592AC  move.w    $60c2(a0), d0     ; a0 = 4 x body index
0592B0  andi.w    #$fff, d0
0592B4  move.w    d0, $7c88.w       ; the surface base colour
0592B8  move.w    d0, $7a1a.w       ; ... and the land colour, until an island record overrides it
```

What this note adds is the **consumer**: that value is the fill for a body's
surface wherever no island covers it, and an island record's `+8` word overrides
it for land.

It also answers the open decision in
[#382](https://github.com/odogono/mercenary/issues/382) about slot 29. `DAMOCLES`
is the one slot with a nonzero high word, `$0030E000`; the engine never reads the
high word, takes the low word `$E000`, and masks it to **`$000`**. Slot 29 is
black by the engine's own arithmetic, not an anomaly needing a policy.

Eris's `$003` is the clearest sea, but it is not alone in reading as water:
Dion's `$055` and the `$246` shared by Vesta, Thalia, Juno and Sapphire do too.
The engine draws no distinction — the base colour is simply whatever is not
island.

## Validation

- **All 32 captures** in `research/damocles-st/snapshots/` published a workspace
  origin (`$789A`/`$789E`) equal to a record in their body's list, and a land
  colour (`$7A1A`) equal to that record's `+8` word. 32 of 32 on both.
- **Nearest-record selection holds on every multi-record body in the capture
  set.** Thirteen captures stand on a body with 3, 5 or 12 records, and in every
  one the record the engine put in `$7894` is the nearest by origin — including
  Lucan, where the runner-up is 96 cells away against the winner's 4, and Dion,
  where it is 61 against 4.
- **The classifier agrees with the engine on 30 of 32 captures**, including
  every no-island body at `0`. The two that differ are `eris-transporter-11-8`
  and `vesta-transporter`, and both are stale rather than contrary: `$059302`
  arms `$78A6` to `$FFFF` at arrival, and only the disembark path at `$057D1A`
  and the in-vehicle frame path recompute it, so a pose reached by transporter
  and never left carries the arrival value. Two pieces of evidence settle it —
  `vesta-parliament-4-6` stands **0.04 cells** from `vesta-transporter`, in the
  same cell `$64`, and reads `0`; and driving a classifying pose to
  `eris-transporter-11-8`'s exact position gives `0`, which is what the
  recovered classifier predicts for both.

- **Live verification on Lachesis (`PULVIN MINES`, shapes `E` and `F`)
  ([#1211](https://github.com/odogono/mercenary/issues/1211)):** A deterministic
  ordinary-route flight from `dion-north-airborne.sav`
  (`verify-lachesis-20261207T183840Z-39a0cd54`, archived under
  `restricted/damocles-1211/`) landed on foot in `PULVIN MINES` cell `$12`
  (`2646.41, 154.42`, `yaw = $0202`, `floor = 0`, `NO AIR! YOU CAN SURVIVE FOR
  TEN SECONDS`; `lachesis.sav` SHA-256 `71db8a60…781b1`, RAM SHA-256
  `ca563c75…7ddf88`). Every live word matches the static decode: `$794E = $34`,
  `$789A/$789E = (2644, 153)`, `$7894 = $0631AC`, `$7A6C = $025CF2`
  (`PULVIN MINES`), `$7C88 = $0411` (`#882222`), `$7A1A = $0211` (`#442222`),
  `$794A = $001F` (high byte `$00`, so `$057D2E`/`$059690` masks off the sea
  sign bit and Lachesis has no sea barrier off its strips), and `$ABDC` is
  byte-identical to the static decode with cell `$12` level 0 binding slot `205`
  (`$01D860` = `$7B0E`, `structure-01d820`, one of the five tracked mining
  excavators).
- **How shapes `E` and `F` present:** Approach and overhead frames
  (`restricted/damocles-1211/lachesis-approach-*.png`, `lachesis-shape-e-overhead.png`,
  `lachesis-shape-f-overhead.png`, `lachesis-pulvin-excavator.png`) show the ten
  strips as parallel, slightly skewed dark-maroon (`$0211`) strip-mine furrows
  across Lachesis's dark-red (`$0411`) surface, with five red road runs and five
  abandoned mining excavators at the west end of shape `E` (`HISLER - SOLD IN
  1879 FOR PULVIN EXTRACTION` / `THE WORKINGS ARE NOW ABANDONED`). Because both
  shapes carry an empty core box `[0, 0) × [0, 0)`, `$78A6` answers `1` (land),
  never `0` (core), so even on foot inside shape `E` the engine paints the
  `$0411` base plane to the horizon with the narrow `$0211` strip drawn over it.
- **Live Lachesis classification sweep:** Driving `island-classification-probe.py`
  against `lachesis-boarded.sav` (`island-classification-20261207T183846Z-21620e3b`
  and `…-148cbd26`, 20 points across shape `E` `$0631AC` and shape `F` `$0631B6`)
  agrees with the recovered classifier on 20 of 20 points, including both
  origins (`$78A6 = 1`), all four sides, and the skewed east tips (`2780.5, 153.5`
  and `2780.5, 253.5` outside vs `2780.5, 151.5` and `2780.5, 251.5` inside).
  Outside points read `$00FF` after `$059694`'s `and.b $794a, $78a6` clears the
  high byte (or `$FFFF` before that pass runs).

## Live sweep of DION (#395)

The first classifying sweep off Eris. A sweep needs a pose whose frame path
recomputes `$78A6` — in a vehicle or in flight, since on foot only the disembark
path at `$057D1A` does — and `research/damocles-st/snapshots/dion-north-airborne.sav`
is one: EAGLE NINE S E in flight on DION. No new capture was needed.

| Item | Value |
| --- | --- |
| Memstate | `dion-north-airborne.sav` (SHA-256 `71d0a1224672551e4a0ddcefa32903007b3a284a123012d6e83cd68261064c64`), paths retargeted to the pinned TOS and STX |
| Points | `research/damocles-st/scenarios/dion-island-points.json`, from `island-points.py generate --body body-4` |
| Engine answers | `research/damocles-st/scenarios/dion-island-sweep.json` |
| Run | `island-classification-20261207T182633Z-99e88d9c` |

```sh
python3 research/damocles-st/scripts/island-classification-probe.py --roms roms \
    --snapshot research/damocles-st/snapshots/dion-north-airborne.sav \
    --points research/damocles-st/scenarios/dion-island-points.json --json > dion.json
python3 research/damocles-st/scripts/island-points.py score \
    --points research/damocles-st/scenarios/dion-island-points.json --observed dion.json
```

The point set is Eris's recipe per record — core, four offshore points six cells
beyond the extent box, and a pair three cells either side of every coastline
edge's midpoint — plus 39 *contest* points, because DION's three origins are
only 64 to 80 cells apart: positions inside one island's polygon but nearer
another's origin (`steal`), positions where Euclidean, Manhattan and Chebyshev
distance pick different records (`metric`), and pairs either side of each
Euclidean bisector (`bisector`). The engine republished every point within
tolerance; two needed a second attempt.

| Group | Points | `0` core | `1` land | `$FFFF` sea | `$7894` agrees | `$78A6` agrees |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `BIRMINGHAM ISLAND` | 19 | 1 | 7 | 11 | 19 | 19 |
| `DION NORTH` | 17 | 1 | 6 | 10 | 17 | 17 |
| `DION EAST` | 17 | 1 | 6 | 10 | 17 | 17 |
| steal | 3 | 0 | 0 | 3 | 3 | 3 |
| metric | 18 | 0 | 1 | 17 | 18 | 18 |
| bisector | 18 | 0 | 3 | 15 | 18 | 18 |
| **total** | **92** | **3** | **23** | **66** | **92** | **92** |

DION's shapes are `A`, `B` and `C` — the outlines of Capital City, Snow Island
and Velos City — so the coastline test itself repeats what Eris established.
What DION adds is records close enough to compete, and three findings come from
that.

**The nearest record is measured from the exact position, by straight-line
distance.** Measured from the whole cell, as the census and the port both read
it until now, four points are exact Euclidean ties — whole cell (3291,1339) is
39² + 25² from both BIRMINGHAM ISLAND and DION NORTH — and the engine is not
consistent with any tie rule: BIRMINGHAM ISLAND loses all three of its ties but
DION NORTH, listed before DION EAST, wins theirs. From the position itself,
fractional part included, there are no ties, and Euclidean distance picks the
engine's `$7894` at **92 of 92**, the closest call decided by 0.17 cells. Manhattan
distance misses 12 and Chebyshev 11, so neither is the metric. Eris's 115 points
cannot tell the three apart. #1286 has since decoded `$056490`: it compares a
float sum of squares that is Euclidean distance to within about a thousandth (see
[the decoded search](#the-nearest-record-search-decoded-1286) below).

**A position inside one island can be at sea.** BIRMINGHAM ISLAND's east coast
is nearer DION EAST's origin than its own. All three `steal` points lie inside
BIRMINGHAM ISLAND's polygon, and at each the engine selected DION EAST, measured
the position against DION EAST's coastline, and answered `$FFFF`. Three of
BIRMINGHAM ISLAND's own offshore and edge points are selected against a
neighbour the same way. So on DION the land the classifier accepts is smaller than the union of the
three polygons. That is the recovered behaviour, not a defect in the sweep; how
the original draws that strip is not established here.

**The port picked the wrong record at the ties.** `nearestIsland` in
`web/src/coast/islands.ts` measured from the whole cell; it now measures from the
position, and `web/test/damocles-islands.test.ts` replays the 92 engine answers.

Nothing disagreed. No point's `$78A6` differs from the transcription once the
selected record is right.

## Live sweeps of CYCLOPES, GAEA, LACHESIS and LUCAN (#395)

No vehicle or flight capture existed on CYCLOPES, GAEA or LUCAN, so each was
boarded from its on-foot arrival pose: EAGLE NINE S E (slot 3) is parked where
the player stands on all three. `arrival-route-probe.py --target 3 --board
--capture-boarded <name>` walks the few hundredths of a cell to it, presses B and
statesaves aboard. CYCLOPES and LUCAN are airless, and their arrival poses were
captured during the `NO AIR` countdown, so they restore dying
([the non-Eris sweep](damocles-non-eris-workspaces.md)). `--hold-breath` zeroes
the countdown word `$7A64` on every main-loop pass at `$0594E0` until boarding
clears it ([environmental hazards](damocles-environmental-hazards.md)), and has to
run at the PAL rate, because a fast-forward settle exhausts the 500 VBLs before
the breakpoint is set. LACHESIS already had #1211's `lachesis-boarded.sav`,
whose 20 points sampled two of its ten records; this sweeps all ten.

| Body | Memstate (SHA-256) | Points | Run | `0` core | `1` land | sea | selection agrees | `$78A6` agrees |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| CYCLOPES | `cyclopes-boarded.sav` (`7423a651203ee6a7c0c1ba7a380ec64df0d7a507d5b2680c277d64c40a61d731`) | 105 | `island-classification-20261207T211329Z-6355c8c0` | 5 | 40 | 60 | 105 | 105 |
| GAEA | `gaea-boarded.sav` (`d9f9376248f638605ab17e8fac0489c5faa4c2bdb442ef9d24bbe8ffe914e69e`) | 61 | `island-classification-20261207T205245Z-0745f5e9` | 3 | 23 | 35 | 61 | 61 |
| LACHESIS | `lachesis-boarded.sav` (`5c0f06052ada04bd4323cde994aff451c4610a95cd161f6c9e51d5b070797567`, #1211) | 211 | `island-classification-20261207T213904Z-e657ea26` | 0 | 30 | 181 | 211 | 211 |
| LUCAN | `lucan-boarded.sav` (`160b27c3a367a17ce1c5a6723becac2975a623683947c20b4977c447b7112370`) | 324 | `island-classification-20261207T205528Z-b43523f8` | 12 | 96 | 216 | 324 | 324 |

The points and the engine's answers are `research/damocles-st/scenarios/<body>-island-points.json`
and `<body>-island-sweep.json`, and `web/test/damocles-islands.test.ts` replays
all four. On CYCLOPES, GAEA and LUCAN no position inside a coastline is nearer
another record, so their point sets carry no `steal` or `metric` points;
LUCAN's 72 `bisector` points cover its twelve neighbouring pairs on the ring.
LACHESIS's ten parallel strips, 100 cells apart, give 27 `metric` points where
Chebyshev distance picks a different record; Euclidean and Manhattan agree
there, since the records lie on one line. No LACHESIS point reads `0`: shapes
`E` and `F` carry an empty core box (#1211).

**Every coastline of every record agrees**, including LUCAN's four records that
cross the seam. These are the first live sweeps of shape `D`, the 40 × 40
octagon behind all five CYCLOPES records, all twelve of LUCAN's and GAEA's
unnamed island, of shape `G`, GAEA's `CHALDEA METROPOLIS`, and of every coastline
edge of the `E` and `F` slivers. With DION and Eris, every body with more than
one record is now swept live, and every shape in the library, `A` to `I`, has
had every coastline edge tested.

**Sea reads `$00FF` as well as `$FFFF` on the airless bodies.** On LUCAN 128 of
the 216 sea answers are `$00FF`, on LACHESIS 102 of 181 and on CYCLOPES 43 of 60;
GAEA, which has air, never reads it. The per-body mask at `$059694`
(`and.b $794a, $78a6`) clears the high byte on a body with no sea barrier, as
#1211 found, and the sweep reads whichever side of that pass the frame stopped
on: re-running one point gives both values. `island-points.py score` counts both
as sea.

**`$7894` is the search's running best, and can be read mid-walk.** At five
points — four LACHESIS bisector points between `$0631F2` and `$0631FC`, and
LUCAN's `record-0632ea-offshore-n` — `$7894` named a record near the front of
the list (`$0631AC`, `$0631B6`, `$0631C0`; `$0632E0`) while `$789A`/`$789E` held
the origin of the record the transcription predicts. Each such record is exactly
the nearest among the list's first few entries, which is what `$056490` holds in
`$7894` part-way through its walk; the origin is published only once the walk
ends. All five points lie outside every extent box, where `$056488` re-runs the
search, so the main loop spends more of each frame in it and the probe's
VBL-interrupt stop is likelier to land there. None reproduces reliably: LUCAN's
point read `$0632EA` at all eight re-runs (four at the usual 12-VBL settle,
`island-classification-20261207T211128Z-762ada08`, and four at 60,
`…-20261207T211136Z-7a94bccf`), and the four LACHESIS points read the predicted
record at 9 of 12 re-runs (`island-classification-20261207T215148Z-90611e64`),
with the published origin correct at all 12. So `island-points.py score` judges
selection by the record that owns the published origin and lists any mid-walk
`$7894`, and the fixtures carry the reading as `midWalk`.

## The nearest-record search decoded (#1286)

`$056488` seeds the best sum `$7890` with `$7FFF1000` and falls into `$056490`,
which walks the list at `$7A16` ten bytes at a time until an x word of `$8000`.
For each record:

1. Each axis's gap is a long: the origin word shifted into the high word, less
   the body position, `(x << 16) − $7A92` and `(z << 16) − $7A9A`.
2. `$04BDD4` converts each to the program's float, a signed exponent word over a
   signed mantissa word of magnitude `$1000`..`$1FFE`. It sign-extends from 28
   bits first, so the gap is taken the short way round the 4096-cell surface,
   and it truncates the mantissa.
3. Each float is squared through the log table at `$64000` (the word there plus
   the mantissa replaces the mantissa), `add.l` of the long to itself, then
   `ror.w #4`, `andi.w #$1FFE` and the antilog table at `$60000`.
4. `$04BD34` adds the two squares.
5. `cmp.l $7890, d5` / `bge`: the sum replaces the best only if it compares
   smaller as a signed long, and the record goes to `$7894`. A strict `<`, so the
   earlier record wins a tie. There is no square root.

The walk ends at `$056464`, which publishes the winner's origin. The port's
`craftFloat`, `craftSquare` and `craftAdd` (`web/src/craft/pass.ts`) are these
routines, transcribed for the craft pass under ADR 0051, and `nearestIsland`
(`web/src/coast/islands.ts`) now uses them.

**Mercenary III's walk is the same code.** [Dion surface
recovery](dion-surface-recovery.md) matched `$571A8..$576A2` against Damocles
with every address and literal masked, which would hide a different seed. A
byte comparison closes that: Mercenary III's seed and walk at `$57544`, in
`restricted/mercenary-iii-795/opening.ram`, against Damocles's `$056488..$056515`
in the first-world RAM above. Of the 71 words, 8 differ. Seven are RAM
addresses: `$7890` → `$6F40` (three times), `$7894` → `$6F44`, `$7A16` → `$70AC`,
`$7A92` → `$7126` and `$7A9A` → `$712E`. The eighth is the displacement of the
`beq` to the publish routine. The `$7FFF1000` seed, the conversion and squaring,
the table bases, the `jsr` targets `$4BDD4` and `$4BD34` and the signed `bge`
compare are byte-identical, so Dion measures the same way through its own
table.

**The table is the Catalogue's copy of the running one.** `island-points.py`
and the port read the `$60000` table from the Catalogue
(`payload/damocles/catalogue.json`, `craft.arithmetic.exp`), not from each run.
That copy is byte-identical to `$60000..$62000` in the first-world RAM above
(SHA-256 `f21d7cf0…`), the window the boot notes find stable across cold boots
([boot and unpacking](../../research/damocles-st/BOOT-AND-UNPACKING.md)), and to
Mercenary III's (the same SHA-256 in
[the Mercenary III integration note](mercenary-iii-integration.md)).

**The sum is the engine's, bit for bit.** The probe captures `$7890` with every
point. `float_key` in `island-points.py` reproduces it exactly at all 190
captures in the local Eris and LACHESIS runs where the search ran
(`research/damocles-st/work/island-classification-*`), and at all 12 points of
the sweep below.

**Exact distance and the float sum disagree only on the bisectors.** The
truncated mantissa and the twelve-bit log fraction put the sum within about a
thousandth of exact Euclidean distance, so the two pick different records only
within about a hundredth of a cell of the line halfway between two origins. A
scan of every pair of origins within 256 cells on the multi-record bodies,
sampled every two cells along 80 cells of each bisector, found such strips on
DION and LUCAN and none on Eris, CYCLOPES, GAEA or LACHESIS. None of the #395
sweeps' 793 points falls in one; the float search picks the engine's record at
all of them, as exact distance did.

**A sweep of DION's strips confirms it.** `island-points.py generate --append`
added 12 `float` points to `dion-island-points.json`, each where the two metrics
disagree.

| Item | Value |
| --- | --- |
| Memstate | `dion-north-airborne.sav`, as above |
| Points | the `float` points of `research/damocles-st/scenarios/dion-island-points.json` |
| Engine answers | `research/damocles-st/scenarios/dion-island-float-sweep.json` |
| Run | `island-classification-20261211T132250Z-4e375410` |

The craft is in flight, and it drifts about 0.004 cells between the poke and the
capture: a large part of a strip a hundredth of a cell wide. So each answer is
read at the position the last search ran at, the one whose float sum for the
selected record equals the captured `$7890`: the poked position at 3 points, the
republished `$7A92`/`$7A9A` at 9. At those positions the float search picks the
engine's record at **12 of 12** and exact Euclidean distance at 5. The test
`web/test/damocles-islands.test.ts` replays the 12 answers and the 12 sums.

**The search runs only when the player leaves the selected record's extent box.**
`$056488` has two callers. Body entry calls it at `$059312`. The classifier
`$0560F2` calls it at `$05614E`, and only when no record is selected (`$78A2` is
zero) or the island-local cell (the high words of `$7A2C`/`$7A34`) is outside the
selected record's extent box, the four words before `$78A2`. Inside that box it
classifies against the current record and does not search, even where another
origin is nearer. Before that, while the last answer was core (`$78A6` = 0),
`$7A30` is zero and the cell is inside the core box, it returns without
classifying at all. The captures agree:

- In the accepted Eris and LACHESIS runs, every capture whose `$7890` is stale lies
  inside the starting record's extent box, and every capture outside it holds a
  freshly computed sum.
- In the float sweep, the search stopped at the poked position at exactly the 3
  points where the craft drifted on inside the selected record's extent box, and
  ran on to the republished position at the 9 where it was outside.

The #395 sweeps restore a snapshot and poke one position each, so they search
afresh at nearly every point, and their answers are unaffected. The core
shortcut changes no answer: inside the selected record's core box the answer is
core either way, so the port classifies instead of skipping.

**A probed path shows the kept record (#1288).** `island-classification-probe.py`
now takes `via` positions, poked and captured in turn before the point itself, in
one session. `research/damocles-st/scenarios/dion-island-selection-path.json`
asks for two BIRMINGHAM ISLAND land points on its east coast, (3288, 1320.25) and
(3290.75, 1330). Both are inside its extent box and outside DION NORTH's, but
nearer DION EAST's origin by the float sum. Each is poked once directly from
`dion-north-airborne.sav`, which holds DION NORTH, and once after BIRMINGHAM
ISLAND's core (3260, 1322):

| Item | Value |
| --- | --- |
| Run | `island-classification-20261211T151836Z-9bfa567a` (almere) |
| Engine answers | `research/damocles-st/scenarios/dion-island-selection-path-observed.json` |
| Direct | `$7894` = `$063188` DION EAST, `$78A6` = `$FFFF` sea, at both points |
| Through the core | the core reads `$063174` and core; the point then reads `$063174` BIRMINGHAM ISLAND and `1` land, at both points |

`island-points.py score` folds the `via` steps into its prediction and agrees at 4
of 4. About 26 square cells of BIRMINGHAM ISLAND's land are nearer DION EAST's
origin, outside DION NORTH's extent box; a stateless search answers sea at all of
them. The port now holds the **Selected Island** and steps it only on an aboard
frame, where the engine runs `$0560F2` (ADR 0100). A restore is treated as Body
entry: whether the engine keeps `$78A2` across a load is not tested.

## Gaps

- ~~**No live classification sweep off Eris**~~ — **closed by #395.** Every
  body with more than one record has every record swept live: Eris (115
  points), DION (92), CYCLOPES (105), GAEA (61), LACHESIS (211) and LUCAN (324).
  The single-record bodies have no selection to test; their coastlines repeat
  shapes `A` and `D`, swept on Eris, DION and LUCAN, and the 21 coastline-less
  stubs answer core everywhere.
- ~~**Shapes `E` and `F` are unlike anything on Eris**~~ — **closed by #1211**
  (see above).
- ~~**Why some shapes are shared by pointer and others duplicated**~~ — **closed:
  no behavioural effect.** No field marks a definition as shared or copied; only
  the address differs, and each copy matches its original vertex for vertex and
  edge word for edge word. The coastline scan at `$0561CE` only reads the
  definitions, and no code is known to write one at runtime, so a shared
  definition and a duplicated one draw the same island. Why the data was
  authored this way is not recorded in the ROM. The Data Payload keeps each
  record's own definition address, so the sharing stays visible; the port reads
  only the vertices and edges.
- ~~**The nearest-record metric**~~ — **closed by #1286.** `$056490` compares
  a float sum of squares, decoded above, and the port computes it bit for bit.
- ~~**The selected record is kept while the player is inside its extent box**~~
  — **closed by #1288.** The probed path above, and the port's Selected Island
  (ADR 0100). Dion's adoption is [#1291](https://github.com/odogono/mercenary/issues/1291).

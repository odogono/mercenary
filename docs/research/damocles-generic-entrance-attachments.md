# Damocles structure-active selection and generic Entrance Attachments

[#242](https://github.com/odogono/mercenary/issues/242) asks which Damocles
Instance owns the on-foot structure workspace, how the Working Authority's
post-plan Entrance Attachment family behaves beyond Structure 74, and what
slot `$0200` means in four complete selectors. This note answers those questions
from the pinned Atari ST RAM and the Working Disassembly. It is
Working-Authority Evidence, not Authoritative Evidence.

This is research only. It does not translate ST routines into play
([ADR 0002](../adr/0002-separate-rom-research-from-implementation.md)), and it
does not change Structure 74's already recovered behaviour in
[the entrance-motion note](damocles-spaceport-entrance-motion.md).

## Sources and limits

All addresses are ST physical RAM addresses. RAM, captures and the Working
Disassembly remain ignored Restricted Material under
`research/damocles-st/work/`; only decoded facts and hashes are recorded here
([ADR 0039](../adr/0039-admit-the-damocles-catalogue-before-playable-integration.md),
[research boundary](damocles-gap.md)).

| Artifact                                                     | SHA-256                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------ |
| Working Authority STX                                        | `8d512ac60792eeae7b18afdc724ff27ac6028a1e08f7647e62842bea08e9a2ef` |
| `observe-first-world-20260818T101013Z-c5a32b7d/observed.ram` | `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967` |
| `observe-first-world-20260818T101117Z-010b9ad3/observed.ram` | `0f2dd8c5bd5c25003f2b29986529cffe4cf8f710a80a4a1fa86ece08d744229b` |
| `research/damocles-st/work/geometry-code.txt`                | `7bdfd0b9125f92ecc22282c2b3056e126ca0e3c6b93f0ab0981b2683dffaf340` |

The two cold first-world RAMs are byte-identical over every code, structure and
workspace range cited below. No runtime capture visits Eris cells `$52`, `$9A`
or `$D8`; the consequence of that gap for slot `$0200` is explicit below.

## Structure-active selection

### One current-cell instance owns the workspace — Confirmed

Surface-cell selection at `$54CBC..$54E3F` reads the current cell's four-byte
placement, selects its structure slot into `$7AF0`, and writes that same
placement's scaled local origin to `$7AF2/$7AF4`. `$59D70..$5A30D` then binds
that structure's plan, post-plan attachments and regions into the single
workspace. The attachment handler and region code do not iterate neighbouring
Damocles Instances. They consume this bound structure and its local Pose at
`$79A8/$79B0`.

The selected level word `$7B02` is copied from the current level selector
`$7AA4` before `$55B8E..$55BFF` binds the structure. `$7AA4` is the same
level-selector field established independently by the resident association
consumer at `$52CDC..$52D41`; it is not a structure slot or a position
coordinate ([resident-object findings](damocles-resident-objects.md)). A
negative `$7B02` means there is no active structure workspace: binding,
region scanning, attachment motion and plan drawing all return early. Both
cold surface captures hold `$7AA4 = $7B02 = $0000`.

| Range            | Decoded role                                   | SHA-256                                                            |
| ---------------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| `$52CDC..$52D41` | resident structure/level association           | `46158686e82a668f4d36e137a94341b10ac6d4f76a88959a695ecca1bb12720d` |
| `$54CBC..$54E3F` | current-cell placement and structure selection | `76c1b56f4cfd8d60e531219dffb5ea15542e81618a86edf2d46654e9bb2d4601` |
| `$55B8E..$55BFF` | level gate and selected-structure bind         | `8febb14c400fdfc6c691d84e3931926716793ac2f5a73ec553145ea5ce27523f` |
| `$59D70..$5A30D` | plan, attachment and region workspace bind     | `78a6741c6b481f278506a5cfa3b2ee076a144ac9c9621dfa3c8cce69620d9aae` |

### `$7AF6` is the central-half-of-cell gate — Confirmed

`$5A64A..$5A666` subtracts `$4000` from the low word of world X at `$7A2E`
and from the low word of world Z at `$7A36`, ORs the two results, and stores the
word at `$7AF6`. The result is non-negative exactly when **both** unsigned low
words are in `$4000..$BFFF`; `$C000` is excluded. In 16.16 surface-grid terms,
that is the central half of the current cell on each axis:

```text
fractional X in [0.25, 0.75) and fractional Z in [0.25, 0.75)
```

Every other fractional position makes `$7AF6` negative. This is independent of
the selected model's footprint. The first-world Pose has low words X `$70B1`
and Z `$6C2D`, so `$7AF6 = $3CBD`, non-negative.

The region scanner `$5A30E` requires both `$7B02` and `$7AF6` non-negative.
The post-Mover region handoff/clamp at `$5A64A` recomputes `$7AF6`; when either
gate is negative it sets fallback flags `$7B34 = $C000` and does not clamp.
Therefore region selection, the selected-region ±11 clamp and plan drawing
apply only to the current-cell instance while the Pose is in this central
square.

The attachment handler is deliberately broader. `$5AA3C` checks `$7B02` but
not `$7AF6`, and iterates only the attachments bound for the current-cell
instance. It can therefore finish re-closing that instance's leaves after the
Pose leaves the central square. It never updates attachments belonging to
another instance.

| Range            | Decoded role                                  | SHA-256                                                            |
| ---------------- | --------------------------------------------- | ------------------------------------------------------------------ |
| `$5943C..$595BB` | on-foot substep wrapper                       | `c580d12038ad9c26a05dd822794f1da5933b39a087ac04a0193ac08e552d7dd0` |
| `$5A30E..$5A385` | region and attachment-slot gate               | `9b22a2c4cacfb51c0d8b3eafdf38951ab17e2b78df0dc9ad44777297f6ef94b7` |
| `$5A64A..$5A72D` | active-square test, handoff and clamp wrapper | `97ca607e5c9907a5401a4ccdd768daf19fdac1161a252de7e992d472c4ad156e` |
| `$5AA3C..$5AD51` | generic attachment motion handler             | `cd936e76d64a368856ff04e411221d249cfa4beeafc82b38e6b47533ec508cdb` |

## Generic Entrance Attachment family

### Record and constructor — Confirmed

The post-plan binder `$59E94..$5A24D` allocates attachment slots downward by
four bytes from `$03FC`. The fixed Entrance Attachment record consumed by the
constructor is:

1. a control word;
2. four signed words for the closed plan rectangle
   `(x0, z0, x1, z1)`, transformed by the structure's signed X/Z scales;
3. three panel-surface words and a fourth attachment render/control word;
4. four signed words for the Proximity Box
   `(xMin, xMax, zMin, zMax)`, transformed by the same scales.

The Proximity Box is tested lower-inclusive and upper-exclusive. The first
post-plan controls observed across the resident surface records use six base
constructor modes, plus `$xxF0` variants that pass through `$059F50` first.

## The `$F0` low byte is a door key letter, not a shape

`$054CBE` reads the current cell's `$ABDC` entry byte, masks it with `$FE` and
keeps it in `$7AF8`. A value from 2 to `$1E` becomes `(value >> 1) + $1D` in the
word at `$7AFA`, whose low byte is `$7AFB`; the empty-cell, `$1E000` ground
template and `$CD74` text pointer branches all clear the word instead. Bit 0 of
the entry byte is not part of this: it is bit 8 of the cell's surface slot.

`$059F50` reads `$7AFB` for a low byte of `$F0` or above. When it is zero the
control goes straight to the authored constructors at `$059FAE` with label byte
`$20`, a space. Otherwise `$059FA0` forms `(low nybble + $7AFB) + $23` and
`$059FC4` writes it into the shared `$CD35` label table at `$CD35 - slot/2` —
the same table `$8007` writes a slot letter into at `$CD12`. Base `$1E` is
therefore `A`. `$059FAA` then clears **only the low byte** before `$059FB0`
stores the control, and the constructor reads bits 8, 9 and 15, so the key path
never changes the geometry.

A third outcome at `$059F96` writes `$DF` when the resident visual-change table
at `$6364` holds a record naming this cell and slot. That table is empty in
every capture, which is the existing ledger entry for mission-disk or
script-created visual changes.

The pinned first-world extract has `$7AFB = 0` in every cell that carries one of
these structures, so the Eris catalogue shows them without a letter. The other
captures pin four:

| Structure | Capture | Cell | `$7AFB` | Slot   | Letter        |
| --------- | ------- | ---: | ------- | ------ | ------------- |
| 70        | VESTA   |  100 | `$22`   | `$3EC` | `E` (`$CD3F`) |
| 37        | DION    |  178 | `$21`   | `$3FC` | `D` (`$CD37`) |
| 216       | DION    |  222 | `$1E`   | `$3FC` | `A` (`$CD37`) |
| 180       | GAEA    |   23 | `$1F`   | `$3FC` | `B` (`$CD37`) |

Vesta cell 100 is the direct check: it is that capture's current cell, so
`$CD3F` is readable and holds `$45`, exactly what the rule predicts, while the
structure's four zero-latch entrances at `$CD37`–`$CD3D` stay blank. That `E` is
the same live glyph the Parliament vector-text note binds token `$91` to, found
independently. All fourteen `$F0` controls in the bank carry key index 0, so the
letter is the cell's base letter; the nybble is still what the source adds.

| Control | Leaves | Motion and bind-inset axis | Moving edge(s)                 |
| ------- | -----: | -------------------------- | ------------------------------ |
| `$4000` |      1 | X                          | high-X edge moves toward low X |
| `$4100` |      1 | X                          | low-X edge moves toward high X |
| `$4200` |      2 | X                          | midpoint edges move outward    |
| `$8000` |      1 | Z                          | high-Z edge moves toward low Z |
| `$8100` |      1 | Z                          | low-Z edge moves toward high Z |
| `$8200` |      2 | Z                          | midpoint edges move outward    |

The control-word sign selects the axis everywhere: non-negative means X;
negative means Z. Bit 9 selects the two-leaf constructor. For a one-leaf
record, bit 8 selects which edge retreats. The two-leaf paths split the closed
rectangle at its midpoint on the selected axis. The same sign controls the
region binder's ±11 inset at `$5A2C0..$5A2DD`, so the inset axis and leaf-motion
axis agree for a real attachment slot.

This is not Structure 74-only. For example, Structure 4's record at `$F000`
is another `$4200` two-leaf X Entrance Attachment with raw closed rectangle
X −15–15, Z −80–−76 and Proximity Box X −30–30, Z −150–−10
(26-byte record SHA-256
`f43c2812aa8fabc60558d0df2efaab5aa7ac3ad7397007eaf33eb4e768f65b6e`).
Structure 9's record at `$F952` is `$8200`, the perpendicular two-leaf Z form,
with raw closed rectangle X 13–17, Z 140–220 and Proximity Box X −200–120,
Z 110–250 (SHA-256
`c5c36a83694da027aa83be603e6b6b26557c3c57cefab5700522a9745c6f0e01`).
These are decoded record facts, not claims that either unnamed structure has
been visited in play.

The constructor range has SHA-256
`4726cdaabe8391234a6c232515034c9a4c1d0a4166627d03d14ad2981e6091fb`.
The region-inset range has SHA-256
`53f21745f60933a04233fcd12b65f940d9d87dbd53dc8600f72a885e741a28bb`.

### Latch, endpoint and re-close — Confirmed generically

For an attachment allocated at `slot`, the live control word begins at
`$5A40 + slot`; its low byte at `$5A41 + slot` is the latch:

| Latch | Meaning    |
| ----- | ---------- |
| `$00` | closed     |
| `$01` | moving     |
| `$FF` | fully open |

Inside the Proximity Box, each moving edge advances one model unit per handler
tick. A one-leaf record stops eight units short of the opposite closed edge. A
two-leaf record stops each inner edge eight units inside its corresponding
outer edge. The handler then writes `$FF`. Outside the box, any nonzero latch
takes the inverse interpolation back to the original closed edge or midpoint
and finally clears to `$00`. Thus the live latch, endpoint and re-close rule
recovered for Structure 74 are properties of all six base constructor modes,
not a Capital Spaceport special case.

### The live-condition predicate is the Carried Stack — Confirmed

[#362](https://github.com/odogono/mercenary/issues/362) asks it of a Dion
structure. It is answered generically, in the handler's first twenty
instructions, and it is a key the player is holding.

Each attachment slot carries a second live word at `$5A42 + slot` beside the
control word. `$5AA52` loads it into `d6` and branches three ways before any
geometry moves:

| `d6`                   | Branch   | Outcome                                    |
| ---------------------- | -------- | ------------------------------------------ |
| negative, bit 14 set   | `$5ABF6` | opens, Proximity Box not consulted         |
| negative, bit 14 clear | `$5AAA0` | re-closes, Proximity Box not consulted     |
| non-negative           | fall     | the Proximity Box test at `$5AA62` decides |

The negative forms are a separate override channel: `$055B04` writes `$80` into
the high byte when a level change takes an attachment, which pins it shut. The
ordinary case is the third.

Inside the Proximity Box, `$5AA82` tests the **low** byte, `$5A43 + slot`:

- Zero — open. This is every non-`$F0` attachment, whose control low byte is
  zero, and every `$F0` attachment in a cell that installs no `$7AFB` base,
  because `$059F5A` then skips the write at `$059FA6` entirely.
- Non-zero — `$5AA8C` quadruples it and `$5AA90` tests the byte at
  `$6FAA + 4 * value`. Negative, meaning bit 7 set, opens. Otherwise `$5AA98`
  raises `$5A9DA` and the leaves re-close.

`$6FAA + 4 * slot` is the resident object's own state byte and its bit 7 is the
Carried Stack: the Take at `$0542A4` sets it while appending the slot to the
`$61CE` stack under the `$61CC` count, and the Drop at `$04CAF0` clears it while
removing the slot from that same stack. Nothing else in the bank writes bit 7.
So the predicate is **carrying**, not using, and not ever having held.

**The low byte is the key object's own slot.** `$059FA6` writes `d4`, which
`$059F5C`–`$059F60` formed as the control's low nybble plus the cell's `$7AFB`
base — the same `d4` that `$059FA0` turns into the printed letter by adding
`$23`. Base `$1E` is `A` and slot 30 is the first `DOOR KEY A` record, so the
letter and the slot are two readings of one number:

```text
key slot = (control & $0F) + $7AFB      letter = key slot + $23
```

This closes the letter question the payload could not answer on its own. All ten
door-key instances share one model record and are therefore all named
`DOOR KEY A`; the cell they open, not the record, is what distinguishes them.

`$5A9DA` is latched to `$5A9DB` at `$5A9EE` and `$0595A4` presents it as system
string 0, **LOCKED**. Its neighbours corroborate the index: the Take's carry
refusal passes 2 to the same `$54808`, and system string 2 is `TOO HEAVY`.

The cold capture agrees with all of it. `$61CC` is 0, and the state bytes for
slots 30 and 33 are `$05` with bit 7 clear, so at world start every keyed
entrance is shut and says LOCKED.

| Range              | Decoded role                         | SHA-256                                                            |
| ------------------ | ------------------------------------ | ------------------------------------------------------------------ |
| `$059F50..$059FAF` | key byte and letter written per cell | `24ae4f24588c5b266bd853bc8bbc669d3da6b06df44395a3f24a675619d65905` |
| `$05AA52..$05AA9F` | condition word gate                  | `c15d583d4d0d2b13e62bb4f29f66ba55778ea5545ce66138c4cb2eb0f8d43dee` |
| `$054294..$0542AD` | Take appends and sets bit 7          | `64205ab891007ba2120e94ee5f5660141ab99959d15ee84324bd254755c11484` |
| `$04CAF0..$04CB4B` | Drop removes and clears bit 7        | `c65a7d18e9e2a4d1ac03421729805f18b63b7bf86d827f3db5044d8c20a4e694` |
| `$0595A4..$0595B1` | LOCKED dispatch                      | `4cfe404faa26f3147ddf4dec1d0cad647ca6b94d3faf68f748a9e0703a1768dd` |

### Which cells this keys, and why Floor structures matter

`$7AFB` is a property of the cell, so the same structure record is keyed on one
body and free on another. Furthermore, the lift arrival binder at
`$055B12..$055BDC` binds the destination Floor's structure without clearing
`$7AFB`, so a cell's key base applies to `$F0` Entrance Attachments on upper
and basement Floors just as it does on Floor 0.

Across all 42 structure groups in the pinned RAM (covering both Floor 0 and
every Floor table entry), **seven** distinct cells install a `$7AFB` key base,
and **all seven** read it:

| Cell                 | Building             | Floor | Model              | Base  | Key slot | Letter | `$F0` slot(s)              |
| -------------------- | -------------------- | ----: | ------------------ | ----- | -------: | ------ | -------------------------- |
| DION `14-13`         | AUTHORS HOUSE        |     0 | `structure-01daa0` | `$1E` |       30 | A      | `$03FC` (`$82F0`)          |
| GAEA UR CITY `07-01` | HANTZENS NEW HOUSE   |     0 | `structure-01d52c` | `$1F` |       31 | B      | `$03FC` (`$82F0`)          |
| ERIS `15-12`         | LAWSON BANK HQ       |    10 | `structure-010908` | `$20` |       32 | C      | `$03F8` (`$42F0`)          |
| DION `02-11`         | NOVAGEN OFFICE       |     0 | `structure-010ea8` | `$21` |       33 | D      | `$03FC` (`$40F0`)          |
| VESTA `04-06`        | VESTA PARLIAMENT     |     0 | `structure-01454e` | `$22` |       34 | E      | `$03EC` (`$42F0`)          |
| TOLOSA `02-01`       | ERIS BANK REPOSITORY |     0 | `structure-01be44` | `$25` |       37 | H      | `$03FC`, `$03F8` (`$82F0`) |
| ERIS `09-08`         | STATE OFFICE         |    10 | `structure-01532a` | `$26` |       38 | I      | `$03FC` (`$82F0`)          |

The Gaea copy of the BIRMINGHAM ISLAND stream that once repeated the two Dion
cells was Dion's own group `$02` plotted at the wrong origin, and it is no
longer published ([#673](https://github.com/odogono/mercenary/issues/673)). An
earlier Floor-0-only pass misclassified ERIS `09-08` STATE OFFICE (`$26`) and
ERIS `15-12` LAWSON BANK HQ (`$20`) as unused bases because their Floor 0
structures carry only non-`$F0` entrances. Both buildings read their cell's
base on Floor 10.

[#1247](https://github.com/odogono/mercenary/issues/1247) verified ERIS `15-12`
LAWSON BANK HQ Floor 10 directly on Hatari from `eris-spaceport-onfoot.sav`
(SHA-256 `6cee57c4d4a168792fc3974e786d706fe9f42cf577d6e8b7c63814c93d6398c6`)
using `research/damocles-st/scripts/lawson-bank-vault-probe.py` (SHA-256
`bb2811b2e75e91c541304d51aefcaa8851cd2a5c85ca8e1201b5efdc06eed7eb`). Walking
into cell `$CF` sets `$7AFB = $20`; riding the lift (`B`) to Floor 10 binds
`structure-010908` with `$7AFB` still `$20`, writing `$20` (slot 32) to
`$5A43 + $03F8` and `$43` (`C`) to `$CD39`:

- **Without slot 32** (`lawson-bank-vault-no-key-20261208T104002Z-097ae023`;
  `003-floor10-bound.ram` SHA-256
  `19d26d20ddac26f53e0aabce86adbdf03603a5d8cee735951fdf84eca623cc63`,
  `007-at-vault.ram` SHA-256
  `fc09c7f176dd6c91c88bde83446d9c0f710d72325a6e8b5a4635dd1b6c749043`): walking
  into slot `$03F8`'s Proximity Box leaves `$5A40 + $03F8 = 42 00 00 20` (latch
  `$00`, shut), raises `$5A9DB = $01` and `$7BA0 = $FFFF` with `LOCKED`, and
  clamps the player at `z = -40` in region 4 outside the vault.
- **Carrying slot 32** (`lawson-bank-vault-with-key-20261208T104007Z-e46ec40f`;
  `006-face-vault.ram` SHA-256
  `ba96b112db2174e85db215aec3ef1dbec696cd1d2649aa23a2b3e6b9bc646985`,
  `008-past-or-clamped.ram` SHA-256
  `34fda86abaacfcc426786bba2eefedc99e6af473ab3532c8a4326bba14b22978`): entering
  the same Proximity Box opens slot `$03F8` (`$5A40 + $03F8 = 42 01 00 20`),
  clears `$5A9DB`, lets the player walk through into region 6 (`z = -628`), and
  fires Location Trigger `$08` (the bank alarm).

Conversely, cells that carry an `$F0` entrance without installing a `$7AFB`
base keep their key byte at zero and open on proximity alone. That covers the
five Eris Capital City Floor-0 cells (`$24`, `$36`, `$45`, `$46`, `$5C`), their
Velos City, Bare Island and Key West counterparts, and **GAEA CHALDEA
METROPOLIS `06-06` BANK OF GAEA HQ**, which binds the same Floor 10 vault
record (`structure-010908-at-m2xm2-detail-86`, slot `$03F8`, `$42F0`) with no
key base.

The Authors House, Novagen Office and Vesta Parliament rows agree, letter for
letter, with the three cells the [guide item list](damocles-guide-resident-list.md)
independently annotates "needs key". The remaining four are derived directly
from the bank's `$ABDC` and Floor tables (with LAWSON BANK HQ Floor 10 also
confirmed on Hatari).

No implementation should infer the predicate from `$F0` alone: `$F0` says a key
letter exists, and the cell says which key (on Floor 0 and on upper/basement
Floors alike).

## Structure 75 at Eris STATE OFFICE

[#243](https://github.com/odogono/mercenary/issues/243) applies the family to
the Working Authority's **STATE OFFICE** at cell `$89` (`09-08`). Damocles
Instance `eris-surface-89` selects `structure-014ad2`, an alias whose header
points to Structure 76's plan at `$014AEC` while retaining Structure 75's
identity, scale 1/1, palette 26 and building-detail slot 43.

The first post-plan record is at `$014C46..$014C5F`:

| Field                  | Recovered value                            |
| ---------------------- | ------------------------------------------ |
| Control word           | `$8200`                                    |
| Closed rectangle       | X 293–297, Z −160–−40                      |
| Proximity Box          | X 100–500, Z −200–0                        |
| Constructor            | two-leaf Z; midpoint edges start at Z −100 |
| Runtime slot           | `$03FC`                                    |
| Fully-open inner edges | Z −152 and −48 (outer ±8)                  |
| Doorway-strip region   | flags `$03FD`, X 290–300, Z −160–−40       |
| Region gate / inset    | `attachmentLatch`; Z ±11                   |

The 26-byte record has SHA-256
`6432275567adcf5780332fea385df1f33429f4876fe7a4b1529cbf63e4be808c`
in both pinned cold first-world RAMs. Its control sign, bit 9, slot allocation
and region flags therefore select the generic two-leaf Z path; no Structure
75-specific latch or X-motion assumption is needed.

Structure 75 has three more two-leaf Entrance Attachments in slots `$03F8`,
`$03F4` and `$03F0`. Their 26-byte record SHA-256 values are respectively
`b6098474a0f05ad342aa81a50f43595162554aab3182044e3ccc4307589c60a5`,
`9946a18ea783b51d6a62ff3a9baeab8a014c2eb52e9b9c528a10346970f0ddab`
and
`f7a8bd056691dacbe3ae013179880e08c106d6cab7dd843daeda922a1f99c259`.
The first two are `$8200` Z constructors and the last is a `$4200` X
constructor. They are retained as independent per-slot records; the proving
walk uses the `$03FC` STATE OFFICE entrance.

## Leaf height belongs to the opening — Confirmed

[#249](https://github.com/odogono/mercenary/issues/249) asks where a closed
leaf's top edge comes from. Neither constructor writes one. Across
`$59E94..$5A24D` the leaf writers touch only the X vertex array at `$1640` and
the Z array at `$1A40`; no instruction in the range references the Y array at
`$1840`. Leaf height is therefore not a field of the 26-byte record and not
the structure header's lower wall band, which the first schema 7 extractor
assumed.

The plan says what the height must be. Every authored opening carries a soffit
spanning its closed rectangle, and nothing in the plan spans an opening between
that soffit and the wall top:

| Attachment           | Closed rectangle         | Soffit over it | Header band |
| -------------------- | ------------------------ | -------------: | ----------: |
| Structure 74 `$03FC` | X 1300–1500, Z −790–−770 |            150 |         150 |
| Structure 75 `$03FC` | X 293–297, Z −160–−40    |            110 |         110 |
| Structure 75 `$03F8` | X −607–−603, Z −240–−160 |            110 |         110 |
| Structure 75 `$03F4` | X −607–−603, Z −40–40    |            110 |         110 |
| Structure 75 `$03F0` | X −100–100, Z 185–200    |            150 |         110 |

Structure 74's opening is closed above its 150 soffit by a 150–250 transom, and
Structure 75's three 110-high doorways by 110–150 transoms. The `$03F0` north
entrance has no transom: its jambs and recess ceiling stand at 150 and no plan
face spans X −100–100 between 110 and 150. A leaf stopping at the header band
would leave the interior visible through a closed door, which the Working
Authority does not show.

The catalogue therefore takes each leaf's top from the lowest horizontal plan
face above the floor that spans its closed rectangle, falling back to the
header band where an opening authors no soffit. This is a decoded-geometry
rule, not a traced one: **Unresolved** is which vertex indices the constructors
inherit their Y words from at bind time. That needs a runtime capture reading
the `$1840` array over the slot's vertex base while STATE OFFICE is bound, and
no such capture exists — both pinned RAMs are cold first-world states bound to
Structure 74 at cell `$87`.

## Slot `$0200` on the shared complete selector

`structure-00ff04`, `structure-010152`, `structure-010164` and
`structure-010176` are scaled aliases of the same plan/region record beginning
at `$FF04`; it contains no post-plan attachment. Its second region has flags
`$8200` and is a thin strip immediately beyond the central region:

| Model              | X/Z scale | Region 2 scaled raw X | Region 2 scaled raw Z | Eris Instances                            |
| ------------------ | --------- | --------------------- | --------------------- | ----------------------------------------- |
| `structure-00ff04` | 1/1       | −40–40                | −100–−90              | none                                      |
| `structure-010152` | 2/1       | −80–80                | −100–−90              | cell `$52` (`02-05`)                      |
| `structure-010164` | 2/2       | −80–80                | −200–−180             | none                                      |
| `structure-010176` | 1/1       | −40–40                | −100–−90              | cells `$9A` (`10-09`) and `$D8` (`08-13`) |

The shared record `$FF04..$10013` has SHA-256
`386fcda56a8fc0a3486ea9ba0f03ac38c409cf36bbd50087eeef46e966c76c88`;
its region tail `$FF6A..$10013` has SHA-256
`e14f17ab2450bfc67ba8fd23cea3b05d241b0e03ae99b8f70a98143da6d53f9c`.

`$0200` is a reserved **unconditional passage sentinel**, not an attachment
slot for this record. The scanner at `$5A366..$5A386` explicitly exempts
`$0200` from the negative-latch requirement, so region 2 is selectable without
an attachment mesh or an open endpoint. This differs from Structure 74's
`$03FC`, which is gated until its real latch is negative.

There is a quirk in the binder: `$5A2C0..$5A2DD` does not exempt `$0200`.
It still tests the word at `$5A40 + $0200 = $5C40` to choose the ±11 inset
axis. Both cold captures contain `$0000` there (two-byte SHA-256
`96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7`),
which would inset X, yielding runtime X −29–29 for the 1/1 aliases and
−69–69 for the 2/1 and 2/2 aliases.

That value is not record-owned. `$5A40 + slot` is also a shared projected
geometry workspace written by `$570CC..$572B5` (range SHA-256
`66b5911e2316683400045eaa5351d323dae6b9de4055e8f34324c7aa4647d942`).
The structure binder clears only the descending attachment slots it allocates,
starting at `$03FC`; binding this no-attachment record clears `$03FC` and does
not rewrite `$0200`. The answer to the global-workspace question is therefore:
**yes, `$5C40` is globally writable scratch; no, this structure bind does not
rewrite it into a per-structure latch.**

Whether `$5C40` is still non-negative at the actual binds for Eris cells `$52`,
`$9A` and `$D8` is **Unresolved**. The capture/scenario search for those three
cells returned no run, and both available RAMs are bound to Structure 74 at
cell `$87`. The X-inset values above are the result for the captured zero word,
not a claimed natural-walk observation. A targeted entry capture must record
`$5C40`, `$B23C` region workspace and `$7AF0/$7B5C` immediately after bind.

## Eris selector census outcome

[#252](https://github.com/odogono/mercenary/issues/252) asks which Eris
structure selectors decode once the extractor's nine-identity census gate is
removed. The extractor now carries no identity allowlist:
`decode_structure_selection` runs for every structure record, and a record
whose probe fails keeps a named per-structure omission
(`Structure selection unavailable: <probe>.`) instead of failing the payload.

Catalogue-wide, 256 of the 266 structure records carry a `structureSelection`
and none of them records a failed probe. The ten without one are named
omissions rather than discarded selectors: nine are records whose linked
building detail is itself intentionally empty and which carry no visibility
groups to read regions from, and `structure-01a636` is an alias that must be
resolved before geometry. The post-plan control words across all 256 are
`$4000`×51, `$40F0`×2, `$4100`×59, `$4200`×199, `$42F0`×3, `$8000`×54,
`$8100`×4, `$8200`×97 and `$82F0`×9; `unknown structure attachment form` is
raised by no record in the bank. The `$F0` family is 14 of the 478 attachments,
so it never dominated the census — and its low nybble is now decoded as a door
key letter rather than an unknown form.

Eris places 37 distinct structure records over 76 surface cells. Thirty-six
decode; the omitted one is `structure-01a618`, the empty record already
described in [its own note](damocles-eris-structure-01a618.md), which has no
plan geometry and therefore nothing for a region to select.

| NAV cells                                   | Place                 | Model              | Control words                 | Att. | Regions | Gate kinds                        | Selector |
| ------------------------------------------- | --------------------- | ------------------ | ----------------------------- | ---- | ------- | --------------------------------- | -------- |
| `00-02`, `11-06`                            | —                     | `structure-00f862` | `$8200`                       | 1    | 13      | attachmentLatch, none×12          | decoded  |
| `00-03`                                     | —                     | `structure-00f874` | `$8200`                       | 1    | 13      | attachmentLatch, none×12          | decoded  |
| `00-04`, `01-05`                            | —                     | `structure-01a6f6` | `$8200`                       | 1    | 13      | attachmentLatch, none×12          | decoded  |
| `01-01`                                     | EXCHEQUER DISTRICT A  | `structure-0127f0` | `$4200`                       | 1    | 14      | attachmentLatch, none×13          | decoded  |
| `01-03`                                     | —                     | `structure-01a66c` | `$4200`                       | 1    | 14      | attachmentLatch, none×13          | decoded  |
| `01-04`                                     | —                     | `structure-01a6a2` | `$4200`                       | 1    | 11      | attachmentLatch, none×10          | decoded  |
| `01-14`                                     | PLAYTESTER STORES     | `structure-011ada` | `$4200`                       | 1    | 11      | attachmentLatch, none×10          | decoded  |
| `02-01`                                     | —                     | `structure-01832e` | `$4000`, `$4100`, `$8200`     | 3    | 19      | attachmentLatch×3, none×16        | decoded  |
| `02-02`                                     | —                     | `structure-01a690` | `$8200`                       | 1    | 13      | attachmentLatch, none×12          | decoded  |
| `02-04`                                     | —                     | `structure-01a67e` | `$8200`                       | 1    | 13      | attachmentLatch, none×12          | decoded  |
| `02-05`                                     | —                     | `structure-010152` | —                             | 0    | 8       | none×7, passage                   | decoded  |
| `03-02`, `03-04`, `04-01`, `05-03`          | —                     | `structure-01a774` | `$4200`                       | 1    | 15      | attachmentLatch, none×13, passage | decoded  |
| `03-03` and 18 further cells                | —                     | `structure-01a618` | —                             | 0    | 0       | —                                 | omitted  |
| `03-05`                                     | —                     | `structure-00f88e` | `$8200`                       | 1    | 13      | attachmentLatch, none×12          | decoded  |
| `03-06`, `07-03`                            | —                     | `structure-01a786` | `$4200`                       | 1    | 15      | attachmentLatch, none×13, passage | decoded  |
| `03-11`                                     | —                     | `structure-01a6d2` | `$4000`                       | 1    | 10      | attachmentLatch, none×9           | decoded  |
| `04-02`, `06-04`, `12-05`                   | —                     | `structure-01a5d8` | `$4100`×2, `$8000`×2, `$82F0` | 5    | 35      | attachmentLatch×5, none×30        | decoded  |
| `04-04`                                     | —                     | `structure-01baa6` | `$8200`                       | 1    | 9       | attachmentLatch, none×8           | decoded  |
| `04-10`                                     | —                     | `structure-01dea8` | `$4000`, `$4100`              | 2    | 35      | attachmentLatch×2, none×33        | decoded  |
| `04-11`                                     | GUM STORE             | `structure-01c508` | `$4200`, `$8000`, `$8200`     | 3    | 20      | attachmentLatch×3, none×17        | decoded  |
| `05-04`                                     | —                     | `structure-01a65a` | `$4100`×2, `$8000`×2, `$82F0` | 5    | 35      | attachmentLatch×5, none×30        | decoded  |
| `05-11`                                     | —                     | `structure-01a6e4` | `$4000`                       | 1    | 10      | attachmentLatch, none×9           | decoded  |
| `06-03`                                     | —                     | `structure-0188d2` | `$4100`×2, `$8000`×2, `$82F0` | 5    | 35      | attachmentLatch×5, none×30        | decoded  |
| `07-08`                                     | CAPITAL SPACEPORT     | `structure-01484e` | `$4200`                       | 1    | 12      | attachmentLatch, none×11          | decoded  |
| `08-13`, `10-09`                            | —                     | `structure-010176` | —                             | 0    | 8       | none×7, passage                   | decoded  |
| `08-14`, `12-03`, `13-03`, `14-03`, `15-03` | TRADING POST          | `structure-015eea` | `$4000`, `$4100`              | 2    | 35      | attachmentLatch×2, none×33        | decoded  |
| `09-02`                                     | PLAYTESTER STORES     | `structure-01a648` | `$4200`                       | 1    | 11      | attachmentLatch, none×10          | decoded  |
| `09-08`                                     | STATE OFFICE          | `structure-014ad2` | `$4200`, `$8200`×3            | 4    | 22      | attachmentLatch×4, none×18        | decoded  |
| `09-09`, `13-06`                            | MOORBY SCH OF FLYING  | `structure-00ed8e` | `$4000`                       | 1    | 10      | attachmentLatch, none×9           | decoded  |
| `11-04`, `13-04`                            | —                     | `structure-010140` | `$4000`                       | 1    | 9       | attachmentLatch, none×8           | decoded  |
| `11-07`, `14-11`                            | —                     | `structure-00ef8c` | `$4000`                       | 1    | 10      | attachmentLatch, none×9           | decoded  |
| `11-08`                                     | —                     | `structure-00feb4` | `$4200`                       | 1    | 11      | attachmentLatch, none×10          | decoded  |
| `12-14`, `13-14`, `14-14`                   | ERIS POST OFFICE HQ   | `structure-01a6c0` | `$4200`                       | 1    | 14      | attachmentLatch, none×13          | decoded  |
| `13-15`, `14-15`, `15-15`                   | —                     | `structure-01decc` | `$4000`, `$4100`              | 2    | 35      | attachmentLatch×2, none×33        | decoded  |
| `14-05`                                     | ERIS POWER GENERATION | `structure-01560c` | `$4200`                       | 1    | 22      | attachmentLatch, none×21          | decoded  |
| `15-12`                                     | LAWSON BANK HQ        | `structure-010188` | `$4200`×2                     | 2    | 26      | attachmentLatch×2, none×24        | decoded  |
| `15-13`, `15-14`                            | —                     | `structure-00fc52` | `$4200`                       | 1    | 14      | attachmentLatch, none×13          | decoded  |

Fourteen of those Eris Capital City cells also bind upper or basement Floor
structures via their Floor table (`levelBinding.floors`). All of them decode;
two Floor 10 structures carry `$F0` Entrance Attachments that read their cell's
installed `$7AFB` base:

| NAV cells              | Place                | Floors | Floor model                        | Control words                 | Att. | Regions | Gate kinds                 | Selector |
| ---------------------- | -------------------- | ------ | ---------------------------------- | ----------------------------- | ---- | ------- | -------------------------- | -------- |
| `01-01`                | EXCHEQUER DISTRICT A | 1–4    | `structure-0129be`                 | `$4200`                       | 1    | 5       | attachmentLatch, none×4    | decoded  |
| `01-01`                | EXCHEQUER DISTRICT A | 10     | `structure-00fad6`                 | `$4200`                       | 1    | 5       | attachmentLatch, none×4    | decoded  |
| `01-03`                | —                    | 1–4    | `structure-0129be-at-2xm2-detail-53` | `$4200`                     | 1    | 5       | attachmentLatch, none×4    | decoded  |
| `01-03`                | —                    | 10     | `structure-00fad6-at-2xm2-detail-53` | `$4200`                     | 1    | 5       | attachmentLatch, none×4    | decoded  |
| `01-04`                | —                    | 10     | `structure-00fc7e-at-2x2-detail-41`  | `$4200`                     | 1    | 10      | attachmentLatch, none×9    | decoded  |
| `01-14`                | PLAYTESTER STORES    | 10     | `structure-00fc7e-at-m4xm4-detail-41` | `$4200`                    | 1    | 10      | attachmentLatch, none×9    | decoded  |
| `04-11`                | GUM STORE            | 1      | `structure-01cf68`                 | `$8200`                       | 1    | 7       | attachmentLatch, none×6    | decoded  |
| `09-02`                | PLAYTESTER STORES    | 10     | `structure-00fc7e-at-4x4-detail-41`  | `$4200`                     | 1    | 10      | attachmentLatch, none×9    | decoded  |
| `09-08`                | STATE OFFICE         | 1–2    | `structure-014f52`                 | `$4100`, `$8100`, `$8200`×2   | 4    | 10      | attachmentLatch×4, none×6  | decoded  |
| `09-08`                | STATE OFFICE         | 10     | `structure-01532a`                 | `$8200`×2, `$82F0`            | 3    | 7       | attachmentLatch×3, none×4  | decoded  |
| `11-08`                | —                    | 10     | `structure-00fc7e-at-3x3-detail-41`  | `$4200`                     | 1    | 10      | attachmentLatch, none×9    | decoded  |
| `12-14`, `13-14`, `14-14` | ERIS POST OFFICE HQ | 1–9  | `structure-0129be-at-3xm3-detail-56` | `$4200`                     | 1    | 5       | attachmentLatch, none×4    | decoded  |
| `12-14`, `13-14`, `14-14` | ERIS POST OFFICE HQ | 10   | `structure-00fad6-at-3xm3-detail-56` | `$4200`                     | 1    | 5       | attachmentLatch, none×4    | decoded  |
| `15-12`                | LAWSON BANK HQ       | 1–2    | `structure-0107a6`                 | `$4200`                       | 1    | 4       | attachmentLatch, none×3    | decoded  |
| `15-12`                | LAWSON BANK HQ       | 10     | `structure-010908`                 | `$4200`, `$42F0`              | 2    | 8       | attachmentLatch×2, none×6  | decoded  |
| `15-13`, `15-14`       | —                    | 1–9    | `structure-0129be-at-2x2-detail-56`  | `$4200`                     | 1    | 5       | attachmentLatch, none×4    | decoded  |
| `15-13`, `15-14`       | —                    | 10     | `structure-00fad6-at-2x2-detail-56`  | `$4200`                     | 1    | 5       | attachmentLatch, none×4    | decoded  |

Counts are from `payload/damocles/catalogue.json`; NAV labels read the cell
byte as low-nibble X, high-nibble Z, as elsewhere in this note. The `Selector`
column is the selector outcome alone — most of these records remain `partial`
in the catalogue for unrelated reasons such as unresolved leaf-height vertex
inheritance ([#249](https://github.com/odogono/mercenary/issues/249)).

The play consequence is observable at `09-09`, MOORBY SCH OF FLYING
(`structure-00ed8e`), the STATE OFFICE neighbour named in #252: a single
`$4000` one-leaf X-motion door on the local Z 579-591 wall, one
`attachmentLatch` region behind it and nine ungated regions. Walking its blank
facade holds the eye 11 units short of the wall; walking its door opens the
leaf to its 112-unit endpoint, which frees the latched region and lets the eye
through; retreating re-closes it. The browser check is
`an ordinary Eris structure opens its door and clamps the eye at NAV 09-09` in
`web/e2e/damocles.e2e.ts`.

## Catalogue schema consequence

Catalogue schema 6's current `structureSelection` is insufficient for generic
Entrance Attachments. It retains region flags and, only for Structure 74, a
closed mesh. Those values cannot distinguish one leaf from two, recover the
motion/inset axis and moving side, test the Proximity Box, or preserve the
live-latch relationship. The schema should gain:

- raw `controlWord` plus a normalized constructor
  (`leafCount`, `motionAxis`, and one-leaf moving side);
- scaled `proximityBox`;
- the attachment slot referenced by a gated region;
- an explicit region-gate kind distinguishing `none`, `attachmentLatch` and
  the unconditional `$0200` sentinel;
- an explicit resolved region inset axis when it is safe to claim one.

The one-unit tick, eight-unit endpoint and `$00/$01/$FF` latch meanings are
family semantics and need not be repeated in every record. Closed mesh plus
raw flags alone does **not** suffice. Because schema 6 is already emitted and
validated, adding required contract fields should be a successor schema rather
than silently changing the meaning of version 6. The `$0200` case must not be
materialized as a fictitious Entrance Attachment.

## Probe log

The issue and comments were read with:

```sh
gh issue view 242 --repo odogono/mercenary \
  --json number,title,body,comments,labels,state,url
```

The two RAMs were passed independently through
`damocleslab.catalogue.extract`; the probe printed the five named selectors'
source ranges, scales, region flags/bounds and attachment presence, then
compared `$5C40`, `$7AF0`, `$7AF6`, `$7B02`, `$7B34`, `$7B5C`, `$7AA4`,
`$7A2E` and `$7A36`. A second read-only probe grouped every model whose first
post-plan word was nonzero and decoded the fixed 26-byte records whose
rectangle, colour family and Proximity Box validated. A third probe selected
all Eris Instances of the four `$FF04` aliases. Hashes were computed directly
from the RAM byte ranges named in this note with Python `hashlib.sha256`.

The failed coverage probe searched all tracked scenarios/manifests for cells
`$52`, `$9A`, `$D8` and NAV labels `02-05`, `10-09`, `08-13`; it found no
runtime scenario. No ST code was copied, translated or tracked.

## Status

| Claim                                                                                                             | Status     | Evidence                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------- |
| `$7AF6 >= 0` exactly in the central half-open 50% of both current-cell axes                                       | Confirmed  | `$5A650..$5A666`; first-world state words                                           |
| `$7B02` is the copied level selector; negative means no active structure workspace                                | Confirmed  | `$59468..$59482`, `$55B8E..$55C00`, `$52CDC..$52D41`                                |
| Region scan and clamp operate only on the bound current-cell instance and active square                           | Confirmed  | `$54CBC..$54E3F`, `$5A30E..$5A72D`                                                  |
| `$5AA3C` updates only bound-instance attachments but can re-close outside the active square                       | Confirmed  | `$59562..$59586`, `$5AA3C..$5AD51`                                                  |
| Control sign selects X/Z for constructor motion and region inset; bits 9/8 select leaf count/side                 | Confirmed  | `$59FE2..$5A202`, `$5A2C0..$5A2DD`, `$5AA3C..$5AD51`                                |
| Generic latch is `$00` closed, `$01` moving, `$FF` open; endpoint is outer ±8 and retreat re-closes               | Confirmed  | `$5AAA0..$5AD4E`                                                                    |
| `$0200` regions are unconditional and have no attachment mesh                                                     | Confirmed  | shared `$FF04` record, `$5A366..$5A386`                                             |
| `$5C40` is global scratch and is not rewritten by the no-attachment structure bind                                | Confirmed  | `$570CC..$572B5`, `$59E94..$5A24E`; both RAMs                                       |
| Structure 75's STATE OFFICE entrance is `$8200`, two-leaf Z, slot `$03FC`, with an `attachmentLatch` Z-inset gate | Confirmed  | `$14C46..$14C5F`; both RAMs                                                         |
| Attachment constructors never write the `$1840` Y vertex array, so leaf height is not record-owned                | Confirmed  | `$59E94..$5A24D`                                                                    |
| Leaves rise to the soffit spanning their closed rectangle, 150 for Structure 75's `$03F0`                         | Confirmed  | plan faces of `$1484E` and `$14AEC`; ST screen shows no band                        |
| Which vertex indices the constructors inherit leaf Y words from at bind time                                      | Unresolved | no runtime capture reads `$1840` with STATE OFFICE bound                            |
| Natural Eris `$0200` bind always uses X inset                                                                     | Unresolved | no `$52/$9A/$D8` runtime capture; captured `$5C40` is zero only at cell `$87`       |
| Meaning of `$40F0/$82F0` live selector predicates                                                                 | Decoded    | low nybble plus the cell's `$7AFB` base is a door key letter; geometry is unchanged |
| LAWSON BANK HQ Floor 10 (`structure-010908`, slot `$03F8`) reads cell `$CF`'s `$7AFB = $20` and requires slot 32  | Confirmed  | Hatari `lawson-bank-vault-probe.py` (`no-key` locked/clamped, `with-key` opens into region 6 and fires `$08`) |
| Every Eris structure selector (Floor 0 and upper/basement Floors) decodes bar the empty `structure-01a618`        | Confirmed  | 36 of 37 Eris Floor-0 records and all 14 multi-floor cells' Floor records in `payload/damocles/catalogue.json` |
| `unknown structure attachment form` is reached by no record in the bank                                           | Confirmed  | 256 decoded selectors, 478 attachments, no failed probe                             |
| Schema 6 closed mesh plus flags is sufficient                                                                     | Disproved  | constructor, Proximity Box, gate and scratch-dependent inset facts are absent       |

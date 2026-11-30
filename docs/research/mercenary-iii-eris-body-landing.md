# Mercenary III: a manual Body Landing on ERIS, and what Eris holds

Research for [#1065](https://github.com/odogono/mercenary/issues/1065), part of [#1064](https://github.com/odogono/mercenary/issues/1064), 2026-11-30. It answers what the original does when the Eagle flies from METIS to ERIS (Body offset 44, `body-11`) under manual flight, and what Eris's content needs before the export can admit it. Every fact is stated against Damocles's ERIS ([ADR 0097](../adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md)): either **same as Damocles**, with the counterpart and the comparison, or **differs**, with how. Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots, disassembly and the probe stay Restricted Material under `restricted/mercenary-iii-1065/`. The tracked [ledger](../../research/mercenary-iii-st/eris-body-landing-evidence.json) holds the route's inputs, the capture hashes and the decoded numbers, and [its observer](../../research/mercenary-iii-st/scripts/eris-body-landing-evidence.py) regenerates and checks it from those captures without running Hatari.

## Outcome

- **A manual Body Landing on Eris has now been observed.** The Eagle, flown from a cold boot with ordinary input, lands over Eris at Body Coordinate cell `$1CC`, `$F98`, 25,165,824 units up and still aboard. The point is exactly what Damocles's landing computes, and exactly what the shared [`landingPoint`](../../web/src/craft/space.ts) returns for the same inputs.
- **The Body-rotation subtraction runs under manual flight.** At `$4EF3C` the playback word `$70A2` is 0, so the high word of Eris's rotation accumulator (29) is taken off the longitude. Only TOURCRAFT playback skips it.
- **Body Entry for Eris is Damocles's.** The colour, sky, environment tuple and island list all match the static prediction and are byte-identical with Damocles's tables. Body Entry raises **no encounter request** for Eris. One can come later, from script `$88` in six Eris cells.
- **Eris's islands and coasts are Damocles's; its workspaces are not.** The island records, coastlines and colours are byte-identical. Cell placements, place labels, door-key bytes and four of the five road networks differ, so the export must take those from Mercenary III's own builder results, pinned below.
- **Eris's 66 residents are not Damocles's Eris residents**, but the code that reads them mostly is. 40 have no reader beyond Take, Drop and the readers every resident has; 26 have specific ones, listed below.
- **Both Chapter 2 lifts ride as predicted.** E.T.A. HOUSE goes from G to Floor 9; PLAYTESTER STORES goes from G to Floor 10 (label B) and arrives in a `$2001` car.

## Baseline and method

| Item              | Value                                                                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Program           | `Mercenary III.STX`, SHA-256 `4e8b7412…b18b62c` (the lab's [baseline](../../research/mercenary-iii-st/config/baseline.json))                                                                                                                                    |
| TOS               | EmuTOS 2.0.6, `154803e3…39d5`                                                                                                                                                                                                                                   |
| Emulator          | Hatari 2.6.1, Homebrew build `47de9d76c6d40520d0cbe26e31d14809a8768875c18632410e4c503532e52331`, not the pinned `05723606…`. This is the deviation [the lift report](mercenary-iii-lift.md) records; runs were made on a second lab machine with the same build |
| Static images     | Mercenary III `restricted/mercenary-iii-708/presentation/exact2/start.ram` (`71b957b3…`); Damocles `restricted/mercenary-iii-1006/damocles-first-world.ram` (`b019301e…`)                                                                                       |
| Static comparison | As in [the Transporter report](mercenary-iii-transporter.md): both windows disassembled (Capstone 5, 68000), aligned, and each instruction classed identical, address-only or differing                                                                         |
| Live captures     | `restricted/mercenary-iii-1065/runs/`; hashes in the ledger                                                                                                                                                                                                     |

**Inputs.** Only the original key mailbox `$56726` and stick copy `$7056` are written, as in every earlier route. They are debugger-fed, not physical IKBD.

**Timing.** Hatari seeds the IKBD clock from the host, so the 200 Hz timer and the game's frame boundaries drift against VBLs from one boot to the next. A mailbox write at a fixed VBL can then be read a frame early or late, and two runs with the same VBL-timed inputs reached different places. So every in-game input is written at the main-loop top `$5A41A` of a numbered game frame (`$7180`), before that frame reads it. Only the Enter that starts the game is VBL-timed. With that, the route's pose is the same in every replay (see [Reproduction](#reproduction)).

**Choosing the inputs.** A planner on the lab machine chose each input by replaying the whole route from a cold boot and reading the pose at each loop top: walk until a coordinate is reached, or try several stick-hold lengths and keep the one whose settled yaw is nearest a bearing. It never wrote anything but the two mailboxes. Its reads are method, not evidence. The evidence is the resulting input list, replayed open-loop.

## The route

From a cold boot, 34 frame-keyed inputs after Enter at VBL 5204 ([ledger](../../research/mercenary-iii-st/eris-body-landing-evidence.json), `route`):

1. **Take KEY181.** Back up to the prison's rear wall (eye Z 70,290,288, frame 75) and Take: KEY181's held byte `$66F2` goes from `$04` to `$84`.
2. **Round the prison to EAGLE3.** Out of the front, then three left turns of 256 and three walks, to eye X 165,773,321. Board at frame 390: the eye snaps to `[165773187, 63, 70290566]`, yaw 700, selector 0, craft slot 3. This is the same aboard pose R3 reached ([R3](mercenary-iii-object-interaction-r3.md)).
3. **Take off and leave METIS.** Throttle 4 (`$05`), two frames of stick back, then Escape (`$01`) once airborne: selector 2 and Body `$FFFF` at frame 491, as in [EAGLE flight](mercenary-iii-eagle-flight.md#original-input-continuations).
4. **Fly to Eris.** Brake (Space, `$39`) 70 frames out, far from METIS, so the arrival scan does not take the craft straight back to it; aim, throttle 9 (`$0A`) to 58,551 units from Eris's centre, brake; aim, throttle 9 to 7,990, brake; aim, throttle 7 (`$08`). The Body Landing comes at frame 1,043.

Two observations about the space flight, from these runs:

- **Under throttle the Eagle moves along −(sin θ, cos θ)**, θ = 2π·yaw/1024, in System X and Z. Escape's launch carried it the other way.
- **Braking near METIS lands on METIS.** An earlier attempt braked before leaving METIS's range; when the 50-scan hold ran out, the scan landed the Eagle back on METIS (Body 60). Leaving needs distance before the hold expires.

## The manual Body Landing

The evidence run replays the route with read-only breakpoints at the landing's sites, saving RAM at each (`runs/land-evidence/`). The static sites and their Damocles counterparts are from the [comparison below](#same-as-damocles-on-the-landing-path).

| Site                         | What the capture shows                                                                                                                                                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$5A15E` landing entry       | Selector 2, Body `$FFFF`; nearest `$6FB2` = `$2C` (Eris); range float `$000A17F8`; arrival flag `$70BE` = −1, landing hold `$71A2` = 0; System position (238,813, 93, 719,032); Eris rotation `$5786` = `$001D727C`; playback `$70A2` = 0; tick 6,012 |
| `$4EF3C` rotation guard      | Longitude in d0 = 144 (`$90`); `$70A2` = 0, so the subtraction runs                                                                                                                                                                           |
| `$5A178` after the point     | Longitude 144, latitude 243; X = `$01CC0000`, Z = `$FF980000` before masking; Y = `$1800000`                                                                                                                                                  |
| `$5A1E6` after the pose copy | Body selector `$715C` = 44; space position reset to (240,000, 64, 720,000)                                                                                                                                                                    |
| `$5A208` encounter block     | `$6FF48` = 0, `$7271` = 0                                                                                                                                                                                                                     |
| `$5A246` after the block     | Byte-identical with the `$5A208` capture: the block wrote nothing                                                                                                                                                                             |
| Frame 1,043 loop top         | Aboard (selector 0), Body 44, Y `$1800000`, X `$01CC0000`, Z `$0F980000`, contact 0, yaw 683 and throttle kept; KEY181 still held; group 18 bound                                                                                             |

**The point.** R is the high word of Eris's accumulator, `$1D` = 29. X cell = 4·(144 − 29) mod 4096 = 460 = `$1CC`; Z cell = 8·(243 − 256) mod 4096 = 3,992 = `$F98`. Both match the capture. This is the formula Damocles's landing uses ([ADR 0052](../adr/0052-land-a-damocles-craft-at-the-recovered-landing-point.md)), with the same rotation subtraction.

**The shared code agrees.** `landingPoint(content.arithmetic, {x: 238813, y: 93, z: 719032}, Eris, 0x1D727C)` from `web/src/craft/space.ts`, with Eris from `payload/dion/tourcraft/` (centre (240,000, 0, 720,000), `encodedSize` `$1212C0`), returns longitude 144, latitude 243, terminator `$234` and X/Z `$01CC0000`/`$0F980000`. The live terminator `$7052` is also `$234`. Dion's `tourcraftFlight.ts` passes the Body's rotation for `pilot === 'eagle'` and 0 for the TOURCRAFT, which matches the `$70A2` guard.

**A Dion timing question, not settled here.** From reading the code, Dion lands one frame after the arrival is raised, so it would read the rotation about 11 ticks late, which moves X by 4 cells in roughly 5% of Eris landings. In this landing the accumulator's high word is the same 11 or 3 ticks later, so this run can neither show nor rule it out.

### Same as Damocles on the landing path

| Mechanism                                               | Damocles         | Mercenary III    | Comparison                                                                                                                                                                                                     |
| ------------------------------------------------------- | ---------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Range and nearest-Body scan                             | `$52DB0..$52FBC` | `$53D32..$53F3C` | **Differs** in one place: Mercenary III measures range on the unrotated Body−craft offset and rotates only for drawing; Damocles rotates first. 121 identical, 24 address-only, 4 differ, 5 each side unpaired |
| Landing hold and test                                   | `$52FBC..$52FF0` | `$53F3C..$53F70` | Same: 6 identical, 7 address-only                                                                                                                                                                              |
| Landing dispatch, same frame                            | `$59920..$59930` | `$5A8E0..$5A8F0` | Same: 4 address-only                                                                                                                                                                                           |
| Landing and Body Entry from space                       | `$59268..$5935A` | `$5A15E..$5A27C` | 12 identical, 36 address-only, 0 differ. Damocles-only: its Script landing trigger. Mercenary III-only: the service publisher call `$51834` and the encounter-request block `$5A208..$5A242`                   |
| Landing point                                           | `$4E936..$4EA02` | `$4EF02..$4EFD6` | 45 identical, 13 address-only, 0 differ. Mercenary III-only: `$4EF3C tst.w $70A2; bne` around the rotation subtraction                                                                                         |
| Terminator, `atan2`, octant words                       | `$4EA02..$4EB02` | `$4EFD6..$4F0D6` | Same; the octant words are byte-identical                                                                                                                                                                      |
| Body bind                                               | `$56464..$56516` | `$5751A..$575D2` | 40 identical, 12 address-only; Mercenary III also runs `$51BEE`, which repopulates resident slots 16 and up from the group's list                                                                              |
| Group load, cell select, support search, rotation clock |                  |                  | Same (address-only)                                                                                                                                                                                            |

Damocles subtracts the rotation unconditionally (`$4E970`). The support search refuses any Y whose high word is not zero, so in both Titles the craft stays aboard high above the point, still moving.

## Body Entry on Eris

Decoded statically from both images and confirmed by the `$5A246` capture:

| Field                                   | Live value                                      | Against Damocles                                                                                                                                             |
| --------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Selected long `$6FAA`                   | `$78DE`                                         | Address-only: a pointer relocated by `$872`; the 16 bytes it points at are identical                                                                         |
| Colour `$7326`, ground `$70B0`          | `$003`, `$0030`                                 | The sea-colour table is byte-identical (`$54D0`/`$60C0`); the reader `$5A18A` is Damocles's `$0592AC` with other operands                                    |
| Sky night `$6FD8`, day `$6FD6`          | `$0001`, `$0357`                                | Identical                                                                                                                                                    |
| Environment `$6FDA..$6FDD`              | 255, 24, 23, 36                                 | Identical (Dion's payload holds the same `flags`)                                                                                                            |
| Island list `$70AC`; MIDAS flag `$70C0` | `$63170`; 0                                     | Identical records                                                                                                                                            |
| Island bound                            | descriptor `$63170`, centre (64, 128), group 18 | Capital City's                                                                                                                                               |
| Body centre                             | (240,000, 720,000)                              | **Differs**: the System layouts differ (Damocles's Eris is at (−630,000, 390,000)). 29 of 32 X centres and 28 Z centres differ; the table format is the same |

**Encounter request.** The block `$5A208..$5A242` writes a request only for selectors `$64`, `$68`, `$54` and `$50`; Eris's is `$2C`, and `$511A8` has already cleared `$6FF48` in the same entry. Live: `$6FF48` and `$7271` are 0 at both ends of the block and the RAM is unchanged across it. Damocles also leaves the encounter disarmed on Eris, by different code. Script `$88` can raise one later; see [Residents](#residents).

## Workspace captures

Eris is five groups, placed by the island list at `$63170`. Their original builder results come from the census run the Catalogue pins, `restricted/mercenary-iii-647/runs/location-census-334983y7/all-groups/`, in the form METIS's and TOLOSA's `workspaceSourcePins` take ([TOURCRAFT promotion](mercenary-iii-tourcraft-promotion.md)). Each passes `census_locations.read_workspace`, and the `$4CF0` hashes agree with the second census run.

| Group | Island       | Origin (Body cells) | Cells | RAM SHA-256                                                        | `$4CF0..$50F0` SHA-256                                             |
| ----: | ------------ | ------------------- | ----: | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
|    18 | CAPITAL CITY | 64, 128             |    98 | `b6e03236ab57beb42920be293af202385983919377026a37f3cd6534d3067392` | `841ab80047164c202016b84b2a4e8cdce8aa7908c60ef4212955a83546d817b8` |
|    16 | SNOW ISLAND  | 32, 1056            |    23 | `36c8a805b7a828e7583fbe3bb68ec4f63e2ac8cb42db71e74743e6311887366e` | `37e4416929302167a7522705a76c6ac6c76bd67ae1497f6a242619b3228a2ddb` |
|    17 | VELOS CITY   | 1536, 768           |    24 | `2878158d99418f3007cc07075d8ca4d6929b4b7ac888521619e572341760e7b2` | `1eb66156257e826d06a77e657c0fdb5de74804f6ff4ac110d88a2202d134ebb2` |
|    20 | BARE ISLAND  | 3072, 512           |    30 | `e6f64ad3148d5f629980d7feb670474baa02bff418895c0cf42e27dad57595b1` | `cc8a746a1f7f2b7e0e3aafb77352b6f7c932ee4ce4ec85045ce72c4373f314a2` |
|    21 | KEY WEST     | 2560, 3584          |    46 | `e6503df10716306413ca98a4756991d1af536cf6167fde2820509861fa0668bd` | `00f502f963ef4f1dc761740b3d21bb26625ba32735d1c1c5883b75186396ad31` |

**The format is Damocles's.** One decoder rebuilds all five Mercenary III builder results exactly, all 256 cells each, and rebuilds Damocles's live Capital City workspace exactly. So under ADR 0097 the export may use Damocles's island, coastline and group decoders.

**What the export can take from Damocles, and what it cannot:**

| Content                                                                   | From Damocles?                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Island records, coastlines, extents, land colours, the sea colour `$0003` | **Yes**, byte-identical: the whole 31-Body island table (`$63002..$632F4`, Damocles `+$102`), Eris's five records (`$63170..$631A4`) and the coast lists and draw streams. Only the provenance changes                            |
| Ground colours and selectors, area names                                  | Yes, identical                                                                                                                                                                                                                    |
| Cell placements                                                           | **No.** In Capital City 55 of 98 cells match; 22 exist only in Mercenary III (E.T.A. HOUSE among them), 7 hold a different structure, and the rest differ in key, offset or slot record. Take them from the builder results above |
| Road networks                                                             | **No** for Capital City, Velos City, Bare Island and Key West; **yes** for Snow Island, whose extent stream is identical                                                                                                          |
| Place labels                                                              | **No**; they differ on every island (Capital City has 22 against Damocles's 11)                                                                                                                                                   |
| Door-key bytes                                                            | **No.** Mercenary III keys many Eris cells that Damocles leaves at `$00`                                                                                                                                                          |
| Structure geometry                                                        | Per slot: 207 of 282 slot records are identical, including every lift structure used below. Slots 21, 24, 26, 42, 43, 44, 119, 120, 121 and 251 differ                                                                            |

The working notes, with each differing cell, are under `restricted/mercenary-iii-1065/notes/`.

## Residents

Damocles places 72 residents on Eris and Mercenary III 66, and almost none line up by slot, name or place: A TO Z COMPUTER is Damocles slot 56 at ERIS POST OFFICE HQ, but Mercenary III slot 46 at E.T.A. HOUSE Floor 9. So the residents come from Mercenary III's own census ([object locations](../dion-object-locations.md)), and what is compared with Damocles is the code that reads them. Readers were found by a sweep of every operand into the resident arrays (`$581C`, `$5C1C`, `$601C`, `$641C`, `$681C`, `$6C1C`) in both images, by the head-card table `$4D6EA`, and by walking all 192 Benson scripts (2,239 instructions) with the lab's `m3lab.scripts` decoder.

**Readers every resident has.** The residence builders (`$53C2A..$53D32`, Damocles `$52C9C..$52DAA`), the workspace draw marks (`$5B394..`, Damocles `$5A410..`), Body destruction and detonation reach (`$4CD10..$4CEA0`, Damocles `$4C980..$4CB0E`) and VOID parking are Damocles's code at other addresses. Mercenary III adds a cell remap to the draw marks and a resident detonation from a mover (`$4CF6E`).

**Scripts touch three Eris residents.** Script `$71` (INSTANT ARCHITECTS, Floor 9) tests 126 and 213; election script `$77` sets the held bit of DOOR KEY A 34. None of the 66 is in the pickup-response table `$555EE` (216, 218 and 127 only); Damocles's two Eris entries there (181, 151) are not carried over.

**An encounter on Eris comes from script `$88`, not Body Entry.** It writes `$6FF48 = $FFD7` ("NEWSFLASH - AIR TRAFFIC CONTROL ALERT!…"). The Eris location-trigger tables start it from Capital City surface cells `$A9`, `$C9` and `$3C`, from ERIS POWER GENERATION (`$5E`), and from Bare Island cells `$36` and `$46`. That request feeds the hostile launch, which the disguise (153) suppresses, and the hit, which the shield (193) absorbs. This answers #1064's first fog item for Body Entry; the script path is static only.

### The 66 residents

State is Association A byte 2: bit 4 fixed, bit 5 heavy. "Generic" means only the readers every resident has.

| Slot | Name             | Place / Floor                           | Readers beyond Take and Drop                                                                                                       | Against Damocles                                        |
| ---: | ---------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
|    5 | TWIN TURBO       | Capital City, surface                   | Vehicle key gate `$55474..$554F6`: needs KEY - TWIN TURBO 183 held                                                                 | Differs                                                 |
|    7 | BROOMSTICK       | Capital City, MARGARET'S RETREAT / 0    | Vehicle key gate: its key byte is 185 WOMAN RECEPTION, fixed and never held, so B gives message 3; its model is not a craft header | Differs                                                 |
|   11 | NULL             | Capital City, BUS STATION / 0           | Generic                                                                                                                            | Address-only                                            |
|   28 | WOMAN SEATED     | Capital City, WILMOT AD AGENCY / 1      | Generic                                                                                                                            | Address-only                                            |
|   29 | COFFEE TABLE     | Capital City, WILMOT AD AGENCY / 1      | Generic                                                                                                                            | Address-only                                            |
|   34 | DOOR KEY A       | Capital City, MARGARET'S RETREAT / 0    | Door-key test `$5BA24..$5BA8E`; script `$77` sets its held bit on the election result                                              | Door key address-only; script op differs                |
|   37 | DOOR KEY A       | Capital City, INSTANT ARCHITECTS / 8    | Door-key test `$5BA24..$5BA8E`                                                                                                     | Address-only                                            |
|   41 | RED BEACON LOCTR | Capital City, PLAYTESTER STORES / 10    | Lamp `$543DE..$5441E`: held, the RED lamp (4) blinks                                                                               | Differs                                                 |
|   44 | ARMCHAIR         | Velos City, ERIS TELEVISION / 9         | Generic                                                                                                                            | Address-only                                            |
|   46 | A TO Z COMPUTER  | Capital City, E.T.A. HOUSE / 9          | Head card `$4D63C..$4D6EA` (row `$4D7DA`, category 5); display `$4DF46..$4DFB6`; redraw on a cell change `$55FCA..$55FE4`          | Differs                                                 |
|   47 | SIGHTS           | Capital City, PLAYTESTER STORES / 10    | Panel overlay `$5281C..$5285E`                                                                                                     | Address-only, plus a playback guard                     |
|   63 | STOOL            | Bare Island, GUM STORE DRAPERY / 0      | Generic                                                                                                                            | Address-only                                            |
|   66 | TRANSPORTER      | Capital City, E.T.A. HOUSE / 1          | Transporter ring `$5A01A..$5A15E`, digit gate `$5684C..`: ring digit 2                                                             | Address-only ([#1006](mercenary-iii-transporter.md))    |
|   73 | TRANSPORTER      | Velos City, surface                     | Transporter ring: digit 9                                                                                                          | Address-only                                            |
|   77 | EXPLOSIVE        | Capital City, MINERAL TRADING / 0       | Generic; no code names slot 77                                                                                                     | Address-only                                            |
|   82 | SIDEBOARD        | Velos City, THE BIRT RESIDENCE / 0      | Generic                                                                                                                            | Address-only                                            |
|   84 | BOOKCASE         | Capital City, CATALOGUE STORES / 0      | Generic                                                                                                                            | Address-only                                            |
|   88 | HINT BOOK        | Capital City, CATALOGUE STORES / 0      | Head card, row `$4D722`, document                                                                                                  | Differs                                                 |
|  107 | MAN              | Capital City, INSTANT ARCHITECTS / 9    | Head card, row `$4D742`, document                                                                                                  | Differs                                                 |
|  110 | BALLOT BOX       | Capital City, ERIS POST OFFICE HQ / 1   | Generic                                                                                                                            | Address-only                                            |
|  116 | CHAIR            | Velos City, CHECKLAND RETREAT / 0       | Generic                                                                                                                            | Address-only                                            |
|  117 | MAN              | Capital City, MINERAL TRADING / 0       | Generic                                                                                                                            | Address-only                                            |
|  119 | BOOK             | Velos City, WRITERS GUILD / 4           | Head card, row `$4D6FA`, document                                                                                                  | Differs                                                 |
|  125 | STANDARD LAMP    | Velos City, CHECKLAND RETREAT / 0       | Generic                                                                                                                            | Address-only                                            |
|  126 | RED TAPE         | Bare Island, GUM STORE DRAPERY / 0      | Script `$71` (held test); INSTANT PRISON builder `$515CC..$516AC` bypasses the planning checks while it is held                    | Script op differs; builder Mercenary III only           |
|  128 | MAGICIAN'S KIT   | Velos City, THE BENSON HOUSE / 0        | Generic                                                                                                                            | Address-only                                            |
|  130 | WIG              | Velos City, THE WENDY HOUSE / 0         | Generic                                                                                                                            | Address-only                                            |
|  133 | CROSSBOW         | Key West, NEWTON LTD RESEARCH / 10      | Generic                                                                                                                            | Address-only                                            |
|  134 | NEWS-STAND       | Key West, WAPPING WEST AREA / 0         | Head card, row `$4D74A`, document                                                                                                  | Differs                                                 |
|  136 | TRAGEDY MASK     | Velos City, surface                     | Generic                                                                                                                            | Address-only                                            |
|  137 | COMEDY MASK      | Velos City, surface                     | Generic                                                                                                                            | Address-only                                            |
|  139 | LETTER RACK      | Capital City, MARGARET'S RETREAT / 0    | Head card, row `$4D70A`, document                                                                                                  | Differs                                                 |
|  141 | FAX              | Key West, LAWSON BANK / 0               | Head card, row `$4D76A`, document                                                                                                  | Differs                                                 |
|  143 | CLIPBOARD        | Bare Island, HANTZEN ADMIN / 9          | Head card, row `$4D7C2`, document                                                                                                  | Differs                                                 |
|  144 | FLIGHT SCHEDULE  | Capital City, CAPITAL SPACEPORT / 0     | Head card, row `$4D78A`, document                                                                                                  | Differs                                                 |
|  145 | TIMED DETONATOR  | Capital City, ERIS POWER GENERATION / 0 | Head card, row `$4D7CA`, category 3                                                                                                | Differs                                                 |
|  152 | CRAFT MODEL      | Capital City, INSTANT ARCHITECTS / 1    | Generic                                                                                                                            | Address-only                                            |
|  153 | DISGUISE         | Velos City, THEATRICAL COSTUMIER / 0    | Hostile launch `$52448..$524B8`: held, no launch                                                                                   | Differs (Damocles has no disguise test)                 |
|  154 | PRISM            | Bare Island, HANTZEN LABORATORY / 1     | Generic                                                                                                                            | Address-only                                            |
|  157 | POWERGLOVE       | Snow Island, 03-04 / 0                  | Take `$5539E`: held, heavy objects can be taken (not fixed ones)                                                                   | Address-only (Damocles slot 157 is ANTIGRAV, same code) |
|  162 | BALLOT PAPER     | Capital City, ERIS POST OFFICE HQ / 1   | Head card, refused unless flag 9 or 10; message-end hook `$55AD8..$55B00` starts vote script 2 or 3                                | Head card differs; hook Mercenary III only              |
|  163 | DUSTBIN          | Key West, WAPPING EAST AREA / 0         | Generic                                                                                                                            | Address-only                                            |
|  171 | TABLE            | Capital City, MARGARET'S RETREAT / 0    | Generic                                                                                                                            | Address-only                                            |
|  183 | KEY - TWIN TURBO | Capital City, BARGAIN TRADERS / 0       | Vehicle key gate: the key for craft 5                                                                                              | Differs                                                 |
|  185 | WOMAN RECEPTION  | Capital City, LAWSON BANK HQ / 0        | Vehicle key gate: the key byte for slot 7                                                                                          | Differs                                                 |
|  193 | SHIELD           | Capital City, PLAYTESTER STORES / 10    | Hit `$524B8..$52546`: held with `$6ECA` (5 at the start) non-zero, a hit costs one shield and shows message `$34`                  | Differs (Damocles has no shield)                        |
|  194 | TABLE            | Capital City, EXCHEQUER DISTRICT A / 4  | Generic                                                                                                                            | Address-only                                            |
|  199 | WOMAN RECEPTION  | Key West, LAWSON BANK / 0               | Generic                                                                                                                            | Address-only                                            |
|  200 | RECEPTIONIST     | Key West, NEWS INTER GALACTIC / 0       | Generic                                                                                                                            | Address-only                                            |
|  201 | WOMAN RECEPTION  | Key West, FUTURE PUBLISHING / 1         | Generic                                                                                                                            | Address-only                                            |
|  202 | WOMAN RECEPTION  | Velos City, ERIS TELEVISION / 9         | Generic                                                                                                                            | Address-only                                            |
|  203 | MAN RECEPTION    | Key West, EUROPRESS PUBLISHING / 0      | Generic                                                                                                                            | Address-only                                            |
|  206 | WOMAN            | Capital City, EXCHEQUER DISTRICT A / 4  | Generic                                                                                                                            | Address-only                                            |
|  210 | POLLING CLERK 2  | Capital City, ERIS POST OFFICE HQ / 1   | Generic                                                                                                                            | Address-only                                            |
|  211 | WOMAN SEATED     | Velos City, EKMPV AD AGENCY / 1         | Generic                                                                                                                            | Address-only                                            |
|  213 | INSTANT PRISON   | Capital City, INSTANT ARCHITECTS / 9    | Script `$71` (held tests); drop hook `$5591E` sets `$6EDE`; the builder reads its position and clears its residence when done      | Script op differs; hook and builder Mercenary III only  |
|  221 | TABLE            | Capital City, CAPITAL SPACEPORT / 0     | Generic                                                                                                                            | Address-only                                            |
|  223 | TABLE            | Capital City, INSTANT ARCHITECTS / 9    | Generic                                                                                                                            | Address-only                                            |
|  227 | TABLE            | Velos City, WRITERS GUILD / 4           | Generic                                                                                                                            | Address-only                                            |
|  228 | TABLE            | Key West, LAWSON BANK / 0               | Generic                                                                                                                            | Address-only                                            |
|  231 | CHAIR            | Capital City, CATALOGUE STORES / 0      | Generic                                                                                                                            | Address-only                                            |
|  233 | COFFEE TABLE     | Key West, NEWS INTER GALACTIC / 0       | Generic                                                                                                                            | Address-only                                            |
|  234 | COFFEE TABLE     | Velos City, EKMPV AD AGENCY / 1         | Generic                                                                                                                            | Address-only                                            |
|  235 | COFFEE TABLE     | Capital City, INSTANT ARCHITECTS / 1    | Generic                                                                                                                            | Address-only                                            |
|  239 | MANAGERS CHAIR   | Bare Island, HANTZEN ADMIN / 9          | Generic                                                                                                                            | Address-only                                            |
|  241 | PROCESSORS DESK  | Bare Island, HANTZEN ADMIN / 9          | Generic                                                                                                                            | Address-only                                            |

**DOOR KEY A 34 and 37 open no Eris door.** A door's key base is `$1D` + (cell byte & `$FE`)/2 only when that byte is 2..`$1E`; no Eris cell has one, so each key belongs to a door on another Body, as KEY 38 belongs to METIS's prison.

**POWERGLOVE on Eris** lets the player take TRANSPORTERs 66 and 73 and TWIN TURBO 5, all heavy. Every person on Eris is fixed, so the walkthrough's "some people" are elsewhere.

**The RED BEACON LOCATOR** lights RED BEACONs 178 (DION) and 179 (DAMOCLES); Mercenary III has none on Eris, where Damocles's RED BEACON 178 stands.

### Reader routines against Damocles

| Routine                                      | Mercenary III                                | Damocles         | Identical / address-only / M only / D only / differ | Class                                                                          |
| -------------------------------------------- | -------------------------------------------- | ---------------- | --------------------------------------------------- | ------------------------------------------------------------------------------ |
| Lamp `$8003`                                 | `$543DE..$5441E`                             | `$534B0..$534FE` | 8 / 9 / 0 / 3 / 4                                   | Differs: Damocles selects by model word                                        |
| SIGHTS panel                                 | `$5281C..$5285E`                             | `$51902..$5193E` | 14 / 2 / 2 / 1 / 0                                  | Address-only, plus a playback guard                                            |
| Take, with the handling bypass               | `$55364..$55458`                             | `$541F0..$542E0` | 29 / 38 / 1 / 0 / 0                                 | Address-only                                                                   |
| Vehicle key gate                             | `$55458..$554F6`                             | `$542E0..$54374` | 8 / 22 / 4 / 2 / 16                                 | Differs                                                                        |
| Hostile launch and hit                       | `$52448..$52562`                             | `$50D80..$50E72` | 4 / 28 / 10 / 10 / 28                               | Differs: no disguise or shield in Damocles, one missile slot, launches on foot |
| Door-key held test                           | `$5BA24..$5BA8E`                             | `$5AA30..$5AAA0` | 17 / 13 / 0 / 0 / 2                                 | Address-only                                                                   |
| Pickup-response lookup                       | `$555D4..$555EE`                             | `$543D2..$543EC` | 8 / 2 / 0 / 0 / 0                                   | Address-only; the tables differ                                                |
| Head-card open                               | `$4D63C..$4D6EA`                             | `$4D21E..$4D2C4` | 14 / 18 / 10 / 0 / 13                               | Differs                                                                        |
| A TO Z display                               | `$4DF46..$4DFB6`                             | `$4DA06..$4DA76` | 12 / 6 / 5 / 9 / 0                                  | Differs: a second line from `$759A` where Damocles prints a number             |
| A TO Z redraw caller                         | `$55FCA..$55FE4`                             | `$54C6E..$54C90` | 2 / 4 / 0 / 4 / 1                                   | Differs: tests the head object, not panel mode 5                               |
| Surface location trigger                     | `$55FE4..$5600C`                             | `$54C88..$54CB0` | 11 / 3 / 0 / 0 / 0                                  | Address-only                                                                   |
| Indoor location trigger                      | `$5B6BE..$5B716`                             | `$5A6EC..$5A748` | 13 / 9 / 1 / 5 / 5                                  | Differs in the start path                                                      |
| Script op held (`$0C`)                       | `$52C20..$52C3A`                             | `$51A8A..$51AA6` | 4 / 3 / 0 / 0 / 2                                   | Differs: operand against register                                              |
| Script op bit (`$20`)                        | `$52EF2..$52F14`                             | `$51CB6..$51CF8` | 5 / 1 / 0 / 9 / 8                                   | Differs                                                                        |
| INSTANT PRISON hook and builder; ballot hook | `$5591E`, `$515CC..$516AC`; `$55AD8..$55B00` | —                | —                                                   | Mercenary III only                                                             |

## Lifts

The lift code is Damocles's ([mercenary-iii-lift.md](mercenary-iii-lift.md), [ADR 0079](../adr/0079-share-the-lift-across-damocles-and-mercenary-iii.md)), and both structures' Floor Tables are identical with Damocles's. Each ride was made live the way [#835](mercenary-iii-lift.md) rode METIS's lift: a cold boot, Enter at 6000, the player stood in the building's hall through the game's object-destination path (`scene.pose_pokes`) at VBL 6500, then the stick held forward from 6600 to 7000 to walk through the doorway into the car, then Floor keys at the mailbox. A pose placed straight into the car leaves the doorway word `$717E` at 0, and the ride waits for a door that never shuts, so the walk in is needed. Captures are loop tops; hashes are in the ledger's `lifts`.

|                       | E.T.A. HOUSE, Capital City 08-03                                                                                                                    | PLAYTESTER STORES, Capital City 09-02                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Cell entry            | slot 155, key `$00`, offset (−30, 7). **Mercenary III only**: Damocles has nothing at 08-03, though slot 155's record and Floor Table are identical | slot 103, key `$00`, no offset. **Same as Damocles**, cell and structure              |
| Hall pose, facing     | local (−160, 400), heading 512 (walking +Z)                                                                                                         | local (0, 700), heading 0 (walking −Z)                                                |
| In the car (VBL 6900) | Floor 0, label G, eye Y 63, region flags `$A000`, doorway `$254`, Floor Table `$19ED0`                                                              | the same, Floor Table `$184A6`                                                        |
| Key                   | `9` at 7000                                                                                                                                         | `0` at 7000                                                                           |
| At the Floor               | Floor 9, committed Floor `$7138` = 9, label 9, eye Y 1413 (9 × 150 + 63), region flags `$A000`                                                      | Floor 10, committed 10, label B, eye Y 1163 (10 × 110 + 63), region flags **`$2001`** |
| Refused               | `0` at 11500: still Floor 9                                                                                                                         | `1` at 9500: still Floor 10                                                           |
| Back                  | `G` at 12000: Floor 0, label G, Y 63                                                                                                                | `G` at 10000: Floor 0, label G, Y 63                                                  |

Both match the static prediction. The PLAYTESTER STORES Floor 10 car is the one region in these rides whose flags are `$2001` rather than `$A000`: bit 13 is set, so the lift keys still work there.

The car's view faces a wall in both rides, so the captures do not show the A TO Z COMPUTER (46) on Floor 9, or the RED BEACON LOCATOR (41), SIGHTS (47) and SHIELD (193) on Floor 10. The census stores 46 at local Y 1,350 (9 × 150) and the Floor 10 objects at Y 1,100 (10 × 110), which is what the resident Floor match `$53C66` compares with the committed Floor.

## Reproduction

The route was replayed open-loop twice more from a cold boot ([ledger](../../research/mercenary-iii-st/eris-body-landing-evidence.json), `reproduction`).

- **The course reproduces.** In all three runs the craft is at the same pose one frame before the landing and lands at the same cell, `$1CC`, `$F98`.
- **One repeat is byte-identical** with the evidence run over `$1000..$7FF00`, apart from two bytes (`$3ADB`, `$4145`) that differ in every pair of boots.
- **The other ran one logical tick behind** (6,012 against 6,013 at the landing). Its tick counter, the Body Rotation accumulators and their neighbours differ (445 bytes); the pose does not. R's high word is `$1D` in both, so the landing point is the same. A landing within a tick of R's change could differ, which is the limit of input written at frame tops when the host seeds the clock.

To check the ledger against the captures: `python3 research/mercenary-iii-st/scripts/eris-body-landing-evidence.py --check`.

## Left open

1. **The disguise and shield on Eris (153, 193).** Script `$88`'s request, the launch the disguise suppresses and the hit the shield absorbs are static only. A witness needs the player aboard a craft over one of the six cells, with and without 153 held, breaking at `$55FEA`, `$523E8` and `$52458`; with 193 held, `$6ECA` should go from 5 to 4 and message `$34` show. Whether the surface trigger, which fires at Y = 0, can fire while aboard is itself to be observed.
2. **What the A TO Z COMPUTER shows on Eris** (the `$7108` label and the `$759A` line).
3. **The objects on the two Floors**, seen from inside the rooms rather than the car.
4. **Dion's landing one frame late** (above): a landing within a tick of R's change would show it.
5. **What reads EXPLOSIVE 77** (Chapter 5). No code names the slot.
6. **Whether Damocles's slot records 74 and 135 are truly identical**; they look so but were not proved.

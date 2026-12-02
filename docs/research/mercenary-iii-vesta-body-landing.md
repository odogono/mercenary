# Mercenary III: the manual Body Landing on VESTA and the election registration

Research for [#1084](https://github.com/odogono/mercenary/issues/1084), part of [#1083](https://github.com/odogono/mercenary/issues/1083), 2026-12-01. It answers:

- what the original does when the Eagle flies on from ERIS to VESTA (Body offset 56, `body-14`) under manual flight;
- what VESTA's content needs for the export to admit it;
- what Chapter 3's receptionist asks for, and what doing it sets.

It continues [#1065's ERIS landing](mercenary-iii-eris-body-landing.md) with the same probe and method. Each fact is stated against Damocles's VESTA where Damocles has one ([ADR 0097](../adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md)). Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots and the probe stay Restricted Material under `restricted/mercenary-iii-1084/`. The tracked [ledger](../../research/mercenary-iii-st/vesta-body-landing-evidence.json) holds the route's inputs, the capture hashes and the decoded numbers. [Its observer](../../research/mercenary-iii-st/scripts/vesta-body-landing-evidence.py) regenerates and checks it from those captures without running Hatari.

## Outcome

- **The route.** Five frame-keyed inputs after #1065's landing on ERIS take the Eagle off ERIS, through space and down on VESTA at frame 1,247, replayed open-loop from a cold boot. Two more replays match the evidence run with no differing game byte.
- **The landing is ERIS's mechanism.** The same landing entry, rotation subtraction and point formula apply, with VESTA's own accumulator at `$5792`. VESTA turns 12,662 a tick against ERIS's 321.
- **Dion's fixed cadence lands far from the original on VESTA.** Every frame-counted value matches, but Dion reaches the landing 2,168 ticks later. On VESTA that moves the landing 1,676 cells of X, against ERIS's 48 ([below](#the-spin-and-dions-cadence)).
- **Body Entry raises no encounter on VESTA.** Script `$87` raises one from two surface cells until flag `$16` is set.
- **Politburo City is the only island.** Its group stream has the same format as Damocles's group `$05`, and 13 of Mercenary III's 22 placed cells match Damocles's 19.
- **The receptionist's instruction, witnessed live.** It is to pick up and use the CANDIDATE'S LOG. Using it means:
  1. Open it.
  2. Type a name.
  3. Press Return.

  That sets script flag 10 and starts registration script `$0F`, whose news names the player as a candidate.

## Baseline and method

As [#1065](mercenary-iii-eris-body-landing.md#baseline-and-method):

- the same program, TOS and Hatari 2.6.1 Homebrew build, the #835 deviation;
- every route input written to the key mailbox `$56726` or stick copy `$7056` at the main-loop top `$5A41A` of a numbered game frame `$7180`.

The route was planned in two steps:

1. **Planned in Dion.** Dion replays #1065's route frame for frame ([#1076](https://github.com/odogono/mercenary/issues/1076)), so the ERIS-to-VESTA leg was first planned in Dion's session.
2. **Confirmed in the original.** The leg was then run open-loop in the original. The original reached the same stop point, (238,082, 63, 718,905), and needed no correction.

The registration uses VBL-timed inputs, as the Catalogue's interior scenes and #1065's lift rides do. The player is stood at the CANDIDATE'S LOG through the game's own object-destination path (`m3lab.interior_scenes.destination_commands`), which binds the log's group, cell and Floor. Everything after that is ordinary keys.

## The route

From #1065's landing on ERIS (frame 1,043), these inputs ([ledger](../../research/mercenary-iii-st/vesta-body-landing-evidence.json), `route`):

|       Frame | Input              | Effect                                                       |
| ----------: | ------------------ | ------------------------------------------------------------ |
|       1,044 | Escape (`$01`)     | The Eagle climbs; selector 2 and Body `$FFFF` by frame 1,070 |
|       1,070 | Space (`$39`)      | Brake. The craft stops at (238,082, 63, 718,905)             |
| 1,120–1,136 | stick left         | Yaw 683 → 440, against a bearing to VESTA of 444             |
|       1,176 | throttle 7 (`$08`) | The Body Landing on VESTA comes at frame 1,247               |

Two notes on this leg:

- **Timing the brake.** In the Dion planning runs, braking before the craft reaches space cancelled the climb, and the craft stayed on ERIS. Braking much later left LUCAN (offset 64) the nearest Body.
- **The capture radius.** The arrival scan takes the nearest Body once its range float's high word is 8 below the Body's size word, as Dion's port of the scan in `tourcraftFlight.ts` reads it. For VESTA (size word 16) that is within about 512 units of its centre, and for ERIS (18) about 2,048. VESTA is 2,400 units from ERIS, so the two circles overlap on the side between them. This route comes in from the south-east, keeping clear of ERIS's circle. The brake point (238,082, 718,905) is 2,208 units from ERIS's centre and 1,196 from VESTA's. The landing entry (237,767, 719,525) is 2,283 from ERIS and 504 from VESTA: east of VESTA, toward ERIS, but nearer VESTA. Its range float is `$00081FB6`, 8 below VESTA's size.

## The manual Body Landing

The evidence run sets read-only breakpoints at #1065's sites. Each is the same code on VESTA:

| Site                      | What the capture shows                                                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$5A15E` landing entry    | Selector 2, Body `$FFFF`; nearest `$38` (VESTA); System position (237,767, 63, 719,525); VESTA rotation `$5792` = `$05634DA2`; playback 0; tick 7,139 |
| `$4EF3C` rotation guard   | d0 = 969, the longitude `$5A178` stores; playback 0, so the subtraction runs                                                                          |
| `$5A178` after the point  | Longitude 969, latitude 227                                                                                                                           |
| `$5A246` after Body Entry | Body 56, selector 0, group 5 (Politburo City); space position reset to VESTA's centre (237,600, 64, 720,000)                                          |
| Frame 1,247 loop top      | Aboard, Body 56, eye X `$09980000`, Y `$1800000`, Z `$0F180000`; KEY181 still held                                                                    |

**The hold and the first frames.** The 50-scan arrival hold set on leaving ERIS had already run out: it is 0 at every traced loop top from frame 1,207 to the landing. From frame 1,248 the Eagle flies on at yaw 434, its speed rising from `$000218FA` to `$000F18FC` by frame 1,251. It loses height slowly, with no ground contact through frame 1,547. This is the pattern ERIS showed. The ledger pins the trace (`landing.surfaceTrace`).

**The point.** R is the high word of VESTA's accumulator, `$563` = 1,379:

- X cell = 4·(969 − 1,379) mod 4096 = 2,456 = `$998`;
- Z cell = 8·(227 − 256) mod 4096 = 3,864 = `$F18`.

Both match the capture. This is ERIS's formula ([ADR 0052](../adr/0052-land-a-damocles-craft-at-the-recovered-landing-point.md)).

**Far from the city.** The landing is about 1,400 cells from Politburo City, which starts at Body cells (1,083, 307). A player has to fly the Eagle across VESTA's surface to reach it.

## The spin and Dion's cadence

The rotation accumulator advances once a tick, and the landing reads its high word. On ERIS, R steps once every 204 ticks, moving the landing 4 cells of X. On VESTA it steps every 5.2 ticks. So a landing on VESTA depends on the tick count to within about five ticks.

Dion runs [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence: 11 ticks a frame on foot and 4 flown. The original's frames take their scene's VBLs. On this route, frames 1,043–1,247, all flown, averaged 5.5 ticks.

Replayed in Dion, the route matches every frame-counted value. At the top of frame 1,247, Dion is at the landing entry's System position exactly. Its tick is 9,278, counted from the game's first loop top. The original's tick 7,139 counts from source tick 29, so it has run 7,110 ticks.

**The phase.** Dion's VESTA accumulator there is `$07062CF2`, against the original's `$05634DA2`. The difference is exactly 2,168 × 12,662, so Dion starts VESTA at the original's phase, and the whole shift is timing. R is `$706` = 1,798 against 1,379. Dion's landing point is therefore X `$30C` where the original's is `$998`: 1,676 cells apart, about 40% of the way round VESTA. Z is the same.

On ERIS the same difference was 48 cells ([#1076](https://github.com/odogono/mercenary/issues/1076)). ADR 0058's fixed cadence stays ([#1083](https://github.com/odogono/mercenary/issues/1083), 2026-12-01). So the runtime (#1086) can test Dion's VESTA landing only against Dion's own phase, and must state the shift as #1076's tests do. The playthrough (#1087) has to steer to Politburo City from wherever Dion lands.

## Body Entry on VESTA

From the `$5A246` capture. Dion's payload already holds VESTA's System record, and each value agrees with it:

| Field                          | Live value           | In Dion's `system.json`; against Damocles                                                                                                  |
| ------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Colour `$7326`, ground `$70B0` | `$246`, `$0426`      | `colour` 582 = `$246`; Damocles's VESTA `sourceColour` is 582 too                                                                          |
| Sky night `$6FD8`, day `$6FD6` | `$0101`, `$0434`     | `skyNight` 257, `skyDay` 1,076                                                                                                             |
| Environment `$6FDA..$6FDD`     | 255, 24, 23, 12      | `flags` [255, 24, 23, 12]                                                                                                                  |
| Island list `$70AC`            | `$631BC`, one record | Politburo City, origin (1,083, 307), group 5                                                                                               |
| Body centre                    | (237,600, 720,000)   | **Differs** from Damocles's (−630,000, 392,400), as ERIS's does. In both Titles VESTA sits 2,400 units from ERIS, along X here and Z there |

**Against Damocles, field by field.** #1065's Body decoder (copied as `restricted/mercenary-iii-1084/scripts/decode-body.py`, output `notes/vesta-body-record.txt`) reads VESTA's Body-entry tables from both images. Every field matches except the centre and the selected long:

- the extent `$00101680`;
- the colour `$246`;
- the rotation rate `$3176` = 12,662 a tick;
- the sky words `$0101` and `$0434`;
- the environment 255, 24, 23, 12;
- the one ten-byte island descriptor `043b0133068800050426`.

The selected long is `$78F6` against `$8168`, a pointer relocated by `$872`, as on ERIS.

**The routines.** The landing entry, the rotation guard, the point and Body Entry are the code #1065 compared ([same as Damocles on the landing path](mercenary-iii-eris-body-landing.md#same-as-damocles-on-the-landing-path)); VESTA takes the same path with other table entries.

**Encounter request.** None. `$6FF48` and `$7271` are 0, and the block `$5A208..$5A242` writes nothing: the two captures are identical. VESTA's selector `$38` is not one of the block's four (`$64`, `$68`, `$54`, `$50`).

## Workspace: Politburo City

VESTA has one island, group 5, POLITBURO CITY. Its builder result is the census capture `restricted/mercenary-iii-647/runs/location-census-334983y7/all-groups/group-05.ram`, pinned in the ledger, in the form `workspaceSourcePins` takes. Its stream is at `$21581..$216DD`.

#1065's stream parser reads it; the copy here is `restricted/mercenary-iii-1084/scripts/vesta_cells_diff.py`, with notes in `notes/vesta-cells-diff.json`. It rebuilds the builder's `$4CF0` workspace exactly. Against Damocles's group `$05` (stream `$24060`):

- **The format and frame are the same.** The header, the four extent runs and the stream tail are identical.
- **The place labels differ.** Mercenary III names ELECTION REGISTRAR at `$45` (05-04), ERIS LINK SPACEPORT at `$04`, GAEA LINK SPACEPORT at `$37` and GALAXY SPACEPORT at `$40`. Damocles has LLOYDS GROUP 4 at `$45` and GLENN SPACEPORT at `$40`.
- **The cell placements mostly match:**

| Class                                   | Cells                                                             |
| --------------------------------------- | ----------------------------------------------------------------- |
| Same                                    | 13                                                                |
| Same placement, a different slot record | 04-00 (slot 150), 00-04 (74), **05-04 (255, ELECTION REGISTRAR)** |
| Different structure                     | 07-03 (179), 06-04 (251, LAWSON BANK)                             |
| Mercenary III only                      | 03-03, 04-03, 03-04, 04-04 (slot 146, key byte 172)               |
| Damocles only                           | 03-06 (249)                                                       |

The export takes cell placements from the builder result, as for ERIS.

**The ELECTION REGISTRAR** is slot 255: Floors G–8, pitch 150, geometry 51 on Floor 0 and 52 above. Other structures shared with Damocles:

- VESTA PARLIAMENT (slot 70) has the same Floors G, 1, 2, 3 and 10.
- TRANSPORTER 68 is on its Floor 10, as in Damocles.

## Residents

VESTA has 16 residents ([object locations](../dion-object-locations.md)), all in Politburo City. Damocles places 10 on VESTA, in other slots. As for ERIS, the residents come from Mercenary III's own census; what is compared with Damocles is the code that reads them.

Readers were found in four places:

1. **Scripts.** All 192 Benson scripts, decoded with `m3lab.scripts`, keeping the object operands.
2. **Tables.** The Open table, the pickup-response table `$555EE` and the service table (`m3lab.catalogue_objects.services`).
3. **Code operands.** A sweep of every absolute operand in `$40000..$5C000` into the six resident arrays at each VESTA slot. It finds none. Its 17 hits at `$6C1C + 4n` for large n are engine globals, such as the encounter cursor `$6E88`.
4. **Predicate readers.** The readers in the [world frontier](mercenary-iii-object-interaction-r3-world-frontier.md): the lamps (40, 41), the detector (149), hostile suppression (153, 193) and Take's handling checks. No VESTA resident is one of their slots.

State is Association A byte 2: bit 4 fixed, bit 5 heavy, as in #1065. The reader routines' classes against Damocles are #1065's ([reader routines against Damocles](mercenary-iii-eris-body-landing.md#reader-routines-against-damocles)): Take with the handling bypass and the pickup-response lookup are address-only; the script held op, the head-card open and the indoor location trigger differ. The category-7 name handler has no Damocles counterpart: neither its key gate (`cmpi.w #$39,d0`) nor its flag write (`bset #2,$7272`) occurs in the Damocles image.

|    Slot | Name            | Place                      | Readers beyond Take and Drop                                                                                                                                                                                                     |
| ------: | --------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|      14 | TOURCRAFT       | Surface 07-03              | Fixed. A service: group 5's service table binds it with route `$6713E` (source `$51B1E`); its binding and boarding are the [TOURCRAFT service's](mercenary-iii-services-progression.md#leaving-metis-observed-tourcraft-journey) |
| 62, 225 | TABLE           | GUM STORE; LAWSON BANK     | generic                                                                                                                                                                                                                          |
|      68 | TRANSPORTER a   | VESTA PARLIAMENT Floor 10  | Heavy: Take needs the POWERGLOVE (157, Chapter 2). The Transporter rule (#1055)                                                                                                                                                  |
|      89 | CANDIDATE'S LOG | ELECTION REGISTRAR Floor 1 | Open row mode 7 (log); category-7 key handler `$567AE..$567DE` ([below](#the-election-registration)); scripts `$0F` and `$16` test it held                                                                                       |
|      93 | RECEPTIONIST    | GAEA BANK                  | Fixed; generic. The GAEA BANK's script `$97` is a location trigger, not a reader of 93                                                                                                                                           |
|      95 | ROSETTE         | GUM STORE                  | generic                                                                                                                                                                                                                          |
|     100 | NOTICE BOARD    | ELECTION REGISTRAR Floor 1 | Open row mode 2, document 36 (the candidate rules `$0F` points to)                                                                                                                                                               |
|     122 | LECTERN         | VESTA PARLIAMENT Floor 3   | generic                                                                                                                                                                                                                          |
|     123 | BIL'S BILL      | VESTA PARLIAMENT Floor 3   | Open row mode 2, document 26; scripts `$6F` and `$70` test it held                                                                                                                                                               |
|     140 | PAPER DART      | LAWSON BANK                | Open row mode 2, document 38                                                                                                                                                                                                     |
|     155 | TISSUES         | GAEA BANK                  | generic                                                                                                                                                                                                                          |
|     198 | WOMAN RECEPTION | LAWSON BANK                | Fixed; generic                                                                                                                                                                                                                   |
|     215 | WOMAN           | Surface 00-04              | Fixed; generic. Script `$1B`'s text has her speak, but no script operand reads 215                                                                                                                                               |
|     216 | CHILD           | Surface 00-04              | Neither fixed nor heavy. Pickup response: taking it starts script `$1C`, which tests it held                                                                                                                                     |
|     243 | PROCESSORS DESK | ELECTION REGISTRAR Floor 1 | generic                                                                                                                                                                                                                          |

"Generic" means only the readers every resident has, as #1065 lists them.

**Group 5's services.** Beyond the TOURCRAFT, the service table binds three more on Politburo City:

- slot 13, with route `$67044`;
- the taxis in slots 16, 17 and 18, with heads 261, 259 and 289.

The runtime has to install them on arrival, as #1067 did for ERIS's buses.

## The election registration

The ELECTION REGISTRAR at 05-04 has two location triggers. Region 0 means any indoor region.

| Script | Where   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$16`  | Floor 0 | On entry, before any test, it zeroes the availability of scripts `$05` and `$06` (reception and meeting) and clears message flag 13; those changes stand whatever follows. Then it ends if flag 9 is set. With flag 10 set, it branches into `$0F`'s tail at `$75166`: unless flag `$26` is set or 89 tests held, NEWSFLASH – ] STEALS ELECTION REGISTER!, setting `$26` and adjusting the poll. With flag 10 clear and 89 held: MESSAGE FROM ELECTION REGISTRAR / PLEASE PUT THE CANDIDATE'S LOG BACK. Otherwise: THE REGISTRAR'S OFFICE IS ON THE FIRST FLOOR. These branches were decoded, not witnessed |
| `$17`  | Floor 1 | Does nothing once flag 9 or 10 is set. Otherwise it is the receptionist's instruction: DO COME IN – IF YOU ARE A PROSPECTIVE ELECTION CANDIDATE PLEASE PICK UP AND USE THE CANDIDATE'S LOG                                                                                                                                                                                                                                                                                                                                                                                                                  |

"Use" is a typed name. The CANDIDATE'S LOG's Open row is mode 7, which opens the REGISTRATION CARD panel, ENTER NAME. While it is open (`$6F0F` = 7), the key handler `$567AE..$567DE` behaves as follows:

- keys up to `$39` type into the name buffer `$759A`, through the keymap at `$56AA2`;
- Return (`$1C`) sets flag 10 (`bset #2,$7272`), requests script `$0F` (`moveq #$F` into `$55A1A`), clears the open panel `$6F0E` and redraws the panel.

The `]` token in later text is that name ([text tokens](mercenary-iii-taxi-content-presentation.md)).

**Witnessed live** (`runs/register/register3-*`; ledger `registration`). The inputs:

1. Enter at VBL 6,000 to start.
2. The stand at the log at 6,500.
3. Take (`$48`) at 6,700: the log's state `$6582` goes `$04` → `$84`, held.
4. Keypad Enter (`$72`) at 6,900: the open panel `$6F0E` is `$5907`, slot `$59` as category 7, and the screen shows REGISTRATION CARD / ENTER NAME.
5. A, C, A, R between 7,100 and 7,250: `$759A` reads `ACAR`.
6. Return at 7,400: flag 10 is set and the panel is closed (`$0000`). Flag 9 stays clear.

Script `$0F` (entry `$75082`) first checks the campaign. With flag `$12` set it does nothing. With Bil already barred (flag `$16`) it says YOU'VE ALREADY HAD P C BIL BARRED … WITH NO SERIOUS OPPOSITION – YOU ARE!, sets presidential flag `$12` and ends. With Bil already winner (flag `$17`) it says TOO LATE – BIL'S WON ALREADY. In this fresh campaign none is set, so after the opening script's messages it runs:

- THANK YOU FOR ENTERING THE ELECTION / THERE ARE CANDIDATE RULES TO BE FOLLOWED / PLEASE READ THE NOTICE BOARD CAREFULLY;
- NEWSFLASH – P C BIL CHALLENGED / NEW ELECTION CANDIDATE – ACAR;
- a timed continuation of 3,000 ticks (`$0BB8`, target `$53D0`);
- at about VBL 14,700: NEWSFLASH – BIL CLAIMS CANDIDATE EX-JAILBIRD / OPINION POLL COMMISSIONED – FIRST RESULTS: / P C BIL 73% – ACAR 27%.

The poll bytes `$6EAA`/`$6EAB` hold BCD 27 and 73.

**What "registered as a candidate" is, then:**

- script flag 10;
- the typed name at `$759A`;
- `$0F`'s availability spent (`$A0` → `$20`);
- its pending timed continuation.

All of these are future-affecting, so a Save must keep them. Flag 10 gates these readers:

- the OPINION POLE (92) and the first BALLOT PAPER (162), already in Dion's head table;
- the meet-the-people scene `$1B` at GALAXY SPACEPORT;
- the CHILD's pickup response `$1C`;
- shooting penalty script `$12` ([R3 follow-up](mercenary-iii-object-interaction-r3-followup.md)).

**The deadline.** The default campaign tries election-result script `$77` at 32,400 seconds of game clock while flag 9 is clear ([services and progression](mercenary-iii-services-progression.md)). Accelerated space flight brings that closer. Registration has to come first; what the result does with a registered candidate is Chapter 3's next step, not this one.

**Against Damocles.** Damocles's VESTA has no ELECTION REGISTRAR, no CANDIDATE'S LOG and no category-7 panel. The election is Mercenary III's alone.

## Location triggers on VESTA

Read from `[$70FC]` in the group-5 capture. The rows stay in `restricted/mercenary-iii-1084/notes/vesta-location-triggers.json`; the ledger pins their range and hash (`triggers`).

| Cell                     | Region / Floor   | Script                                                                                                                                                                                                                                      |
| ------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$45` ELECTION REGISTRAR | 0 / 0; 0 / 1     | `$16`; `$17` ([above](#the-election-registration))                                                                                                                                                                                          |
| `$40` GALAXY SPACEPORT   | `$0B` / 0        | `$1B`, once flag 10 is set: meeting a voter and her child ALISON; poll +5 and a timed news item                                                                                                                                             |
| `$64` VESTA PARLIAMENT   | `$0A` / 2; 8 / 2 | `$6F` adopts and `$70` vetoes BIL'S BILL. Each needs the bill carried and presidential flag `$12`; otherwise YOU HAVE NO AUTHORITY TO DEAL WITH BILLS                                                                                       |
| `$13` GAEA BANK          | 0 / 0            | `$97`, the Bank of Gaea's 8-million advance and its later recall                                                                                                                                                                            |
| `$46` LAWSON BANK        | 0 / 0            | `$98`, not taking new accounts                                                                                                                                                                                                              |
| `$52`, `$55`             | `$FF` surface    | `$87`: ends if flag `$16` is set. `$0F` reads that flag for its Bil-barred branch, and the mining veto `$70` sets it. Otherwise it writes encounter request `$FFDB`, and once only (flag `$22`) NEWSFLASH – OBSERVER CRAFT SIGHTED ON VESTA |

## When the indoor trigger reader runs

Added for [#1086](https://github.com/odogono/mercenary/issues/1086). Earlier reports recovered what the indoor reader `$5B6BE..$5B714` does, but not when it runs ([services and progression](mercenary-iii-services-progression.md)).

**Statically.** Nothing calls `$5B6BE` directly. It is the tail of the region scan. When a step leaves the current region's box, the scan branches to `$5B6BA`, which calls the region builder `$5B2F0` and then falls through into the reader. So the reader runs after every region re-scan, and not while the eye stays inside its region.

**Live** (`restricted/mercenary-iii-1084/runs/registrar*`, from `probe/v_registrar.py`, a breakpoint on `$5B6BE` logging the frame, cell, region, Floor and `$7282`). The player is stood in front of the ELECTION REGISTRAR by #1065's pose path, then walks in and rides to Floor 1 by ordinary input:

| VBL | Frame | Region (flags) | Floor | `$7282` at entry | What follows |
| ---: | ---: | --- | ---: | --- | --- |
| 6,504 | `$96` | 7 (`$C000`, outdoors) | 0 | 0 | Bit 14 is set, so no region-0 row matches |
| 6,644 | `$A4` | 6 (`$83F8`, the doorway) | 0 | 0 | No row |
| 6,653 | `$A5` | 3 (`$8000`, the hall) | 0 | 0 | Row `$45`/0/0 requests `$16` |
| 6,792 | `$B5` | 2, then 1 (the lift car) | 0 | `$16` | Same row and script: nothing new |
| 7,113 | `$EB` | 1 | 1 | `$16` | On arrival, row `$45`/0/1 requests `$17`, the receptionist |

The reader ran 62 times in all. Frames with a re-scan in every substep had 6 to 8 calls, and frames spent inside the hall had none. The lift's arrival rebinds the Floor and takes the region afresh, and the reader runs once then.

## The banks

Added for [#1099](https://github.com/odogono/mercenary/issues/1099). Read statically from the pinned opening (`restricted/mercenary-iii-708/presentation/exact2/start.ram`) with `script_graph` and `scripts/m68dis.py`; none of it was witnessed.

**`$97`, the GAEA BANK.** On entry it ends if flag `$0E` is set (the recall paid). With flag `$1F` set (the advance taken) it recalls: if flag `$0E` is clear it asks for 5 million, and `if_account_at_least $F8, 5,000,000` either takes it (`add_account $F8, 999,500,000,000`, BCD with the top digit's carry dropped, so a subtraction) and sets `$0E`, or jumps to `$75679`. That zeroes the cash and arms `timed_script` 3,000 steps on to `$756AC`, which for a registered candidate (flag 10) shows the GOES BROKE newsflash, bars the candidate under rule 7 and clears flag 10. Without `$1F` it offers an advance of 8 million and waits up to 500 wait steps on `if_key`: Y (`$15`) or O (`$18`) sets `$1F` and adds 8 million to the cash; N (`$31`), or the wait running out, declines. Flag `$1E` (B.I.C.C has gone bust) diverts both banks to the B.I.C.C debt collection at `$74322`, which takes 15 million the same way and sets flag 7.

**`$98`, LAWSON BANK.** Unless flag `$1E` is set, it says it is not taking new accounts.

**The banks speak once.** Both availability bytes are 160 in the opening: available, queued while another script runs, but not repeatable, so `$55A1A` clears bit 7 when the script starts. No `set_availability` in the script bank names `$97` or `$98`, so a bank runs on the first entry of a game only, and `$97`'s recall is reached only when `$1F` was set before that entry.

**The key latch `$71FB`.** `if_key` (`$52C0E`) compares its operand with the byte `$71FB` and, on a match, clicks (`$55B6A`). The input routine writes it: at `$56844` the scancode taken from the mailbox `$56726` is stored as a word at `$71F8` and `$71FA`, so `$71FB` holds the last key's ST scancode until another replaces it. Three paths skip the store: Return (`$56828` branches to `$56656` first), a key the REGISTRATION CARD takes (`$567AE`), and TOURCRAFT playback (`$70A2` set, `$56840`). `$56630` resets only `$71F8` to `$00FF` each call, and `set_71FA` (`$1C`, not in these scripts) resets `$71FA`. The latch is 0 in the opening. A key pressed long before the bank asks still answers its question: the original reads the last key, not a fresh one.

## Reproduction

The route was replayed open-loop twice more from a cold boot (`runs/v-repro-a`, `v-repro-b`; ledger `reproduction`). At frames 1,246 and 1,247, no game byte in `$1000..$7FF00` differs from the evidence run, apart from `$3ADB` and `$4145`. The logical tick agrees too: 7,134 and 7,140.

Run `python3 research/mercenary-iii-st/scripts/vesta-body-landing-evidence.py --check` to confirm the ledger against the captures.

## Left open

1. **Flying to Politburo City in the original.** The route lands about 1,400 cells from the city. The registration was witnessed from a stand at the log, not after a flight and walk from the landing.
2. **Scripts `$0F`'s and `$16`'s later branches.** "Steals the register", the poll after a Drop, and the timed continuations beyond the first were read statically, not witnessed.
3. **The election result for a registered candidate.** Script `$77`'s branches with flag 10 set, the BALLOT PAPER vote and advertising scripts set flags 0–5. These belong to later chapters.

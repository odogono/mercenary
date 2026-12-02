# Mercenary III: the Transporter and what it shares with Damocles

Research for [#1006](https://github.com/odogono/mercenary/issues/1006), 2026-11-30. It compares Mercenary III's Transporter handler with the Damocles one that [#998](https://github.com/odogono/mercenary/issues/998) built from [the arrival-routes note](damocles-arrival-routes.md#what-the-handlers-do-1005), in the manner of [the lift report](mercenary-iii-lift.md). It is a static comparison: no emulator run was made. Following [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM and disassembly remain Restricted Material.

## Outcome

**Mercenary III's Transporter is the Damocles Transporter.** The handler, the key gate that sends digits to it, the cube test, the entry latch and the parking of carried objects in VOID are the same instructions at other addresses. The rules therefore live once, in `web/src/structure/transporter.ts` ([ADR 0096](../adr/0096-share-the-transporter-across-damocles-and-mercenary-iii.md)).

What differs is around the hop, not in it. Mercenary III's Body entry, which the hop runs on arrival, adds the encounter request and a cabin-pose adapter, and each Title binds its own Floor through its own Lift entry.

## Baseline and method

| Item | Value |
| --- | --- |
| Mercenary III | coherent first-top `restricted/mercenary-iii-708/presentation/exact2/start.ram`, `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170` |
| Damocles | first-world RAM `restricted/mercenary-iii-1006/damocles-first-world.ram`, retained from the lab capture `observe-first-world-20260818T101013Z-c5a32b7d`, `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967` |
| Disassembler | Capstone 5, M68K 68000, big-endian; the comparison is [`compare-slices.py compare`](../../research/mercenary-iii-st/scripts/compare-slices.py), tracked since the report (first kept as `restricted/mercenary-iii-1006/compare-slices.py`) |

Each slice was disassembled from both images and compared instruction by instruction. An instruction is **identical** when its bytes match, and **address-only** when its mnemonic matches and its operands differ only in absolute addresses. Slice hashes are SHA-256 of the RAM bytes.

## Shared with Damocles

| Mechanism | Damocles | Mercenary III | Alignment | SHA-256 (Damocles / Mercenary III) |
| --- | --- | --- | --- | --- |
| Handler: direction, ring step, availability, hop | `$59126..$59268` | `$5A01A..$5A15E` | 92 each: 55 identical, 36 address-only, 1 branch width | `ed608d86…` / `865124ec…` |
| Key gate to the digit hop | `$555DC..$5561C` | `$5684C..$5688C` | 18 each: 11 identical, 7 address-only | `2a725f26…` / `c6a88df4…` |
| Cube offsets: resident position less the camera | `$5363A..$53656` | `$5464C..$54668` | 8 each: 2 identical, 6 address-only | `46d331df…` / `e2e211fd…` |
| Cube region-box test | `$538F4..$53918` | `$54952..$54976` | 17 each: 15 identical, 2 address-only | `0a0b83bd…` / `4bba9b43…` |
| Parking carried objects in VOID | `$52D42..$52DAA` | `$53CC4..$53D2C` | 29 each: 22 identical, 7 address-only | `586310fa…` / `6bbc43f9…` |

The one non-address difference in the handler is at `$5A0CA`: Mercenary III has `beq.w $5A050` where Damocles has `beq.b $5915C`, the same test with the same target, in a longer encoding. Mercenary III addresses after it are two bytes further from their Damocles counterparts. The main loop calls the handler once a frame in both (`$5A46C`; `$594F2`).

What the shared code does, with Damocles addresses first:

1. **Direction** (`$5913A`; `$5A02E`). The yaw word plus `$100` is inverted on foot unless the stick's forward bit is set, and aboard while the speed is negative; bit 9 then picks up or down the ring. The hop does not write the yaw.
2. **Ring step** (`$59162`; `$5A056`). The selector steps by ±4, wrapping below `$100` to `$124` and past `$124` to `$100`: slots 64–73. Only a step back to the entry slot refuses, with message 17 (`$591C0`; `$5A0B4`).
3. **Availability** (`$591D2`; `$5A0C6`). The ring passes a slot whose Association B byte 0 is `$00` or `$78`, or, aboard (`$7A8E`; `$7122` ≠ 1), whose byte 1 is non-zero. A pass raises message 18 and the hop still goes.
4. **Digit** (`$59184`; `$5A078`). On foot and in a cube, scancodes below `$0C` name slot 64 + n. Esc is ignored. Only body byte 0 is tested; zero refuses with message 20. Messages 17, 18 and 20 have the same text in both Titles ([Mercenary III's messages](../../payload/dion/messages.json)).
5. **Hop** (`$591FA`; `$5A0F0`). The player's X, Y + `$3F` and Z become the destination resident's, and the Floor byte (`$7AC5`; `$7159`) becomes its Association B byte 2.
6. **Cube.** The resident's position less the camera's, in world axes, must lie in the model's region box. Mercenary III's `model-0316f8` has the box of Damocles's `object-038820`: the eye within (−50, 50] of the slot on X and Z, and more than 0 and at most 128 above it. Its region ends with the byte op `$FD` where Damocles uses the op word `$7000`, the known sibling difference in the model stream; the effect is the same: `$549B2` copies the current resident from `$71D8` into `$6F32`.
7. **Parking.** Carried objects stand on VOID's column at X `$81D5`, Z `$1831C`, or `$2831C` from stack index 10, Y step `$12C`. VOID is selector `$78`, `body-30`, in both Titles.

### The entry latch

Mercenary III's `$6F32` is Damocles's `$7882`, the Transporter the player stands in, and `$6F34` is Damocles's `$7884`, the latch that lets entry fire once. A scan of each image's code finds the same set of references:

| Role | Damocles | Mercenary III |
| --- | --- | --- |
| Cleared each frame | `$531F8` | `$54178` |
| Set by the cube test | `$53950` | `$549B2` |
| A drop writes −1 | `$54662` | `$558FA` |
| Key gate | `$555E4` | `$56854` |
| The panel shows VOID | `$4DBFA` | `$4E1B6` |
| Another clear | `$5A730` | `$5B718` |
| Handler reads | `$59128`, `$591C0` | `$5A01C`, `$5A0B4` |

The latch is not extra Mercenary III logic, which [the services survey](mercenary-iii-services-progression.md#transporter-eligibility-is-separate) called an interlock, and it settles the open item in [the lift report](mercenary-iii-lift.md#shared-with-damocles).

### Address map

| Meaning | Damocles | Mercenary III |
| --- | --- | --- |
| Yaw | `$7AC2` | `$7156` |
| On foot | `$7AAE` | `$7142` |
| Stick | `$79C4` | `$7058` |
| Speed | `$797C` | `$700C` |
| Aboard test | `$7A8E` | `$7122` |
| Association B bytes 0, 1, 2 | `$73A8`, `$73A9`, `$73AA` | `$681C`, `$681D`, `$681E` |
| Player position | `$7AB2`, `$7AB6`, `$7ABA` | `$7146`, `$714A`, `$714E` |
| Floor byte | `$7AC5` | `$7159` |
| Message request | `$54808` | `$55B00` |
| Common rebuild | `$543FA` | `$555F6` |

## Arrival: shared core, Title-specific Body entry

After the hop's writes, Mercenary III runs (`$5A112`–`$5A15A`, the same as Damocles's hop tail):

1. **Body entry** at `$5A178`, Damocles's `$5929A`, on every hop, even to the same Body: the Body switch, the pose copy `$59CE4`, which carries the new Floor byte into the committed Floor `$7138`, and the support search `$594B0` (Damocles `$583EA`, 26 of 26 instructions aligned).
2. **Floor binding**, on foot only (`$7122` = 1), through the Lift's Floor entry `$56E18` (Damocles `$55B92`). Which path it takes turns on `$719A` as the Body entry left it (`$5A12E`):
   - **Indoors** (`$719A` not negative): `$719A` ← the committed Floor `$7138` (`$5A140`). A Floor above 0 goes through the Lift's arrival (`$56DA2`); Floor 0 sets the label to G. Either way the rebind binds the Floor's structure with its doors shut (`$5AD30`) and scans the region afresh.
   - **On the surface** (`$719A` negative): `$7260` ← `$3F` (`$5A134`) and `$56E18` sets the label to G, but the rebind skips `$5AD30` and the region scan (`$56E50`). It still levels the pitch and cuts channels B and C.

   The rebind's differences from Damocles are the ones [the lift report](mercenary-iii-lift.md#shared-with-damocles) records.
3. **Sound.** `$7110` ← 3 and VBL vector B ← `$4BFFA`, the programme Damocles plays from `$4C0B4` (32 of 32 aligned).
4. **Rebuild** through `$555F6`.

Two steps in the Body entry are Mercenary III's own:

- **The encounter request.** After `jsr $51834` (the service and cabin publisher) and `jsr $511A8`, `$5A208`–`$5A242` write `$6FF48` by Body selector: `$FFFF` for `$64` (TOLOSA), `$FFF3` for `$68`, `$FFF7` for `$54` and `$FFFB` for `$50`. A hop to slot 64 therefore publishes the OBSERVER request, as entering TOLOSA by flight does. Publishing is not starting: the reader at `$523E8` starts the programme only while `$7271` bit 6 is clear (and clears `$6FF48` when it does, `$52410`); with the bit set it goes to `$511A8`, which can clear the request instead.
- **The pose copy** has no counterpart to Damocles's `$7A06` guard and adds a cabin-pose adapter guarded by `$70A2`, which matters only during taxi playback.

For the two promoted Transporters the arrival Y already sits on the Floor: slot 64's resident Y is 1500 (Floor 10) and slot 67's is 1350 (Floor 9), each Floor × 150.

**Live arrival probe ([#1055](https://github.com/odogono/mercenary/issues/1055), 2026-12-02).** Run under Hatari 2.6.1 in `restricted/mercenary-iii-1055/runs/hop67to64-klxcpb5r`:

1. At VBL 6500, the object-destination path `$5A006` with `d0 = $10C` (slot 67) and `$6F34 = $010C` (entry latch set) placed the player in slot 67's cube on METIS Floor 9. At VBL 6700 (`v6700.ram`) and at the key gate `$56854` (VBL 6810), `$6F32 = $010C`, `$6F34 = $010C`, Body `$715C = $003C` (METIS), Floor `$7158 = $0009` (label `9`), eye `(165642659, 1413, 70289189)`, `$6FF48 = $0000`, `$7271 = $00`.
2. Pressing `0` (scancode `$0B`, VBL 6800) hit `$56854` → `$5A0F0` (VBL 6810) → `$56E18` + `$5AD30` (VBL 6811, Floor 0 / `G`) → Body entry `$5A208`–`$5A242` writing `$6FF48 = $FFFF` → `$56E18` + `$5AD30` (VBL 6812, Floor 10 / `B`).
3. At VBL 7000 (`v7000.ram`, frame `$00E1`) and VBL 7400 (`v7400.ram`, frame `$0145`), TOLOSA Floor 10 remained bound: Body `$715C = $0064` (TOLOSA), group `$6FDE = $0017` (23), cell `$71F4 = $0012` (18), eye `(179538627, 1563, 103052299)` (`1500 + $3F`), Floor `$7158 = $000A` (committed `$7138 = $000A`, label `B`), `$6F32 = $0100` (slot 64), `$6F34 = $010C` (unchanged by the digit hop).
4. `$7271` remained `$00` (bit 6 clear), yet `$523E8` never fired and `$6FF48` stayed `$FFFF` across all 100+ indoor frames: in the foot loop, `$5A57E` (`tst.w $71CC`) branches past `$5A674` (`jsr $523E0`) whenever the player is indoors (`$71CC >= 0`). The OBSERVER request is therefore published on arrival in TOLOSA Floor 10, held pending while indoors, and only consumed once the player steps outside onto TOLOSA's surface.

## The ring's contents

The rules are shared; the ring's data is each Title's. Mercenary III's opening ring, from [the object census](../dion-object-locations.md):

| Slot | Body | Place | Floor |
| --- | --- | --- | --- |
| 64 | TOLOSA | P C BIL HQ BUILDING | 10 (B) |
| 65 | BACCHUS | BACCHUS WAYSTATION | surface |
| 66 | ERIS | E.T.A. HOUSE | 1 |
| 67 | METIS | DOOBERRYS SOLICITORS | 9 |
| 68 | VESTA | VESTA PARLIAMENT | 10 (B) |
| 69 | LOGOS | D.H.S.S. HOUSE | 4 |
| 70 | GAEA | TRADE COMMISSION | 1 |
| 71 | CLOTHO | BIL INDUSTRIES | 1 |
| 72 | DION | VERDANT PARTY HQ | 2 |
| 73 | ERIS | VELOS CITY | surface |

All ten are claimed at the opening and none is carried (`$78`).

## In the playable Dion content

The TOURCRAFT export admits METIS and TOLOSA, and binds `model-0316f8` for slots 64 and 67 only, so `/dion` draws exactly those two. Both can be reached by lift: slot 67 on Floor 9 of structure 155, whose Floors 0–9 are promoted, and slot 64 on Floor 10 of structure 49, whose Floors 0–8 and 10 are promoted. The only hop that stays inside that content is the digit hop between them (`0` in 67, `3` in 64); every ring hop leaves for a Body the export does not admit. `/dion` does not fire Transporters yet; [#1055](https://github.com/odogono/mercenary/issues/1055) decides how it will.

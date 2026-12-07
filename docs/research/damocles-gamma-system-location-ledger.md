# Damocles Gamma System location census

Working-Authority Evidence for
[#314](https://github.com/odogono/mercenary/issues/314). This note is the
location census the Gamma System pickup programme
([#313](https://github.com/odogono/mercenary/issues/313)) is gated on: which
celestial bodies carry resident objects, which of those objects can be reached,
which scene selectors each unreached object still needs, and where the player
has been observed standing.

Authoritative Evidence remains bound to the C64 Reference Build. Observations
here are Working-Authority Evidence only. This note does not mint Damocles world
terms in `CONTEXT.md`, and it does not restate the recovery already owned by
[#172](https://github.com/odogono/mercenary/issues/172) (non-Eris surface
structures and places) or
[#252](https://github.com/odogono/mercenary/issues/252) (Eris structure
selectors). It counts what those tickets have delivered and names what they
have not.

It is a dated research note, not a generated Coverage Ledger: its counts are
copied from `location-ledger.py ledger` by hand. The placement and gap counts
were last recounted from `payload/damocles/catalogue.json` on 2026-11-27
([#1001](https://github.com/odogono/mercenary/issues/1001)), and reachability
on the same day ([#1002](https://github.com/odogono/mercenary/issues/1002)).

## Scope and non-goals

**In scope:** a per-body census of resident object slots and their residence
evidence; the scene selectors an interior-associated resident needs before a
parent and a local placement exist; validated on-foot arrival poses; the
accounting for the six pickup-trigger objects, BRIEFCASE and both ANTIGRAV
instances; and which delivery slices the present evidence is sufficient for.

**Out of scope:** authored substitute geography, body-switching implementation,
vehicle travel, any named place not recovered from the Working Authority, and
any claim that a body is landable because it appears in the roster.

**A roster entry is not a location.** Catalogue presence, a body-name slot, or a
null placement is evidence that a record exists, not that a player can stand
there and take something.

## Working Authority and reproduce path

| Item              | Value                                                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Program           | `roms/atarist/damocles_-_mercenary_ii_novagen_software_(uk).stx`                                                       |
| SHA-256           | `8d512ac60792eeae7b18afdc724ff27ac6028a1e08f7647e62842bea08e9a2ef`                                                     |
| Resident evidence | `payload/damocles/catalogue.json` (tracked)                                                                            |
| Pose evidence     | twenty-eight on-foot Hatari memstates covering twenty-four bodies, published in `payload/damocles/arrival-poses.json` |
| Tool              | `research/damocles-st/scripts/location-ledger.py`                                                                      |
| Route evidence    | `research/damocles-st/scripts/arrival-route-probe.py`                                                                  |

Every count in this note is derived from the tracked catalogue payload, so the
body ledger reproduces without Restricted Material:

```sh
python3 research/damocles-st/scripts/location-ledger.py ledger
```

The arrival poses read Restricted Material memstates. Only the decoded pose
words leave the tool, and the payload document it writes is tracked. The report
also prints each pose's Body Coordinate Readout, derived from the camera
longwords and refused where it disagrees with the engine's own `$7A1E`/`$7A22`
([the navigation digits](damocles-gamma-system.md), #371); the readout is
derived rather than published, so it is not in the payload document:

```sh
python3 research/damocles-st/scripts/location-ledger.py poses \
  --memstate icarus=research/damocles-st/snapshots/rehosted/icarus.sav \
  --memstate midas=research/damocles-st/snapshots/rehosted/midas.sav \
  --memstate acheron=research/damocles-st/snapshots/rehosted/acheron.sav \
  --memstate dion-2-3=research/damocles-st/snapshots/rehosted/dion-2-3.sav \
  --memstate dion-transporter=research/damocles-st/snapshots/rehosted/dion-transporter.sav \
  --memstate atropos=research/damocles-st/snapshots/rehosted/atropos.sav \
  --memstate clotho=research/damocles-st/snapshots/rehosted/clotho.sav \
  --memstate lachesis=research/damocles-st/snapshots/rehosted/lachesis.sav \
  --memstate gaea-ur-city-4-2=research/damocles-st/snapshots/rehosted/gaea-ur-city-4-2.sav \
  --memstate gaea-transporter=research/damocles-st/snapshots/rehosted/gaea-transporter.sav \
  --memstate cronus=research/damocles-st/snapshots/rehosted/cronus.sav \
  --memstate cyclopes=research/damocles-st/snapshots/rehosted/cyclopes.sav \
  --memstate eris-spaceport-onfoot=research/damocles-st/snapshots/rehosted/eris-spaceport-onfoot.sav \
  --memstate eris-transporter-11-8=research/damocles-st/snapshots/rehosted/eris-transporter-11-8.sav \
  --memstate solon=research/damocles-st/snapshots/rehosted/solon.sav \
  --memstate theon=research/damocles-st/snapshots/rehosted/theon.sav \
  --memstate vesta-parliament-4-6=research/damocles-st/snapshots/rehosted/vesta-parliament-4-6.sav \
  --memstate vesta-transporter=research/damocles-st/snapshots/rehosted/vesta-transporter.sav \
  --memstate metis-transporter=research/damocles-st/snapshots/rehosted/metis-transporter.sav \
  --memstate lucan=research/damocles-st/snapshots/rehosted/lucan.sav \
  --memstate logos-transporter=research/damocles-st/snapshots/rehosted/logos-transporter.sav \
  --memstate pan=research/damocles-st/snapshots/rehosted/pan.sav \
  --memstate thalia=research/damocles-st/snapshots/rehosted/thalia.sav \
  --memstate bacchus-transporter=research/damocles-st/snapshots/rehosted/bacchus-transporter.sav \
  --memstate tolosa=research/damocles-st/snapshots/rehosted/tolosa.sav \
  --memstate perseus=research/damocles-st/snapshots/rehosted/perseus.sav \
  --memstate mentor-transporter=research/damocles-st/snapshots/rehosted/mentor-transporter.sav \
  --memstate damocles=research/damocles-st/snapshots/rehosted/damocles.sav \
  --payload
```

The inputs are the **rehosted** containers, which
[`scripts/memstate-rehost.py`](../../research/damocles-st/scripts/memstate-rehost.py)
writes into `snapshots/rehosted/` from the captured memstate of the same pose.
They live in a subdirectory because the catalogue's bank-identity tests glob
`snapshots/*.sav` and would otherwise compare each capture twice. Both forms are
Restricted Material and neither is committed.

**The rehosted container is now byte-reproducible, and was not.** gzip stamps
the wall clock into its header, so rehosting one captured memstate twice
produced two file hashes for one machine, and no later run could re-derive a
published `memstateSha256`. `mtime=0` fixes it and
`tests/test_memstate_rehost.py` pins it. Two consequences are worth stating
plainly:

- **Eighteen `memstateSha256` values moved once, in this pass.** Each earlier
  value was reproduced exactly by re-gzipping the same rehosted stream at the
  timestamp the original run happened to write, which is how the two are known
  to be the same container. `ramSha256` — the machine, not the container — is
  unchanged for every pose, and no decoded word of any existing pose changed.
- **`eris-spaceport-onfoot` did not move.** It was captured on the pinned build,
  needs no rewrite, and the tool now copies such a container through byte for
  byte rather than recompressing it, so the hash a dozen other notes cite still
  names the file they booted.

## What a resident record can say about its location

Three residence forms are distinguished, and only the first two are locations at
all. The decoding is established in
[resident object associations](damocles-resident-objects.md) and is used here
rather than re-derived.

| Form                | Evidence                                                                          | What it licenses                                              |
| ------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Surface resident    | Association B's first byte is four times a body index and its second byte is zero | Body, signed 16.16 body-local coordinates, raw heading byte   |
| Interior-associated | Association B's second byte is nonzero                                            | Body plus four scene selectors; **no** parent and no position |
| Unclaimed           | Body byte `$00`, the VOID staging byte `$78`, or the special `$FF`                | Nothing spatial                                               |

A parent and a local placement additionally require the body's structure-group
map, the selected structure's region descriptors and the association-list root
to have been recovered for that body and cell. Two residents in the whole census
have reached that state.

## Body ledger

`Surface` and `Interior` count resident object slots by residence form.
`Placed` counts residents with a recovered parent and local placement.
`Arrival pose` names the capture in `payload/damocles/arrival-poses.json`.
Regenerate the count columns and the totals with
`python3 research/damocles-st/scripts/location-ledger.py ledger`; the workspace
and pose columns come from the notes cited below.

|   # | Body     | Residents | Takeable | Surface | Interior | Placed | Surface workspace                             | Arrival pose                                     |
| --: | -------- | --------: | -------: | ------: | -------: | -----: | --------------------------------------------- | ------------------------------------------------ |
|   0 | DIALIS   |         0 |        0 |       0 |        0 |      0 | none recovered                                | none                                             |
|   1 | ICARUS   |         2 |        2 |       1 |        1 |      1 | none recovered                                | none                                             |
|   2 | MIDAS    |         5 |        5 |       0 |        5 |      5 | uniform field                                 | `midas`                                          |
|   3 | ACHERON  |         2 |        2 |       1 |        1 |      1 | none recovered                                | `acheron`                                        |
|   4 | DION     |        30 |       28 |       1 |       29 |     29 | Dion live `$ABDC`                             | `dion-2-3`, `dion-transporter`                   |
|   5 | ATROPOS  |         2 |        2 |       1 |        1 |      1 | none recovered                                | none                                             |
|   6 | CLOTHO   |        17 |       17 |       0 |       17 |     17 | none recovered                                | `clotho`                                         |
|   7 | LACHESIS |         0 |        0 |       0 |        0 |      0 | Pulvin Mines live `$ABDC`                     | `lachesis`                                       |
|   8 | GAEA     |        33 |       28 |       5 |       28 |     28 | UR City live `$ABDC`; Chaldea Metropolis live | `gaea-ur-city-4-2`, `gaea-transporter`           |
|   9 | CRONUS   |         2 |        2 |       2 |        0 |      0 | none recovered                                | none                                             |
|  10 | CYCLOPES |         1 |        1 |       0 |        1 |      1 | none recovered                                | none                                             |
|  11 | ERIS     |        71 |       64 |       7 |       64 |     64 | first-world live `$ABDC`                      | `eris-spaceport-onfoot`, `eris-transporter-11-8` |
|  12 | SOLON    |         5 |        5 |       1 |        4 |      4 | none recovered                                | none                                             |
|  13 | THEON    |         4 |        4 |       1 |        3 |      3 | none recovered                                | `theon`                                          |
|  14 | VESTA    |        11 |       10 |       1 |       10 |     10 | Politburo City live `$ABDC`                   | `vesta-parliament-4-6`, `vesta-transporter`      |
|  15 | METIS    |         9 |        8 |       1 |        8 |      8 | none recovered                                | `metis-transporter`                              |
|  16 | LUCAN    |         2 |        2 |       2 |        0 |      0 | none recovered                                | `lucan`                                          |
|  17 | LOGOS    |         4 |        3 |       1 |        3 |      3 | none recovered                                | `logos-transporter`                              |
|  18 | AURORA   |         0 |        0 |       0 |        0 |      0 | none recovered                                | none                                             |
|  19 | TRITON   |         0 |        0 |       0 |        0 |      0 | none (unlandable gas planet, #1211)           | none (unlandable)                                |
|  20 | PAN      |         2 |        2 |       1 |        1 |      1 | none recovered                                | `pan`                                            |
|  21 | THALIA   |         2 |        1 |       2 |        0 |      0 | none recovered                                | none                                             |
|  22 | JUNO     |         0 |        0 |       0 |        0 |      0 | none recovered                                | none                                             |
|  23 | BACCHUS  |         6 |        4 |       3 |        3 |      3 | none recovered                                | `bacchus-transporter`                            |
|  24 | JASON    |         0 |        0 |       0 |        0 |      0 | none recovered                                | none                                             |
|  25 | TOLOSA   |         5 |        5 |       1 |        4 |      4 | none recovered                                | none                                             |
|  26 | PERSEUS  |         6 |        6 |       0 |        6 |      6 | none recovered                                | none                                             |
|  27 | MENTOR   |         8 |        7 |       2 |        6 |      6 | none recovered                                | `mentor-transporter`                             |
|  28 | SAPPHIRE |         0 |        0 |       0 |        0 |      0 | none recovered                                | none                                             |
|  29 | DAMOCLES |         0 |        0 |       0 |        0 |      0 | none recovered                                | `damocles`                                       |
|  30 | VOID     |         0 |        0 |       0 |        0 |      0 | none recovered                                | none                                             |

Totals: **241** resident instances, **210** takeable, **34** surface-located,
**195** interior-associated, **195** with a recovered placement, across **116**
distinct interior scene selectors.

The last five, Midas's, were placed when Midas began publishing its uniform field
([the Midas field](damocles-midas-field.md)), which took the count from 190 to 195.

The count rose again, from 139 to 190, when the islands no capture stands in began
publishing the workspace their authored stream replays
([groups no capture stands in](damocles-interior-resident-placement.md#groups-no-capture-stands-in)).

The placement count rose from 28 to 139 on 2026-09-25, when every captured structure
group was bound and each resident was read against the structure its own Floor binds
([interior residents in every captured workspace](damocles-interior-resident-placement.md)).
The paragraph below records the earlier step.

The placement count rose from 2 to 28 with
[#325](https://github.com/odogono/mercenary/issues/325): Vesta's ten interior
residents in cells `$64` and `$73`, and sixteen of Dion's nineteen in group `$02`.
Three Dion records decode a parent but place outside its extent, and the ten Dion
residents in groups `$1B` and `$1C` are bound to a static group record no capture
binds. See
[the Dion and Vesta structure-group research](damocles-dion-vesta-structure-groups.md).

### Bodies classified

- **Evidenced walkable, with a validated arrival pose (24):** MIDAS, ACHERON,
  DION, CLOTHO, GAEA, ERIS, THEON, VESTA, METIS, LUCAN, LOGOS, PAN, BACCHUS,
  MENTOR, DAMOCLES, since 2026-09-19 ICARUS, ATROPOS, CRONUS, CYCLOPES, SOLON,
  THALIA, TOLOSA and PERSEUS, and since 2026-12-07 LACHESIS ([#1211](https://github.com/odogono/mercenary/issues/1211)).
  Each has at least one live on-foot capture. **Twenty-two of them also have a
  recovered named 16×16 surface workspace** (all twenty-one from #172 plus
  LACHESIS's `PULVIN MINES`, group `$34`, origin `2644,153`, live-confirmed by
  #1211); MIDAS and DAMOCLES are the exceptions. MIDAS is a uniform field with
  no one window, and DAMOCLES's record binds the empty group `$00`
  ([the Midas field](damocles-midas-field.md)).
- **Residents but no recovered surface workspace and no arrival pose (0):**
  this class is now empty. The eight bodies that filled it — ICARUS, ATROPOS,
  CRONUS, CYCLOPES, SOLON, THALIA, TOLOSA and PERSEUS — were captured on
  2026-09-19. None gained a recovered surface workspace by being captured:
  every one still publishes a null `workspaceOrigin`, and CYCLOPES and PERSEUS
  still carry only interior-associated residents.
- **Evidenced unlandable gas planets (2):** TRITON (`$794D = $78` = 120,
  observed live in #1211) and JUNO (`$794D = $B4` = 180, decoded from the same
  table at `$00865C + 4·body`). Every frame, `$058F2C`–`$058F4E` computes
  atmospheric pressure `$7880 = ($794D × (256 − Y.hi)) >> 8` and above `$40`
  (64) branches to `$05581C`, raising system string 8 (`PRESSURE TOO HIGH -
  EMERGENCY ESCAPE ACTIVATED`) and forcibly launching the craft back toward
  space (`Y.hi ≤ 117` on TRITON; `Y.hi ≤ 163` on JUNO). Neither can reach an
  on-foot Pose on any ordinary route.
- **No resident records at all (8):** DIALIS, LACHESIS, AURORA, TRITON, JUNO,
  JASON, SAPPHIRE, DAMOCLES. No object is associated with these bodies in the
  first-world resident arrays. DAMOCLES and LACHESIS nonetheless have validated
  arrival poses, which is the clearest illustration that resident count says
  nothing about whether a body can be stood on.
- **Not a physical body (1):** VOID, source slot 30, the space-as-place
  sentinel.

These classes no longer partition the thirty physical bodies: DAMOCLES and
LACHESIS are in both the first and the fourth, and TRITON and JUNO are in both
the third and the fourth. Having a pose and having residents are independent
facts, and now that poses outnumber workspaces the two have come apart. The six
bodies still without a pose are TRITON and JUNO (unlandable gas planets) plus
DIALIS, AURORA, JASON and SAPPHIRE (featureless empty bodies, explicitly out of
scope for #1211).

**None of the resident classes is a landability claim.** A body with no
residents is not thereby unlandable (DAMOCLES and LACHESIS are both landable),
and a body with residents is not thereby walkable. Walkability is evidenced by a
live on-foot capture; unlandability is evidenced by the pressure cutoff at
`$058F2C`–`$058F4E` → `$05581C` observed live on TRITON.

## Validated on-foot arrival poses

Twenty-eight live captures put the player on foot on twenty-four different
bodies. Each pose is published in `payload/damocles/arrival-poses.json` with its
memstate hash. Four bodies carry two poses each, standing in different places.

**Every body that carries a resident object — plus DAMOCLES and LACHESIS (`PULVIN
MINES`) — now has an arrival pose.** The eight added on 2026-09-19 — ICARUS,
ATROPOS, CRONUS, CYCLOPES, SOLON, THALIA, TOLOSA and PERSEUS — were reached by
steered craft flight, flown by the project owner using the departure machinery
recovered under [#326](https://github.com/odogono/mercenary/issues/326). They
were not instrumented, so this note records the route and not a per-body flight
log. LACHESIS was added on 2026-12-07 ([#1211](https://github.com/odogono/mercenary/issues/1211))
by a deterministic breakpoint-chained flight from `dion-north-airborne.sav`
(`restricted/damocles-1211/`), standing in `PULVIN MINES` cell `$12` (`2646.41,
154.42`), live-confirming `$794E = $34`, `$7A6C = $025CF2`, `$ABDC`, and slot
205 (`$01D860` = `$7B0E`).

| Body     | Capture                 | Body selector | Camera X, Y, Z              | Yaw     | Bearing | Cell  | Workspace origin        |
| -------- | ----------------------- | ------------- | --------------------------- | ------- | ------- | ----- | ----------------------- |
| ICARUS   | `icarus`                | `$0004`       | `41058080, 63, 45187500`    | `$F9F0` | 354.38° | `$12` | `624,688` implied       |
| MIDAS    | `midas`                 | `$0008`       | `23494601, 63, 228950707`   | `$030C` | 94.22°  | `$B5` | `353,3482` field window |
| ACHERON  | `acheron`               | `$000C`       | `224298727, 63, 19757658`   | `$FD77` | 311.84° | `$33` | `3419,298` implied      |
| DION     | `dion-2-3`              | `$0010`       | `213288851, 63, 86343888`   | `$F620` | 11.25°  | `$32` | `3252,1314` confirmed   |
| DION     | `dion-transporter`      | `$0010`       | `213351262, 213, 87064898`  | `$EA17` | 8.09°   | `$E3` | `3252,1314` confirmed   |
| ATROPOS  | `atropos`               | `$0014`       | `2850183, 63, 14844268`     | `$03DC` | 167.34° | `$11` | `42,225` implied        |
| CLOTHO   | `clotho`                | `$0018`       | `158761083, 63, 19690965`   | `$F43F` | 202.15° | `$01` | `2421,300` implied      |
| LACHESIS | `lachesis`              | `$001C`       | `173435243, 63, 10120040`   | `$0202` | 0.70°   | `$12` | `2644,153` confirmed    |
| GAEA     | `gaea-ur-city-4-2`      | `$0020`       | `33847828, 63, 117602545`   | `$022F` | 16.52°  | `$24` | `512,1792` confirmed    |
| GAEA     | `gaea-transporter`      | `$0020`       | `17334574, 213, 50890231`   | `$E3AE` | 151.17° | `$88` | `256,768` implied       |
| CRONUS   | `cronus`                | `$0024`       | `168393898, 63, 57572209`   | `$FD2A` | 284.77° | `$55` | `2564,873` implied      |
| CYCLOPES | `cyclopes`              | `$0028`       | `228687896, 63, 94859970`   | `$FE15` | 7.38°   | `$22` | `3487,1445` implied     |
| ERIS     | `eris-spaceport-onfoot` | `$002C`       | `4681905, 63, 8940589`      | `$0600` | 0.00°   | `$87` | `64,128` confirmed      |
| ERIS     | `eris-transporter-11-8` | `$002C`       | `4946298, 1163, 8945118`    | `$E4C8` | 250.31° | `$8B` | `64,128` confirmed      |
| SOLON    | `solon`                 | `$0030`       | `260537593, 63, 91587189`   | `$FF8E` | 139.92° | `$11` | `3974,1396` implied     |
| THEON    | `theon`                 | `$0034`       | `166952347, 63, 218595213`  | `$0316` | 97.73°  | `$11` | `2546,3334` implied     |
| VESTA    | `vesta-parliament-4-6`  | `$0038`       | `71270097, 63, 20544365`    | `$0614` | 7.03°   | `$64` | `1083,307` confirmed    |
| VESTA    | `vesta-transporter`     | `$0038`       | `71269092, 3233, 20547167`  | `$E5B2` | 332.58° | `$64` | `1083,307` confirmed    |
| METIS    | `metis-transporter`     | `$003C`       | `165642616, 1413, 70288873` | `$EA26` | 13.36°  | `$60` | `2527,1066` implied     |
| LUCAN    | `lucan`                 | `$0040`       | `255428843, 63, 229920`     | `$01B7` | 334.34° | `$31` | `3896,0` implied        |
| LOGOS    | `logos-transporter`     | `$0044`       | `85098916, 703, 173702108`  | `$DEC2` | 68.20°  | `$24` | `1294,2648` implied     |
| PAN      | `pan`                   | `$0050`       | `27885887, 213, 117998423`  | `$07E7` | 171.21° | `$14` | `421,1799` implied      |
| THALIA   | `thalia`                | `$0054`       | `131432751, 63, 213614542`  | `$FFD1` | 163.48° | `$36` | `1999,3256` implied     |
| BACCHUS  | `bacchus-transporter`   | `$005C`       | `109020344, 63, 104496724`  | `$DC25` | 193.01° | `$82` | `1661,1586` implied     |
| TOLOSA   | `tolosa`                | `$0064`       | `179542265, 63, 103058305`  | `$0919` | 278.79° | `$12` | `2737,1571` implied     |
| PERSEUS  | `perseus`               | `$0068`       | `251624793, 63, 53968702`   | `$FBD4` | 164.53° | `$25` | `3834,821` implied      |
| MENTOR   | `mentor-transporter`    | `$006C`       | `185238283, 63, 18055367`   | `$DFCA` | 161.02° | `$79` | `2817,268` implied      |
| DAMOCLES | `damocles`              | `$0074`       | `16451637, 63, 214692179`   | `$085C` | 212.34° | `$00` | `251,3275` implied      |

Each pose is read from `$7A8E` (on foot), `$7AA8` (body selector), `$7A92` /
`$7A96` / `$7A9A` (camera longwords) and `$7AA2` with its `$7AC2` twin.

The cell is **read** from `$7B5C`, the engine's own current-surface-cell word —
the same word the resident-object matcher and the object-drop matcher already
compare against. It is not derived. Deriving it was the earlier method, and it
does not survive contact with twenty-four bodies: a 16×16 workspace is a window onto
a body surface that spans thousands of cells, only four window origins are
recovered, and a pose can stand in a second window of a body whose first window
is known.

Where an origin is recovered the derivation is kept as a cross-check, and it
still passes: twenty-six of the twenty-eight poses stand in a recovered window,
and in all twenty-six the camera longwords reproduce `$7B5C` exactly. Two of
them — `dion-transporter` and `eris-transporter-11-8` — were captured far from
the workspace note's own capture, so the origin is a property of the window, not
of the capture that first found it.

**Every pose but two is now anchored.** The captures themselves supplied the
origins: [#172](https://github.com/odogono/mercenary/issues/172) extracted the
live `$ABDC` workspace out of each pose's own memstate, taking recovered windows
from four to twenty-one across twenty bodies. See
[live surface workspaces beyond Eris](damocles-non-eris-workspaces.md).

`impliedWorkspaceOrigin` carries what each pose's longwords and cell imply, for
every pose. For the twenty-six anchored poses it equals the recovered origin.
For `midas` and `damocles` it is the only thing anchoring the cell, and the
payload says so rather than presenting an unanchored cell as a located one.
Those two are unanchored for a stated reason rather than for want of a capture:
their camera pair disagrees with the origin their own cell word implies, so
neither stands in a built workspace and the extractor refuses to place either.

**Since amended (#172, [the Midas field](damocles-midas-field.md)).** On MIDAS
the island-local cell wraps at 16 (`$054B76`), so the disagreement is the field's,
not the capture's. `midas` now publishes the window it stands in, `353,3482`,
which is congruent to the island origin `1729,938` modulo 16. `damocles` stays
unanchored: it stands outside the window of a record that binds the empty
group `$00`.

**The eight new cells agree with the catalogue, independently.** On each of
ICARUS, ATROPOS, CRONUS, CYCLOPES, SOLON, THALIA, TOLOSA and PERSEUS the cell
the engine reports at the pose equals the cell the catalogue's statically
decoded resident association already gave for a resident of that body — `$12`,
`$11`, `$55`, `$22`, `$11`, `$36`, `$12` and `$25` respectively. That is a live
reading meeting a static decode on eight bodies with no shared derivation. It
confirms the cell; it does **not** supply a workspace origin, a parent, or a
placement, and the residents on all eight remain unplaced. The same eight cells
are the ones the [guide checklist](damocles-guide-location-checklist.md) had
listed as secondary-source leads.

**`gaea-transporter` implied a Gaea window at `256,768`,** which was neither of
the two Gaea workspaces this note records at `512,1792`. The cell it reports,
`$88`, was corroborated three ways: the catalogue's own association for
transporter slot 70 is Gaea cell 136 = `$88`; the live resident array puts slot
70 within 216 units of the pose; and the player who captured it read "8-8" off
the location display. **That open item is closed.** The window is recovered, it
is `CHALDEA METROPOLIS`, and it carries its own area list — `BANK OF GAEA HQ`,
`MARILLION APARTMENTS`, `TRADE COMMISSION`, `MEGA TRADING` and `ESTATE AGENTS`.
It is a second window on one body, published at its own origin rather than
folded into UR CITY's.

The Eris pose is the one `web/damocles/eris.json` already carries as `start`;
the payload document republishes it beside the others. The yaw word is published raw and carries bits above
`$03FF`; only its low ten bits are the bearing, on the convention recovered in
[walk, board, flight](damocles-walk-board-flight.md).

**Six bodies have no arrival pose:** DIALIS, AURORA, TRITON, JUNO, JASON and
SAPPHIRE. Under [#1211](https://github.com/odogono/mercenary/issues/1211),
LACHESIS (`PULVIN MINES`) was captured on foot and published, while live flight
and `$058F2C`–`$058F4E` → `$05581C` established that TRITON (`$794D = $78`) and
JUNO (`$794D = $B4`) are unlandable gas planets whose atmospheric pressure
forces emergency escape once `Y.hi` falls to `117` and `163` respectively (see [the
island census](damocles-island-census.md)). The remaining four (DIALIS, AURORA,
JASON, SAPPHIRE) are featureless empty bodies explicitly kept out of scope.

Reaching the body is the part that was not bounded, and
[#326](https://github.com/odogono/mercenary/issues/326) has now attempted it on
an ordinary route. **Vehicle travel, which this programme originally excluded,
was brought into scope on 2026-09-18** once it became clear that every one of
the twenty-six captures depends on it. [Departure routes from a validated arrival
pose](damocles-arrival-routes.md) records what happened: the pinned Eris start
cannot leave Eris, because the one craft it can reach without a key is the
arrival ship and the board gate refuses that slot unconditionally
(`SHIP NOT REFITTED FOR FURTHER FLIGHT`, observed live). The three progressed
poses can — each restores with `EAGLE NINE S E` parked at the player's feet and
its key byte set, the laboratory boards it, and the departure chain that follows
(climb, `Esc`, space, arrival, landing) is recovered and driven live. Those
three poses, not the pinned start, are where the remaining captures begin.

In the event, flight supplied only part of the answer at first. **The
transporter network reaches eight bodies on foot,** and the poses published
before 2026-09-19 were captured in play by the project owner across both routes.
On 2026-09-19 the remaining eight resident-carrying bodies were taken by steered
craft flight, also in play: the laboratory's own approach controller still has
not converged, so what closed the gap was a human pilot using the recovered
machine, not an automated route. A pose no longer needs a
recovered workspace origin to publish: `location-ledger.py poses --payload`
reads the cell from the engine and states what anchors it, instead of refusing.

## A workspace is selected before the cell is interpreted

The native load path selects a structure-group record in `$794E` before it
rebuilds `$ABDC` and the 16×16 data at `$1E000`. An interior resident then
matches Association A byte 1 against that group, Association B byte 3 against
the current cell `$7B5C`, and uses Association B bytes 2 and 1 for level and
insertion-group traversal. The effective key is therefore
`(body, structure-group, cell, level, insertion-group)`, not the cell byte alone.
The body selector `$7AA8` classifies the resident but does not select the
workspace.

For Gaea, the 15 interior residents with group `$07` are bound to the live UR
City record: the first-world static group and the live Gaea capture agree on
`$794E=$07`, `$7A6C=$024402` and the rebuilt `$ABDC`. The other 13 are bound to
group `$0F`, and that group is **now bound to a live workspace too**:
`gaea-transporter` (#326) restores with `$794E=$0F`, `$7A6C=$024AB4` and an
`$ABDC` identical to the static decode, and its place list reads
`CHALDEA METROPOLIS`. The named-workspace gap this note recorded for group `$0F`
is closed. It persisted because group `$0F` is a different 16×16 window of Gaea —
the capture implies origin `256,768` against UR City's `512,1792` — so no capture
taken in UR City could ever have bound it. The complete slot inventory and
the probe hashes are in [Damocles workspace selection](damocles-workspace-selection.md).

The BIRMINGHAM ISLAND stream once plotted on Gaea at `(512, 1792)` is
structure group `$02`, which belongs to Dion's island ([#673](https://github.com/odogono/mercenary/issues/673)). The only Gaea map
at that phase is UR City, so 99 CHEVY stands in UR City's window, beside
HANTZENS NEW HOUSE at cell `$17`. See the dedicated research note for the load writes, resident
reads and the full Gaea consequence.

## Interior scenes

Every interior-associated resident needs the same four selectors matched before
the structure-association builder will place it: structure group
(Association A byte 1), insertion group (Association B byte 1), level
(Association B byte 2) and cell (Association B byte 3). The table below is the
complete inventory of the distinct `(body, group, cell, level)` scenes the
census requires, with the resident slots in each. All 116 scenes now bind a
parent, so every slot listed has a recovered placement; when this table was
first written, none did. None of these
selectors is by itself a building, Room, floor or named place.

| Body     | Group |  Cell | Level | Residents | Takeable | Slots               |
| -------- | ----: | ----: | ----: | --------: | -------: | ------------------- |
| ICARUS   | `$33` | `$12` | `$00` |         1 |        1 | 91                  |
| MIDAS    | `$38` | `$0D` | `$00` |         1 |        1 | 219                 |
| MIDAS    | `$38` | `$22` | `$00` |         1 |        1 | 36                  |
| MIDAS    | `$38` | `$23` | `$00` |         1 |        1 | 39                  |
| MIDAS    | `$38` | `$EB` | `$00` |         1 |        1 | 95                  |
| MIDAS    | `$38` | `$F7` | `$00` |         1 |        1 | 37                  |
| ACHERON  | `$06` | `$11` | `$00` |         1 |        1 | 99                  |
| DION     | `$02` | `$09` | `$00` |         2 |        2 | 50 51               |
| DION     | `$02` | `$22` | `$00` |         1 |        1 | 128                 |
| DION     | `$02` | `$33` | `$00` |         1 |        1 | 38                  |
| DION     | `$02` | `$A0` | `$00` |         3 |        3 | 154 195 204         |
| DION     | `$02` | `$B2` | `$00` |         1 |        1 | 109                 |
| DION     | `$02` | `$B2` | `$01` |         4 |        4 | 102 111 148 220     |
| DION     | `$02` | `$C2` | `$01` |         1 |        1 | 63                  |
| DION     | `$02` | `$DE` | `$00` |         3 |        3 | 14 101 234          |
| DION     | `$02` | `$E3` | `$01` |         1 |        0 | 66                  |
| DION     | `$02` | `$E3` | `$09` |         1 |        1 | 34                  |
| DION     | `$02` | `$E9` | `$00` |         1 |        1 | 135                 |
| DION     | `$1B` | `$06` | `$00` |         2 |        2 | 240 243             |
| DION     | `$1B` | `$06` | `$0A` |         1 |        1 | 198                 |
| DION     | `$1B` | `$41` | `$00` |         1 |        1 | 120                 |
| DION     | `$1B` | `$50` | `$00` |         1 |        1 | 77                  |
| DION     | `$1C` | `$06` | `$00` |         3 |        3 | 33 241 244          |
| DION     | `$1C` | `$06` | `$0A` |         1 |        1 | 196                 |
| DION     | `$1C` | `$30` | `$00` |         1 |        1 | 104                 |
| ATROPOS  | `$37` | `$11` | `$01` |         1 |        1 | 138                 |
| CLOTHO   | `$32` | `$01` | `$02` |         3 |        3 | 208 214 218         |
| CLOTHO   | `$32` | `$04` | `$0A` |         1 |        1 | 129                 |
| CLOTHO   | `$32` | `$11` | `$00` |         3 |        3 | 96 116 245          |
| CLOTHO   | `$32` | `$12` | `$00` |         2 |        2 | 216 247             |
| CLOTHO   | `$32` | `$12` | `$02` |         1 |        1 | 193                 |
| CLOTHO   | `$32` | `$12` | `$03` |         1 |        1 | 140                 |
| CLOTHO   | `$32` | `$12` | `$04` |         5 |        5 | 122 127 192 217 224 |
| CLOTHO   | `$32` | `$56` | `$00` |         1 |        1 | 139                 |
| GAEA     | `$07` | `$17` | `$00` |         5 |        4 | 64 84 141 197 205   |
| GAEA     | `$07` | `$21` | `$00` |         2 |        2 | 210 233             |
| GAEA     | `$07` | `$21` | `$0A` |         1 |        1 | 78                  |
| GAEA     | `$07` | `$25` | `$00` |         2 |        2 | 211 232             |
| GAEA     | `$07` | `$25` | `$0A` |         1 |        1 | 79                  |
| GAEA     | `$07` | `$29` | `$0A` |         2 |        2 | 152 163             |
| GAEA     | `$07` | `$31` | `$00` |         1 |        1 | 52                  |
| GAEA     | `$07` | `$39` | `$00` |         1 |        1 | 26                  |
| GAEA     | `$0F` | `$14` | `$00` |         3 |        3 | 28 90 103           |
| GAEA     | `$0F` | `$14` | `$01` |         1 |        1 | 98                  |
| GAEA     | `$0F` | `$65` | `$00` |         1 |        1 | 86                  |
| GAEA     | `$0F` | `$66` | `$01` |         4 |        4 | 27 125 229 239      |
| GAEA     | `$0F` | `$66` | `$0A` |         1 |        1 | 155                 |
| GAEA     | `$0F` | `$88` | `$01` |         2 |        1 | 70 191              |
| GAEA     | `$0F` | `$D4` | `$02` |         1 |        1 | 30                  |
| CYCLOPES | `$35` | `$22` | `$00` |         1 |        1 | 46                  |
| ERIS     | `$10` | `$03` | `$00` |         4 |        4 | 85 123 143 201      |
| ERIS     | `$10` | `$43` | `$00` |         1 |        1 | 113                 |
| ERIS     | `$10` | `$46` | `$00` |         3 |        3 | 45 60 61            |
| ERIS     | `$10` | `$46` | `$0A` |         2 |        2 | 41 76               |
| ERIS     | `$11` | `$14` | `$01` |         3 |        3 | 185 227 235         |
| ERIS     | `$11` | `$14` | `$02` |         2 |        2 | 48 207              |
| ERIS     | `$11` | `$14` | `$09` |         3 |        3 | 117 213 222         |
| ERIS     | `$11` | `$54` | `$01` |         3 |        3 | 40 186 223          |
| ERIS     | `$11` | `$73` | `$00` |         1 |        1 | 93                  |
| ERIS     | `$12` | `$12` | `$00` |         1 |        1 | 209                 |
| ERIS     | `$12` | `$29` | `$0A` |         1 |        1 | 158                 |
| ERIS     | `$12` | `$3F` | `$00` |         1 |        1 | 134                 |
| ERIS     | `$12` | `$5E` | `$00` |         1 |        1 | 136                 |
| ERIS     | `$12` | `$87` | `$00` |         1 |        1 | 183                 |
| ERIS     | `$12` | `$89` | `$00` |         2 |        2 | 118 151             |
| ERIS     | `$12` | `$89` | `$01` |         1 |        1 | 110                 |
| ERIS     | `$12` | `$89` | `$02` |         2 |        2 | 115 187             |
| ERIS     | `$12` | `$89` | `$0A` |         1 |        1 | 181                 |
| ERIS     | `$12` | `$8B` | `$0A` |         1 |        0 | 69                  |
| ERIS     | `$12` | `$99` | `$00` |         1 |        1 | 124                 |
| ERIS     | `$12` | `$B4` | `$00` |         1 |        1 | 105                 |
| ERIS     | `$12` | `$CF` | `$01` |         2 |        2 | 228 236             |
| ERIS     | `$12` | `$CF` | `$02` |         1 |        1 | 35                  |
| ERIS     | `$12` | `$CF` | `$0A` |         1 |        1 | 47                  |
| ERIS     | `$12` | `$E1` | `$0A` |         1 |        1 | 57                  |
| ERIS     | `$12` | `$E8` | `$00` |         1 |        1 | 182                 |
| ERIS     | `$12` | `$EC` | `$01` |         1 |        1 | 56                  |
| ERIS     | `$12` | `$FD` | `$00` |         1 |        1 | 131                 |
| ERIS     | `$14` | `$26` | `$00` |         1 |        0 | 65                  |
| ERIS     | `$14` | `$26` | `$01` |         1 |        1 | 180                 |
| ERIS     | `$14` | `$26` | `$0A` |         1 |        1 | 145                 |
| ERIS     | `$14` | `$47` | `$09` |         3 |        3 | 149 206 212         |
| ERIS     | `$14` | `$56` | `$03` |         3 |        3 | 75 80 81            |
| ERIS     | `$14` | `$56` | `$04` |         5 |        5 | 42 43 146 150 200   |
| ERIS     | `$14` | `$56` | `$0A` |         1 |        1 | 31                  |
| ERIS     | `$14` | `$66` | `$01` |         1 |        1 | 137                 |
| ERIS     | `$15` | `$77` | `$0A` |         1 |        1 | 157                 |
| ERIS     | `$15` | `$89` | `$01` |         3 |        3 | 44 237 238          |
| SOLON    | `$04` | `$11` | `$0A` |         4 |        4 | 55 59 88 246        |
| THEON    | `$09` | `$13` | `$00` |         2 |        2 | 100 242             |
| THEON    | `$09` | `$32` | `$00` |         1 |        1 | 82                  |
| VESTA    | `$05` | `$64` | `$00` |         1 |        1 | 215                 |
| VESTA    | `$05` | `$64` | `$01` |         3 |        3 | 184 225 230         |
| VESTA    | `$05` | `$64` | `$02` |         2 |        2 | 153 202             |
| VESTA    | `$05` | `$64` | `$03` |         1 |        1 | 108                 |
| VESTA    | `$05` | `$64` | `$0A` |         1 |        0 | 68                  |
| VESTA    | `$05` | `$73` | `$01` |         2 |        2 | 94 203              |
| METIS    | `$03` | `$31` | `$00` |         1 |        1 | 32                  |
| METIS    | `$03` | `$60` | `$09` |         4 |        3 | 67 133 226 231      |
| METIS    | `$03` | `$65` | `$00` |         3 |        3 | 87 106 114          |
| LOGOS    | `$08` | `$24` | `$03` |         1 |        1 | 142                 |
| LOGOS    | `$08` | `$24` | `$04` |         1 |        0 | 71                  |
| LOGOS    | `$08` | `$36` | `$00` |         1 |        1 | 121                 |
| PAN      | `$0C` | `$14` | `$01` |         1 |        1 | 190                 |
| BACCHUS  | `$18` | `$21` | `$00` |         1 |        1 | 130                 |
| BACCHUS  | `$18` | `$31` | `$00` |         2 |        2 | 147 221             |
| TOLOSA   | `$17` | `$12` | `$00` |         4 |        4 | 159 160 161 162     |
| PERSEUS  | `$16` | `$14` | `$0A` |         2 |        2 | 58 194              |
| PERSEUS  | `$16` | `$25` | `$00` |         2 |        2 | 107 126             |
| PERSEUS  | `$16` | `$64` | `$0A` |         2 |        2 | 97 199              |
| MENTOR   | `$1A` | `$12` | `$00` |         1 |        1 | 53                  |
| MENTOR   | `$1A` | `$34` | `$00` |         1 |        1 | 119                 |
| MENTOR   | `$1A` | `$44` | `$00` |         1 |        1 | 144                 |
| MENTOR   | `$1A` | `$45` | `$00` |         1 |        1 | 89                  |
| MENTOR   | `$1A` | `$56` | `$00` |         1 |        1 | 132                 |
| MENTOR   | `$1A` | `$79` | `$00` |         1 |        1 | 188                 |

## What is placed today

**195** residents have a recovered parent and a local placement. The last five were
Midas's, which stand in a structure Midas repeats over every cell of the Body; each is now
placed in the copy in its own cell ([the Midas field](damocles-midas-field.md)). See also
[interior residents in every captured workspace](damocles-interior-resident-placement.md#what-is-not-placed).
The two placed first, both Eris keys, were:

| Slot | Object           | Parent                                            | Local position    | Evidence                                                                    |
| ---: | ---------------- | ------------------------------------------------- | ----------------- | --------------------------------------------------------------------------- |
|  180 | KEY - 99 CHEVY   | `eris-structure-0251d7` (group `$14`, cell `$26`) | `-394, 200, 1846` | [resident object associations](damocles-resident-objects.md#key---99-chevy) |
|  183 | KEY- V.I.P. LIMO | `eris-surface-87` (Capital Spaceport region 1)    | `1038, 0, 789`    | [Capital Spaceport interior](damocles-spaceport-interior.md)                |

Both were placed by hand. Every other placement comes from the general binding.

Twenty-one of the 34 surface residents are takeable. Five of those stand on a
body with a recovered surface workspace — SUNSHADE (slot 92, Eris cell `$4C`),
RED BEACON (178, Eris `$29`), EXPLOSIVE (83, Gaea `$88`), BLUE BEACON (175,
Gaea `$88`) and RED BEACON LOCTR (54, Vesta `$44`) — and the other sixteen have
coordinates on a surface that has never been captured.

## Pickup-trigger objects and special items

The object-to-script trigger table at `$0543EC` names six resident slots, from
[the limo-key pickup note](damocles-limo-key-pickup.md#the-object-to-script-trigger-table).
All six are accounted for here, and all six now have a recovered placement.
Their mappings and responses were recovered by
[#317](https://github.com/odogono/mercenary/issues/317) — see
[the pickup-response note](damocles-pickup-responses.md).

| Slot | Object           | Trigger | Body  | Group / cell / level  | Parent                                     |
| ---: | ---------------- | ------: | ----- | --------------------- | ------------------------------------------ |
|  183 | KEY- V.I.P. LIMO |   `$02` | ERIS  | `$12` / `$87` / `$00` | `eris-surface-87`                          |
|  181 | KEY - EAGLE 9SE  |   `$05` | ERIS  | `$12` / `$89` / `$0A` | `eris-surface-89`                          |
|  151 | DAMOCLES FILE    |   `$06` | ERIS  | `$12` / `$89` / `$00` | `eris-surface-89`                          |
|   95 | MAGIC CRYSTAL    |   `$14` | MIDAS | `$38` / `$EB` / `$00` | `midas-the-midas-project-surface-2364-376` |
|  101 | AUTHORS COMPUTER |   `$0B` | DION  | `$02` / `$DE` / `$00` | `dion-surface-de`                          |
|   94 | CASH REGISTER    |   `$3E` | VESTA | `$05` / `$73` / `$01` | `vesta-surface-73`                         |

Slot 183 is reachable, delivered under #297 / #300, and so are the other five:
four with no door key carried and KEY - EAGLE 9SE carrying door key slot 38
([#1002](https://github.com/odogono/mercenary/issues/1002); see [a recovered
placement is not reachability](#a-recovered-placement-is-not-reachability)).
Cell `$89` is STATE OFFICE; its two residents were placed once every
captured structure group was bound
([interior residents in every captured workspace](damocles-interior-resident-placement.md)).

`CASH REGISTER` is placed in GUM STORE and `AUTHORS COMPUTER` in AUTHORS HOUSE by
[#325](https://github.com/odogono/mercenary/issues/325), the latter at
parent-local `(-1630, 38, -81)` on structure-group `$02` cell `$DE` instance slot 216. Both are reachable on foot: CASH REGISTER by lift to Floor 1, and AUTHORS
COMPUTER through an unkeyed side door, which overturns #362's answer for it.

The programme's three named special items are likewise accounted for, and all
three are now placed:

| Slot | Object    | Body  | Group / cell / level  | Parent                     |
| ---: | --------- | ----- | --------------------- | -------------------------- |
|  108 | BRIEFCASE | VESTA | `$05` / `$64` / `$03` | `vesta-surface-64`         |
|  157 | ANTIGRAV  | ERIS  | `$15` / `$77` / `$0A` | `eris-key-west-surface-77` |
|  158 | ANTIGRAV  | ERIS  | `$12` / `$29` / `$0A` | `eris-surface-29`          |

BRIEFCASE was placed in VESTA PARLIAMENT under #325. Slot 158 was placed once
every captured structure group was bound, and slot 157, in Key West, once the
islands no capture stands in published their workspaces
([interior residents in every captured workspace](damocles-interior-resident-placement.md#groups-no-capture-stands-in)).
The Solution Playthrough proposed in PR #997 takes the Key West ANTIGRAV and the
State Office KEY - EAGLE 9SE at these placements; it is a hypothesis checklist,
not evidence.

Both ANTIGRAV instances select the same source model `object-03f384` and are
distinct residents at distinct Eris cells; neither is a duplicate of the other.
BRIEFCASE sits in Vesta cell `$64`, the same cell as the validated Vesta
arrival pose.
[#325](https://github.com/odogono/mercenary/issues/325) places it at
parent-local `(337, 951, -210)` inside VESTA PARLIAMENT, on floor 3 of the
structure's 317-unit storey pitch. All three special items are reachable on foot
([#1002](https://github.com/odogono/mercenary/issues/1002)): both ANTIGRAVs with
no door key carried, by lift to Floor 10 of their islands' structures, and
BRIEFCASE by lift to Floor 3 carrying door key slot 34.

Nothing about capacity, refusal or reversible special-item effects is claimed
here. All three carry the ordinary takeable handling byte `$04`; their special
behaviour is a separate question and belongs to the programme's later slices.

## A recovered placement is not reachability

This ledger already insists a roster entry is not a location. The browser
verification for [#320](https://github.com/odogono/mercenary/issues/320) forces
the next distinction: **a recovered parent and local placement are not
reachability either.** In this note a resident is **reachable** when a player,
standing somewhere the port lets them stand, has it drawn and within selection
range, the 512 units inside which the nearest drawn resident is selected. This is
port reachability. The Working Authority has not been asked the same question
resident by resident, and nothing below claims it would agree.

Recounted on 2026-11-27 for
[#1002](https://github.com/odogono/mercenary/issues/1002), over all 195
placements, with upper Floors drawn (#484, #536), from the surface:

| Outcome                   | Count | Slots and structure                                                          |
| ------------------------- | ----: | ---------------------------------------------------------------------------- |
| With no door key carried  |   173 | every other placed resident                                                  |
| Carrying door key slot 31 |     3 | 64, 84, 197 (`gaea-ur-city-surface-17`, HANTZENS NEW HOUSE)                  |
| Carrying door key slot 32 |     1 | 47 (`eris-surface-cf`)                                                       |
| Carrying door key slot 33 |     5 | 102, 109, 111, 148, 220 (`dion-surface-b2`, NOVAGEN OFFICE)                  |
| Carrying door key slot 34 |     8 | 68, 108, 153, 184, 202, 215, 225, 230 (`vesta-surface-64`, VESTA PARLIAMENT) |
| Carrying door key slot 37 |     4 | 159–162, GOLD (`tolosa-surface-12`)                                          |
| Carrying door key slot 38 |     1 | 181, KEY - EAGLE 9SE (`eris-surface-89`, STATE OFFICE)                       |
| Not reachable             |     0 | —                                                                            |

**Every placed resident is reachable**, none with more than one key. Five of
the six pickup-trigger objects need no key; KEY - EAGLE 9SE needs slot 38. Of
the special items, both ANTIGRAVs need no key and BRIEFCASE needs slot 34.
Every key a reached structure's doors want — slots 30, 31, 32, 33, 34, 37 and
38 — is itself reachable with no key carried, so no key is locked behind its
own door.

**From the surface** means the player starts at a Floor 0 arrival Pose or by
Atlas Travel, and reaches every upper Floor by lift. Seven of the admitted Poses
stand on an upper Floor, six of them beside a Transporter. Starting from those
as well changes one row: VESTA PARLIAMENT's eight residents need no key, because
`vesta-transporter` stands inside the building past its keyed door. That is a
Transporter route, which this count excludes (see below).

### The method

`web/test/damocles-reachability.ts` builds a graph from the session's own
rules, and `web/test/damocles-body-aware.test.ts` pins both counts:

- **Surface travel is assumed, not walked.** The player is stood at every Floor
  0 arrival Pose and, by Atlas Travel, in the cell of every resident's parent.
  Atlas Travel stands in for the flight there; the 16×16 `goto` window of a
  Pose would leave out the Eris islands, Dion North and East, Chaldea and every
  copy of the Midas field. A cell centre the Atlas refuses is retried a
  quarter-cell away; one parent, `gaea-chaldea-metropolis-surface-65`, needed it.
- **A node is a region on a Floor**, plus one node for standing in the cell in
  no region. Regions connect where the clamp lets the eye leave its own box: at
  an edge another region's opposite edge lies on, into the first available
  region past it. The region boxes and the eye's clearance are the session's
  own (`workspaceBounds`, `clearanceFor`).
- **Selection applies only in the cell's central half.** Past it the region is
  cleared and the step stands unclamped; walking back in, the first available
  region at the point is selected. The graph uses that as an edge on Floor 0.
- **A region gated by an attachment is available while its door is open.** A
  door with a key byte opens only while that key is carried; a door without one
  opens on approach.
- **A lift links the Floors its Floor Table binds.** A ride arrives at the same
  X and Z with every door shut.
- **A resident counts where it is in range.** Some reachable region on its
  Floor must expose it, and a point of that region's inset box within the
  central half must lie within 512 units of it.
- **Keys are a fixed point.** Nothing is carried at first. Every door key that
  becomes reachable is carried, and the walk runs again until nothing changes.
  A keyed row names the keys without any one of which its residents are not
  reached.
- **Transporters are not counted.** The original game carries a player between
  them ([departure routes](damocles-arrival-routes.md)), but the port does not
  implement them, so they make nothing reachable here.

Every one of the 195 routes was walked once from the surface in a live session,
turning, walking, waiting at doors and riding lifts as a player would, and at
the end of each the resident was drawn within selection range. For 39 of them
another resident stood nearer, so the selection took that one first: four GOLD
stacked together, a BED beside a TABLE. The suite walks seventeen: the six
pickup-trigger objects, the three special items, door keys 30, 33 and 34 —
each of these twelve actually selected — and one resident behind keys 31, 32,
33, 34 and 37. It also walks one upper-Floor resident of each structure an
upper-Floor Pose stands in, by lift from the ground. A key is taken from afar
before a keyed walk, as the console's `get` does; where it is reached is the
graph's claim.

**The cell centre is one position.** A `goto` sweep over every cell of the
Pose windows draws only slot 183 of the six pickup-trigger objects
(`web/test/damocles-console.test.ts`). Reachability claims here are made
against the graph and the walked sessions, never against cell centres.

### What changed since #362

#362 measured 28 placed residents and found 9 reachable. Three things moved
that count:

| Then                                                                           | Now                                                                         |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| 167 residents had no recovered placement, slots 151 and 181 among them         | All 195 are placed                                                          |
| Only level 0 was drawn, so CASH REGISTER (slot 94, Floor 1) could not be       | Upper Floors are drawn; slot 94 is reached by lift                          |
| Five level-0 residents were behind keyed entrances whose keys had no placement | The keys are placed and reachable, and three of the five need no key at all |

The last row overturns part of a #362 finding. It found AUTHORS COMPUTER (slot
101), AUTHOR'S CHAIR (14) and AUTHORS DESK (234) in Authors House reachable only
through a region gated by an attachment, and counted every such region as shut.
The three need no key, but #1002 gave the wrong reason. It walked from the region
a cell-centre `goto` binds, selector 18, through the unkeyed door `$3F0`. Selector
18 is an inner room. Nothing walks into it from outside without passing the front
door.

### Authors House against the Working Authority (#1047)

The house has one way in from the street, and it needs DOOR KEY A. A player
outside can still reach all three objects without it, through the west wall.
Both answers come from live runs of `authors-house-probe.py` from the rehosted
`dion-2-3` pose, which carries slots 151, 181 and 183 and not key A.

**The front door needs key A.** The plan's regions connect to the outdoor regions
(flags `$D000`) only through selector 1, the doorway of the keyed entrance
`$3FC`. Every other doorway (`$3EC`, `$3F0`, `$3F4`, `$3F8`) joins two inner
rooms. In the live run, a player walking at the door without a door key is
held at the doorway's edge in selector 21, between local X −210 and −220. The door's latch stays 0 and the message bar
reads LOCKED. With key A (slot 30) written into the Carried Stack in their place, the latch
opens (`$01`, then `$FF`). The player walks through selectors 1 and 2 into 3, and
YOU'RE TRESPASSING - PLEASE LEAVE IMMEDIATELY shows. So the
[guide item list](damocles-guide-resident-list.md) is right that the house needs
key A, and the letter is the one the `$7AFB` base gives. Key A itself stands on
GAEA, in Chaldea Metropolis cell `04-13` on Floor 2, as both the guide and the
Catalogue's placement of slot 30 say.

**The three objects need no key.** Each is also inserted in the outdoor
selectors 26, 27, 28, 33 and 34. Selector 27 runs along the house's west wall,
and its inset edge stops a player at local X −2022. At Z −131, where the runs
stood, that is 372 units from the chair and 395 from the computer and the desk,
inside the 512-unit selection range. Walking east into that wall without a door key, carrying only slots
151, 181 and 183:

- the selection `$7B46` names 14, 101 or 234 at exponent 8 (`$7B42`);
- three Up presses take the chair, then the computer, then the desk;
- B boards the chair, because selector 27's flags have bit 14 set;
- L from the chair leaves the player at the chair's spot in selector 32, inside
  the house, and SECURITY SYSTEM ACTIVATED shows. From there the player walks on
  into selector 12, still without a door key.

So the port's count stands: all three are reachable with no key. The walked
route in `web/test/damocles-reachability.ts` is not the one a player has:
Atlas Travel stands it inside, in selector 18, rather than at the west wall.

The other two #362 cases stand. BENCH (slot 215) in Vesta Parliament still
needs its key, slot 34, from the surface, and RUBBISH BIN (109) in Novagen
Office still needs slot 33. Each building's ground Floor also has unkeyed doors,
but there every route to its residents crosses the keyed one.

## Residents with no location evidence

Twelve resident instances claim no body at all and are not locations. Their
Association B records are read from the on-foot capture, whose
`$63A8..$77A7` window hashes to
`9e71dcdc45aba40a7d6db0068f7e5e9076dff7226e31406eb4dffcc0474eae4c` — the same
value the pinned first-world and interior runs give.

| Slot | Object       | Takeable | Association B | Reading                                         |
| ---: | ------------ | -------- | ------------- | ----------------------------------------------- |
|    8 | NEUTRON FUEL | yes      | `$00000000`   | moving-object pool at rest — **resolved, #327** |
|   11 | ATTACK SHIP  | no       | `$00000000`   | moving-object pool at rest — **resolved, #327** |
|   15 | NEUTRON FUEL | yes      | `$00000000`   | moving-object pool at rest — **resolved, #327** |
|   74 | Object 74    | no       | `$FF000000`   | the special `$FF` slot                          |
|  248 | Object 248   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |
|  249 | Object 248   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |
|  250 | Object 248   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |
|  251 | Object 251   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |
|  252 | Object 251   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |
|  253 | Object 251   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |
|  254 | Object 254   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |
|  255 | Object 254   | no       | `$00000067`   | body byte `$00`; world-bound model slot         |

Slots 248–255 are the block the world's resident-object stream rewrites at
`$05503C`; the catalogue already records them as a world binding rather than a
resident fact.

Slots 8, 11 and 15 are **not** location gaps.
[#327](https://github.com/odogono/mercenary/issues/327) established that they are
the three driven entries of an eight-entry moving-object pool covering slots
8–15: slot 8 is the shot the player fires, slot 11 is the `ATTACK SHIP`, and
slot 15 is the shot that ship fires back. Each is placed at launch — the current
body byte `$7AC9` written into Association B byte 0 with byte 1 cleared, the
ordinary surface-resident form — and cleared again when its lifetime counter
expires or the encounter resolves. `$00000000` is their resting value, not an
absent placement.

Slot 8 is reachable in ordinary play: boarded (`$7AB0` non-negative) with the
fire button held, it was observed placed on ERIS as `$2C000000` and stepping
through a 32-step flight. Slot 15 and slot 11 additionally require the
persistent encounter gate `$070104`, which exactly one site in the program arms
— the TOLOSA body-briefing script at `$072B16`. Both were observed placed once
that word was set. The full path, its gates and the four probe cases are in
[the moving-object research](damocles-moving-objects.md); neither slot is
takeable in practice, because a moving object is out of reach for the whole of
its life and is cleared the moment that life ends.

A further fourteen slots — 9, 16–25, 29, 62 and 189 — bind the NULL model and
emit no instance. Twelve of them carry body byte `$00`; slots **62 and 189** are
the two VOID staging records, both holding Association B `$78010010`, which is
exactly the parked value the take handler and the later scene rebuild leave on a
carried object ([limo-key pickup](damocles-limo-key-pickup.md)). They are
neither objects nor location gaps.

Those readings reconcile the whole census: 23 records with body byte `$00`, two
`$78` VOID staging records and the one `$FF` slot, of which 12 emit an instance
and 14 do not.

## Delivery slices

Arrival coverage gates each delivery's admitted bodies, not the whole design
in [#318](https://github.com/odogono/mercenary/issues/318). Each admitted body
needs a validated arrival pose and the geometry, workspace, object placement and
behaviour evidence required by that delivery. A pose alone does not establish
playable content. Evidence-complete deliveries may proceed while
[#326](https://github.com/odogono/mercenary/issues/326) remains open for other
bodies; the full programme's coverage gaps remain explicit.

The [guide-backed location checklist](damocles-guide-location-checklist.md)
prioritised the eight then-unposed bodies with residents, and all eight are now
captured; the [guide item list](damocles-guide-resident-list.md) covers every
body with a floor marker per item. Their settlement names and coordinates are
secondary-source leads for verification, not recovered payload data or
permission to invent a standing position — agreeing with a live capture's cell
does not make a guide name a recovered place. The seven residentless unposed
bodies remain lower-priority coverage work.

| Slice                                                       | Evidence sufficient?         | What it rests on                                                                                                                                        |
| ----------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordinary take and drop on the Eris surface                  | **Yes**                      | First-world Eris workspace, the validated Eris pose, 34-record surface census                                                                           |
| Ordinary take and drop inside Capital Spaceport             | **Yes**                      | Slot 183 placement, region grammar, drop research (#312)                                                                                                |
| Body switch to DION / GAEA / VESTA at a pose                | **Yes**, for the pose itself | `payload/damocles/arrival-poses.json`; each pose is one standing position only                                                                          |
| Surface objects on DION / GAEA / VESTA                      | **Partly**                   | Coordinates exist; 99 CHEVY's authored/live Gaea map identity remains Unresolved                                                                        |
| Interior objects anywhere but the two Eris keys             | **Yes**, in the port         | All 195 interior residents placed and reachable, 22 of them with one door key (#1002); Authors House's three need no key, through its west wall (#1047) |
| Pickup-triggered responses beyond slot 183                  | **Yes**, in the port         | Responses recovered (#317) and implemented (#346); all five other objects placed and reachable, KEY - EAGLE 9SE with door key slot 38 (#1002)           |
| Interior objects with a recovered placement on DION / VESTA | **Yes**, in the port         | All placed and reachable; Novagen Office's five residents need door key slot 33 and Vesta Parliament's eight slot 34 (#1002)                            |
| Body switch to any of the other eighteen anchored bodies    | **Yes**, for the pose itself | `payload/damocles/arrival-poses.json`; each cell is engine-read and anchored to a recovered window (#172, #1211)                                        |
| Body switch to MIDAS or DAMOCLES                            | **MIDAS only**               | MIDAS's pose is anchored to its field window (#172); DAMOCLES binds no workspace                                                                        |
| Surface assemblies on the bodies #172 / #1211 recovered     | **Partly**                   | Twenty-two live workspaces and their place names; every interior resident on them placed                                                                |
| Any of the six unposed bodies                               | **No**                       | No surface workspace, no arrival pose (TRITON and JUNO are evidenced unlandable gas planets, #1211)                                                     |

### Bounded tasks this ledger identifies

Already owned, and this ledger supplies the target list rather than new scope:

- **#252** — Eris structure selectors. _Superseded: #252 is closed, and all four
  objects below are placed ([interior residents in every captured
  workspace](damocles-interior-resident-placement.md)); all four are
  reachable, KEY - EAGLE 9SE carrying door key slot 38 (#1002)._ Cells `$89` (KEY - EAGLE 9SE, DAMOCLES
  FILE), `$77` and `$29` (both ANTIGRAV) are the ledger's highest-value Eris
  cells; all four objects are unreachable until those selectors decode.
- **#172** — non-Eris surface structures and places. **Substantially delivered.**
  Seventeen of the eighteen bodies that had residents and no named workspace now
  have one, recovered from their own arrival-pose captures, together with
  thirty-seven recovered place names. MIDAS, the one holding a trigger object
  (MAGIC CRYSTAL, slot 95), turned out to need no capture: it is a uniform field
  replayed from the image, with all five residents placed. See
  [live surface workspaces beyond Eris](damocles-non-eris-workspaces.md) and
  [the Midas field](damocles-midas-field.md).

Additional research under #313, required by the deliveries that use it:

0. **Which regions of a non-Eris structure a player can walk into.**
   [#362](https://github.com/odogono/mercenary/issues/362), answered. Reading
   each resident's own published insertion pairs took Dion from nothing drawn to
   nine reachable residents, and the rule gating the rest is recovered: a keyed
   entrance opens while the matching door key is in the Carried Stack, and the
   cell names the key. The port honours it. What remained was not a gating
   question — the three keys involved had no recovered placement. _Superseded:
   all three keys (slots 30, 33, 34) are now placed
   ([interior residents in every captured
   workspace](damocles-interior-resident-placement.md)) and the port draws upper
   Floors (#484, #536); all three are reachable with no key carried, and
   #1002 found three of the five residents behind them need no key._ See [a recovered placement is not
   reachability](#a-recovered-placement-is-not-reachability).

1. **Remaining Gaea map identity and placement.** Runtime selection is decoded:
   group `$07` is tied to UR City, while group `$0F` is statically bound but has
   no proven named Gaea workspace. Surface 99 CHEVY is in UR City's window:
   the Birmingham alternative was Dion's group `$02` ([#673](https://github.com/odogono/mercenary/issues/673)). Further
   islands and authored disambiguation remain #172 / out of scope.
2. **Structure-group maps for DION and VESTA.** Delivered by
   [#325](https://github.com/odogono/mercenary/issues/325): the group-offset root
   traversal is done, all 24 scenes have a decoded parent, and Vesta's ten
   residents and Dion's group-`$02` residents are published with parents and
   parent-local placements, including AUTHORS COMPUTER, CASH REGISTER and
   BRIEFCASE. The seven Dion residents in groups `$1B` and `$1C` are bound to a
   static group record whose named workspace identity is unresolved, the same
   disposition #324 records for Gaea group `$0F`. _Since placed: Dion North
   (`$1B`) and Dion East (`$1C`) publish the workspace their authored stream
   replays ([groups no capture stands
   in](damocles-interior-resident-placement.md#groups-no-capture-stands-in))._
3. **Arrival poses for the remaining bodies.** Substantially advanced by
   [#326](https://github.com/odogono/mercenary/issues/326): coverage went from
   four bodies to fifteen, and to twenty-three on 2026-09-19. Departure is
   recovered and driven live, the transporter network is recovered and its ring
   resolved, and the payload publishes an engine-read cell for a body with no
   recovered workspace origin. **Every body carrying a resident is now posed**,
   so this item no longer gates any delivery on a resident-carrying body. What
   remains is the seven residentless bodies, each reachable only by a steered
   flight arrival, and an automated approach controller that still has not
   converged. See [departure routes](damocles-arrival-routes.md).

Resolved since this ledger was first written:

4. **Residence of slots 8 and 15.** Closed by
   [#327](https://github.com/odogono/mercenary/issues/327): both are entries in
   the moving-object pool, placed on the current body at launch and cleared at
   expiry. See [Residents with no location
   evidence](#residents-with-no-location-evidence).

## Coverage and remaining gaps

- `complete: false`. Six of the thirty physical bodies have no arrival pose:
  TRITON and JUNO are evidenced unlandable gas planets (#1211), and DIALIS,
  AURORA, JASON and SAPPHIRE are featureless empty bodies kept out of scope. Of
  the twenty-four bodies that do have a pose, **twenty-two now have a recovered
  16×16 workspace** (the twenty-one from #172 plus LACHESIS's `PULVIN MINES`
  from #1211) and their poses are anchored. MIDAS's pose is anchored to its
  uniform field's window. DAMOCLES's is the one that is not, because its record
  binds the empty group `$00`.
- All 195 interior-associated residents have a parent and a local placement
  (`location-ledger.py ledger`, recounted 2026-11-27 for #1001). No placement
  gap remains among residents that claim a body.
- Every placed resident is reachable in the port from the surface: 173 with no
  door key carried and 22 with one door key
  ([#1002](https://github.com/odogono/mercenary/issues/1002)). Surface travel
  between cells is assumed rather than walked, and Transporters are not
  counted. In the original, Authors House's front door needs key A, but its
  three residents are reached through the west wall without it (#1047).
- Workspace selection within a body is decoded, and both Gaea groups are now
  bound to a live workspace. Which structure a **level** selects is
  [recovered](damocles-level-structure-binding.md) and published as
  `levelBinding`.
- The static decode of Eris group `$12` does not reproduce `$ABDC` byte 1 for
  cells `$3C`–`$3F`. Every Eris capture agrees on the live bytes, so it is a
  decoder gap rather than gameplay state.
- Capacity, refusal behaviour, reversible special-item effects and the five
  unobserved pickup responses are outside this note and remain Fog for #313.
- No named place is asserted for any structure in this note. Where a parent
  exists it is named by its selectors, not by a building name.

## Provenance summary

| Fact                                                                            | Evidence                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Per-body resident counts and residence forms                                    | `payload/damocles/catalogue.json`; `location-ledger.py ledger`                                                                                                                                                                                                           |
| Residence-form decoding                                                         | [resident object associations](damocles-resident-objects.md)                                                                                                                                                                                                             |
| Twenty-eight on-foot arrival poses on twenty-four bodies                        | Twenty-eight Hatari memstates; `location-ledger.py poses` (including LACHESIS `PULVIN MINES`, #1211, retained at `restricted/damocles-1211/`)                                                                                                                            |
| TRITON (and JUNO) unlandable gas planets; TRITON altitude/underfoot colours     | Live Hatari descent + `$058F2C`–`$058F4E` → `$05581C` (`$794D = $78` / `$B4`) + controlled `$794D = 0` checkpoint (#1211), retained at `restricted/damocles-1211/`                                                                                                       |
| Eight bodies reached by steered craft flight                                    | Captured in play by the project owner, 2026-09-19; uninstrumented, so no flight log exists                                                                                                                                                                               |
| The eight new cells agree with the catalogue                                    | `$7B5C` at each pose against the statically decoded resident associations in `payload/damocles/catalogue.json`                                                                                                                                                           |
| Arrival cells                                                                   | The engine cell word `$7B5C`, cross-checked against the camera longwords on the twenty-six poses whose body has a recovered 16×16 workspace origin                                                                                                                       |
| The transporter ring and its eight bodies                                       | [departure routes](damocles-arrival-routes.md); catalogue slots 64–73                                                                                                                                                                                                    |
| Board gate, its refusals and the per-craft key byte                             | [departure routes](damocles-arrival-routes.md); `arrival-route-probe.py`                                                                                                                                                                                                 |
| Engine-read arrival cells agree with the workspace notes                        | [Dion](damocles-dion-workspace.md), [Gaea UR City](damocles-gaea-ur-city-workspace.md), [Vesta](damocles-vesta-workspace.md), [catalogue](damocles-catalogue.md)                                                                                                         |
| Gaea's two workspaces share an origin qualifier                                 | [Gaea UR City workspace](damocles-gaea-ur-city-workspace.md)                                                                                                                                                                                                             |
| Gaea group `$0F` is CHALDEA METROPOLIS                                          | `gaea-transporter`; `$7A6C=$024AB4` and an `$ABDC` identical to the static decode ([workspace selection](damocles-workspace-selection.md))                                                                                                                               |
| The association list is bound per level                                         | Vesta cell `$64` at levels 0 and 10 bind different structures; ten residents across six bodies resolve in the list bound at their own level                                                                                                                              |
| Six pickup-trigger slots                                                        | [limo-key pickup](damocles-limo-key-pickup.md#the-object-to-script-trigger-table)                                                                                                                                                                                        |
| Slot 183 is the only pickup-trigger object a cell-centre `goto` draws           | All-cell sweep of every admitted Body against the tracked payload; `web/test/damocles-console.test.ts`                                                                                                                                                                   |
| All 195 placed residents are reachable, 22 with one door key                    | Region graph built from the session's clamp, door-key, lift and selection-range rules over every Floor 0 arrival Pose and every parent's cell; all 195 routes walked once, seventeen pinned; `web/test/damocles-reachability.ts`, `web/test/damocles-body-aware.test.ts` |
| A resident's exposing regions are published per resident                        | `association.insertions` in `payload/damocles/catalogue.json`, resolved through the derived association-list root ([Dion and Vesta structure groups](damocles-dion-vesta-structure-groups.md#the-association-list-root-is-derived-not-tabulated))                        |
| The guide's "needs key" cells match the keyed entrances' letters, 3 cells for 3 | Secondary source only: [guide item list](damocles-guide-resident-list.md); `guide-resident-list-check.py`                                                                                                                                                                |
| Authors House: key A for the front door, none for its three residents           | Live runs of `research/damocles-st/scripts/authors-house-probe.py` (#1047), retained at `restricted/damocles-1047/`                                                                                                                                                      |
| Slots 248–255 are a world binding                                               | [catalogue](damocles-catalogue.md)                                                                                                                                                                                                                                       |

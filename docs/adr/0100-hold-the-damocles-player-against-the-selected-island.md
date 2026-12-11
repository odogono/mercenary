# Hold the Damocles player against the Selected Island

Accepted, 2026-12-11, for [#1288](https://github.com/odogono/mercenary/issues/1288). Amended the same day for [#1291](https://github.com/odogono/mercenary/issues/1291): Mercenary III holds it too, Body entry searches at once rather than clearing it, and both engines' Saves carry it; and for [#1295](https://github.com/odogono/mercenary/issues/1295): the frame the island changes reads the old island's cell. The Damocles Gameplay Session holds a **Selected Island**, as the engine does. It no longer asks which island is nearest the player each time a question is asked. `$0560F2` searches (`$056488`) only on Body entry, when nothing is selected, or when the island-local cell leaves the selected record's extent box. Inside that box it keeps the record, even where another origin is nearer. A Hatari probe on DION showed it: the same east-coast point of BIRMINGHAM ISLAND reads DION EAST and sea when poked directly, and BIRMINGHAM ISLAND and land when reached from that island's core (`research/damocles-st/scenarios/dion-island-selection-path-observed.json`). About 26 square cells of BIRMINGHAM ISLAND's land are nearer DION EAST's origin, and a stateless search calls all of it sea.

## Decision

- **The session holds the selection, and `coast/` steps it.** `selectIsland(surface, position, held)` keeps `held` while the floored island-local cell is in its extent box, and otherwise runs `nearestIsland`. The session keeps the Selected Island's id next to the Pose, so a rebuild of the same Body's surface keeps it. Callers pass it in explicitly, and `classifyPosition` takes it as an argument.
- **Only an aboard frame steps it.** The engine runs `$0560F2` in the aboard draw and, on foot, only on the disembark path `$057D1A`, which follows an aboard frame at the same position. So the session steps the selection after each craft pass on a Body, and nothing on foot moves it.
- **The player-facing questions read it:** the Land/Sea Answer (the ground plane's colour, the starfield and horizon cut, the landing's splash or leave, the leave refusal), the Island-Local Cell in the snapshot and a Drop's cell byte, the location-table walk, and the A TO Z COMPUTER's group.
- **Which island owns a fixed placement stays the nearest search.** Surface building, structure damage, door keys, a placement's cell byte and the model waves ask about a record that does not move, so they never depend on the player's path.
- **Body entry searches afresh.** A landing, a Body switch or Transporter hop, an Atlas Travel pin, a hop aboard and an authored cell teleport each start with nothing held, so the first question searches. The engine does not clear the word for later: `$059312` is `bsr $56488`, the search itself, after setting the group word `$794E` to `$FFFF` so the workspace is rebuilt. Holding nothing until the next question gives the same answer.
- **The Save carries it.** The original's Load (`$552A0..`) copies `$6140..$7E18` back, `$78A2` included, and does not search. Damocles's Save carries the Selected Island from schema 33 ([#1293](https://github.com/odogono/mercenary/issues/1293)), and a restore holds it. A Save captures the island the next question would read, so a Save made just after Body entry holds the island that search finds. An older record holds none, and its first question searches, as every restore did before.
- **The Pose frame stays the nearest island's (ADR 0095).** The frame only picks which whole-surface image the Pose is held in. Both origins lie within a few hundred cells of a position inside the Selected Island's extent box, so they pick the same image, and the frame is unchanged.

## Considered Options

- **Keep the stateless nearest search.** Simpler, but it calls BIRMINGHAM ISLAND's east coast sea and moves the Island-Local Cell to DION EAST there, where the engine does neither.
- **Save the Selected Island.** It matters only for a Save made in such a strip. This was first rejected for want of evidence that the engine keeps `$78A2` across a load; its Load routine does (#1291), so both Titles now save it (#1291, #1293).
- **Step it every frame, on foot too.** Engine frames on foot do not run the classifier, so this would search again where the engine keeps the record.

## Consequences

- The Arrival presentation classifies its shown pose with nothing held. That is the Body-entry answer.

## Mercenary III (#1291)

Mercenary III's classifier `$571A8` is `$0560F2`, relocated: its keep test `$571F4..$57202` matches `$05613E..$05614C` instruction for instruction, with the selected-record pointer at `$6F52`. Its Body entry (`$5A178..$5A1FE`) matches Damocles's 27 of 28 and searches at `$5A1F0`. It runs only in the two flight draws and on disembark. The one island difference is that a change of island calls `$4F0D8`, which binds the new island's workspace when its group differs, and then reinstalls the bus list (`$51BEE`) after every search. Its Load restores `$6F52` and rebuilds the workspace from the restored group without searching.

- **Dion holds one Selected Island, and the bound workspace follows it.** The Session State keeps the island's id. The workspace group, its origin, the land colour, the craft's collision boxes, the island services, the Land/Sea Answer and the Location Card all read it. After each craft pass over a Body the session keeps it while the craft stays in its extent box and otherwise searches, rebinding the workspace when the group changes and reinstalling the buses after any search.
- **Nothing on foot moves it.** Walking, and riding a bus or taxi, never search; the last aboard pass before disembarking did.
- **Body entry and authored teleports search at once**, as `$5A1F0` does.
- **The Save carries it** (schema 23), and a restore holds it without searching.
- **A fixed placement's island stays the nearest search**: a resident's workspace for placement, and the sessionless Dion Catalogue.

## The switch frame (#1295)

Both engines measure the player's island-local cell once a frame, before the classifier runs: Damocles's `$058F64` subtracts the held island's origin `$789A`/`$789E` into `$7A2C`/`$7A34`, and Mercenary III's `$59CE4` subtracts `$6F4A`/`$6F4E` into `$70C2`/`$70CA`. When the classifier then searches and selects another island, the search's tail (`$056464`, `$5751A`) installs the new origin (`$04EB46`, `$4F0D8`) but does not measure the cell again. So on that one frame the old island's cell is tested against the new island's boxes and coastline, and the answer it publishes (`$78A6`, `$6F56`) holds until the next frame's classify. Body entry (`$059316`, `$5A1F4`) and the disembark path (`$057D16`, `$58DDA`) measure the cell afresh before classifying, so neither shows it.

- **Both Titles reproduce it.** `classifyPosition` takes the island the cell is measured from. Each session remembers, for the frame, the island a craft step switched away from; Damocles's published Land/Sea Answer and leave refusal, and Dion's `$6F56` owner, read it. The landing's splash or leave measures afresh.
- **Evidence.** A Damocles probe (`research/damocles-st/scenarios/dion-island-switch-frame-observed.json`) captured the classify that first holds the new island on three switches on DION: every one read sea with the cell measured from the old origin, and core a few frames later. Mercenary III's `island-selection-002` captures (#1291) show the same on every switching step.
- **Where it shows.** A flight from DION NORTH onto BIRMINGHAM ISLAND's north coast crosses the bisector over land, and the switch frame reads sea there. On the other multi-island Bodies the islands lie far enough apart that the switch happens over open sea, where both readings agree.
- **Not modelled:** Damocles's snap-back after a sea answer masked by the Body's `$794A` (`$059690..$0596C4`), which the session does not model on any frame, and a Save made on the switch frame, which resumes with the cell measured afresh.


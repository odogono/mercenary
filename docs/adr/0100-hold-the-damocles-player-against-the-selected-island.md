# Hold the Damocles player against the Selected Island

Accepted, 2026-12-11, for [#1288](https://github.com/odogono/mercenary/issues/1288). The Damocles Gameplay Session holds a **Selected Island**, as the engine does. It no longer asks which island is nearest the player each time a question is asked. `$0560F2` searches (`$056488`) only on Body entry, when nothing is selected, or when the island-local cell leaves the selected record's extent box. Inside that box it keeps the record, even where another origin is nearer. A Hatari probe on DION showed it: the same east-coast point of BIRMINGHAM ISLAND reads DION EAST and sea when poked directly, and BIRMINGHAM ISLAND and land when reached from that island's core (`research/damocles-st/scenarios/dion-island-selection-path-observed.json`). About 26 square cells of BIRMINGHAM ISLAND's land are nearer DION EAST's origin, and a stateless search calls all of it sea.

## Decision

- **The session holds the selection, and `coast/` steps it.** `selectIsland(surface, position, held)` keeps `held` while the floored island-local cell is in its extent box, and otherwise runs `nearestIsland`. The session keeps the Selected Island's id next to the Pose, so a rebuild of the same Body's surface keeps it. Callers pass it in explicitly, and `classifyPosition` takes it as an argument.
- **Only an aboard frame steps it.** The engine runs `$0560F2` in the aboard draw and, on foot, only on the disembark path `$057D1A`, which follows an aboard frame at the same position. So the session steps the selection after each craft pass on a Body, and nothing on foot moves it.
- **The player-facing questions read it:** the Land/Sea Answer (the ground plane's colour, the starfield and horizon cut, the landing's splash or leave, the leave refusal), the Island-Local Cell in the snapshot and a Drop's cell byte, the location-table walk, and the A TO Z COMPUTER's group.
- **Which island owns a fixed placement stays the nearest search.** Surface building, structure damage, door keys, a placement's cell byte and the model waves ask about a record that does not move, so they never depend on the player's path.
- **Body entry clears it, and Saves do not carry it.** A restore, a landing, a Body switch or Transporter hop, an Atlas Travel pin, a hop aboard and an authored cell teleport each start with nothing held, so the first question searches, as `$059312` does. The Save format is unchanged.
- **The Pose frame stays the nearest island's (ADR 0095).** The frame only picks which whole-surface image the Pose is held in. Both origins lie within a few hundred cells of a position inside the Selected Island's extent box, so they pick the same image, and the frame is unchanged.

## Considered Options

- **Keep the stateless nearest search.** Simpler, but it calls BIRMINGHAM ISLAND's east coast sea and moves the Island-Local Cell to DION EAST there, where the engine does neither.
- **Save the Selected Island.** It would matter only for a Save made in such a strip, and no evidence shows the engine keeps `$78A2` across a load. If a Hatari load test shows it does, a schema bump can add it.
- **Step it every frame, on foot too.** Engine frames on foot do not run the classifier, so this would search again where the engine keeps the record.

## Consequences

- Dion still asks the nearest search each frame. Mercenary III's classifier matches `$0560F2` but for the island-change branch, and its Body-entry call is not yet compared, so Dion's adoption is [#1291](https://github.com/odogono/mercenary/issues/1291).
- The Arrival presentation classifies its shown pose with nothing held. That is the Body-entry answer.

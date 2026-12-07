# Keep Damocles's recovered Arrival outside Save state

Accepted, 2026-12-07. Unlike Targ's cracked C64 Reference Build, Damocles's Atari ST Working Authority contains the full opening landing sequence and the 15-message `script070110` briefing, ticking the Impact Clock down from the title-screen deadline (`-15560`) to the on-foot handover at Capital Spaceport (`02-47-28`). Even though Damocles's Arrival is recovered rather than authored, we keep it in [ADR 0032](0032-play-an-authored-arrival-over-the-opening-script.md)'s mold: pre-handover Browser Shell presentation outside Damocles Session State and Save Snapshots, skippable straight to the exact `02-47-28` Capital Spaceport handover state so watching and skipping produce identical New Game Save Snapshots.

## Considered Options

- **Run the opening inside `DamoclesSession` as Save state:** Start New Game at `-15560` and persist mid-intro flight/script progress in Damocles Save Snapshots. Rejected because saving mid-intro adds no gameplay value, complicates Save validation and schema migrations for an opening sequence, and forces every New Game playthrough and built start to account for pre-handover state.
- **Keep Damocles's Arrival outside Save state (chosen):** Present the recovered sequence and `script070110` before handing control to `DamoclesSession` at `02-47-28`, with a Skip path guaranteed to land on the identical handover snapshot.

## Consequences

- `CONTEXT.md`'s **Arrival** definition widens beyond Targ's authored recreation to cover recovered pre-handover openings as well.
- Reloading mid-Arrival restarts the Arrival rather than resuming partway through it; once handover occurs, Session Resume and Saves behave unchanged.
- Existing Damocles New Game playthroughs keep the exact `02-47-28` handover contract once they skip the Arrival.

# NorthTalk migration plan

[ADR 0101](../adr/0101-share-northtalk-across-the-titles.md) sets the behaviour for all three Titles. This plan describes the work ahead. At the start of the migration only Targ runs Talk Scripts.

## 1. Extract the shared host from Targ

[TalkHost](../../web/src/talk/host.ts) now owns NorthTalk Group creation, loading, execution, dialogue, input, reaction limits and continuation storage. Each Gameplay Session has one Group. [Targ's adapter](../../web/src/talk/targ.ts) supplies its event vocabulary, World Port, sound, Surface Region owners and Benson Display. It imports the [common dialogue library](../../web/src/talk/dialogue.talk) under its existing name, `benson`. Keep the source unchanged through this phase because even a comment edit changes the library identity in Saves.

The [host](../../web/test/talk-host.test.ts), [World Port](../../web/test/talk-world-port.test.ts), [Surface Region](../../web/test/talk-regions.test.ts) and [reaction](../../web/test/world-reactions.test.ts) tests cover existing Targ behaviour. The [shared host tests](../../web/test/shared-talk-host.test.ts) exercise another Title's display, event and fuel limits, script-owned objects and restoration during a timed wait. Phase 2 changes how the shared host restores a scrolling prompt.

## 2. Adopt the new behaviour in Targ

Targ uses the shared host with Save schema 26. NorthTalk stores the pending display calls. The [host](../../web/src/talk/host.ts) stores their order, the number of lines started in the first call and the visible question with any early answer. It adopts the calls on Load so the [Benson Display](../../web/src/benson/display.ts) can continue from its saved position. If restoring would discard a Run, pending call or message, the player can start a New Game or load a different Save. Automatic checkpoints leave a refused Session Resume intact until then.

For a conversation that depends on the world, use `ask display to turn and wait` before checking eligibility. If the Run speaks immediately it keeps its place. A prompt should lead straight to a `wait for` that accepts Player Input. The timeout starts after the reading hold. Recheck eligibility before committing the result.

Reuse these checks for both sequels.

| Scenario | Required outcome |
| --- | --- |
| Two Runs ask questions while a report plays | Finish the report, then take one question at a time. Only the visible question receives an answer. |
| A system message arrives as the question scrolls | The question stays visible. Accept an early answer once. With no early answer, give the full timeout after the reading hold. |
| A queued conversation becomes stale | Recheck its conditions before speaking. A later eligible interaction can still occur. |
| Two Runs reach the same delivery, or a purchase is interrupted | Pay once. Charging for a ship and securing its delivery happen together. |
| Save during scrolling, a reading hold, an answer timeout or a queued report | Compare the restored display, input, remaining waits and subsequent effects with uninterrupted play. Repeat through Session Resume. |
| A script or library changes between Save and Load | Restore compatible state. Refuse an unsafe continuation without changing the current session or stored record. |
| A script faults or a chain of short Runs exhausts the Reaction Budget | Identify the script and event, stop the session and preserve the last good Save and Session Resume. |

The [ship rental](../../web/test/commerce-talk.test.ts) and [delivery](../../web/test/deliveries-talk.test.ts) tests exercise leaving and returning before dialogue finishes. The [host tests](../../web/test/talk-host.test.ts) compare Save and Session Resume with uninterrupted play. The [reaction tests](../../web/test/world-reactions.test.ts) check that a fault preserves the last checkpoint.

## 3. Migrate Damocles

The [candidate host](../../web/src/damocles/talk/host.ts) runs six Talk Scripts in a separate test world. Its [coverage map](../../web/src/damocles/talk/scripts.ts) names all 63 original triggers. The [comparison tests](../../web/test/damocles-talk.test.ts) check the trigger identities and compare the visible row, scroll position, reading hold, sound cues and balance with the original interpreter on every frame of each trigger's uninterrupted run. Separate tests check the candidate across Saves, departures and overlapping conversations.

| Talk Script | Original triggers (decimal) | Behaviour covered |
| --- | --- | --- |
| [Pickups](../../web/src/damocles/talk/pickups.talk) | 2, 5, 6, 11, 20, 62 | One response per object, including the V.I.P. Limo key delay |
| [State Office](../../web/src/damocles/talk/stateOffice.talk) | 3, 4 | Welcome, all four offers, refusal, timeouts, Door Key A and the promised reward |
| [Other locations](../../web/src/damocles/talk/locations.talk) | 7–10, 12, 13, 28–31, 61, 63 | Notices, gifts, losses, lottery draws and the casino bet |
| [Landings](../../web/src/damocles/talk/landings.talk) | 32–41, 43–59 | Gazetteers, silent draws and repeat encounters on TOLOSA |
| [Computers](../../web/src/damocles/talk/computers.talk) | 1, 42 | The unravelling and the warning on opening the Author's Computer |
| [Wishes and endings](../../web/src/damocles/talk/endings.talk) | 14–19, 21–27, 60 | Disasters, impact, Wish responses and both rewards |

Preserve the Damocles Display's alignment by keeping the dialogue's leading and trailing spaces. An empty string clears the row for one second. The [shared `clear` command](../../web/src/talk/dialogue.talk) sends ten spaces, so the [display adapter](../../web/src/damocles/talk/display.ts) holds the blank row for a full four seconds after the Limo directions and Lloyds' reward.

### When another script is busy

The [original launcher](../../web/src/damocles/script.ts) discarded events for triggers without the queue bit while busy, leaving those triggers armed. It kept only the latest queueable trigger. A player could miss a pickup response entirely or lose a pending briefing to a later event.

Under ADR 0101 we retire both rules. Runs can start together and their dialogue waits in order, keeping each report together. The [display tests](../../web/test/damocles-talk.test.ts) exercise pickups 2, 6, 11, 20 and 62, welcome 3 and computer warning 42 behind the Eagle instructions. They also check that briefing 4 keeps its place ahead of pickup 5. Location and landing scripts still check eligibility where needed.

Check the current visit when a queued location notice reaches the display and again before accepting an answer. Leaving before a casino answer takes effect cancels it. Once the draw happens, leaving during the result cannot avoid a loss or forfeit a win. The gift and debt notices also settle once they have started. A lottery winner must still hold the ticket at payout.

### Session integration

The [Gameplay Session](../../web/src/damocles/session.ts) now owns the [balance, extra carried flags, encounter gate and noise cursor](../../web/src/damocles/gameplay.ts). The original interpreter takes these facts as input to each transition. The current Save format still stores them under `script`. NorthTalk's [World Port](../../web/src/damocles/talk/worldPort.ts) uses the same operations in the candidate tests. Accepting an assignment records the promised credits and grants Door Key A together. A later Take or Drop can settle the carried flag without changing the agreement.

The candidate's [World Port](../../web/src/damocles/talk/worldPort.ts) adapts the live session and holds no copy of its state. Only the test session currently implements `DamoclesTalkSession`. At the production switch, the new Save and Session Resume schema must store and validate `assignmentCredits` with the session's gameplay facts. This replaces the original interpreter's proposed BCD reward and acceptance bit. Zero means no agreement. Preserve the amount even if the player has since dropped the key.

Both engines use the same [message timing and document paging](../../web/src/damocles/messages.ts). A Read waits for the display, including the answer wait for a NorthTalk prompt. An ordinary system message that arrives while the question owns the row is dropped. A BOOK action takes the frame in which the final block finishes. Waiting dialogue resumes on the next frame. The session checks the MAGIC CRYSTAL again before granting the Wish.

The production Gameplay Session still runs the original engine. Next, connect the candidate to the session's live World Events, input, location and inventory queries, Wish handling and Save storage. Use the [in-play offer tests](../../web/test/damocles-first-offer-play.test.ts) to verify key access after pressing Y during the scroll and restoring through both Save and Session Resume. Run the checks below before switching. The pre-play Arrival stays in the Browser Shell under [ADR 0099](../adr/0099-keep-damocles-arrival-outside-save-state.md).

## 4. Migrate Mercenary III

Use the [production Dion session](../../web/src/dion/tourcraftSession.ts) and [Dion guide](../agents/dion.md). Start with [TOLOSA's first and repeat Taxi rides](../../web/test/dion-driver-scripts.test.ts). Verify that queued Driver Script lines can expire on leaving a Taxi and that a one-time exchange cannot play twice.

Cover the opening, pickup and location responses, other Driver Scripts, TOURCRAFT flights, registration, voting and campaign outcomes. Verify name entry and cursor restoration, campaign changes used by the simulation, and dialogue across flight transitions. Preserve simulation phase through Save and Session Resume. Separate the decoded programmes from the service, route and flight data still needed by the session.

## Before each Title switches

1. Check a coverage map against the original entry inventory. Link each entry to a Talk Script and outcome test, or give the reason for retirement. Start from [Targ's replacements](../../web/src/talk/scripts.ts), [Damocles's 63 active triggers](../../web/src/damocles/scripts.ts) and [Dion's 122 admitted entries](../../web/test/dion-location-triggers.test.ts). Derive coverage from the identities so an equal count cannot hide a missing entry.
2. Exercise each family in tests as it is ported. Run the complete candidate session through the [Solution Playthrough harness](../../web/playthrough/README.md) on almere and compare with the Title's Gap Ledger. Investigate every lost step and verify the agreed outcomes before switching.
3. Switch the sequel's production session and Save schema together. Verify that old Saves are refused with New Game guidance and that the browser no longer loads the old interpreter. Retain useful comparisons under tests. Recheck all three Titles when the shared host changes.

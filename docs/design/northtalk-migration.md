# NorthTalk migration plan

[ADR 0101](../adr/0101-share-northtalk-across-the-titles.md) sets the behaviour for all three Titles. Targ, Damocles and Mercenary III now run Talk Scripts on the shared NorthTalk host.

For new work, see [Writing Talk Scripts](northtalk-authoring.md).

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

The [Damocles host](../../web/src/damocles/talk/host.ts) runs six Talk Scripts in the Gameplay Session and in a separate comparison world. Its [coverage map](../../web/src/damocles/talk/scripts.ts) names all 63 original triggers. The [comparison tests](../../web/test/damocles-talk.test.ts) check the trigger identities and compare the visible row, scroll position, reading hold, sound cues and balance with the original interpreter on every frame of each trigger's uninterrupted run. Separate tests check the scripts across Saves, departures and overlapping conversations.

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

The [original launcher](../../web/test/damocles-original/script.ts) discarded events for triggers without the queue bit while busy, leaving those triggers armed. It kept only the latest queueable trigger. A player could miss a pickup response entirely or lose a pending briefing to a later event.

Under ADR 0101 we retire both rules. Runs can start together and their dialogue waits in order, keeping each report together. The [display tests](../../web/test/damocles-talk.test.ts) exercise pickups 2, 6, 11, 20 and 62, welcome 3 and computer warning 42 behind the Eagle instructions. They also check that briefing 4 keeps its place ahead of pickup 5. Location and landing scripts still check eligibility where needed.

Check the current visit when a queued location notice reaches the display and again before accepting an answer. Leaving before a casino answer takes effect cancels it. Once the draw happens, leaving during the result cannot avoid a loss or forfeit a win. The gift and debt notices also settle once they have started. A lottery winner must still hold the ticket at payout.

### Session integration

The [Gameplay Session](../../web/src/damocles/session.ts) owns the [balance, extra carried flags, encounter gate and noise cursor](../../web/src/damocles/gameplay.ts). The [NorthTalk engine](../../web/src/damocles/talk/engine.ts) reads live inventory, location and landing state. It delivers one event when a visit changes, including departures. The [World Port](../../web/src/damocles/talk/worldPort.ts) records the promised credits and grants Door Key A together. A later Take or Drop can settle the carried flag without changing the agreement.

[Schema 34](../../web/src/damocles/save.ts) saves the last visit, gameplay facts, display and NorthTalk continuation together. `assignmentCredits` stores the agreed amount even after the player drops the key. Zero means no agreement. Earlier interpreter frames cannot resume in NorthTalk. The [Browser Shell](../../web/src/damocles/boot.ts) preserves a refused Session Resume until the player confirms New Game or loads a compatible Save.

NorthTalk uses the existing [message timing and document paging](../../web/src/damocles/messages.ts). A Read waits for the display, including the answer wait for a NorthTalk prompt. An ordinary system message that arrives while the question owns the row is dropped. A BOOK action takes the frame in which the final block finishes. Waiting dialogue resumes on the next frame. The session checks the MAGIC CRYSTAL again before granting the Wish.

The [in-play offer tests](../../web/test/damocles-first-offer-play.test.ts) walk into the office and press Y during the scroll. Both Save and Session Resume must grant the key on the same frame as uninterrupted play and sound the answer once. The pre-play Arrival stays in the Browser Shell under [ADR 0099](../adr/0099-keep-damocles-arrival-outside-save-state.md).

Run the production session on almere from the repository root with `scripts/remote-run.sh --pull -- env PLAYTHROUGH_UNBROKEN=1 bun run test:playthrough --project=damocles`. [Built starts](../../web/playthrough/damocles/talkStart.ts) play the State Office and Eagle responses to reconstruct the Script Variables. An accepted offer promises the 20 million negotiated in Chapter 1. Chapter 4 checks that payment alongside Lloyds’ reward.

The candidate passed all 47 browser tests on almere on 2026-12-14. The production session repeated that result on 2026-12-15. All 123 steps in 45 chapters matched the [committed Gap Ledger](../research/damocles-solution-playthrough-ledger.json), including the 23 steps of the Unbroken Run. Both space steering checks passed. No chapter reported a page error.

The [browser tests](../../web/e2e/damocles.e2e.ts) check the production imports and recovery from an incompatible Session Resume. The original interpreter and trigger table live under tests.

## 4. Migrate Mercenary III

The [production Dion session](../../web/src/dion/tourcraftSession.ts) uses NorthTalk. The [original interpreter](../../web/test/dion-original/tourcraftNarrative.ts) lives under tests for comparisons. Follow the [Dion guide](../agents/dion.md) for its service and flight data.

The [Dion adapter](../../web/src/dion/talk/engine.ts) runs the [seven Talk Scripts](../../web/src/dion/talk/scripts.ts) in one [host](../../web/src/dion/talk/host.ts). The [entry comparisons](../../web/test/dion-talk.test.ts) check the exact set of 122 original entries and compare messages, head turns, gameplay flags and effects on representative paths. They also resume a registration card and an unanswered, accepted or declined bank offer. The simulation still owns the card, fleet and flight transitions. The [World Port](../../web/src/dion/talk/worldPort.ts) exposes campaign facts, payments, encounters and other effects to the scripts.

The scripts import shared questions, poll updates and timing from the [Dion library](../../web/src/dion/talk/dion.talk). Its `deferFor` handler represents a delayed follow-up ($26) with a deadline. During that wait the simulation can dispatch a ballot. Ordinary pauses between lines and head turns keep the foreground. The comparison checks which lines precede each release of flag 6, then continues through the delayed messages. It checks the speaking flag (13) as each nonblank line begins across all 122 entries. Announcements such as election results leave the face idle. The display queue preserves that distinction across Save and Resume.

The browser and the Solution Playthrough harness use the same adapter. It reads the service data and Driver Script records without decoding the original programmes. Schema 24 stores the NorthTalk continuation, pending events, buffered answer and ride state. Earlier Saves are refused with New Game guidance. A refused Session Resume stays in storage until the player confirms New Game or loads a compatible Save.

To reproduce the comparison from the repository root, run

```sh
scripts/remote-run.sh --pull -- env PLAYTHROUGH_UNBROKEN=1 bun run test:playthrough --project=dion
```

On 15 December 2026 the candidate matched all 48 steps across the 18 chapters of the [Dion Gap Ledger](../research/dion-solution-playthrough-ledger.json) with no page errors. All 18 chapters passed in one run after restoring the opening's final 200-tick blank message. Comparing only until flag 6 cleared had missed it. The host also releases the bar between Bil's calls for help in Tax Swindle. His reminders continue until the player puts him down.

On 16 December 2026 the production session matched all 48 outcomes with no page errors across the full run and a Chapter 10 rerun. Seventeen chapters passed on the first run. After two retries stalled at the same position on the final crossing, the [flight harness](../../web/playthrough/dion/flight.ts) began repeating the selected speed key when the craft remained stationary between samples. Chapter 10 then passed all five steps. The ledger is unchanged.

Three changes to interrupted rides are deliberate under ADR 0101.

- The original consumes $35 at Start. NorthTalk consumes it when the first line begins so a passenger who leaves before hearing the welcome can still hear it later.
- The original keeps speaking after the passenger leaves. NorthTalk drops later lines from that ride so they cannot follow the passenger on foot or into another Taxi.
- The original refuses $43 while a script is busy. NorthTalk lets the new ride wait for the bar so the previous ride cannot suppress its greeting.

The [Driver Script tests](../../web/test/dion-driver-scripts.test.ts) compare the bar, driver speaking signal and head turns every eleven ticks against the original interpreter. Both use the [same scrolling bar](../../web/src/dion/message.ts). A Save captures the NorthTalk Group, bar, display ownership and ticks since the last frame, including the interval after a line finishes scrolling but before the next frame releases the queue.

## Before each Title switches

1. Check a coverage map against the original entry inventory. Link each entry to a Talk Script and outcome test, or give the reason for retirement. Start from [Targ's replacements](../../web/src/talk/scripts.ts), [Damocles's 63 active triggers](../../web/test/damocles-original/scripts.ts) and [Dion's 122 admitted entries](../../web/test/dion-location-triggers.test.ts). Derive coverage from the identities so an equal count cannot hide a missing entry.
2. Exercise each family in tests as it is ported. Run the complete candidate session through the [Solution Playthrough harness](../../web/playthrough/README.md) on almere and compare with the Title's Gap Ledger. Investigate every lost step and verify the agreed outcomes before switching.
3. Switch the sequel's production session and Save schema together. Verify that old Saves are refused with New Game guidance and that the browser no longer loads the old interpreter. Retain useful comparisons under tests. Recheck all three Titles when the shared host changes.

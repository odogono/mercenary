# Share NorthTalk across the Titles

Accepted, 2026-12-14. Extend [ADR 0080](0080-run-targs-scripts-as-talk-scripts.md) to Damocles and Mercenary III. All three Titles will use hand-authored Talk Scripts and one shared NorthTalk host so authors can write and maintain gameplay directly without having to understand three interpreters.

## Scope

Maintain scripted gameplay in `.talk` source, including offers, pickup responses, Driver Scripts, encounters and endings. Keep simulation mechanics, rendering and presentation in TypeScript. For example, a Driver Script decides what the passenger hears during a ride. The simulation moves the Taxi and the display renders the text.

The shared host loads and runs Talk Scripts, delivers World Events, manages input ownership, saves and restores continuations, and enforces execution limits. Each Title supplies its own World Port, vocabulary and capabilities. This extends the sharing allowed by [ADR 0043](0043-admit-damocles-play-alongside-the-second-city.md). Each Gameplay Session still owns its world.

## Authoring

Group Talk Scripts by subject. For example, the Damocles landing responses can share a script even though the original gives each landing a separate trigger. Keep the original identifiers for provenance and coverage. Authors use names for objects, places and actions. The Title translates those names to its own records.

Write dialogue directly in the Talk Script, using named expressions for changing values such as the player's registered name. A common NorthTalk library provides `show`, `report`, `prompt` and `clear`. Documents and generic system messages stay outside Talk Scripts. Each Title handles presentation details such as the spacing that determines how a line scrolls onto the Damocles Display.

## Execution

Talk Scripts react to named World Events under [ADR 0085](0085-record-completed-world-changes-and-settle-their-reactions.md). Use the same name wherever a change means the same thing across Titles, and add Title-specific events where needed. Authors express waits in seconds or milliseconds. Each session advances the host by elapsed simulation time at its own cadence.

Script Variables hold narrative progress, such as having heard a briefing or received a reward. The Gameplay Session owns the world facts its mechanics use, including inventory, money and vehicles. For example, a script remembers that it paid a reward and uses the World Port to credit the player's account. Only the session keeps the balance.

After waiting, recheck eligibility immediately before a consequential action. Commit related effects together, with no intervening wait or opportunity for a second Run to claim the same benefit. A delivery pays once even when two Runs saw the item arrive. A purchase charges the player only when it also grants the benefit.

Every Title applies one deterministic Reaction Budget to the entire chain of reactions in a Step, including reactions that start new Runs. On budget exhaustion or a script fault, stop the affected Gameplay Session, prevent further Saves and automatic Session Resume writes, and report the script and triggering event. Preserve the last good Save so the player can recover under ADR 0085.

## Dialogue and input

Runs proceed concurrently and share one dialogue queue per Gameplay Session. A report's lines stay together. A consequential conversation waits its turn and rechecks that it still applies before speaking. Incidental lines from a Driver Script can expire when a passenger leaves a Taxi.

One question at a time holds Player Input. A second question waits until the first resolves, even if its Run started earlier. Accept answers from the moment the prompt starts scrolling. Start the answer timeout only after the reading hold finishes, so even a short answer window is available in full. Ordinary system messages cannot interrupt an unanswered question. Dedicated interactions such as typing on Mercenary III's registration card keep their own input.

## Saves

A compatible Save or Session Resume must continue as uninterrupted play would. Preserve active Runs, remaining waits, dialogue order and display progress, the outstanding question and any answer already pressed. Saving during the Damocles offer after pressing Y must accept the offer once, without asking again. This changes Targ too, replacing [ADR 0080](0080-run-targs-scripts-as-talk-scripts.md)'s stacked prompts, replay of pending reports and loss of buffered input.

When a Title adopts the new format, bump its Save schema under [ADR 0073](0073-drop-pre-release-prototype-save-migration.md). Refuse incompatible Saves and Session Resume records with New Game guidance, preserving the record and active session. No migration of the old interpreters' execution state is required.

Keep compatible Saves working across later script edits. Refuse restoration if an active Run cannot safely continue, including after changes to a shared library. This replaces ADR 0080's fallback of carrying over Script Variables while discarding affected Runs. The original Targ Talk Script for ship rental illustrates the risk. It waited through a report between taking payment and dispatching the ship, so dropping the Run could cost the player the fee without securing the ship.

## Migration and acceptance

Follow the [NorthTalk migration plan](../design/northtalk-migration.md). Extract the shared host from Targ, then upgrade Targ's dialogue and Save behaviour. Migrate Damocles next and Mercenary III last. Damocles's hand-authored steps make it easier to check the first ports before tackling Mercenary III's frame-scheduled programmes.

Develop and test one family of Talk Scripts at a time. Switch each sequel's production Gameplay Session to NorthTalk in one change once its replacements are ready. Running both interpreters together, as Targ did during its migration, would require temporary rules for sharing the display, scheduling and Saves.

Map every original script entry to its replacement and behavioural tests, or record why its behaviour was deliberately retired. Multiple entries can share a replacement. Before switching a Title, verify player-visible outcomes, timing-sensitive interactions, mid-conversation Save and Session Resume, and complete Solution Playthroughs. Keep former interpreters as test oracles where they help explain differences.

## Consequences

- This supersedes [ADR 0045](0045-author-scripts-as-named-typescript-steps.md) for Damocles. Mercenary III's decoded programmes and the other Titles' original scripts remain evidence for comparison. Once migration is complete, no Title runs its previous interpreter in production.
- Preserve dialogue, puzzles, consequences and timing that matters to play. Judge ports by player-visible outcomes and deterministic playthroughs. For example, the player must have time to answer an offer and receive the agreed reward. The interpreter's sequence of internal steps can change.
- This amends [ADR 0058](0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md) for script execution. TOURCRAFT dialogue must still fit the flight, but Talk Scripts need neither one opcode per frame nor a second interpreter invocation at the transition to space. The simulation cadence and flight transitions stand.

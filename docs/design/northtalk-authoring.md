# Writing Talk Scripts for Targ, Damocles and Mercenary III

Start with the change the player should see. If a bank should read out the player's balance, edit a Talk Script. If the balance itself is wrong, trace the transaction in the Gameplay Session. Each session runs one NorthTalk Group through the [shared host](../../web/src/talk/host.ts). Its World Port gives Talk Scripts access to that Title's world.

Use this guide when changing play. [ADR 0101](../adr/0101-share-northtalk-across-the-titles.md) explains the design and the [migration record](northtalk-migration.md) lists deliberate differences from the original games.

## Follow a small change from event to test

Targ's three banks share a greeting. The [location names](../../web/src/talk/names.ts) map rooms 159, 42 and 79 to `bank`. [Targ's adapter](../../web/src/talk/targ.ts) broadcasts `entered` with that name. Here is the complete bank handler from [rooms.talk](../../web/src/talk/scripts/rooms.talk), with its file's imports.

```talk
use show, clear, report from benson

on entered "bank"
  wait 167 ms
  ask world for credits into balance
  report ["BANK", `YOU HAVE ${balance} CREDITS`] and wait
  clear and wait
end entered
```

The delay is one Benson tick at the usual rate. Reading the balance after the wait picks up any intervening transaction. The report keeps both lines together in the dialogue queue. The final clear scrolls a blank line.

[The bank test](../../web/test/rooms-talk.test.ts) visits each room with 9,000 credits and expects `['BANK', 'YOU HAVE 9000 CREDITS', '']`. The empty string records the clear. If the wording changes intentionally, review the [saved transcript](../../web/test/__snapshots__/rooms-talk.test.ts.snap) alongside the explicit assertion.

To change the greeting at all three banks, edit the report. To give one bank its own greeting, first give the handler a way to distinguish it. A second `on entered "bank"` in another file would also hear all three visits.

Run the bank test from `web/` with `bun test test/rooms-talk.test.ts -t 'each bank'`.

## Find or register a handler

| Title | Where to edit | How the event reaches the handler |
| --- | --- | --- |
| Targ | [Talk Scripts](../../web/src/talk/scripts/) and [TALK_SCRIPTS](../../web/src/talk/scripts.ts) | [targ.ts](../../web/src/talk/targ.ts) broadcasts named changes. A Surface Region sends its events directly to the script named by its placement. See [the Shrine](../../web/src/talk/scripts/shrine.talk). |
| Damocles | [Talk Scripts](../../web/src/damocles/talk/) and [DAMOCLES_TALK_SCRIPTS](../../web/src/damocles/talk/scripts.ts) | `eventArgument` translates the visit, landing, pickup or trigger into the name the [host](../../web/src/damocles/talk/host.ts) passes to the handler. |
| Mercenary III (Dion) | [Talk Scripts](../../web/src/dion/talk/) and [DION_TALK_SCRIPTS](../../web/src/dion/talk/scripts.ts) | [SessionNarrative](../../web/src/dion/talk/engine.ts) checks availability and queues a named `story` topic. For a Taxi, the [host](../../web/src/dion/talk/host.ts) passes matching route names to `taxiStarted`. |

Extend the existing file for a related encounter. For a new subject, create a sibling `.talk` file. In the Title's `scripts.ts`, import the file as text and give it a stable, unique name in the registry. Targ's Shrine shows the three pieces in their respective places in that file.

```ts
import shrine from './scripts/shrine.talk' with { type: 'text' };

export const SHRINE = 'shrine';

export const TALK_SCRIPTS: readonly TargTalkScript[] = [
  // Other subjects omitted
  { name: SHRINE, replaces: [], source: shrine }
];
```

`replaces` records original entry IDs for coverage. The Shrine is new, so its list is empty. Dion's `subject` builds both the coverage list and the ID-to-topic map. For example, `[0x97, 'Bank of Gaea']` corresponds to `on story "Bank of Gaea"`. Check the spelling on both sides. Registering a file loads it. The Gameplay Session still needs to deliver the event.

For a new World Event, record the completed change where the session makes it, translate it in the Title adapter and test the handler through the player action. Reuse an existing event name when the change means the same thing. [ADR 0085](../adr/0085-record-completed-world-changes-and-settle-their-reactions.md) covers changes that trigger further reactions within one Step.

## Choose who remembers a fact

- Use a local variable for one Run, such as the visit that started a conversation.
- Use a Script Variable for narrative progress across Runs and Saves, such as whether the passenger has heard a welcome.
- Keep money, inventory and other facts used by mechanics in the Gameplay Session. Read or change them through the World Port. Keep movement, rendering, documents and generic system messages in TypeScript.

Before adding a capability, look for an existing operation. Follow `credits` through [Targ's port](../../web/src/talk/worldPort.ts) and [grants](../../web/src/talk/targ.ts), `acceptAssignment` through [Damocles's port](../../web/src/damocles/talk/worldPort.ts) and [grants](../../web/src/damocles/talk/host.ts), or `credit` through [Dion's grants](../../web/src/dion/talk/worldPort.ts) and [implementation](../../web/src/dion/talk/engine.ts). Match the argument shapes and units. Damocles expresses the offer in millions and stores the agreed amount in credits.

## Write dialogue that survives interruptions

Import only the helpers you use from [the common library](../../web/src/talk/dialogue.talk). Targ calls it `benson` to preserve existing Saves. Damocles and Dion call it `dialogue`.

| Intent | Pattern |
| --- | --- |
| Show one line | `show "..." and wait` waits for that line to finish. |
| Keep a speech together | `report ["...", "..."] and wait` queues a single block. Separate calls let another Run speak between them. |
| Clear the display | `clear and wait` scrolls a blank line. Preserve intentional spacing, especially on the Damocles Display. |
| Ask a question | `prompt question and wait` makes the Run the Input Owner when the question starts scrolling. Follow it with a `wait for` that handles answers, cancellation and a timeout. |
| Give a Dion bulletin | Import `announce` from [dion.talk](../../web/src/dion/talk/dion.talk). The face stays idle through the opening lines until the first clear. |

Only the Input Owner receives Player Input until the answer, timeout or cancellation. A second question waits its turn even if its Run started earlier. Dedicated interactions such as typing on Mercenary III’s registration card keep their own input.

Use named expressions for values that can change. [Dion’s business dialogue](../../web/src/dion/talk/business.talk) imports `playerName` from `dion` and reads the registered name when it builds the bulletin.

```talk
announce [ `NEWSFLASH - ${playerName()} GOES BROKE!`,
        "BARRED FROM ELECTION UNDER RULE 7" ] and wait
```

### Damocles · accept an offer once

In [stateOffice.talk](../../web/src/damocles/talk/stateOffice.talk), a visit to Floor 2 increments `visits`. The Run remembers its own `visit`, waits for the display with `ask display to turn and wait`, then checks `currentVisit(visit)`. A player who left and returned is in the same room but on a different visit.

If the player presses Y while the question scrolls, the host buffers it for the Run asking that question. The ten-second answer window starts after the reading hold. On acceptance the handler checks the visit again, sets `decided` and calls `acceptAssignment` before waiting again. The World Port records the agreed reward and grants Door Key A together. Test both an early Y followed by a Save and an early Y followed by leaving the room.

### Mercenary III · recheck after a wait

[The Bank of Gaea](../../web/src/dion/talk/business.talk) uses Dion's shared question handler. This excerpt shows how to use the result.

```talk
askPlayer "WOULD AN ADVANCE OF 8 MILLION HELP? (OK?)" into accepted and wait
if accepted and not has("overdraft") then
  ask world to mark "overdraft"
  ask world to credit 8000000
  clear and wait
  show "A PLEASURE DOING BUSINESS WITH YOU" and wait
else
  show "OK - BUT REMEMBER - WE'RE ALWAYS HERE TO HELP" and wait
end if
clear and wait
```

Another Run could have granted the advance during the question. Check the flag after the wait and keep both effects together before yielding. For timed dialogue, choose the wait that lets the right events proceed.

- [TOLOSA](../../web/src/dion/talk/tolosa.talk) uses `wait 3 s` and compares the captured trip with `trips` after the pause and again after waiting for the display. Leaving the Taxi invalidates the old greeting.
- [Bil's reminders](../../web/src/dion/talk/news.talk) use `deferFor 30 s and wait` to release the foreground. Each follow-up checks whether the player still carries Bil. These waits use simulation time.

## Test the change and diagnose failures

Run the relevant commands from `web/`. Include all three Titles when changing the shared host or dialogue library.

```sh
bun test test/rooms-talk.test.ts test/shrine-talk.test.ts test/talk-regions.test.ts
bun test test/damocles-talk.test.ts
bun test test/dion-talk.test.ts test/dion-driver-scripts.test.ts
bun test test/talk-host.test.ts test/shared-talk-host.test.ts test/world-reactions.test.ts
```

To isolate a handler before wiring it into a Title, see `withScripts` in [Targ's host tests](../../web/test/talk-host.test.ts). It creates a session on foot with just the supplied Talk Scripts. Follow up with a test through the real registry to catch missing imports and event mappings.

Check what the player hears and what changes in the world. Repeat the trigger, leave while queued and return. For a question, test acceptance, refusal and timeout. Compare an uninterrupted session against both a manual Save and Session Resume during scrolling, after an early answer and during a delayed follow-up. Check the next line, remaining time and whether the effect happens exactly once.

| Symptom | First check |
| --- | --- |
| Nothing happens | Trace the event name and arguments through the registry and adapter. Check availability, the current visit and any Surface Region owner. |
| A line plays twice | Check for two listeners or two Runs that passed the same guard before a wait. |
| A Save stops loading after an edit | Compare script names, source and imported libraries. The [host](../../web/src/talk/host.ts) can reload an idle script with its Script Variables. It refuses a restore that would lose Runs, pending calls or messages. Even a comment can change source identity. |
| `Talk reactions stopped` | Use the reported scripts and events to trace the cycle. The [Reaction Budget](../../web/src/talk/reactionBudget.ts) covers the entire Step, including new Runs. Preserve the last good Save while diagnosing the fault. |

Follow the [migration plan](northtalk-migration.md) for handling an incompatible Save or a refused Session Resume in each Title. For a runtime upgrade, check active and idle Saves separately even if the Title's schema number stays the same.

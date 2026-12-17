# Damocles Arrival timing

[ADR 0102](../adr/0102-time-presentation-in-seconds-and-at-named-moments.md) sets the rules for the Presentation Timeline. This is the intended schedule for [#1284](https://github.com/odogono/mercenary/issues/1284). The [ST recording](../research/damocles-opening-arrival.md) remains the evidence for the original behaviour.

## Briefing

Keep the wording, padding and order of the 15 [briefing messages](../../payload/damocles/strings.json) from `script070110`. The table identifies each by its ordinal and a short description. Times are seconds from New Game to the start of a scroll. The numbers show the result for the recorded flight. Derive the times of dependent cues from the flight when it changes.

Each message gets at least three seconds before the next message, blank scroll or handover. That includes the 0.72 seconds to scroll a 48-cell row at eight pixels per 50 Hz update. A dash means the next message replaces the line directly. Handover clears the last line immediately.

| Line | Subject | Start (s) | Blank scroll (s) |
| ---: | --- | ---: | ---: |
| 1 | Good morning | 0.20 | — |
| 2 | Late arrival | 3.22 | — |
| 3 | Disengaging Novadrive | 7.32 | — |
| 4 | Entering the Gamma System | 12.50 | — |
| 5 | On course for Eris | 15.54 | 18.66 |
| 6 | Ecliptic plane lock | 19.78 | 22.84 |
| 7 | Entering Eris atmosphere | 30.24 | — |
| 8 | Automatic pilot | 33.26 | 40.66 |
| 9 | One minute and twenty seconds to Capital City Spaceport | 59.82 | 66.12 |
| 10 | Message from the State President's office | 69.12 | 72.20 |
| 11 | Proceed by car | 75.26 | — |
| 12 | Key at reception | 78.34 | 83.82 |
| 13 | Capital City Spaceport ahead | 92.04 | 102.74 |
| 14 | Landing completed | 139.82 | — |
| 15 | You are disembarked | 146.64 | — |

## What moves together

- **Body Landing on Eris.** Keep lines 1–6 at their recovered times. Line 7 used to start at 25.86 seconds and clear at 28.88, while the craft was still in space. Begin it at Body Landing, when the view changes to flight over Eris. Start line 8 after 3.02 seconds. Move the intervening blank to 7.40 seconds after line 8 begins. This keeps the browser's seven blank scrolls and their sounds.
- **Touchdown.** Line 9 used to promise 80 seconds with 100.50 seconds still to fly. Start it 80 seconds before ground contact and clear it after 6.30 seconds. Start the State President's briefing three seconds after that clear begins. Preserve the spacing within lines 10–12 and their clears. Line 13 keeps its original time. Begin line 14 on first contact with the runway.
- **Rest.** The craft continues along the runway after touchdown. At 144.66 seconds it stops at the rest waypoint. The speed display must reach zero there, even if an earlier sample would round to zero. Contact, motion and speed all follow the same flight.
- **Stepping out.** At 146.64 seconds the player is on foot, the parked craft becomes visible and line 15 begins. Hold the Impact Clock at `02-47-28` for the three-second read. Handover moves from 147.10 to **149.64 seconds**. No gameplay time elapses during the hold.

## Acceptance

- Check the 50 Hz conversion against [the flight measurements](../research/damocles-opening-arrival.md#the-sequence). Distinguish the New Game origin from the title checkpoint and the briefing's own start. Keep the original waits available for comparison.
- Check the visible state just before and at each named moment. At touchdown, ground contact and the start of line 14 must agree. Verify the scroll and its Sound Cue against the same timestamp. Vary the display rate and cross several cues in one advance.
- Extend the approach by five seconds in a test, moving touchdown and the subsequent runway sequence together. Lines 9 and 14 should each move five seconds later while the greeting stays in place. Reject a negative start or a shortened reading interval with the affected cue names and available time.
- Verify pause, late audio unlock and Skip during the descent and final hold. Under [ADR 0099](../adr/0099-keep-damocles-arrival-outside-save-state.md), watching and skipping must hand over once, with identical New Game Save Snapshots. Discard any remaining steps in that frame. The [Evidence Playthrough](../../web/playthrough/damocles/arrival.ts) must see every complete message in order.

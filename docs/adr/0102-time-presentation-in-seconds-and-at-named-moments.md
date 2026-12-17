# Time presentation in seconds and at named moments

Accepted, 2026-12-16, for [#1284](https://github.com/odogono/mercenary/issues/1284).

In the [Damocles opening](../research/damocles-opening-arrival.md), the ST counted script waits in VBLs and flew the approach in frames. Over Eris the frames took longer and `LANDING COMPLETED` appeared about 24 seconds early. The browser already plays both from one clock, but recording the touchdown time separately in the flight path and the briefing lets them drift apart again.

## Decision

On a **Presentation Timeline**, give each moment one source. A message, sound or visual change can occur at that moment or a fixed number of seconds before or after it. Moving the moment moves all its dependent cues. Independent cues keep their times in seconds from the start. Keep the recovered counts and their timing basis as evidence and convert them to seconds where the sequence is defined.

Author each sequence as typed TypeScript data and share the functions that resolve times, deliver cues and sample movement. Validate the sequence before playback. If an offset puts a cue before the start or two messages compete for reading time, report the conflicting cues and the time available. Silently dropping a line or stretching the flight would hide an authoring error.

Use the same corrected timing in both Presentation Presets. Keep the original schedule for comparison. Reproducing an early announcement in Authentic would require a second schedule that contradicts what the player sees.

## What belongs to play

The Gameplay Session keeps authority over timing that affects what happens next, even when the player only watches. Targ keeps its [step in seconds](0083-step-targs-simulation-in-seconds.md), Damocles its [substeps](0049-run-one-damocles-substep-per-tick-without-st-frame-cost.md) and [craft passes](0051-run-the-damocles-craft-pass-exactly-once-every-four-ticks.md), and Mercenary III its [simulation cadence](0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md), including the TOURCRAFT Flight.

[NorthTalk](0101-share-northtalk-across-the-titles.md) keeps branching dialogue, variables and saved continuations. A second scripting language would duplicate those responsibilities. Save Snapshots and deterministic replay keep their existing rules. [Enhanced interpolation](0078-interpolate-the-enhanced-view-between-simulation-passes.md) draws between passes and has no authority to fire cues.

## Playback

Each sequence owns its position, pause and completion state. The Browser Shell supplies elapsed seconds under its existing clock rules, including the 250 ms limit on visible stalls. Pause preserves the position and resume discards time spent suspended.

When an advance crosses several cues, deliver each once in chronological order. Timestamp sounds at their intended times and draw the resulting state. If audio becomes available partway through a sequence, join sustained sounds at their current phase and discard missed one-off sounds. The original end time still applies. An explicit Skip discards outstanding presentation effects.

Enhanced samples continuous movement at display time, including on frames between fixed steps. Authentic samples the Damocles Arrival at 50 Hz. The message scroll, descent streaks and sound programmes keep their recovered cadence in both presets.

## First uses

Start with the [Damocles Arrival](../design/damocles-arrival-timing.md). The flight supplies the moments that govern the briefing, panel readings, ground contact and occupancy. Announce the 80 seconds remaining until touchdown, confirm landing at touchdown and announce disembarkation when the player steps out. Allow three seconds for the final line even though the recovered flight handed over control after only 0.46 seconds. Watching and skipping still give the identical `02-47-28` New Game Save Snapshot at Capital Spaceport under [ADR 0099](0099-keep-damocles-arrival-outside-save-state.md).

Prove reuse with Targ's [Doorway Transition](0091-freeze-play-for-targs-st-doorway-transition.md). Define the sweep and hold once for both the wipe and its sound. The Gameplay Session still freezes and releases movement after exactly 54/60 seconds upward or 58/60 seconds downward. Preserve the [Enhanced cover](0092-edge-targs-enhanced-doorway-transition-with-a-flat-cover.md) and Authentic split. Adopt the timeline in Mercenary III when a presentation sequence needs it.

## Verification

Check the conversion of recovered counts against the original measurements separately from the intended behaviour. For the Arrival, compare with the [recorded briefing and flight](../research/damocles-opening-arrival.md) and identify each deliberate change. Exercise cue order, reading time, sound timestamps, pauses, stalls and identical watched and skipped handovers at different display rates. Move a waypoint in a test and check that its cues follow while independent cues stay put.

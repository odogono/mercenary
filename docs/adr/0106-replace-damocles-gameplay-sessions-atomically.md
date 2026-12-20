# Replace Damocles Gameplay Sessions atomically

[Issue #1363](https://github.com/odogono/mercenary/issues/1363) extends [ADR 0105](0105-replace-targ-gameplay-sessions-atomically.md) to Damocles before [Resident migration](https://github.com/odogono/mercenary/issues/1358). Open one in-memory World asynchronously for every Gameplay Session, including tests, tools and benchmarks. Using the same factories for creation and restoration ensures that the first Step can read the World synchronously under [ADR 0103](0103-adopt-odgn-ecs-across-the-titles.md).

Use the same replacement coordinator as Targ for Load, New Game, takeover and Atlas Travel. Pause play while preparing a replacement. Keep the current session and its good Session Resume until the candidate is ready. Reject overlapping requests and invalidate the request on loss of ownership, even if ownership returns before construction finishes. Close abandoned candidates and retire the previous World only after a successful swap. Report cleanup failures separately.

For an Atlas Travel request, stage the move, consume the current request once and write Session Resume before installing the candidate. If the write fails, protect the old checkpoint. An obsolete request must never clear a newer one.

The [Atlas](0050-travel-from-a-sessionless-atlas.md) remains sessionless. A marker move needs a temporary Gameplay Session under exclusive ownership. Validate and complete the durable Session Resume write before publishing the new marker position. Close the temporary World on success, refusal or failure.

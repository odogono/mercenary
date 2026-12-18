# Replace Targ Gameplay Sessions atomically

Construct every Targ Gameplay Session asynchronously, including tests without Sites, so later migrations can rely on a ready ECS World from the first synchronous Step ([ADR 0103](0103-adopt-odgn-ecs-across-the-titles.md)). The Browser Shell pauses play while it builds and validates one replacement, keeping the current session and its Session Resume intact until the replacement succeeds. This briefly keeps two Worlds in memory so a failed Load or New Game can return the player to the previous session.

Reject overlapping requests. Dismissing the menu leaves an accepted request in progress. Losing ownership invalidates it, even if the tab later regains ownership before construction finishes. Check that the request is still current and the tab still owns play before installing the candidate, reporting success or writing Session Resume.

Close abandoned Worlds and retire the previous World only after a successful swap. Report cleanup failures separately because the replacement may already be in play.

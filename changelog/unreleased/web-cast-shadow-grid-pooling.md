---
type: perf
scope: web
section: changed
---

**Enhanced frames reuse Cast Shadow buffers and skip shadow work when shadows are off.**
When Cast Shadows are off or it is night, Enhanced rendering no longer builds or
uploads the caster grid. On shadowed frames, the caster grid reuses its scratch
arrays and updates its GPU tables in place instead of reallocating them each
frame, and the picture is unchanged (#1341).

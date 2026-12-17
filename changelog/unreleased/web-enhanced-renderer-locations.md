---
type: perf
scope: web
section: changed
---

**Enhanced frames take less GPU time.** Each pixel now finds its depth once
rather than up to three times. The renderer also looks up its shader settings
once instead of on every frame. On an Apple M5 the GPU time of a shadowed
Damocles frame drops by 3 to 5 per cent, and the picture is unchanged (#1333).

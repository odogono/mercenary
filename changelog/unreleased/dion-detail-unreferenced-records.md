---
type: fix
scope: dion
section: fixed
---

**Enhanced scenes on DION no longer crash on malformed unreferenced building detail records.** `captureDionParts` now skips unreferenced ROM detail records whose vertex references exceed the vertex table (such as dead records in `detail 69` on `ARTHUR'S COTTAGE` and `OLD JOAN'S COTTAGE`) while preserving valid unreferenced detail geometry for the Enhanced fallback mesh (#1163).

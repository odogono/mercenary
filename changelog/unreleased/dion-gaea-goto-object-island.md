---
type: fix
scope: dion
section: fixed
---

**Console `goto object` now resolves upper-Floor objects on secondary islands of multi-island Bodies.**
`TourcraftSession.placeAtObject` now looks up the target island's workspace rather than the currently bound island's when resolving a resident's Floor height, fixing jumps to upper-Floor objects such as `TRANSPORTER a` (70), `LAND PROSPECTUS` (90), `DOCUMENT IN-TRAY` (91) and `OPINION POLE` (92) in GAEA's `CHALDEA METROPOLIS` (#1154).

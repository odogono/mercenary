---
type: fix
scope: targ
section: fixed
---

**Targ Saves and Session Resume no longer refuse a game where a restored Site was destroyed again.**
The Anti Time Bomb puts a Site back without uncounting it, so a faction's losses can pass its starting number of Sites. The counter wraps past 255. Saves now accept every value play can reach. (#1353)

---
type: feat
scope: dion
section: added
---

**Mercenary III's Transporters carry the player on foot between admitted Bodies.**
Walking into a Transporter steps round the Transporter Ring (`64`–`73`), and
pressing `0`–`9` inside one hops directly to that slot (such as `0` in METIS Floor 9
to TOLOSA Floor 10, and `3` back). Hops play the Transporter sound, show `VOID` on
the panel while standing in a cube, publish TOLOSA's OBSERVER encounter request
(held pending while indoors), and round-trip through Save and Session Resume. Hops
targeting unadmitted Bodies or `VOID` refuse at the port boundary with a Shell
Console note (#1055).

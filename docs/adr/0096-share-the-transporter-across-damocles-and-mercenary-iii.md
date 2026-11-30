# Share the Transporter across Damocles and Mercenary III

Accepted, 2026-11-30, for [#1006](https://github.com/odogono/mercenary/issues/1006). Mercenary III's Transporter handler (`$5A01A..$5A15E`) is the Damocles handler (`$59126..$59268`) at other addresses: 92 instructions each, 55 byte-identical, 36 differing only in addresses, and one longer encoding of the same branch ([the report](../research/mercenary-iii-transporter.md)). Its key gate, cube test, entry latch (`$6F34`, Damocles `$7884`) and carried-object parking are also Damocles's code relocated. As with the Lift ([ADR 0079](0079-share-the-lift-across-damocles-and-mercenary-iii.md)), the rules therefore live once, in `web/src/structure/transporter.ts`.

## Decision

- `structure/transporter.ts` holds what the two programs share: the Transporter Ring's step and wrap, the availability rule over a slot's residence as Association B gives it (none, carried in VOID, on a structure's Floor, or on the surface; VOID is `$78` in both), the direction rule, the digit hop and its refusals, the cube test, the parked position of a carried object and the arrival eye offset. Damocles's session runs on it, with no change to its outcomes.
- Each Title maps its own residence records onto that residence, and keeps its own Body entry, Floor binding and sound playback. Mercenary III's Body entry adds the encounter request (for TOLOSA it publishes the OBSERVER request, which the encounter reader starts only while `$7271` bit 6 is clear) and a cabin-pose adapter; Damocles's has its `$7A06` guard. The hop's sound programme is the same code in both, but each Title plays it, as each plays its own Lift sounds.

## Consequences

- Mercenary III's Transporters still do not fire in `/dion`: the shared rules arrive first, and making a hop playable (ring hops that leave the playable content, the encounter request, Save fields, a live arrival probe) is separate work.

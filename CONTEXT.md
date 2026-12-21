# Mercenary Remake

This context defines the shared language for recreating Novagen's _Mercenary: Escape from Targ_ as a browser game. The browser implementation is canonical; the accepted macOS implementation is frozen at `trace-oracle-last-good` as the Trace Oracle (see ADR 0019).

Terms marked **(historical)** name concepts retained only for reading frozen project records. They remain accurate for those records but are not used for new implementation work; ADR 0014 governs the verification-era terms among them.

## Language

**Data Payload**:
The single collection of game data re-extracted from the Reference Build by this project's own tooling, loaded by the app at runtime and tracked in this repository (ADR 0029).
_Avoid_: Asset folder, resources, ROM data

**Published Site**:
The app as the public plays it, served at `opendoorgonorth.com/mercenary/` with every page the development server offers (ADR 0093).
_Avoid_: Deploy, production build, hosted version

**Benson Script**:
An original game-logic program from the Reference Build's in-game interpreter, re-extracted into the Data Payload in a structurally preserved re-encoding of its bytecode, and executed by this project's own interpreter through the Host Callout.
_Avoid_: Game script, event code, AI logic, bytecode dump

**Talk Script**:
A gameplay program authored in NorthTalk for a **Title**, driving play through its **World Port**. A **Talk Script** may take over the role of an original programme such as a **Benson Script** or a **Damocles Script**, which remains the reference for comparison.
_Avoid_: NorthTalk script, Benson Script or Damocles Script (for a rewrite), mod

**Script Variable**:
A fact a **Talk Script** remembers across its Runs and **Saves**, such as whether the player has already heard a briefing.
_Avoid_: Engine flag, trigger bit

**World Event**:
A completed change in play that the Gameplay Session announces to Talk Scripts, with named subjects, even when a later change undoes it; temporary bookkeeping within an operation is not a World Event. Surface Region events reach only the region's owning Talk Script, while other World Events are broadcast; Talk Scripts wait for these changes rather than polling the world.
_Avoid_: PresentationEvent (that drives presentation, not logic), trigger, notification

**Step**:
One frame of play, or one operation outside a frame such as a Take, a key of Player Input or a console move. A step's World Events are delivered to Talk Scripts, and what those reactions change is delivered in turn, before the step returns, so a Save never holds unfinished reactions.
_Avoid_: tick (for an operation outside a frame), settle call

**Reaction Budget**:
The limit on execution fuel and delivered **World Events** shared by all **Talk Script** reactions within one **Step**. Exhausting it stops the affected **Gameplay Session**.
_Avoid_: timeout, frame budget

**Player Input**:
A key press no **Binding** takes, passed by name (`"Y"`, `"Q"`) to the **Input Owner** or, when there is none, to every **Talk Script**.
_Avoid_: key event, keystroke, World Event (for a key press)

**Input Owner**:
The **Talk Script** Run asking the visible question. It alone receives **Player Input** from the start of scrolling until the answer, timeout or cancellation. Other questions wait their turn.
_Avoid_: focus, key owner

**Benson Message**:
One complete occurrence of text composed by Benson-governed play, retained whole for occurrence tracking and the transcript independently of which of its characters currently occupy the Benson Display. Repeated identical text is a distinct occurrence; shell notices and visible cell fragments are not Benson Messages.
_Avoid_: Shell notice, message fragment, console output

**Benson Display**:
The Gameplay Session's persistent row of exactly 23 character cells through which Benson Messages move from right to left in the Reference Build's recovered 50 Hz bursts and `$E1` pauses. It is one shared display shown by both Benson Panel Renditions and the communications strip; Arrival Narration and Browser Shell notices may cover those surfaces but never alter its cells.
_Avoid_: Message ticker, visible Benson Message, narration line, shell notice

**Damocles Display**:
The persistent 48-cell message row of a Damocles Gameplay Session, over which a new message scrolls and whose last contents remain until another message replaces them. It remains visible when no message is holding script execution and is distinct from Targ's Benson Display. A message longer than the row is shown 48 cells at a time, and a document body a Read shows is drawn in the row's second colour, the panel's light blue, rather than the green of every other message.
_Avoid_: Benson Display (for Damocles), message gate, shell notice

**Craft Parameter Block**:
The set of values that makes one craft handle as it does—its control routine and its rates, limits, and gains—re-extracted into the Data Payload as plain numbers and selected by the craft the player currently occupies; a landed craft taxis on a block of its own, while a player on foot runs a separate fixed-step mover rather than this loop (ADR 0016).
_Avoid_: Flight profile, craft config, tuning block, vehicle stats

**Mover**:
One of the two movement routines the Reference Build has, selected by Occupancy: the control loop a craft is flown by, running over its Craft Parameter Block, or the fixed step and fixed turn a player takes on foot. Underground it is always the on-foot one, whatever the surface would have selected. There are two because the original has two, so a third would be a departure rather than a port (ADR 0016).
_Avoid_: Movement system, physics, character controller, integrator

**Gameplay Session**:
The single owner of one play session's Session State, through which every change to it passes; it implements the World Port on that state rather than keeping a second copy, and hands out a Session Snapshot for anything that draws.
_Avoid_: Game manager, world state, controller, store

**Location**:
Which space the player occupies — the surface, or one identified Room. The surface is a Location in its own right and not a Room.
_Avoid_: Position, place, level, zone

**Room**:
One enclosed underground space, with its own wireframe, its own local coordinates and its own openings, shown on its own — the Reference Build draws one Room at a time rather than a neighbourhood. The surface is not a Room.
_Avoid_: Level, chamber, interior, zone, area

**Resident**:
An object whose identity persists throughout a **Gameplay Session**, even when its **Object Residence** or appearance changes or it temporarily leaves play.
_Avoid_: Model, placement, entity (as a synonym for Resident)

**Occupancy**:
Whether the player is on foot or aboard a particular **Resident**. In Targ the player can board a craft, and in Damocles they can also occupy a seat such as the AUTHOR'S CHAIR.
_Avoid_: Vehicle state, mount, mode

**Vehicle Key**:
The **Resident** that must be in the **Carried Stack** for a particular Damocles craft to admit the player. Each craft requires a specific key, which can have a different name from the craft and stays with the player after boarding.
_Avoid_: Unlock, craft key, permission, key flag

**Object Residence**:
Where one object currently is: on a surface, in an interior, carried by the player, or out of the world, including the place it was left after being moved. In Targ an interior is a **Room**. In Damocles and Mercenary III a placed object belongs to a **Body** and, where applicable, a structure region, independently of where the player is.
_Avoid_: Object position, inventory flag, room membership

**Insertion Group**:
A numbered entry in a Damocles structure's association list that says which regions an indoor resident is drawn in. A Drop inside a structure takes the current region's number as its group, and is refused when the structure has no group with that number; a structure whose list is empty refuses every indoor Drop.
_Avoid_: Association group, region group

**Carried Stack**:
The ordered **Residents** the player carries. Targ keeps the oldest Resident first and adds each new Take at the end. A Drop removes the newest Resident by default or the selected Resident, preserving the order of the rest. In Damocles and Mercenary III, a Take puts the Resident at the head. The player can rotate the stack to choose which Resident the panel names and a Drop removes.
_Avoid_: Ordered inventory, carry order, inventory list

**Held Bit**:
The Mercenary III flag that tells a rule whether the player holds a **Resident**. Objects in the **BRIEFCASE Store** remain held, and winning the election on VESTA can grant DOOR KEY A its Held Bit without adding it to the **Carried Stack**.
_Avoid_: Stack membership, physical possession

**BRIEFCASE Store**:
The ordered Residents left inside the BRIEFCASE when the player drops it in Damocles or Mercenary III with more than ten Residents in the **Carried Stack**. The player keeps the next nine. The rest appear in the BRIEFCASE room of **VOID**. They leave the Carried Stack but still count as carried for some gameplay rules. Taking the BRIEFCASE again returns them to the end of the stack in order.
_Avoid_: Second inventory, removed objects

**Pending BRIEFCASE Drop**:
In Damocles, the interval after the game warns that dropping the BRIEFCASE will leave objects inside it. The player can move or rotate the **Carried Stack** without losing the warning. The warning lapses if the BRIEFCASE leaves the stack or the player carries ten or fewer Residents. Completing the Drop requires the BRIEFCASE at the head and a valid placement where the player now stands.
_Avoid_: Reserved placement, automatic Drop

**Trading Post**:
A Damocles structure whose ground floor is the trading structure, under whichever model draws it, and whose trading room is the one region where a Sale or a Purchase can happen; each Trading Post has its own Buy Rate, Sell Rate and Offered Object.
_Avoid_: Shop, store, market

**Base Price**:
The credit value an object carries in its own right, the same for every object of its model and at every Trading Post.
_Avoid_: Cost, value, worth, list price

**Price**:
What one Trading Post asks or pays for one object: its Base Price multiplied by that post's Buy Rate or Sell Rate. A Sale or a Purchase moves the Quote, which is usually but not always the Price.
_Avoid_: Cost, value, worth

**Quote**:
The amount a Trading Post last named, which a Sale credits and a Purchase debits; it is set to a Price when the post is entered or re-quoted, and keeps its old amount until then, so an object sold and taken straight back costs what it paid.
_Avoid_: Cached price, current price, last price

**Quote Readout**:
The Wall Text on the back wall of a Trading Post's trading room that prints the Quote in credits and hundredths, with leading zeros blanked and spaces between the thousands; it is drawn wherever that wall is, so it reads from the street as well, and the Benson Panel never shows it.
_Avoid_: Price readout, price display, price tag

**Buy Rate**:
The multiplier a Trading Post applies to the Base Price of its Offered Object, named from the player's side.
_Avoid_: Buy multiplier, markup, offer rate

**Sell Rate**:
The multiplier a Trading Post applies to the Base Price of an object the player sells there, named from the player's side.
_Avoid_: Sell multiplier, discount, trade-in rate

**Sale**:
A Drop in a Trading Post's trading room while the post has no Offered Object, which credits the Quote and makes the object the Offered Object even when the Drop is then refused; an object is quoted at the Sell Rate, or at the Buy Rate when it is the Last Offered Object, so returning a Purchase before leaving the trading room refunds it.
_Avoid_: Sell action, trade, inventory sale

**Offered Object**:
The one object a Trading Post has for sale. It may be initial stock or the subject of a **Sale**. If placement fails after a Sale, the Offered Object is still carried. While the post has an Offered Object it refuses further Sales.
_Avoid_: Sold Object, traded object, sold slot, stock

**Purchase**:
A Take of a Trading Post's Offered Object, which debits the Quote and is refused when the balance cannot cover it; taking back an object the player sold there is a Purchase like any other.
_Avoid_: Buy-back, buy, shop purchase

**Stale Head**:
The object a Trading Post quotes when the player enters its trading room carrying nothing. The original leaves the Carried Stack's head byte behind when the stack empties, so this is usually the object the player last put down, or the EXPLOSIVE if they have carried nothing since the game began; a wish or the NOVABOMB that takes the only object carried leaves an older one. It is priced like a carried head, though nothing can be sold.
_Avoid_: Ghost object, empty-hands object, phantom head

**Last Offered Object**:
The object a Trading Post offered when the player arrived or entered its trading room, which stays named after the player buys it there and is cleared when the player leaves the room with nothing on offer; it sells back at the Buy Rate, which is what makes a Purchase refundable until then.
_Avoid_: Previous offer, returned object, buy-back slot

**Session Snapshot**:
One consistent presentation-facing description of a Gameplay Session at a single moment, complete enough to draw from and to compare against another, which every renderer consumes instead of reading the session's parts; it is not the restore-complete Save Snapshot.
_Avoid_: View model, game state, render state, Save Snapshot

**Save**:
A player-created record kept by the Browser Shell, containing one Save Snapshot together with the identity needed to decide whether it can be restored into the current game.
_Avoid_: Save file, checkpoint, autosave

**Session Resume**:
The Browser Shell's automatically maintained record of the current Gameplay Session, one per Title, retained until New Game so that returning in the same browser can continue play. It has at most one active browser-page owner, is not a player-created Save, and never occupies or overwrites a Save slot.
_Avoid_: Autosave, Save, recovery slot, checkpoint

**Save Snapshot**:
The complete serializable description of one Gameplay Session's Session State at a single moment, sufficient to restore the same playable moment and deterministic future behaviour.
_Avoid_: Session Snapshot, runtime snapshot, game data

**Doorway**:
One opening belonging to a single Room, carrying the Room Link it leads along, whatever it demands before it opens, and where in the destination it puts the player; two Rooms that face each other have a Doorway each rather than sharing one.
_Avoid_: Portal, door, exit, connection

**Doorway Transition**:
The Atari ST's wipe across the 3D view as the player takes a Doorway into another Room, and the freeze of play it runs in (ADR 0091): one Room's flat fill covers the view above a moving split while a whole frame shows below. Not saved, and off in Golden Traces.
_Avoid_: Door wipe, Room Transition, fade

**Room Link**:
The directed connection a Doorway leads along, from the Room that owns the Doorway to one destination — another Room, or out of the underground to the Colony Craft. A Room Link in one direction implies nothing about the other direction.
_Avoid_: Edge, adjacency, neighbour, two-way link

**Rewired Room**:
A Room whose Doorway leads somewhere chosen on arrival rather than somewhere fixed, from a set of alternatives the Room carries; which alternative applies is decided either at random or by the Room the player arrived from.
_Avoid_: Teleporter, dynamic exit, patched room

**Colony Craft**:
The vessel high above the middle of the surface, and the destination of the one Doorway that leads out of the underground rather than to another Room. Reaching it remains part of Targ's play and never loads Damocles.
_Avoid_: Orbital station, mothership, the surface, Damocles transition

**Wall Contact**:
The state of having been pushed back inside a Room by its own bounds on the current frame, counted per axis; it is the precondition for taking a Doorway, not merely a consequence of arriving at one.
_Avoid_: Collision, blocked, wall hit

**Step Interlock**:
The number of walking steps that must pass after arriving somewhere before another Doorway can be taken; it counts only while the player is walking, so it cannot be spent by standing still.
_Avoid_: Cooldown, debounce, timer

**Room Transition**:
The interval after arriving in a Rewired Room during which no Doorway can be taken and the border shows a colour from the transition ramp; ordinary arrivals have none.
_Avoid_: Fade, loading, teleport delay

**Lift Journey**:
The travel interval between a surface entrance and its Room. During descent the destination Room can already govern Benson Scripts and Object Residence before the visible scene changes, while the recovered camera, split, palette, and sound phases continue until arrival.
_Avoid_: Elevator animation, Room Transition, instant teleport

**Indoor Scene**:
How the Room the player is in looks at this moment — its two backdrop colours, the colour its wireframe is drawn in, and whether it is dark — which depends on play rather than on the Room alone.
_Avoid_: Room palette, lighting, theme

**Line Colour**:
The colour a scene draws a Targ object's uncoloured lines and faces in: the Indoor Scene's wireframe colour in a Room, white Ink on the surface. A Targ object may also carry authored colours, which replace it primitive by primitive.
_Avoid_: Room palette, default colour, object palette

**PresentationEvent**:
Something that happened in a Gameplay Session which only presentation should answer — a tone, a script effect, a touchdown, an arrival, Wall Contact, or a world flip — while Session State remains the session's own.
_Avoid_: sound event, UI notification, side effect

**Presentation Timeline**:
The timing of a sequence the player watches, expressed in elapsed seconds and named moments. During the **Arrival**, for example, both the estimate of time to touchdown and the landing announcement move with touchdown.
_Avoid_: simulation clock, script clock

**Sound Cue**:
One player-observable audible occurrence whose identity, association, and timing are independent of browser synthesis and which never changes Session State.
_Avoid_: audio event, sound effect file, gameplay trigger

**Flipped World**:
The state in which the world is mirrored left for right, entered and left by arriving in one particular Room; the mirror applies to the view and to the controls together, so the player steers mirrored as well as seeing mirrored.
_Avoid_: Inverted, reversed room, mirror mode

**Host Callout**:
The explicit seam through which a Benson Script reaches the engine, comprising the named engine state it may read and write and the effects it may ask the host to perform. Live play no longer has one: Talk Scripts use the World Port, and only the test oracle keeps a Host Callout, for its interpreter tests (#924).
_Avoid_: Script API, engine hooks, bridge

**World Port**:
The named operations through which a **Talk Script** reads and changes its **Title**'s world. Each **Gameplay Session** provides these operations on its own **Session State**, from checking what the player carries to sending a ship.
_Avoid_: world API, Host Callout (for Talk Scripts), bridge

**Reference Disassembly**:
The community-maintained annotated disassembly of the deprecated Commodore 64 edition of _Mercenary: Escape from Targ_, consumed as unlicensed reference documentation only — read for structure and locations, never copied into code or the Data Payload.
_Avoid_: Source code, upstream, dependency

**Reference Build**:
The pinned Atari ST edition of _Mercenary: Escape from Targ_, used as the authority for Targ's original world data, presentation, and game behaviour (ADR 0098). The earlier Commodore 64 edition is deprecated and retained only as historical provenance for existing C64-derived payloads and Golden Traces until superseded.
_Avoid_: Canonical ROM, original version

**Faithful Remake**:
A recreation evaluated by the Fidelity Contract that preserves the Reference Build's world, geometry, mechanics, progression, economy, encounters, and wireframe visual language, except for necessary least-divergent alternatives accepted through public Departure Records, while fitting naturally into the Browser Shell.
_Avoid_: Port, remaster, emulator

**Mac Adaptation (historical)**:
A separable macOS-platform accommodation—such as input, display scaling, windowing, audio plumbing, or save handling—that remained within the applicable Acceptance Envelopes and did not alter the preserved semantic baseline.
_Avoid_: Gameplay improvement, modernization

**Game Surface**:
The game-owned presentation region containing the world view, status information, prompts, and gameplay feedback whose observable behaviour is governed by the Fidelity Contract.
_Avoid_: Viewport, game UI

**Native Shell (historical)**:
The macOS-owned experience that surrounded the Game Surface, including windows, menus, settings, help, file interaction, and host feedback.
_Avoid_: Host UI, Mac shell

**Web Adaptation**:
A separable browser-platform accommodation—such as key bindings, canvas sizing, frame pacing, or payload delivery—that leaves the preserved semantic baseline unchanged.
_Avoid_: Browser hack, web tweak, responsive mode

**Browser Shell**:
The browser-owned experience surrounding the Game Surface, including the page, its canvas, the Controls Page, settings, and host feedback.
_Avoid_: Web UI, page chrome, wrapper

**Frame Planner**:
A Title's account of what one view contains and the order in which it is painted, governed by that Title's recovered visibility, geometry and palette rules.
_Avoid_: Shared scene planner, renderer, Gameplay Session

**Frame Description**:
One Title-planned view's ordered polygons, lines and points, with their projection, colours and sources, shared by its Authentic and Enhanced presentations. It describes the view alone, independently of the Gameplay Session and the instrument panel.
_Avoid_: Session Snapshot, scene graph, screen capture, Frame Planner

**Presentation Preset**:
The Browser Shell's named choice between Authentic presentation, which retains the accepted Reference Build appearance, and Enhanced presentation, which admits explicitly authored visual additions without changing Game Semantics. The settings page labels it PRESENTATION in every Title.
_Avoid_: Graphics mode, theme, sky toggle, sky preset

**Targ System**:
The authored System that Targ belongs to: TARG, its sun and its two moons, under the same rules as the Gamma System: static Bodies, Body Rotation as the only motion, and Primary as grouping alone. It is presentation, not play, and nothing in it is recovered.
_Avoid_: Targ Orrery (for the System itself), solar system, Targ planets

**Targ Orrery**:
The deterministic Enhanced-presentation view of Targ's sky, read from the Targ System: its sun, two moons, twilight and night, advancing with presentation elapsed time supplied either by a Gameplay Session or by the sessionless Flyover unless the Shell Console applies a presentation-only local-time adjustment; its twilight includes an authored horizon-to-zenith colour change that follows the world's horizon.
_Avoid_: World clock, day/night system, recovered sky

**Star Sphere**:
The fixed seeded arrangement of stars belonging to the Targ Orrery, seen turning at the sidereal rate rather than regenerated from frame to frame.
_Avoid_: Random stars, particle field, Flyover Backdrop, space backdrop

**Flyover Backdrop**:
The fixed procedural star field shared by every Flyover as inspection dressing in System space, carrying no claim about any System's recovered sky or Body roster.
_Avoid_: Star Sphere, recovered sky, Body roster, random stars

**Interstellar Ship Field**:
The Reference Build's 21-point respawning visual field shown by the Interstellar Ship's handler during the Escape terminal presentation, distinct from ordinary flight and the authored Targ Star Sphere.
_Avoid_: Star Sphere, general particle system, ordinary-flight starfield

**Arrival**:
The opening presentation the **Browser Shell** plays before active play begins, authored for Targ over its opening **Talk Script** and based on the **Working Authority**'s flight and briefing for Damocles. The **Arrival** stays outside **Session State** and the **Save Snapshot**, and skipping it leads to the same playable moment as watching it.
_Avoid_: Intro cutscene, attract mode, title sequence, Ending

**Arrival Field**:
The authored star field, and the planet growing out of it, that the Arrival's space segment is seen against — distinct from the Targ Star Sphere, the Interstellar Ship Field, and ordinary flight.
_Avoid_: Star Sphere, Interstellar Ship Field, ordinary-flight starfield, space backdrop

**Damocles Starfield**:
The Damocles Working Authority's own stars: one recovered list of 1,600 screen-space stars that the frame loop scrolls by yaw and pitch, shears by roll in flight, and plots one ST pixel each before the sky Bodies. It is drawn by night, on a Body with no atmosphere, and always in space. It is a scrolled band of pixels, not a sphere of directions, and it names no star.
_Avoid_: Star Sphere, Flyover Backdrop, star catalogue, sky dome

**Arrival Narration**:
The Arrival's own message sequence, authored into the Browser Shell and quoted from the original releases because it belongs to the stripped part of the intro and is in no Data Payload. It borrows the message line as a shell notice does and is not a Benson Message: it never reaches the interpreter, the Host Callout, or the message transcript (ADR 0032).
_Avoid_: Benson Message, intro script, opening text

**Departure**:
The authored, shell-owned opening in which the player chooses a Destination — a deep-space star field carrying a carousel of Destinations, and after commitment one seamless journey to the chosen system and world, ending exactly where the Arrival begins. Presentation only: never Session State, absent from the Save Snapshot, played under both Presentation Presets, and skippable to a game identical to the one watching it reaches (ADR 0040).
_Avoid_: Title screen, main menu, game select, launcher, Arrival

**Destination**:
One playable experience a Departure can commit to, named by its system, its world, and where the player will land; only Destinations that exist are offered, a Save belongs to exactly one, and which Destinations exist says nothing about how their content is composed. Every Destination belongs to exactly one Title.
_Avoid_: Title, game, campaign, Content Overlay, level

**Title**:
One original release of the series together with its official expansions, owning one or more Destinations, one of which is its default. Each Title has exactly one address in the Browser Shell, keeps its own Saves and its own Session Resume, and is the unit whose content is loaded when a Destination is committed (ADR 0041).
_Avoid_: Game, app, product, Destination, Content Set

**System**:
One celestial setting containing Bodies and the relationships among them, independent of the Titles and Destinations that refer to it; more than one Title may share a System.
_Avoid_: Title, Destination, world, star map

**Body**:
One physical member of a System whose known identity and placement come from that System's authority, without implying that its type, dimensions, Primary or motion are known.
_Avoid_: World (for a celestial Body), planet, place, sphere

**Wish**:
A Damocles BOOK page's action, granted when the player reads the page while carrying the MAGIC CRYSTAL, which every Wish consumes. Two pages are the cheapest ways to save ERIS; the others give an object, credits, more time, colour, a hint or a refusal. A Wish is not an Ending: what follows is an ordinary Damocles Script and play carries on.
_Avoid_: Spell, BOOK ending, magic

**Destroyed Body**:
A Damocles Body marked as destroyed by the endgame: absent from the sky, Atlas and arrival scan, with objects associated to it removed from play. A player standing on it enters the Damocles Death State.
_Avoid_: Removed Body, missing Body

**Detonator**:
One of the four disguised Damocles switches, the SIDEBOARD, CUPBOARD, HI-FI and WASHBASIN, whose panels read NOVA TRIGGER 1 to 4. Opened at the head of the Carried Stack, Next switches it on and Previous off. The switch stays on when the object is put down, and when all four are on the NOVABOMB destroys the Body it rests on, wherever that is, or the player's own Body and the player if it is carried.
_Avoid_: Trigger, nova switch, fuse

**Timed Detonator**:
The Damocles object that arms the EXPLOSIVEs, and a separate thing from the four Detonators. Opened at the head of the Carried Stack, its panel takes a keypad digit as the charge and Next and Previous as the fuse, in 5-second steps up to 595 seconds. Read arms the EXPLOSIVE then at the head of the Carried Stack, and Read again on that EXPLOSIVE disarms it. While one is armed the panel counts its fuse down and takes no other key. When the fuse runs out the EXPLOSIVE goes off, clearing what lies within its reach, and the reach doubles with each step of the charge. Carried, it kills the player; placed, it kills a player within its reach. A small blast that catches the NOVAGEN SAFE opens the safe rather than clearing it, and a full-charge blast that clears seven more EXPLOSIVEs destroys the Body.
_Avoid_: Detonator, bomb timer

**Unravelling**:
The Damocles endgame that follows the AUTHORS COMPUTER's destruction, with DION or in a blast: every Body in turn, from DAMOCLES down to DIALIS, is destroyed a debris lifetime apart, and the 30th destruction reports the demise of the whole System. A player standing on a Body when its turn comes dies with it; only a player in space sees it through.
_Avoid_: Collapse, universe end, apocalypse

**Primary**:
The optional Body that another Body is grouped under in a System's drawn hierarchy; absence means the grouping is not established, not that the Body stands alone. It names how a System organises its Bodies for presentation and naming, and asserts no revolution: in Damocles the recovered System is static apart from its comet, so a Body's Primary is not something it goes round.
_Avoid_: Parent, centre, star, inferred Primary, orbit, revolution

**Atmosphere**:
Whether a Body has air, and, for Enhanced presentation, how thick its Haze is. Damocles and Mercenary III recover whether a Body has an Atmosphere; how thick it is, and TARG's Atmosphere as a whole, are authored.
_Avoid_: Air, weather, sky colour

**Haze**:
Enhanced presentation's fading of the distant world toward the horizon colour of the Body the player stands on, as thick as that Body's Atmosphere. It is absent in space, indoors, in Enclosed Regions and on a Body with no Atmosphere, and never touches what is fixed to the view, such as a cab.
_Avoid_: Fog, distance fade, depth cue, weather

**Weather**:
Enhanced presentation's variation of a Body's Haze thickness over time, from clear days to mist. Its Weather profile belongs to the Body; each local Body Day has one Weather (Clear, Hazy or Mist), picked deterministically from that profile and the observer's day number, and Body Time shapes it within the day. A Body with no Atmosphere has no Weather, and Weather is absent wherever Haze is. It is never part of Session State, a Save or a Golden Trace.
_Avoid_: Fog, climate, atmosphere, random weather

**Sky Pass**:
The one description of a frame's sky that every Title fills for Enhanced presentation, drawn in layers back to front: a gradient dome, the stars, then the sun, moons and comet in list order. Damocles and Mercenary III fill it in the ST's screen rows; Targ fills it with its twilight dome and phased Orbs. One triangulator turns every Title's Sky Pass into the frame's sky (ADR 0089).
_Avoid_: Sky batch, sky vertices, skybox

**Orb**:
A sky Body drawn at a fixed angular size facing the eye, lit toward the sun with its phase, and with its rim and terminator feathered over an output pixel into whatever the earlier layers of the Sky Pass put behind it. Targ's sun and moons are Orbs.
_Avoid_: Moon sprite, sky disc (a Damocles disc is measured in screen rows instead)

**Body Rotation**:
The rate at which a Body turns about its own axis, together with the **Body Day** it implies — the time for one full turn. It is the only motion a recovered System may attribute to a Body that is not the Body moving: it turns the Body's surface frame under a System frame that stays put, so a sun or moon crossing a surface sky is the observer's own Body turning. A Body Day is a duration, not a clock the game shows.
_Avoid_: Orbital period, revolution, day/night cycle, spin rate, phase

**Body Landing**:
A craft's passage from space flight onto a Body: the moment the game puts the craft, still aboard, over a point on the Body it nears and binds that Body. It is the same event whoever flies the craft; a manual Body Landing and a TOURCRAFT's automated one differ only in what steered the craft there and in what the game does to the point on the way in. It is not a touchdown: the craft arrives in the air above the surface.
_Avoid_: Arrival (the opening presentation), arrival scan, touchdown, docking

**Body Entry**:
What the game does to the session when a Body becomes current, whether through a Body Landing or a Transporter hop: its environment, sky and colour, and any encounter request the new Body raises. It is part of the switch, not something the player sees as a separate step.
_Avoid_: Arrival effects, arrival, Body switch (the whole change of current Body)

**Body Time**:
Local solar time at an observer on a Body, scaled to a 24-hour face whatever the Body Day's real length: 12:00 is when the sun stands over the observer's longitude, and 00:00 is opposite it. Its reading changes as the observer travels east or west.
_Avoid_: Body Day, Impact Clock, panel clock

**Island**:
One authored landmass on a Body's Globe, optionally carrying one canonical surface patch: a window of the Body's surface laid onto the Globe, with no claim that the whole surface maps onto the sphere; neither a Damocles Place whose recovered kind is `ISLAND` nor a recovered Damocles Island is an Island in this sense.
_Avoid_: Continent, surface map, Damocles place, Damocles Island, level

**Range**:
Which scale band a view occupies, determining what is presented without changing the view's continuous Pose. Every view of a Body under Enhanced presentation, in the Flyover or in play, shares three, named relative to the nearest Body — Orbital, Coastal or Surface — and passes between them by a Range Handoff. The Atlas has its own five — System, Body, Coastal, Settlement and Street — of which System is the whole Gamma System and the other four are bands within one Body rather than a hierarchy, because Damocles Islands and Settlements do not nest.
_Avoid_: Level of detail, zoom level, scene, mode

**Globe**:
A Body drawn as a sphere carrying its Islands, seen at Orbital and Coastal Range in the Flyover and in Enhanced play. It is neither a Damocles sky disc measured in screen rows nor a Targ Orb in a surface sky.
_Avoid_: Planet mesh, disc, Orb, Arrival disc

**Range Handoff**:
The Enhanced-only presentation that carries a view continuously from one Range to the next, so a Body's Globe gives way to its surface without a cut. In the Flyover it follows the Pose; in play it is laid over the recovered moment of take-off or landing and changes no Game Semantics.
_Avoid_: Approach view, transition, landing cut, zoom

**Flyover**:
The shell-owned internal development surface in which a free Camera moves through a System for rendering inspection without a Gameplay Session; it is neither the Game Surface nor a fidelity claim.
_Avoid_: Free-flight mode, spectator mode, Gameplay Session, game viewer

**Atlas**:
The shell-owned sessionless map surface presenting the Gamma System and its Bodies top-down, continuously across its Ranges from the whole System down to structure footprints, drawing only recovered content or content explicitly labelled derived or authored, and showing what is not recovered as a gap. It can select an Atlas Pin and request Atlas Travel without owning play. It is neither the Game Surface nor a fidelity claim.
_Avoid_: Map mode, Game Surface, Flyover, Catalogue marker map, world map

**Atlas Pin**:
One selected point on a Body's surface, independent of the player's position.
_Avoid_: Location, player marker, waypoint collection

**Atlas Travel**:
An authored exploration action that moves the player and any occupied object to an Atlas Pin within the same Gameplay Session, without a journey or passage of game time.
_Avoid_: Vehicle travel, recovered travel, new session

**Trace Oracle**:
The accepted macOS implementation frozen at the annotated `trace-oracle-last-good` tag, together with the deterministic traces it regenerates, held as the tagged equivalence authority that the canonical browser implementation must reproduce rather than as a live implementation (ADR 0019).
_Avoid_: Golden master, reference app, source of truth

**Golden Trace**:
One deterministic, full-precision record of a run the maintainer has accepted, emitted by the Trace Oracle for the canonical implementation to reproduce. Derived from the Data Payload, and tracked beside it so a divergence reads as a diff (ADR 0029).
_Avoid_: Snapshot, baseline, fixture, expected output

**Trace Scenario**:
A named, reviewable description of one run a Golden Trace is emitted from: which emitter, what inputs, and the state it starts in.
_Avoid_: Test case, trace config, run spec

**Replay Gate**:
The check one ported module must pass before the next is ported: it drives the module from a Golden Trace's recorded inputs and requires every asserted value to equal the recorded one exactly. It compares parsed values rather than file bytes, because two languages spell the same number differently and a byte comparison would fail on spelling rather than on behaviour. A module whose gate is not green is not ported.
_Avoid_: Byte comparison, snapshot test, golden master test, regression test

**Game Semantics**:
The fidelity-governed rules and state transitions that determine outcomes and meaningful future state from Semantic Actions and time, independently of the Browser Shell and Web Adaptations.
_Avoid_: Game logic, gameplay layer

**Mission**:
A Benson-script-driven assignment offered by one of Targ's factions, comprising an offer, one or more Objectives, and a resulting reward or world-state consequence. A Mission is never accepted or declined: there is no such state to hold. It is the durable relationship between a briefing, its Objective predicates, and the consequences the Benson Scripts author, and its progress is legible only in what those scripts already own — Object Residence and flags, credits, engine flags, and Ship Delivery. Hearing a briefing commits the player to nothing, and the two factions' Missions are not exclusive of each other.
_Avoid_: Quest, job, Objective, accepted Mission, Mission flag

**Objective**:
One condition within a Mission, such as acquiring, delivering, or destroying something, whose satisfaction advances that Mission.
_Avoid_: Mission, task, goal

**Site**:
One cell of the city the player can destroy from the air, belonging to the Palyar, occupied by the Mechanoids, or neutral between them; a Site is the unit both factions count, so the surface's other structures are not Sites.
_Avoid_: Building, target, structure, block

**Site Ledger**:
The record of which **Sites** are destroyed, which have spent their **Faction Reaction**, and how many destructions each faction has suffered in a **Gameplay Session**. The Anti Time Bomb can restore a Site without undoing a count or renewing a spent reaction, so destroying the same Site again can count twice.
_Avoid_: Destroyed list, damage map, destroyedBlocks, world state

**Faction Reaction**:
The Benson Script one Site dispatches when it is destroyed, chosen by that Site rather than by the faction that owned it; most Sites share one of two generic reactions, and a Site spends its reaction the first time it dispatches, so a Site restored and destroyed again reacts only once.
_Avoid_: Consequence, retaliation, alarm, script trigger

**Gratitude Threshold**:
The lead in the **Site Ledger** counts at which a strike earns gratitude from the opposing faction in place of the **Site**’s **Faction Reaction**. Each qualifying strike raises a gratitude **World Event**, but the player receives thanks at most once per **Gameplay Session**, whichever faction thanks them first.
_Avoid_: Reputation, faction score, reward tier, standing

**Attack State**:
Whether a hostile craft is presently hunting the player, set by the Benson Scripts and cleared by the encounter ending in either side's favour; it is a single condition rather than a count, so a second attacker cannot be pending behind the first.
_Avoid_: Aggro, alert level, combat mode, attackingShip

**Effect Slot**:
One of the fixed places a Gameplay Session keeps something that lives for a set number of frames and then goes — a shot in flight, the mark of an impact, a hostile craft on its way in. There are a fixed number of them, so what a slot holds is also the answer to whether another can begin.
_Avoid_: Particle, entity (for the slot itself), spawn, effect list

**Player Projectile**:
A shot the player has in flight, fired only from a pilotable craft (never on foot or indoors), which ends by striking something, leaving the world, or outliving its frames; in Targ and Damocles only one can be in flight on a surface at a time, while in Mercenary III up to three can be in flight simultaneously on a Body or in space.
_Avoid_: Bullet, laser, ammunition, weapon

**Hostile Projectile**:
The shot a hostile craft aims at the player, which ends the same three ways as a Player Projectile and, if it arrives, costs the player their craft or knocks them down on foot — never the Gameplay Session.
_Avoid_: Enemy fire, damage, hit points

**Ship Delivery**:
The state of the Interstellar Ship having been hired and being on its way, from the moment the hire is paid for until the craft has come to rest on the surface. It advances on its own while the player does anything else, and it ends only by the ship arriving; nothing the player does cancels it or hurries it.
_Avoid_: Ship inbound flag, delivery timer, hired Boolean, ETA

**Ending**:
A terminal resolution of a Gameplay Session recognised by the Reference Build, being either an Escape or a Defeat.
_Avoid_: Outcome, game-over state, win state

**Escape**:
A successful Ending in which the player satisfies one decoded route's craft and world-state requirements and leaves Targ.
_Avoid_: Win, victory, orbital transition

**Defeat**:
An unsuccessful Ending produced by a terminal failure recognised by the Reference Build.
_Avoid_: Loss, Game Over, failure state

**Ending Phase**:
How far an Ending's own presentation has got: absent throughout active play, entered the moment the Ending is produced, and advanced once more by the terminal presentation as it matures. It says nothing about which Ending was reached, and an Ending is not resolved twice by advancing it.
_Avoid_: gameComplete, win phase, game-over flag, Ending

**Movement Intent**:
The device-independent held request sampled by a Mover on each simulation step — turning, pitching, walking, strafing and running — distinct from persistent state and from a one-shot Semantic Action.
_Avoid_: Key state, held Semantic Action, control event

**Strafe**:
A sidestep on foot, perpendicular to the heading at the walk step, which neither original has. It belongs to the on-foot Mover rather than making a third one: it meets every refusal, gate and trigger that walking does, running scales it, and walking and strafing together go no faster than walking alone. It is offered only when the player opts into it.
_Avoid_: Sidestep, lateral walk, slide

**Semantic Action**:
A device-independent one-shot player command whose availability, conflicts, ordering, rate limits, and outcomes are governed by Behavior Cases.
_Avoid_: Movement Intent, key press, button press, scan code

**Head Command**:
One of the four Damocles Semantic Actions — Open, Read, Next, Previous — that the Reference Build binds to the numeric keypad's Enter, `*`, `+` and `-`. Only Open acts on the object at the head of the Carried Stack: on most objects it does nothing, and on one of the documents it opens that document on the Benson Panel's centre box. Read, Next and Previous act on the document already open, whatever the head has rotated to since, and only dropping the open object closes it. On a switch panel (Detonators, `TV CONTROL`, `GHETTOBLASTER`, and `GEIGER COUNTER`), Next and Previous switch it on and off, and Read does nothing. On the `A TO Z COMPUTER`'s panel, the centre box displays the current place or area name (or `OUT OF RANGE` when empty or in space), and Read, Next and Previous do nothing. The AUTHORS COMPUTER opens only while the player is seated on the AUTHOR'S CHAIR; on its panel the keypad digits pick a parameter, Next and Previous step its value, and Read destroys the numbered Body in parameter 4. On the Timed Detonator's panel a digit sets the charge, Next and Previous step the fuse, and Read arms the EXPLOSIVE at the head or disarms the one armed. The NOVAGEN SAFE opens only after a small blast has caught it.
_Avoid_: Keypad command, object command, document controls, read key

**Semantic Mode**:
An evidence-backed Game Semantics state class that determines which Semantic Actions are available, how they conflict, which transitions they cause, and their timing, independently of device bindings and Geometry Identity.
_Avoid_: Control scheme, vehicle identity, input mode

**Handler-Equivalence Class**:
A class of enterable Geometry Identities that share every parameter affecting their Semantic Action surface, conflicts, rate limits, and timing, so one member's proof stands for the whole class.
_Avoid_: Vehicle type, craft class, ship model

**Object-Conditioned Predicate**:
A fidelity-governed rule whose outcome depends on which Geometry Identity is involved, as distinct from the mode-neutral rules that hold whatever the player is interacting with.
_Avoid_: Object rule, per-object logic

**Residence-Conditioned Effect**:
A player-observable behavior selected by one or more objects' Object Residence — carried, in the current Room, in a specified Room, or out of the world — independent of how that Residence was reached. This is a deliberately narrower audit term than Object-Conditioned Predicate.
_Avoid_: Equipment effect, inventory perk, pickup effect

**Control Profile**:
A named set of device-specific Bindings that maps physical controls to Movement Intent and Semantic Actions.
_Avoid_: Keymap, input profile

**Binding**:
One physical control that a Control Profile maps to a Movement Intent or a Semantic Action, holding in every Occupancy or in only one.
_Avoid_: Key mapping, shortcut, hotkey

**Controls Page**:
The System Menu page that lists the active Control Profile's Bindings for the current Title, grouped by Occupancy, with the Occupancy the player is in marked.
_Avoid_: Keymap screen, help overlay, key reference, controls help

**Accommodation**:
An optional Web Adaptation that improves access through equivalent input or redundant presentation without changing Game Semantics or player-relevant timing.
_Avoid_: Assist mode, accessibility mode

**Extension**:
An opt-in gameplay addition that the original never had and that may change what the player can do or see, off in faithful play and never carried by a Save; unlike an Accommodation it is not equivalent input. Strafe and Free Look are Extensions, and so is Targ's run.
_Avoid_: Modernization, enhancement, mod, Departure

**Extended Controls**:
The one player setting that turns on the Strafe and Free Look Extensions together. It is a Browser Shell preference, not Session State, so turning it on or off leaves every Save as it would have been.
_Avoid_: Modern controls, FPS mode, advanced controls

**Free Look**:
Tilting the Pose's pitch up and down on foot, which neither original allows, within a fixed limit and at a fixed rate; the view stays where it is left. Everything that reads the Pose follows it, picking included. The pitch returns to level on boarding, on leaving, on a Location change, at the Arrival, and when Extended Controls is turned off. A Save never carries it, so a loaded Save starts level. Aboard, pitch is the craft's own attitude and Free Look does not apply.
_Avoid_: Mouse look, camera look, head tilt

**Display Composition**:
A validated arrangement of the world view, status information, and prompts within the Game Surface that preserves their governed information and behaviour.
_Avoid_: Layout mode, aspect mode

**Benson Panel**:
The instrument-panel Display Composition beneath the world view, presenting the Gameplay Session's readouts without changing play. Targ's uses recovered ST presentation over authored C64 readout adapters (ADR 0072); the actual Damocles Gameplay Session uses recovered artwork and title-specific writers, with remaining authored or unsupported readouts identified (ADR 0071).
_Avoid_: HUD, status bar, dashboard, cockpit

**Panel Rendition**:
Which visual treatment the Benson Panel wears — Targ or Damocles — changing chrome and typography without changing the gameplay data beneath. The authored Damocles treatment dressing Targ and Flyover's fallback remain presentation-only choices; the actual Damocles Gameplay Session's recovered panel is governed separately by ADR 0071.
_Avoid_: Skin, theme, variant, panel mode

**Navigation Readout**:
The wide navigation window of the Benson Panel's lower row, which the Reference Build prints as three digits an axis. It is one window showing one of two readouts according to where the player is: the Body Coordinate Readout within a Body, the System Coordinate Readout in space. Which of the two it is currently showing is part of what the window means, so naming a value from it without naming its mode says nothing.
_Avoid_: The coordinates, nav window, position display

**Body Coordinate Readout**:
The Navigation Readout's mode within a Body, naming the player's position on that Body as a Body Coordinate Step an axis: one step is four Surface Cells, a Body spans 1024 steps an axis, and each step prints rescaled from 1024 to 1000. The Damocles Panel Rendition computes it; Targ's stands at nought, having no Body behind it.
_Avoid_: Planet coordinates, moon coordinates, world coordinates, nav digits, System Coordinate Readout

**System Coordinate Readout**:
The Navigation Readout's mode in space, naming the player's own position in the System as a signed coarse cell an axis, x then y then z, each printed as an unsigned magnitude with a negative axis marked in red and a magnitude past 99 as `**`. The cell is `$10000` engine units — the high word of the position longword, an arithmetic floor — which is far larger than the spacing of a Body cluster, so neighbouring Bodies read alike and a reading names a neighbourhood rather than a place. It describes the observer and never a Body: a Body read from below the System's plane reports a negative y though the Body itself lies on it.
_Avoid_: Body Coordinate Readout, Body coordinates, planet coordinates, system position

**Body Coordinate Step**:
The unit of the Body Coordinate Readout, and unrelated to the System Coordinate Readout's cell, which counts a different frame: `$40000` surface-grid units, which is four Surface Cells, so a 16-cell workspace spans four steps. A Body's surface is 1024 steps an axis, the same 1024-step turn the yaw word counts, and the z axis carries a fixed quarter-turn bias.
_Avoid_: Body cell, coarse cell, planet unit

**Cell Readout**:
The navigation window beside the Navigation Readout, naming the player's Island-Local Cell two digits an axis, a negative axis marked in red and a magnitude past 99 printed as `**`. It is the readout that moves as the player walks, and it is distinct from the Body Coordinate Readout beside it whatever the original's own documentation calls either window. Because it is island-local it names a location only with the island it was read on.
_Avoid_: Grid reference, city coordinates, location coordinates, tile readout, Body Coordinate

**Impact Clock**:
The Damocles Panel Rendition's `HH-MM-SS` window counting down to the comet's arrival and then up past zero, spending one second every fifty VBLs, or every two hundred once a Wish has granted MORE TIME, and rolling whole days separately. A fresh game is given `04-19-20` of it on the title screen, and the original's scripted arrival has spent an hour and a half of that before the player first stands on Eris. It is Damocles's alone: the Targ rendition's clock is the Targ Orrery's local time.
_Avoid_: Countdown, comet timer, deadline clock, session clock

**System Menu**:
The Browser Shell overlay opened with Escape that pauses stepping and owns the settings page, the Controls Page and the Save chooser; shell chrome, never part of the Game Surface.
_Avoid_: Pause menu, options screen, main menu

**Title Logo**:
A Title's small mark at the head of every System Menu page, recovered from that Title's own release; until it is recovered, the Title's name in its own typeface stands in for it (ADR 0063).
_Avoid_: Wordmark, title screen, branding, Destination Mark

**Shell Console**:
The Browser Shell's slide-down development command line, reaching the Gameplay Session's own actions and the stores that own each preference, Save, and adjustable presentation value rather than the state behind them; it admits development changes to play, which is why its commands are never part of a trace (ADR 0028). Atlas Travel is a separate authored exploration action (ADR 0050).
_Avoid_: Cheat console, terminal, dev overlay

**Initial Release**:
The complete _Mercenary: Escape from Targ_ experience delivered by this effort, with extension seams for _The Second City_ but without that expansion's content; Damocles is out of Initial Release scope and waits until after _The Second City_ (ADR 0021).
_Avoid_: Mercenary 1, base game, Damocles, multi-title release

**The Second City**:
The Commodore 64 expansion of _Mercenary: Escape from Targ_, and the only expansion this remake's Initial Release leaves a Content Overlay seam for.
_Avoid_: Mercenary 2, Damocles, mission disk

**Damocles**:
Novagen's 16-bit sequel (_Mercenary II_), set in the Gamma System after the player has left Targ; not a Content Overlay and not _The Second City_; a Title of this one multi-title Independent Implementation, playable at its own path with no ordering relative to _The Second City_ (ADR 0021, ADR 0043).
_Avoid_: Mercenary 2 (for The Second City), expansion, mission disk, second Independent Implementation

**Gamma System**:
Damocles's multi-body setting as Confirmed in Working-Authority Evidence: a named celestial roster (including DAMOCLES and VOID), packed place labels, and object catalogues — not Targ Location as surface-or-Room.
_Avoid_: Targ world, Location (for Damocles bodies), solar system pack

**Damocles Model**:
One reusable geometric definition recovered from the Working Authority, independent of its name and of the places where it appears. Alternate visual forms remain separately evidenced. Catalogue record families (object, surface assembly, building detail) do not by themselves establish exterior or interior use; building detail can serve both.
_Avoid_: Object instance, Surface Structure

**Damocles Instance**:
One identified occurrence of a Damocles Model in the world, with its own recovered location and orientation; an unknown location is not a placement at the origin.
_Avoid_: Model, mesh

**Damocles Place**:
One named location in Damocles that may contain multiple instances and interiors; a place name alone establishes neither its position nor its contents.
_Avoid_: Model, building shape

**Damocles Island**:
One landmass on a Body in Damocles, recovered as a closed coastline outline placed at its own origin in Body Coordinates and painted in its own land colour. It is not the authored Flyover Island, and it is not the Structure Workspace it selects: an island carries no name of its own, may bind no workspace at all, and a Body may carry many. A Body's surface outside every island is sea in that Body's own base colour.
_Avoid_: Island (for the Flyover sense), continent, landmass patch, workspace, Settlement

**Mercenary III Island**:
One landmass on a Body in Mercenary III, recovered from that Title's own image in the same shape as a **Damocles Island**: a closed coastline outline at its own origin, painted in its own land colour. Unlike a Damocles Island, each one names a workspace group, and whichever is the **Selected Island** decides the workspace bound: the two never disagree. It shares a Damocles Island's routines, never its records: neither Title's islands are evidence for the other's.
_Avoid_: Damocles Island (for Mercenary III), Island (for the Flyover sense), Dion island, active island, workspace

**Damocles Float**:
The number format Damocles and Mercenary III compute in: a binary exponent over a signed mantissa normalised between one and two, multiplied and squared by adding logarithms from a table rather than exactly. The craft pass, the object selection and the choice of the **Damocles Island** nearest the player are all computed in it, so their answers differ slightly from exact arithmetic.
_Avoid_: Native float, log float, fixed point

**Selected Island**:
The one **Damocles Island** or **Mercenary III Island** the player is held against on the Body in hand: the island whose coast gives the **Land/Sea Answer** and whose location table fires. It is chosen by the nearest-origin search on Body entry and kept while the player stays inside its extent box, so near a coast it can differ from the island whose origin is nearest; which island owns a fixed placement is still asked by the nearest search, never of the Selected Island.
_Avoid_: Nearest island, active island, home island, current island

**Land/Sea Answer**:
Where the player's position on a Body stands against the **Selected Island**, in three values: `core` inside that island's authored inner box, `land` elsewhere on it, and `sea` off it. It is one query, not three rules: the coast a player cannot walk across, the refusal to leave a craft over water, and the colour the ground plane is drawn in are the same answer read by three consumers. It is measured against one island, so it never merges two, and a Body carrying only a coastline-less record answers `core` everywhere, having no coast.
_Avoid_: Land test, water check, coastline collision, Damocles Island

**Settlement**:
One named inhabited grouping on a Body, recovered as the named area a Structure Workspace publishes together with the Damocles Places in it. A Settlement may lie on a Damocles Island and does not require one — most Bodies carry a Settlement with no island under it — and an island may carry no Settlement. Whether a given recovered area name names a Settlement or the island it sits on is not established by the name alone.
_Avoid_: City, base, town, Damocles Island, Structure Workspace, area

**Taxi**:
A Dion service craft that runs a fixed route around one Settlement. A player holding the TAXICARD calls it, boards it, picks a destination on its route, and leaves with L at that destination on foot. Most Taxis charge a Fare for as long as the player is aboard. It belongs to its Settlement, not to its Body, so a Body may have taxis in one Settlement and none in another. It is not a TOURCRAFT, which carries a passenger between Bodies.
_Avoid_: Cab, shuttle, ambient taxi (for the service as a whole), service slot

**Fare**:
The cash a Taxi takes for every tick the player is aboard, from boarding until they leave. Boarding does not check cash; when the cash runs out, the player is set down wherever the Taxi is. METIS and TOLOSA have no Fare.
_Avoid_: Price, ticket, toll

**Driver Script**:
The scripted dialogue a **Taxi** plays for its passenger, selected by the ride's origin and destination when the passenger Starts or continued on a timer while the passenger stays aboard, as CHALDEA's robot drivers do. Some Driver Scripts play only once.
_Avoid_: Taxi narrative, chatter (for the whole), commentary

**Taxi Call**:
The player's request, made with the TAXICARD, that a Settlement's Taxis stop for them. It names no place: the Taxis stop where one of them next reaches the cell the player is standing in, and the request lasts until the player boards or Starts.
_Avoid_: Hail, booking

**Bus**:
A Dion service craft that runs a lettered route in one Settlement. An empty Bus halts wherever its route passes the cell the player is standing in, and the player boards it there with B; the player leaves at the next Bus Stop after a Stop Request. The BUS PASS is not needed to board: while it is open, it names the next Bus Stop. Unlike a Taxi, a Bus is not called, has no chosen destination and charges no Fare.
_Avoid_: Coach, shuttle, service slot

**Bus Stop**:
A point on a Bus route marked as a stop: the only place a rider is set down, and the place the BUS PASS names as NEXT STOP. A Bus may halt for a waiting player at a point that is not a Bus Stop, and may pass a labelled place without one.
_Avoid_: Station, halt, route point (for a marked one)

**Stop Request**:
The rider's request, made with L at any time during a Bus ride, to be set down at the next Bus Stop. It lasts after the player leaves, until their next boarding.
_Avoid_: Bell, leave request, next-stop request

**Service Pass**:
One frame's update of a Settlement's Taxis and Buses. B lets a player board for the next ten Service Passes only.
_Avoid_: Tick, bus step, pass (alone, which reads as the BUS PASS)

**TOURCRAFT**:
Mr Bil's private spacecraft, which carries a passenger between METIS and TOLOSA on a recorded TOURCRAFT Flight that the passenger does not steer. It is not a Taxi or a Bus, which stay within one Settlement.
_Avoid_: Shuttle, private craft, spacecraft (alone)

**TOURCRAFT Flight**:
One recorded passenger flight of the TOURCRAFT: outward from METIS to TOLOSA, or the return from TOLOSA to METIS. The Body the player boards on chooses which; each ends with a Body Landing on the other Body and sets the player down there on foot. Either may be flown again.
_Avoid_: Journey, trip, playback (for the flight as a whole)

**Body Coordinate**:
A position on a Body's surface, measured in Surface Cells from that Body's own origin. The surface is 4096 cells an axis and wraps on both, so two Body Coordinates far apart in number may be neighbours, and no Body Coordinate is outside the surface. It is the only address that identifies a location on a Body on its own.
_Avoid_: World coordinate, absolute position, Island-Local Cell, Body Coordinate Step

**Island-Local Cell**:
A Surface Cell counted from a Damocles Island's origin rather than from the Body's, which is what the Cell Readout prints and what a Damocles Place's cell names. It is signed and unbounded, coinciding with the bound Structure Workspace's own cell only while the position is inside that 16-cell window. An Island-Local Cell names a location only together with the island it is local to: the same label on two islands is two different places.
_Avoid_: Surface Cell, cell reference, grid reference, Body Coordinate

**Entrance Attachment**:
One recovered post-plan component of a Damocles Model, allocated its own attachment slot counting down from `$03FC`, whose control word is its Attachment Constructor. While the Pose is inside that attachment's Proximity Box, each moving leaf advances one model unit per tick until it stands eight units inside its outer edge; outside the box the leaves return and re-close. The leaves stay in the region queue for the whole motion, and a region naming the slot is selectable only while the attachment's latch reads fully open. The latch settles on the tick the leaves reach an endpoint, or on the tick after it, as the constructor's path compares its edge. Capital Spaceport's `$4200` two-leaf X entrance and STATE OFFICE's `$8200` two-leaf Z entrance are two members of one family, not two mechanisms.
_Avoid_: Doorway, detail door face, Entrance Latch, spaceport door

**Attachment Constructor**:
The recovered reading of an Entrance Attachment's control word: its sign selects the motion and region-inset axis (X or Z), bit 9 selects one or two leaves, and bit 8 selects which side a single leaf moves from. It names how the closed rectangle becomes leaves; it is not the live latch that says where they currently stand.
_Avoid_: Door type, control flags, attachment kind

**Proximity Box**:
The recovered lower-inclusive, upper-exclusive model-local X/Z bounds carried by each Entrance Attachment and tested by the Working Authority against the Pose; Capital Spaceport's entrance carries X 1200–1600, Z −1200–−200, and STATE OFFICE's carries X 100–500, Z −200–0.
_Avoid_: Trigger radius, doorway bounds, collision box

**Region Gate**:
What a recovered structure region requires before it can be selected: nothing, a named attachment slot's fully-open latch, or the reserved `$0200` unconditional passage. The gate is read from the region's own flags; a passage carries no attachment and no open endpoint.
_Avoid_: Door flag, region mask, collision layer

**Enclosed Region**:
A recovered Damocles structure region the engine marks as shut off from outside: while the player is in one, none of the outdoor world is drawn, and it receives no Sunlight. A region not so marked shows the outdoor world through its openings and is lit as outdoors is.
_Avoid_: Interior, Room (for Damocles), windowless room

**Floor Table**:
The twelve bytes in a scaled Surface Structure's alias record naming which structure each of its levels binds, zero where a level has no floor. The level indexes it; the storey pitch in the same record gives that floor its height. Level 0's entry is the ground bind.
_Avoid_: Storey list, floor map, level index

**Floor**:
One level, 0 to 10, of a Surface Structure that its Floor Table binds to a structure. Inside a structure the player stands on exactly one Floor, at a height that Floor and the storey pitch fix.
_Avoid_: Level (bare), storey, basement

**Floor Label**:
The character a Damocles Lift shows for a Floor: `G` for Floor 0, `B` for Floor 10, the digit otherwise. It is a label, not a position: Floor 10 is the highest Floor in the structure's coordinates. The game draws it as wall text on the structure beside each lift car, and on some landings, showing the Floor the lift is at or passing.
_Avoid_: Basement, floor number

**Wall Text**:
Vector text a Surface Structure's own record places on one of its faces. The game draws it straight after that face whenever a region draws the face. It is literal text, a Floor Label, or a live token such as a door key letter. Font 4 is an alien script that draws as font 3 while the player carries READING GLASSES or RED HERRING.
_Avoid_: Sign, decal, building-detail text

**Damocles Lift**:
A structure region whose flags mark it as a lift, where a player on foot changes Floor by key. It reaches only the Floors its Floor Table binds, and refuses every other Floor and the one its Floor Label already shows. It rides in the order B, G, 1 … 9, so Floor 10 lies just below Floor 0 on the ride, though it is the highest Floor in the structure's coordinates. Mercenary III's lift is the same mechanism, and the two Titles share its rules.
_Avoid_: Elevator, Lift Journey, lift object, lift attachment

**Transporter**:
A resident object that carries a player who walks into it to the next available Transporter round the Transporter Ring, the direction set by which side they enter from; a player on foot standing in one may instead name any Transporter by its digit. It carries them to wherever that Transporter now lies, not to a fixed place; a carried Transporter lies in VOID, so its digit takes the player there, into its own cube.
_Avoid_: Teleporter, portal, transporter pad

**Transporter Ring**:
The fixed cyclic order of the ten Transporters, by slot. Walking into a Transporter moves exactly one available place round it, passing over any that are unavailable, such as one being carried.
_Avoid_: Transporter network, route, destination menu

**Structure Workspace**:
The single bound current-cell Damocles Instance whose plan, attachments and regions the Working Authority holds live. Region selection, the selected-region ±11 eye clamp and plan drawing apply only while the Pose is in the central half of that cell on both axes; attachment motion is deliberately broader and may finish re-closing that instance's leaves outside it.
_Avoid_: Active structure, current building, bound model

**Entrance Latch** (historical):
The #237 Gameplay Session boolean that opened Capital Spaceport's Entrance Attachment on first entry to the Proximity Box and never cleared. Recovered motion uses the live RAM latch `$5E3D` (`$00` closed, `$01` moving, `$FF` fully open) and re-closes outside the box; the session stores that progress as open units and the latch, not this sticky flag.
_Avoid_: Doorway state, proximity state

**Plan Refusal** (historical):
The #237 authored post-Mover test against vertical plan segments and the closed Entrance Attachment. Recovered pushback is a selected-region XZ AABB clamp after the Mover, with neighbour handoff on a shared face; it is not Wall Contact.
_Avoid_: Wall Contact, collision system, Mover

**Damocles Catalogue**:
The read-only collection of recovered Damocles Models, Instances, Places, visual variants, and their evidence, including explicit gaps in recovery; the Damocles Gameplay Session reads it as Data Payload but it is not that session.
_Avoid_: Gameplay Session, Damocles world, level data

**Dion Catalogue**:
The read-only, sessionless collection of Mercenary III's recovered Bodies, placements, objects, Floors and shared geometry across the whole original world (ADR 0061), independently versioned from playable content and never a Gameplay Session. Selected records may be promoted into the Dion Data Payload through a bounded export (ADR 0065); Catalogue coverage does not establish gameplay reachability, and Dion records are not evidence for Damocles or from it.
_Avoid_: Dion world payload, Damocles Catalogue (for MIII), map data

**Coverage Ledger**:
The generated, validated account of every census reference a Catalogue must represent and every Geometry Identity it requires, with each identity's owner, decoder path, recovery state and preview evidence. Required geometry that is still missing keeps the Catalogue incomplete. A ledger count is recomputed from its records, never written by hand.
_Avoid_: Coverage report, checklist, Change Ledger

**Repeating Field**:
A structure group the original replicates across a Body by rule rather than by authored cells, as MIDAS fills its 256-cell workspace from one seed and selects cells modulo 16. Its workspace count is not a count of physical places, and its occurrences are computed for a Body Coordinate rather than listed.
_Avoid_: 256 buildings, tiled city, Settlement

**Damocles Script**:
A program from Damocles's successor 16-bit bytecode VM Confirmed in the Working Authority, distinct from a Benson Script and from the C64 Benson encoding (ADR 0015).
_Avoid_: Benson Script (for Damocles), game script, ST bytecode dump

**Location Trigger**:
A Damocles Script trigger that a structure group's location table fires when the eye enters a region: the table's entry names a cell, a region (or any indoor one) and a Floor, and the walk runs only when the region is reselected, not on a Floor change or a lift arrival. It is distinct from the triggers a pickup or a landing fires, and it shares their launcher, arming and one-shot rule.
_Avoid_: Room trigger, zone event, area script

**Key Latch**:
Damocles's `$7B61`: the make code of the last key the input poll read, whatever that key then did. A Damocles Script's `(OK?)` prompt clears it before asking and then compares it with Y, O and N once a frame, without consuming it, so a key pressed while the question scrolls in still answers it.
_Avoid_: Answer, key press event, pending key

**VOID**:
The staging place, named on the panel like a Body: a building of two rooms, INVENTORY and BRIEFCASE, where every carried object stands on the Floor of its place in the Carried Stack. A carried Transporter's digit takes the player there.
_Avoid_: Limbo, space, inventory screen

**Environmental Hazard**:
One of the four **Body**-environment conditions in Damocles — cold, heat, no air, or high pressure — that starts a timed survival warning or emergency escape unless the player carries a countering protective item; distinct from combat or explosion damage.
_Avoid_: atmosphere damage, weather hazard, status effect

**Damocles Death State**:
Where a lethal outcome — a zap, an explosion, or an Environmental Hazard — leaves the Damocles player: the main loop stops, the view fades to black, the Body reads VOID, and only restoring a Save leaves it; a Save made in it restores into it (ADR 0055).
_Avoid_: Game over, respawn, lives

**Damocles Ending**:
One of the Damocles Scripts that settles the comet's threat, with ERIS saved, both ERIS and DAMOCLES saved, ERIS lost, or the system unravelled, after which play carries on. It is not an Ending, which is terminal; blowing oneself up is the Damocles Death State, not a Damocles Ending.
_Avoid_: Ending, game over, win, losing screen

**Solution Playthrough**:
An automated browser run of one published solution to a Title against that Title's Gameplay Session, played by player inputs alone, to find where the session cannot follow it. The solution is a hypothesis checklist, never evidence about the original by its Title's research standard (Authoritative Evidence from the Atari ST Reference Build for Targ, Working-Authority Evidence for Damocles, the Mercenary III research baseline for Dion), so a step the session refuses is a lead rather than a verdict. Each Title's Solution Playthroughs keep their own Gap Ledger.
_Avoid_: Walkthrough test, MIII walkthrough test, autoplay, bot, Golden Trace

**Playthrough Chapter**:
One stretch of a Solution or Evidence Playthrough that begins from a declared Save of its Title, either built to stated assumptions or carried over from the previous chapter's end, so that one failure stops only its own chapter.
_Avoid_: Level, checkpoint, stage

**Unbroken Run**:
A Solution Playthrough run that plays a route's Playthrough Chapters in order in one session from a New Game, with no built start between them, to check what the built starts assume: the time earlier chapters spend, and what they leave carried, credited or placed.
_Avoid_: Chapter 5, full playthrough, soak test

**Evidence Playthrough**:
An automated browser run, by player inputs alone, of a route that its Title's own research decodes rather than a published solution, against that Title's Gameplay Session. Its steps cite that research, so a step the session refuses is checked against evidence the Title already holds, not against a hypothesis checklist. Its Playthrough Chapters are recorded in the Title's Gap Ledger beside the Solution Playthrough's.
_Avoid_: Research Playthrough, ending test, Solution Playthrough

**Gap Ledger**:
The generated account, one per Title, of every step of that Title's solutions and research-decoded routes that a Solution or Evidence Playthrough could not complete, each classed as a missing feature, a confirmed divergence, an unconfirmed lead, a solution error or a harness gap; distinct from the Coverage Ledger, which accounts for Catalogue geometry. A step the Gameplay Session cannot yet begin, such as one on a Body the Title does not yet offer, is recorded as a missing feature without being played.
_Avoid_: Bug list, coverage report, Coverage Ledger

**Step Regression**:
A step from a Solution or Evidence Playthrough that the committed Gap Ledger records as passed and a later playthrough run does not complete. It is not a class of gap: its cause is still classed as one of the five.
_Avoid_: Broken step, new gap

**Filled Presentation**:
Damocles's filled-polygon, palette-driven world view Confirmed in Working-Authority Evidence; the Game Surface mode of the Damocles Gameplay Session, distinct from Targ's wireframe line-list Game Surface (ADR 0019, ADR 0043).
_Avoid_: Wireframe view, remastered graphics, Departure Record

**Cast Shadow**:
The Enhanced-presentation darkening of a Filled Presentation face standing between DIALIS, where the sky draws it, and another face, with an edge as crisp as the polygon edges beside it, which the player may switch off; Authentic presentation never draws one. Only **Sunlight** casts one, so there is none by night or with DIALIS destroyed.
_Avoid_: Shading, ambient occlusion, lighting toggle

**Sunlight**:
The Enhanced-presentation direct light that DIALIS alone gives a Damocles Body's surface: it comes from where the sky draws DIALIS, it is present only by day and while DIALIS stands above the horizon, it fades in over DIALIS's first two degrees of elevation, and it is absent while DIALIS is a Destroyed Body and inside an Enclosed Region. No other Body gives light. A face Sunlight does not reach shows its recovered colour unchanged; Sunlight only brightens.
_Avoid_: Sun direction, daylight (the terminator's answer), moonlight, lighting
_Avoid_: Shading, ambient occlusion, lighting toggle

**Working Authority**:
The Damocles Atari ST program image, together with its pinned laboratory machine and TOS configuration, used as the authority for Damocles research; distinct from Targ's Reference Build.
_Avoid_: Reference Build (for Damocles), canonical ST ROM

**Working-Authority Evidence**:
Behaviour observed in the running Working Authority, or data decoded directly from it; when Damocles sources disagree, this outranks manuals and other 16-bit editions for that research programme, and is not Authoritative Evidence.
_Avoid_: Authoritative Evidence (for Damocles), port behaviour, manual intent

**Working Disassembly**:
Targeted, question-driven disassembly of the Working Authority's unpacked program image, produced by this project for one named research question; its text and any analysis project are untracked Restricted Material, and only the decoded facts enter tracked research notes with Research Provenance. Read for structure, never copied or translated (ADR 0002); not the community C64 Reference Disassembly.
_Avoid_: Reference Disassembly (for Damocles), source code, disassembly snapshot, MDDClone

**Content Set** (historical):
The complete immutable definition selected for a playable experience, resolved and validated before a session begins.
_Avoid_: Content pack, campaign, resource bundle

**Execution Environment** (historical):
The exact digest-bound combination of Content Set ancestry, resolved content, Lua release and security policy, host ABI, schema versions, and host-policy version required to execute a session or load its state.
_Avoid_: Compatible environment, runtime profile

**Content Overlay** (historical):
A versioned layer that names one exact Content Set ancestry and explicitly adds, replaces, or removes definitions before a new Content Set is resolved.
_Avoid_: Patch, DLC, load order

**Mod** (historical):
An untrusted, locally sideloaded Content Overlay whose resolved experience is outside the official Fidelity Contract conformance claim.
_Avoid_: Plugin, official expansion

**Session State**:
The complete set of mutable, future-affecting Game Semantics values for one play session.
_Avoid_: Save, Save Snapshot, runtime snapshot, game data

**Transition Log** (historical):
The authoritative ordered history of committed Game Semantics outcomes from which Session State is derived.
_Avoid_: Input recording, debug log, event telemetry

**Independent Implementation**:
New application code written without incorporating or mechanically translating the Reference Build's or Working Authority's program code, intended to support public distribution; this programme's destination is one multi-title Independent Implementation that can host _Escape from Targ_ and later Damocles (ADR 0021), not a separate Damocles remake body.
_Avoid_: Source port, ROM wrapper, second Independent Implementation (for Damocles)

**World Geometry Dataset**:
A lossless, provenance-backed representation of the Reference Build's object models, vertices, edges, instances, transforms, coordinate systems, layouts, bounds, identities, and visibility rules.
_Avoid_: Mesh dump, model pack

**Surface Cell**:
One addressed region of the surface, used as the unit for placing a Surface Structure and accounting for any Site there.
_Avoid_: Grid cell, tile

**Surface Structure**:
One reusable wireframe definition placed in one or more Surface Cells, distinct from Map Lines and from movable object geometry.
_Avoid_: Building, model, cell geometry

**Surface Region**:
A building's extent in play and the approach around it. Its placement names the region and the **Talk Script** that alone hears the player come near, arrive, leave and go away, and objects come to lie there or be taken.
_Avoid_: Zone, area, trigger volume, Location (which is the surface as a whole)

**Structure Reach**:
Which Surface Cells contribute Surface Structures to the view: only the occupied Surface Cell, as in the Reference Build, or the whole surface as Enhanced presentation.
_Avoid_: Building reach, draw distance, render radius

**Distant Structure**:
A Surface Structure shown from a Surface Cell other than the one the player occupies. In Enhanced presentation, Haze subdues it, so it reads behind the occupied cell's structure.
_Avoid_: Background building, far model, level of detail

**Geometry Identity**:
A stable, Research Provenance-backed identity for an entity in the World Geometry Dataset that remains valid when its interpretation or name changes.
_Avoid_: Object name, canonical name

**Geometry Asset**:
The editable geometry of one payload record — a Damocles Model, a Targ object model, Surface Cell or Room — as polygon loops, explicit lines and vertices that each keep a stable identity, with its drawn and walking forms held apart. It carries geometry and visual attributes only, and is linked to exactly one Asset Sidecar.
_Avoid_: Mesh file, Blender file, model file, GLB

**Asset Sidecar**:
The reviewable record of a **Geometry Asset**’s bounds, evidence and bindings to stable geometry identities. Until the placement migration in [ADR 0104](docs/adr/0104-author-gameplay-in-edl.md), it also supplies authored placements, game rules and **Talk Script** bindings.
_Avoid_: Metadata file, manifest, Catalogue (for the sidecar)

**Recovered Baseline**:
A Geometry Asset and Asset Sidecar exactly as re-extraction from the Data Payload yields them. A fresh one is recovered beside an edited asset for comparison and never replaces it.
_Avoid_: Original, golden copy, source asset

**Recovery Correction**:
An authored change that brings a Geometry Asset closer to Authoritative Evidence than its Recovered Baseline, recorded together with that evidence.
_Avoid_: Fix, patch, Creative Change

**Creative Change**:
An authored change that deliberately departs from recovered geometry.
_Avoid_: Mod, Extension, Departure, Recovery Correction

**Authored Asset**:
A Geometry Asset with no Recovered Baseline, created for the modern port rather than recovered from a game; everything in it is a Creative Change.
_Avoid_: Custom model, new model, mod

**Targ Asset Browser**:
The sessionless page that lists every Targ object model and structure as the game draws it (recovered, edited or authored) with its Geometry Identity and placements, so an author can find what to edit. It is not a Catalogue: it carries no Coverage Ledger or evidence.
_Avoid_: Targ Catalogue, model list

**Change Ledger**:
The per-asset record classifying every authored change, by element identity, as a Recovery Correction or a Creative Change; an authored change it does not classify fails review.
_Avoid_: Changelog, edit history

**Pose**:
Where a Camera is and how it is turned at one moment — a position, a heading, a pitch and a roll — named on its own so a single view can be asked for, recorded and compared without a session behind it.
_Avoid_: Position, viewpoint, snapshot, camera state

**Camera**:
What turns the world into a view for one Pose, together with its near limit and any explicitly imposed far limit.
_Avoid_: View, eye, transform, matrix

**Reference Viewport**:
The Reference Build's own 160×136 logical projection and 320×136 physical-pixel geometry — its centre and the fact that each logical horizontal coordinate is two pixels wide — mapped into the rendered frame. Ordinary and Distant Structure lines are clipped to the output frame's border before screen coordinates narrow to binary32; Far Points retain their separate rule.
_Avoid_: Screen size, resolution, canvas, aspect ratio, camera frustum, Game Surface

**Ink**:
Which of the wireframe's two drawing passes a line belongs to, dim or bright; the Reference Build splits a structure's edges between them and the difference is part of the visual language rather than a shading effect.
_Avoid_: Colour, brightness, shade, layer

**Screen Line**:
One world segment after projection: two screen coordinates and the Ink it is drawn in. It says what to draw and nothing about how to draw it.
_Avoid_: Edge, stroke, vector, polyline

**Far Form**:
What an object draws once it lies outside its detailed reach: a Far Point, or nothing at all. Every Title gives each object its own detailed reach and its own Far Form; the rule that chooses between the detailed and the far form is shared.
_Avoid_: Level of detail, LOD, impostor, far model

**Far Point**:
A Far Form of one point rather than the object's wireframe; at or above the eye it remains eligible at any range, while below the eye a Targ object's Far Point remains eligible only within Horizon Distance.
_Avoid_: Dot, sprite, level of detail, billboard

**Horizon Distance**:
The altitude-derived reach across Surface Cells within which a surface's roads are selected (Targ's Map Lines, Damocles's and Mercenary III's road runs) and, on Targ, a below-eye Far Point remains visible; each Title reads it from its own altitude table, and at high altitude it encompasses the whole surface.
_Avoid_: Far plane, draw distance, view distance, road radius

**Road Workspace**:
The occupied Surface Cell's road endpoints made available to its Surface Structure, allowing structure lines to continue to the junctions those roads reach.
_Avoid_: Deferred vertices, synthetic geometry, road mesh

**Map Lines**:
The surface's roads and runways, selected for a position and an altitude from the Reference Build's own tables rather than from the structures standing near the player.
_Avoid_: Roads, terrain, ground detail, map overlay

**Road Piece**:
What one road cell of a Damocles Settlement draws on the ground: the ground record chosen for the cell by its class from the Settlement's six selectors, turned by the cell's orientation, unless a placement in the Settlement's own stream replaced it. A Road Piece is the cell's surface; the run it lies on is the network.
_Avoid_: Road tile, road mesh, road segment, road model

**Selected Piece**:
The ground record a road cell's class chose from its Settlement's six selectors, whether or not a placement later replaced it. Recovered for every road cell, captured or not.
_Avoid_: Default piece, road type, piece name

**Drawn Record**:
The ground record a road cell actually draws, resolved for that cell alone — its orientation and scene joins applied, and any placement replacement taken — which may differ from its Selected Piece. Two cells sharing a Selected Piece may draw different geometry, so one cell's Drawn Record never stands in for another's.
_Avoid_: Override, drawn piece, resolved model, road geometry

**Visibility Selector**:
What decides which of the world's geometry is worth projecting for one Pose, before anything is projected: the selected Surface Structures, the Map Lines for where the player is, and the objects present — or, underground, one Room and the things standing in it.
_Avoid_: Culler, frustum culling, scene graph, filter

**Curated Name**:
A human game-world label attached to a Geometry Identity, marked verified when supported by Authoritative Evidence and candidate when its interpretation remains uncertain.
_Avoid_: Canonical identity, definitive name

**Preserved Quirk**:
Reference Build behaviour retained because it materially affects play or has been explicitly curated as part of the game's characteristic identity.
_Avoid_: Bug compatibility

**Fidelity Contract** (historical):
The versioned policy that defines how the Faithful Remake demonstrates observable equivalence to the evidence-derived baseline, including governed exceptions.
_Avoid_: Pixel-perfect clone, feels-the-same promise

**Behavior Case** (historical):
A versioned executable scenario with explicit Fidelity Conformance and/or Release Readiness claim scopes, dependencies, initial state, actions, expected observables, and Acceptance Envelopes. Fidelity-scoped cases additionally carry the evidence and classification required by the Fidelity Contract.
_Avoid_: Test case, MAS scenario, CSM scenario, anecdote

**Verification Run** (historical):
One execution of a Verification Plan in a recorded public or restricted environment, producing immutable results and a sanitized manifest.
_Avoid_: Test run, evidence session

**Conformance Report** (historical):
The immutable public-safe aggregation for one exact application build and Content Set, reporting Fidelity Conformance, Release Readiness, evidence lineage, diagnostics, and Release Eligibility.
_Avoid_: Test report, certification

**Release Eligibility** (historical):
The derived state in which an exact candidate is both conformant and release-ready with every required human approval already recorded; publication remains a separate maintainer action.
_Avoid_: Release approval, automatic publication

**Reference Mac** (historical):
The named Mac used for protected visual and characteristic-feel comparisons, with its actual hardware, operating system, display, settings, build, content, and tool metadata captured per Verification Run.
_Avoid_: Supported Mac, golden machine

**Behavior Catalogue** (historical):
The complete evidence-backed index of player-observable Reference Build content and behaviour, including its coverage and explicitly bounded uncertainties.
_Avoid_: Feature list, walkthrough

**Catalogue Entry** (historical):
One stable player-observable content or behaviour identity in the Behavior Catalogue, independent of its current interpretation or domain classification.
_Avoid_: Behavior Case, reference fact

**Acceptance Envelope** (historical):
The evidence-backed bounds within which an observable may vary without changing the preserved game.
_Avoid_: Close enough, tolerance guess

**Repairable Artifact** (historical):
A reproducible C64 hardware or software effect demonstrated not to have material player impact and therefore eligible for a governed repair.
_Avoid_: Obvious bug, free fix

**Departure Record** (historical):
A public, versioned decision accepting a necessary least-divergent mismatch from one or more Behavior Cases while retaining the original evidence-derived expectations.
_Avoid_: Exception note, silent improvement

**Authoritative Evidence**:
Behaviour observed in the running Reference Build or data decoded directly from it; when sources disagree, this evidence outranks manuals and other platform editions.
_Avoid_: Port behaviour, manual intent

**Research Provenance**:
The trace from a recovered fact or datum to ROM offsets, runtime addresses, source hashes, observations, and the interpretation used to reconstruct it.
_Avoid_: Extraction notes, reverse-engineering log

**Restricted Material**:
Original or expression-bearing Reference Build inputs, captured artifacts, or derived content withheld from publication unless expressly cleared for the intended use.
_Avoid_: Private asset, secret content

**Reconstructed Payload** (historical):
An immutable dataset or content artifact derived from Restricted Material for use by the Independent Implementation, governed separately from application code.
_Avoid_: Asset dump, extracted ROM data

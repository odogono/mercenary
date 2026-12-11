import { classifyPosition } from '../coast/islands.ts';
import { craftDivide, craftFloat, craftNegate } from '../craft/pass.ts';
import { subStellarLongitude } from '../craft/space.ts';
import { messageCharacter } from '../sound/stProgrammes.ts';
import { list, record } from './read.ts';
import type { DionSnapshot } from './session.ts';
import type { TourcraftContent } from './tourcraftContent.ts';
import type { TourcraftFlightState } from './tourcraftFlight.ts';
import { bodyCoast, heldPromotedIsland } from './tourcraftIslands.ts';
import type { TourcraftScriptState } from './tourcraftNarrative.ts';
import { numericCarries, type TourcraftState } from './tourcraftState.ts';
import { dionFlightView } from './tourcraftView.ts';

const word = (yes: boolean) => (yes ? 65_535 : 0);

/// Numeric carries supplement the semantic VM/playback/programme references.
/// Each update follows its owner: tick fields on VBL, sampled view on an atomic
/// frame. Inactive carries retain their previous bits.
/// `$6F56`, the Land/Sea answer: −1 ($FFFF) sea, 0 an island's core, 1 land. TOLOSA's set-down
/// reads $FFFF; on another admitted Body beyond METIS it is the shared classification of the
/// craft's position (#1067) against the Selected Island (#1291); METIS and space keep the
/// retained word. On the frame the Selected Island changes, the cell is measured from the island
/// it switched from (#1295).
const landSea = (
  content: TourcraftContent,
  f: TourcraftFlightState,
  held: string | null,
  retained: number,
  measuredFrom: string | null
): number => {
  if (f.body === 100) {
    return 65_535;
  }
  if (
    f.mode === 'space' ||
    f.body === 60 ||
    !content.promotion.bodyPlacements.some(b => b.offset === f.body)
  ) {
    return retained;
  }
  const coast = bodyCoast(content, f.body);
  const kind = classifyPosition(
    coast,
    { x: f.craft.x, y: f.craft.y, z: f.craft.z },
    coast.islands.find(i => i.id === held),
    measuredFrom === null
      ? undefined
      : coast.islands.find(i => i.id === measuredFrom)
  ).kind;
  return kind === 'sea' ? 65_535 : kind === 'core' ? 0 : 1;
};

export const updateTourcraftOwners = (
  content: TourcraftContent,
  s: DionSnapshot,
  previous: DionSnapshot,
  skyTail = false,
  measuredFrom: string | null = null
): TourcraftState => {
  const e = s.tourcraft!;
  const f = e.flight;
  const old = e.owners;
  const n = s.narrative as TourcraftScriptState;
  const update = (group: string, values: Record<string, number>) => ({
    ...old[group],
    ...values
  });
  const source =
    ' '.repeat(Math.ceil(Math.max(0, 48 - n.message.text.length) / 2)) +
    n.message.text;
  const local =
    n.message.scrollsOut && n.message.age >= 200
      ? n.message.age - 200
      : n.message.age;
  const selected =
    n.message.busy && local >= 1 && local <= 36
      ? messageCharacter(source, local).charCodeAt(0)
      : n.message.busy
        ? old['message']!['selectedGlyph']!
        : 0;
  const sampled = s.frame !== previous.frame;
  const copiedRoll =
    f && f.mode !== 'foot'
      ? dionFlightView(
          list(
            record(content.support['rotationTable'], 'rotationTable')['words'],
            'rotationTable.words'
          ) as number[],
          f
        ).roll
      : 0;
  // Surface refresh is in the deferred tail AFTER the accepted wait boundary.
  // Foot/space refresh before waiting. The flight tuple serves the next pass;
  // these numeric caches preserve the original boundary's earlier samples.
  const cachedCraft =
    f?.mode === 'surface'
      ? (previous.tourcraft?.flight?.craft ?? f.craft)
      : f?.craft;
  const cachedView =
    f?.mode === 'surface'
      ? (previous.tourcraft?.owners['view'] ?? old['view']!)
      : { pitch: s.pitch, roll: copiedRoll, yaw: s.heading };
  const view = sampled
    ? update('view', {
        cabinOffset: f?.cabinOffset ?? 0,
        eyeX: s.eye[0],
        eyeY: s.eye[1],
        eyeZ: s.eye[2],
        pitch: s.pitch,
        roll: copiedRoll,
        yaw: s.heading
      })
    : { ...old['view']! };
  const craft = sampled
    ? update(
        'craft',
        f
          ? {
              altitudeMultiplier:
                f.mode === 'surface'
                  ? (craftNegate(craftFloat(-f.priorPose[1])) - 0x10_00_00) >>>
                    0
                  : old['craft']!['altitudeMultiplier']!,
              contact: f.craft.contact,
              cosPitch:
                content.arithmetic.sine[(cachedCraft!.pitch + 256) & 1023]!,
              cosRoll:
                content.arithmetic.sine[(cachedCraft!.roll + 256) & 1023]!,
              cosYaw: content.arithmetic.sine[(cachedCraft!.yaw + 256) & 1023]!,
              eyeHeight: f.craft.supported,
              landBits: landSea(
                content,
                f,
                e.selectedIsland,
                old['craft']!['landBits']!,
                measuredFrom
              ),
              occupancyWord: f.mode === 'foot' ? 63 : 0,
              panelSpeed: f.craft.panelSpeed >>> 0,
              parameterSlot:
                f.mode === 'space'
                  ? 0
                  : f.mode === 'foot'
                    ? 65_535
                    : f.pilot === 'eagle'
                      ? 3
                      : 1,
              pitch: f.craft.pitch,
              pitchRate: f.space.pitchRate,
              priorX: f.priorPose[0],
              priorY: f.priorPose[1],
              priorZ: f.priorPose[2],
              roll: f.craft.roll,
              selector: f.mode === 'space' ? 2 : f.mode === 'foot' ? 1 : 0,
              sinPitch: content.arithmetic.sine[cachedCraft!.pitch & 1023]!,
              sinRoll: content.arithmetic.sine[cachedCraft!.roll & 1023]!,
              sinYaw: content.arithmetic.sine[cachedCraft!.yaw & 1023]!,
              speed: f.craft.speed,
              support: f.craft.supportLevel,
              swing: word(f.craft.swing),
              throttle: f.craft.throttle,
              turnRate: f.craft.turnRate,
              x: f.craft.x,
              y: f.craft.y,
              yaw: f.craft.yaw,
              z: f.craft.z
            }
          : {
              cosPitch: content.arithmetic.sine[(s.pitch + 256) & 1023]!,
              cosRoll: content.arithmetic.sine[256]!,
              cosYaw: content.arithmetic.sine[(s.heading + 256) & 1023]!,
              pitch: s.pitch,
              priorX: previous.eye[0],
              priorY: previous.eye[1],
              priorZ: previous.eye[2],
              roll: 0,
              sinPitch: content.arithmetic.sine[s.pitch & 1023]!,
              sinRoll: content.arithmetic.sine[0]!,
              sinYaw: content.arithmetic.sine[s.heading & 1023]!,
              x: s.eye[0],
              y: s.eye[1],
              yaw: s.heading,
              z: s.eye[2]
            }
      )
    : old['craft']!;
  let location = update('location', {
    bodyOffset: s.location,
    cell: s.cell,
    // `$7138` copies the Floor the label shows, `$7158`, once a frame.
    floor: e.lift.ride?.label ?? e.lift.floor,
    region: s.region,
    regionIndex: s.region
  });
  let sky = old['sky']!;
  if (sampled && f?.mode !== 'space') {
    // A service passenger (`$6EB2`) retains the original angular cache. Foot and numeric craft own the
    // surface refresh; Body phase contributes only its sampled high word.
    const riding = (e.buses?.ride.passenger ?? 0) !== 0;
    const longitude = riding
      ? old['view']!['longitude']!
      : (s.eye[0] >>> 18) & 1023;
    const latitude = riding
      ? old['view']!['latitude']!
      : ((s.eye[2] >>> 18) + 256) & 1023;
    Object.assign(view, { latitude, longitude });
    location = {
      ...location,
      group: heldPromotedIsland(
        content,
        s.location,
        { x: s.eye[0], z: s.eye[2] },
        e.selectedIsland
      ).group,
      surfaceBody: s.location
    };
  }
  if (skyTail && f?.mode !== 'space') {
    const body = content.system.bodies.find(b => b.offset === s.location)!;
    const latitude = old['view']!['latitude']!;
    location = {
      ...location,
      latitudeSample: latitude,
      longitudeSample:
        (old['view']!['longitude']! + (e.phases[s.location / 4]! >>> 16)) & 1023
    };
    const terminator = subStellarLongitude(content.arithmetic, {
      extent: body.encodedSize,
      turn: 0,
      x: body.centre[0],
      y: body.centre[1],
      z: body.centre[2]
    });
    const day =
      ((((terminator - location['longitudeSample']! + 256) & 512) + latitude) &
        512) !==
      0;
    sky = update('sky', {
      atmosphereDay: day && body.flags[3] !== 0 ? 32 : 0,
      bodyAtmosphere: body.flags[3]!,
      clipRows: !f || f.mode === 'foot' || f.craft.contact === 0 ? 136 : 68,
      dayBits: word(day),
      landColour: heldPromotedIsland(
        content,
        body.offset,
        { x: s.eye[0], z: s.eye[2] },
        e.selectedIsland
      ).landColour,
      skyColour: day ? body.skyDay : body.skyNight,
      skyDayColour: body.skyDay,
      skyNightColour: body.skyNight,
      substellarLongitude: terminator
    });
  } else if (skyTail && f?.mode === 'space') {
    sky = update('sky', { atmosphereDay: 0, clipRows: 136 });
  }
  if (sampled) {
    // Space keeps METIS's workspace, as it always has.
    const worldBody = s.location === 65_535 ? 60 : s.location;
    const home = heldPromotedIsland(
      content,
      worldBody,
      { x: s.eye[0], z: s.eye[2] },
      e.selectedIsland
    );
    // Relative world carry uses the active group's workspace origin. These are
    // retained independently of the physical and copied poses.
    const origin = home.origin;
    Object.assign(view, {
      relativeX: (s.eye[0] - origin[0]! * 65_536) >>> 0,
      relativeY: s.eye[1] >>> 0,
      relativeZ: (s.eye[2] - origin[1]! * 65_536) >>> 0
    });
    const height = craftFloat(-s.eye[1]);
    Object.assign(view, {
      drawingHeight: height,
      packedHeight: craftFloat(-(f?.craft.y ?? s.eye[1])),
      pitchTangent: craftDivide(
        content.arithmetic,
        content.arithmetic.sine[cachedView['pitch']! & 1023]!,
        content.arithmetic.sine[(cachedView['pitch']! + 256) & 1023]!
      ),
      rollCotangent: craftDivide(
        content.arithmetic,
        content.arithmetic.sine[(cachedView['roll']! + 256) & 1023]!,
        content.arithmetic.sine[cachedView['roll']! & 1023]!
      ),
      rollTangent: craftDivide(
        content.arithmetic,
        content.arithmetic.sine[cachedView['roll']! & 1023]!,
        content.arithmetic.sine[(cachedView['roll']! + 256) & 1023]!
      )
    });
  }
  return {
    ...e,
    owners: numericCarries({
      ...old,
      animation: update('animation', {
        ...(sampled ? { sampledAngle: old['animation']!['tickAngle']! } : {})
      }),
      craft,
      location,
      message: update('message', { selectedGlyph: selected }),
      sky,
      view
    })
  };
};

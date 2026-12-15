/// The event names and original entry identities for the Dion comparison.
import type { MappedTalkScript } from '../../talk/host.ts';
import business from './business.talk' with { type: 'text' };
import campaign from './campaign.talk' with { type: 'text' };
import drivers from './drivers.talk' with { type: 'text' };
import election from './election.talk' with { type: 'text' };
import journeys from './journeys.talk' with { type: 'text' };
import news from './news.talk' with { type: 'text' };
import timing from './timing.talk' with { type: 'text' };
import tolosa from './tolosa.talk' with { type: 'text' };

export const entries = new Map<number, string>();
const subject = (
  name: string,
  source: string,
  events: readonly (readonly [number, string])[]
): MappedTalkScript => {
  for (const [id, event] of events) {
    entries.set(id, event);
  }
  return {
    name,
    replaces: events.map(([id]) => id),
    source: source + '\n' + timing
  };
};

export const DION_TALK_SCRIPTS = [
  subject('tolosa', tolosa, [
    [0x35, 'To P C Bil HQ'],
    [0x43, 'Other TOLOSA ride']
  ]),
  subject('drivers', drivers, [
    [0x07, 'Registrar express'],
    [0x08, 'Registrar tour'],
    [0x09, 'Registrar return'],
    [0x0a, 'Election escort'],
    [0x0b, 'Galaxy advice'],
    [0x0c, 'Election warning'],
    [0x0d, 'Campaign detour'],
    [0x33, 'Prison release'],
    [0x34, 'Dooberry trip'],
    [0x36, 'Bacchus welcome'],
    [0x37, 'Casino shuttle'],
    [0x38, 'Dion welcome'],
    [0x39, 'Riss-Key'],
    [0x3a, 'Building supplies'],
    [0x3b, 'Planning advice'],
    [0x3c, 'Robot introduction'],
    [0x40, 'Return to Metis spaceport'],
    [0x41, 'To prison'],
    [0x42, 'Bil courtesy'],
    [0x44, 'Bacchus return'],
    [0x45, 'Casino return'],
    [0x46, 'Uncles'],
    [0x47, 'Boshers'],
    [0x48, 'Closed venues'],
    [0x49, 'Gabriels'],
    [0x4a, 'Closed club'],
    [0x4b, 'Last chance'],
    [0x4c, 'Bacchus departure'],
    [0x4d, 'Charlenes'],
    [0x4e, 'DHSS'],
    [0x4f, 'Lenders'],
    [0x50, 'Dion builder'],
    [0x51, 'Dion return'],
    [0x52, 'Dion local'],
    [0x53, 'Dion departure'],
    [0x54, 'Pyrotech shuttle'],
    [0x55, 'Bank of Gaea'],
    [0x56, 'Trade Commission'],
    [0x57, 'C Rooke'],
    [0x58, 'Pegasus'],
    [0x59, 'Vesta link'],
    [0x5a, 'Dion link'],
    [0x5b, 'Logos link'],
    [0x5c, 'Ur intercity'],
    [0x5d, 'Pyrotech one'],
    [0x5e, 'Pyrotech two'],
    [0x5f, 'Robot search'],
    [0x60, 'Vesta shortcut'],
    [0x61, 'Cheap ride'],
    [0x62, 'Brief ride'],
    [0x63, 'Restricted route'],
    [0x64, 'Galaxy connection'],
    [0x65, 'Eris connection'],
    [0x66, 'Gaea connection'],
    [0x67, 'Express to Eris'],
    [0x68, 'Vesta tour'],
    [0x69, 'Galaxy spaceport'],
    [0x6a, 'Eris link'],
    [0x6b, 'Eris direct'],
    [0x6c, 'Gum store'],
    [0x6d, 'Vesta local']
  ]),
  subject('journeys', journeys, [
    [0x19, 'Prison release message'],
    [0x29, 'Outward TOURCRAFT'],
    [0x2a, 'Return TOURCRAFT'],
    [0x05, 'Bil reception'],
    [0x06, 'Bil office']
  ]),
  subject('business', business, [
    [0x96, 'Loan office'],
    [0x97, 'Bank of Gaea'],
    [0x98, 'Lawson Bank'],
    [0x72, 'Land registrar'],
    [0x71, 'Instant Architects'],
    [0x9d, 'Mineral Trading'],
    [0x1e, 'Dooberry'],
    [0x9f, 'Tax office']
  ]),
  subject('campaign', campaign, [
    [0x14, 'Wilmot'],
    [0x15, 'Premiere'],
    [0x04, 'Eris Television'],
    [0x0e, 'Future Publishing'],
    [0x9a, 'News Intergalactic'],
    [0x9b, 'Europress'],
    [0x10, 'All advertising booked'],
    [0x16, 'Registrar lobby'],
    [0x17, 'Registrar office'],
    [0x0f, 'Registration'],
    [0x9c, 'Polling room'],
    [0x85, 'Ballot instructions'],
    [0x02, 'Vote for Bil'],
    [0x03, 'Vote for Mercenary'],
    [0x1b, 'Meet the voters'],
    [0x1c, 'Child'],
    [0x11, 'Vandalism'],
    [0x12, 'Gunfire'],
    [0x3e, 'Boshers'],
    [0x3f, 'Uncles Casino']
  ]),
  subject('election', election, [
    [0x77, 'Election result'],
    [0x13, 'Mining takeover'],
    [0x6f, 'Pass bill'],
    [0x70, 'Veto bill'],
    [0x76, 'Bil bankruptcy'],
    [0x78, 'Logos prison'],
    [0x79, 'Explosion'],
    [0x7a, 'Last mine'],
    [0x81, 'Fleet destroyed'],
    [0x18, 'Pulvin discovery']
  ]),
  subject('news', news, [
    [0x75, 'Bil chair'],
    [0x73, 'Bil taken'],
    [0x7e, 'Other entrance'],
    [0x82, 'First floor reception'],
    [0x83, 'Fourth floor reception'],
    [0x84, 'Reception directions'],
    [0x99, 'Intruder'],
    [0x9e, 'Tax enquiries'],
    [0x87, 'observer'],
    [0x88, 'air traffic'],
    [0x89, 'exceptional activity'],
    [0x8a, 'search'],
    [0x8c, 'patrol east'],
    [0x8d, 'patrol west'],
    [0x8e, 'patrol north'],
    [0x8f, 'patrol south']
  ])
];

export const turns = new Map([
  ['greeting', 0x4_07],
  ['short glance', 0x4_0a],
  ['slow turn', 0x4_0d],
  ['double glance', 0x4_10],
  ['long glance', 0x4_15],
  ['look back', 0x4_1a],
  ['three glances', 0x4_1f],
  ['quick look back', 0x4_2d],
  ['short pulse', 0x4_34],
  ['four pulses', 0x4_40],
  ['five pulses', 0x4_49],
  ['six pulses', 0x4_54],
  ['seven pulses', 0x4_61],
  ['eight pulses', 0x4_70]
]);

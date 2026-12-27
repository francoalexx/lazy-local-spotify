import { createHash } from 'node:crypto';
import { type ErrorCode, type Manifest, ManifestSchema, type Track } from '@lazylocal/contracts';

/** One state of the page to look at. Everything in it is invented. */
export interface Situation {
  packId: string;
  name: string;
  /** What to do to see it, when opening it is not enough. */
  note?: string;
  songs: number;
  /** How many of them were saved on an earlier visit. */
  saved: number;
  /** The first visit starts with "Get Spotify ready". */
  isFirstVisit?: boolean;
  /** Shows what a computer gets, for Apple Music. Without it: a phone. */
  computer?: 'mac' | 'windows';
  fails?: 'one song' | 'recording' | 'connection' | 'sharing' | 'half a link' | ErrorCode;
}

const NO_SONGS = { songs: 0, saved: 0 };

export const SITUATIONS: Situation[] = [
  { packId: 'pk_firstone', name: 'First visit', songs: 12, saved: 0, isFirstVisit: true },
  { packId: 'pk_nextones', name: 'Next batch', songs: 14, saved: 5 },
  { packId: 'pk_comeback', name: 'Coming back', songs: 8, saved: 6 },
  { packId: 'pk_nothings', name: 'Nothing new', songs: 8, saved: 8 },
  { packId: 'pk_windowsp', name: 'On a Windows PC', songs: 8, saved: 2, computer: 'windows' },
  { packId: 'pk_macbooks', name: 'On a Mac', songs: 8, saved: 0, computer: 'mac' },
  { packId: 'pk_longlist', name: 'A long list', songs: 100, saved: 40 },
  {
    packId: 'pk_onefails',
    name: 'A download that failed',
    songs: 7,
    saved: 0,
    fails: 'one song',
  },
  {
    packId: 'pk_norecord',
    name: 'Saved, but not recorded',
    note: 'Tap Save to Spotify, then choose Saved.',
    songs: 7,
    saved: 0,
    fails: 'recording',
  },
  {
    packId: 'pk_nonetwrk',
    name: 'No connection',
    note: 'Shows "Opening your songs…" for four seconds first.',
    songs: 1,
    saved: 0,
    fails: 'connection',
  },
  { packId: 'pk_turnoff1', name: 'A link that was turned off', ...NO_SONGS, fails: 'link_revoked' },
  { packId: 'pk_expired1', name: 'A link that has expired', ...NO_SONGS, fails: 'link_expired' },
  { packId: 'pk_wrongone', name: 'A link that is wrong', ...NO_SONGS, fails: 'invalid_token' },
  { packId: 'pk_halflink', name: 'Half a link', ...NO_SONGS, fails: 'half a link' },
  { packId: 'pk_nosongs1', name: 'No songs yet', ...NO_SONGS },
  { packId: 'pk_noshares', name: 'Not opened in Safari', ...NO_SONGS, fails: 'sharing' },
  { packId: 'pk_nothelps', name: 'Something went wrong', ...NO_SONGS, fails: 'bad_request' },
];

const FIRST = ['Paper', 'Slow', 'Harbour', 'Neon', 'Second', 'Copper', 'Winter', 'Loose', 'Velvet'];
const LAST = ['Lanterns', 'Weather', 'Season', 'Kitchen', 'Static', 'Ferry', 'Postcards'];
const ARTISTS = [
  'The Night Buses',
  'Marlow & Finch',
  'Ona Verrel',
  'Tin Orchard',
  'DJ Almost Home feat. The Borrowed Umbrellas',
];
/** A long title and one in another script, among the first songs, as in a real folder. */
const SPECIAL: Record<number, string> = {
  2: 'Everything We Left on the Last Train (Live at the Old Observatory)',
  4: '夜の散歩',
};

const pick = (list: string[], index: number): string => list[index % list.length] as string;

function makeTrack(index: number): Track {
  // 9 and 7 have no common factor, so 63 titles pass before one comes back, now with a number.
  const again = index >= 63 ? ' II' : '';
  const title = SPECIAL[index] ?? `${pick(FIRST, index)} ${pick(LAST, index)}${again}`;
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  return {
    sha256: hash(`song ${index}`),
    sourceSha256: hash(`source ${index}`),
    filename: `Song ${index + 1}.mp3`,
    title,
    artist: pick(ARTISTS, index),
    album: null,
    trackNumber: null,
    durationMs: 200_000,
    sizeBytes: 3_000_000 + ((index * 700_001) % 2_000_000),
    hasCoverArt: false,
  };
}

export function manifestOf({ packId, songs }: Situation): Manifest {
  return ManifestSchema.parse({
    schemaVersion: 1,
    packId,
    title: 'Songs for the drive',
    revision: 1,
    generatedAt: '2026-12-25T18:04:11Z',
    pipeline: { version: 1, codec: 'mp3', bitrateKbps: 320, id3: '2.3' },
    tracks: Array.from({ length: songs }, (_, index) => makeTrack(index)),
  });
}

import { FilenameSchema, type Track } from '@lazylocal/contracts';
import manifestFixture from '@lazylocal/contracts/fixtures/manifest.valid.json' with {
  type: 'json',
};
import { describe, expect, test } from 'vitest';
import { nameTracks } from '../src/filenames.ts';
import { chooseTags } from '../src/tags.ts';

describe('tags', () => {
  const none = { album: null, trackNumber: null };

  test('the source tags win, whatever the case of their names', () => {
    const tags = { TITLE: ' Real\n title ', Artist: 'Someone', album: 'Album', track: '3/12' };
    expect(chooseTags(tags, 'Other - Name.flac')).toEqual({
      title: 'Real title',
      artist: 'Someone',
      album: 'Album',
      trackNumber: 3,
    });
  });

  test.each([
    [{}, 'sub/Artist - A - B.mp3', { title: 'A - B', artist: 'Artist' }],
    [{}, 'sub/Just a name.mp3', { title: 'Just a name', artist: 'Unknown Artist' }],
    [{ artist: 'Tagged' }, 'Artist - Title.mp3', { title: 'Title', artist: 'Tagged' }],
    [{ title: 'Tagged' }, 'Artist - Title.mp3', { title: 'Tagged', artist: 'Artist' }],
    [
      { title: ' ', track: '0' },
      'Cafe\u0301.mp3',
      { title: 'Caf\u00e9', artist: 'Unknown Artist' },
    ],
    [{}, 'sub/   .wav', { title: 'Untitled', artist: 'Unknown Artist' }],
    [{ title: 'e\u0001\u0301' }, 'a.wav', { title: '\u00e9', artist: 'Unknown Artist' }],
  ])('%j and the file %s', (tags, file, expected) => {
    expect(chooseTags(tags, file)).toEqual({ ...none, ...expected });
  });
});

describe('filenames', () => {
  const [base] = manifestFixture.tracks as [Track, ...Track[]];
  let next = 0;
  function track(artist: string, title: string): Omit<Track, 'filename'> {
    const { filename: _, ...rest } = base;
    next++;
    return { ...rest, artist, title, sha256: String(next).padStart(64, '0') };
  }
  const names = (tracks: Omit<Track, 'filename'>[], previous: Track[] = []): string[] =>
    nameTracks(tracks, previous).map(({ filename }) => filename);

  test.each([
    ['AC/DC', 'What? "A*B" <C>|D\\E: F\u0007', 'ACDC - What AB CDE F.mp3'],
    ['A', 'Cafe\u0301', 'A - Caf\u00e9.mp3'],
    ['A', 'one  /  two', 'A - one two.mp3'],
    ['A', 'Wait. . .', 'A - Wait.mp3'],
    ['?', '?', '-.mp3'],
    ['A', 'e/\u0301', 'A - \u00e9.mp3'],
    ['.'.repeat(121), 'B', 'Untitled.mp3'],
  ])('%j and %j', (artist, title, expected) => {
    expect(names([track(artist, title)])).toEqual([expected]);
    expect(FilenameSchema.parse(expected)).toBe(expected);
  });

  test('the stem is at most 120 bytes, a number included, and no character is cut in half', () => {
    const long = '\u6771'.repeat(100); // three bytes each
    const [first = '', second = ''] = names([track('A', long), track('A', long)]);
    expect(first).toBe(`A - ${'\u6771'.repeat(38)}.mp3`);
    expect(second).toBe(`A - ${'\u6771'.repeat(37)} (2).mp3`);
    expect(Buffer.byteLength(second)).toBeLessThanOrEqual(124);
  });

  test('names that collide without regard to case are numbered', () => {
    expect(
      names([track('A', 'Stra\u00dfe'), track('a', 'STRASSE'), track('A', 'stra\u00dfe')]),
    ).toEqual(['A - Stra\u00dfe.mp3', 'a - STRASSE (2).mp3', 'A - stra\u00dfe (3).mp3']);
  });

  test('a track keeps its name when one with the same name arrives before it', () => {
    const [one, two, three] = [track('A', 'B'), track('A', 'B'), track('A', 'B')];
    const before = nameTracks([one, two], []);
    expect(names([three, two, one], before)).toEqual([
      'A - B (3).mp3',
      'A - B (2).mp3',
      'A - B.mp3',
    ]);
    // Also when the track that had the plain name is gone.
    expect(names([two], before)).toEqual(['A - B (2).mp3']);
  });

  test('the same MP3 twice is one track', () => {
    const one = track('A', 'B');
    expect(nameTracks([one, { ...one, sourceSha256: 'f'.repeat(64) }], [])).toEqual([
      { ...one, filename: 'A - B.mp3' },
    ]);
  });
});

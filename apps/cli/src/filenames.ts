import { filenameCollisionKey, type Track } from '@lazylocal/contracts';

const MAX_STEM_BYTES = 120;

function cutToBytes(text: string, maxBytes: number): string {
  let bytes = 0;
  let cut = '';
  for (const char of text) {
    bytes += Buffer.byteLength(char);
    if (bytes > maxBytes) break;
    cut += char;
  }
  return cut;
}

function stem(artist: string, title: string, maxBytes: number): string {
  const text = `${artist} - ${title}`
    .replace(/[/\\:*?"<>|\p{Cc}\p{Cs}]/gu, '')
    .normalize('NFC') // after the line above, which can bring a letter and its accent together
    .replace(/\s+/g, ' ')
    .trim();
  // Nothing is left of a name that starts with 120 dots.
  return cutToBytes(text, maxBytes).replace(/[. ]+$/, '') || 'Untitled';
}

/**
 * Turns finished files into the manifest's track list. The same MP3 twice is one track. A track that `previous` has
 * keeps its filename: on the phone, a swapped ` (2)` would overwrite another track.
 */
export function nameTracks(finished: Omit<Track, 'filename'>[], previous: Track[]): Track[] {
  const kept = new Map(previous.map((track) => [track.sha256, track.filename]));
  const unique = new Map<string, Omit<Track, 'filename'>>();
  for (const track of finished) if (!unique.has(track.sha256)) unique.set(track.sha256, track);

  const taken = new Set<string>();
  for (const sha256 of unique.keys()) {
    const filename = kept.get(sha256);
    if (filename) taken.add(filenameCollisionKey(filename));
  }

  function newName(artist: string, title: string): string {
    for (let copy = 1; ; copy++) {
      const suffix = copy === 1 ? '' : ` (${copy})`;
      const name = `${stem(artist, title, MAX_STEM_BYTES - suffix.length)}${suffix}.mp3`;
      const key = filenameCollisionKey(name);
      if (taken.has(key)) continue;
      taken.add(key);
      return name;
    }
  }

  return [...unique.values()].map(({ sha256, sourceSha256, ...rest }) => ({
    sha256,
    sourceSha256,
    filename: kept.get(sha256) ?? newName(rest.artist, rest.title),
    ...rest,
  }));
}

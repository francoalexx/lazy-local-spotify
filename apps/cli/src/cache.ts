import { createHash } from 'node:crypto';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PIPELINE_VERSION, type Track, TrackSchema } from '@lazylocal/contracts';
import type { Cover } from './audio.ts';
import { isMissing, sha256File, writeAtomic } from './files.ts';
import type { Tags } from './tags.ts';

// The cache has `<sha256>.mp3` for each finished file, and `<key>.json` for each set of inputs that led to one.

/** Everything that decides what a source becomes, apart from the ffmpeg version (docs/plan.md, Idempotence). */
export interface Inputs {
  sourceSha256: string;
  tags: Tags;
  cover: Cover | undefined;
}

/** What a source became. The filename is missing: it depends on the other tracks in the pack. */
export type Finished = Omit<Track, 'filename'>;

const FinishedSchema = TrackSchema.omit({ filename: true });

export function cacheKey({ sourceSha256, tags, cover }: Inputs): string {
  const { title, artist, album, trackNumber } = tags;
  // Embedded art is part of the source, so only a file beside it counts.
  const coverSha256 = cover && 'file' in cover ? cover.sha256 : null;
  const parts = [sourceSha256, PIPELINE_VERSION, title, artist, album, trackNumber, coverSha256];
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

/** Whether a finished track can have come from these inputs. It cannot tell one cover file from another. */
export const cameFrom = (track: Finished, { sourceSha256, tags, cover }: Inputs): boolean =>
  track.sourceSha256 === sourceSha256 &&
  track.title === tags.title &&
  track.artist === tags.artist &&
  track.album === tags.album &&
  track.trackNumber === tags.trackNumber &&
  track.hasCoverArt === (cover !== undefined);

export const cachedMp3 = (cache: string, sha256: string): string =>
  path.join(cache, `${sha256}.mp3`);

const recordFile = (cache: string, key: string): string => path.join(cache, `${key}.json`);

export async function hasHash(file: string, sha256: string): Promise<boolean> {
  try {
    return (await sha256File(file)) === sha256;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/** Call it after the MP3 is in place, so that a record means that the MP3 was finished. */
export const remember = (cache: string, key: string, finished: Finished): Promise<void> =>
  writeAtomic(recordFile(cache, key), (temporary) =>
    writeFile(temporary, `${JSON.stringify(finished, null, 2)}\n`),
  );

/** `undefined` when there is no entry, or a damaged one. */
export async function recall(
  cache: string,
  key: string,
  inputs: Inputs,
): Promise<Finished | undefined> {
  let text: string;
  try {
    text = await readFile(recordFile(cache, key), 'utf8');
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    return undefined;
  }
  const { data } = FinishedSchema.safeParse(record);
  if (!data || !cameFrom(data, inputs)) return undefined;
  return (await hasHash(cachedMp3(cache, data.sha256), data.sha256)) ? data : undefined;
}

/**
 * Puts a track from the store's manifest back into the cache. Not when the cache still has its MP3: then nothing was
 * lost, and the source missed the cache because its cover image changed, which the manifest cannot tell.
 */
export async function restore(
  cache: string,
  key: string,
  track: Track,
  blob: string,
): Promise<Finished | undefined> {
  const { filename: _, ...finished } = track;
  const mp3 = cachedMp3(cache, track.sha256);
  if ((await hasHash(mp3, track.sha256)) || !(await hasHash(blob, track.sha256))) return undefined;
  await writeAtomic(mp3, (temporary) => copyFile(blob, temporary));
  await remember(cache, key, finished);
  return finished;
}

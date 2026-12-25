import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PIPELINE_VERSION, type Track, TrackSchema } from '@lazylocal/contracts';
import { isMissing, sha256File, writeAtomic } from './files.ts';

/** What one source became. The filename is missing: it depends on the other tracks in the pack. */
export type Finished = Omit<Track, 'filename'>;

const FinishedSchema = TrackSchema.omit({ filename: true });

// The plan's key. It leaves out the source's filename and the cover.jpg beside it, so a change to those goes
// unnoticed.
const cacheKey = (sourceSha256: string): string => `${sourceSha256}-v${PIPELINE_VERSION}`;

export const cachedMp3 = (cache: string, sourceSha256: string): string =>
  path.join(cache, `${cacheKey(sourceSha256)}.mp3`);

const recordFile = (cache: string, sourceSha256: string): string =>
  path.join(cache, `${cacheKey(sourceSha256)}.json`);

async function hasHash(file: string, sha256: string): Promise<boolean> {
  try {
    return (await sha256File(file)) === sha256;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/** The record is written after the MP3, so a record means that the MP3 was finished. */
export const remember = (cache: string, finished: Finished): Promise<void> =>
  writeAtomic(recordFile(cache, finished.sourceSha256), (temporary) =>
    writeFile(temporary, `${JSON.stringify(finished, null, 2)}\n`),
  );

/** `undefined` when there is no entry, or a damaged one. */
export async function recall(cache: string, sourceSha256: string): Promise<Finished | undefined> {
  let text: string;
  try {
    text = await readFile(recordFile(cache, sourceSha256), 'utf8');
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
  return data && (await hasHash(cachedMp3(cache, sourceSha256), data.sha256)) ? data : undefined;
}

/** Puts a track from the store's manifest back into the cache, if its blob is still good. */
export async function restore(
  cache: string,
  track: Track,
  blob: string,
): Promise<Finished | undefined> {
  if (!(await hasHash(blob, track.sha256))) return undefined;
  const { filename: _, ...finished } = track;
  await writeAtomic(cachedMp3(cache, track.sourceSha256), (temporary) => copyFile(blob, temporary));
  await remember(cache, finished);
  return finished;
}

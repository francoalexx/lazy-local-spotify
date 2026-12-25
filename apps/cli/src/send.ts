import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  BITRATE_KBPS,
  blobKey,
  ID3_VERSION,
  type Manifest,
  ManifestSchema,
  manifestKey,
  PIPELINE_VERSION,
  type Track,
} from '@lazylocal/contracts';
import { convert, findCover, type Probe, probe, requireTools } from './audio.ts';
import {
  cachedMp3,
  cacheKey,
  type Finished,
  hasHash,
  type Inputs,
  recall,
  remember,
  restore,
} from './cache.ts';
import { loadConfig, newPack, saveConfig } from './config.ts';
import { nameTracks } from './filenames.ts';
import { isMissing, mapLimit, messageOf, sha256File, writeAtomic } from './files.ts';
import { scan } from './scan.ts';
import { chooseTags, type Tags } from './tags.ts';

// Half the cores and never more than four, so the computer stays usable.
const CONCURRENCY = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

export interface SendResult {
  manifest: Manifest;
  manifestFile: string;
  /** How many sources ffmpeg had to work on. */
  converted: number;
  /** False when the manifest was already right and was left alone. */
  changed: boolean;
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative.split(path.sep)[0] !== '..' && !path.isAbsolute(relative);
}

/** The real path of something that may not exist yet: links are followed in the part that does. */
async function realTarget(target: string): Promise<string> {
  try {
    return await realpath(target);
  } catch (error) {
    const parent = path.dirname(target);
    if (!isMissing(error) || parent === target) throw error;
    return path.join(await realTarget(parent), path.basename(target));
  }
}

/** One file, or several that would become the same MP3. */
interface Source extends Inputs {
  files: string[];
  info: Probe;
}

/** Equal for a source and a track in the manifest when the track can have come from that source. */
const matchKey = (sourceSha256: string, tags: Tags, hasCoverArt: boolean): string =>
  JSON.stringify([
    sourceSha256,
    tags.title,
    tags.artist,
    tags.album,
    tags.trackNumber,
    hasCoverArt,
  ]);

async function readManifest(file: string): Promise<Manifest | undefined> {
  try {
    return ManifestSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw new Error(`Cannot read the pack's manifest ${file}: ${messageOf(error)}`);
  }
}

async function hasSize(file: string, size: number): Promise<boolean> {
  try {
    return (await stat(file)).size === size;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/** Makes the pack in the local folder store match `folderArgument`. Never writes in that folder. */
export async function send(
  folderArgument: string,
  configFile: string,
  log: (line: string) => void,
): Promise<SendResult> {
  const config = await loadConfig(configFile);
  const home = path.dirname(path.resolve(configFile));
  const store = path.resolve(home, config.store);
  const cache = path.join(home, 'cache');

  const folder = await realpath(folderArgument).catch((error) => {
    throw isMissing(error) ? new Error(`There is no folder ${folderArgument}`) : error;
  });
  for (const target of [store, home, cache]) {
    if (isInside(folder, await realTarget(target))) {
      throw new Error(`${target} must be outside the folder you send: ${folder}`);
    }
  }
  await requireTools(config);
  const files = await scan(folder);
  if (files.length === 0) {
    throw new Error(`No .mp3, .m4a, .wav, .flac or .mp4 file in ${folder}. Nothing was changed.`);
  }

  const known = config.packs.find((pack) => path.relative(pack.folder, folder) === '');
  const pack = known ?? newPack(folder);
  const manifestFile = path.join(store, manifestKey(pack.id));
  const previous = await readManifest(manifestFile);

  const failures: string[] = [];
  async function attempt<T>(name: string, work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (error) {
      failures.push(`${name}: ${messageOf(error)}`);
      return undefined;
    }
  }

  const inspected = await mapLimit(files, CONCURRENCY, (file) =>
    attempt(file, async () => {
      const source = path.join(folder, file);
      const sourceSha256 = await sha256File(source);
      const info = await probe(config, source);
      const tags = chooseTags(info.format.tags ?? {}, file);
      return { files: [file], sourceSha256, info, tags, cover: await findCover(source, info) };
    }),
  );
  const sources = new Map<string, Source>();
  for (const source of inspected) {
    if (!source) continue;
    const key = cacheKey(source);
    const same = sources.get(key);
    if (same) same.files.push(...source.files);
    else sources.set(key, source);
  }

  const inManifest = previous?.pipeline.version === PIPELINE_VERSION ? previous.tracks : [];
  /** The track in the manifest that came from this source, if there can be no doubt about it. */
  function findStored(source: Source): Track | undefined {
    const wanted = matchKey(source.sourceSha256, source.tags, source.cover !== undefined);
    const [track, ...others] = inManifest.filter(
      (candidate) => matchKey(candidate.sourceSha256, candidate, candidate.hasCoverArt) === wanted,
    );
    const rivals = [...sources.values()].filter(
      ({ sourceSha256, tags, cover }) =>
        matchKey(sourceSha256, tags, cover !== undefined) === wanted,
    );
    return others.length === 0 && rivals.length === 1 ? track : undefined;
  }

  let converted = 0;
  async function finish(key: string, source: Source, file: string): Promise<Finished> {
    const cached = await recall(cache, key);
    if (cached) return cached;
    const stored = findStored(source);
    const restored =
      stored && (await restore(cache, key, stored, path.join(store, blobKey(stored.sha256))));
    if (restored) return restored;

    const { sourceSha256, info, tags, cover } = source;
    await mkdir(cache, { recursive: true });
    const output = path.join(cache, `${randomUUID()}.tmp`);
    try {
      await convert(config, path.join(folder, file), info, tags, cover, output);
      const durationMs = Math.round(Number((await probe(config, output)).format.duration) * 1000);
      if (!(durationMs > 0)) throw new Error('It has no sound');
      const finished: Finished = {
        sha256: await sha256File(output),
        sourceSha256,
        ...tags,
        durationMs,
        sizeBytes: (await stat(output)).size,
        hasCoverArt: cover !== undefined,
      };
      const mp3 = cachedMp3(cache, finished.sha256);
      // Another source may have given the same MP3 already.
      if (!(await hasHash(mp3, finished.sha256))) await rename(output, mp3);
      await remember(cache, key, finished);
      converted++;
      log(`Converted ${file}`);
      return finished;
    } finally {
      await rm(output, { force: true });
    }
  }

  const results = await mapLimit([...sources], CONCURRENCY, ([key, source]) =>
    attempt(source.files.join(', '), () => finish(key, source, source.files[0] as string)),
  );
  if (failures.length > 0) {
    throw new Error(
      `${failures.length} failed, so the pack was not changed. Fix or remove them, then send again:\n\n${failures.sort().join('\n\n')}`,
    );
  }
  const finished = results.filter((result) => result !== undefined);

  // The id is saved first: a run that stops after this line is picked up by the next one.
  if (!known) await saveConfig(configFile, { ...config, packs: [...config.packs, pack] });
  for (const { sha256, sizeBytes } of finished) {
    const blob = path.join(store, blobKey(sha256));
    if (await hasSize(blob, sizeBytes)) continue;
    await writeAtomic(blob, (temporary) => copyFile(cachedMp3(cache, sha256), temporary));
  }

  const tracks = nameTracks(finished, previous?.tracks ?? []);
  const sameTracks = isDeepStrictEqual(tracks, previous?.tracks);
  const manifest = ManifestSchema.parse({
    schemaVersion: 1,
    packId: pack.id,
    title: pack.title,
    revision: (previous?.revision ?? 0) + (sameTracks ? 0 : 1),
    generatedAt: new Date().toISOString(),
    pipeline: {
      version: PIPELINE_VERSION,
      codec: 'mp3',
      bitrateKbps: BITRATE_KBPS,
      id3: ID3_VERSION,
    },
    tracks,
  } satisfies Manifest);
  if (previous && isDeepStrictEqual({ ...manifest, generatedAt: previous.generatedAt }, previous)) {
    return { manifest: previous, manifestFile, converted, changed: false };
  }
  await writeAtomic(manifestFile, (temporary) =>
    writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`),
  );
  return { manifest, manifestFile, converted, changed: true };
}
